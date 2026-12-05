// Visual effects for Catte: particles, fireworks, shockwave rings, stamped banners, the red
// CHẾT TÙNG stamps, screen flash and shake. Canvas space is 1280 x 720. Everything is static.
import {
  ALIGN_CENTER, ALIGN_LEFT, FONT_BOLD, FONT_SANS,
  fillEllipse, fillRect, fillRound, setAlpha, setFont, setGlow, setTextAlign, strokeEllipse, strokeRound,
  tDraw, tReset, tStr, text,
} from "./host";
import { tName } from "./names";

const CX: f32 = 640;
const CY: f32 = 300;

// ---------- Deterministic visual RNG ----------
let rngState: u32 = 0x12345678;

export function fxSeed(seed: i32): void {
  rngState = seed == 0 ? 1 : <u32>seed;
}

export function rngFloat(): f32 {
  let x = rngState;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rngState = x == 0 ? 1 : x;
  return <f32>(rngState & 0xffffff) / <f32>0x1000000;
}

// ---------- Shake & flash ----------
let shake: f32 = 0;
export let shakeX: f32 = 0;
export let shakeY: f32 = 0;
let flashAlpha: f32 = 0;
let flashColor: i32 = 0xffffff;

export function addShake(amount: f32): void {
  shake = Mathf.min(shake + amount, 18);
}

export function triggerFlash(color: i32, alpha: f32): void {
  flashColor = color;
  flashAlpha = Mathf.max(flashAlpha, alpha);
}

// ---------- Particles ----------
const MAX_P: i32 = 400;
const PX = new StaticArray<f32>(MAX_P);
const PY = new StaticArray<f32>(MAX_P);
const PVX = new StaticArray<f32>(MAX_P);
const PVY = new StaticArray<f32>(MAX_P);
const PLIFE = new StaticArray<f32>(MAX_P);
const PMAX = new StaticArray<f32>(MAX_P);
const PSIZE = new StaticArray<f32>(MAX_P);
const PCOLOR = new StaticArray<i32>(MAX_P);
const PGRAV = new StaticArray<f32>(MAX_P);
let pNext: i32 = 0;

function spawn(x: f32, y: f32, vx: f32, vy: f32, life: f32, size: f32, color: i32, grav: f32): void {
  const i = pNext;
  pNext = (pNext + 1) % MAX_P;
  PX[i] = x;
  PY[i] = y;
  PVX[i] = vx;
  PVY[i] = vy;
  PLIFE[i] = life;
  PMAX[i] = life;
  PSIZE[i] = size;
  PCOLOR[i] = color;
  PGRAV[i] = grav;
}

export function burst(x: f32, y: f32, count: i32, speed: f32, c1: i32, c2: i32): void {
  for (let i = 0; i < count; i++) {
    const a = rngFloat() * 6.2831853;
    const s = speed * (0.3 + rngFloat() * 0.8);
    spawn(x, y, Mathf.cos(a) * s, Mathf.sin(a) * s, 450 + rngFloat() * 500, 2.5 + rngFloat() * 3.5,
      (i & 1) == 0 ? c1 : c2, 0.0002);
  }
}

/** Confetti raining from the top. */
export function confetti(count: i32): void {
  for (let i = 0; i < count; i++) {
    const k = i & 3;
    const c = k == 0 ? 0xfacc15 : k == 1 ? 0x34d399 : k == 2 ? 0xf472b6 : 0x60a5fa;
    spawn(rngFloat() * 1280, -10 - rngFloat() * 140, (rngFloat() - 0.5) * 0.12, 0.07 + rngFloat() * 0.12,
      1800 + rngFloat() * 1200, 4 + rngFloat() * 5, c, 0);
  }
}

const FW_COLORS: StaticArray<i32> = [0xfacc15, 0xf472b6, 0x60a5fa, 0x34d399, 0xf97316, 0xe879f9];

