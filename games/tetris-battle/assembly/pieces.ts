// Tetromino data: SRS shapes, kick tables, colors, 7-bag randomizer.

export const P_I: i32 = 0;
export const P_O: i32 = 1;
export const P_T: i32 = 2;
export const P_S: i32 = 3;
export const P_Z: i32 = 4;
export const P_J: i32 = 5;
export const P_L: i32 = 6;
export const GARBAGE: i32 = 8; // cell value; pieces use piece + 1

export const PIECE_LETTERS = "IOTSZJL";

// Spawn orientation (state 0) cells inside the SRS bounding box (x, y with y down).
const BASE: StaticArray<i8> = [
  0, 1, 1, 1, 2, 1, 3, 1, // I (4x4 box)
  1, 0, 2, 0, 1, 1, 2, 1, // O
  1, 0, 0, 1, 1, 1, 2, 1, // T
  1, 0, 2, 0, 0, 1, 1, 1, // S
  0, 0, 1, 0, 1, 1, 2, 1, // Z
  0, 0, 0, 1, 1, 1, 2, 1, // J
  2, 0, 0, 1, 1, 1, 2, 1, // L
];

// [piece][rotation][cell][x,y]
const SHAPES = new StaticArray<i8>(7 * 4 * 8);

/** SRS kicks, y down. Index: ((fromRot * 2 + dir) * 5 + test) * 2, dir 0 = CW, 1 = CCW. */
const KICK_JLSTZ: StaticArray<i8> = [
  0, 0, -1, 0, -1, -1, 0, 2, -1, 2, // 0 -> R
  0, 0, 1, 0, 1, -1, 0, 2, 1, 2,    // 0 -> L
  0, 0, 1, 0, 1, 1, 0, -2, 1, -2,   // R -> 2
  0, 0, 1, 0, 1, 1, 0, -2, 1, -2,   // R -> 0
  0, 0, 1, 0, 1, -1, 0, 2, 1, 2,    // 2 -> L
  0, 0, -1, 0, -1, -1, 0, 2, -1, 2, // 2 -> R
  0, 0, -1, 0, -1, 1, 0, -2, -1, -2, // L -> 0
  0, 0, -1, 0, -1, 1, 0, -2, -1, -2, // L -> 2
];

const KICK_I: StaticArray<i8> = [
  0, 0, -2, 0, 1, 0, -2, 1, 1, -2,  // 0 -> R
  0, 0, -1, 0, 2, 0, -1, -2, 2, 1,  // 0 -> L
  0, 0, -1, 0, 2, 0, -1, -2, 2, 1,  // R -> 2
  0, 0, 2, 0, -1, 0, 2, -1, -1, 2,  // R -> 0
  0, 0, 2, 0, -1, 0, 2, -1, -1, 2,  // 2 -> L
  0, 0, 1, 0, -2, 0, 1, 2, -2, -1,  // 2 -> R
  0, 0, 1, 0, -2, 0, 1, 2, -2, -1,  // L -> 0
  0, 0, -2, 0, 1, 0, -2, 1, 1, -2,  // L -> 2
];

// T-piece corners of its 3x3 box, and the two "front" corners for each rotation.
export const T_CORNERS: StaticArray<i8> = [0, 0, 2, 0, 0, 2, 2, 2];
export const T_FRONT: StaticArray<i8> = [
  0, 0, 2, 0, // pointing up
  2, 0, 2, 2, // right
  0, 2, 2, 2, // down
  0, 0, 0, 2, // left
];

// Index = cell value (0 empty, 1..7 pieces, 8 garbage).
export const COLOR: StaticArray<i32> = [
  0x0d1119, 0x22d3ee, 0xfacc15, 0xc084fc, 0x4ade80, 0xf87171, 0x60a5fa, 0xfb923c, 0x6b7280,
];
export const COLOR_LIGHT = new StaticArray<i32>(9);
export const COLOR_DARK = new StaticArray<i32>(9);

