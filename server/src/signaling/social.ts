import type {
  ChatChannel,
  ChatMessage,
  OnlineUser,
  PresenceStatus,
  ServerMessage,
} from '../protocol.js';
import {
  areFriends,
  directHistory,
  findUserByName,
  friendsOf,
  removeFriend,
  requestFriend,
  respondFriend,
  saveDirectMessage,
} from '../social/store.js';
import type { Client, RoomInfo } from './types.js';

export const CHAT_TEXT_MAX = 300;
const GLOBAL_HISTORY = 50;
// Strip control characters but keep ordinary whitespace inside the line.
const CONTROL_RE = new RegExp('[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]', 'g');

export type SocialRequest =
  | { type: 'chat_send'; channel: ChatChannel; text: string }
  | { type: 'dm_send'; toUserId: number; text: string }
  | { type: 'dm_history'; userId: number }
  | { type: 'dm_read'; userId: number }
  | { type: 'friend_request'; username: string }
  | { type: 'friend_respond'; userId: number; accept: boolean }
  | { type: 'friend_remove'; userId: number };

export interface SocialDeps {
  send(client: Client, message: ServerMessage): void;
  getRoom(roomId: string): RoomInfo | undefined;
}

/** Cleans user-typed chat text; returns null when nothing printable is left. */
export function cleanChatText(text: string): string | null {
  const cleaned = text.replace(CONTROL_RE, ' ').replace(/\s+/g, ' ').trim().slice(0, CHAT_TEXT_MAX);
  return cleaned.length > 0 ? cleaned : null;
}

/** Presence, friends and chat for authenticated connections. One user may have several. */
export class SocialHub {
  private readonly deps: SocialDeps;
  private readonly byUser = new Map<number, Set<Client>>();
  private readonly globalHistory: ChatMessage[] = [];
  private nextChatId = 1;

  constructor(deps: SocialDeps) {
    this.deps = deps;
  }

  onAuth(client: Client): void {
    const userId = client.userId;
    if (userId === null) return;
    let set = this.byUser.get(userId);
    const firstConnection = !set;
    if (!set) {
      set = new Set();
      this.byUser.set(userId, set);
    }
    set.add(client);

    this.deps.send(client, { type: 'online_users', users: this.onlineUsers() });
    this.deps.send(client, { type: 'chat_history', messages: this.globalHistory });
    this.deps.send(client, { type: 'friends', friends: friendsOf(userId) });
    if (firstConnection) this.broadcastPresence(userId);
  }

  onClose(client: Client): void {
    const userId = client.userId;
    if (userId === null) return;
    const set = this.byUser.get(userId);
    if (!set) return;
    set.delete(client);
    if (set.size > 0) {
      this.broadcastPresence(userId);
      return;
    }
    this.byUser.delete(userId);
    this.broadcastAll({ type: 'presence_off', userId });
  }

  /** Call after the client joined, left or started a room. */
  onRoomChanged(client: Client): void {
    if (client.userId !== null) this.broadcastPresence(client.userId);
  }

