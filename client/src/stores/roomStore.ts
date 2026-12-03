import { create } from 'zustand';
import type { ClientMessage, PeerInfo, RoomState, RoomSummary, ServerMessage } from '../api/protocol';
import { SignalingClient } from '../api/signaling';
import { PeerMesh, type PeerStatus } from '../engine/webrtc-peer';

export type ConnectionStatus = 'disconnected' | 'connecting' | 'online';

export interface GameSession {
  /** Fixed player order for the match; index = player index passed to Wasm. */
  players: PeerInfo[];
  seed: number;
}

interface RoomStoreState {
  connection: ConnectionStatus;
  selfPeerId: string | null;
  rooms: RoomSummary[];
  room: RoomState | null;
  peers: Record<string, PeerStatus>;
  game: GameSession | null;
  error: string | null;

  connect: (token: string) => void;
  disconnect: () => void;
  refreshRooms: () => void;
  createRoom: (gameId: string, name: string) => void;
  joinRoom: (roomId: string) => void;
  leaveRoom: () => void;
  startGame: () => void;
  clearError: () => void;
}

// Imperative networking objects live outside React state.
let signaling: SignalingClient | null = null;
let mesh: PeerMesh | null = null;

export function getPeerMesh(): PeerMesh | null {
  return mesh;
}

function seedFromRoomId(roomId: string): number {
  // FNV-1a: same seed on every peer.
  let hash = 0x811c9dc5;
  for (let i = 0; i < roomId.length; i++) {
    hash ^= roomId.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash | 0;
}

function teardownMesh(): void {
  mesh?.close();
  mesh = null;
}

export const useRoomStore = create<RoomStoreState>()((set, get) => {
  const send = (message: ClientMessage): void => signaling?.send(message);

  function ensureMesh(selfPeerId: string): PeerMesh {
    if (mesh) return mesh;
    mesh = new PeerMesh(selfPeerId, {
      sendSignal: (to, payload) => send({ type: 'signal', to, payload }),
      statusChange: (peerId, status) => {
        const room = get().room;
        if (!room?.members.some((m) => m.peerId === peerId)) return;
        set((s) => ({ peers: { ...s.peers, [peerId]: status } }));
      },
    });
    return mesh;
  }

  function handleMessage(message: ServerMessage): void {
    switch (message.type) {
      case 'auth_ok':
        set({ connection: 'online', selfPeerId: message.peerId, error: null });
        return;

      case 'rooms':
        set({ rooms: message.rooms });
        return;

      case 'room_state': {
        const { selfPeerId, peers } = get();
        if (!selfPeerId) return;
        const memberIds = message.room.members.map((m) => m.peerId);
        ensureMesh(selfPeerId).sync(memberIds);
        const nextPeers: Record<string, PeerStatus> = {};
        for (const id of memberIds) {
          const status = peers[id];
          if (id !== selfPeerId && status) nextPeers[id] = status;
        }
        set({ room: message.room, peers: nextPeers });
        return;
      }

      case 'room_left':
        teardownMesh();
        set({ room: null, peers: {}, game: null });
        return;

      case 'signal':
        void mesh?.handleSignal(message.from, message.payload);
        return;

      case 'game_start': {
        const room = get().room;
        set({ game: { players: message.players, seed: seedFromRoomId(room?.id ?? '') } });
        return;
      }

      case 'error':
        set({ error: message.message });
        return;
    }
  }

  return {
    connection: 'disconnected',
    selfPeerId: null,
    rooms: [],
    room: null,
    peers: {},
    game: null,
    error: null,

    connect: (token) => {
      teardownMesh();
      signaling?.close();
      signaling = new SignalingClient({
        onMessage: handleMessage,
        onClose: (code) => {
          teardownMesh();
          set({
            connection: 'disconnected',
            selfPeerId: null,
            room: null,
            peers: {},
            game: null,
            error: code === 4001 ? 'Session expired, please log in again' : null,
          });
        },
      });
      set({ connection: 'connecting', error: null });
      signaling.connect(token);
    },

    disconnect: () => {
      const client = signaling;
      signaling = null;
      client?.close();
      teardownMesh();
      set({ connection: 'disconnected', selfPeerId: null, rooms: [], room: null, peers: {}, game: null });
    },

    refreshRooms: () => send({ type: 'list_rooms' }),
    createRoom: (gameId, name) => send({ type: 'create_room', gameId, name }),
    joinRoom: (roomId) => send({ type: 'join_room', roomId }),
    leaveRoom: () => send({ type: 'leave_room' }),
    startGame: () => send({ type: 'start_game' }),
    clearError: () => set({ error: null }),
  };
});
