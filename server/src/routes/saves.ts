import express, { Router } from 'express';
import { db, type GameSaveRow } from '../db.js';
import type { GameSaveDataResponse, GameSaveMeta, GameSavesResponse } from '../protocol.js';
import { isRecord } from '../util.js';
import { authenticateRequest, isUserAdmin } from './auth.js';

const GAME_ID_RE = /^[a-z0-9][a-z0-9-]{0,31}$/;
const SLOT_RE = /^[a-zA-Z0-9_-]{1,32}$/;
const MAX_SAVE_CHARS = 350_000;

interface SaveMetaRow {
  id: number;
  game_id: string;
  user_id: number;
  username: string;
  slot: string;
  shared: number;
  size_bytes: number;
  updated_at: number;
}

const selectSavesForGame = db.prepare<[string, number], SaveMetaRow>(`
  SELECT s.id, s.game_id, s.user_id, u.username, s.slot, s.shared, LENGTH(s.data) AS size_bytes, s.updated_at
  FROM game_saves s
  JOIN users u ON u.id = s.user_id
  WHERE s.game_id = ? AND (s.user_id = ? OR s.shared = 1)
  ORDER BY s.updated_at DESC
`);
const findSaveById = db.prepare<[number, string], GameSaveRow>(
  'SELECT * FROM game_saves WHERE id = ? AND game_id = ?',
);
const upsertSave = db.prepare<[string, number, string, number, string, number]>(`
  INSERT INTO game_saves (game_id, user_id, slot, shared, data, updated_at)
  VALUES (?, ?, ?, ?, ?, ?)
  ON CONFLICT(game_id, user_id, slot) DO UPDATE SET
    shared = excluded.shared,
    data = excluded.data,
    updated_at = excluded.updated_at
`);
const findSaveMetaBySlot = db.prepare<[string, number, string], SaveMetaRow>(`
  SELECT s.id, s.game_id, s.user_id, u.username, s.slot, s.shared, LENGTH(s.data) AS size_bytes, s.updated_at
  FROM game_saves s
  JOIN users u ON u.id = s.user_id
  WHERE s.game_id = ? AND s.user_id = ? AND s.slot = ?
`);
const deleteSaveById = db.prepare<[number]>('DELETE FROM game_saves WHERE id = ?');

function toMeta(row: SaveMetaRow): GameSaveMeta {
  return {
    id: row.id,
    gameId: row.game_id,
    userId: row.user_id,
    username: row.username,
    slot: row.slot,
    shared: row.shared === 1,
    sizeBytes: row.size_bytes,
    updatedAt: row.updated_at,
  };
}

export const savesRouter = Router();
savesRouter.use(express.json({ limit: '512kb' }));

savesRouter.get('/:gameId', (req, res) => {
  const user = authenticateRequest(req);
  if (!user) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  const { gameId } = req.params;
  if (!GAME_ID_RE.test(gameId)) {
    res.status(400).json({ error: 'Invalid game id' });
    return;
  }
  const body: GameSavesResponse = {
    saves: selectSavesForGame.all(gameId, user.id).map(toMeta),
  };
  res.json(body);
});

savesRouter.get('/:gameId/load/:id', (req, res) => {
  const user = authenticateRequest(req);
  if (!user) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  const { gameId } = req.params;
  const saveId = Number(req.params.id);
  if (!GAME_ID_RE.test(gameId) || !Number.isInteger(saveId) || saveId <= 0) {
    res.status(400).json({ error: 'Invalid parameters' });
    return;
  }
  const row = findSaveById.get(saveId, gameId);
  if (!row || (row.user_id !== user.id && row.shared !== 1)) {
    res.status(404).json({ error: 'Save not found' });
    return;
  }
  const body: GameSaveDataResponse = {
    id: row.id,
    gameId: row.game_id,
    slot: row.slot,
    shared: row.shared === 1,
    data: row.data,
    updatedAt: row.updated_at,
  };
  res.json(body);
});

savesRouter.put('/:gameId/:slot', (req, res) => {
  const user = authenticateRequest(req);
  if (!user) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  const { gameId, slot } = req.params;
  if (!GAME_ID_RE.test(gameId) || !SLOT_RE.test(slot)) {
    res.status(400).json({ error: 'Invalid game id or slot name' });
    return;
  }
  if (!isRecord(req.body) || typeof req.body.data !== 'string' || req.body.data.length > MAX_SAVE_CHARS) {
    res.status(400).json({ error: 'Invalid save payload' });
    return;
  }
  const shared = req.body.shared === false ? 0 : 1;
  const now = Date.now();
  upsertSave.run(gameId, user.id, slot, shared, req.body.data, now);
  const meta = findSaveMetaBySlot.get(gameId, user.id, slot);
  if (!meta) throw new Error('Save lookup failed after upsert');
  res.json(toMeta(meta));
});

savesRouter.delete('/:gameId/:id', (req, res) => {
  const user = authenticateRequest(req);
  if (!user) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  const { gameId } = req.params;
  const saveId = Number(req.params.id);
  if (!GAME_ID_RE.test(gameId) || !Number.isInteger(saveId) || saveId <= 0) {
    res.status(400).json({ error: 'Invalid parameters' });
    return;
  }
  const row = findSaveById.get(saveId, gameId);
  if (!row) {
    res.status(404).json({ error: 'Save not found' });
    return;
  }
  if (row.user_id !== user.id && !isUserAdmin(user)) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }
  deleteSaveById.run(row.id);
  res.json({ ok: true });
});
