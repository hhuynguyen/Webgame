import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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
