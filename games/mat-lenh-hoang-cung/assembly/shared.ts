// Constants, rule tables and the network packet layouts shared by dealer and view.
// Every packet is sent with net_send_reliable; unreliable net_send is not used.

export const MAX_SEATS: i32 = 8;
export const MIN_SEATS: i32 = 5;
export const ROUNDS: i32 = 5;
export const WIN_EDICTS: i32 = 3;
export const MAX_REJECTS: i32 = 3;
export const NONE: i32 = 255;

// Roles (dealer truth; the view only ever learns its own role).
export const ROLE_LOYAL: i32 = 0;
export const ROLE_TRAITOR: i32 = 1;
export const ROLE_CENSOR: i32 = 2;

// Phases.
export const PH_LOBBY: i32 = 0;
export const PH_ROLES: i32 = 1;
export const PH_PROPOSE: i32 = 2;
export const PH_VOTE: i32 = 3;
export const PH_VOTE_REVEAL: i32 = 4;
export const PH_MISSION: i32 = 5;
export const PH_MISSION_REVEAL: i32 = 6;
export const PH_OVER: i32 = 7;

// Edict results.
export const RES_NONE: i32 = 0;
export const RES_PASS: i32 = 1;
export const RES_FAIL: i32 = 2;
export const RES_CHAOS: i32 = 3;

export const WINNER_NONE: i32 = 0;
export const WINNER_LOYAL: i32 = 1;
export const WINNER_TRAITOR: i32 = 2;

export const DIFF_EASY: i32 = 0;
export const DIFF_HARD: i32 = 1;

// Timings in milliseconds.
export const T_ROLES: f32 = 5000.0;
export const T_PROPOSE: f32 = 30000.0;
export const T_VOTE: f32 = 15000.0;
export const T_VOTE_REVEAL: f32 = 2500.0;
export const T_MISSION: f32 = 10000.0;
export const T_MISSION_REVEAL: f32 = 3200.0;
export const T_SILENT: f32 = 5000.0;
export const T_HELLO: f32 = 500.0;
export const T_PING: f32 = 1000.0;
export const T_RESYNC: f32 = 1000.0;
export const STEP_MS: f32 = 16.666667;
export const MAX_STEPS: i32 = 8;

// ---------- Packet types ----------
// Client -> Seat 0 (dealer). The dealer always trusts the host-given fromIndex, never a payload seat.
//   MSG_HELLO   [0]=type                                                  len 1
//   MSG_PING    [0]=type                                                  len 1
//   MSG_PROPOSE [0]=type [1..2]=phaseId u16 LE [3]=team seat bitmask      len 4
//   MSG_VOTE    [0]=type [1..2]=phaseId u16 LE [3]=1 approve / 0 reject   len 4
//   MSG_SEAL    [0]=type [1..2]=phaseId u16 LE [3]=1 sabotage / 0 loyal   len 4
//   MSG_CHECK   [0]=type [1..2]=phaseId u16 LE [3]=target seat            len 4
//   MSG_MARK    [0]=type [1]=target seat or 255 to clear                  len 2
//   MSG_START   [0]=type [1]=difficulty (seat 0 only, applied locally)    len 2
//   MSG_REMATCH [0]=type (seat 0 only, applied locally)                   len 1
export const MSG_HELLO: i32 = 1;
export const MSG_PING: i32 = 2;
export const MSG_PROPOSE: i32 = 3;
export const MSG_VOTE: i32 = 4;
export const MSG_SEAL: i32 = 5;
export const MSG_CHECK: i32 = 6;
export const MSG_MARK: i32 = 7;
export const MSG_START: i32 = 8;
export const MSG_REMATCH: i32 = 9;
export const ACT_LEN: i32 = 4;

