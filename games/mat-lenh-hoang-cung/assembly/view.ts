// The client view on every seat (Seat 0 included): mirrors the last MSG_STATE, turns mouse and
// keyboard input into action packets (queued in an outbox), and renders the court.
import {
  ALIGN_CENTER, ALIGN_LEFT, ALIGN_RIGHT, FONT_BOLD, FONT_SANS, SND_BOOM, SND_BUZZER, SND_CANCEL,
  SND_CHALLENGE, SND_FLIP, SND_GO, SND_LOCK, SND_LOSE, SND_MOVE, SND_READY, SND_SHATTER,
  SND_SHIELD, SND_SHUFFLE, SND_TICK, SND_TRUTH, SND_TURN, SND_WIN, fillEllipse, fillRect,
  fillRound, hostClear, setAlpha, setFont, setGlow, setOrigin, setTextAlign, setTextMaxWidth,
  strokeEllipse, strokeRound, tDraw, tNum, tReset, tStr, text,
} from "./host";
import {
  C_BG, C_GOLD, C_INK, C_INK_LIGHT, C_IVORY, C_JADE, C_LACQUER, C_LACQUER_DARK, C_PANEL, C_RED,
  C_SHADOW, DIFF_EASY, DIFF_HARD, MAX_SEATS, MSG_CHECK, MSG_HELLO, MSG_MARK, MSG_PING, MSG_PROPOSE,
  MSG_REMATCH, MSG_SEAL, MSG_START, MSG_STATE, MSG_VOTE, NONE, PH_LOBBY, PH_MISSION,
  PH_MISSION_REVEAL, PH_OVER, PH_PROPOSE, PH_ROLES, PH_VOTE, PH_VOTE_REVEAL, RES_CHAOS, RES_FAIL,
  RES_PASS, ROLE_CENSOR, ROLE_TRAITOR, ROUNDS, STATE_LEN, S_APPROVE, S_BOTS, S_CENSOR,
  S_CHANCELLOR, S_CHECK_RESULT, S_CHECK_TARGET, S_CONNECTED, S_DIFF, S_HIST_RES, S_HIST_SAB,
  S_HIST_TEAM, S_HUMANS, S_LAST_VOTE_OK, S_LOYAL_WINS, S_MARKS, S_MY_ROLE, S_MY_SEAL, S_MY_VOTE,
  S_PHASE, S_PHASE_ID, S_REJECTS, S_ROUND, S_SABOTAGE, S_SEALED, S_SEATS, S_TEAM, S_TEAM_SIZE,
  S_TIMER, S_TRAITORS, S_TRAITOR_WINS, S_TYPE, S_VOTED, S_WINNER, S_YOU, T_HELLO, T_PING,
  WINNER_LOYAL, WINNER_TRAITOR, bits, seatColor, teamSize, traitorCount,
} from "./shared";
import {
  FLOAT_APPROVED, FLOAT_CHAOS, FLOAT_FAIL, FLOAT_PASS, FLOAT_REJECTED, FLOAT_SUSPECT, fxApplyShake,
  fxBurst, fxFloat, fxRand, fxRender, fxShake, fxUpdate, sfx,
} from "./fx";
import { tName } from "./names";

const SND_DANGER: i32 = 19;

// Input mask bits.
const K_UP: i32 = 1;
const K_DOWN: i32 = 2;
const K_LEFT: i32 = 4;
const K_RIGHT: i32 = 8;
const K_A1: i32 = 16;
const K_A2: i32 = 32;
const K_A3: i32 = 64;
const K_A4: i32 = 128;

// ---------- Mirrored state ----------
const VS: usize = memory.data(64);
let gotState: bool = false;
let local: i32 = 0;
let humansInit: i32 = 1;

function vs(off: i32): i32 {
  return <i32>load<u8>(VS + <usize>off);
}
function phase(): i32 {
  return gotState ? vs(S_PHASE) : PH_LOBBY;
}
function phaseId(): i32 {
  return vs(S_PHASE_ID) | (vs(S_PHASE_ID + 1) << 8);
}
function seatsN(): i32 {
  const n = vs(S_SEATS);
  return n < 1 ? 1 : (n > MAX_SEATS ? MAX_SEATS : n);
}
function humans(): i32 {
  return gotState ? vs(S_HUMANS) : humansInit;
}
function myRole(): i32 {
  return vs(S_MY_ROLE);
}
function inTeam(seat: i32): bool {
  return ((vs(S_TEAM) >> seat) & 1) != 0;
}

// ---------- Local UI state ----------
let cursor: i32 = 0;
let selMask: i32 = 0;
let lastPhaseId: i32 = -1;
let phaseAge: f32 = 0.0;
let timerMs: f32 = 0.0;
let lastTickSec: i32 = -1;
let lobbyDiff: i32 = DIFF_HARD;
let exitRequested: bool = false;
let helloAcc: f32 = 0.0;
let pingAcc: f32 = 0.0;
let pointerX: f32 = -1.0;
let pointerY: f32 = -1.0;
let pointerDown: bool = false;
let prevKeys: i32 = 0;
let animT: f32 = 0.0;
let flipsDone: i32 = 0;
let lastMarksHash: i32 = -1;
const SEAL_ORDER = new StaticArray<u8>(8);

// Seat positions on screen.
const SEAT_X = new StaticArray<f32>(MAX_SEATS);
const SEAT_Y = new StaticArray<f32>(MAX_SEATS);
const TABLE_X: f32 = 640.0;
const TABLE_Y: f32 = 330.0;

// ---------- Outbox (drained by index.ts) ----------
const OUT_CAP: i32 = 16;
const OUTQ: usize = memory.data(16 * 8);
const OUT_LEN = new StaticArray<i32>(16);
let outCount: i32 = 0;

function queue4(type: i32, arg: i32): void {
  if (outCount >= OUT_CAP) return;
  const p = OUTQ + <usize>(outCount * 8);
  const id = phaseId();
  store<u8>(p, <u8>type);
  store<u8>(p + 1, <u8>(id & 0xff));
  store<u8>(p + 2, <u8>((id >> 8) & 0xff));
  store<u8>(p + 3, <u8>arg);
  OUT_LEN[outCount] = 4;
  outCount++;
}

function queueShort(type: i32, arg: i32, len: i32): void {
  if (outCount >= OUT_CAP) return;
  const p = OUTQ + <usize>(outCount * 8);
  store<u8>(p, <u8>type);
  store<u8>(p + 1, <u8>arg);
  OUT_LEN[outCount] = len;
  outCount++;
}

export function viewOutCount(): i32 { return outCount; }
export function viewOutPtr(i: i32): usize { return OUTQ + <usize>(i * 8); }
export function viewOutLen(i: i32): i32 { return OUT_LEN[i]; }
export function viewOutClear(): void { outCount = 0; }
export function viewWantsExit(): bool { return exitRequested; }

// ---------- Buttons ----------
const B_NONE: i32 = 0;
const B_DIFF_EASY: i32 = 1;
const B_DIFF_HARD: i32 = 2;
const B_START: i32 = 3;
const B_SUBMIT: i32 = 4;
const B_APPROVE: i32 = 5;
const B_REJECT: i32 = 6;
const B_SEAL_LOYAL: i32 = 7;
const B_SEAL_TRAITOR: i32 = 8;
const B_CHECK: i32 = 9;
const B_MARK: i32 = 10;
const B_REMATCH: i32 = 11;
const B_EXIT: i32 = 12;
const B_CLEAR: i32 = 13;

const MAX_BTN: i32 = 10;
const BX = new StaticArray<f32>(MAX_BTN);
const BY = new StaticArray<f32>(MAX_BTN);
const BW = new StaticArray<f32>(MAX_BTN);
const BH = new StaticArray<f32>(MAX_BTN);
const BID = new StaticArray<i32>(MAX_BTN);
const BON = new StaticArray<bool>(MAX_BTN);
let btnCount: i32 = 0;

function addBtn(id: i32, x: f32, y: f32, w: f32, h: f32, enabled: bool): void {
  if (btnCount >= MAX_BTN) return;
  BX[btnCount] = x;
  BY[btnCount] = y;
  BW[btnCount] = w;
  BH[btnCount] = h;
  BID[btnCount] = id;
  BON[btnCount] = enabled;
  btnCount++;
}

function myTurn(): bool {
  const ph = phase();
  const bit = 1 << local;
  if (ph == PH_PROPOSE) return vs(S_CHANCELLOR) == local;
  if (ph == PH_VOTE) return (vs(S_VOTED) & bit) == 0;
  if (ph == PH_MISSION) return inTeam(local) && (vs(S_SEALED) & bit) == 0;
  return false;
}

