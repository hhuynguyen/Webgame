// Stage lights, judgement pop-ups, particles, flashes and screen shake (local, cosmetic only).
import {
  ALIGN_CENTER, FONT_BOLD, drawImage, fillEllipse, fillRect, fillRound, setAlpha, setFont, setGlow,
  setTextAlign, tChar, tDraw, tNum, tReset, tStr,
} from "./host";
import {
  FLOOR_Y, IMG_SPOT, J_BAD, J_MISS, J_NONE, J_PERFECT, SCREEN_H, SCREEN_W, judgeColor, judgeName,
} from "./shared";

const PARTICLES: i32 = 96;
const PX = new StaticArray<f32>(PARTICLES);
const PY = new StaticArray<f32>(PARTICLES);
const PVX = new StaticArray<f32>(PARTICLES);
const PVY = new StaticArray<f32>(PARTICLES);
const PLIFE = new StaticArray<f32>(PARTICLES);
const PMAX = new StaticArray<f32>(PARTICLES);
const PCOL = new StaticArray<i32>(PARTICLES);
const LIGHT_COLORS: StaticArray<i32> = [0xff3fbf, 0x3fd8ff, 0xffd23f, 0x8a5bff, 0x3fff9c];

let seed: u32 = 0x1234567;
let nextParticle: i32 = 0;
let popJudge: i32 = J_NONE;
let popMs: f32 = 0;
let popChain: i32 = 0;
let popCombo: i32 = 0;
let popFinish: bool = false;
let shake: f32 = 0;
let shakeX: f32 = 0;
let shakeY: f32 = 0;
let flashMs: f32 = 0;
let flashColor: i32 = 0xffffff;
let pulse: f32 = 0;
let timeMs: f32 = 0;
let colorShift: i32 = 0;
let finishMs: f32 = 0;

function rnd(): f32 {
  let x = seed;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  seed = x;
  return <f32>(x & 0xffff) / 65535.0;
}

export function fxReset(): void {
  for (let i = 0; i < PARTICLES; i++) PLIFE[i] = 0;
  popJudge = J_NONE;
  popMs = 0;
  shake = 0;
  flashMs = 0;
  pulse = 0;
  finishMs = 0;
}

export function fxBurst(x: f32, y: f32, count: i32, color: i32, speed: f32): void {
  for (let n = 0; n < count; n++) {
    const i = nextParticle;
    nextParticle = (nextParticle + 1) % PARTICLES;
    const angle = rnd() * 6.2831853;
    const v = speed * (0.35 + rnd() * 0.65);
    PX[i] = x;
    PY[i] = y;
    PVX[i] = Mathf.cos(angle) * v;
    PVY[i] = Mathf.sin(angle) * v - speed * 0.3;
    PMAX[i] = 500 + rnd() * 500;
    PLIFE[i] = PMAX[i];
    PCOL[i] = color;
  }
}

export function fxJudge(judge: i32, chain: i32, combo: i32, finish: bool): void {
  popJudge = judge;
  popMs = 900;
  popChain = chain;
  popCombo = combo;
  popFinish = finish && judge <= 2 && judge != J_NONE;
  if (popFinish) {
    finishMs = 1800;
    flashColor = 0xffffff;
    flashMs = 260;
    shake = 14;
  } else if (judge == J_PERFECT) {
    flashColor = 0xfff3a0;
    flashMs = 120;
    shake = max(shake, <f32>3 + <f32>min(chain, 8));
  } else if (judge == J_MISS) {
    shake = max(shake, <f32>6);
  }
}

export function fxShake(amount: f32): void {
  shake = max(shake, amount);
}

export function fxFlash(color: i32, ms: f32): void {
  flashColor = color;
  flashMs = ms;
}

export function fxBeat(strong: bool): void {
  pulse = strong ? 1 : 0.6;
  if (strong) colorShift = (colorShift + 1) % LIGHT_COLORS.length;
}

export function fxUpdate(dt: f32): void {
  timeMs += dt;
  if (timeMs > 1.0e7) timeMs = 0;
  const s = dt / 1000;
  for (let i = 0; i < PARTICLES; i++) {
    if (PLIFE[i] <= 0) continue;
    PLIFE[i] -= dt;
    PX[i] += PVX[i] * s;
    PY[i] += PVY[i] * s;
    PVY[i] += 600 * s;
  }
  popMs = max(<f32>0, popMs - dt);
  flashMs = max(<f32>0, flashMs - dt);
  finishMs = max(<f32>0, finishMs - dt);
  pulse = max(<f32>0, pulse - dt / 380);
  shake = max(<f32>0, shake - dt * 0.04);
  if (shake > 0) {
    shakeX = (rnd() * 2 - 1) * shake;
    shakeY = (rnd() * 2 - 1) * shake;
  } else {
    shakeX = 0;
    shakeY = 0;
  }
}

export function fxShakeX(): f32 { return shakeX; }
export function fxShakeY(): f32 { return shakeY; }
export function fxPulse(): f32 { return pulse; }
export function fxPopJudge(): i32 { return popMs > 0 ? popJudge : J_NONE; }
export function fxFinishActive(): bool { return finishMs > 0; }

