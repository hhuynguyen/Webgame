import crypto from 'node:crypto';
import type { Server } from 'node:http';
import { WebSocket, WebSocketServer, type RawData } from 'ws';
import { ICE_SERVERS } from '../config.js';
import type {
  GameKind,
  ClientMessage,
  RoomState,
  RoomSummary,
  ServerMessage,
  SignalPayload,
} from '../protocol.js';
import { MAX_STAGE, clearedStage, recordClear } from '../progress.js';
import { verifyToken } from '../routes/auth.js';
import { isRecord } from '../util.js';
import { encodeRelayFrame, parseRelayFrame, toBuffer } from './relay.js';
import { SocialHub, type SocialRequest } from './social.js';
import { RateLimiter, type Client } from './types.js';

const WS_PATH = '/ws';
const MAX_PAYLOAD_BYTES = 64 * 1024;
const AUTH_TIMEOUT_MS = 5_000;
const HEARTBEAT_MS = 30_000;
const MAX_ROOMS = 200;
const ROOM_NAME_MAX = 32;
const CHAT_INPUT_MAX = 2000; // raw text accepted before trimming to the chat limit
// A relayed peer pair streams ~10 KB/s in a real-time game; allow generous bursts.
const RELAY_BYTES_PER_SEC = 256 * 1024;
const RELAY_MAX_BUFFERED = 1024 * 1024;

interface Room {
  readonly id: string;
  readonly name: string;
  readonly gameId: string;
  readonly maxPlayers: number;
  hostPeerId: string;
  started: boolean;
  /** Join order; drives who initiates WebRTC offers. */
  members: Client[];
  rematchReady: Set<string>;
  /** Stages already credited during the current match (one report per stage). */
  reportedStages: Set<number>;
}

export interface SignalingOptions {
  getGame(id: string): { maxPlayers: number; kind: GameKind } | undefined;
}

// ---------- Message parsing (untrusted input) ----------

function parseSignalPayload(value: unknown): SignalPayload | null {
  if (!isRecord(value)) return null;
  if (value.kind === 'description' && isRecord(value.description)) {
    const { type, sdp } = value.description;
    if ((type === 'offer' || type === 'answer') && typeof sdp === 'string') {
      return { kind: 'description', description: { type, sdp } };
    }
  }
  if (value.kind === 'candidate' && isRecord(value.candidate)) {
    const c = value.candidate;
    if (typeof c.candidate !== 'string') return null;
    return {
      kind: 'candidate',
      candidate: {
        candidate: c.candidate,
        sdpMid: typeof c.sdpMid === 'string' ? c.sdpMid : null,
        sdpMLineIndex: typeof c.sdpMLineIndex === 'number' ? c.sdpMLineIndex : null,
        usernameFragment: typeof c.usernameFragment === 'string' ? c.usernameFragment : null,
      },
    };
  }
  return null;
}

function parseClientMessage(raw: RawData): ClientMessage | null {
  let data: unknown;
  try {
    data = JSON.parse(raw.toString());
  } catch {
    return null;
  }
  if (!isRecord(data)) return null;

  switch (data.type) {
    case 'auth':
      return typeof data.token === 'string' ? { type: 'auth', token: data.token } : null;
    case 'list_rooms':
    case 'leave_room':
    case 'start_game':
    case 'rematch_request':
      return { type: data.type };
    case 'create_room':
      return typeof data.gameId === 'string' && typeof data.name === 'string'
        ? { type: 'create_room', gameId: data.gameId, name: data.name }
        : null;
    case 'join_room':
      return typeof data.roomId === 'string' ? { type: 'join_room', roomId: data.roomId } : null;
    case 'report_progress':
      return typeof data.stage === 'number' && Number.isInteger(data.stage) && data.stage >= 1 && data.stage <= MAX_STAGE
        ? { type: 'report_progress', stage: data.stage }
        : null;
    case 'signal': {
      const payload = parseSignalPayload(data.payload);
      return typeof data.to === 'string' && payload ? { type: 'signal', to: data.to, payload } : null;
    }
    default:
      return parseSocialRequest(data);
  }
}

