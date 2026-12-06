import fs from 'node:fs';
import path from 'node:path';
import { GAMES_DIR } from './config.js';
import { db, type GameRow } from './db.js';
import type { GameInfo, GameKind } from './protocol.js';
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
  kind: GameKind;
  playUrl: string | null;
  /** Web game embedded as a credentialless iframe (`"credentialless": true`), exempt from the hub's COEP. */
  credentialless: boolean;
  /** HS256 secret shared with a web game that accepts hub single sign-on (`"sso": true`). */
  ssoSecret: string | null;
}

/** Extra per-game data that is not stored in SQLite. */
type RuntimeMeta = Pick<ManifestMeta, 'maxPlayers' | 'kind' | 'playUrl' | 'credentialless'>;

/** Only absolute http(s) URLs: a web game must live on its own origin, never inside the hub's. */
function parsePlayUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.length === 0) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

/** `GAME_URL_<ID>` (id upper-cased, `-` -> `_`) overrides a web game's `url`, e.g. GAME_URL_CRAWL. */
function envPlayUrl(id: string): string | undefined {
  return process.env[`GAME_URL_${id.toUpperCase().replace(/-/g, '_')}`];
}

const SSO_SECRET_MIN = 32;

/** `GAME_SSO_SECRET_<ID>`: secret for a web game with `"sso": true`; SSO stays off without it. */
function envSsoSecret(id: string): string | null {
  const secret = process.env[`GAME_SSO_SECRET_${id.toUpperCase().replace(/-/g, '_')}`];
  if (!secret) return null;
  if (secret.length >= SSO_SECRET_MIN) return secret;
  console.warn(`[games] GAME_SSO_SECRET for "${id}" is shorter than ${SSO_SECRET_MIN} chars, SSO disabled`);
  return null;
}

function parseKind(value: unknown): GameKind | null {
  if (value === undefined || value === 'wasm') return 'wasm';
  return value === 'web' ? 'web' : null;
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
    const kind = parseKind(raw.kind);
    if (!kind) {
      console.warn(`[games] ${file}: "kind" must be "wasm" or "web"`);
      return null;
    }
    let playUrl: string | null = null;
    if (kind === 'web') {
      const rawUrl = envPlayUrl(dirName) ?? raw.url;
      playUrl = parsePlayUrl(rawUrl);
      if (!playUrl) {
        console.warn(`[games] ${file}: web game needs an absolute http(s) "url" (or GAME_URL_* env), skipping`);
        return null;
      }
    }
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
      kind,
      playUrl,
      credentialless: kind === 'web' && raw.credentialless === true,
      ssoSecret: kind === 'web' && raw.sso === true ? envSsoSecret(dirName) : null,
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
let ssoSecrets = new Map<string, string>();

/** Scans GAMES_DIR for `<id>/game.json`, upserts them into SQLite, rebuilds the in-memory catalog. */
export function loadGameCatalog(): number {
  const runtimeById = new Map<string, RuntimeMeta>();
  const nextSso = new Map<string, string>();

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
      runtimeById.set(meta.id, {
        maxPlayers: meta.maxPlayers,
        kind: meta.kind,
        playUrl: meta.playUrl,
        credentialless: meta.credentialless,
      });
      if (meta.ssoSecret) nextSso.set(meta.id, meta.ssoSecret);
    }
  }

  const next = new Map<string, GameInfo>();
  for (const row of selectGames.all()) {
    const runtime = runtimeById.get(row.id);
    if (runtime === undefined) {
      deleteGame.run(row.id);
      continue;
    }
    next.set(row.id, {
      id: row.id,
      name: row.name,
      description: row.description,
      manifestUrl: row.manifest_url,
      thumbnailUrl: row.thumbnail_url,
      ...runtime,
    });
  }
  catalog = next;
  ssoSecrets = nextSso;
  return catalog.size;
}

export function listGames(): GameInfo[] {
  return [...catalog.values()];
}

export function getGame(id: string): GameInfo | undefined {
  return catalog.get(id);
}

export function getSsoSecret(id: string): string | undefined {
  return ssoSecrets.get(id);
}