export function lightColor(offset: i32): i32 {
  return LIGHT_COLORS[(colorShift + offset) % LIGHT_COLORS.length];
}

// Back wall, moving spotlights and LED floor.
export function fxRenderStage(): void {
  // Back wall bands.
  fillRect(0, 0, SCREEN_W, SCREEN_H, 0x0c0620);
  for (let i = 0; i < 8; i++) {
    const y = <f32>i * 60;
    setAlpha(0.18 + <f32>i * 0.03);
    fillRect(0, y, SCREEN_W, 60, i % 2 == 0 ? 0x1a0d3a : 0x160b33);
  }
  setAlpha(1);
  // Truss and speakers.
  fillRect(0, 44, SCREEN_W, 10, 0x2b2350);
  for (let i = 0; i < 9; i++) fillRect(<f32>i * 160 + 10, 40, 18, 18, 0x3c3470);
  fillRound(30, 250, 110, 230, 12, 0x161126);
  fillRound(1140, 250, 110, 230, 12, 0x161126);
  const speakerPulse: f32 = pulse * 0.12 + 1;
  for (let side = 0; side < 2; side++) {
    const cx: f32 = side == 0 ? 85 : 1195;
    fillEllipse(cx, 310, 34 * speakerPulse, 34 * speakerPulse, 0x2a2340);
    fillEllipse(cx, 310, 14, 14, 0x0b0814);
    fillEllipse(cx, 410, 44 * speakerPulse, 44 * speakerPulse, 0x2a2340);
    fillEllipse(cx, 410, 18, 18, 0x0b0814);
  }
  // Spotlight cones.
  for (let i = 0; i < 4; i++) {
    const phase = timeMs / 1000 * (0.6 + <f32>i * 0.17) + <f32>i * 1.7;
    const x: f32 = <f32>i * 300 + 180 + Mathf.sin(phase) * 140;
    const color = lightColor(i);
    setAlpha(0.1 + pulse * 0.12);
    fillEllipse(x, FLOOR_Y - 150, 70, 230, color);
    setAlpha(0.2 + pulse * 0.2);
    fillEllipse(x, FLOOR_Y + 8, 110, 22, color);
    setAlpha(0.85);
    drawImage(IMG_SPOT, <f32>i * 300 + 160, 54, 40, 30);
  }
  setAlpha(1);
  // Floor.
  fillEllipse(640, FLOOR_Y + 30, 600, 90, 0x1d1238);
  fillEllipse(640, FLOOR_Y + 24, 540, 70, 0x281a4d);
  for (let i = 0; i < 12; i++) {
    const x: f32 = <f32>i * 94 + 120;
    const lit = ((i + colorShift) % 3) == 0;
    setAlpha(lit ? 0.45 + pulse * 0.4 : 0.15);
    fillRound(x, FLOOR_Y + 40, 70, 12, 6, lightColor(i));
  }
  setAlpha(1);
}

export function fxRenderParticles(): void {
  for (let i = 0; i < PARTICLES; i++) {
    if (PLIFE[i] <= 0) continue;
    const a = PLIFE[i] / PMAX[i];
    setAlpha(a);
    const r: f32 = a * 4 + 3;
    fillEllipse(PX[i], PY[i], r, r, PCOL[i]);
  }
  setAlpha(1);
}

// Big judgement text above the local dancer plus full-screen flash.
export function fxRenderOverlay(): void {
  if (flashMs > 0) {
    setAlpha(min(<f32>0.45, flashMs / 400));
    fillRect(0, 0, SCREEN_W, SCREEN_H, flashColor);
    setAlpha(1);
  }
  if (finishMs > 0) {
    const a = min(<f32>1, finishMs / 500);
    setAlpha(a);
    setTextAlign(ALIGN_CENTER);
    setFont(FONT_BOLD);
    setGlow(24, 0xff3fbf);
    tReset();
    tStr("FINISH MOVE!");
    tDraw(640, 150, 64 + (1800 - finishMs) * 0.01, 0xffffff);
    setGlow(0, 0);
    setAlpha(1);
  }
  if (popMs <= 0 || popJudge == J_NONE) return;
  const t: f32 = <f32>1 - popMs / 900;
  const scale: f32 = t < 0.12 ? 0.6 + t / 0.12 * 0.6 : 1.2 - min(<f32>0.2, (t - 0.12) * 0.6);
  setAlpha(min(<f32>1, popMs / 250));
  setTextAlign(ALIGN_CENTER);
  setFont(FONT_BOLD);
  const color = judgeColor(popJudge);
  setGlow(18, color);
  tReset();
  tStr(judgeName(popJudge));
  if (popJudge == J_PERFECT && popChain >= 2) {
    tStr(" x");
    tNum(popChain);
  }
  tDraw(640, 214 - t * 20, 52 * scale, color);
  setGlow(0, 0);
  if (popCombo >= 2 && popJudge < J_BAD) {
    tReset();
    tNum(popCombo);
    tChar(32);
    tStr("COMBO");
    tDraw(640, 250 - t * 20, 26, 0xffffff);
  }
  setAlpha(1);
}
