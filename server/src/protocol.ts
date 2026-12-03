/**
 * Wire types shared by server and client (type-only module, no runtime code).
 * The client imports these through `client/src/api/protocol.ts`.
 */

// ---------- HTTP API ----------

export interface PublicUser {
  id: number;
  username: string;
  createdAt: string;
}

export interface AuthResponse {
  token: string;
  user: PublicUser;
}

export interface MeResponse {
  user: PublicUser;
}

export interface GameInfo {
  id: string;
  name: string;
  description: string | null;
  manifestUrl: string;
  thumbnailUrl: string | null;
  maxPlayers: number;
}

export interface GamesResponse {
  games: GameInfo[];
}

export interface ErrorResponse {
  error: string;
}

// ---------- WebSocket signaling ----------

export interface PeerInfo {
  peerId: string;
  username: string;
}

export interface RoomSummary {
  id: string;
  name: string;
  gameId: string;
  hostPeerId: string;
  playerCount: number;
  maxPlayers: number;
  started: boolean;
}

export interface RoomState {
  id: string;
  name: string;
  gameId: string;
  hostPeerId: string;
  maxPlayers: number;
  started: boolean;
  /** Ordered by join time. Index in this list decides who sends the WebRTC offer. */
  members: PeerInfo[];
}

export interface SessionDescription {
  type: 'offer' | 'answer';
  sdp: string;
}

export interface IceCandidate {
  candidate: string;
  sdpMid: string | null;
  sdpMLineIndex: number | null;
  usernameFragment: string | null;
}

export type SignalPayload =
  | { kind: 'description'; description: SessionDescription }
  | { kind: 'candidate'; candidate: IceCandidate };

export type ClientMessage =
  | { type: 'auth'; token: string }
  | { type: 'list_rooms' }
  | { type: 'create_room'; gameId: string; name: string }
  | { type: 'join_room'; roomId: string }
  | { type: 'leave_room' }
  | { type: 'signal'; to: string; payload: SignalPayload }
  | { type: 'start_game' };

export type ServerMessage =
  | { type: 'auth_ok'; peerId: string; username: string }
  | { type: 'rooms'; rooms: RoomSummary[] }
  | { type: 'room_state'; room: RoomState }
  | { type: 'room_left' }
  | { type: 'signal'; from: string; payload: SignalPayload }
  | { type: 'game_start'; players: PeerInfo[] }
  | { type: 'error'; message: string };
