// The authoritative dealer (Seat 0, network model A). Holds the true state, validates every
// action against the host-given sender seat, runs bots and timers, and sends each human seat
// its own MSG_STATE so roles and ballots stay secret.
import { netSendReliable, randU32 } from "./host";
import {
  ACT_LEN, MAX_REJECTS, MAX_SEATS, MSG_CHECK, MSG_HELLO, MSG_MARK, MSG_PING, MSG_PROPOSE,
  MSG_REMATCH, MSG_SEAL, MSG_START, MSG_STATE, MSG_VOTE, NONE, PH_LOBBY, PH_MISSION,
  PH_MISSION_REVEAL, PH_OVER, PH_PROPOSE, PH_ROLES, PH_VOTE, PH_VOTE_REVEAL, RES_CHAOS, RES_FAIL,
  RES_NONE, RES_PASS, ROLE_CENSOR, ROLE_LOYAL, ROLE_TRAITOR, ROUNDS, STATE_LEN, S_APPROVE, S_BOTS,
  S_CENSOR, S_CHANCELLOR, S_CHECK_RESULT, S_CHECK_TARGET, S_CONNECTED, S_DIFF, S_HIST_RES,
  S_HIST_SAB, S_HIST_TEAM, S_HUMANS, S_LAST_VOTE_OK, S_LOYAL_WINS, S_MARKS, S_MATCH, S_MY_ROLE,
  S_MY_SEAL, S_MY_VOTE, S_PHASE, S_PHASE_ID, S_REJECTS, S_RESERVED, S_ROUND, S_SABOTAGE, S_SEALED,
  S_SEATS, S_TEAM, S_TEAM_SIZE, S_TIMER, S_TRAITORS, S_TRAITOR_WINS, S_TYPE, S_VOTED, S_WINNER,
  S_YOU, T_MISSION, T_MISSION_REVEAL, T_PROPOSE, T_RESYNC, T_ROLES, T_SILENT, T_VOTE,
  T_VOTE_REVEAL, WINNER_LOYAL, WINNER_NONE, WINNER_TRAITOR, WIN_EDICTS, bits, clampSeats,
  teamSize, traitorCount,
} from "./shared";
import {
  BOT_WAIT, G, G_APPROVE, G_APPROVE_PUB, G_BOTS, G_CENSOR, G_CHANCELLOR, G_CHECK_RESULT,
  G_CHECK_TARGET, G_DIFF, G_DIRTY, G_HEARD, G_HUMANS, G_LAST_SAB, G_LOYAL_WINS, G_MATCH, G_PHASE,
  G_PHASE_ID, G_REJECTS, G_ROUND, G_SABOTAGE, G_SEALED, G_SEATS, G_SEED, G_TEAM, G_TRAITOR_WINS,
  G_VOTED, G_VOTE_OK, G_WINNER, HIST_APPROVE, HIST_RES, HIST_SAB, HIST_TEAM, MARKS, ROLE, SILENT,
  TIMER, T_LEFT, T_RESYNC_ACC, allMask, isBotSeat,
} from "./state";
import { botCheck, botDelay, botMark, botPropose, botSeal, botSeed, botVote, recomputeSuspicion } from "./bot";

const OUT: usize = memory.data(64);
const LOCAL: usize = memory.data(64);
let localPending: bool = false;
const SHUFFLE = new StaticArray<i32>(MAX_SEATS);

/** Resets the dealer into the lobby for `humans` connected seats. */
export function dealerInit(humans: i32, seed: i32): void {
  G[G_HUMANS] = humans;
  G[G_SEATS] = clampSeats(humans);
  G[G_SEED] = seed;
  G[G_MATCH] = 0;
  G[G_DIFF] = 1;
  G[G_HEARD] = 1;
  G[G_BOTS] = 0;
  G[G_PHASE_ID] = 0;
  for (let s = 0; s < MAX_SEATS; s++) {
    SILENT[s] = <f32>0.0;
    MARKS[s] = <u8>NONE;
    ROLE[s] = <u8>ROLE_LOYAL;
  }
  resetMatchFields();
  setPhase(PH_LOBBY, <f32>0.0);
  broadcast();
}

