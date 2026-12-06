/**
 * Wire types shared by server and client (type-only module, no runtime code).
 * The client imports these through `client/src/api/protocol.ts`.
 */

// ---------- HTTP API ----------

export interface PublicUser {
  id: number;
  username: string;
  createdAt: string;
  isAdmin: boolean;
}

export interface AdminUserEntry {
  id: number;
  username: string;
  createdAt: string;
  isAdmin: boolean;
  saveCount: number;
}

export interface AdminUsersResponse {
  users: AdminUserEntry[];
}

export interface ResetCodeResponse {
  code: string;
  username: string;
  expiresAt: number;
}

export interface GameSaveMeta {
  id: number;
  gameId: string;
  userId: number;
  username: string;
  slot: string;
  shared: boolean;
  sizeBytes: number;
  updatedAt: number;
}

export interface GameSavesResponse {
  saves: GameSaveMeta[];
}

export interface GameSaveDataResponse {
  id: number;
  gameId: string;
  slot: string;
  shared: boolean;
  data: string;
  updatedAt: number;
}

export interface AuthResponse {
  token: string;
  user: PublicUser;
}

export interface MeResponse {
  user: PublicUser;
}

/**
 * `wasm`: Wasm ABI v1 plugin, played in hub rooms over P2P.
 * `web`: external web client (e.g. a self-hosted game server) embedded in an iframe at `playUrl`;
 * it has no hub rooms, multiplayer is handled by the embedded client itself.
 */
export type GameKind = 'wasm' | 'web';

export interface GameInfo {
  id: string;
  name: string;
  description: string | null;
  manifestUrl: string;
  thumbnailUrl: string | null;
  maxPlayers: number;
  kind: GameKind;
  /** Only for `kind: 'web'`: absolute http(s) URL of the embedded client. */
  playUrl: string | null;
  /**
   * Only for `kind: 'web'`: embed as a credentialless iframe. For clients that themselves embed
   * third-party frames without CORP/COEP headers (the hub page is cross-origin isolated).
   */
  credentialless: boolean;
}

export interface LaunchResponse {
  /** Where to open a `kind: 'web'` game; may carry a one-time sign-on token. */
  url: string;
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

// ---------- Social: presence, friends, chat ----------

export type PresenceStatus = 'lobby' | 'room' | 'playing';

export interface OnlineUser {
  userId: number;
  username: string;
  status: PresenceStatus;
  /** Set while the user is in a room (open or playing). */
  roomId: string | null;
  gameId: string | null;
}

export type ChatChannel = 'global' | 'room';

export interface ChatMessage {
  id: number;
  channel: ChatChannel;
  fromUserId: number;
  from: string;
  text: string;
  /** Unix time in ms. */
  at: number;
}

export interface DirectMessage {
  id: number;
  fromUserId: number;
  toUserId: number;
  text: string;
  at: number;
}

export type FriendState = 'friend' | 'incoming' | 'outgoing';

export interface FriendEntry {
  userId: number;
  username: string;
  state: FriendState;
  /** Unread direct messages from this friend. */
  unread: number;
}

/** RTCIceServer subset the server may hand out (STUN/TURN). */
export interface IceServerConfig {
  urls: string | string[];
  username?: string;
  credential?: string;
}

// Relay frames (binary WebSocket messages) and limits live in signaling/relay.ts and
// client/src/api/relay.ts: this module stays type-only so the client can `export type *` it.

export type ClientMessage =
  | { type: 'auth'; token: string }
  | { type: 'list_rooms' }
  | { type: 'create_room'; gameId: string; name: string }
  | { type: 'join_room'; roomId: string }
  | { type: 'leave_room' }
  | { type: 'signal'; to: string; payload: SignalPayload }
  | { type: 'start_game' }
  | { type: 'rematch_request' }
  /** Host reports that the room just cleared a campaign stage (1-based). */
  | { type: 'report_progress'; stage: number }
  | { type: 'chat_send'; channel: ChatChannel; text: string }
  | { type: 'dm_send'; toUserId: number; text: string }
  | { type: 'dm_history'; userId: number }
  | { type: 'dm_read'; userId: number }
  | { type: 'friend_request'; username: string }
  | { type: 'friend_respond'; userId: number; accept: boolean }
  | { type: 'friend_remove'; userId: number };

export type ServerMessage =
  | { type: 'auth_ok'; peerId: string; userId: number; username: string; iceServers: IceServerConfig[] }
  | { type: 'rooms'; rooms: RoomSummary[] }
  | { type: 'room_state'; room: RoomState }
  | { type: 'room_left' }
  | { type: 'peer_left'; peerId: string; username: string }
  | { type: 'signal'; from: string; payload: SignalPayload }
  /** progress[i] = highest stage players[i] has cleared in this game (0 = none). */
  | { type: 'game_start'; players: PeerInfo[]; seed?: number; progress: number[] }
  | { type: 'rematch_invite'; fromPeerId: string; fromUsername: string; readyPeerIds: string[]; total: number }
  | { type: 'error'; message: string }
  | { type: 'notice'; message: string }
  | { type: 'online_users'; users: OnlineUser[] }
  | { type: 'presence'; user: OnlineUser }
  | { type: 'presence_off'; userId: number }
  | { type: 'chat_history'; messages: ChatMessage[] }
  | { type: 'chat'; message: ChatMessage }
  | { type: 'friends'; friends: FriendEntry[] }
  | { type: 'dm'; message: DirectMessage }
  | { type: 'dm_history'; userId: number; messages: DirectMessage[] };