function canCheck(): bool {
  const ph = phase();
  return vs(S_CENSOR) == local && myRole() == ROLE_CENSOR && vs(S_CHECK_TARGET) == NONE &&
    vs(S_ROUND) >= 1 && (ph == PH_PROPOSE || ph == PH_VOTE);
}

/** Lays out the buttons for the current phase (used by both input and render). */
function layoutButtons(): void {
  btnCount = 0;
  const ph = phase();
  if (!gotState) {
    addBtn(B_EXIT, <f32>1180.0, <f32>10.0, <f32>90.0, <f32>34.0, true);
    return;
  }
  if (ph == PH_LOBBY) {
    if (local == 0) {
      addBtn(B_DIFF_EASY, <f32>440.0, <f32>468.0, <f32>180.0, <f32>46.0, true);
      addBtn(B_DIFF_HARD, <f32>660.0, <f32>468.0, <f32>180.0, <f32>46.0, true);
      addBtn(B_START, <f32>540.0, <f32>530.0, <f32>200.0, <f32>54.0, true);
    }
    addBtn(B_EXIT, <f32>1180.0, <f32>10.0, <f32>90.0, <f32>34.0, true);
    return;
  }
  if (ph == PH_OVER) {
    if (local == 0) addBtn(B_REMATCH, <f32>420.0, <f32>534.0, <f32>210.0, <f32>54.0, true);
    addBtn(B_EXIT, <f32>650.0, <f32>534.0, <f32>210.0, <f32>54.0, true);
    return;
  }
  addBtn(B_EXIT, <f32>1180.0, <f32>10.0, <f32>90.0, <f32>34.0, true);
  if (ph == PH_PROPOSE && vs(S_CHANCELLOR) == local) {
    addBtn(B_SUBMIT, <f32>430.0, <f32>644.0, <f32>220.0, <f32>46.0, bits(selMask) == vs(S_TEAM_SIZE));
    addBtn(B_CLEAR, <f32>670.0, <f32>644.0, <f32>180.0, <f32>46.0, selMask != 0);
  } else if (ph == PH_VOTE && myTurn()) {
    addBtn(B_APPROVE, <f32>420.0, <f32>644.0, <f32>210.0, <f32>46.0, true);
    addBtn(B_REJECT, <f32>650.0, <f32>644.0, <f32>210.0, <f32>46.0, true);
  } else if (ph == PH_MISSION && myTurn()) {
    addBtn(B_SEAL_LOYAL, <f32>420.0, <f32>644.0, <f32>210.0, <f32>46.0, true);
    addBtn(B_SEAL_TRAITOR, <f32>650.0, <f32>644.0, <f32>210.0, <f32>46.0, myRole() == ROLE_TRAITOR);
  }
  if (cursor != local) addBtn(B_MARK, <f32>1040.0, <f32>566.0, <f32>230.0, <f32>44.0, true);
  if (canCheck()) addBtn(B_CHECK, <f32>1040.0, <f32>516.0, <f32>230.0, <f32>44.0, cursor != local);
}

// ---------- Init / state ----------

/** Called once from game_init. */
export function viewInit(localSeat: i32, humanCount: i32): void {
  local = localSeat;
  humansInit = humanCount;
  cursor = localSeat;
  gotState = false;
  exitRequested = false;
  outCount = 0;
  lastPhaseId = -1;
  helloAcc = T_HELLO; // first HELLO goes out on the first update
  layoutSeats(humanCount < 5 ? 5 : humanCount);
}

function layoutSeats(seats: i32): void {
  for (let s = 0; s < MAX_SEATS; s++) {
    const rel = (s - local + seats * 2) % seats;
    const a = <f32>1.5707963 + <f32>6.2831853 * <f32>rel / <f32>seats;
    SEAT_X[s] = TABLE_X + Mathf.cos(a) * <f32>365.0;
    SEAT_Y[s] = TABLE_Y + Mathf.sin(a) * <f32>226.0;
  }
}

/** Applies a MSG_STATE from Seat 0 (caller checks the sender). */
export function viewOnState(ptr: usize, len: i32): void {
  if (len != STATE_LEN || <i32>load<u8>(ptr) != MSG_STATE) return;
  if (<i32>load<u8>(ptr + S_YOU) != local) return;
  const seats = <i32>load<u8>(ptr + S_SEATS);
  if (seats < 5 || seats > MAX_SEATS) return;
  const had = gotState;
  const oldPhase = had ? vs(S_PHASE) : -1;
  const oldVoted = vs(S_VOTED);
  const oldSealed = vs(S_SEALED);
  const oldCheck = vs(S_CHECK_TARGET);
  const oldRound = vs(S_ROUND);
  memory.copy(VS, ptr, <usize>STATE_LEN);
  gotState = true;
  if (!had) layoutSeats(seats);
  const id = phaseId();
  timerMs = <f32>vs(S_TIMER) * <f32>1000.0;
  if (id != lastPhaseId) {
    lastPhaseId = id;
    onPhaseChange(oldPhase, oldRound);
  } else if (had) {
    const v = vs(S_VOTED);
    if (v != oldVoted) sfx(SND_MOVE, 0);
    const sd = vs(S_SEALED);
    if (sd != oldSealed) {
      sfx(SND_LOCK, 0);
      for (let s = 0; s < seats; s++) {
        if (((sd >> s) & 1) != 0 && ((oldSealed >> s) & 1) == 0) fxBurst(SEAT_X[s], SEAT_Y[s] - <f32>40.0, 10, C_RED, <f32>140.0);
      }
    }
  }
  if (vs(S_CHECK_TARGET) != NONE && oldCheck == NONE && vs(S_CENSOR) == local && phase() != PH_OVER) {
    sfx(SND_CHALLENGE, 0);
    const t = vs(S_CHECK_TARGET);
    fxBurst(SEAT_X[t], SEAT_Y[t], 24, vs(S_CHECK_RESULT) == 1 ? C_INK_LIGHT : C_JADE, <f32>200.0);
  }
  // Suspicion marks: a caption over a newly marked seat.
  let hash = 0;
  for (let s = 0; s < seats; s++) hash = hash * 31 + vs(S_MARKS + s);
  if (lastMarksHash >= 0 && hash != lastMarksHash) {
    sfx(SND_SHIELD, 0);
  }
  lastMarksHash = hash;
}

function onPhaseChange(oldPhase: i32, oldRound: i32): void {
  const ph = phase();
  phaseAge = <f32>0.0;
  lastTickSec = -1;
  flipsDone = 0;
  if (ph != PH_PROPOSE) selMask = 0;
  if (ph == PH_PROPOSE) {
    selMask = 0;
    if (oldPhase == PH_ROLES) sfx(SND_GO, 0);
    else sfx(SND_TURN, 0);
    if (vs(S_CHANCELLOR) == local) sfx(SND_READY, 0);
    if (vs(S_ROUND) > oldRound && oldRound >= 0 && vs(S_HIST_RES + vs(S_ROUND) - 1) == RES_CHAOS) {
      chaosFx();
    }
  } else if (ph == PH_ROLES) {
    sfx(SND_SHUFFLE, 0);
    cursor = local;
  } else if (ph == PH_VOTE) {
    sfx(SND_TURN, 0);
    if (vs(S_REJECTS) == 2) sfx(SND_DANGER, 0);
  } else if (ph == PH_VOTE_REVEAL) {
    sfx(SND_FLIP, 0);
    if (vs(S_LAST_VOTE_OK) == 1) fxFloat(FLOAT_APPROVED, TABLE_X, <f32>470.0, C_JADE);
    else fxFloat(FLOAT_REJECTED, TABLE_X, <f32>470.0, C_RED);
  } else if (ph == PH_MISSION) {
    sfx(SND_LOCK, 0);
  } else if (ph == PH_MISSION_REVEAL) {
    // Spread the sabotage seals over the row; the order is cosmetic only.
    const n = bits(vs(S_TEAM));
    const sab = vs(S_SABOTAGE) == NONE ? 0 : vs(S_SABOTAGE);
    for (let i = 0; i < 8; i++) SEAL_ORDER[i] = 0;
    let placed = 0;
    while (placed < sab && placed < n) {
      const k = <i32>(fxRand() * <f32>n) % n;
      if (SEAL_ORDER[k] == 0) {
        SEAL_ORDER[k] = 1;
        placed++;
      }
    }
  } else if (ph == PH_OVER) {
    if (oldPhase == PH_MISSION_REVEAL || oldPhase == PH_VOTE_REVEAL) {
      const r = vs(S_ROUND) - 1;
      if (r >= 0 && vs(S_HIST_RES + r) == RES_CHAOS) chaosFx();
    }
    const mine = myRole() == ROLE_TRAITOR ? WINNER_TRAITOR : WINNER_LOYAL;
    if (vs(S_WINNER) == mine) {
      sfx(SND_WIN, 0);
      fxBurst(TABLE_X, <f32>200.0, 60, C_GOLD, <f32>320.0);
    } else {
      sfx(SND_LOSE, 0);
      fxShake(<f32>6.0);
    }
  }
}

