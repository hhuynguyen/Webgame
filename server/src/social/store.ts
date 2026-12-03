import { db } from '../db.js';
import type { DirectMessage, FriendEntry } from '../protocol.js';

const DM_HISTORY_LIMIT = 50;
export const FRIENDS_MAX = 200;

interface UserIdRow {
  id: number;
  username: string;
}

interface FriendRow {
  user_id: number;
  username: string;
  state: 'friend' | 'incoming' | 'outgoing';
  unread: number;
}

interface DmRow {
  id: number;
  sender_id: number;
  recipient_id: number;
  body: string;
  created_at: number;
}

const findUser = db.prepare<[string], UserIdRow>(
  'SELECT id, username FROM users WHERE username = ? COLLATE NOCASE',
);

const relation = db.prepare<[number, number], { status: string }>(
  'SELECT status FROM friendships WHERE user_id = ? AND friend_id = ?',
);

const insertRelation = db.prepare<[number, number, string, number]>(
  `INSERT INTO friendships (user_id, friend_id, status, created_at) VALUES (?, ?, ?, ?)
   ON CONFLICT (user_id, friend_id) DO UPDATE SET status = excluded.status`,
);

const deleteRelation = db.prepare<[number, number, number, number]>(
  'DELETE FROM friendships WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)',
);

const countFriends = db.prepare<[number], { n: number }>(
  'SELECT COUNT(*) AS n FROM friendships WHERE user_id = ?',
);

// Accepted friends and outgoing requests come from the user's own rows; incoming requests
// are other users' pending rows that point at the user.
const listFriends = db.prepare<[number, number, number], FriendRow>(
  `SELECT f.friend_id AS user_id, u.username,
          CASE f.status WHEN 'accepted' THEN 'friend' ELSE 'outgoing' END AS state,
          (SELECT COUNT(*) FROM direct_messages d
            WHERE d.sender_id = f.friend_id AND d.recipient_id = f.user_id AND d.read = 0) AS unread
     FROM friendships f JOIN users u ON u.id = f.friend_id
    WHERE f.user_id = ?
   UNION ALL
   SELECT f.user_id AS user_id, u.username, 'incoming' AS state, 0 AS unread
     FROM friendships f JOIN users u ON u.id = f.user_id
    WHERE f.friend_id = ? AND f.status = 'pending'
      AND NOT EXISTS (SELECT 1 FROM friendships o WHERE o.user_id = ? AND o.friend_id = f.user_id)
   ORDER BY username COLLATE NOCASE`,
);

const insertDm = db.prepare<[number, number, string, number]>(
  'INSERT INTO direct_messages (sender_id, recipient_id, body, created_at) VALUES (?, ?, ?, ?)',
);

const dmHistory = db.prepare<[number, number, number, number, number], DmRow>(
  `SELECT id, sender_id, recipient_id, body, created_at FROM direct_messages
    WHERE (sender_id = ? AND recipient_id = ?) OR (sender_id = ? AND recipient_id = ?)
    ORDER BY id DESC LIMIT ?`,
);

const markRead = db.prepare<[number, number]>(
  'UPDATE direct_messages SET read = 1 WHERE sender_id = ? AND recipient_id = ? AND read = 0',
);

export function findUserByName(username: string): UserIdRow | undefined {
  return findUser.get(username);
}

export function areFriends(a: number, b: number): boolean {
  return relation.get(a, b)?.status === 'accepted';
}

export type FriendRequestResult = 'sent' | 'accepted' | 'already' | 'limit';

/** Sends a request, or accepts the other side's pending request to us. */
export const requestFriend = db.transaction((from: number, to: number): FriendRequestResult => {
  const mine = relation.get(from, to)?.status;
  if (mine === 'accepted') return 'already';
  const theirs = relation.get(to, from)?.status;
  if (theirs === 'pending' || theirs === 'accepted') {
    const now = Date.now();
    insertRelation.run(from, to, 'accepted', now);
    insertRelation.run(to, from, 'accepted', now);
    return 'accepted';
  }
  if (mine === 'pending') return 'already';
  if ((countFriends.get(from)?.n ?? 0) >= FRIENDS_MAX) return 'limit';
  insertRelation.run(from, to, 'pending', Date.now());
  return 'sent';
});

/** Accepts or declines `requester`'s pending request to `user`. Returns false when none exists. */
export const respondFriend = db.transaction((user: number, requester: number, accept: boolean): boolean => {
  if (relation.get(requester, user)?.status !== 'pending') return false;
  if (accept) {
    const now = Date.now();
    insertRelation.run(requester, user, 'accepted', now);
    insertRelation.run(user, requester, 'accepted', now);
  } else {
    deleteRelation.run(requester, user, requester, user);
  }
  return true;
});

/** Removes a friendship or cancels a request in either direction. */
export function removeFriend(a: number, b: number): void {
  deleteRelation.run(a, b, b, a);
}

export function friendsOf(userId: number): FriendEntry[] {
  return listFriends.all(userId, userId, userId).map((row) => ({
    userId: row.user_id,
    username: row.username,
    state: row.state,
    unread: row.unread,
  }));
}

export function saveDirectMessage(from: number, to: number, text: string): DirectMessage {
  const at = Date.now();
  const info = insertDm.run(from, to, text, at);
  return { id: Number(info.lastInsertRowid), fromUserId: from, toUserId: to, text, at };
}

/** Last messages between two users, oldest first; marks the ones `reader` received as read. */
export function directHistory(reader: number, other: number): DirectMessage[] {
  markRead.run(other, reader);
  return dmHistory
    .all(reader, other, other, reader, DM_HISTORY_LIMIT)
    .reverse()
    .map((row) => ({
      id: row.id,
      fromUserId: row.sender_id,
      toUserId: row.recipient_id,
      text: row.body,
      at: row.created_at,
    }));
}