function resetMatchFields(): void {
  G[G_ROUND] = 0;
  G[G_LOYAL_WINS] = 0;
  G[G_TRAITOR_WINS] = 0;
  G[G_REJECTS] = 0;
  G[G_TEAM] = 0;
  G[G_VOTED] = 0;
  G[G_APPROVE] = 0;
  G[G_APPROVE_PUB] = 0;
  G[G_SEALED] = 0;
  G[G_SABOTAGE] = 0;
  G[G_LAST_SAB] = NONE;
  G[G_WINNER] = WINNER_NONE;
  G[G_CHECK_TARGET] = NONE;
  G[G_CHECK_RESULT] = NONE;
  G[G_CENSOR] = NONE;
  G[G_VOTE_OK] = 0;
  G[G_CHANCELLOR] = 0;
  for (let r = 0; r < ROUNDS; r++) {
    HIST_RES[r] = <u8>RES_NONE;
    HIST_SAB[r] = 0;
    HIST_TEAM[r] = 0;
    HIST_APPROVE[r] = 0;
  }
  for (let s = 0; s < MAX_SEATS; s++) MARKS[s] = <u8>NONE;
}

function setPhase(p: i32, t: f32): void {
  G[G_PHASE] = p;
  G[G_PHASE_ID] = (G[G_PHASE_ID] + 1) & 0xffff;
  TIMER[T_LEFT] = t;
  for (let s = 0; s < MAX_SEATS; s++) BOT_WAIT[s] = <f32>-1.0;
  G[G_DIRTY] = 1;
}

/** Deals roles (secret, local rand_u32) and starts a match. */
function startMatch(diff: i32): void {
  resetMatchFields();
  G[G_DIFF] = diff & 1;
  const seats = G[G_SEATS];
  const mix = G[G_SEED] ^ (G[G_MATCH] * 0x9e3779b1);
  botSeed(mix);
  for (let s = 0; s < seats; s++) SHUFFLE[s] = s;
  for (let i = seats - 1; i > 0; i--) {
    const j = <i32>(<u32>randU32() % <u32>(i + 1));
    const t = SHUFFLE[i];
    SHUFFLE[i] = SHUFFLE[j];
    SHUFFLE[j] = t;
  }
  const k = traitorCount(seats);
  for (let i = 0; i < seats; i++) ROLE[SHUFFLE[i]] = <u8>(i < k ? ROLE_TRAITOR : ROLE_LOYAL);
  const censor = SHUFFLE[k + <i32>(<u32>randU32() % <u32>(seats - k))];
  ROLE[censor] = <u8>ROLE_CENSOR;
  G[G_CENSOR] = censor;
  G[G_CHANCELLOR] = <i32>(<u32>randU32() % <u32>seats);
  // Human seats that have not said HELLO yet are played by a bot until they arrive.
  let bots = 0;
  for (let s = 1; s < G[G_HUMANS]; s++) {
    if (((G[G_HEARD] >> s) & 1) == 0 || SILENT[s] > T_SILENT) bots |= 1 << s;
  }
  G[G_BOTS] = bots;
  recomputeSuspicion();
  setPhase(PH_ROLES, T_ROLES);
}

// ---------- Actions (all validated) ----------

/** Chancellor proposes a team. Returns true when accepted. */
export function applyPropose(seat: i32, mask: i32): bool {
  if (G[G_PHASE] != PH_PROPOSE || seat != G[G_CHANCELLOR]) return false;
  if ((mask & ~allMask()) != 0) return false;
  if (bits(mask) != teamSize(G[G_SEATS], G[G_ROUND])) return false;
  G[G_TEAM] = mask;
  G[G_VOTED] = 0;
  G[G_APPROVE] = 0;
  G[G_APPROVE_PUB] = 0;
  setPhase(PH_VOTE, T_VOTE);
  return true;
}

