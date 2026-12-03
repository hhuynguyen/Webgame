// Visual effects: particles, action popups, attack projectiles, row flashes, screen shake.
// All pools are fixed-size and allocated once (stub runtime has no GC).

import {
  fillRect, setAlpha, setFont, setGlow, setTextAlign, tChar, tDraw, tNum, tReset, tStr,
} from "./host";
import { COLOR, PIECE_LETTERS, P_T, Rng } from "./pieces";

// ---------- Layout (canvas 860 x 500) ----------
export const CELL: f32 = 20;
export const BOARD_W: f32 = 200;
export const BOARD_H: f32 = 400;
export const LBX: f32 = 170;
export const LBY: f32 = 64;
export const OBX: f32 = 500;
export const OBY: f32 = 64;
export const CANVAS_W: f32 = 860;
export const CANVAS_H: f32 = 500;

export const MAX_OPPS: i32 = 3;
export const MINI_CELL: f32 = 10;
export const MINI_W: f32 = 100;
export const MINI_H: f32 = 200;
export const MINI_Y: f32 = 84;

export function oppBoardX(slot: i32, oppCount: i32): f32 {
  return oppCount <= 1 ? OBX : 504 + <f32>slot * 116;
}

export function oppBoardY(oppCount: i32): f32 {
  return oppCount <= 1 ? OBY : MINI_Y;
}

export function oppBoardW(oppCount: i32): f32 {
  return oppCount <= 1 ? BOARD_W : MINI_W;
}

export function oppBoardH(oppCount: i32): f32 {
  return oppCount <= 1 ? BOARD_H : MINI_H;
}

export const SPIN_NONE: i32 = 0;
export const SPIN_MINI: i32 = 1;
export const SPIN_FULL: i32 = 2;

export const fxRng = new Rng();
let clock: f32 = 0;

export function fxClock(): f32 {
  return clock;
}

// ---------- Screen shake ----------

let shake: f32 = 0;
export let shakeX: f32 = 0;
export let shakeY: f32 = 0;

export function addShake(amount: f32): void {
  shake = Mathf.min(shake + amount, 14);
}

// ---------- Particles ----------

const MAX_PARTICLES: i32 = 360;
const PX = new StaticArray<f32>(MAX_PARTICLES);
const PY = new StaticArray<f32>(MAX_PARTICLES);
const PVX = new StaticArray<f32>(MAX_PARTICLES);
const PVY = new StaticArray<f32>(MAX_PARTICLES);
const PLIFE = new StaticArray<f32>(MAX_PARTICLES);
const PMAX = new StaticArray<f32>(MAX_PARTICLES);
const PSIZE = new StaticArray<f32>(MAX_PARTICLES);
const PCOLOR = new StaticArray<i32>(MAX_PARTICLES);
let particleNext = 0;

export function spawnParticle(x: f32, y: f32, vx: f32, vy: f32, life: f32, size: f32, color: i32): void {
  const i = particleNext;
  particleNext = (particleNext + 1) % MAX_PARTICLES;
  PX[i] = x;
  PY[i] = y;
  PVX[i] = vx;
  PVY[i] = vy;
  PLIFE[i] = life;
  PMAX[i] = life;
  PSIZE[i] = size;
  PCOLOR[i] = color;
}

/** Radial burst. Speed in px/ms. */
export function burst(x: f32, y: f32, count: i32, speed: f32, color: i32): void {
  for (let i = 0; i < count; i++) {
    const a = fxRng.float() * 6.2831853;
    const s = speed * (fxRng.float() * 0.7 + 0.3);
    spawnParticle(
      x, y, Mathf.cos(a) * s, Mathf.sin(a) * s - 0.1,
      fxRng.float() * 500 + 400, fxRng.float() * 3 + 2, color,
    );
  }
}

// ---------- Row flashes (local board, visible row index) ----------

const MAX_FLASH: i32 = 8;
const FLASH_ROW = new StaticArray<i32>(MAX_FLASH);
const FLASH_AGE = new StaticArray<f32>(MAX_FLASH);
const FLASH_COLOR = new StaticArray<i32>(MAX_FLASH);
let flashNext = 0;