/** Firework shells bursting over the table. */
export function fireworks(shells: i32): void {
  for (let s = 0; s < shells; s++) {
    const x: f32 = 220 + rngFloat() * 840;
    const y: f32 = 90 + rngFloat() * 260;
    const c = FW_COLORS[s % 6];
    const n: i32 = 34;
    for (let i = 0; i < n; i++) {
      const a = <f32>i / <f32>n * 6.2831853;
      const sp: f32 = 0.16 + rngFloat() * 0.1;
      spawn(x, y, Mathf.cos(a) * sp, Mathf.sin(a) * sp, 900 + rngFloat() * 700, 3 + rngFloat() * 2, c, 0.00025);
    }
    ring(x, y, 70, c, 600, <f32>s * 140);
  }
}

// ---------- Shockwave rings ----------
const MAX_R: i32 = 16;
const RX = new StaticArray<f32>(MAX_R);
const RY = new StaticArray<f32>(MAX_R);
const RRAD = new StaticArray<f32>(MAX_R);
const RAGE = new StaticArray<f32>(MAX_R);
const RLIFE = new StaticArray<f32>(MAX_R);
const RDELAY = new StaticArray<f32>(MAX_R);
const RCOLOR = new StaticArray<i32>(MAX_R);
let rNext: i32 = 0;

export function ring(x: f32, y: f32, radius: f32, color: i32, life: f32, delay: f32): void {
  const i = rNext;
  rNext = (rNext + 1) % MAX_R;
  RX[i] = x;
  RY[i] = y;
  RRAD[i] = radius;
  RAGE[i] = 0;
  RLIFE[i] = life;
  RDELAY[i] = delay;
  RCOLOR[i] = color;
}

// ---------- Stamps (CHẾT TÙNG on a seat) ----------
const MAX_S: i32 = 6;
const SX = new StaticArray<f32>(MAX_S);
const SY = new StaticArray<f32>(MAX_S);
const SAGE = new StaticArray<f32>(MAX_S);
const SDELAY = new StaticArray<f32>(MAX_S);
const SLIVE = new StaticArray<u8>(MAX_S);
const STAMP_MS: f32 = 1700;

export function stamp(slot: i32, x: f32, y: f32, delay: f32): void {
  if (slot < 0 || slot >= MAX_S) return;
  SX[slot] = x;
  SY[slot] = y;
  SAGE[slot] = 0;
  SDELAY[slot] = delay;
  SLIVE[slot] = 1;
}

// ---------- Banner ----------
export const BN_NONE: i32 = 0;
export const BN_AN_TON: i32 = 1;
export const BN_CHET_TUNG: i32 = 2;
export const BN_CHUNG: i32 = 3;
export const BN_LAT_BAI: i32 = 4;
export const BN_THANG: i32 = 5;
export const BN_THANG_TUNG: i32 = 6;
export const BN_THANG_TRANG: i32 = 7;
export const BN_DEAL: i32 = 8;

let bnKind: i32 = BN_NONE;
let bnActor: i32 = 0;
let bnArg: i32 = 0;
let bnAge: f32 = 0;
let bnLife: f32 = 0;

export function banner(kind: i32, actor: i32, arg: i32, life: f32): void {
  bnKind = kind;
  bnActor = actor;
  bnArg = arg;
  bnAge = 0;
  bnLife = life;
}

export function bannerActive(): bool {
  return bnKind != BN_NONE && bnAge < bnLife;
}

export function resetFx(): void {
  for (let i = 0; i < MAX_P; i++) PLIFE[i] = 0;
  for (let i = 0; i < MAX_R; i++) RLIFE[i] = 0;
  for (let i = 0; i < MAX_S; i++) SLIVE[i] = 0;
  bnKind = BN_NONE;
  shake = 0;
  shakeX = 0;
  shakeY = 0;
  flashAlpha = 0;
}

