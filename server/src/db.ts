import path from 'node:path';
import Database from 'better-sqlite3';
import { DATA_DIR } from './config.js';

export interface UserRow {
  id: number;
  username: string;
  password: string;
  created_at: string;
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

CREATE TABLE IF NOT EXISTS games (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  manifest_url TEXT NOT NULL,
  thumbnail_url TEXT
);
`;

export const db = new Database(path.join(DATA_DIR, 'hub.db'));
db.pragma('journal_mode = WAL');
db.pragma('synchronous = NORMAL');
// Keep the page cache small (in KiB when negative) to respect the RAM budget.
db.pragma('cache_size = -1024');
db.exec(SCHEMA);

export function closeDb(): void {
  if (db.open) db.close();
}