function chaosFx(): void {
  sfx(SND_BOOM, 0);
  fxShake(<f32>10.0);
  fxFloat(FLOAT_CHAOS, TABLE_X, <f32>470.0, C_RED);
  fxBurst(TABLE_X, TABLE_Y, 40, C_RED, <f32>260.0);
}

// ---------- Actions ----------

function doButton(id: i32): void {
  const ph = phase();
  if (id == B_EXIT) {
    exitRequested = true;
    sfx(SND_CANCEL, 0);
  } else if (id == B_DIFF_EASY) {
    lobbyDiff = DIFF_EASY;
    sfx(SND_MOVE, 0);
  } else if (id == B_DIFF_HARD) {
    lobbyDiff = DIFF_HARD;
    sfx(SND_MOVE, 0);
  } else if (id == B_START) {
    if (local == 0 && ph == PH_LOBBY) queueShort(MSG_START, lobbyDiff, 2);
  } else if (id == B_REMATCH) {
    if (local == 0 && ph == PH_OVER) queueShort(MSG_REMATCH, 0, 1);
  } else if (id == B_SUBMIT) {
    if (ph == PH_PROPOSE && vs(S_CHANCELLOR) == local && bits(selMask) == vs(S_TEAM_SIZE)) {
      queue4(MSG_PROPOSE, selMask);
      sfx(SND_LOCK, 0);
    } else sfx(SND_BUZZER, 0);
  } else if (id == B_CLEAR) {
    selMask = 0;
    sfx(SND_CANCEL, 0);
  } else if (id == B_APPROVE || id == B_REJECT) {
    if (ph == PH_VOTE && myTurn()) queue4(MSG_VOTE, id == B_APPROVE ? 1 : 0);
  } else if (id == B_SEAL_LOYAL || id == B_SEAL_TRAITOR) {
    if (ph == PH_MISSION && myTurn()) {
      if (id == B_SEAL_TRAITOR && myRole() != ROLE_TRAITOR) {
        sfx(SND_BUZZER, 0);
        return;
      }
      queue4(MSG_SEAL, id == B_SEAL_TRAITOR ? 1 : 0);
    }
  } else if (id == B_MARK) {
    toggleMark();
  } else if (id == B_CHECK) {
    if (canCheck() && cursor != local) queue4(MSG_CHECK, cursor);
  }
}

function toggleMark(): void {
  const ph = phase();
  if (ph == PH_LOBBY || cursor == local) return;
  const cur = vs(S_MARKS + local);
  const t = cur == cursor ? NONE : cursor;
  queueShort(MSG_MARK, t, 2);
  if (t != NONE) fxFloat(FLOAT_SUSPECT, SEAT_X[cursor], SEAT_Y[cursor] - <f32>60.0, C_RED);
}

function clickSeat(s: i32): void {
  cursor = s;
  sfx(SND_MOVE, 0);
  if (phase() == PH_PROPOSE && vs(S_CHANCELLOR) == local) toggleSel(s);
}

function toggleSel(s: i32): void {
  const bit = 1 << s;
  if ((selMask & bit) != 0) selMask &= ~bit;
  else if (bits(selMask) < vs(S_TEAM_SIZE)) selMask |= bit;
  else sfx(SND_BUZZER, 0);
}

function handleClick(x: f32, y: f32): void {
  layoutButtons();
  for (let i = 0; i < btnCount; i++) {
    if (x >= BX[i] && x <= BX[i] + BW[i] && y >= BY[i] && y <= BY[i] + BH[i]) {
      if (BON[i]) doButton(BID[i]);
      else sfx(SND_BUZZER, 0);
      return;
    }
  }
  if (!gotState) return;
  const ph = phase();
  if (ph == PH_LOBBY || ph == PH_OVER) return;
  const seats = seatsN();
  for (let s = 0; s < seats; s++) {
    const dx = x - SEAT_X[s];
    const dy = y - SEAT_Y[s];
    if (dx * dx + dy * dy <= <f32>(52 * 52)) {
      clickSeat(s);
      return;
    }
  }
}

/** Mouse/touch from the host, in canvas coordinates. Acts on the press edge only. */
export function viewPointer(x: f32, y: f32, buttons: i32): void {
  pointerX = x;
  pointerY = y;
  const down = (buttons & 1) != 0;
  if (down && !pointerDown) handleClick(x, y);
  pointerDown = down;
}

/** Keyboard bitmask from the host; acts on newly pressed keys. */
export function viewKeys(mask: i32): void {
  const edge = mask & ~prevKeys;
  prevKeys = mask;
  if (edge == 0 || !gotState) return;
  const ph = phase();
  const seats = seatsN();
  if (ph == PH_LOBBY) {
    if (local == 0) {
      if (edge & (K_UP | K_DOWN | K_LEFT | K_RIGHT)) doButton(lobbyDiff == DIFF_HARD ? B_DIFF_EASY : B_DIFF_HARD);
      if (edge & K_A1) doButton(B_START);
    }
    return;
  }
  if (ph == PH_OVER) {
    if ((edge & K_A1) != 0 && local == 0) doButton(B_REMATCH);
    return;
  }
  if (edge & K_LEFT) {
    cursor = (cursor + seats - 1) % seats;
    sfx(SND_MOVE, 0);
  }
  if (edge & K_RIGHT) {
    cursor = (cursor + 1) % seats;
    sfx(SND_MOVE, 0);
  }
  if (edge & K_A3) toggleMark();
  if ((edge & K_DOWN) != 0 && canCheck()) doButton(B_CHECK);
  if (ph == PH_PROPOSE && vs(S_CHANCELLOR) == local) {
    if (edge & K_A1) toggleSel(cursor);
    if (edge & K_A2) doButton(B_CLEAR);
    if (edge & K_A4) doButton(B_SUBMIT);
  } else if (ph == PH_VOTE) {
    if (edge & K_A1) doButton(B_APPROVE);
    else if (edge & K_A2) doButton(B_REJECT);
  } else if (ph == PH_MISSION) {
    if (edge & K_A1) doButton(B_SEAL_LOYAL);
    else if (edge & K_A2) doButton(B_SEAL_TRAITOR);
  }
}

/** One fixed logic step for the view (timers, handshake, reveal animation). */
export function viewStep(dt: f32): void {
  animT += dt;
  phaseAge += dt;
  fxUpdate(dt);
  if (local != 0) {
    if (!gotState) {
      helloAcc += dt;
      if (helloAcc >= T_HELLO) {
        helloAcc = <f32>0.0;
        queueShort(MSG_HELLO, 0, 1);
      }
    } else {
      pingAcc += dt;
      if (pingAcc >= T_PING) {
        pingAcc = <f32>0.0;
        queueShort(MSG_PING, 0, 1);
      }
    }
  }
  if (!gotState) return;
  const ph = phase();
  if (timerMs > <f32>0.0) timerMs -= dt;
  const sec = <i32>Mathf.ceil(timerMs / <f32>1000.0);
  if (sec != lastTickSec) {
    lastTickSec = sec;
    if (sec > 0 && sec <= 5 && myTurn()) sfx(SND_TICK, sec);
    if (ph == PH_ROLES && sec > 0 && sec <= 3) sfx(SND_TICK, sec);
  }
  if (ph == PH_MISSION_REVEAL) {
    const n = bits(vs(S_TEAM));
    while (flipsDone < n && phaseAge >= <f32>400.0 + <f32>flipsDone * <f32>380.0) {
      const x = sealX(flipsDone, n);
      sfx(SND_FLIP, 0);
      if (SEAL_ORDER[flipsDone] == 1) {
        fxBurst(x, <f32>356.0, 18, C_INK_LIGHT, <f32>220.0);
        fxShake(<f32>5.0);
      } else {
        fxBurst(x, <f32>356.0, 8, C_GOLD, <f32>140.0);
      }
      flipsDone++;
      if (flipsDone == n) {
        const sab = vs(S_SABOTAGE);
        if (sab != NONE && sab > 0) {
          sfx(SND_SHATTER, 0);
          sfx(SND_BUZZER, 0);
          fxFloat(FLOAT_FAIL, TABLE_X, <f32>470.0, C_INK_LIGHT);
          fxShake(<f32>9.0);
        } else {
          sfx(SND_TRUTH, 0);
          fxFloat(FLOAT_PASS, TABLE_X, <f32>470.0, C_GOLD);
          fxBurst(TABLE_X, <f32>330.0, 40, C_GOLD, <f32>260.0);
        }
      }
    }
  }
}

// ---------- Render ----------

function roleName(role: i32): string {
  if (role == ROLE_TRAITOR) return "Gian Thần";
  if (role == ROLE_CENSOR) return "Ngự Sử";
  return "Trung Thần";
}

