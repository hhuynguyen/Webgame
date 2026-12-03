// Tetris Battle: 2-player P2P versus Tetris for the Game Hub (Wasm ABI v1).
// SRS rotation, T-Spin + all-spin detection, combo / back-to-back / perfect clear attacks,
// garbage cancelling, lock delay, match timer, synthesized sound and visual effects.

import {
  IN_ACTION, IN_ACTION2, IN_ACTION3, IN_ACTION4, IN_DOWN, IN_LEFT, IN_RIGHT, IN_UP,
  SND_ATTACK, SND_B2B, SND_CANCEL, SND_CLEAR, SND_COMBO, SND_DANGER, SND_GARBAGE_RISE, SND_GO,
  SND_HARD_DROP, SND_HIT, SND_HOLD, SND_LOCK, SND_LOSE, SND_MOVE, SND_PERFECT, SND_ROTATE,
  SND_SPIN, SND_SPIN_READY, SND_TETRIS, SND_TICK, SND_WIN,
  fillRect, hostClear, netSend, playSound, setAlpha, setFont, setGlow, setTextAlign,
  tChar, tDraw, tFixed, tNum, tReset, tStr, text,
} from "./host";
import {
  COLOR, COLOR_DARK, COLOR_LIGHT, GARBAGE, P_I, P_O, P_T, Rng, T_CORNERS, T_FRONT,
  cellX, cellY, initTables, kickX, kickY, peekQueue, popQueue, resetQueue,
} from "./pieces";
import {
  BOARD_H, BOARD_W, CELL, LBX, LBY, MAX_OPPS, MINI_CELL, MINI_H, MINI_W, OBX, OBY,
  POP_ACTION, POP_CANCEL, POP_GO, PROJ_IN, PROJ_OUT, SPIN_FULL, SPIN_MINI, SPIN_NONE,
  addPopup, addRowFlash, addShake, burst, flashBoard, fxClock, fxRng, landedIn, landedOut, launch,
  meterFlash, oppBoardH, oppBoardW, oppBoardX, oppBoardY, renderBoardFx, renderParticles,
  renderPopups, renderProjectiles, resetFx, setDropTrail, shakeX, shakeY, spawnParticle, updateFx,
} from "./fx";

// ---------- Board ----------
const COLS: i32 = 10;
const ROWS: i32 = 24; // top 4 rows are hidden spawn space
const HIDDEN: i32 = 4;
const VISIBLE: i32 = 20;
const BOARD = new StaticArray<u8>(COLS * ROWS);
const OPP_BOARDS = new StaticArray<u8>(MAX_OPPS * COLS * VISIBLE);

// ---------- Network ----------
// State packet (240 bytes), sent every 50 ms and on every lock:
//   0 u8 type=1 | 1 u8 flags (1 dead, 2 wants rematch, 4 playing) | 2 u16 round | 4 u32 seq
//   8 u32 score | 12 u32 elapsed ms | 16 u16 lines | 18 u16 garbage sent (after cancel, cumulative)
//  20 u16 attack total | 22 u16 pieces | 24 u8 combo | 25 u8 b2b | 26 u8 max combo | 27 u8 pending
//  28 u16 event seq | 30 u8 piece | 31 u8 spin | 32 u8 lines | 33 u8 ren | 34 u8 b2b | 35 u8 pc
//  36 u8 attack | 40..239 visible board with the active piece baked in
const INBOX_SIZE: i32 = 512;
const INBOX: usize = memory.data(512);
const OUTBOX: usize = memory.data(256);
const PKT_STATE: i32 = 1;
const PKT_LEN: i32 = 240;
const PKT_BOARD: i32 = 40;
const FLAG_DEAD: i32 = 1;
const FLAG_REMATCH: i32 = 2;
const FLAG_PLAYING: i32 = 4;

// ---------- Tuning ----------
const DAS_MS: f32 = 150;
const ARR_MS: f32 = 35;
const SOFT_DROP_DELAY_MS: f32 = 120; // hold Down this long before rows repeat
const SOFT_DROP_MS: f32 = 50;        // then one row every 50 ms (20 rows/s)
const LOCK_DELAY_MS: f32 = 500;
const MAX_LOCK_RESETS: i32 = 15;
const SEND_MS: f32 = 50;
const COUNTDOWN_MS: f32 = 2400;
const GARBAGE_CAP_PER_LOCK: i32 = 10;
const DANGER_ROWS: i32 = 5;
const MAX_LEVEL: i32 = 15;

// ---------- Attack & score tables (index = lines cleared) ----------
const LINE_ATK: StaticArray<i32> = [0, 0, 1, 2, 4];
const LINE_PTS: StaticArray<i32> = [0, 100, 300, 500, 800];
const TSPIN_ATK: StaticArray<i32> = [0, 2, 4, 6, 6];
const TSPIN_PTS: StaticArray<i32> = [400, 800, 1200, 1600, 1600];
// T-Spin Mini and L/J/S/Z/I spins.
const MINI_ATK: StaticArray<i32> = [0, 1, 2, 3, 4];
const MINI_PTS: StaticArray<i32> = [100, 200, 400, 800, 1000];
// Extra garbage by combo (REN) count.
const COMBO_ATK: StaticArray<i32> = [0, 1, 1, 2, 2, 3, 3, 4, 4, 4, 5, 5];
const PERFECT_CLEAR_ATK: i32 = 10;
const PERFECT_CLEAR_PTS: i32 = 3000;

// ---------- Match state ----------
const PH_COUNTDOWN: i32 = 0;
const PH_PLAYING: i32 = 1;
const PH_OVER: i32 = 2;

const RESULT_NONE: i32 = 0;
const RESULT_WIN: i32 = 1;
const RESULT_LOSE: i32 = 2;
const RESULT_DRAW: i32 = 3;

let localIndex: i32 = 0;
let playerCount: i32 = 1;
let seedBase: i32 = 1;
let round: i32 = 0;
let phase: i32 = PH_COUNTDOWN;
let phaseTimer: f32 = 0;
let result: i32 = RESULT_NONE;
let wantRematch = false;
const garbageRng = new Rng();

// Active piece
let curP: i32 = 0;
let curR: i32 = 0;
let curX: i32 = 3;
let curY: i32 = 0;
let holdP: i32 = -1;
let holdUsed = false;
let lastRotate = false;
let lastKick: i32 = 0;
let fallTimer: f32 = 0;
let lockTimer: f32 = 0;
let lockResets: i32 = 0;
let lowestY: i32 = 0;
let dead = false;

// Stats
let score: i32 = 0;
let lines: i32 = 0;
let pieces: i32 = 0;
let attackTotal: i32 = 0;
let sentTotal: i32 = 0;
let combo: i32 = 0; // consecutive clearing placements; REN = combo - 1
let maxCombo: i32 = 0;
let b2b: i32 = 0;   // consecutive difficult clears
let elapsed: f32 = 0;
let dangerTimer: f32 = 0;

// Incoming garbage queue (chunks keep their own hole column).
const MAX_CHUNKS: i32 = 16;
const PEND_ROWS = new StaticArray<i32>(MAX_CHUNKS);
const PEND_HOLE = new StaticArray<i32>(MAX_CHUNKS);
let pendChunks: i32 = 0;

// Last action event, mirrored to the opponent for their popups.
let evSeq: i32 = 0;
let evPiece: i32 = 0;
let evSpin: i32 = 0;
let evLines: i32 = 0;
let evRen: i32 = 0;
let evB2b: i32 = 0;
let evPc: i32 = 0;
let evAttack: i32 = 0;

// Input
let keys: i32 = 0;
let prevKeys: i32 = 0;
let dasDir: i32 = 0;
let dasTimer: f32 = 0;
let arrTimer: f32 = 0;
let softTimer: f32 = 0;
let sendTimer: f32 = 0;
let seq: u32 = 0;

