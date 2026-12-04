import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { IceServerConfig } from './protocol.js';
import { isRecord } from './util.js';

// Resolves to the server package root from both src/ (tsx) and dist/ (compiled).
const SERVER_ROOT = fileURLToPath(new URL('..', import.meta.url));

export const PORT = Number(process.env.PORT ?? 3001);
export const DATA_DIR = path.resolve(process.env.DATA_DIR ?? path.join(SERVER_ROOT, 'data'));
export const GAMES_DIR = path.resolve(process.env.GAMES_DIR ?? path.join(SERVER_ROOT, '..', 'games'));
export const CLIENT_DIST = path.resolve(
  process.env.CLIENT_DIST ?? path.join(SERVER_ROOT, '..', 'client', 'dist'),
);

fs.mkdirSync(DATA_DIR, { recursive: true });

/**
 * Uses JWT_SECRET from the environment, otherwise a random secret persisted
 * in the data directory so tokens survive restarts.
 */
function loadJwtSecret(): string {
  const fromEnv = process.env.JWT_SECRET;
  if (fromEnv && fromEnv.length >= 32) return fromEnv;
  if (fromEnv) console.warn('[config] JWT_SECRET shorter than 32 chars, ignoring it');

  const secretFile = path.join(DATA_DIR, 'jwt.secret');
  if (fs.existsSync(secretFile)) return fs.readFileSync(secretFile, 'utf8').trim();

  const secret = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(secretFile, secret, { mode: 0o600 });
  return secret;
}

export const JWT_SECRET = loadJwtSecret();

const DEFAULT_ICE_SERVERS: IceServerConfig[] = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

function isIceServer(value: unknown): value is IceServerConfig {
  if (!isRecord(value)) return false;
  const { urls, username, credential } = value;
  const urlsOk = typeof urls === 'string' || (Array.isArray(urls) && urls.every((u) => typeof u === 'string'));
  return urlsOk
    && (username === undefined || typeof username === 'string')
    && (credential === undefined || typeof credential === 'string');
}

/**
 * STUN/TURN servers handed to clients. Set ICE_SERVERS to a JSON array to add a TURN server, e.g.
 * [{"urls":"turn:turn.example.com:3478","username":"u","credential":"p"}].
 * Without TURN, peers that cannot reach each other fall back to the WebSocket relay.
 */
function loadIceServers(): IceServerConfig[] {
  const raw = process.env.ICE_SERVERS;
  if (!raw) return DEFAULT_ICE_SERVERS;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.every(isIceServer)) return parsed;
  } catch {
    // fall through
  }
  console.warn('[config] ICE_SERVERS is not a valid JSON array of ICE servers, using defaults');
  return DEFAULT_ICE_SERVERS;
}

export const ICE_SERVERS = loadIceServers();

export const ADMIN_USERS = new Set(
  (process.env.ADMIN_USERS ?? '')
    .split(',')
    .map((name) => name.trim().toLowerCase())
    .filter(Boolean),
);