function roleColor(role: i32): i32 {
  if (role == ROLE_TRAITOR) return C_INK_LIGHT;
  if (role == ROLE_CENSOR) return C_GOLD;
  return C_JADE;
}

function easeOutBack(t: f32): f32 {
  const c1: f32 = 1.70158;
  const c3: f32 = c1 + <f32>1.0;
  const u = t - <f32>1.0;
  return <f32>1.0 + c3 * u * u * u + c1 * u * u;
}

function sealX(i: i32, n: i32): f32 {
  return TABLE_X + (<f32>i - <f32>(n - 1) * <f32>0.5) * <f32>92.0;
}

/** Renders the whole frame. */
export function viewRender(): void {
  hostClear(C_BG);
  fxApplyShake();
  drawBackdrop();
  layoutButtons();
  if (!gotState) {
    setTextAlign(ALIGN_CENTER);
    setFont(FONT_BOLD);
    setGlow(<f32>14.0, C_GOLD);
    text("MẬT LỆNH HOÀNG CUNG", TABLE_X, <f32>300.0, <f32>44.0, C_GOLD);
    setGlow(<f32>0.0, 0);
    setFont(FONT_SANS);
    text("Đang kết nối tới chủ phòng...", TABLE_X, <f32>360.0, <f32>22.0, C_IVORY);
    for (let i = 0; i < 3; i++) {
      const a = <f32>0.5 + <f32>0.5 * Mathf.sin(animT * <f32>0.006 - <f32>i);
      setAlpha(a);
      fillEllipse(TABLE_X - <f32>24.0 + <f32>i * <f32>24.0, <f32>400.0, <f32>6.0, <f32>6.0, C_GOLD);
    }
    setAlpha(<f32>1.0);
    drawButtons();
    setOrigin(<f32>0.0, <f32>0.0);
    return;
  }
  const ph = phase();
  drawTable();
  if (ph != PH_LOBBY) {
    drawEdicts();
    drawSeats();
    drawLeftPanel();
    drawRightPanel();
    drawBanner();
  }
  if (ph == PH_LOBBY) drawLobby();
  else if (ph == PH_ROLES) drawRoleCard();
  else if (ph == PH_MISSION_REVEAL) drawSealReveal();
  else if (ph == PH_OVER) drawOver();
  drawButtons();
  fxRender();
  drawHint();
  setOrigin(<f32>0.0, <f32>0.0);
}

function drawBackdrop(): void {
  fillRect(<f32>0.0, <f32>0.0, <f32>1280.0, <f32>720.0, C_BG);
  for (let i = 0; i < 8; i++) {
    setAlpha(<f32>0.05);
    fillRect(<f32>i * <f32>170.0, <f32>0.0, <f32>2.0, <f32>720.0, C_GOLD);
  }
  setAlpha(<f32>1.0);
}

function drawTable(): void {
  fillEllipse(TABLE_X, TABLE_Y + <f32>12.0, <f32>372.0, <f32>256.0, C_SHADOW);
  fillEllipse(TABLE_X, TABLE_Y, <f32>362.0, <f32>246.0, 0x3a1010);
  strokeEllipse(TABLE_X, TABLE_Y, <f32>362.0, <f32>246.0, <f32>3.0, C_GOLD);
  fillEllipse(TABLE_X, TABLE_Y, <f32>300.0, <f32>188.0, C_LACQUER_DARK);
  fillEllipse(TABLE_X, TABLE_Y - <f32>4.0, <f32>292.0, <f32>180.0, C_LACQUER);
  strokeEllipse(TABLE_X, TABLE_Y, <f32>300.0, <f32>188.0, <f32>2.0, C_GOLD);
  for (let i = 0; i < 28; i++) {
    const a = <f32>6.2831853 * <f32>i / <f32>28.0;
    fillEllipse(TABLE_X + Mathf.cos(a) * <f32>331.0, TABLE_Y + Mathf.sin(a) * <f32>217.0, <f32>3.0, <f32>3.0, C_GOLD);
  }
}

function drawEdicts(): void {
  setTextAlign(ALIGN_CENTER);
  setFont(FONT_BOLD);
  tReset();
  tStr("Trung Thần ");
  tNum(vs(S_LOYAL_WINS));
  tStr("  —  ");
  tNum(vs(S_TRAITOR_WINS));
  tStr(" Gian Thần");
  tDraw(TABLE_X, <f32>212.0, <f32>22.0, C_IVORY);
  const round = vs(S_ROUND);
  const seats = seatsN();
  for (let r = 0; r < ROUNDS; r++) {
    const x = TABLE_X + (<f32>r - <f32>2.0) * <f32>84.0;
    const y: f32 = 232.0;
    const res = vs(S_HIST_RES + r);
    let fill = C_IVORY;
    if (res == RES_PASS) fill = C_JADE;
    else if (res == RES_FAIL) fill = C_INK;
    else if (res == RES_CHAOS) fill = 0x3a0a0a;
    if (r == round && phase() != PH_OVER) {
      setGlow(<f32>16.0, C_GOLD);
      strokeRound(x - <f32>36.0, y - <f32>2.0, <f32>72.0, <f32>60.0, <f32>10.0, <f32>3.0, C_GOLD);
      setGlow(<f32>0.0, 0);
    }
    fillRound(x - <f32>32.0, y, <f32>64.0, <f32>56.0, <f32>8.0, fill);
    // Scroll rollers.
    fillRect(x - <f32>34.0, y - <f32>2.0, <f32>68.0, <f32>6.0, 0x8a5a2a);
    fillRect(x - <f32>34.0, y + <f32>52.0, <f32>68.0, <f32>6.0, 0x8a5a2a);
    setFont(FONT_BOLD);
    tReset();
    if (res == RES_PASS) tStr("Thành");
    else if (res == RES_FAIL) tStr("Hỏng");
    else if (res == RES_CHAOS) tStr("Loạn");
    else {
      tNum(teamSize(seats, r));
      tStr(" người");
    }
    tDraw(x, y + <f32>34.0, <f32>16.0, res == 0 ? 0x3a1a0a : C_IVORY);
    if (res == RES_FAIL) {
      setFont(FONT_SANS);
      tReset();
      tNum(vs(S_HIST_SAB + r));
      tStr(" Phản");
      tDraw(x, y + <f32>50.0, <f32>12.0, C_IVORY);
    }
  }
  // Rejection track.
  setFont(FONT_SANS);
  setTextAlign(ALIGN_RIGHT);
  text("Bác liên tiếp", TABLE_X - <f32>36.0, <f32>318.0, <f32>15.0, C_IVORY);
  const rej = vs(S_REJECTS);
  for (let i = 0; i < 3; i++) {
    const x = TABLE_X - <f32>14.0 + <f32>i * <f32>26.0;
    if (i < rej) {
      setGlow(<f32>10.0, C_RED);
      fillEllipse(x, <f32>312.0, <f32>9.0, <f32>9.0, C_RED);
      setGlow(<f32>0.0, 0);
    } else strokeEllipse(x, <f32>312.0, <f32>9.0, <f32>9.0, <f32>2.0, C_IVORY);
  }
}

function drawMandarin(x: f32, y: f32, color: i32, bob: f32): void {
  const yy = y + bob;
  setAlpha(<f32>0.5);
  fillEllipse(x, y + <f32>36.0, <f32>36.0, <f32>9.0, C_SHADOW);
  setAlpha(<f32>1.0);
  fillEllipse(x, yy + <f32>18.0, <f32>34.0, <f32>26.0, color);
  fillEllipse(x, yy + <f32>22.0, <f32>22.0, <f32>16.0, 0x00000000 | (color & 0xfefefe) >> 1);
  fillRect(x - <f32>30.0, yy + <f32>20.0, <f32>60.0, <f32>5.0, C_GOLD);
  fillEllipse(x, yy + <f32>1.0, <f32>14.0, <f32>7.0, C_IVORY);
  fillEllipse(x, yy - <f32>13.0, <f32>15.0, <f32>16.0, 0xf0c9a0);
  fillEllipse(x - <f32>5.0, yy - <f32>13.0, <f32>2.0, <f32>2.0, 0x2a1a10);
  fillEllipse(x + <f32>5.0, yy - <f32>13.0, <f32>2.0, <f32>2.0, 0x2a1a10);
  // Winged mandarin hat.
  fillRound(x - <f32>16.0, yy - <f32>37.0, <f32>32.0, <f32>17.0, <f32>6.0, 0x151515);
  fillRect(x - <f32>17.0, yy - <f32>25.0, <f32>34.0, <f32>4.0, C_GOLD);
  fillEllipse(x - <f32>27.0, yy - <f32>31.0, <f32>12.0, <f32>5.0, 0x151515);
  fillEllipse(x + <f32>27.0, yy - <f32>31.0, <f32>12.0, <f32>5.0, 0x151515);
}