  handle(client: Client, request: SocialRequest): void {
    const userId = client.userId;
    const username = client.username;
    if (userId === null || username === null) return;

    switch (request.type) {
      case 'chat_send': {
        if (!client.chatLimit.take()) return this.notice(client, 'You are sending messages too fast');
        const text = cleanChatText(request.text);
        if (!text) return;
        const message: ChatMessage = {
          id: this.nextChatId++,
          channel: request.channel,
          fromUserId: userId,
          from: username,
          text,
          at: Date.now(),
        };
        if (request.channel === 'global') {
          this.globalHistory.push(message);
          if (this.globalHistory.length > GLOBAL_HISTORY) this.globalHistory.shift();
          this.broadcastAll({ type: 'chat', message });
          return;
        }
        const room = client.roomId ? this.deps.getRoom(client.roomId) : undefined;
        if (!room) return;
        for (const member of room.members) this.deps.send(member, { type: 'chat', message });
        return;
      }

      case 'dm_send': {
        if (!client.chatLimit.take()) return this.notice(client, 'You are sending messages too fast');
        const text = cleanChatText(request.text);
        if (!text || request.toUserId === userId) return;
        if (!areFriends(userId, request.toUserId)) return this.error(client, 'You can only message friends');
        const message = saveDirectMessage(userId, request.toUserId, text);
        this.sendToUser(userId, { type: 'dm', message });
        this.sendToUser(request.toUserId, { type: 'dm', message });
        return;
      }

      case 'dm_history': {
        if (!client.socialLimit.take()) return;
        if (!areFriends(userId, request.userId)) return;
        this.deps.send(client, {
          type: 'dm_history',
          userId: request.userId,
          messages: directHistory(userId, request.userId),
        });
        return;
      }

      case 'dm_read':
        // Reading the history marks the conversation read; the reply is not needed.
        if (client.socialLimit.take() && areFriends(userId, request.userId)) directHistory(userId, request.userId);
        return;

      case 'friend_request': {
        if (!client.socialLimit.take()) return this.notice(client, 'Slow down a little');
        const other = findUserByName(request.username.trim());
        if (!other) return this.error(client, `No player named "${request.username.trim().slice(0, 20)}"`);
        if (other.id === userId) return this.error(client, 'You cannot add yourself');
        const result = requestFriend(userId, other.id);
        if (result === 'limit') return this.error(client, 'Friend list is full');
        if (result === 'already') return this.notice(client, `Already sent to ${other.username}`);
        this.notice(client, result === 'accepted' ? `You and ${other.username} are now friends` : `Friend request sent to ${other.username}`);
        this.pushFriends(userId);
        this.pushFriends(other.id);
        return;
      }

      case 'friend_respond': {
        if (!client.socialLimit.take()) return;
        if (respondFriend(userId, request.userId, request.accept)) {
          this.pushFriends(userId);
          this.pushFriends(request.userId);
        }
        return;
      }

      case 'friend_remove': {
        if (!client.socialLimit.take()) return;
        removeFriend(userId, request.userId);
        this.pushFriends(userId);
        this.pushFriends(request.userId);
        return;
      }
    }
  }

  private presenceOf(userId: number): OnlineUser | null {
    const set = this.byUser.get(userId);
    if (!set || set.size === 0) return null;
    let username = '';
    let status: PresenceStatus = 'lobby';
    let roomId: string | null = null;
    let gameId: string | null = null;
    for (const client of set) {
      username = client.username ?? username;
      const room = client.roomId ? this.deps.getRoom(client.roomId) : undefined;
      if (!room || !client.roomId) continue;
      // A connection that is playing wins over one waiting in a room.
      if (status === 'playing') continue;
      status = room.started ? 'playing' : 'room';
      roomId = client.roomId;
      gameId = room.gameId;
    }
    return { userId, username, status, roomId, gameId };
  }

  private onlineUsers(): OnlineUser[] {
    const users: OnlineUser[] = [];
    for (const userId of this.byUser.keys()) {
      const user = this.presenceOf(userId);
      if (user) users.push(user);
    }
    return users;
  }

  private broadcastPresence(userId: number): void {
    const user = this.presenceOf(userId);
    if (user) this.broadcastAll({ type: 'presence', user });
  }

  private broadcastAll(message: ServerMessage): void {
    for (const set of this.byUser.values()) {
      for (const client of set) this.deps.send(client, message);
    }
  }

  private sendToUser(userId: number, message: ServerMessage): void {
    const set = this.byUser.get(userId);
    if (!set) return;
    for (const client of set) this.deps.send(client, message);
  }

  private pushFriends(userId: number): void {
    if (!this.byUser.has(userId)) return;
    this.sendToUser(userId, { type: 'friends', friends: friendsOf(userId) });
  }

  private notice(client: Client, message: string): void {
    this.deps.send(client, { type: 'notice', message });
  }

  private error(client: Client, message: string): void {
    this.deps.send(client, { type: 'error', message });
  }
}
