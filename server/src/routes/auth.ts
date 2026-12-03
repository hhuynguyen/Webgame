import bcrypt from 'bcrypt';
import { Router, type Request } from 'express';
import jwt from 'jsonwebtoken';
import { JWT_SECRET } from '../config.js';
import { db, type UserRow } from '../db.js';
import type { AuthResponse, MeResponse, PublicUser } from '../protocol.js';
import { isRecord } from '../util.js';

const USERNAME_RE = /^[a-zA-Z0-9_]{3,20}$/;
const PASSWORD_MIN = 6;
const PASSWORD_MAX_BYTES = 72; // bcrypt ignores bytes past 72
const BCRYPT_ROUNDS = 10;
const TOKEN_TTL = '7d';

// Compared against when the user does not exist, so login timing does not reveal usernames.
const DUMMY_HASH = bcrypt.hashSync('timing-equalizer', BCRYPT_ROUNDS);

const findByUsername = db.prepare<[string], UserRow>('SELECT * FROM users WHERE username = ?');
const findById = db.prepare<[number], UserRow>('SELECT * FROM users WHERE id = ?');
const insertUser = db.prepare<[string, string]>(
  'INSERT INTO users (username, password) VALUES (?, ?)',
);

export interface AuthUser {
  id: number;
  username: string;
}

interface Credentials {
  username: string;
  password: string;
}

function parseCredentials(body: unknown): Credentials | string {
  if (!isRecord(body)) return 'Invalid request body';
  const { username, password } = body;
  if (typeof username !== 'string' || !USERNAME_RE.test(username)) {
    return 'Username must be 3-20 characters: letters, digits, underscore';
  }
  if (typeof password !== 'string' || password.length < PASSWORD_MIN) {
    return `Password must be at least ${PASSWORD_MIN} characters`;
  }
  if (Buffer.byteLength(password, 'utf8') > PASSWORD_MAX_BYTES) {
    return `Password must be at most ${PASSWORD_MAX_BYTES} bytes`;
  }
  return { username, password };
}

function toPublicUser(row: UserRow): PublicUser {
  return { id: row.id, username: row.username, createdAt: row.created_at };
}

function issueToken(row: UserRow): string {
  return jwt.sign({ username: row.username }, JWT_SECRET, {
    algorithm: 'HS256',
    subject: String(row.id),
    expiresIn: TOKEN_TTL,
  });
}

/** Returns the user encoded in a valid token, or null. Used by HTTP routes and WS signaling. */
export function verifyToken(token: string): AuthUser | null {
  try {
    const payload = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
    if (typeof payload === 'string') return null;
    const id = Number(payload.sub);
    const username: unknown = payload.username;
    if (!Number.isInteger(id) || typeof username !== 'string') return null;
    return { id, username };
  } catch {
    return null;
  }
}

function bearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return null;
  return header.slice('Bearer '.length).trim() || null;
}

export const authRouter = Router();

authRouter.post('/register', async (req, res) => {
  const creds = parseCredentials(req.body);
  if (typeof creds === 'string') {
    res.status(400).json({ error: creds });
    return;
  }
  if (findByUsername.get(creds.username)) {
    res.status(409).json({ error: 'Username already taken' });
    return;
  }

  const hash = await bcrypt.hash(creds.password, BCRYPT_ROUNDS);
  let row: UserRow | undefined;
  try {
    const info = insertUser.run(creds.username, hash);
    row = findById.get(Number(info.lastInsertRowid));
  } catch {
    // UNIQUE race between check and insert.
    res.status(409).json({ error: 'Username already taken' });
    return;
  }
  if (!row) throw new Error('User insert failed');

  const body: AuthResponse = { token: issueToken(row), user: toPublicUser(row) };
  res.status(201).json(body);
});

authRouter.post('/login', async (req, res) => {
  const creds = parseCredentials(req.body);
  if (typeof creds === 'string') {
    res.status(400).json({ error: 'Invalid username or password' });
    return;
  }
  const row = findByUsername.get(creds.username);
  const ok = await bcrypt.compare(creds.password, row?.password ?? DUMMY_HASH);
  if (!row || !ok) {
    res.status(401).json({ error: 'Invalid username or password' });
    return;
  }
  const body: AuthResponse = { token: issueToken(row), user: toPublicUser(row) };
  res.json(body);
});

authRouter.get('/me', (req, res) => {
  const token = bearerToken(req);
  const auth = token ? verifyToken(token) : null;
  const row = auth ? findById.get(auth.id) : undefined;
  if (!row) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  const body: MeResponse = { user: toPublicUser(row) };
  res.json(body);
});