function drawSeats(): void {
  const seats = seatsN();
  const ph = phase();
  const chan = vs(S_CHANCELLOR);
  const traitors = vs(S_TRAITORS);
  const botsMask = vs(S_BOTS);
  const connected = vs(S_CONNECTED);
  const hum = humans();
  const showVotes = ph == PH_VOTE_REVEAL || ph == PH_MISSION || ph == PH_MISSION_REVEAL;
  const iAmChan = ph == PH_PROPOSE && chan == local;
  for (let s = 0; s < seats; s++) {
    const x = SEAT_X[s];
    const y = SEAT_Y[s];
    const bit = 1 << s;
    // Rings: team, draft selection, known traitor, cursor.
    if ((ph == PH_VOTE || showVotes) && inTeam(s)) {
      setGlow(<f32>14.0, C_GOLD);
      strokeEllipse(x, y + <f32>4.0, <f32>50.0, <f32>52.0, <f32>3.0, C_GOLD);
      setGlow(<f32>0.0, 0);
    }
    if (iAmChan && (selMask & bit) != 0) {
      strokeEllipse(x, y + <f32>4.0, <f32>50.0, <f32>52.0, <f32>3.0, C_IVORY);
      strokeEllipse(x, y + <f32>4.0, <f32>55.0, <f32>57.0, <f32>1.0, C_GOLD);
    }
    if ((traitors & bit) != 0) {
      setGlow(<f32>12.0, C_INK_LIGHT);
      strokeEllipse(x, y + <f32>4.0, <f32>44.0, <f32>46.0, <f32>2.0, C_INK_LIGHT);
      setGlow(<f32>0.0, 0);
    }
    if (s == cursor && ph != PH_OVER) {
      const pulse = <f32>0.6 + <f32>0.4 * Mathf.sin(animT * <f32>0.008);
      setAlpha(pulse);
      strokeRound(x - <f32>58.0, y - <f32>58.0, <f32>116.0, <f32>130.0, <f32>14.0, <f32>2.0, C_IVORY);
      setAlpha(<f32>1.0);
    }
    const bob = s == chan && ph == PH_PROPOSE ? Mathf.sin(animT * <f32>0.006) * <f32>2.0 : <f32>0.0;
    drawMandarin(x, y, seatColor(s), bob);
    // Name plate.
    fillRound(x - <f32>64.0, y + <f32>44.0, <f32>128.0, <f32>24.0, <f32>8.0, s == local ? 0x3a2a0a : C_PANEL);
    strokeRound(x - <f32>64.0, y + <f32>44.0, <f32>128.0, <f32>24.0, <f32>8.0, <f32>1.0, seatColor(s));
    setTextAlign(ALIGN_CENTER);
    setFont(FONT_SANS);
    setTextMaxWidth(<f32>120.0);
    tReset();
    tNum(s + 1);
    tStr(". ");
    tName(s, hum);
    tDraw(x, y + <f32>61.0, <f32>15.0, C_IVORY);
    setTextMaxWidth(<f32>0.0);
    // Tags.
    setFont(FONT_BOLD);
    if (s == local) text("BẠN", x, y + <f32>82.0, <f32>13.0, C_GOLD);
    if (s < hum && (botsMask & bit) != 0) text("(Bot giữ ghế)", x, y + <f32>82.0, <f32>12.0, 0xc0a080);
    else if (s >= hum) text("Bot", x, y + <f32>82.0, <f32>12.0, 0xc0a080);
    else if ((connected & bit) == 0) text("Mất kết nối", x, y + <f32>82.0, <f32>12.0, C_RED);
    if ((traitors & bit) != 0 && ph != PH_OVER) text("Gian", x + <f32>44.0, y + <f32>40.0, <f32>13.0, C_INK_LIGHT);
    // Chancellor seal badge.
    if (s == chan && ph != PH_OVER) {
      setGlow(<f32>12.0, C_GOLD);
      fillRound(x + <f32>26.0, y - <f32>54.0, <f32>30.0, <f32>26.0, <f32>6.0, C_GOLD);
      setGlow(<f32>0.0, 0);
      text("Tể", x + <f32>41.0, y - <f32>35.0, <f32>14.0, 0x3a1010);
    }
    // Ballots.
    if (ph == PH_VOTE && (vs(S_VOTED) & bit) != 0) {
      fillRound(x - <f32>58.0, y - <f32>16.0, <f32>22.0, <f32>28.0, <f32>4.0, C_IVORY);
      fillRect(x - <f32>54.0, y - <f32>10.0, <f32>14.0, <f32>2.0, 0x8a6a4a);
      fillRect(x - <f32>54.0, y - <f32>4.0, <f32>14.0, <f32>2.0, 0x8a6a4a);
    }
    if (showVotes && phase() == PH_VOTE_REVEAL) {
      const ok = (vs(S_APPROVE) & bit) != 0;
      const t = phaseAge / <f32>300.0;
      const sc = t >= <f32>1.0 ? <f32>1.0 : easeOutBack(t);
      fillRound(x - <f32>36.0 * sc, y - <f32>84.0, <f32>72.0 * sc, <f32>26.0, <f32>8.0, ok ? C_JADE : C_RED);
      if (sc > <f32>0.8) text(ok ? "Chuẩn" : "Bác", x, y - <f32>65.0, <f32>15.0, C_IVORY);
    }
    if (ph == PH_MISSION && inTeam(s) && (vs(S_SEALED) & bit) != 0) {
      fillRound(x + <f32>34.0, y - <f32>10.0, <f32>24.0, <f32>24.0, <f32>4.0, C_RED);
      strokeRound(x + <f32>37.0, y - <f32>7.0, <f32>18.0, <f32>18.0, <f32>2.0, <f32>1.5, C_GOLD);
    }
    // Suspicion marks pointing at this seat.
    let k = 0;
    for (let m = 0; m < seats; m++) {
      if (vs(S_MARKS + m) != s) continue;
      const mx = x - <f32>58.0 + <f32>k * <f32>12.0;
      fillEllipse(mx, y + <f32>36.0, <f32>6.0, <f32>6.0, seatColor(m));
      strokeEllipse(mx, y + <f32>36.0, <f32>6.0, <f32>6.0, <f32>1.5, C_RED);
      k++;
    }
    if (k > 0) {
      setFont(FONT_BOLD);
      setTextAlign(ALIGN_LEFT);
      tReset();
      tStr("! ");
      tNum(k);
      tDraw(x - <f32>66.0 + <f32>k * <f32>12.0, y + <f32>30.0, <f32>13.0, C_RED);
      setTextAlign(ALIGN_CENTER);
    }
  }
}

function panel(x: f32, y: f32, w: f32, h: f32): void {
  setAlpha(<f32>0.92);
  fillRound(x, y, w, h, <f32>12.0, C_PANEL);
  setAlpha(<f32>1.0);
  strokeRound(x, y, w, h, <f32>12.0, <f32>1.5, 0x8a6a2a);
}