export function addRowFlash(row: i32, color: i32): void {
  FLASH_ROW[flashNext] = row;
  FLASH_AGE[flashNext] = 0;
  FLASH_COLOR[flashNext] = color;
  flashNext = (flashNext + 1) % MAX_FLASH;
}

// Board-wide flashes (hit / perfect clear), 0 = local, 1..3 = opponent slots 0..2.
const BOARD_FLASH = new StaticArray<f32>(4);
const BOARD_FLASH_COLOR = new StaticArray<i32>(4);

export function flashBoard(board: i32, color: i32): void {
  if (board < 0 || board >= 4) return;
  BOARD_FLASH[board] = 1;
  BOARD_FLASH_COLOR[board] = color;
}

// ---------- Hard drop trail ----------

const TRAIL_X = new StaticArray<f32>(4);
const TRAIL_TOP = new StaticArray<f32>(4);
const TRAIL_BOTTOM = new StaticArray<f32>(4);
let trailCount = 0;
let trailAge: f32 = 999;
let trailColor: i32 = 0;

export function setDropTrail(index: i32, x: f32, top: f32, bottom: f32, color: i32): void {
  TRAIL_X[index] = x;
  TRAIL_TOP[index] = top;
  TRAIL_BOTTOM[index] = bottom;
  trailCount = index + 1;
  trailAge = 0;
  trailColor = color;
}

// ---------- Popups ----------

export const POP_ACTION: i32 = 0;
export const POP_GO: i32 = 1;
export const POP_CANCEL: i32 = 2;

const MAX_POPUPS: i32 = 8;
const POP_LIFE: f32 = 1500;
const POP_AGE = new StaticArray<f32>(MAX_POPUPS);
const POP_BOARD = new StaticArray<i32>(MAX_POPUPS);
const POP_KIND = new StaticArray<i32>(MAX_POPUPS);
const POP_PIECE = new StaticArray<i32>(MAX_POPUPS);
const POP_SPIN = new StaticArray<i32>(MAX_POPUPS);
const POP_LINES = new StaticArray<i32>(MAX_POPUPS);
const POP_REN = new StaticArray<i32>(MAX_POPUPS);
const POP_B2B = new StaticArray<i32>(MAX_POPUPS);
const POP_PC = new StaticArray<i32>(MAX_POPUPS);
const POP_ATTACK = new StaticArray<i32>(MAX_POPUPS);
let popNext = 0;

export function resetFx(): void {
  for (let i = 0; i < MAX_POPUPS; i++) POP_AGE[i] = POP_LIFE;
  for (let i = 0; i < MAX_PARTICLES; i++) PLIFE[i] = 0;
  for (let i = 0; i < MAX_FLASH; i++) FLASH_AGE[i] = 999;
  for (let i = 0; i < MAX_PROJECTILES; i++) PR_ACTIVE[i] = false;
  for (let b = 0; b < 4; b++) BOARD_FLASH[b] = 0;
  trailAge = 999;
  shake = 0;
  meterFlash = 0;
}

export function addPopup(
  board: i32, kind: i32, piece: i32, spin: i32, lines: i32, ren: i32, b2b: i32, pc: bool, attack: i32,
): void {
  // Replace an older popup on the same board so texts never overlap.
  let slot = -1;
  for (let i = 0; i < MAX_POPUPS; i++) {
    if (POP_AGE[i] < POP_LIFE && POP_BOARD[i] == board && POP_KIND[i] == kind) slot = i;
  }
  if (slot < 0) {
    slot = popNext;
    popNext = (popNext + 1) % MAX_POPUPS;
  }
  POP_AGE[slot] = 0;
  POP_BOARD[slot] = board;
  POP_KIND[slot] = kind;
  POP_PIECE[slot] = piece;
  POP_SPIN[slot] = spin;
  POP_LINES[slot] = lines;
  POP_REN[slot] = ren;
  POP_B2B[slot] = b2b;
  POP_PC[slot] = pc ? 1 : 0;
  POP_ATTACK[slot] = attack;
}

// ---------- Attack projectiles ----------

export const PROJ_OUT: i32 = 0; // local -> opponent
export const PROJ_IN: i32 = 1;  // opponent -> local garbage meter

