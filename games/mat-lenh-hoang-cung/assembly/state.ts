// Authoritative match state, owned by Seat 0 (the dealer). Stored in fixed arrays so the
// dealer and the bot module can share it without import cycles or runtime allocation.
import { MAX_SEATS, ROUNDS } from "./shared";

// Integer fields, indexed by the G_* constants.
export const G = new StaticArray<i32>(32);
export const G_SEATS: i32 = 0;
export const G_HUMANS: i32 = 1;
export const G_PHASE: i32 = 2;
export const G_PHASE_ID: i32 = 3;
export const G_ROUND: i32 = 4;
export const G_LOYAL_WINS: i32 = 5;
export const G_TRAITOR_WINS: i32 = 6;
export const G_REJECTS: i32 = 7;
export const G_CHANCELLOR: i32 = 8;
export const G_TEAM: i32 = 9;
export const G_VOTED: i32 = 10;
export const G_APPROVE: i32 = 11; // secret ballots
export const G_APPROVE_PUB: i32 = 12; // revealed ballots
export const G_SEALED: i32 = 13;
export const G_SABOTAGE: i32 = 14; // secret seals
export const G_LAST_SAB: i32 = 15; // revealed count or 255
export const G_BOTS: i32 = 16; // human seats taken over by a bot
export const G_DIFF: i32 = 17;
export const G_WINNER: i32 = 18;
export const G_MATCH: i32 = 19;
export const G_CENSOR: i32 = 20;
export const G_CHECK_TARGET: i32 = 21;
export const G_CHECK_RESULT: i32 = 22;
export const G_VOTE_OK: i32 = 23;
export const G_HEARD: i32 = 24; // human seats heard at least once
export const G_SEED: i32 = 25;
export const G_DIRTY: i32 = 26;

/** Elapsed time in the current phase / time left, in ms. */
export const TIMER = new StaticArray<f32>(2);
export const T_LEFT: i32 = 0;
export const T_RESYNC_ACC: i32 = 1;

export const ROLE = new StaticArray<u8>(MAX_SEATS);
export const MARKS = new StaticArray<u8>(MAX_SEATS);
export const HIST_RES = new StaticArray<u8>(ROUNDS);
export const HIST_SAB = new StaticArray<u8>(ROUNDS);
export const HIST_TEAM = new StaticArray<u8>(ROUNDS);
export const HIST_APPROVE = new StaticArray<u8>(ROUNDS);
/** Milliseconds since each human seat was last heard from. */
export const SILENT = new StaticArray<f32>(MAX_SEATS);
/** Bot action countdown per seat: < 0 means not scheduled, -2 means already acted. */
export const BOT_WAIT = new StaticArray<f32>(MAX_SEATS);
/** Public suspicion per seat, rebuilt from the edict history. */
export const SUS = new StaticArray<f32>(MAX_SEATS);

/** True when `seat` is played by the dealer's bot right now. */
export function isBotSeat(seat: i32): bool {
  if (seat >= G[G_HUMANS]) return true;
  return ((G[G_BOTS] >> seat) & 1) != 0;
}

/** All seats at the table as a bitmask. */
export function allMask(): i32 {
  return (1 << G[G_SEATS]) - 1;
}