// Opponent mirrors (up to MAX_OPPS = 3 remote players)
const OPP_CONNECTED = new StaticArray<bool>(MAX_OPPS);
const OPP_SEQ = new StaticArray<u32>(MAX_OPPS);
const OPP_DEAD = new StaticArray<bool>(MAX_OPPS);
const OPP_PLAYING = new StaticArray<bool>(MAX_OPPS);
const OPP_WANTS_REMATCH = new StaticArray<bool>(MAX_OPPS);
const OPP_SCORE = new StaticArray<i32>(MAX_OPPS);
const OPP_ELAPSED = new StaticArray<i32>(MAX_OPPS);
const OPP_LINES = new StaticArray<i32>(MAX_OPPS);
const OPP_SENT_SEEN = new StaticArray<i32>(MAX_OPPS);
const OPP_ATTACK = new StaticArray<i32>(MAX_OPPS);
const OPP_PIECES = new StaticArray<i32>(MAX_OPPS);
const OPP_COMBO = new StaticArray<i32>(MAX_OPPS);
const OPP_B2B = new StaticArray<i32>(MAX_OPPS);
const OPP_MAX_COMBO = new StaticArray<i32>(MAX_OPPS);
const OPP_PENDING = new StaticArray<i32>(MAX_OPPS);
const OPP_EV_SEQ = new StaticArray<i32>(MAX_OPPS);

@inline function oppCount(): i32 {
  return max(playerCount - 1, 0);
}

function oppSlot(peer: i32): i32 {
  if (peer < 0 || peer >= playerCount || peer == localIndex) return -1;
  return peer < localIndex ? peer : peer - 1;
}

@inline function oppPeerIndex(slot: i32): i32 {
  return slot < localIndex ? slot : slot + 1;
}

function aliveOpps(): i32 {
  const oc = oppCount();
  let n = 0;
  for (let s = 0; s < oc; s++) {
    if (!OPP_DEAD[s]) n++;
  }
  return n;
}

function allOppsWantRematch(): bool {
  const oc = oppCount();
  if (oc <= 0) return false;
  for (let s = 0; s < oc; s++) {
    if (!OPP_WANTS_REMATCH[s]) return false;
  }
  return true;
}

function rematchReadyCount(): i32 {
  const oc = oppCount();
  let n = wantRematch ? 1 : 0;
  for (let s = 0; s < oc; s++) {
    if (OPP_WANTS_REMATCH[s]) n++;
  }
  return n;
}

// ============================================================
// Board helpers
// ============================================================

@inline function idx(x: i32, y: i32): i32 {
  return y * COLS + x;
}

function occupied(x: i32, y: i32): bool {
  if (x < 0 || x >= COLS || y >= ROWS) return true;
  if (y < 0) return false;
  return BOARD[idx(x, y)] != 0;
}

function fits(piece: i32, rot: i32, x: i32, y: i32): bool {
  for (let c = 0; c < 4; c++) {
    if (occupied(x + cellX(piece, rot, c), y + cellY(piece, rot, c))) return false;
  }
  return true;
}

function ghostY(): i32 {
  let y = curY;
  while (fits(curP, curR, curX, y + 1)) y++;
  return y;
}

function rowFull(y: i32): bool {
  for (let x = 0; x < COLS; x++) if (BOARD[idx(x, y)] == 0) return false;
  return true;
}

function boardEmpty(): bool {
  for (let i = 0; i < COLS * ROWS; i++) if (BOARD[i] != 0) return false;
  return true;
}

function stackTop(): i32 {
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) if (BOARD[idx(x, y)] != 0) return y;
  }
  return ROWS;
}

function level(): i32 {
  return min(1 + lines / 10, MAX_LEVEL);
}

/** Guideline gravity: ms per row. */
function gravityMs(): f32 {
  const l = <f64>(level() - 1);
  return <f32>(Math.pow(0.8 - l * 0.007, l) * 1000.0);
}

function pendingTotal(): i32 {
  let total = 0;
  for (let i = 0; i < pendChunks; i++) total += PEND_ROWS[i];
  return total;
}

// ============================================================
// Piece control
// ============================================================

function spawn(piece: i32): void {
  curP = piece;
  curR = 0;
  curX = 3;
  curY = piece == P_I ? 2 : 3;
  lastRotate = false;
  lastKick = 0;
  fallTimer = 0;
  lockTimer = 0;
  lockResets = 0;
  softTimer = -SOFT_DROP_DELAY_MS; // Down still held from the last piece waits before repeating
  if (!fits(curP, curR, curX, curY)) {
    die(); // block out
    return;
  }
  if (fits(curP, curR, curX, curY + 1)) curY++;
  lowestY = curY;
}

/** Lock delay reset after a successful move or rotation (limited per piece). */
function onPieceMoved(): void {
  if (curY > lowestY) {
    lowestY = curY;
    lockResets = 0;
  }
  if (!fits(curP, curR, curX, curY + 1) || lockTimer > 0) {
    if (lockResets < MAX_LOCK_RESETS) {
      lockTimer = 0;
      lockResets++;
    }
  }
}

function tryMove(dx: i32): bool {
  if (!fits(curP, curR, curX + dx, curY)) return false;
  curX += dx;
  lastRotate = false;
  onPieceMoved();
  playSound(SND_MOVE, 0);
  return true;
}

function tryRotate(dir: i32): void {
  if (curP == P_O) return;
  const to = (curR + dir) & 3;
  const d = dir > 0 ? 0 : 1;
  for (let k = 0; k < 5; k++) {
    const kx = kickX(curP, curR, d, k);
    const ky = kickY(curP, curR, d, k);
    if (fits(curP, to, curX + kx, curY + ky)) {
      curR = to;
      curX += kx;
      curY += ky;
      lastRotate = true;
      lastKick = k;
      onPieceMoved();
      if (detectSpin() != SPIN_NONE) {
        playSound(SND_SPIN_READY, 0);
        sparklePiece();
      } else {
        playSound(SND_ROTATE, 0);
      }
      return;
    }
  }
}

function hold(): void {
  if (holdUsed) return;
  holdUsed = true;
  playSound(SND_HOLD, 0);
  const prev = holdP;
  holdP = curP;
  spawn(prev < 0 ? popQueue() : prev);
}

/**
 * T: 3-corner rule; full when both front corners are filled or the last SRS kick was used.
 * L/J/S/Z/I: immobile after rotation (cannot move left, right or up) counts as a mini spin.
 */
function detectSpin(): i32 {
  if (!lastRotate || curP == P_O) return SPIN_NONE;
  if (curP == P_T) {
    let corners = 0;
    for (let i = 0; i < 4; i++) {
      if (occupied(curX + <i32>T_CORNERS[i * 2], curY + <i32>T_CORNERS[i * 2 + 1])) corners++;
    }
    if (corners < 3) return SPIN_NONE;
    let front = 0;
    for (let i = 0; i < 2; i++) {
      const at = curR * 4 + i * 2;
      if (occupied(curX + <i32>T_FRONT[at], curY + <i32>T_FRONT[at + 1])) front++;
    }
    return front == 2 || lastKick == 4 ? SPIN_FULL : SPIN_MINI;
  }
  const immobile =
    !fits(curP, curR, curX - 1, curY) &&
    !fits(curP, curR, curX + 1, curY) &&
    !fits(curP, curR, curX, curY - 1);
  return immobile ? SPIN_MINI : SPIN_NONE;
}