/** One ballot. Returns true when accepted. */
export function applyVote(seat: i32, approve: bool): bool {
  if (G[G_PHASE] != PH_VOTE || seat < 0 || seat >= G[G_SEATS]) return false;
  const bit = 1 << seat;
  if (G[G_VOTED] & bit) return false;
  G[G_VOTED] |= bit;
  if (approve) G[G_APPROVE] |= bit;
  G[G_DIRTY] = 1;
  if (G[G_VOTED] == allMask()) {
    G[G_APPROVE_PUB] = G[G_APPROVE];
    G[G_VOTE_OK] = bits(G[G_APPROVE]) * 2 > G[G_SEATS] ? 1 : 0;
    setPhase(PH_VOTE_REVEAL, T_VOTE_REVEAL);
  }
  return true;
}

/** One secret seal from a team member. Loyal seats cannot sabotage. */
export function applySeal(seat: i32, sabotage: i32): bool {
  if (G[G_PHASE] != PH_MISSION || seat < 0 || seat >= G[G_SEATS]) return false;
  if (sabotage != 0 && sabotage != 1) return false;
  const bit = 1 << seat;
  if ((G[G_TEAM] & bit) == 0 || (G[G_SEALED] & bit) != 0) return false;
  if (sabotage == 1 && <i32>ROLE[seat] != ROLE_TRAITOR) return false;
  G[G_SEALED] |= bit;
  if (sabotage == 1) G[G_SABOTAGE] |= bit;
  G[G_DIRTY] = 1;
  if (G[G_SEALED] == G[G_TEAM]) {
    G[G_LAST_SAB] = bits(G[G_SABOTAGE]);
    setPhase(PH_MISSION_REVEAL, T_MISSION_REVEAL);
  }
  return true;
}

/** The censor's one secret faction check (from the second edict on). */
export function applyCheck(seat: i32, target: i32): bool {
  const ph = G[G_PHASE];
  if (ph != PH_PROPOSE && ph != PH_VOTE) return false;
  if (seat != G[G_CENSOR] || G[G_CHECK_TARGET] != NONE || G[G_ROUND] < 1) return false;
  if (target < 0 || target >= G[G_SEATS] || target == seat) return false;
  G[G_CHECK_TARGET] = target;
  G[G_CHECK_RESULT] = <i32>ROLE[target] == ROLE_TRAITOR ? 1 : 0;
  G[G_DIRTY] = 1;
  return true;
}

/** Public suspicion mark from `seat` onto `target` (NONE clears). */
export function applyMark(seat: i32, target: i32): bool {
  const ph = G[G_PHASE];
  if (ph == PH_LOBBY) return false;
  if (target != NONE && (target < 0 || target >= G[G_SEATS] || target == seat)) return false;
  MARKS[seat] = <u8>target;
  G[G_DIRTY] = 1;
  return true;
}

function advanceChancellor(): void {
  G[G_CHANCELLOR] = (G[G_CHANCELLOR] + 1) % G[G_SEATS];
}

function endVoteReveal(): void {
  if (G[G_VOTE_OK] == 1) {
    HIST_APPROVE[G[G_ROUND]] = <u8>G[G_APPROVE];
    G[G_REJECTS] = 0;
    G[G_SEALED] = 0;
    G[G_SABOTAGE] = 0;
    G[G_LAST_SAB] = NONE;
    setPhase(PH_MISSION, T_MISSION);
    return;
  }
  G[G_REJECTS]++;
  if (G[G_REJECTS] >= MAX_REJECTS) {
    G[G_TEAM] = 0;
    recordEdict(RES_CHAOS, 0);
    return;
  }
  advanceChancellor();
  G[G_TEAM] = 0;
  setPhase(PH_PROPOSE, T_PROPOSE);
}

