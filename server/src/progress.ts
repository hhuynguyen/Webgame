import { db } from './db.js';

/** Highest campaign stage a game may report; guards the table against junk values. */
export const MAX_STAGE = 64;

const maxStageStmt = db.prepare<[string, number], { stage: number | null }>(
  'SELECT MAX(stage) AS stage FROM game_progress WHERE game_id = ? AND user_id = ?',
);
const clearStmt = db.prepare<[string, number, number, number, number]>(
  `INSERT INTO game_progress (game_id, user_id, stage, clears, first_cleared_at, last_cleared_at)
   VALUES (?, ?, ?, 1, ?, ?)
   ON CONFLICT (game_id, user_id, stage)
   DO UPDATE SET clears = clears + 1, last_cleared_at = excluded.last_cleared_at`,
);

/** Highest stage the user has cleared in a game, 0 when none. */
export function clearedStage(gameId: string, userId: number): number {
  return maxStageStmt.get(gameId, userId)?.stage ?? 0;
}

/** Credits a cleared stage to every listed user in one transaction. */
export const recordClear = db.transaction((gameId: string, userIds: readonly number[], stage: number): void => {
  const now = Date.now();
  for (const userId of userIds) clearStmt.run(gameId, userId, stage, now, now);
});