function drawLeftPanel(): void {
  const x: f32 = 10.0;
  panel(x, <f32>10.0, <f32>232.0, <f32>600.0);
  setTextAlign(ALIGN_LEFT);
  setFont(FONT_SANS);
  text("Vai của bạn", x + <f32>14.0, <f32>38.0, <f32>15.0, 0xc0a080);
  const role = myRole();
  setFont(FONT_BOLD);
  setGlow(<f32>10.0, roleColor(role));
  text(roleName(role), x + <f32>14.0, <f32>72.0, <f32>28.0, roleColor(role));
  setGlow(<f32>0.0, 0);
  setFont(FONT_SANS);
  setTextMaxWidth(<f32>206.0);
  let y: f32 = 102.0;
  if (role == ROLE_TRAITOR) {
    text("Phá 3 chiếu chỉ. Đóng ấn Phản", x + <f32>14.0, y, <f32>14.0, C_IVORY);
    text("khi ở trong đoàn, đừng để lộ!", x + <f32>14.0, y + <f32>18.0, <f32>14.0, C_IVORY);
    text("Đồng bọn:", x + <f32>14.0, y + <f32>46.0, <f32>14.0, C_INK_LIGHT);
    y += <f32>66.0;
    const tm = vs(S_TRAITORS);
    const seats = seatsN();
    for (let s = 0; s < seats; s++) {
      if (((tm >> s) & 1) == 0 || s == local) continue;
      tReset();
      tStr("• ");
      tNum(s + 1);
      tStr(". ");
      tName(s, humans());
      tDraw(x + <f32>20.0, y, <f32>14.0, C_INK_LIGHT);
      y += <f32>18.0;
    }
  } else {
    text("Thông qua 3 chiếu chỉ. Chỉ được", x + <f32>14.0, y, <f32>14.0, C_IVORY);
    text("đóng ấn Trung. Tìm ra Gian Thần!", x + <f32>14.0, y + <f32>18.0, <f32>14.0, C_IVORY);
    y += <f32>46.0;
    if (role == ROLE_CENSOR) {
      text("Ngự Sử: 1 lần điều tra phe", x + <f32>14.0, y, <f32>14.0, C_GOLD);
      text("của 1 ghế (từ chiếu thứ 2).", x + <f32>14.0, y + <f32>18.0, <f32>14.0, C_GOLD);
      y += <f32>42.0;
      const t = vs(S_CHECK_TARGET);
      tReset();
      if (t == NONE) tStr("Chưa điều tra.");
      else {
        tNum(t + 1);
        tStr(". ");
        tName(t, humans());
        tStr(vs(S_CHECK_RESULT) == 1 ? " là GIAN" : " là TRUNG");
      }
      tDraw(x + <f32>14.0, y, <f32>15.0, t == NONE ? C_IVORY : (vs(S_CHECK_RESULT) == 1 ? C_INK_LIGHT : C_JADE));
      y += <f32>22.0;
    }
  }
  // Table facts.
  y = <f32>330.0;
  fillRect(x + <f32>14.0, y - <f32>18.0, <f32>204.0, <f32>1.0, 0x8a6a2a);
  tReset();
  tNum(seatsN());
  tStr(" ghế · ");
  tNum(traitorCount(seatsN()));
  tStr(" Gian Thần");
  tDraw(x + <f32>14.0, y, <f32>14.0, C_IVORY);
  tReset();
  tStr("Bot: ");
  tStr(vs(S_DIFF) == DIFF_HARD ? "Khó" : "Dễ");
  tDraw(x + <f32>14.0, y + <f32>20.0, <f32>14.0, C_IVORY);
  text("Luật nhanh:", x + <f32>14.0, y + <f32>52.0, <f32>14.0, C_GOLD);
  text("1. Tể Tướng đề cử đoàn.", x + <f32>14.0, y + <f32>72.0, <f32>13.0, C_IVORY);
  text("2. Cả triều bỏ phiếu Chuẩn/Bác.", x + <f32>14.0, y + <f32>90.0, <f32>13.0, C_IVORY);
  text("3. Đoàn đóng ấn bí mật:", x + <f32>14.0, y + <f32>108.0, <f32>13.0, C_IVORY);
  text("   1 ấn Phản là chiếu hỏng.", x + <f32>14.0, y + <f32>126.0, <f32>13.0, C_IVORY);
  text("4. Bác 3 lần liền: hỗn loạn,", x + <f32>14.0, y + <f32>144.0, <f32>13.0, C_IVORY);
  text("   Gian Thần thắng chiếu đó.", x + <f32>14.0, y + <f32>162.0, <f32>13.0, C_IVORY);
  text("Phe nào đạt 3 chiếu sẽ thắng.", x + <f32>14.0, y + <f32>186.0, <f32>13.0, C_GOLD);
  text("Bàn bạc qua voice, dùng dấu", x + <f32>14.0, y + <f32>212.0, <f32>13.0, 0xc0a080);
  text("Nghi ngờ (Z) để tố cáo.", x + <f32>14.0, y + <f32>230.0, <f32>13.0, 0xc0a080);
  setTextMaxWidth(<f32>0.0);
}

function drawRightPanel(): void {
  const x: f32 = 1038.0;
  panel(x, <f32>52.0, <f32>234.0, <f32>454.0);
  setTextAlign(ALIGN_LEFT);
  setFont(FONT_BOLD);
  text("Biên niên triều chính", x + <f32>14.0, <f32>80.0, <f32>16.0, C_GOLD);
  setFont(FONT_SANS);
  const round = vs(S_ROUND);
  const seats = seatsN();
  let y: f32 = 108.0;
  for (let r = 0; r < ROUNDS; r++) {
    const res = vs(S_HIST_RES + r);
    tReset();
    tStr("Chiếu ");
    tNum(r + 1);
    tStr(": ");
    let c = 0x907050;
    if (r >= round) tStr(r == round ? "đang bàn" : "—");
    else if (res == RES_PASS) {
      tStr("Thành");
      c = C_JADE;
    } else if (res == RES_FAIL) {
      tStr("Hỏng (");
      tNum(vs(S_HIST_SAB + r));
      tStr(" Phản)");
      c = C_INK_LIGHT;
    } else if (res == RES_CHAOS) {
      tStr("Hỗn loạn");
      c = C_RED;
    }
    if (r == round && phase() != PH_OVER) c = C_IVORY;
    tDraw(x + <f32>14.0, y, <f32>15.0, c);
    const team = vs(S_HIST_TEAM + r);
    let k = 0;
    for (let s = 0; s < seats; s++) {
      if (((team >> s) & 1) == 0) continue;
      const dx = x + <f32>22.0 + <f32>k * <f32>22.0;
      fillEllipse(dx, y + <f32>12.0, <f32>8.0, <f32>8.0, seatColor(s));
      setTextAlign(ALIGN_CENTER);
      tReset();
      tNum(s + 1);
      tDraw(dx, y + <f32>16.0, <f32>10.0, 0xffffff);
      setTextAlign(ALIGN_LEFT);
      k++;
    }
    y += team != 0 ? <f32>46.0 : <f32>30.0;
  }
  // Cursor info.
  y = <f32>420.0;
  fillRect(x + <f32>14.0, y - <f32>18.0, <f32>206.0, <f32>1.0, 0x8a6a2a);
  tReset();
  tStr("Đang chọn: ");
  tNum(cursor + 1);
  tStr(". ");
  tName(cursor, humans());
  setTextMaxWidth(<f32>206.0);
  tDraw(x + <f32>14.0, y, <f32>14.0, C_IVORY);
  let m = 0;
  for (let s = 0; s < seats; s++) if (vs(S_MARKS + s) == cursor) m++;
  tReset();
  tStr("Bị nghi ngờ: ");
  tNum(m);
  tStr(" người");
  tDraw(x + <f32>14.0, y + <f32>20.0, <f32>14.0, m > 0 ? C_RED : C_IVORY);
  const mine = vs(S_MARKS + local);
  tReset();
  tStr("Bạn nghi: ");
  if (mine == NONE) tStr("chưa ai");
  else {
    tNum(mine + 1);
    tStr(". ");
    tName(mine, humans());
  }
  tDraw(x + <f32>14.0, y + <f32>40.0, <f32>14.0, 0xc0a080);
  setTextMaxWidth(<f32>0.0);
}

function drawBanner(): void {
  const ph = phase();
  setTextAlign(ALIGN_CENTER);
  setFont(FONT_BOLD);
  setTextMaxWidth(<f32>540.0);
  tReset();
  const chan = vs(S_CHANCELLOR);
  let c = C_IVORY;
  if (ph == PH_ROLES) tStr("Nhận vai bí mật...");
  else if (ph == PH_PROPOSE) {
    if (chan == local) {
      tStr("Bạn là Tể Tướng: chọn ");
      tNum(vs(S_TEAM_SIZE));
      tStr(" người đi sứ (");
      tNum(bits(selMask));
      tStr("/");
      tNum(vs(S_TEAM_SIZE));
      tStr(")");
      c = C_GOLD;
    } else {
      tStr("Tể Tướng ");
      tName(chan, humans());
      tStr(" đang chọn đoàn");
    }
  } else if (ph == PH_VOTE) {
    if (myTurn()) {
      tStr("Bỏ phiếu: Chuẩn hay Bác đoàn này?");
      c = C_GOLD;
    } else {
      tStr("Đang chờ phiếu (");
      tNum(bits(vs(S_VOTED)));
      tStr("/");
      tNum(seatsN());
      tStr(")");
    }
  } else if (ph == PH_VOTE_REVEAL) {
    tStr(vs(S_LAST_VOTE_OK) == 1 ? "Đoàn được chuẩn y!" : "Đoàn bị bác!");
    c = vs(S_LAST_VOTE_OK) == 1 ? C_JADE : C_RED;
  } else if (ph == PH_MISSION) {
    if (myTurn()) {
      tStr("Đóng ấn bí mật: Trung hay Phản?");
      c = C_GOLD;
    } else if (inTeam(local)) tStr("Bạn đã đóng ấn. Chờ đoàn...");
    else {
      tStr("Đoàn đang đóng ấn (");
      tNum(bits(vs(S_SEALED)));
      tStr("/");
      tNum(bits(vs(S_TEAM)));
      tStr(")");
    }
  } else if (ph == PH_MISSION_REVEAL) tStr("Mở ấn...");
  tDraw(TABLE_X, <f32>366.0, <f32>21.0, c);
  setTextMaxWidth(<f32>0.0);
  if (ph != PH_OVER && ph != PH_MISSION_REVEAL && ph != PH_VOTE_REVEAL && timerMs > <f32>0.0) {
    const sec = <i32>Mathf.ceil(timerMs / <f32>1000.0);
    setFont(FONT_SANS);
    tReset();
    tStr("Còn ");
    tNum(sec);
    tStr(" giây");
    tDraw(TABLE_X, <f32>394.0, <f32>17.0, sec <= 5 && myTurn() ? C_RED : 0xc0a080);
    // Timer bar.
    const full: f32 = ph == PH_PROPOSE ? <f32>30000.0 : (ph == PH_VOTE ? <f32>15000.0 : (ph == PH_MISSION ? <f32>10000.0 : <f32>5000.0));
    let f = timerMs / full;
    if (f > <f32>1.0) f = <f32>1.0;
    fillRound(TABLE_X - <f32>120.0, <f32>404.0, <f32>240.0, <f32>6.0, <f32>3.0, 0x3a1a1a);
    fillRound(TABLE_X - <f32>120.0, <f32>404.0, <f32>240.0 * f, <f32>6.0, <f32>3.0, sec <= 5 ? C_RED : C_GOLD);
  }
}