function hardDrop(): void {
  const gy = ghostY();
  const dist = gy - curY;
  score += dist * 2;
  const color = COLOR[curP + 1];
  for (let c = 0; c < 4; c++) {
    const x = LBX + <f32>(curX + cellX(curP, curR, c)) * CELL;
    const top = <f32>(max(curY + cellY(curP, curR, c), HIDDEN) - HIDDEN) * CELL + LBY;
    const bottom = <f32>(gy + cellY(curP, curR, c) - HIDDEN + 1) * CELL + LBY;
    setDropTrail(c, x, top, bottom, color);
    burst(x + CELL * 0.5, bottom, 2, 0.12, color);
  }
  if (dist > 0) lastRotate = false;
  curY = gy;
  addShake(dist > 4 ? <f32>3 : <f32>1.5);
  playSound(SND_HARD_DROP, 0);
  lockPiece();
}

// ============================================================
// Locking, line clears, attack
// ============================================================

function burstRow(y: i32, intensity: i32): void {
  const py = LBY + <f32>(y - HIDDEN) * CELL + CELL * 0.5;
  for (let x = 0; x < COLS; x++) {
    const color = COLOR[BOARD[idx(x, y)]];
    const px = LBX + <f32>x * CELL + CELL * 0.5;
    const spread = <f32>(x - 5) * 0.03;
    for (let k = 0; k < intensity; k++) {
      spawnParticle(
        px, py,
        spread + (fxRng.float() - 0.5) * 0.35,
        -fxRng.float() * 0.45 - 0.05,
        fxRng.float() * 500 + 450,
        fxRng.float() * 3 + 2,
        k == 0 ? 0xffffff : color,
      );
    }
  }
}

function sparklePiece(): void {
  for (let c = 0; c < 4; c++) {
    const x = LBX + <f32>(curX + cellX(curP, curR, c)) * CELL + CELL * 0.5;
    const y = LBY + <f32>(curY + cellY(curP, curR, c) - HIDDEN) * CELL + CELL * 0.5;
    burst(x, y, 3, 0.15, 0xfef08a);
  }
}

function collapseRows(): void {
  let write = ROWS - 1;
  for (let y = ROWS - 1; y >= 0; y--) {
    if (rowFull(y)) continue;
    if (write != y) {
      for (let x = 0; x < COLS; x++) BOARD[idx(x, write)] = BOARD[idx(x, y)];
    }
    write--;
  }
  for (let y = write; y >= 0; y--) {
    for (let x = 0; x < COLS; x++) BOARD[idx(x, y)] = 0;
  }
}

function lockPiece(): void {
  const spin = detectSpin();
  const value = <u8>(curP + 1);
  let lockOut = true;
  for (let c = 0; c < 4; c++) {
    const x = curX + cellX(curP, curR, c);
    const y = curY + cellY(curP, curR, c);
    if (x >= 0 && x < COLS && y >= 0 && y < ROWS) BOARD[idx(x, y)] = value;
    if (y >= HIDDEN) lockOut = false;
  }
  pieces++;

  let cleared = 0;
  const intensity = spin != SPIN_NONE ? 4 : 2;
  for (let y = 0; y < ROWS; y++) {
    if (!rowFull(y)) continue;
    cleared++;
    if (y >= HIDDEN) {
      burstRow(y, cleared >= 4 ? 4 : intensity);
      addRowFlash(y - HIDDEN, spin != SPIN_NONE ? COLOR[curP + 1] : 0x93c5fd);
    }
  }
  if (cleared > 0) collapseRows();
  else playSound(SND_LOCK, 0);

  const perfect = cleared > 0 && boardEmpty();
  resolveClear(cleared, spin, perfect);

  if (lockOut) {
    die();
    return;
  }
  if (cleared == 0) applyPendingGarbage();
  if (dead) return;
  holdUsed = false;
  spawn(popQueue());
  sendState();
}

function resolveClear(cleared: i32, spin: i32, perfect: bool): void {
  let attack = 0;
  let pts = 0;
  if (spin == SPIN_FULL) {
    attack = TSPIN_ATK[cleared];
    pts = TSPIN_PTS[cleared];
  } else if (spin == SPIN_MINI) {
    attack = MINI_ATK[cleared];
    pts = MINI_PTS[cleared];
  } else {
    attack = LINE_ATK[cleared];
    pts = LINE_PTS[cleared];
  }

  let b2bBonus = false;
  let ren = 0;
  if (cleared > 0) {
    const difficult = cleared >= 4 || spin != SPIN_NONE;
    if (difficult) {
      if (b2b > 0) {
        attack += 1;
        pts = pts * 3 / 2;
        b2bBonus = true;
      }
      b2b++;
    } else {
      b2b = 0;
    }
    combo++;
    if (combo > maxCombo) maxCombo = combo;
    ren = combo - 1;
    attack += COMBO_ATK[min(ren, 11)];
    pts += 50 * ren;
    lines += cleared;
  } else {
    combo = 0;
  }
  if (perfect) {
    attack += PERFECT_CLEAR_ATK;
    pts += PERFECT_CLEAR_PTS;
  }
  score += pts * level();

  // Attack: cancel incoming garbage first, send the rest.
  if (attack > 0) {
    attackTotal += attack;
    let remaining = attack;
    while (remaining > 0 && pendChunks > 0) {
      const take = min(remaining, PEND_ROWS[0]);
      PEND_ROWS[0] -= take;
      remaining -= take;
      if (PEND_ROWS[0] == 0) shiftChunk();
    }
    const blocked = attack - remaining;
    if (blocked > 0) {
      addPopup(0, POP_CANCEL, 0, 0, 0, 0, 0, false, blocked);
      burst(LBX - 8, LBY + BOARD_H - 20, 16, 0.25, 0x7dd3fc);
      playSound(SND_CANCEL, 0);
    }
    if (remaining > 0 && playerCount > 1) {
      sentTotal += remaining;
      const oc = oppCount();
      const fx = LBX + BOARD_W * 0.5;
      const fy = LBY + BOARD_H * 0.4;
      for (let s = 0; s < oc; s++) {
        if (OPP_DEAD[s]) continue;
        const tx = oppBoardX(s, oc) + oppBoardW(oc) * 0.5;
        const ty = oppBoardY(oc) + oppBoardH(oc) * 0.6;
        launch(PROJ_OUT, fx, fy, tx, ty, remaining, s + 1);
      }
      playSound(SND_ATTACK, remaining);
    }
  }

  // Feedback
  const showPopup = spin != SPIN_NONE || cleared >= 4 || perfect || ren >= 1;
  if (showPopup) {
    addPopup(0, POP_ACTION, curP, spin, cleared, ren, b2bBonus ? b2b : 0, perfect, attack);
    evSeq = (evSeq + 1) & 0xffff;
    evPiece = curP;
    evSpin = spin;
    evLines = cleared;
    evRen = ren;
    evB2b = b2bBonus ? b2b : 0;
    evPc = perfect ? 1 : 0;
    evAttack = attack;
  }
  if (spin != SPIN_NONE) {
    playSound(SND_SPIN, cleared);
    addShake(<f32>(cleared * 2 + 2));
  } else if (cleared >= 4) {
    playSound(SND_TETRIS, 4);
    addShake(6);
  } else if (cleared > 0) {
    playSound(SND_CLEAR, cleared);
  }
  if (ren >= 1) playSound(SND_COMBO, ren);
  if (b2bBonus) playSound(SND_B2B, b2b);
  if (perfect) {
    playSound(SND_PERFECT, 0);
    flashBoard(0, 0xfde047);
    for (let k = 0; k < 6; k++) {
      burst(LBX + fxRng.float() * BOARD_W, LBY + fxRng.float() * BOARD_H, 20, 0.4, COLOR[1 + k]);
    }
  }
}

function shiftChunk(): void {
  for (let i = 1; i < pendChunks; i++) {
    PEND_ROWS[i - 1] = PEND_ROWS[i];
    PEND_HOLE[i - 1] = PEND_HOLE[i];
  }
  pendChunks--;
}

