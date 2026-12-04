import path from 'node:path';
import Database from 'better-sqlite3';
import { DATA_DIR } from './config.js';

export interface UserRow {
  id: number;
  username: string;
  password: string;
  created_at: string;
  is_admin: number;
}

export interface GameSaveRow {
  id: number;
  game_id: string;
  user_id: number;
  slot: string;
  shared: number;
  data: string;
  updated_at: number;
}

export interface GameRow {
  id: string;
  name: string;
  description: string | null;
  manifest_url: string;
  thumbnail_url: string | null;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  password TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- One row per direction. A pending request is (requester, target, 'pending');
-- accepting turns it into two 'accepted' rows.
CREATE TABLE IF NOT EXISTS friendships (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  friend_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('pending', 'accepted')),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, friend_id)
);
CREATE INDEX IF NOT EXISTS friendships_friend ON friendships(friend_id, status);

CREATE TABLE IF NOT EXISTS direct_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  read INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS dm_pair ON direct_messages(sender_id, recipient_id, id);
CREATE INDEX IF NOT EXISTS dm_unread ON direct_messages(recipient_id, read);

CREATE TABLE IF NOT EXISTS games (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  manifest_url TEXT NOT NULL,
  thumbnail_url TEXT
);

CREATE TABLE IF NOT EXISTS password_resets (
  code TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  used INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS game_saves (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  game_id TEXT NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slot TEXT NOT NULL,
  shared INTEGER NOT NULL DEFAULT 1,
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE(game_id, user_id, slot)
);
CREATE INDEX IF NOT EXISTS game_saves_lookup ON game_saves(game_id, updated_at DESC);

-- Campaign stages (chapters) a user has cleared, credited to everyone in the winning room.
CREATE TABLE IF NOT EXISTS game_progress (
  game_id TEXT NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  stage INTEGER NOT NULL,
  clears INTEGER NOT NULL DEFAULT 1,
  first_cleared_at INTEGER NOT NULL,
  last_cleared_at INTEGER NOT NULL,
  PRIMARY KEY (game_id, user_id, stage)
);
`;

export const db = new Database(path.join(DATA_DIR, 'hub.db'));
db.pragma('journal_mode = WAL');
db.pragma('synchronous = NORMAL');
db.pragma('foreign_keys = ON');
// Keep the page cache small (in KiB when negative) to respect the RAM budget.
db.pragma('cache_size = -1024');
db.exec(SCHEMA);

const userCols = db.prepare<[], { name: string }>('PRAGMA table_info(users)').all();
if (!userCols.some((c) => c.name === 'is_admin')) {
  db.exec('ALTER TABLE users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0');
}

export function closeDb(): void {
  if (db.open) db.close();
}