function recordEdict(res: i32, sab: i32): void {
  const r = G[G_ROUND];
  HIST_RES[r] = <u8>res;
  HIST_SAB[r] = <u8>sab;
  HIST_TEAM[r] = <u8>G[G_TEAM];
  if (res == RES_PASS) G[G_LOYAL_WINS]++;
  else G[G_TRAITOR_WINS]++;
  G[G_REJECTS] = 0;
  G[G_ROUND] = r + 1;
  recomputeSuspicion();
  const seats = G[G_SEATS];
  for (let s = 0; s < seats; s++) {
    if (isBotSeat(s)) MARKS[s] = <u8>botMark(s);
  }
  advanceChancellor();
  G[G_TEAM] = 0;
  if (G[G_LOYAL_WINS] >= WIN_EDICTS) {
    G[G_WINNER] = WINNER_LOYAL;
    setPhase(PH_OVER, <f32>0.0);
  } else if (G[G_TRAITOR_WINS] >= WIN_EDICTS || G[G_ROUND] >= ROUNDS) {
    G[G_WINNER] = WINNER_TRAITOR;
    setPhase(PH_OVER, <f32>0.0);
  } else {
    setPhase(PH_PROPOSE, T_PROPOSE);
  }
}

// ---------- Network input ----------

/** Handles one message from seat `from` (host-given, trusted). Seat 0 calls this directly. */
export function dealerHandle(from: i32, ptr: usize, len: i32): void {
  if (from < 0 || from >= G[G_HUMANS] || len < 1) return;
  const type = <i32>load<u8>(ptr);
  const known = type == MSG_HELLO || type == MSG_PING || type == MSG_PROPOSE || type == MSG_VOTE ||
    type == MSG_SEAL || type == MSG_CHECK || type == MSG_MARK || type == MSG_START || type == MSG_REMATCH;
  if (!known) return;
  heard(from);
  if (type == MSG_HELLO) {
    G[G_DIRTY] = 1;
  } else if (type == MSG_MARK) {
    if (len == 2) applyMark(from, <i32>load<u8>(ptr + 1));
  } else if (type == MSG_START) {
    if (from == 0 && len == 2 && G[G_PHASE] == PH_LOBBY) startMatch(<i32>load<u8>(ptr + 1));
  } else if (type == MSG_REMATCH) {
    if (from == 0 && len == 1 && G[G_PHASE] == PH_OVER) {
      G[G_MATCH] = (G[G_MATCH] + 1) & 0xff;
      startMatch(G[G_DIFF]);
    }
  } else if (type != MSG_PING) {
    if (len != ACT_LEN) return;
    const id = <i32>load<u8>(ptr + 1) | (<i32>load<u8>(ptr + 2) << 8);
    if (id != G[G_PHASE_ID]) return; // stale or replayed
    const arg = <i32>load<u8>(ptr + 3);
    if (type == MSG_PROPOSE) applyPropose(from, arg);
    else if (type == MSG_VOTE) {
      if (arg <= 1) applyVote(from, arg == 1);
    } else if (type == MSG_SEAL) applySeal(from, arg);
    else if (type == MSG_CHECK) applyCheck(from, arg);
  }
  if (G[G_DIRTY] != 0) broadcast();
}

function heard(seat: i32): void {
  SILENT[seat] = <f32>0.0;
  const bit = 1 << seat;
  if ((G[G_HEARD] & bit) == 0) {
    G[G_HEARD] |= bit;
    G[G_DIRTY] = 1;
  }
  if ((G[G_BOTS] & bit) != 0) {
    G[G_BOTS] &= ~bit; // the human is back: hand the seat over
    BOT_WAIT[seat] = <f32>-1.0;
    G[G_DIRTY] = 1;
  }
}

// ---------- Simulation ----------

