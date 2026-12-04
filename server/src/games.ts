import fs from 'node:fs';
import path from 'node:path';
import { GAMES_DIR } from './config.js';
import { db, type GameRow } from './db.js';
import type { GameInfo } from './protocol.js';
import { isRecord } from './util.js';

const GAME_ID_RE = /^[a-z0-9][a-z0-9-]{0,31}$/;
const DEFAULT_MAX_PLAYERS = 8;
const MAX_PLAYERS_LIMIT = 16;

interface ManifestMeta {
  id: string;
  name: string;
  description: string | null;
  maxPlayers: number;
  thumbnail: string | null;
}

function readManifest(dirName: string): ManifestMeta | null {
  const file = path.join(GAMES_DIR, dirName, 'game.json');
  if (!fs.existsSync(file)) return null;
  try {
    const raw: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!isRecord(raw) || raw.id !== dirName || typeof raw.name !== 'string') {
      console.warn(`[games] ${file}: "id" must equal folder name and "name" is required`);
      return null;
    }
    if (raw.disabled === true) return null;
    const maxPlayers =
      typeof raw.maxPlayers === 'number' && Number.isInteger(raw.maxPlayers)
        ? Math.min(Math.max(raw.maxPlayers, 1), MAX_PLAYERS_LIMIT)
        : DEFAULT_MAX_PLAYERS;
    return {
      id: dirName,
      name: raw.name,
      description: typeof raw.description === 'string' ? raw.description : null,
      maxPlayers,
      thumbnail: typeof raw.thumbnail === 'string' ? raw.thumbnail : null,
    };
  } catch (err) {
    console.warn(`[games] cannot read ${file}:`, err);
    return null;
  }
}

const upsertGame = db.prepare<[string, string, string | null, string, string | null]>(
  `INSERT INTO games (id, name, description, manifest_url, thumbnail_url)
   VALUES (?, ?, ?, ?, ?)
   ON CONFLICT(id) DO UPDATE SET
     name = excluded.name,
     description = excluded.description,
     manifest_url = excluded.manifest_url,
     thumbnail_url = excluded.thumbnail_url`,
);
const selectGames = db.prepare<[], GameRow>('SELECT * FROM games ORDER BY name');
const deleteGame = db.prepare<[string]>('DELETE FROM games WHERE id = ?');

let catalog = new Map<string, GameInfo>();

/** Scans GAMES_DIR for `<id>/game.json`, upserts them into SQLite, rebuilds the in-memory catalog. */
export function loadGameCatalog(): number {
  const maxPlayersById = new Map<string, number>();

  if (fs.existsSync(GAMES_DIR)) {
    for (const entry of fs.readdirSync(GAMES_DIR, { withFileTypes: true })) {
      if (!entry.isDirectory() || !GAME_ID_RE.test(entry.name)) continue;
      const meta = readManifest(entry.name);
      if (!meta) continue;
      const base = `/games/${meta.id}/`;
      upsertGame.run(
        meta.id,
        meta.name,
        meta.description,
        `${base}game.json`,
        meta.thumbnail ? `${base}${meta.thumbnail}` : null,
      );
      maxPlayersById.set(meta.id, meta.maxPlayers);
    }
  }

  const next = new Map<string, GameInfo>();
  for (const row of selectGames.all()) {
    const maxPlayers = maxPlayersById.get(row.id);
    if (maxPlayers === undefined) {
      deleteGame.run(row.id);
      continue;
    }
    next.set(row.id, {
      id: row.id,
      name: row.name,
      description: row.description,
      manifestUrl: row.manifest_url,
      thumbnailUrl: row.thumbnail_url,
      maxPlayers,
    });
  }
  catalog = next;
  return catalog.size;
}

export function listGames(): GameInfo[] {
  return [...catalog.values()];
}

export function getGame(id: string): GameInfo | undefined {
  return catalog.get(id);
}