function drawButtons(): void {
  for (let i = 0; i < btnCount; i++) {
    const x = BX[i];
    const y = BY[i];
    const w = BW[i];
    const h = BH[i];
    const id = BID[i];
    const hover = pointerX >= x && pointerX <= x + w && pointerY >= y && pointerY <= y + h;
    let base = 0x6a2a1a;
    if (id == B_APPROVE || id == B_SEAL_LOYAL) base = 0x2a7a5a;
    else if (id == B_REJECT) base = 0x9a2a2a;
    else if (id == B_SEAL_TRAITOR) base = 0x5a2a6a;
    else if (id == B_START || id == B_SUBMIT || id == B_REMATCH) base = 0x9a6a1a;
    else if (id == B_CHECK) base = 0x7a5a1a;
    else if ((id == B_DIFF_EASY && lobbyDiff == DIFF_EASY) || (id == B_DIFF_HARD && lobbyDiff == DIFF_HARD)) base = 0x9a6a1a;
    if (!BON[i]) base = 0x3a2a2a;
    let yy = y;
    if (BON[i] && hover && pointerDown) yy += <f32>2.0;
    setAlpha(<f32>0.5);
    fillRound(x, y + <f32>4.0, w, h, <f32>10.0, C_SHADOW);
    setAlpha(<f32>1.0);
    if (BON[i] && hover) setGlow(<f32>14.0, C_GOLD);
    fillRound(x, yy, w, h, <f32>10.0, base);
    setGlow(<f32>0.0, 0);
    strokeRound(x, yy, w, h, <f32>10.0, <f32>2.0, BON[i] ? (hover ? C_IVORY : C_GOLD) : 0x6a5a4a);
    setTextAlign(ALIGN_CENTER);
    setFont(FONT_BOLD);
    setTextMaxWidth(w - <f32>12.0);
    tReset();
    if (id == B_DIFF_EASY) tStr("Bot Dễ");
    else if (id == B_DIFF_HARD) tStr("Bot Khó");
    else if (id == B_START) tStr("Bắt đầu");
    else if (id == B_SUBMIT) tStr("Trình tấu (X)");
    else if (id == B_CLEAR) tStr("Chọn lại");
    else if (id == B_APPROVE) tStr("Chuẩn (Space)");
    else if (id == B_REJECT) tStr("Bác (Shift)");
    else if (id == B_SEAL_LOYAL) tStr("Ấn Trung (Space)");
    else if (id == B_SEAL_TRAITOR) tStr("Ấn Phản (Shift)");
    else if (id == B_CHECK) {
      tStr("Điều tra ghế ");
      tNum(cursor + 1);
      tStr(" (S)");
    } else if (id == B_MARK) {
      if (vs(S_MARKS + local) == cursor) tStr("Bỏ nghi ghế ");
      else tStr("Nghi ngờ ghế ");
      tNum(cursor + 1);
      tStr(" (Z)");
    } else if (id == B_REMATCH) tStr("Chơi lại");
    else if (id == B_EXIT) tStr("Thoát");
    const size: f32 = h >= <f32>50.0 ? <f32>20.0 : <f32>16.0;
    tDraw(x + w * <f32>0.5, yy + h * <f32>0.5 + size * <f32>0.36, size, BON[i] ? C_IVORY : 0x8a7a6a);
    setTextMaxWidth(<f32>0.0);
  }
}

function drawLobby(): void {
  panel(<f32>330.0, <f32>86.0, <f32>620.0, <f32>520.0);
  setTextAlign(ALIGN_CENTER);
  setFont(FONT_BOLD);
  setGlow(<f32>16.0, C_GOLD);
  text("MẬT LỆNH HOÀNG CUNG", TABLE_X, <f32>140.0, <f32>40.0, C_GOLD);
  setGlow(<f32>0.0, 0);
  setFont(FONT_SANS);
  text("Trung Thần thông qua 3 chiếu chỉ — Gian Thần ẩn mình phá hoại.", TABLE_X, <f32>172.0, <f32>16.0, C_IVORY);
  text("Không ai biết ai. Hãy bàn bạc, tố cáo và bỏ phiếu thật khôn.", TABLE_X, <f32>194.0, <f32>16.0, C_IVORY);
  const seats = seatsN();
  const hum = humans();
  const conn = vs(S_CONNECTED);
  setTextAlign(ALIGN_LEFT);
  for (let s = 0; s < seats; s++) {
    const col = s % 2;
    const row = s / 2;
    const x = <f32>380.0 + <f32>col * <f32>290.0;
    const y = <f32>236.0 + <f32>row * <f32>40.0;
    fillEllipse(x + <f32>10.0, y - <f32>6.0, <f32>9.0, <f32>9.0, seatColor(s));
    setTextMaxWidth(<f32>250.0);
    tReset();
    tNum(s + 1);
    tStr(". ");
    tName(s, hum);
    if (s >= hum) tStr(" (máy)");
    else if (((conn >> s) & 1) != 0) tStr(" — đã vào");
    else tStr(" — đang chờ...");
    tDraw(x + <f32>28.0, y, <f32>16.0, s < hum && ((conn >> s) & 1) == 0 ? 0xc0a080 : C_IVORY);
    setTextMaxWidth(<f32>0.0);
  }
  setTextAlign(ALIGN_CENTER);
  if (local == 0) {
    text("Độ khó bot (↑/↓):", TABLE_X, <f32>456.0, <f32>16.0, 0xc0a080);
  } else {
    const pulse = <f32>0.6 + <f32>0.4 * Mathf.sin(animT * <f32>0.005);
    setAlpha(pulse);
    text("Chờ chủ phòng bắt đầu...", TABLE_X, <f32>520.0, <f32>22.0, C_GOLD);
    setAlpha(<f32>1.0);
  }
}

function drawRoleCard(): void {
  setAlpha(<f32>0.75);
  fillRect(<f32>0.0, <f32>0.0, <f32>1280.0, <f32>720.0, 0x100404);
  setAlpha(<f32>1.0);
  const t = phaseAge / <f32>500.0;
  const sc = t >= <f32>1.0 ? <f32>1.0 : easeOutBack(t);
  const w = <f32>420.0 * sc;
  const h = <f32>320.0 * sc;
  const role = myRole();
  setGlow(<f32>24.0, roleColor(role));
  fillRound(TABLE_X - w * <f32>0.5, <f32>340.0 - h * <f32>0.5, w, h, <f32>16.0, C_IVORY);
  setGlow(<f32>0.0, 0);
  strokeRound(TABLE_X - w * <f32>0.5 + <f32>8.0, <f32>340.0 - h * <f32>0.5 + <f32>8.0, w - <f32>16.0, h - <f32>16.0, <f32>12.0, <f32>3.0, roleColor(role) == C_GOLD ? 0xb08020 : roleColor(role));
  if (sc < <f32>0.9) return;
  setTextAlign(ALIGN_CENTER);
  setFont(FONT_SANS);
  text("Vai bí mật của bạn", TABLE_X, <f32>222.0, <f32>18.0, 0x5a3a2a);
  setFont(FONT_BOLD);
  text(roleName(role), TABLE_X, <f32>280.0, <f32>48.0, role == ROLE_TRAITOR ? C_INK : (role == ROLE_CENSOR ? 0xa06a10 : 0x2a7a5a));
  drawMandarin(TABLE_X, <f32>350.0, role == ROLE_TRAITOR ? C_INK : seatColor(local), <f32>0.0);
  setFont(FONT_SANS);
  setTextMaxWidth(<f32>380.0);
  if (role == ROLE_TRAITOR) {
    tReset();
    tStr("Đồng bọn: ");
    const tm = vs(S_TRAITORS);
    let first = true;
    for (let s = 0; s < seatsN(); s++) {
      if (((tm >> s) & 1) == 0 || s == local) continue;
      if (!first) tStr(", ");
      tName(s, humans());
      first = false;
    }
    tDraw(TABLE_X, <f32>436.0, <f32>17.0, C_INK);
  } else if (role == ROLE_CENSOR) {
    text("Bạn có 1 lần điều tra phe của một người.", TABLE_X, <f32>436.0, <f32>16.0, 0x5a3a2a);
  } else {
    text("Hãy tìm ra Gian Thần đang ẩn trong triều.", TABLE_X, <f32>436.0, <f32>16.0, 0x5a3a2a);
  }
  setTextMaxWidth(<f32>0.0);
  const sec = <i32>Mathf.ceil(timerMs / <f32>1000.0);
  if (sec <= 3 && sec > 0) {
    tReset();
    tStr("Bắt đầu sau ");
    tNum(sec);
    setFont(FONT_BOLD);
    tDraw(TABLE_X, <f32>540.0, <f32>26.0, C_GOLD);
  }
}