/** Advances timers, silence detection and bots by one fixed step. */
export function dealerStep(dt: f32): void {
  const ph = G[G_PHASE];
  for (let s = 1; s < G[G_HUMANS]; s++) {
    const was = SILENT[s];
    SILENT[s] = was + dt;
    if (was <= T_SILENT && SILENT[s] > T_SILENT) {
      G[G_DIRTY] = 1;
      if (ph != PH_LOBBY && ph != PH_OVER) G[G_BOTS] |= 1 << s;
    }
  }
  TIMER[T_RESYNC_ACC] += dt;
  if (TIMER[T_RESYNC_ACC] >= T_RESYNC) {
    TIMER[T_RESYNC_ACC] = <f32>0.0;
    G[G_DIRTY] = 1;
  }
  if (ph != PH_LOBBY && ph != PH_OVER) {
    runBots(dt);
    if (G[G_PHASE] == ph) {
      TIMER[T_LEFT] -= dt;
      if (TIMER[T_LEFT] <= <f32>0.0) timeout();
    }
  }
  if (G[G_DIRTY] != 0) broadcast();
}

/** Returns true when the bot for `seat` should act now (after its thinking delay). */
function botReady(seat: i32, dt: f32): bool {
  const w = BOT_WAIT[seat];
  if (w == <f32>-2.0) return false;
  if (w < <f32>0.0) {
    BOT_WAIT[seat] = botDelay();
    return false;
  }
  const left = w - dt;
  if (left > <f32>0.0) {
    BOT_WAIT[seat] = left;
    return false;
  }
  BOT_WAIT[seat] = <f32>-2.0;
  return true;
}

function runBots(dt: f32): void {
  const ph = G[G_PHASE];
  const seats = G[G_SEATS];
  if (ph == PH_PROPOSE) {
    const c = G[G_CHANCELLOR];
    if (isBotSeat(c) && botReady(c, dt)) applyPropose(c, botPropose(c));
  } else if (ph == PH_VOTE) {
    for (let s = 0; s < seats; s++) {
      if (G[G_PHASE] != PH_VOTE) break;
      if (!isBotSeat(s) || ((G[G_VOTED] >> s) & 1) != 0) continue;
      if (!botReady(s, dt)) continue;
      const t = botCheck(s);
      if (t >= 0) applyCheck(s, t);
      applyVote(s, botVote(s));
    }
  } else if (ph == PH_MISSION) {
    for (let s = 0; s < seats; s++) {
      if (G[G_PHASE] != PH_MISSION) break;
      if (!isBotSeat(s) || ((G[G_TEAM] >> s) & 1) == 0 || ((G[G_SEALED] >> s) & 1) != 0) continue;
      if (botReady(s, dt)) applySeal(s, botSeal(s) ? 1 : 0);
    }
  }
}

/** Default actions when a phase timer runs out. */
function timeout(): void {
  const ph = G[G_PHASE];
  const seats = G[G_SEATS];
  if (ph == PH_ROLES) {
    G[G_TEAM] = 0;
    setPhase(PH_PROPOSE, T_PROPOSE);
  } else if (ph == PH_PROPOSE) {
    const c = G[G_CHANCELLOR];
    applyPropose(c, botPropose(c));
  } else if (ph == PH_VOTE) {
    for (let s = 0; s < seats && G[G_PHASE] == PH_VOTE; s++) {
      if (((G[G_VOTED] >> s) & 1) == 0) applyVote(s, true);
    }
  } else if (ph == PH_VOTE_REVEAL) {
    endVoteReveal();
  } else if (ph == PH_MISSION) {
    for (let s = 0; s < seats && G[G_PHASE] == PH_MISSION; s++) {
      if (((G[G_TEAM] >> s) & 1) != 0 && ((G[G_SEALED] >> s) & 1) == 0) applySeal(s, 0);
    }
  } else if (ph == PH_MISSION_REVEAL) {
    const sab = G[G_LAST_SAB];
    recordEdict(sab > 0 ? RES_FAIL : RES_PASS, sab);
  }
}

