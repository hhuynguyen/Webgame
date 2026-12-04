import bcrypt from 'bcrypt';
import { Router, type Request } from 'express';
import jwt from 'jsonwebtoken';
import { ADMIN_USERS, JWT_SECRET } from '../config.js';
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
const updatePassword = db.prepare<[string, number]>('UPDATE users SET password = ? WHERE id = ?');

interface ResetRow {
  code: string;
  user_id: number;
  expires_at: number;
  used: number;
}
const findResetCode = db.prepare<[string], ResetRow>('SELECT code, user_id, expires_at, used FROM password_resets WHERE code = ?');
const markResetUsed = db.prepare<[string]>('UPDATE password_resets SET used = 1 WHERE code = ?');

export function isUserAdmin(row: UserRow): boolean {
  return row.is_admin === 1 || row.id === 1 || ADMIN_USERS.has(row.username.toLowerCase());
}

function validatePassword(password: unknown): string | null {
  if (typeof password !== 'string' || password.length < PASSWORD_MIN) {
    return `Password must be at least ${PASSWORD_MIN} characters`;
  }
  if (Buffer.byteLength(password, 'utf8') > PASSWORD_MAX_BYTES) {
    return `Password must be at most ${PASSWORD_MAX_BYTES} bytes`;
  }
  return null;
}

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
  return { id: row.id, username: row.username, createdAt: row.created_at, isAdmin: isUserAdmin(row) };
}

export function authenticateRequest(req: Request): UserRow | null {
  const token = bearerToken(req);
  const auth = token ? verifyToken(token) : null;
  return auth ? findById.get(auth.id) ?? null : null;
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
  const row = authenticateRequest(req);
  if (!row) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  const body: MeResponse = { user: toPublicUser(row) };
  res.json(body);
});

authRouter.post('/change-password', async (req, res) => {
  const row = authenticateRequest(req);
  if (!row) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  if (!isRecord(req.body)) {
    res.status(400).json({ error: 'Invalid request body' });
    return;
  }
  const { currentPassword, newPassword } = req.body;
  if (typeof currentPassword !== 'string') {
    res.status(400).json({ error: 'Current password is required' });
    return;
  }
  const pwErr = validatePassword(newPassword);
  if (pwErr || typeof newPassword !== 'string') {
    res.status(400).json({ error: pwErr ?? 'Invalid new password' });
    return;
  }
  const ok = await bcrypt.compare(currentPassword, row.password);
  if (!ok) {
    res.status(401).json({ error: 'Current password is incorrect' });
    return;
  }
  const hash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
  updatePassword.run(hash, row.id);
  res.json({ ok: true });
});

authRouter.post('/reset-password', async (req, res) => {
  if (!isRecord(req.body)) {
    res.status(400).json({ error: 'Invalid request body' });
    return;
  }
  const { username, code, newPassword } = req.body;
  if (typeof username !== 'string' || typeof code !== 'string') {
    res.status(400).json({ error: 'Username and reset code are required' });
    return;
  }
  const pwErr = validatePassword(newPassword);
  if (pwErr || typeof newPassword !== 'string') {
    res.status(400).json({ error: pwErr ?? 'Invalid new password' });
    return;
  }
  const row = findByUsername.get(username.trim());
  const normalizedCode = code.trim().toUpperCase();
  const reset = row ? findResetCode.get(normalizedCode) : undefined;
  if (!row || !reset || reset.user_id !== row.id || reset.used !== 0 || reset.expires_at <= Date.now()) {
    res.status(400).json({ error: 'Invalid or expired reset code' });
    return;
  }
  const hash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
  markResetUsed.run(reset.code);
  updatePassword.run(hash, row.id);
  const updated = findById.get(row.id);
  if (!updated) throw new Error('User lookup failed after reset');
  const body: AuthResponse = { token: issueToken(updated), user: toPublicUser(updated) };
  res.json(body);
});