export function mixColor(c: i32, target: i32, k: f32): i32 {
  const r = <f32>((c >> 16) & 255);
  const g = <f32>((c >> 8) & 255);
  const b = <f32>(c & 255);
  const tr = <f32>((target >> 16) & 255);
  const tg = <f32>((target >> 8) & 255);
  const tb = <f32>(target & 255);
  const nr = <i32>(r + (tr - r) * k);
  const ng = <i32>(g + (tg - g) * k);
  const nb = <i32>(b + (tb - b) * k);
  return (nr << 16) | (ng << 8) | nb;
}

let tablesReady = false;

export function initTables(): void {
  if (tablesReady) return;
  tablesReady = true;
  for (let p = 0; p < 7; p++) {
    const size = p == P_I ? 4 : 3;
    for (let c = 0; c < 4; c++) {
      let x = <i32>BASE[p * 8 + c * 2];
      let y = <i32>BASE[p * 8 + c * 2 + 1];
      for (let r = 0; r < 4; r++) {
        const at = (p * 4 + r) * 8 + c * 2;
        SHAPES[at] = <i8>x;
        SHAPES[at + 1] = <i8>y;
        if (p != P_O) {
          // Clockwise rotation inside the bounding box.
          const nx = size - 1 - y;
          y = x;
          x = nx;
        }
      }
    }
  }
  for (let i = 0; i < 9; i++) {
    COLOR_LIGHT[i] = mixColor(COLOR[i], 0xffffff, 0.45);
    COLOR_DARK[i] = mixColor(COLOR[i], 0x000000, 0.35);
  }
}

@inline export function cellX(piece: i32, rot: i32, cell: i32): i32 {
  return <i32>SHAPES[(piece * 4 + rot) * 8 + cell * 2];
}

@inline export function cellY(piece: i32, rot: i32, cell: i32): i32 {
  return <i32>SHAPES[(piece * 4 + rot) * 8 + cell * 2 + 1];
}

export function kickX(piece: i32, from: i32, dir: i32, test: i32): i32 {
  const at = ((from * 2 + dir) * 5 + test) * 2;
  return piece == P_I ? <i32>KICK_I[at] : <i32>KICK_JLSTZ[at];
}

export function kickY(piece: i32, from: i32, dir: i32, test: i32): i32 {
  const at = ((from * 2 + dir) * 5 + test) * 2 + 1;
  return piece == P_I ? <i32>KICK_I[at] : <i32>KICK_JLSTZ[at];
}

// ---------- RNG (xorshift32) ----------

export class Rng {
  state: u32 = 1;

  seed(value: i32): void {
    this.state = value == 0 ? 0x9e3779b9 : <u32>value;
    for (let i = 0; i < 4; i++) this.next();
  }

  next(): u32 {
    let x = this.state;
    x ^= x << 13;
    x ^= x >> 17;
    x ^= x << 5;
    this.state = x;
    return x;
  }

  below(n: i32): i32 {
    return <i32>(this.next() % <u32>n);
  }

  float(): f32 {
    return <f32>(this.next() >> 8) / 16777216.0;
  }
}

// ---------- 7-bag piece queue ----------

const QUEUE_CAP: i32 = 21;
const QUEUE = new StaticArray<i32>(QUEUE_CAP);
const BAG = new StaticArray<i32>(7);
let queueLen = 0;
export const bagRng = new Rng();

function pushBag(): void {
  for (let i = 0; i < 7; i++) BAG[i] = i;
  for (let i = 6; i > 0; i--) {
    const j = bagRng.below(i + 1);
    const t = BAG[i];
    BAG[i] = BAG[j];
    BAG[j] = t;
  }
  for (let i = 0; i < 7; i++) QUEUE[queueLen++] = BAG[i];
}

export function resetQueue(seed: i32): void {
  bagRng.seed(seed);
  queueLen = 0;
  pushBag();
  pushBag();
}

export function popQueue(): i32 {
  const p = QUEUE[0];
  for (let i = 1; i < queueLen; i++) QUEUE[i - 1] = QUEUE[i];
  queueLen--;
  if (queueLen < 7) pushBag();
  return p;
}

export function peekQueue(i: i32): i32 {
  return QUEUE[i];
}