const MAX_PROJECTILES: i32 = 12;
const PR_ACTIVE = new StaticArray<bool>(MAX_PROJECTILES);
const PR_FX = new StaticArray<f32>(MAX_PROJECTILES);
const PR_FY = new StaticArray<f32>(MAX_PROJECTILES);
const PR_TX = new StaticArray<f32>(MAX_PROJECTILES);
const PR_TY = new StaticArray<f32>(MAX_PROJECTILES);
const PR_T = new StaticArray<f32>(MAX_PROJECTILES);
const PR_ROWS = new StaticArray<i32>(MAX_PROJECTILES);
const PR_KIND = new StaticArray<i32>(MAX_PROJECTILES);
const PR_TARGET = new StaticArray<i32>(MAX_PROJECTILES);
const PROJ_DURATION: f32 = 520;
let projNext = 0;
export let meterFlash: f32 = 0;

/** Set by the game: called when a projectile lands. */
export let landedOut: i32 = 0;
export let landedIn: i32 = 0;

export function launch(
  kind: i32, fromX: f32, fromY: f32, toX: f32, toY: f32, rows: i32, targetBoard: i32 = 1,
): void {
  const i = projNext;
  projNext = (projNext + 1) % MAX_PROJECTILES;
  PR_ACTIVE[i] = true;
  PR_FX[i] = fromX;
  PR_FY[i] = fromY;
  PR_TX[i] = toX;
  PR_TY[i] = toY;
  PR_T[i] = 0;
  PR_ROWS[i] = rows;
  PR_KIND[i] = kind;
  PR_TARGET[i] = targetBoard;
}

function projectileColor(kind: i32): i32 {
  return kind == PROJ_OUT ? 0x38bdf8 : 0xf43f5e;
}

/** Quadratic bezier arcing over the boards. */
function bezier(a: f32, b: f32, control: f32, t: f32): f32 {
  const u: f32 = 1 - t;
  return a * u * u + control * 2 * u * t + b * t * t;
}

// ---------- Update ----------

export function updateFx(dt: f32): void {
  clock += dt;

  shake = shake * Mathf.pow(0.5, dt / 60);
  if (shake < 0.3) shake = 0;
  shakeX = (fxRng.float() - 0.5) * 2 * shake;
  shakeY = (fxRng.float() - 0.5) * 2 * shake;

  for (let i = 0; i < MAX_PARTICLES; i++) {
    if (PLIFE[i] <= 0) continue;
    PLIFE[i] -= dt;
    PVY[i] += dt * 0.0011;
    PX[i] += PVX[i] * dt;
    PY[i] += PVY[i] * dt;
  }
  for (let i = 0; i < MAX_FLASH; i++) FLASH_AGE[i] += dt;
  for (let i = 0; i < MAX_POPUPS; i++) POP_AGE[i] = Mathf.min(POP_AGE[i] + dt, POP_LIFE);
  for (let b = 0; b < 4; b++) BOARD_FLASH[b] = Mathf.max(BOARD_FLASH[b] - dt / 350, 0);
  trailAge += dt;
  meterFlash = Mathf.max(meterFlash - dt / 400, 0);

  landedOut = 0;
  landedIn = 0;
  for (let i = 0; i < MAX_PROJECTILES; i++) {
    if (!PR_ACTIVE[i]) continue;
    PR_T[i] += dt / PROJ_DURATION;
    const t = Mathf.min(PR_T[i], 1);
    const cx = (PR_FX[i] + PR_TX[i]) * 0.5;
    const cy = Mathf.min(PR_FY[i], PR_TY[i]) - 120;
    const x = bezier(PR_FX[i], PR_TX[i], cx, t);
    const y = bezier(PR_FY[i], PR_TY[i], cy, t);
    // Sparkle trail.
    spawnParticle(x, y, (fxRng.float() - 0.5) * 0.06, (fxRng.float() - 0.5) * 0.06, 260, 3, projectileColor(PR_KIND[i]));
    if (PR_T[i] >= 1) {
      PR_ACTIVE[i] = false;
      burst(PR_TX[i], PR_TY[i], 18 + PR_ROWS[i] * 4, 0.35, projectileColor(PR_KIND[i]));
      if (PR_KIND[i] == PROJ_OUT) {
        landedOut += PR_ROWS[i];
        flashBoard(PR_TARGET[i], 0x38bdf8);
      } else {
        landedIn += PR_ROWS[i];
        meterFlash = 1;
        flashBoard(0, 0xf43f5e);
        addShake(Mathf.min(<f32>(PR_ROWS[i] + 3), 10));
      }
    }
  }
}