function addPending(rows: i32): void {
  if (pendChunks < MAX_CHUNKS) {
    PEND_ROWS[pendChunks] = rows;
    PEND_HOLE[pendChunks] = garbageRng.below(COLS);
    pendChunks++;
  } else {
    PEND_ROWS[MAX_CHUNKS - 1] += rows;
  }
}

function insertGarbage(rows: i32, hole: i32): void {
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < COLS; x++) if (BOARD[idx(x, y)] != 0) dead = true;
  }
  for (let y = 0; y < ROWS - rows; y++) {
    for (let x = 0; x < COLS; x++) BOARD[idx(x, y)] = BOARD[idx(x, y + rows)];
  }
  for (let y = ROWS - rows; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) BOARD[idx(x, y)] = x == hole ? 0 : <u8>GARBAGE;
  }
}

function applyPendingGarbage(): void {
  let budget = GARBAGE_CAP_PER_LOCK;
  let inserted = 0;
  while (budget > 0 && pendChunks > 0) {
    const take = min(budget, PEND_ROWS[0]);
    insertGarbage(take, PEND_HOLE[0]);
    PEND_ROWS[0] -= take;
    budget -= take;
    inserted += take;
    if (PEND_ROWS[0] == 0) shiftChunk();
  }
  if (inserted > 0) {
    playSound(SND_GARBAGE_RISE, inserted);
    addShake(<f32>(inserted + 2));
    for (let k = 0; k < inserted; k++) {
      burst(LBX + fxRng.float() * BOARD_W, LBY + BOARD_H - <f32>k * CELL, 4, 0.2, 0x9ca3af);
    }
  }
  if (dead) die();
}

function die(): void {
  dead = true;
  for (let y = HIDDEN; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (BOARD[idx(x, y)] != 0) BOARD[idx(x, y)] = <u8>GARBAGE;
    }
  }
  enterOver();
}

function enterOver(): void {
  if (phase == PH_OVER) return;
  phase = PH_OVER;
  phaseTimer = 0;
  wantRematch = false;
  if (playerCount <= 1) {
    result = RESULT_LOSE;
    playSound(SND_LOSE, 0);
  } else if (dead && aliveOpps() == 0) {
    result = RESULT_DRAW;
    playSound(SND_LOSE, 0);
  } else if (dead) {
    result = RESULT_LOSE;
    playSound(SND_LOSE, 0);
  } else {
    result = RESULT_WIN;
    playSound(SND_WIN, 0);
    for (let k = 0; k < 8; k++) {
      burst(LBX + fxRng.float() * BOARD_W, LBY + fxRng.float() * BOARD_H * 0.6, 24, 0.45, COLOR[1 + (k % 7)]);
    }
  }
  sendState();
}

// ============================================================
// Round lifecycle
// ============================================================

function startRound(r: i32): void {
  round = r;
  for (let i = 0; i < COLS * ROWS; i++) BOARD[i] = 0;
  for (let i = 0; i < MAX_OPPS * COLS * VISIBLE; i++) OPP_BOARDS[i] = 0;
  // All players get the same piece sequence; garbage holes differ per player.
  resetQueue(seedBase ^ (r * 0x45d9f3b));
  garbageRng.seed(seedBase ^ ((localIndex + 1) * 0x9e3779b1) ^ (r * 0x2c1b3c6d));
  fxRng.seed(seedBase ^ 0x5bd1e995 ^ localIndex);

  phase = PH_COUNTDOWN;
  phaseTimer = 0;
  result = RESULT_NONE;
  wantRematch = false;
  dead = false;
  holdP = -1;
  holdUsed = false;
  score = 0;
  lines = 0;
  pieces = 0;
  attackTotal = 0;
  sentTotal = 0;
  combo = 0;
  maxCombo = 0;
  b2b = 0;
  elapsed = 0;
  dangerTimer = 0;
  pendChunks = 0;
  evSeq = 0;
  keys = 0;
  prevKeys = 0;
  dasDir = 0;
  dasTimer = 0;
  arrTimer = 0;

  for (let s = 0; s < MAX_OPPS; s++) {
    OPP_DEAD[s] = false;
    OPP_PLAYING[s] = false;
    OPP_WANTS_REMATCH[s] = false;
    OPP_SCORE[s] = 0;
    OPP_ELAPSED[s] = 0;
    OPP_LINES[s] = 0;
    OPP_SENT_SEEN[s] = 0;
    OPP_ATTACK[s] = 0;
    OPP_PIECES[s] = 0;
    OPP_COMBO[s] = 0;
    OPP_B2B[s] = 0;
    OPP_MAX_COMBO[s] = 0;
    OPP_PENDING[s] = 0;
    OPP_EV_SEQ[s] = -1;
  }

  resetFx();
  spawn(popQueue());
  sendState();
}

// ============================================================
// Network
// ============================================================

function sendState(): void {
  if (playerCount <= 1) return;
  seq++;
  let flags = 0;
  if (dead) flags |= FLAG_DEAD;
  if (wantRematch) flags |= FLAG_REMATCH;
  if (phase == PH_PLAYING) flags |= FLAG_PLAYING;
  store<u8>(OUTBOX, <u8>PKT_STATE, 0);
  store<u8>(OUTBOX, <u8>flags, 1);
  store<u16>(OUTBOX, <u16>round, 2);
  store<u32>(OUTBOX, seq, 4);
  store<u32>(OUTBOX, <u32>score, 8);
  store<u32>(OUTBOX, <u32>elapsed, 12);
  store<u16>(OUTBOX, <u16>lines, 16);
  store<u16>(OUTBOX, <u16>sentTotal, 18);
  store<u16>(OUTBOX, <u16>attackTotal, 20);
  store<u16>(OUTBOX, <u16>pieces, 22);
  store<u8>(OUTBOX, <u8>min(combo, 255), 24);
  store<u8>(OUTBOX, <u8>min(b2b, 255), 25);
  store<u8>(OUTBOX, <u8>min(maxCombo, 255), 26);
  store<u8>(OUTBOX, <u8>min(pendingTotal(), 255), 27);
  store<u16>(OUTBOX, <u16>evSeq, 28);
  store<u8>(OUTBOX, <u8>evPiece, 30);
  store<u8>(OUTBOX, <u8>evSpin, 31);
  store<u8>(OUTBOX, <u8>evLines, 32);
  store<u8>(OUTBOX, <u8>min(evRen, 255), 33);
  store<u8>(OUTBOX, <u8>min(evB2b, 255), 34);
  store<u8>(OUTBOX, <u8>evPc, 35);
  store<u8>(OUTBOX, <u8>min(evAttack, 255), 36);

  const board = OUTBOX + <usize>PKT_BOARD;
  for (let i = 0; i < COLS * VISIBLE; i++) {
    store<u8>(board + <usize>i, BOARD[i + HIDDEN * COLS]);
  }
  if (!dead && phase != PH_OVER) {
    for (let c = 0; c < 4; c++) {
      const x = curX + cellX(curP, curR, c);
      const y = curY + cellY(curP, curR, c) - HIDDEN;
      if (x >= 0 && x < COLS && y >= 0 && y < VISIBLE) {
        store<u8>(board + <usize>(y * COLS + x), <u8>(curP + 1));
      }
    }
  }
  netSend(OUTBOX, PKT_LEN);
}