// Seat 0 -> each human seat, built separately per recipient so secrets stay private.
//   MSG_STATE layout (STATE_LEN bytes):
export const MSG_STATE: i32 = 20;
export const S_TYPE: i32 = 0; //        u8  MSG_STATE
export const S_PHASE_ID: i32 = 1; //    u16 LE, increments on every phase change
export const S_PHASE: i32 = 3; //       u8  PH_*
export const S_SEATS: i32 = 4; //       u8  seats at the table (humans + bots)
export const S_YOU: i32 = 5; //         u8  recipient seat
export const S_ROUND: i32 = 6; //       u8  current edict 0..4
export const S_LOYAL_WINS: i32 = 7; //  u8
export const S_TRAITOR_WINS: i32 = 8; //u8
export const S_REJECTS: i32 = 9; //     u8  consecutive rejected proposals
export const S_CHANCELLOR: i32 = 10; // u8  seat proposing this round
export const S_TEAM: i32 = 11; //       u8  proposed/active team bitmask
export const S_TEAM_SIZE: i32 = 12; //  u8  team size needed this round
export const S_TIMER: i32 = 13; //      u8  seconds left in the phase (ceil)
export const S_MY_ROLE: i32 = 14; //    u8  recipient's own role (ROLE_*)
export const S_TRAITORS: i32 = 15; //   u8  traitor bitmask: only for traitor recipients, or everyone at PH_OVER
export const S_CHECK_TARGET: i32 = 16;//u8  censor's checked seat (censor only) or 255
export const S_CHECK_RESULT: i32 = 17;//u8  0 loyal / 1 traitor (censor only) or 255
export const S_VOTED: i32 = 18; //      u8  bitmask of seats that have voted
export const S_APPROVE: i32 = 19; //    u8  approve bitmask, 0 until the vote is revealed
export const S_SEALED: i32 = 20; //     u8  bitmask of team seats that have stamped
export const S_SABOTAGE: i32 = 21; //   u8  sabotage count of the last mission, 255 until revealed
export const S_BOTS: i32 = 22; //       u8  bitmask of seats played by a bot right now
export const S_DIFF: i32 = 23; //       u8  DIFF_*
export const S_WINNER: i32 = 24; //     u8  WINNER_*
export const S_MATCH: i32 = 25; //      u8  match counter (rematches)
export const S_CONNECTED: i32 = 26; //  u8  bitmask of human seats heard recently
export const S_MY_VOTE: i32 = 27; //    u8  recipient's ballot this vote, 255 none
export const S_MY_SEAL: i32 = 28; //    u8  recipient's seal this mission, 255 none
export const S_CENSOR: i32 = 29; //     u8  censor seat: only to the censor, or everyone at PH_OVER
export const S_HIST_RES: i32 = 30; //   u8 x5 RES_* per edict
export const S_HIST_SAB: i32 = 35; //   u8 x5 sabotage count per edict
export const S_HIST_TEAM: i32 = 40; //  u8 x5 team bitmask per edict
export const S_MARKS: i32 = 45; //      u8 x8 suspicion mark per seat (target or 255)
export const S_HUMANS: i32 = 53; //     u8  number of human seats (playerCount)
export const S_LAST_VOTE_OK: i32 = 54;//u8  1 if the last revealed vote passed
export const S_RESERVED: i32 = 55; //   u8  0
export const STATE_LEN: i32 = 56;

export const NET_BUF_SIZE: i32 = 1024; // >= STATE_LEN and every action packet

// ---------- Rule tables ----------

// Team size per table size (5..8) and edict (0..4).
const TEAM_TABLE: StaticArray<u8> = [
  2, 3, 2, 3, 3, // 5 seats
  2, 3, 4, 3, 4, // 6 seats
  3, 4, 4, 5, 5, // 7 seats
  3, 4, 4, 5, 5, // 8 seats
];
const TRAITOR_TABLE: StaticArray<u8> = [2, 2, 3, 3];

/** Delegation size for a table of `seats` on edict `round`. */
export function teamSize(seats: i32, round: i32): i32 {
  const s = clampSeats(seats);
  const r = round < 0 ? 0 : (round >= ROUNDS ? ROUNDS - 1 : round);
  return <i32>TEAM_TABLE[(s - MIN_SEATS) * ROUNDS + r];
}

/** Hidden traitors for a table of `seats`. */
export function traitorCount(seats: i32): i32 {
  return <i32>TRAITOR_TABLE[clampSeats(seats) - MIN_SEATS];
}

/** Table size actually used: at least MIN_SEATS, bots fill the rest. */
export function clampSeats(n: i32): i32 {
  return n < MIN_SEATS ? MIN_SEATS : (n > MAX_SEATS ? MAX_SEATS : n);
}

/** Number of set bits. */
export function bits(mask: i32): i32 {
  return <i32>popcnt<u32>(<u32>mask);
}

/** Seat colours, one per seat. */
const SEAT_COLORS: StaticArray<i32> = [0x3f7fd9, 0x3fa37a, 0xe0a030, 0xc04a8a, 0x2bb5c4, 0x8a5ad9, 0xe06a3a, 0x9aa83a];
export function seatColor(seat: i32): i32 {
  return SEAT_COLORS[seat & 7];
}

// Palette.
export const C_BG: i32 = 0x2a0d0d;
export const C_LACQUER: i32 = 0x7a1c1c;
export const C_LACQUER_DARK: i32 = 0x5e1414;
export const C_GOLD: i32 = 0xe8b84a;
export const C_IVORY: i32 = 0xf3e6c8;
export const C_JADE: i32 = 0x3fa37a;
export const C_INK: i32 = 0x5a2a6a;
export const C_INK_LIGHT: i32 = 0xb070d0;
export const C_RED: i32 = 0xd8483a;
export const C_SHADOW: i32 = 0x1a0606;
export const C_PANEL: i32 = 0x220a0a;
