// Visual and audio feedback: particle pool, floating captions, screen shake and sound cooldowns.
// Purely cosmetic and local to each peer; its PRNG never touches game rules.
import {
  ALIGN_CENTER, FONT_BOLD, fillEllipse, playSound, setAlpha, setFont, setGlow, setOrigin,
  setTextAlign, text,
} from "./host";

const MAX_PARTS: i32 = 192;
const PX = new StaticArray<f32>(MAX_PARTS);
const PY = new StaticArray<f32>(MAX_PARTS);
const PVX = new StaticArray<f32>(MAX_PARTS);
const PVY = new StaticArray<f32>(MAX_PARTS);
const PLIFE = new StaticArray<f32>(MAX_PARTS);
const PMAX = new StaticArray<f32>(MAX_PARTS);
const PSIZE = new StaticArray<f32>(MAX_PARTS);
const PCOLOR = new StaticArray<i32>(MAX_PARTS);
let partNext: i32 = 0;

const MAX_FLOATS: i32 = 8;
const FKIND = new StaticArray<i32>(MAX_FLOATS);
const FX_ = new StaticArray<f32>(MAX_FLOATS);
const FY = new StaticArray<f32>(MAX_FLOATS);
const FLIFE = new StaticArray<f32>(MAX_FLOATS);
const FCOLOR = new StaticArray<i32>(MAX_FLOATS);
let floatNext: i32 = 0;

export const FLOAT_PASS: i32 = 0;
export const FLOAT_FAIL: i32 = 1;
export const FLOAT_CHAOS: i32 = 2;
export const FLOAT_SUSPECT: i32 = 3;
export const FLOAT_APPROVED: i32 = 4;
export const FLOAT_REJECTED: i32 = 5;

let shake: f32 = 0.0;
let shakeT: f32 = 0.0;
let rng: u32 = 0x2545f491;

const SOUND_COOLDOWN = new StaticArray<f32>(32);

/** Seeds the cosmetic PRNG. */
export function fxSeed(seed: i32): void {
  rng = <u32>seed | 1;
  for (let i = 0; i < MAX_PARTS; i++) PLIFE[i] = <f32>0.0;
  for (let i = 0; i < MAX_FLOATS; i++) FLIFE[i] = <f32>0.0;
}

/** Cosmetic random float in [0, 1). */
export function fxRand(): f32 {
  let x = rng;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rng = x;
  return <f32>(x >> 8) / <f32>16777216.0;
}

/** Plays a preset unless the same preset played in the last 90 ms. */
export function sfx(id: i32, param: i32): void {
  if (id < 0 || id >= 32) return;
  if (SOUND_COOLDOWN[id] > <f32>0.0) return;
  SOUND_COOLDOWN[id] = <f32>90.0;
  playSound(id, param);
}

/** Bursts `n` sparks from (x, y). */
export function fxBurst(x: f32, y: f32, n: i32, color: i32, speed: f32): void {
  for (let k = 0; k < n; k++) {
    const i = partNext;
    partNext = (partNext + 1) % MAX_PARTS;
    const a = fxRand() * <f32>6.2831853;
    const v = speed * (<f32>0.3 + fxRand() * <f32>0.7);
    PX[i] = x;
    PY[i] = y;
    PVX[i] = Mathf.cos(a) * v;
    PVY[i] = Mathf.sin(a) * v - speed * <f32>0.3;
    const life = <f32>500.0 + fxRand() * <f32>600.0;
    PLIFE[i] = life;
    PMAX[i] = life;
    PSIZE[i] = <f32>2.0 + fxRand() * <f32>3.0;
    PCOLOR[i] = color;
  }
}

/** Adds screen shake of the given pixel amplitude. */
export function fxShake(amount: f32): void {
  if (amount > shake) shake = amount;
}

/** Spawns a floating caption. */
export function fxFloat(kind: i32, x: f32, y: f32, color: i32): void {
  const i = floatNext;
  floatNext = (floatNext + 1) % MAX_FLOATS;
  FKIND[i] = kind;
  FX_[i] = x;
  FY[i] = y;
  FLIFE[i] = <f32>1600.0;
  FCOLOR[i] = color;
}

/** Advances particles, captions, shake and sound cooldowns. */
export function fxUpdate(dt: f32): void {
  const s = dt / <f32>1000.0;
  for (let i = 0; i < MAX_PARTS; i++) {
    if (PLIFE[i] <= <f32>0.0) continue;
    PLIFE[i] -= dt;
    PX[i] += PVX[i] * s;
    PY[i] += PVY[i] * s;
    PVY[i] += <f32>260.0 * s;
  }
  for (let i = 0; i < MAX_FLOATS; i++) {
    if (FLIFE[i] <= <f32>0.0) continue;
    FLIFE[i] -= dt;
    FY[i] -= <f32>28.0 * s;
  }
  for (let i = 0; i < 32; i++) {
    if (SOUND_COOLDOWN[i] > <f32>0.0) SOUND_COOLDOWN[i] -= dt;
  }
  shakeT += dt;
  shake *= Mathf.pow(<f32>0.5, s * <f32>8.0);
  if (shake < <f32>0.2) shake = <f32>0.0;
}

/** Applies the shake offset for this frame (call after clear()). */
export function fxApplyShake(): void {
  if (shake <= <f32>0.0) {
    setOrigin(<f32>0.0, <f32>0.0);
    return;
  }
  const ox = Mathf.sin(shakeT * <f32>0.09) * shake;
  const oy = Mathf.cos(shakeT * <f32>0.113) * shake;
  setOrigin(ox, oy);
}

function floatText(kind: i32): string {
  if (kind == FLOAT_PASS) return "Chiếu thành!";
  if (kind == FLOAT_FAIL) return "Chiếu bị phá!";
  if (kind == FLOAT_CHAOS) return "Triều đình hỗn loạn!";
  if (kind == FLOAT_SUSPECT) return "Nghi ngờ!";
  if (kind == FLOAT_APPROVED) return "Đoàn được chuẩn";
  return "Đoàn bị bác";
}

/** Draws particles and captions. */
export function fxRender(): void {
  for (let i = 0; i < MAX_PARTS; i++) {
    const life = PLIFE[i];
    if (life <= <f32>0.0) continue;
    const t = life / PMAX[i];
    setAlpha(t);
    const r = PSIZE[i] * (<f32>0.5 + t * <f32>0.5);
    fillEllipse(PX[i], PY[i], r, r, PCOLOR[i]);
  }
  setAlpha(<f32>1.0);
  setTextAlign(ALIGN_CENTER);
  setFont(FONT_BOLD);
  for (let i = 0; i < MAX_FLOATS; i++) {
    const life = FLIFE[i];
    if (life <= <f32>0.0) continue;
    const t = life / <f32>1600.0;
    setAlpha(t < <f32>0.3 ? t / <f32>0.3 : <f32>1.0);
    setGlow(<f32>12.0, FCOLOR[i]);
    text(floatText(FKIND[i]), FX_[i], FY[i], <f32>30.0, FCOLOR[i]);
  }
  setGlow(<f32>0.0, 0);
  setAlpha(<f32>1.0);
}