// ---------- Rendering ----------

export function renderBoardFx(
  board: i32, bx: f32, by: f32, bw: f32 = BOARD_W, bh: f32 = BOARD_H,
): void {
  if (board == 0) {
    // Row clear flashes: bright bar that expands vertically and fades.
    for (let i = 0; i < MAX_FLASH; i++) {
      const age = FLASH_AGE[i];
      if (age >= 320) continue;
      const k: f32 = 1 - age / 320;
      const grow: f32 = (1 - k) * 8;
      setAlpha(k);
      setGlow(18, FLASH_COLOR[i]);
      fillRect(bx - grow, by + <f32>FLASH_ROW[i] * CELL - grow * 0.5, BOARD_W + grow * 2, CELL + grow, 0xffffff);
    }
    setGlow(0, 0);

    // Hard drop streaks.
    if (trailAge < 220) {
      const k: f32 = 1 - trailAge / 220;
      for (let i = 0; i < trailCount; i++) {
        const h = TRAIL_BOTTOM[i] - TRAIL_TOP[i];
        for (let s = 0; s < 6; s++) {
          const f = <f32>s / 6;
          setAlpha(k * f * 0.5);
          fillRect(TRAIL_X[i] + 3, TRAIL_TOP[i] + h * f, CELL - 6, h / 6 + 1, trailColor);
        }
      }
    }
  }

  const flash = board >= 0 && board < 4 ? BOARD_FLASH[board] : 0;
  if (flash > 0) {
    setAlpha(flash * 0.35);
    fillRect(bx, by, bw, bh, BOARD_FLASH_COLOR[board]);
  }
  setAlpha(1);
}

export function renderParticles(): void {
  for (let i = 0; i < MAX_PARTICLES; i++) {
    const life = PLIFE[i];
    if (life <= 0) continue;
    const k = life / PMAX[i];
    const s = PSIZE[i] * (k * 0.5 + 0.5);
    setAlpha(k);
    fillRect(PX[i] - s * 0.5, PY[i] - s * 0.5, s, s, PCOLOR[i]);
  }
  setAlpha(1);
}

export function renderProjectiles(): void {
  for (let i = 0; i < MAX_PROJECTILES; i++) {
    if (!PR_ACTIVE[i]) continue;
    const t = Mathf.min(PR_T[i], 1);
    const cx = (PR_FX[i] + PR_TX[i]) * 0.5;
    const cy = Mathf.min(PR_FY[i], PR_TY[i]) - 120;
    const color = projectileColor(PR_KIND[i]);
    const size: f32 = 8 + <f32>Mathf.min(<f32>PR_ROWS[i], 10) * 1.5;
    // Fading tail.
    for (let s = 5; s >= 1; s--) {
      const tt = Mathf.max(t - <f32>s * 0.035, 0);
      const k: f32 = 1 - <f32>s / 6;
      setAlpha(k * 0.6);
      const ts = size * k;
      fillRect(bezier(PR_FX[i], PR_TX[i], cx, tt) - ts * 0.5, bezier(PR_FY[i], PR_TY[i], cy, tt) - ts * 0.5, ts, ts, color);
    }
    setAlpha(1);
    setGlow(22, color);
    const x = bezier(PR_FX[i], PR_TX[i], cx, t);
    const y = bezier(PR_FY[i], PR_TY[i], cy, t);
    fillRect(x - size * 0.5, y - size * 0.5, size, size, 0xffffff);
    setGlow(0, 0);
  }
}

const LINE_NAMES: StaticArray<string> = ["", "SINGLE", "DOUBLE", "TRIPLE", "QUAD"];
const COMBO_COLORS: StaticArray<i32> = [0xfde047, 0xfb923c, 0xf472b6, 0xa78bfa, 0x38bdf8, 0x34d399];