export function updateFx(dt: f32): void {
  for (let i = 0; i < MAX_P; i++) {
    if (PLIFE[i] <= 0) continue;
    PLIFE[i] -= dt;
    PVY[i] += PGRAV[i] * dt;
    PX[i] += PVX[i] * dt;
    PY[i] += PVY[i] * dt;
  }
  for (let i = 0; i < MAX_R; i++) {
    if (RLIFE[i] <= 0) continue;
    if (RDELAY[i] > 0) RDELAY[i] -= dt;
    else {
      RAGE[i] += dt;
      if (RAGE[i] >= RLIFE[i]) RLIFE[i] = 0;
    }
  }
  for (let i = 0; i < MAX_S; i++) {
    if (SLIVE[i] == 0) continue;
    if (SDELAY[i] > 0) SDELAY[i] -= dt;
    else {
      SAGE[i] += dt;
      if (SAGE[i] >= STAMP_MS) SLIVE[i] = 0;
    }
  }
  if (bnKind != BN_NONE) {
    bnAge += dt;
    if (bnAge >= bnLife) bnKind = BN_NONE;
  }
  if (shake > 0) {
    shake = Mathf.max(0, shake - dt * 0.03);
    shakeX = (rngFloat() - 0.5) * shake;
    shakeY = (rngFloat() - 0.5) * shake;
  } else {
    shakeX = 0;
    shakeY = 0;
  }
  if (flashAlpha > 0) flashAlpha = Mathf.max(0, flashAlpha - dt * 0.0022);
}

/** Particles and rings, drawn above the table and below the overlay. */
export function renderFx(): void {
  for (let i = 0; i < MAX_R; i++) {
    if (RLIFE[i] <= 0 || RDELAY[i] > 0) continue;
    const k = RAGE[i] / RLIFE[i];
    const r = RRAD[i] * (0.2 + k * 1.3);
    setAlpha((1 - k) * 0.85);
    setGlow(14, RCOLOR[i]);
    strokeEllipse(RX[i], RY[i], r, r * 0.8, 4 * (1 - k) + 1, RCOLOR[i]);
  }
  setGlow(0, 0);
  for (let i = 0; i < MAX_P; i++) {
    if (PLIFE[i] <= 0) continue;
    const k = PLIFE[i] / PMAX[i];
    setAlpha(Mathf.min(1, k * 1.6));
    const s = PSIZE[i];
    fillRect(PX[i] - s * 0.5, PY[i] - s * 0.5, s, s, PCOLOR[i]);
  }
  setAlpha(1);
}

function renderStamps(): void {
  for (let i = 0; i < MAX_S; i++) {
    if (SLIVE[i] == 0 || SDELAY[i] > 0) continue;
    const t = SAGE[i];
    // Slam in from 2.4x, then hold and fade.
    const inK = Mathf.min(1, t / 220);
    const scale: f32 = 2.4 - 1.4 * inK;
    const alpha: f32 = t > STAMP_MS - 400 ? (STAMP_MS - t) / 400 : 1;
    const w: f32 = 150 * scale;
    const h: f32 = 44 * scale;
    setAlpha(alpha * 0.92);
    setGlow(18, 0xef4444);
    strokeRound(SX[i] - w * 0.5, SY[i] - h * 0.5, w, h, 8 * scale, 4 * scale, 0xdc2626);
    setGlow(0, 0);
    setFont(FONT_BOLD);
    setTextAlign(ALIGN_CENTER);
    text("CHẾT TÙNG", SX[i], SY[i] + 9 * scale, 26 * scale, 0xef4444);
  }
  setAlpha(1);
  setTextAlign(ALIGN_LEFT);
}

function bannerTitle(): void {
  if (bnKind == BN_AN_TON) tStr("ĂN TỒN!");
  else if (bnKind == BN_CHET_TUNG) tStr("CHẾT TÙNG!");
  else if (bnKind == BN_CHUNG) tStr("CHƯNG BÀI!");
  else if (bnKind == BN_LAT_BAI) tStr("LẬT BÀI!");
  else if (bnKind == BN_THANG) tStr("THẮNG VÁN!");
  else if (bnKind == BN_THANG_TUNG) tStr("THẮNG TÙNG!");
  else if (bnKind == BN_THANG_TRANG) tStr("THẮNG TRẮNG!");
  else if (bnKind == BN_DEAL) tStr("CHIA BÀI");
}