function drawSealReveal(): void {
  const n = bits(vs(S_TEAM));
  setAlpha(<f32>0.8);
  fillRound(TABLE_X - <f32>290.0, <f32>296.0, <f32>580.0, <f32>120.0, <f32>16.0, 0x140606);
  setAlpha(<f32>1.0);
  for (let i = 0; i < n; i++) {
    const x = sealX(i, n);
    const start = <f32>400.0 + <f32>i * <f32>380.0;
    const t = (phaseAge - start + <f32>200.0) / <f32>200.0;
    const flipped = phaseAge >= start;
    let w: f32 = 70.0;
    if (t > <f32>0.0 && t < <f32>1.0) w = <f32>70.0 * Mathf.abs(Mathf.cos(t * <f32>3.1415926));
    if (!flipped) {
      fillRound(x - w * <f32>0.5, <f32>321.0, w, <f32>70.0, <f32>8.0, 0x6a4a2a);
      strokeRound(x - w * <f32>0.5, <f32>321.0, w, <f32>70.0, <f32>8.0, <f32>2.0, C_GOLD);
    } else {
      const sab = SEAL_ORDER[i] == 1;
      const age = (phaseAge - start) / <f32>250.0;
      const sc = age >= <f32>1.0 ? <f32>1.0 : easeOutBack(age);
      const ww = <f32>70.0 * sc;
      setGlow(<f32>16.0, sab ? C_INK_LIGHT : C_GOLD);
      fillRound(x - ww * <f32>0.5, <f32>356.0 - ww * <f32>0.5, ww, ww, <f32>10.0, sab ? C_INK : C_RED);
      setGlow(<f32>0.0, 0);
      strokeRound(x - ww * <f32>0.4, <f32>356.0 - ww * <f32>0.4, ww * <f32>0.8, ww * <f32>0.8, <f32>6.0, <f32>2.0, C_GOLD);
      if (sc > <f32>0.8) {
        setTextAlign(ALIGN_CENTER);
        setFont(FONT_BOLD);
        text(sab ? "PHẢN" : "TRUNG", x, <f32>363.0, <f32>17.0, C_IVORY);
      }
    }
  }
}

function drawOver(): void {
  setAlpha(<f32>0.7);
  fillRect(<f32>0.0, <f32>0.0, <f32>1280.0, <f32>720.0, 0x100404);
  setAlpha(<f32>1.0);
  panel(<f32>290.0, <f32>70.0, <f32>700.0, <f32>540.0);
  const winner = vs(S_WINNER);
  const mine = myRole() == ROLE_TRAITOR ? WINNER_TRAITOR : WINNER_LOYAL;
  setTextAlign(ALIGN_CENTER);
  setFont(FONT_BOLD);
  const wc = winner == WINNER_LOYAL ? C_JADE : C_INK_LIGHT;
  setGlow(<f32>18.0, wc);
  text(winner == WINNER_LOYAL ? "TRUNG THẦN THẮNG!" : "GIAN THẦN THẮNG!", TABLE_X, <f32>128.0, <f32>40.0, wc);
  setGlow(<f32>0.0, 0);
  text(winner == mine ? "Bạn THẮNG ván này" : "Bạn THUA ván này", TABLE_X, <f32>164.0, <f32>22.0, winner == mine ? C_GOLD : C_RED);
  setFont(FONT_SANS);
  tReset();
  tStr("Kết quả: ");
  tNum(vs(S_LOYAL_WINS));
  tStr(" chiếu thành — ");
  tNum(vs(S_TRAITOR_WINS));
  tStr(" chiếu hỏng/loạn");
  tDraw(TABLE_X, <f32>192.0, <f32>16.0, C_IVORY);
  const seats = seatsN();
  const tm = vs(S_TRAITORS);
  const censor = vs(S_CENSOR);
  for (let s = 0; s < seats; s++) {
    const col = s % 2;
    const row = s / 2;
    const x = <f32>330.0 + <f32>col * <f32>320.0;
    const y = <f32>236.0 + <f32>row * <f32>62.0;
    const traitor = ((tm >> s) & 1) != 0;
    const won = (traitor && winner == WINNER_TRAITOR) || (!traitor && winner == WINNER_LOYAL);
    fillRound(x, y, <f32>300.0, <f32>52.0, <f32>8.0, s == local ? 0x3a2a0a : 0x2a1010);
    strokeRound(x, y, <f32>300.0, <f32>52.0, <f32>8.0, <f32>1.5, won ? C_GOLD : 0x5a3a3a);
    fillEllipse(x + <f32>26.0, y + <f32>26.0, <f32>14.0, <f32>14.0, seatColor(s));
    setTextAlign(ALIGN_LEFT);
    setFont(FONT_BOLD);
    setTextMaxWidth(<f32>160.0);
    tReset();
    tNum(s + 1);
    tStr(". ");
    tName(s, humans());
    tDraw(x + <f32>50.0, y + <f32>22.0, <f32>16.0, C_IVORY);
    setTextMaxWidth(<f32>0.0);
    setFont(FONT_SANS);
    const role = traitor ? ROLE_TRAITOR : (s == censor ? ROLE_CENSOR : 0);
    text(roleName(role), x + <f32>50.0, y + <f32>42.0, <f32>14.0, roleColor(role));
    setTextAlign(ALIGN_RIGHT);
    text(won ? "Thắng" : "Thua", x + <f32>288.0, y + <f32>32.0, <f32>16.0, won ? C_GOLD : 0x907070);
  }
  setTextAlign(ALIGN_CENTER);
  if (local != 0) text("Chờ chủ phòng bấm Chơi lại...", <f32>530.0, <f32>520.0, <f32>15.0, 0xc0a080);
}

function drawHint(): void {
  const ph = phase();
  setTextAlign(ALIGN_CENTER);
  setFont(FONT_SANS);
  setAlpha(<f32>0.85);
  let s = "←/→ chọn ghế · Z nghi ngờ · Chuột: bấm ghế và nút";
  if (ph == PH_LOBBY) s = local == 0 ? "↑/↓ đổi độ khó · Space bắt đầu · Bot lấp đủ 5 ghế" : "Đang chờ chủ phòng · Bàn bạc qua voice";
  else if (ph == PH_OVER) s = local == 0 ? "Space chơi lại · Bấm Thoát để về sảnh" : "Bấm Thoát để về sảnh";
  else if (ph == PH_PROPOSE && vs(S_CHANCELLOR) == local) s = "←/→ chọn ghế · Space thêm/bớt · X trình tấu · Shift chọn lại · Z nghi ngờ";
  else if (ph == PH_VOTE) s = "Space = Chuẩn · Shift = Bác · ←/→ chọn ghế · Z nghi ngờ · S điều tra (Ngự Sử)";
  else if (ph == PH_MISSION) s = "Space = Ấn Trung · Shift = Ấn Phản (chỉ Gian Thần) · Z nghi ngờ";
  text(s, TABLE_X, <f32>708.0, <f32>14.0, 0xc0a080);
  setAlpha(<f32>1.0);
}

// ---------- Debug hooks ----------
export function viewDbgGotState(): bool { return gotState; }
export function viewDbgByte(off: i32): i32 { return off >= 0 && off < STATE_LEN ? vs(off) : -1; }
export function viewDbgCursor(): i32 { return cursor; }
export function viewDbgSetCursor(s: i32): void { cursor = s; }
export function viewDbgSel(): i32 { return selMask; }
export function viewDbgSetSel(m: i32): void { selMask = m; }
export function viewDbgDiff(): i32 { return lobbyDiff; }
export function viewDbgPress(id: i32): void { doButton(id); }