// ---------- State out ----------

function put(off: i32, v: i32): void {
  store<u8>(OUT + <usize>off, <u8>v);
}

/** Builds the MSG_STATE for `seat` into OUT; only that seat's secrets are included. */
function buildState(seat: i32): void {
  const over = G[G_PHASE] == PH_OVER;
  const role = <i32>ROLE[seat];
  const seats = G[G_SEATS];
  let traitors = 0;
  for (let s = 0; s < seats; s++) if (<i32>ROLE[s] == ROLE_TRAITOR) traitors |= 1 << s;
  const inMatch = G[G_PHASE] != PH_LOBBY;
  const isCensor = inMatch && seat == G[G_CENSOR];
  put(S_TYPE, MSG_STATE);
  put(S_PHASE_ID, G[G_PHASE_ID] & 0xff);
  put(S_PHASE_ID + 1, (G[G_PHASE_ID] >> 8) & 0xff);
  put(S_PHASE, G[G_PHASE]);
  put(S_SEATS, seats);
  put(S_YOU, seat);
  put(S_ROUND, G[G_ROUND]);
  put(S_LOYAL_WINS, G[G_LOYAL_WINS]);
  put(S_TRAITOR_WINS, G[G_TRAITOR_WINS]);
  put(S_REJECTS, G[G_REJECTS]);
  put(S_CHANCELLOR, G[G_CHANCELLOR]);
  put(S_TEAM, G[G_TEAM]);
  put(S_TEAM_SIZE, teamSize(seats, G[G_ROUND]));
  let secs = <i32>Mathf.ceil(TIMER[T_LEFT] / <f32>1000.0);
  if (secs < 0) secs = 0;
  if (secs > 255) secs = 255;
  put(S_TIMER, secs);
  put(S_MY_ROLE, inMatch ? role : ROLE_LOYAL);
  put(S_TRAITORS, inMatch && (over || role == ROLE_TRAITOR) ? traitors : 0);
  put(S_CHECK_TARGET, isCensor || over ? G[G_CHECK_TARGET] : NONE);
  put(S_CHECK_RESULT, isCensor || over ? G[G_CHECK_RESULT] : NONE);
  put(S_VOTED, G[G_VOTED]);
  put(S_APPROVE, G[G_APPROVE_PUB]);
  put(S_SEALED, G[G_SEALED]);
  put(S_SABOTAGE, G[G_LAST_SAB]);
  let bots = G[G_BOTS];
  for (let s = G[G_HUMANS]; s < seats; s++) bots |= 1 << s;
  put(S_BOTS, bots);
  put(S_DIFF, G[G_DIFF]);
  put(S_WINNER, G[G_WINNER]);
  put(S_MATCH, G[G_MATCH]);
  let conn = 1;
  for (let s = 1; s < G[G_HUMANS]; s++) {
    if (((G[G_HEARD] >> s) & 1) != 0 && SILENT[s] <= T_SILENT) conn |= 1 << s;
  }
  put(S_CONNECTED, conn);
  const bit = 1 << seat;
  put(S_MY_VOTE, (G[G_VOTED] & bit) != 0 ? ((G[G_APPROVE] & bit) != 0 ? 1 : 0) : NONE);
  put(S_MY_SEAL, (G[G_SEALED] & bit) != 0 ? ((G[G_SABOTAGE] & bit) != 0 ? 1 : 0) : NONE);
  put(S_CENSOR, isCensor || (over && inMatch) ? G[G_CENSOR] : NONE);
  for (let r = 0; r < ROUNDS; r++) {
    put(S_HIST_RES + r, <i32>HIST_RES[r]);
    put(S_HIST_SAB + r, <i32>HIST_SAB[r]);
    put(S_HIST_TEAM + r, <i32>HIST_TEAM[r]);
  }
  for (let s = 0; s < MAX_SEATS; s++) put(S_MARKS + s, s < seats ? <i32>MARKS[s] : NONE);
  put(S_HUMANS, G[G_HUMANS]);
  put(S_LAST_VOTE_OK, G[G_VOTE_OK]);
  put(S_RESERVED, 0);
}