function receiveState(slot: i32, len: i32): void {
  if (len < PKT_LEN || <i32>load<u8>(INBOX, 0) != PKT_STATE) return;
  const pktRound = <i32>load<u16>(INBOX, 2);
  if (pktRound < round) return; // stale packet from an earlier round
  if (pktRound > round) {
    // Opponents already started the rematch.
    if (phase != PH_OVER) return;
    startRound(pktRound);
  }

  const pktSeq = load<u32>(INBOX, 4);
  if (OPP_CONNECTED[slot] && pktSeq <= OPP_SEQ[slot]) return; // out of order (unordered channel)
  OPP_CONNECTED[slot] = true;
  OPP_SEQ[slot] = pktSeq;

  const flags = <i32>load<u8>(INBOX, 1);
  const wasDead = OPP_DEAD[slot];
  OPP_DEAD[slot] = (flags & FLAG_DEAD) != 0;
  OPP_WANTS_REMATCH[slot] = (flags & FLAG_REMATCH) != 0;
  OPP_PLAYING[slot] = (flags & FLAG_PLAYING) != 0;
  OPP_SCORE[slot] = <i32>load<u32>(INBOX, 8);
  OPP_ELAPSED[slot] = <i32>load<u32>(INBOX, 12);
  OPP_LINES[slot] = <i32>load<u16>(INBOX, 16);
  OPP_ATTACK[slot] = <i32>load<u16>(INBOX, 20);
  OPP_PIECES[slot] = <i32>load<u16>(INBOX, 22);
  OPP_COMBO[slot] = <i32>load<u8>(INBOX, 24);
  OPP_B2B[slot] = <i32>load<u8>(INBOX, 25);
  OPP_MAX_COMBO[slot] = <i32>load<u8>(INBOX, 26);
  OPP_PENDING[slot] = <i32>load<u8>(INBOX, 27);

  const oc = oppCount();
  // Garbage: the sender's cumulative counter makes lost packets harmless.
  const oppSent = <i32>load<u16>(INBOX, 18);
  if (oppSent > OPP_SENT_SEEN[slot]) {
    const delta = oppSent - OPP_SENT_SEEN[slot];
    OPP_SENT_SEEN[slot] = oppSent;
    if (delta <= 40 && !dead && phase != PH_OVER) {
      addPending(delta);
      const fx = oppBoardX(slot, oc) + oppBoardW(oc) * 0.5;
      const fy = oppBoardY(oc) + oppBoardH(oc) * 0.4;
      launch(PROJ_IN, fx, fy, LBX - 8, LBY + BOARD_H - 40, delta, 0);
    }
  }

  const pktEv = <i32>load<u16>(INBOX, 28);
  if (OPP_EV_SEQ[slot] >= 0 && pktEv != OPP_EV_SEQ[slot]) {
    addPopup(
      slot + 1, POP_ACTION,
      <i32>load<u8>(INBOX, 30) % 7, <i32>load<u8>(INBOX, 31) % 3, <i32>load<u8>(INBOX, 32) % 5,
      <i32>load<u8>(INBOX, 33), <i32>load<u8>(INBOX, 34), load<u8>(INBOX, 35) != 0, <i32>load<u8>(INBOX, 36),
    );
  }
  OPP_EV_SEQ[slot] = pktEv;

  const board = INBOX + <usize>PKT_BOARD;
  const dstBase = slot * COLS * VISIBLE;
  for (let i = 0; i < COLS * VISIBLE; i++) {
    const v = load<u8>(board + <usize>i);
    OPP_BOARDS[dstBase + i] = v <= <u8>GARBAGE ? v : 0;
  }

  if (OPP_DEAD[slot] && !wasDead) {
    burst(oppBoardX(slot, oc) + oppBoardW(oc) * 0.5, oppBoardY(oc) + oppBoardH(oc) * 0.5, 40, 0.5, 0xf43f5e);
    if (aliveOpps() == 0 && !dead && phase != PH_OVER) {
      enterOver();
    }
  }
  checkRematch();
}

function checkRematch(): void {
  if (phase == PH_OVER && playerCount > 1 && wantRematch && allOppsWantRematch()) {
    startRound(round + 1);
  }
}

// ============================================================
// Update
// ============================================================

function handleInput(dt: f32, pressed: i32): void {
  if (pressed & IN_ACTION2) {
    hold();
    if (dead) return;
  }
  if (pressed & (IN_UP | IN_ACTION4)) tryRotate(1);
  if (pressed & IN_ACTION3) tryRotate(-1);

  let dir = 0;
  if (keys & IN_LEFT) dir -= 1;
  if (keys & IN_RIGHT) dir += 1;
  if (dir == 0) {
    dasDir = 0;
    dasTimer = 0;
    arrTimer = 0;
  } else if (dir != dasDir) {
    dasDir = dir;
    dasTimer = 0;
    arrTimer = 0;
    tryMove(dir);
  } else {
    dasTimer += dt;
    if (dasTimer >= DAS_MS) {
      arrTimer += dt;
      while (arrTimer >= ARR_MS) {
        arrTimer -= ARR_MS;
        if (!tryMove(dir)) {
          arrTimer = 0;
          break;
        }
      }
    }
  }

  if (pressed & IN_ACTION) {
    hardDrop();
    return;
  }

  // Soft drop: a tap moves exactly one row; holding repeats after a delay,
  // so the piece can be steered into spin slots.
  if (pressed & IN_DOWN) {
    softStep();
    softTimer = -SOFT_DROP_DELAY_MS;
  } else if ((keys & IN_DOWN) != 0) {
    softTimer += dt;
    while (softTimer >= SOFT_DROP_MS) {
      softTimer -= SOFT_DROP_MS;
      if (!softStep()) {
        softTimer = 0;
        break;
      }
    }
  }

  const interval = gravityMs();
  fallTimer += dt;
  while (fallTimer >= interval) {
    fallTimer -= interval;
    if (!fits(curP, curR, curX, curY + 1)) {
      fallTimer = 0;
      break;
    }
    curY++;
    lastRotate = false;
    if (curY > lowestY) {
      lowestY = curY;
      lockResets = 0;
    }
  }

  if (!fits(curP, curR, curX, curY + 1)) {
    lockTimer += dt;
    if (lockTimer >= LOCK_DELAY_MS || lockResets >= MAX_LOCK_RESETS) lockPiece();
  } else {
    lockTimer = 0;
  }
}

function softStep(): bool {
  if (!fits(curP, curR, curX, curY + 1)) return false;
  curY++;
  lastRotate = false;
  score += 1;
  fallTimer = 0;
  if (curY > lowestY) {
    lowestY = curY;
    lockResets = 0;
  }
  return true;
}

function updateDanger(dt: f32): void {
  if (stackTop() >= HIDDEN + DANGER_ROWS) {
    dangerTimer = 0;
    return;
  }
  dangerTimer -= dt;
  if (dangerTimer <= 0) {
    dangerTimer = 900;
    playSound(SND_DANGER, 0);
  }
}

export function game_init(local: i32, count: i32, seed: i32): void {
  initTables();
  playerCount = min(max(count, 1), 4);
  localIndex = max(0, min(local, playerCount - 1));
  seedBase = seed == 0 ? 1 : seed;
  for (let s = 0; s < MAX_OPPS; s++) {
    OPP_CONNECTED[s] = false;
    OPP_SEQ[s] = 0;
  }
  seq = 0;
  startRound(0);
}

export function game_input(mask: i32): void {
  keys = mask;
}