function isUserId(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

function parseSocialRequest(data: Record<string, unknown>): SocialRequest | null {
  switch (data.type) {
    case 'chat_send':
      return (data.channel === 'global' || data.channel === 'room')
        && typeof data.text === 'string' && data.text.length <= CHAT_INPUT_MAX
        ? { type: 'chat_send', channel: data.channel, text: data.text }
        : null;
    case 'dm_send':
      return isUserId(data.toUserId) && typeof data.text === 'string' && data.text.length <= CHAT_INPUT_MAX
        ? { type: 'dm_send', toUserId: data.toUserId, text: data.text }
        : null;
    case 'dm_history':
    case 'dm_read':
    case 'friend_remove':
      return isUserId(data.userId) ? { type: data.type, userId: data.userId } : null;
    case 'friend_request':
      return typeof data.username === 'string' && data.username.length <= 64
        ? { type: 'friend_request', username: data.username }
        : null;
    case 'friend_respond':
      return isUserId(data.userId) && typeof data.accept === 'boolean'
        ? { type: 'friend_respond', userId: data.userId, accept: data.accept }
        : null;
    default:
      return null;
  }
}

// ---------- Room registry ----------

function toRoomState(room: Room): RoomState {
  return {
    id: room.id,
    name: room.name,
    gameId: room.gameId,
    hostPeerId: room.hostPeerId,
    maxPlayers: room.maxPlayers,
    started: room.started,
    members: room.members.map((m) => ({ peerId: m.peerId, username: m.username ?? '' })),
  };
}

function toRoomSummary(room: Room): RoomSummary {
  return {
    id: room.id,
    name: room.name,
    gameId: room.gameId,
    hostPeerId: room.hostPeerId,
    playerCount: room.members.length,
    maxPlayers: room.maxPlayers,
    started: room.started,
  };
}

function send(client: Client, message: ServerMessage): void {
  if (client.ws.readyState === WebSocket.OPEN) client.ws.send(JSON.stringify(message));
}

export function attachSignaling(server: Server, options: SignalingOptions): WebSocketServer {
  const wss = new WebSocketServer({
    server,
    path: WS_PATH,
    maxPayload: MAX_PAYLOAD_BYTES,
    perMessageDeflate: false, // deflate buffers cost RAM per socket
  });
  const clients = new Set<Client>();
  const rooms = new Map<string, Room>();
  const social = new SocialHub({ send, getRoom: (id) => rooms.get(id) });

  const roomList = (): RoomSummary[] => [...rooms.values()].map(toRoomSummary);

  function broadcastLobby(): void {
    const message: ServerMessage = { type: 'rooms', rooms: roomList() };
    for (const client of clients) {
      if (client.username && !client.roomId) send(client, message);
    }
  }

  function broadcastRoom(room: Room, message: ServerMessage): void {
    for (const member of room.members) send(member, message);
  }

  /** Starts (or restarts) a match, sending each member's campaign progress for the game. */
  function broadcastStart(room: Room, seed?: number): void {
    room.reportedStages.clear();
    const state = toRoomState(room);
    const progress = room.members.map((m) => (m.userId === null ? 0 : clearedStage(room.gameId, m.userId)));
    broadcastRoom(room, { type: 'game_start', players: state.members, seed, progress });
  }

  /**
   * The host's game reports a cleared stage. Stages unlock in order on the host's account, so
   * a report counts only when the host had cleared the stage before it. Every member present
   * at that moment is credited. This trusts the host's game: P2P matches have no server-side
   * simulation to verify the win.
   */
  function reportProgress(client: Client, stage: number): void {
    const room = client.roomId ? rooms.get(client.roomId) : undefined;
    if (!room || !room.started || room.hostPeerId !== client.peerId || client.userId === null) return;
    if (room.reportedStages.has(stage)) return;
    if (clearedStage(room.gameId, client.userId) < stage - 1) {
      return send(client, { type: 'error', message: 'Previous stage not cleared' });
    }
    room.reportedStages.add(stage);
    const userIds = room.members.flatMap((m) => (m.userId === null ? [] : [m.userId]));
    recordClear(room.gameId, userIds, stage);
    broadcastRoom(room, { type: 'notice', message: `Đã lưu tiến độ: hoàn thành chương ${stage}` });
  }

  function leaveRoom(client: Client): void {
    const room = client.roomId ? rooms.get(client.roomId) : undefined;
    client.roomId = null;
    if (!room) return;

    room.members = room.members.filter((m) => m !== client);
    room.rematchReady.delete(client.peerId);
    send(client, { type: 'room_left' });
    social.onRoomChanged(client);

    if (room.members.length === 0) {
      rooms.delete(room.id);
    } else {
      if (room.hostPeerId === client.peerId) room.hostPeerId = room.members[0].peerId;
      broadcastRoom(room, { type: 'peer_left', peerId: client.peerId, username: client.username ?? '' });
      broadcastRoom(room, { type: 'room_state', room: toRoomState(room) });
      if (room.started && room.rematchReady.size > 0) {
        if (room.rematchReady.size >= room.members.length) {
          room.rematchReady.clear();
          broadcastStart(room, crypto.randomInt(1, 0x7fffffff));
        } else {
          broadcastRoom(room, {
            type: 'rematch_invite',
            fromPeerId: client.peerId,
            fromUsername: client.username ?? '',
            readyPeerIds: [...room.rematchReady],
            total: room.members.length,
          });
        }
      }
    }
    broadcastLobby();
  }

  function joinRoom(client: Client, room: Room): void {
    if (room.started) return send(client, { type: 'error', message: 'Game already started' });
    if (room.members.length >= room.maxPlayers) return send(client, { type: 'error', message: 'Room is full' });

    room.members.push(client);
    client.roomId = room.id;
    broadcastRoom(room, { type: 'room_state', room: toRoomState(room) });
    broadcastLobby();
    social.onRoomChanged(client);
  }

  function handleMessage(client: Client, message: ClientMessage): void {
    if (message.type === 'auth') {
      if (client.username) return;
      const user = verifyToken(message.token);
      if (!user) {
        send(client, { type: 'error', message: 'Unauthorized' });
        client.ws.close(4001, 'Unauthorized');
        return;
      }
      client.userId = user.id;
      client.username = user.username;
      send(client, {
        type: 'auth_ok',
        peerId: client.peerId,
        userId: user.id,
        username: user.username,
        iceServers: ICE_SERVERS,
      });
      send(client, { type: 'rooms', rooms: roomList() });
      social.onAuth(client);
      return;
    }

    if (!client.username) {
      client.ws.close(4001, 'Unauthorized');
      return;
    }

    switch (message.type) {
      case 'list_rooms':
        send(client, { type: 'rooms', rooms: roomList() });
        return;

      case 'create_room': {
        const game = options.getGame(message.gameId);
        if (!game) return send(client, { type: 'error', message: 'Unknown game' });
        if (game.kind !== 'wasm') return send(client, { type: 'error', message: 'This game is played in its own web client' });
        if (rooms.size >= MAX_ROOMS) return send(client, { type: 'error', message: 'Server room limit reached' });
        leaveRoom(client);
        const name = message.name.trim().slice(0, ROOM_NAME_MAX) || `${client.username}'s room`;
        const room: Room = {
          id: crypto.randomBytes(4).toString('hex'),
          name,
          gameId: message.gameId,
          maxPlayers: game.maxPlayers,
          hostPeerId: client.peerId,
          started: false,
          members: [],
          rematchReady: new Set(),
          reportedStages: new Set(),
        };
        rooms.set(room.id, room);
        joinRoom(client, room);
        return;
      }

      case 'join_room': {
        const room = rooms.get(message.roomId);
        if (!room) return send(client, { type: 'error', message: 'Room not found' });
        if (client.roomId === room.id) return;
        leaveRoom(client);
        joinRoom(client, room);
        return;
      }

      case 'leave_room':
        leaveRoom(client);
        return;

      case 'signal': {
        // Relay only between members of the same room.
        const room = client.roomId ? rooms.get(client.roomId) : undefined;
        const target = room?.members.find((m) => m.peerId === message.to);
        if (!target || target === client) return;
        send(target, { type: 'signal', from: client.peerId, payload: message.payload });
        return;
      }

      case 'start_game': {
        const room = client.roomId ? rooms.get(client.roomId) : undefined;
        if (!room || room.hostPeerId !== client.peerId) {
          return send(client, { type: 'error', message: 'Only the host can start the game' });
        }
        if (room.started) return;
        room.started = true;
        room.rematchReady.clear();
        const state = toRoomState(room);
        broadcastRoom(room, { type: 'room_state', room: state });
        broadcastStart(room);
        broadcastLobby();
        for (const member of room.members) social.onRoomChanged(member);
        return;
      }

      case 'rematch_request': {
        const room = client.roomId ? rooms.get(client.roomId) : undefined;
        if (!room || !room.started) return;
        room.rematchReady.add(client.peerId);
        if (room.rematchReady.size >= room.members.length) {
          room.rematchReady.clear();
          broadcastStart(room, crypto.randomInt(1, 0x7fffffff));
        } else {
          broadcastRoom(room, {
            type: 'rematch_invite',
            fromPeerId: client.peerId,
            fromUsername: client.username ?? '',
            readyPeerIds: [...room.rematchReady],
            total: room.members.length,
          });
        }
        return;
      }

      case 'report_progress':
        reportProgress(client, message.stage);
        return;

      default:
        social.handle(client, message);
        return;
    }
  }

  /** Forwards a binary game packet to a room-mate whose WebRTC link could not open. */
  function handleRelay(client: Client, data: Buffer): void {
    if (!client.username || !client.roomId) return;
    const frame = parseRelayFrame(data);
    if (!frame || !client.relayLimit.take(data.length)) return;
    const room = rooms.get(client.roomId);
    const target = room?.members.find((m) => m.peerId === frame.peerId);
    if (!target || target === client || target.ws.readyState !== WebSocket.OPEN) return;
    if (target.ws.bufferedAmount > RELAY_MAX_BUFFERED) return; // drop rather than queue
    target.ws.send(encodeRelayFrame(frame.kind, client.peerId, frame.payload), { binary: true });
  }

  wss.on('connection', (ws) => {
    const client: Client = {
      ws,
      peerId: crypto.randomUUID(),
      userId: null,
      username: null,
      roomId: null,
      alive: true,
      chatLimit: new RateLimiter(5, 1),
      socialLimit: new RateLimiter(20, 0.5),
      relayLimit: new RateLimiter(RELAY_BYTES_PER_SEC, RELAY_BYTES_PER_SEC),
    };
    clients.add(client);

    const authTimer = setTimeout(() => {
      if (!client.username) ws.close(4001, 'Auth timeout');
    }, AUTH_TIMEOUT_MS);

    ws.on('pong', () => {
      client.alive = true;
    });

    ws.on('message', (raw, isBinary) => {
      if (isBinary) {
        handleRelay(client, toBuffer(raw));
        return;
      }
      const message = parseClientMessage(raw);
      if (!message) return send(client, { type: 'error', message: 'Malformed message' });
      handleMessage(client, message);
    });

    ws.on('close', () => {
      clearTimeout(authTimer);
      leaveRoom(client);
      social.onClose(client);
      clients.delete(client);
    });

    ws.on('error', (err) => console.warn('[ws] socket error:', err.message));
  });

  const heartbeat = setInterval(() => {
    for (const client of clients) {
      if (!client.alive) {
        client.ws.terminate();
        continue;
      }
      client.alive = false;
      client.ws.ping();
    }
  }, HEARTBEAT_MS);

  wss.on('close', () => clearInterval(heartbeat));
  return wss;
}
