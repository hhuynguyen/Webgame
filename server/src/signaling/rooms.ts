import crypto from 'node:crypto';
import type { Server } from 'node:http';
import { WebSocket, WebSocketServer, type RawData } from 'ws';
import type {
  ClientMessage,
  RoomState,
  RoomSummary,
  ServerMessage,
  SignalPayload,
} from '../protocol.js';
import { verifyToken } from '../routes/auth.js';
import { isRecord } from '../util.js';

const WS_PATH = '/ws';
const MAX_PAYLOAD_BYTES = 64 * 1024;
const AUTH_TIMEOUT_MS = 5_000;
const HEARTBEAT_MS = 30_000;
const MAX_ROOMS = 200;
const ROOM_NAME_MAX = 32;

interface Client {
  readonly ws: WebSocket;
  readonly peerId: string;
  username: string | null;
  roomId: string | null;
  alive: boolean;
}

interface Room {
  readonly id: string;
  readonly name: string;
  readonly gameId: string;
  readonly maxPlayers: number;
  hostPeerId: string;
  started: boolean;
  /** Join order; drives who initiates WebRTC offers. */
  members: Client[];
}

export interface SignalingOptions {
  getGame(id: string): { maxPlayers: number } | undefined;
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
      return { type: data.type };
    case 'create_room':
      return typeof data.gameId === 'string' && typeof data.name === 'string'
        ? { type: 'create_room', gameId: data.gameId, name: data.name }
        : null;
    case 'join_room':
      return typeof data.roomId === 'string' ? { type: 'join_room', roomId: data.roomId } : null;
    case 'signal': {
      const payload = parseSignalPayload(data.payload);
      return typeof data.to === 'string' && payload ? { type: 'signal', to: data.to, payload } : null;
    }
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

  function leaveRoom(client: Client): void {
    const room = client.roomId ? rooms.get(client.roomId) : undefined;
    client.roomId = null;
    if (!room) return;

    room.members = room.members.filter((m) => m !== client);
    send(client, { type: 'room_left' });

    if (room.members.length === 0) {
      rooms.delete(room.id);
    } else {
      if (room.hostPeerId === client.peerId) room.hostPeerId = room.members[0].peerId;
      broadcastRoom(room, { type: 'room_state', room: toRoomState(room) });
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
      client.username = user.username;
      send(client, { type: 'auth_ok', peerId: client.peerId, username: user.username });
      send(client, { type: 'rooms', rooms: roomList() });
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
        const state = toRoomState(room);
        broadcastRoom(room, { type: 'room_state', room: state });
        broadcastRoom(room, { type: 'game_start', players: state.members });
        broadcastLobby();
        return;
      }
    }
  }

  wss.on('connection', (ws) => {
    const client: Client = {
      ws,
      peerId: crypto.randomUUID(),
      username: null,
      roomId: null,
      alive: true,
    };
    clients.add(client);

    const authTimer = setTimeout(() => {
      if (!client.username) ws.close(4001, 'Auth timeout');
    }, AUTH_TIMEOUT_MS);

    ws.on('pong', () => {
      client.alive = true;
    });

    ws.on('message', (raw, isBinary) => {
      const message = isBinary ? null : parseClientMessage(raw);
      if (!message) return send(client, { type: 'error', message: 'Malformed message' });
      handleMessage(client, message);
    });

    ws.on('close', () => {
      clearTimeout(authTimer);
      leaveRoom(client);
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