export function game_update(dt: f32): void {
  const pressed = keys & ~prevKeys;
  prevKeys = keys;
  updateFx(dt);
  if (landedIn > 0) playSound(SND_HIT, landedIn);

  if (phase == PH_COUNTDOWN) {
    const before = <i32>(phaseTimer / 800);
    phaseTimer += dt;
    const after = <i32>(phaseTimer / 800);
    if (phaseTimer == dt || after != before) {
      if (phaseTimer < COUNTDOWN_MS) playSound(SND_TICK, 0);
    }
    if (phaseTimer >= COUNTDOWN_MS) {
      phase = PH_PLAYING;
      phaseTimer = 0;
      addPopup(0, POP_GO, 0, 0, 0, 0, 0, false, 0);
      playSound(SND_GO, 0);
    }
  } else if (phase == PH_PLAYING) {
    elapsed += dt;
    handleInput(dt, pressed);
    if (phase == PH_PLAYING) updateDanger(dt);
  } else {
    phaseTimer += dt;
    if (phaseTimer > 600 && (pressed & IN_ACTION) != 0) {
      if (playerCount <= 1) startRound(round + 1);
      else if (!wantRematch) {
        wantRematch = true;
        playSound(SND_TICK, 0);
        sendState();
        checkRematch();
      }
    }
  }

  sendTimer += dt;
  if (sendTimer >= SEND_MS) {
    sendTimer = 0;
    sendState();
  }
}

export function game_on_packet(from: i32, len: i32): void {
  const slot = oppSlot(from);
  if (slot < 0) return;
  receiveState(slot, len);
}

export function net_buffer_ptr(): usize {
  return INBOX;
}

export function net_buffer_size(): i32 {
  return INBOX_SIZE;
}

// ============================================================
// Rendering
// ============================================================

const BG: i32 = 0x070a10;
const PANEL: i32 = 0x111827;
const MUTED: i32 = 0x64748b;
const LABEL: i32 = 0x94a3b8;
const WHITE: i32 = 0xf8fafc;
const COMBO_GLOW: StaticArray<i32> = [0xfde047, 0xfb923c, 0xf472b6, 0xa78bfa, 0x38bdf8, 0x34d399];

function drawCell(x: f32, y: f32, size: f32, v: i32): void {
  fillRect(x + 1, y + 1, size - 2, size - 2, COLOR[v]);
  fillRect(x + 1, y + 1, size - 2, size * 0.16, COLOR_LIGHT[v]);
  fillRect(x + 1, y + size - 1 - size * 0.16, size - 2, size * 0.16, COLOR_DARK[v]);
}

function drawBoardFrame(
  bx: f32, by: f32, glow: i32, glowStrength: f32,
  bw: f32 = BOARD_W, bh: f32 = BOARD_H, cell: f32 = CELL,
): void {
  if (glowStrength > 0) {
    setGlow(10 + glowStrength * 16, glow);
    fillRect(bx - 3, by - 3, bw + 6, bh + 6, glow);
    setGlow(0, 0);
  } else {
    fillRect(bx - 3, by - 3, bw + 6, bh + 6, 0x1f2937);
  }
  fillRect(bx, by, bw, bh, 0x0b0f17);
  for (let i = 1; i < COLS; i++) fillRect(bx + <f32>i * cell, by, 1, bh, 0x131a26);
  for (let i = 1; i < VISIBLE; i++) fillRect(bx, by + <f32>i * cell, bw, 1, 0x131a26);
}

function drawPreview(piece: i32, x: f32, y: f32, w: f32, h: f32, cell: f32, dim: bool): void {
  if (piece < 0) return;
  let minX = 9;
  let maxX = -9;
  let minY = 9;
  let maxY = -9;
  for (let c = 0; c < 4; c++) {
    minX = min(minX, cellX(piece, 0, c));
    maxX = max(maxX, cellX(piece, 0, c));
    minY = min(minY, cellY(piece, 0, c));
    maxY = max(maxY, cellY(piece, 0, c));
  }
  const ox = x + (w - <f32>(maxX - minX + 1) * cell) * 0.5;
  const oy = y + (h - <f32>(maxY - minY + 1) * cell) * 0.5;
  setAlpha(dim ? 0.35 : 1);
  for (let c = 0; c < 4; c++) {
    drawCell(ox + <f32>(cellX(piece, 0, c) - minX) * cell, oy + <f32>(cellY(piece, 0, c) - minY) * cell, cell, piece + 1);
  }
  setAlpha(1);
}

function drawLocalBoard(bx: f32, by: f32): void {
  let glow = 0;
  let strength: f32 = 0;
  if (combo >= 2 && phase == PH_PLAYING) {
    glow = COMBO_GLOW[(<i32>(fxClock() / 90)) % 6];
    strength = Mathf.min(<f32>(combo - 1) / 6, 1);
  } else if (b2b >= 2 && phase == PH_PLAYING) {
    glow = 0xf59e0b;
    strength = 0.3;
  }
  drawBoardFrame(bx, by, glow, strength);

  for (let y = HIDDEN; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const v = <i32>BOARD[idx(x, y)];
      if (v != 0) drawCell(bx + <f32>x * CELL, by + <f32>(y - HIDDEN) * CELL, CELL, v);
    }
  }

  if (!dead && phase != PH_OVER) {
    const gy = ghostY();
    setAlpha(0.22);
    for (let c = 0; c < 4; c++) {
      const y = gy + cellY(curP, curR, c);
      if (y >= HIDDEN) drawCell(bx + <f32>(curX + cellX(curP, curR, c)) * CELL, by + <f32>(y - HIDDEN) * CELL, CELL, curP + 1);
    }
    setAlpha(phase == PH_COUNTDOWN ? 0.5 : 1);
    // Lock delay: piece dims slightly while resting.
    if (lockTimer > 0) setAlpha(1 - lockTimer / LOCK_DELAY_MS * 0.35);
    for (let c = 0; c < 4; c++) {
      const y = curY + cellY(curP, curR, c);
      if (y >= HIDDEN) drawCell(bx + <f32>(curX + cellX(curP, curR, c)) * CELL, by + <f32>(y - HIDDEN) * CELL, CELL, curP + 1);
    }
    setAlpha(1);
  }

  // Danger: pulsing red edge when the stack nears the top.
  if (phase == PH_PLAYING && stackTop() < HIDDEN + DANGER_ROWS) {
    const pulse = Mathf.sin(fxClock() / 140) * 0.5 + 0.5;
    setAlpha(0.15 + pulse * 0.25);
    fillRect(bx, by, BOARD_W, 60, 0xdc2626);
    setAlpha(1);
  }
  renderBoardFx(0, bx, by);
}

function drawGarbageMeter(x: f32, by: f32): void {
  fillRect(x, by, 8, BOARD_H, 0x111827);
  const rows = min(pendingTotal(), VISIBLE);
  if (rows > 0) {
    const h = <f32>rows * CELL;
    const hot = meterFlash > 0 || rows >= 8;
    if (hot) setGlow(14, 0xf43f5e);
    fillRect(x, by + BOARD_H - h, 8, h, meterFlash > 0.5 ? 0xffffff : 0xef4444);
    setGlow(0, 0);
  }
}

function drawStat(label: string, x: f32, y: f32): void {
  text(label, x, y, 11, LABEL);
}

function drawTime(ms: i32, x: f32, y: f32, size: f32, color: i32): void {
  const total = max(ms, 0);
  tReset();
  tNum(total / 60000, 2);
  tChar(58);
  tNum((total / 1000) % 60, 2);
  tChar(46);
  tNum((total / 10) % 100, 2);
  tDraw(x, y, size, color);
}

function pps(piecesCount: i32, ms: i32): i32 {
  return ms > 0 ? <i32>(<i64>piecesCount * 100000 / <i64>ms) : 0;
}

function apm(attack: i32, ms: i32): i32 {
  return ms > 0 ? <i32>(<i64>attack * 6000000 / <i64>ms) : 0;
}