function popupText(size: f32, x: f32, y: f32, color: i32, glow: i32): void {
  setGlow(16, glow);
  tDraw(x, y, size, color);
  setGlow(0, 0);
}

export function renderPopups(oppCount: i32 = 1): void {
  setTextAlign(1);
  setFont(1);
  for (let i = 0; i < MAX_POPUPS; i++) {
    const age = POP_AGE[i];
    if (age >= POP_LIFE) continue;
    const board = POP_BOARD[i];
    const isLocal = board == 0;
    const slot = board - 1;
    const bx = isLocal ? LBX : oppBoardX(slot, oppCount);
    const by = isLocal ? LBY : oppBoardY(oppCount);
    const bw = isLocal ? BOARD_W : oppBoardW(oppCount);
    const cx = bx + bw * 0.5;
    const scale: f32 = isLocal || oppCount <= 1 ? 1.0 : 0.62;
    const t = age / POP_LIFE;
    const alpha: f32 = t < 0.7 ? 1 : (1 - t) / 0.3;
    const pop: f32 = (age < 140 ? 1.6 - 0.6 * (age / 140) : 1) * scale;
    const kind = POP_KIND[i];
    setAlpha(alpha);

    if (kind == POP_GO) {
      tReset();
      tStr("GO!");
      popupText(64 * pop, cx, LBY + 220, 0xffffff, 0x22c55e);
      continue;
    }
    if (kind == POP_CANCEL) {
      tReset();
      tStr("BLOCK -");
      tNum(POP_ATTACK[i]);
      popupText(16 * pop, LBX - 8, LBY + BOARD_H - 30 - age * 0.02, 0xe0f2fe, 0x38bdf8);
      continue;
    }

    let y: f32 = by + (isLocal || oppCount <= 1 ? 120 : 75) - age * 0.025 * scale;
    const piece = POP_PIECE[i];
    const spin = POP_SPIN[i];
    const lines = POP_LINES[i];

    if (POP_B2B[i] >= 2) {
      tReset();
      tStr("BACK-TO-BACK");
      if (POP_B2B[i] > 2) {
        tStr(" x");
        tNum(POP_B2B[i] - 1);
      }
      popupText(13 * pop, cx, y, 0xfde68a, 0xf59e0b);
      y += 30 * scale;
    }

    if (spin != SPIN_NONE) {
      tReset();
      tChar(PIECE_LETTERS.charCodeAt(piece));
      tStr("-SPIN");
      if (piece == P_T && spin == SPIN_MINI) tStr(" MINI");
      popupText(28 * pop, cx, y, 0xffffff, COLOR[piece + 1]);
      y += 26 * scale;
      if (lines > 0) {
        tReset();
        tStr(LINE_NAMES[min(lines, 4)]);
        popupText(22 * pop, cx, y, COLOR[piece + 1], COLOR[piece + 1]);
        y += 30 * scale;
      }
    } else if (lines == 4) {
      tReset();
      tStr("TETRIS");
      popupText(34 * pop, cx, y, 0xffffff, 0x22d3ee);
      y += 34 * scale;
    }

    const ren = POP_REN[i];
    if (ren >= 1) {
      tReset();
      tNum(ren);
      tStr(" COMBO");
      const color = COMBO_COLORS[min(ren - 1, 5)];
      popupText(<f32>(min(ren, 10) * 2 + 18) * pop, cx, y + 4 * scale, color, color);
      y += 32 * scale;
    }

    if (POP_PC[i] != 0) {
      tReset();
      tStr("PERFECT CLEAR");
      const hue = COMBO_COLORS[(<i32>(clock / 80)) % 6];
      popupText(24 * pop, cx, y + 6 * scale, 0xffffff, hue);
      y += 32 * scale;
    }

    if (POP_ATTACK[i] > 0) {
      tReset();
      tChar(43);
      tNum(POP_ATTACK[i]);
      popupText(18 * pop, cx, y + 4 * scale, 0xfecdd3, 0xf43f5e);
    }
  }
  setAlpha(1);
  setFont(0);
  setTextAlign(0);
}