function bannerColor(): i32 {
  if (bnKind == BN_CHET_TUNG) return 0xef4444;
  if (bnKind == BN_CHUNG) return 0x38bdf8;
  if (bnKind == BN_LAT_BAI) return 0xe879f9;
  if (bnKind == BN_AN_TON) return 0x4ade80;
  return 0xfacc15;
}

function renderBanner(soloBots: bool): void {
  if (!bannerActive()) return;
  const t = bnAge;
  const inK = Mathf.min(1, t / 260);
  const outK: f32 = t > bnLife - 380 ? (bnLife - t) / 380 : 1;
  const scale: f32 = 1.6 - 0.6 * (1 - (1 - inK) * (1 - inK));
  const color = bannerColor();
  const small = bnKind == BN_AN_TON || bnKind == BN_LAT_BAI;
  const y: f32 = bnKind == BN_LAT_BAI ? 300 : small ? 236 : 286;
  const pw: f32 = (small ? 320 : 560) * scale;
  const ph: f32 = (small ? 70 : 118) * scale;

  setAlpha(0.82 * outK);
  fillRound(CX - pw * 0.5, y - ph * 0.5, pw, ph, 18, 0x0b0f1a);
  setAlpha(outK);
  setGlow(22, color);
  strokeRound(CX - pw * 0.5, y - ph * 0.5, pw, ph, 18, 3, color);
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_CENTER);
  tReset();
  bannerTitle();
  tDraw(CX, y + (small ? 12 : 8) * scale, (small ? 34 : 56) * scale, 0xffffff);
  setGlow(0, 0);

  // Sub line: who, and the rule that fired.
  setFont(FONT_SANS);
  tReset();
  if (bnKind == BN_CHET_TUNG) {
    tStr("Không ăn được Tồn nào sau 4 vòng: bị loại khỏi vòng 5-6");
  } else if (bnKind == BN_CHUNG) {
    tName(bnActor, soloBots);
    tStr(" đánh lá Chưng: ai giành được sẽ dẫn vòng Lật bài");
  } else if (bnKind == BN_LAT_BAI) {
    tStr("Vòng 6: mọi người lật lá cuối cùng");
  } else if (bnKind == BN_THANG_TRANG) {
    tName(bnActor, soloBots);
    if (bnArg == 3) tStr(" có Tứ Quý");
    else if (bnArg == 2) tStr(" có 6 lá đồng chất");
    else tStr(" có 6 lá đều nhỏ hơn 6");
  } else if (bnKind == BN_THANG_TUNG) {
    tName(bnActor, soloBots);
    tStr(" là người duy nhất còn Tồn");
  } else if (bnKind == BN_THANG) {
    tName(bnActor, soloBots);
    tStr(" thắng ván này");
  } else if (bnKind == BN_AN_TON) {
    tName(bnActor, soloBots);
  }
  if (!small || bnKind == BN_AN_TON) tDraw(CX, y + ph * 0.5 - (small ? 10 : 16), small ? 15 : 18, 0xe2e8f0);
  setTextAlign(ALIGN_LEFT);
  setAlpha(1);
}

/** Banner, stamps and flash, drawn on top of everything. */
export function renderFxOverlay(soloBots: bool): void {
  renderStamps();
  renderBanner(soloBots);
  if (flashAlpha > 0) {
    setAlpha(flashAlpha);
    fillRect(0, 0, 1280, 720, flashColor);
    setAlpha(1);
  }
}

/** Pulsing gold aura, used for the seat holding Tồn. */
export function drawAura(x: f32, y: f32, r: f32, clock: f32, color: i32): void {
  const p: f32 = 0.5 + 0.5 * Mathf.sin(clock * 0.006);
  setAlpha(0.25 + p * 0.25);
  fillEllipse(x, y, r + 10 + p * 6, r + 10 + p * 6, color);
  setAlpha(1);
}