function drawLeftPanel(ox: f32, oy: f32): void {
  const x: f32 = ox + 24;
  text("HOLD", x, 58 + oy, 12, LABEL);
  fillRect(x, 66 + oy, 120, 70, PANEL);
  drawPreview(holdP, x, 66 + oy, 120, 70, 18, holdUsed);

  let y: f32 = 166 + oy;
  drawStat("SCORE", x, y);
  tReset();
  tNum(score);
  tDraw(x, y + 20, 18, WHITE);
  y += 44;
  drawStat("LINES", x, y);
  tReset();
  tNum(lines);
  tDraw(x, y + 20, 16, WHITE);
  drawStat("LEVEL", x + 64, y);
  tReset();
  tNum(level());
  tDraw(x + 64, y + 20, 16, WHITE);
  y += 42;
  const ms = <i32>elapsed;
  drawStat("PPS", x, y);
  tReset();
  tFixed(pps(pieces, ms));
  tDraw(x, y + 20, 16, 0x67e8f9);
  drawStat("APM", x + 64, y);
  tReset();
  tFixed(apm(attackTotal, ms));
  tDraw(x + 64, y + 20, 16, 0xfda4af);
  y += 42;
  drawStat("SENT", x, y);
  tReset();
  tNum(playerCount > 1 ? sentTotal : attackTotal);
  tDraw(x, y + 20, 16, 0x38bdf8);
  drawStat("COMBO", x + 64, y);
  tReset();
  tNum(max(combo - 1, 0));
  tDraw(x + 64, y + 20, 16, combo >= 2 ? 0xfde047 : WHITE);
  y += 42;
  if (b2b >= 2) {
    setGlow(10, 0xf59e0b);
    tReset();
    tStr("B2B x");
    tNum(b2b - 1);
    tDraw(x, y, 14, 0xfde68a);
    setGlow(0, 0);
  }

  // Controls
  const cy: f32 = 404 + oy;
  text("<- ->  move     Down  soft", x - 6, cy, 10, MUTED);
  text("Up/X  rotate    Z  ccw", x - 6, cy + 16, 10, MUTED);
  text("Space hard drop", x - 6, cy + 32, 10, MUTED);
  text("Shift/C  hold", x - 6, cy + 48, 10, MUTED);
}

function drawNextQueue(ox: f32, oy: f32): void {
  const x: f32 = 384 + ox;
  text("NEXT", x, 58 + oy, 12, LABEL);
  fillRect(x, 66 + oy, 100, 300, PANEL);
  for (let i = 0; i < 5; i++) {
    const cell: f32 = i == 0 ? 18 : 14;
    drawPreview(peekQueue(i), x, 66 + oy + <f32>i * 60, 100, 60, cell, false);
  }
}

const OPP_COLORS: StaticArray<i32> = [0xf472b6, 0x34d399, 0xfbbf24];

function drawSingleOpponent(): void {
  text("OPPONENT", OBX, 52, 13, 0xf472b6);
  drawBoardFrame(OBX, OBY, 0, 0);
  for (let y = 0; y < VISIBLE; y++) {
    for (let x = 0; x < COLS; x++) {
      const v = <i32>OPP_BOARDS[y * COLS + x];
      if (v != 0) drawCell(OBX + <f32>x * CELL, OBY + <f32>y * CELL, CELL, v);
    }
  }
  renderBoardFx(1, OBX, OBY);
  // Opponent's incoming garbage meter.
  fillRect(OBX + BOARD_W + 6, OBY, 6, BOARD_H, 0x111827);
  const rows = min(OPP_PENDING[0], VISIBLE);
  if (rows > 0) fillRect(OBX + BOARD_W + 6, OBY + BOARD_H - <f32>rows * CELL, 6, <f32>rows * CELL, 0xef4444);

  if (!OPP_CONNECTED[0]) {
    setTextAlign(1);
    text("WAITING...", OBX + BOARD_W * 0.5, OBY + 200, 14, LABEL);
    setTextAlign(0);
  }

  const x = OBX + BOARD_W + 22;
  let y: f32 = 80;
  drawStat("SCORE", x, y);
  tReset();
  tNum(OPP_SCORE[0]);
  tDraw(x, y + 20, 16, WHITE);
  y += 44;
  drawStat("LINES", x, y);
  tReset();
  tNum(OPP_LINES[0]);
  tDraw(x, y + 20, 16, WHITE);
  y += 44;
  drawStat("APM", x, y);
  tReset();
  tFixed(apm(OPP_ATTACK[0], OPP_ELAPSED[0]));
  tDraw(x, y + 20, 16, 0xfda4af);
  y += 44;
  drawStat("PPS", x, y);
  tReset();
  tFixed(pps(OPP_PIECES[0], OPP_ELAPSED[0]));
  tDraw(x, y + 20, 16, 0x67e8f9);
  y += 44;
  drawStat("TIME", x, y);
  drawTime(OPP_ELAPSED[0], x, y + 20, 14, WHITE);
  y += 44;
  if (OPP_COMBO[0] >= 2) {
    tReset();
    tNum(OPP_COMBO[0] - 1);
    tStr(" COMBO");
    tDraw(x, y, 13, 0xfde047);
  }
}

function drawMultiOpponents(): void {
  const oc = oppCount();
  for (let s = 0; s < oc; s++) {
    const bx = oppBoardX(s, oc);
    const by = oppBoardY(oc);
    const accent = OPP_COLORS[s];

    tReset();
    tStr("PLAYER ");
    tNum(oppPeerIndex(s) + 1);
    tDraw(bx, by - 12, 12, accent);

    drawBoardFrame(bx, by, 0, 0, MINI_W, MINI_H, MINI_CELL);
    const base = s * COLS * VISIBLE;
    for (let y = 0; y < VISIBLE; y++) {
      for (let x = 0; x < COLS; x++) {
        const v = <i32>OPP_BOARDS[base + y * COLS + x];
        if (v != 0) drawCell(bx + <f32>x * MINI_CELL, by + <f32>y * MINI_CELL, MINI_CELL, v);
      }
    }
    renderBoardFx(s + 1, bx, by, MINI_W, MINI_H);

    // Opponent's incoming garbage meter.
    fillRect(bx + MINI_W + 3, by, 4, MINI_H, 0x111827);
    const rows = min(OPP_PENDING[s], VISIBLE);
    if (rows > 0) {
      const mh = <f32>rows * MINI_CELL;
      fillRect(bx + MINI_W + 3, by + MINI_H - mh, 4, mh, 0xef4444);
    }

    if (!OPP_CONNECTED[s]) {
      setTextAlign(1);
      text("WAITING...", bx + MINI_W * 0.5, by + 104, 11, LABEL);
      setTextAlign(0);
    } else if (OPP_DEAD[s]) {
      setAlpha(0.55);
      fillRect(bx, by, MINI_W, MINI_H, 0x000000);
      setAlpha(1);
      setTextAlign(1);
      setFont(1);
      setGlow(12, 0xef4444);
      text("KO", bx + MINI_W * 0.5, by + 108, 24, 0xef4444);
      setGlow(0, 0);
      setFont(0);
      setTextAlign(0);
    }

    // Compact stats under each mini board.
    let sy: f32 = by + MINI_H + 18;
    drawStat("SCORE", bx, sy);
    tReset();
    tNum(OPP_SCORE[s]);
    tDraw(bx, sy + 16, 13, WHITE);
    sy += 34;

    drawStat("LINES", bx, sy);
    tReset();
    tNum(OPP_LINES[s]);
    tDraw(bx, sy + 16, 13, WHITE);
    drawStat("APM", bx + 54, sy);
    tReset();
    tFixed(apm(OPP_ATTACK[s], OPP_ELAPSED[s]));
    tDraw(bx + 54, sy + 16, 13, 0xfda4af);
    sy += 34;

    if (OPP_COMBO[s] >= 2 && !OPP_DEAD[s]) {
      tReset();
      tNum(OPP_COMBO[s] - 1);
      tStr(" COMBO");
      tDraw(bx, sy, 12, 0xfde047);
    }
  }
}

