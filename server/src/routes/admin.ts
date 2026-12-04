import crypto from 'node:crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { db, type UserRow } from '../db.js';
import type {
  AdminUserEntry,
  AdminUsersResponse,
  GameSaveMeta,
  GameSavesResponse,
  ResetCodeResponse,
} from '../protocol.js';
import { authenticateRequest, isUserAdmin } from './auth.js';

const RESET_TTL_MS = 15 * 60 * 1000;

interface AdminUserRow extends UserRow {
  save_count: number;
}

interface AdminSaveRow {
  id: number;
  game_id: string;
  user_id: number;
  username: string;
  slot: string;
  shared: number;
  size_bytes: number;
  updated_at: number;
}

const selectUsersWithSaves = db.prepare<[], AdminUserRow>(`
  SELECT u.*, COUNT(s.id) AS save_count
  FROM users u
  LEFT JOIN game_saves s ON s.user_id = u.id
  GROUP BY u.id
  ORDER BY u.id ASC
`);
const findUserById = db.prepare<[number], UserRow>('SELECT * FROM users WHERE id = ?');
const deleteUserById = db.prepare<[number]>('DELETE FROM users WHERE id = ?');
const deleteUnusedResetsForUser = db.prepare<[number]>(
  'DELETE FROM password_resets WHERE user_id = ? AND used = 0',
);
const insertReset = db.prepare<[string, number, number, number]>(
  'INSERT INTO password_resets (code, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)',
);
const selectAllSaves = db.prepare<[], AdminSaveRow>(`
  SELECT s.id, s.game_id, s.user_id, u.username, s.slot, s.shared, LENGTH(s.data) AS size_bytes, s.updated_at
  FROM game_saves s
  JOIN users u ON u.id = s.user_id
  ORDER BY s.updated_at DESC
`);
const deleteSaveById = db.prepare<[number]>('DELETE FROM game_saves WHERE id = ?');

interface AdminRequest extends Request {
  adminUser?: UserRow;
}

function requireAdmin(req: AdminRequest, res: Response, next: NextFunction): void {
  const user = authenticateRequest(req);
  if (!user) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  if (!isUserAdmin(user)) {
    res.status(403).json({ error: 'Admin access required' });
    return;
  }
  req.adminUser = user;
  next();
}

export const adminRouter = Router();
adminRouter.use(requireAdmin);

adminRouter.get('/users', (_req, res) => {
  const users: AdminUserEntry[] = selectUsersWithSaves.all().map((row) => ({
    id: row.id,
    username: row.username,
    createdAt: row.created_at,
    isAdmin: isUserAdmin(row),
    saveCount: row.save_count,
  }));
  const body: AdminUsersResponse = { users };
  res.json(body);
});

adminRouter.post('/users/:id/reset-code', (req, res) => {
  const userId = Number(req.params.id);
  if (!Number.isInteger(userId) || userId <= 0) {
    res.status(400).json({ error: 'Invalid user id' });
    return;
  }
  const target = findUserById.get(userId);
  if (!target) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  const now = Date.now();
  const expiresAt = now + RESET_TTL_MS;
  const code = `RST-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  deleteUnusedResetsForUser.run(target.id);
  insertReset.run(code, target.id, expiresAt, now);
  const body: ResetCodeResponse = { code, username: target.username, expiresAt };
  res.status(201).json(body);
});

adminRouter.delete('/users/:id', (req: AdminRequest, res) => {
  const userId = Number(req.params.id);
  if (!Number.isInteger(userId) || userId <= 0) {
    res.status(400).json({ error: 'Invalid user id' });
    return;
  }
  if (req.adminUser?.id === userId) {
    res.status(400).json({ error: 'Cannot delete your own account' });
    return;
  }
  const info = deleteUserById.run(userId);
  if (info.changes === 0) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  res.json({ ok: true });
});

adminRouter.get('/saves', (_req, res) => {
  const saves: GameSaveMeta[] = selectAllSaves.all().map((row) => ({
    id: row.id,
    gameId: row.game_id,
    userId: row.user_id,
    username: row.username,
    slot: row.slot,
    shared: row.shared === 1,
    sizeBytes: row.size_bytes,
    updatedAt: row.updated_at,
  }));
  const body: GameSavesResponse = { saves };
  res.json(body);
});

adminRouter.delete('/saves/:id', (req, res) => {
  const saveId = Number(req.params.id);
  if (!Number.isInteger(saveId) || saveId <= 0) {
    res.status(400).json({ error: 'Invalid save id' });
    return;
  }
  const info = deleteSaveById.run(saveId);
  if (info.changes === 0) {
    res.status(404).json({ error: 'Save not found' });
    return;
  }
  res.json({ ok: true });
});