/** Sends every human seat its own state; Seat 0's copy goes to the local view directly. */
function broadcast(): void {
  G[G_DIRTY] = 0;
  const humans = G[G_HUMANS];
  for (let s = 0; s < humans; s++) {
    buildState(s);
    if (s == 0) {
      memory.copy(LOCAL, OUT, <usize>STATE_LEN);
      localPending = true;
    } else {
      netSendReliable(s, OUT, STATE_LEN);
    }
  }
}

/** Seat 0's own state is never sent over the network (self-messages are dropped). */
export function dealerTakeLocal(): bool {
  const p = localPending;
  localPending = false;
  return p;
}

export function dealerLocalPtr(): usize {
  return LOCAL;
}

// ---------- Debug hooks for test.mjs ----------
export function dbgPhase(): i32 { return G[G_PHASE]; }
export function dbgPhaseId(): i32 { return G[G_PHASE_ID]; }
export function dbgRound(): i32 { return G[G_ROUND]; }
export function dbgWins(side: i32): i32 { return side == 0 ? G[G_LOYAL_WINS] : G[G_TRAITOR_WINS]; }
export function dbgRejects(): i32 { return G[G_REJECTS]; }
export function dbgChancellor(): i32 { return G[G_CHANCELLOR]; }
export function dbgTeam(): i32 { return G[G_TEAM]; }
export function dbgTeamSize(): i32 { return teamSize(G[G_SEATS], G[G_ROUND]); }
export function dbgSeats(): i32 { return G[G_SEATS]; }
export function dbgRole(seat: i32): i32 { return seat >= 0 && seat < MAX_SEATS ? <i32>ROLE[seat] : -1; }
export function dbgCensor(): i32 { return G[G_CENSOR]; }
export function dbgWinner(): i32 { return G[G_WINNER]; }
export function dbgBots(): i32 { return G[G_BOTS]; }
export function dbgMatch(): i32 { return G[G_MATCH]; }
export function dbgVoted(): i32 { return G[G_VOTED]; }
export function dbgSealed(): i32 { return G[G_SEALED]; }
export function dbgHistRes(r: i32): i32 { return r >= 0 && r < ROUNDS ? <i32>HIST_RES[r] : -1; }
export function dbgMark(seat: i32): i32 { return seat >= 0 && seat < MAX_SEATS ? <i32>MARKS[seat] : -1; }
export function dbgCheckTarget(): i32 { return G[G_CHECK_TARGET]; }

/** Rigs roles for tests: traitor bitmask plus the censor seat. */
export function dbgSetRoles(traitorMask: i32, censor: i32): void {
  for (let s = 0; s < G[G_SEATS]; s++) {
    ROLE[s] = <u8>(((traitorMask >> s) & 1) != 0 ? ROLE_TRAITOR : ROLE_LOYAL);
  }
  if (censor >= 0 && censor < G[G_SEATS]) ROLE[censor] = <u8>ROLE_CENSOR;
  G[G_CENSOR] = censor;
  G[G_DIRTY] = 1;
  broadcast();
}

export function dbgSetChancellor(seat: i32): void {
  G[G_CHANCELLOR] = seat;
  G[G_DIRTY] = 1;
  broadcast();
}

/** Forces bot control of every seat (soak tests) or none of the human seats. */
export function dbgAllBots(on: i32): void {
  let m = 0;
  if (on != 0) for (let s = 0; s < G[G_HUMANS]; s++) m |= 1 << s;
  G[G_BOTS] = m;
  G[G_DIRTY] = 1;
}