function drawSoloPanel(): void {
  const x = OBX;
  text("SOLO PRACTICE", x, 80, 16, LABEL);
  text("Spins: T / L / J / S / Z / I", x, 120, 12, MUTED);
  text("T-Spin  Single 2  Double 4  Triple 6", x, 144, 12, MUTED);
  text("Mini / other spins  1 / 2 / 3", x, 164, 12, MUTED);
  text("Tetris 4   Triple 2   Double 1", x, 184, 12, MUTED);
  text("Back-to-back +1   Perfect clear +10", x, 204, 12, MUTED);
  text("Combo  +1 +1 +2 +2 +3 +3 +4 ...", x, 224, 12, MUTED);
}

function drawCountdown(): void {
  const n = 3 - <i32>(phaseTimer / 800);
  if (n < 1) return;
  const t = (phaseTimer % 800) / 800;
  const size: f32 = 90 - t * 30;
  setTextAlign(1);
  setFont(1);
  setAlpha(1 - t * 0.6);
  setGlow(24, 0x6366f1);
  tReset();
  tNum(n);
  tDraw(LBX + BOARD_W * 0.5, LBY + 230, size, WHITE);
  setGlow(0, 0);
  setAlpha(1);
  text("READY", LBX + BOARD_W * 0.5, LBY + 130, 20, LABEL);
  setFont(0);
  setTextAlign(0);
}

function drawResultRow(label: string, y: f32, mine: i32, theirs: i32, fixed: bool, time: bool): void {
  text(label, 270, y, 13, LABEL);
  setTextAlign(2);
  tReset();
  if (time) drawTime(mine, 470, y, 14, WHITE);
  else {
    if (fixed) tFixed(mine);
    else tNum(mine);
    tDraw(470, y, 14, WHITE);
  }
  if (playerCount == 2) {
    tReset();
    if (time) drawTime(theirs, 590, y, 14, 0xf9a8d4);
    else {
      if (fixed) tFixed(theirs);
      else tNum(theirs);
      tDraw(590, y, 14, 0xf9a8d4);
    }
  }
  setTextAlign(0);
}

function drawOverlay(): void {
  const k = Mathf.min(phaseTimer / 300, 1);
  setAlpha(0.75 * k);
  fillRect(0, 0, 860, 500, 0x000000);
  setAlpha(k);
  fillRect(240, 110, 380, 290, 0x0f172a);
  fillRect(240, 110, 380, 3, result == RESULT_WIN ? 0x22c55e : 0xef4444);

  setTextAlign(1);
  setFont(1);
  let title = "GAME OVER";
  let color = 0xef4444;
  if (result == RESULT_WIN) {
    title = "YOU WIN!";
    color = 0x22c55e;
  } else if (result == RESULT_LOSE && playerCount > 1) {
    title = "YOU LOSE";
  } else if (result == RESULT_DRAW) {
    title = "DRAW";
    color = 0xfacc15;
  }
  setGlow(20, color);
  text(title, 430, 158, 34, color);
  setGlow(0, 0);
  setFont(0);
  setTextAlign(0);

  if (playerCount == 2) {
    setTextAlign(2);
    text("YOU", 470, 192, 12, 0x38bdf8);
    text("OPP", 590, 192, 12, 0xf472b6);
    setTextAlign(0);
  }
  const ms = <i32>elapsed;
  drawResultRow("TIME", 216, ms, OPP_ELAPSED[0], false, true);
  drawResultRow("SCORE", 240, score, OPP_SCORE[0], false, false);
  drawResultRow("LINES", 264, lines, OPP_LINES[0], false, false);
  drawResultRow("ATTACK", 288, attackTotal, OPP_ATTACK[0], false, false);
  drawResultRow("APM", 312, apm(attackTotal, ms), apm(OPP_ATTACK[0], OPP_ELAPSED[0]), true, false);
  drawResultRow("PPS", 336, pps(pieces, ms), pps(OPP_PIECES[0], OPP_ELAPSED[0]), true, false);
  drawResultRow("MAX COMBO", 360, max(maxCombo - 1, 0), max(OPP_MAX_COMBO[0] - 1, 0), false, false);

  setTextAlign(1);
  if (playerCount <= 1) {
    text("SPACE: RETRY", 430, 388, 13, WHITE);
  } else if (playerCount == 2) {
    if (wantRematch) text("WAITING FOR OPPONENT...", 430, 388, 13, LABEL);
    else if (OPP_WANTS_REMATCH[0]) text("OPPONENT WANTS A REMATCH - SPACE", 430, 388, 13, 0xfde047);
    else text("SPACE: REMATCH", 430, 388, 13, WHITE);
  } else {
    tReset();
    tStr(wantRematch ? "WAITING FOR PLAYERS (" : "SPACE: REMATCH (");
    tNum(rematchReadyCount());
    tChar(47);
    tNum(playerCount);
    tChar(41);
    tDraw(430, 388, 13, wantRematch ? LABEL : 0xfde047);
  }
  setTextAlign(0);
  setAlpha(1);
}

export function game_render(): void {
  hostClear(BG);
  const ox = shakeX;
  const oy = shakeY;

  // Header: match timer.
  setTextAlign(1);
  setFont(1);
  drawTime(<i32>elapsed, 434 + ox, 34 + oy, 20, WHITE);
  setFont(0);
  setTextAlign(0);
  if (playerCount <= 1) {
    text("SOLO", LBX + ox, 52 + oy, 13, 0x38bdf8);
  } else {
    tReset();
    tStr("YOU (P");
    tNum(localIndex + 1);
    tChar(41);
    tDraw(LBX + ox, 52 + oy, 13, 0x38bdf8);
  }

  drawLeftPanel(ox, oy);
  drawGarbageMeter(LBX - 14 + ox, LBY + oy);
  drawLocalBoard(LBX + ox, LBY + oy);
  drawNextQueue(ox, oy);
  if (playerCount == 2) drawSingleOpponent();
  else if (playerCount > 2) drawMultiOpponents();
  else drawSoloPanel();

  renderProjectiles();
  renderParticles();
  renderPopups(oppCount());

  if (phase == PH_COUNTDOWN) drawCountdown();
  if (phase == PH_OVER) drawOverlay();
}

// ============================================================
// Test hooks (used by games/tetris-battle/test.mjs, not by the host)
// ============================================================

const DEBUG_STATS: usize = memory.data(64);

export function debug_board_ptr(): usize {
  return changetype<usize>(BOARD);
}

export function debug_set_piece(piece: i32, rot: i32, x: i32, y: i32): void {
  curP = piece;
  curR = rot;
  curX = x;
  curY = y;
  lastRotate = false;
  lockTimer = 0;
}

/** i32[]: score, lines, attack, sent, combo, b2b, pending, phase, dead, evSpin, evLines, round, result, pieces */
export function debug_stats(): usize {
  store<i32>(DEBUG_STATS, score, 0);
  store<i32>(DEBUG_STATS, lines, 4);
  store<i32>(DEBUG_STATS, attackTotal, 8);
  store<i32>(DEBUG_STATS, sentTotal, 12);
  store<i32>(DEBUG_STATS, combo, 16);
  store<i32>(DEBUG_STATS, b2b, 20);
  store<i32>(DEBUG_STATS, pendingTotal(), 24);
  store<i32>(DEBUG_STATS, phase, 28);
  store<i32>(DEBUG_STATS, dead ? 1 : 0, 32);
  store<i32>(DEBUG_STATS, evSpin, 36);
  store<i32>(DEBUG_STATS, evLines, 40);
  store<i32>(DEBUG_STATS, round, 44);
  store<i32>(DEBUG_STATS, result, 48);
  store<i32>(DEBUG_STATS, pieces, 52);
  store<i32>(DEBUG_STATS, curY, 56);
  return DEBUG_STATS;
}
