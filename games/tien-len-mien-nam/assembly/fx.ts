// Visual & audio effects for Tiến Lên Miền Nam: slashes, shockwaves, lightning, bursts,
// stamped banners and screen shake. Positions are in canvas space (1280 x 720).
import {
  ALIGN_CENTER, ALIGN_LEFT, FONT_BOLD, FONT_MONO, FONT_SANS,
  SND_BOOM, SND_CANCEL, SND_FLIP, SND_LOCK, SND_LOSE, SND_PERFECT, SND_SHATTER, SND_SHUFFLE, SND_SLASH,
  SND_WIN,
  fillEllipse, fillRect, fillRound, playSound, setAlpha, setFont, setGlow, setTextAlign, strokeEllipse,
  strokeRound, tDraw, tNum, tReset, tStr,
} from "./host";
import { tName } from "./names";
import {
  EV_3_DOI_THONG, EV_4_DOI_THONG, EV_CHAT_DOI_HEO, EV_CHAT_HEO, EV_DEAL, EV_HEO, EV_PASS,
  EV_PLAY, EV_ROUND_WIN, EV_TOI_TRANG, EV_TU_QUY, TOI_5_DOI_THONG, TOI_6_DOI, TOI_SANH_RONG,
  TOI_TU_QUY_2, TOI_TU_QUY_3,
} from "./shared";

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

// ---------- Screen shake & flash ----------
let shake: f32 = 0;
export let shakeX: f32 = 0;
export let shakeY: f32 = 0;
let flashAlpha: f32 = 0;
let flashColor: i32 = 0xfef08a;

export function addShake(amount: f32): void {
  shake = Mathf.min(shake + amount, 20);
}

export function triggerFlash(color: i32, alpha: f32): void {
  flashColor = color;
  flashAlpha = Mathf.max(flashAlpha, alpha);
}

// ---------- Particles (squares, sparks and spinning card shards) ----------
const MAX_PARTICLES: i32 = 360;
const PX = new StaticArray<f32>(MAX_PARTICLES);
const PY = new StaticArray<f32>(MAX_PARTICLES);
const PVX = new StaticArray<f32>(MAX_PARTICLES);
const PVY = new StaticArray<f32>(MAX_PARTICLES);
const PLIFE = new StaticArray<f32>(MAX_PARTICLES);
const PMAX = new StaticArray<f32>(MAX_PARTICLES);
const PSIZE = new StaticArray<f32>(MAX_PARTICLES);
const PCOLOR = new StaticArray<i32>(MAX_PARTICLES);
const PKIND = new StaticArray<i32>(MAX_PARTICLES); // 0 square, 1 round spark, 2 card shard
let pNext: i32 = 0;

function spawnParticle(x: f32, y: f32, vx: f32, vy: f32, life: f32, size: f32, color: i32, kind: i32): void {
  const i = pNext;
  pNext = (pNext + 1) % MAX_PARTICLES;
  PX[i] = x;
  PY[i] = y;
  PVX[i] = vx;
  PVY[i] = vy;
  PLIFE[i] = life;
  PMAX[i] = life;
  PSIZE[i] = size;
  PCOLOR[i] = color;
  PKIND[i] = kind;
}

export function burst(x: f32, y: f32, count: i32, speed: f32, c1: i32, c2: i32): void {
  for (let i = 0; i < count; i++) {
    const a = rngFloat() * 6.2831853;
    const s = speed * (0.3 + rngFloat() * 0.75);
    spawnParticle(
      x, y, Mathf.cos(a) * s, Mathf.sin(a) * s - 0.05,
      450 + rngFloat() * 550, 3 + rngFloat() * 4, (i & 1) == 0 ? c1 : c2, i % 3 == 0 ? 1 : 0,
    );
  }
}

/** White card fragments flying out: the chopped card breaking apart. */
export function shards(x: f32, y: f32, count: i32, tint: i32): void {
  for (let i = 0; i < count; i++) {
    const a = rngFloat() * 6.2831853;
    const s: f32 = 0.18 + rngFloat() * 0.38;
    spawnParticle(
      x + (rngFloat() - 0.5) * 60, y + (rngFloat() - 0.5) * 80,
      Mathf.cos(a) * s, Mathf.sin(a) * s - 0.22,
      700 + rngFloat() * 500, 9 + rngFloat() * 12, (i & 3) == 0 ? tint : 0xf8fafc, 2,
    );
  }
}

/** Gentle confetti from the top, used for round wins. */
export function confetti(count: i32): void {
  for (let i = 0; i < count; i++) {
    const c = i % 4 == 0 ? 0xfacc15 : i % 4 == 1 ? 0x34d399 : i % 4 == 2 ? 0xf472b6 : 0x60a5fa;
    spawnParticle(
      rngFloat() * 1280, -10 - rngFloat() * 120, (rngFloat() - 0.5) * 0.12, 0.08 + rngFloat() * 0.14,
      1600 + rngFloat() * 1200, 5 + rngFloat() * 5, c, 0,
    );
  }
}

// ---------- Slash streaks ----------
const MAX_SLASHES: i32 = 8;
const SL_X1 = new StaticArray<f32>(MAX_SLASHES);
const SL_Y1 = new StaticArray<f32>(MAX_SLASHES);
const SL_X2 = new StaticArray<f32>(MAX_SLASHES);
const SL_Y2 = new StaticArray<f32>(MAX_SLASHES);
const SL_AGE = new StaticArray<f32>(MAX_SLASHES);
const SL_LIFE = new StaticArray<f32>(MAX_SLASHES);
const SL_DELAY = new StaticArray<f32>(MAX_SLASHES);
const SL_COLOR = new StaticArray<i32>(MAX_SLASHES);
let slNext: i32 = 0;

function spawnSlash(x1: f32, y1: f32, x2: f32, y2: f32, color: i32, life: f32, delay: f32): void {
  const i = slNext;
  slNext = (slNext + 1) % MAX_SLASHES;
  SL_X1[i] = x1;
  SL_Y1[i] = y1;
  SL_X2[i] = x2;
  SL_Y2[i] = y2;
  SL_AGE[i] = -delay;
  SL_LIFE[i] = life;
  SL_DELAY[i] = delay;
  SL_COLOR[i] = color;
}

// ---------- Shockwave rings ----------
const MAX_RINGS: i32 = 10;
const RG_X = new StaticArray<f32>(MAX_RINGS);
const RG_Y = new StaticArray<f32>(MAX_RINGS);
const RG_AGE = new StaticArray<f32>(MAX_RINGS);
const RG_LIFE = new StaticArray<f32>(MAX_RINGS);
const RG_R = new StaticArray<f32>(MAX_RINGS);
const RG_COLOR = new StaticArray<i32>(MAX_RINGS);
let rgNext: i32 = 0;

export function ring(x: f32, y: f32, radius: f32, color: i32, life: f32, delay: f32): void {
  const i = rgNext;
  rgNext = (rgNext + 1) % MAX_RINGS;
  RG_X[i] = x;
  RG_Y[i] = y;
  RG_AGE[i] = -delay;
  RG_LIFE[i] = life;
  RG_R[i] = radius;
  RG_COLOR[i] = color;
}

// ---------- Lightning (4 đôi thông) ----------
const BOLT_POINTS: i32 = 14;
const MAX_BOLTS: i32 = 3;
const BOLT_X = new StaticArray<f32>(BOLT_POINTS * MAX_BOLTS);
const BOLT_Y = new StaticArray<f32>(BOLT_POINTS * MAX_BOLTS);
const BOLT_AGE = new StaticArray<f32>(MAX_BOLTS);
let boltNext: i32 = 0;

function spawnBolt(x1: f32, y1: f32, x2: f32, y2: f32, delay: f32): void {
  const b = boltNext;
  boltNext = (boltNext + 1) % MAX_BOLTS;
  for (let i = 0; i < BOLT_POINTS; i++) {
    const f = <f32>i / <f32>(BOLT_POINTS - 1);
    const jitter: f32 = i == 0 || i == BOLT_POINTS - 1 ? 0 : (rngFloat() - 0.5) * 70;
    BOLT_X[b * BOLT_POINTS + i] = x1 + (x2 - x1) * f + jitter;
    BOLT_Y[b * BOLT_POINTS + i] = y1 + (y2 - y1) * f;
  }
  BOLT_AGE[b] = -delay;
}

// ---------- Center banner ----------
let bannerAge: f32 = 9999;
let bannerLife: f32 = 1600;
let bannerEv: i32 = 0;
let bannerActor: i32 = 0;
let bannerTarget: i32 = 0;
let bannerBonus: i32 = 0;
let bannerColor: i32 = 0xfacc15;
let bannerGlow: i32 = 0xf59e0b;
let bannerPlate: i32 = 0x450a0a;

export function resetFx(): void {
  for (let i = 0; i < MAX_PARTICLES; i++) PLIFE[i] = 0;
  for (let i = 0; i < MAX_SLASHES; i++) SL_AGE[i] = 9999;
  for (let i = 0; i < MAX_RINGS; i++) RG_AGE[i] = 9999;
  for (let i = 0; i < MAX_BOLTS; i++) BOLT_AGE[i] = 9999;
  shake = 0;
  flashAlpha = 0;
  bannerAge = 9999;
}

function banner(ev: i32, actor: i32, target: i32, bonus: i32, life: f32, color: i32, glow: i32, plate: i32): void {
  bannerEv = ev;
  bannerActor = actor;
  bannerTarget = target;
  bannerBonus = bonus;
  bannerAge = 0;
  bannerLife = life;
  bannerColor = color;
  bannerGlow = glow;
  bannerPlate = plate;
}

/** True while a big banner is on screen (the view dims the table behind it). */
export function bannerActive(): bool {
  return bannerAge < bannerLife && bannerEv != EV_HEO;
}

/**
 * Plays the effect for one game event. `ax, ay` is the acting seat, `tx, ty` the chopped seat
 * (or the table center when there is none).
 */
export function triggerEventFx(
  evType: i32, actor: i32, target: i32, bonus: i32, localSeat: i32,
  ax: f32, ay: f32, tx: f32, ty: f32,
): void {
  if (evType == EV_DEAL) {
    playSound(SND_SHUFFLE, 0);
    return;
  }
  if (evType == EV_PLAY) {
    playSound(SND_FLIP, 0);
    burst(CX, CY, 8, 0.14, 0xfef08a, 0xffffff);
    return;
  }
  if (evType == EV_PASS) {
    playSound(SND_CANCEL, 0);
    return;
  }
  if (evType == EV_HEO) {
    playSound(SND_SLASH, 0);
    addShake(5);
    ring(CX, CY, 150, 0xfacc15, 520, 0);
    burst(CX, CY, 30, 0.3, 0xf59e0b, 0xfef08a);
    banner(evType, actor, target, bonus, 1200, 0xfde047, 0xf59e0b, 0x422006);
    return;
  }
  if (evType == EV_CHAT_HEO || evType == EV_CHAT_DOI_HEO) {
    // The heo on the table is cut in two: double slash, shards, red flash, hit on the victim.
    playSound(SND_SLASH, 0);
    playSound(SND_BOOM, 0);
    addShake(evType == EV_CHAT_DOI_HEO ? 18 : 14);
    triggerFlash(0xef4444, 0.42);
    spawnSlash(CX - 220, CY - 130, CX + 220, CY + 130, 0xfef08a, 480, 0);
    spawnSlash(CX + 220, CY - 130, CX - 220, CY + 130, 0xf87171, 480, 110);
    if (evType == EV_CHAT_DOI_HEO) spawnSlash(CX - 260, CY, CX + 260, CY, 0xfb923c, 480, 220);
    shards(CX, CY, evType == EV_CHAT_DOI_HEO ? 34 : 22, 0xdc2626);
    burst(CX, CY, 70, 0.55, 0xef4444, 0xfacc15);
    ring(CX, CY, 260, 0xef4444, 700, 60);
    ring(tx, ty, 110, 0xef4444, 600, 260);
    burst(tx, ty, 26, 0.32, 0xef4444, 0x7f1d1d);
    banner(evType, actor, target, bonus, 2300, 0xfef08a, 0xef4444, 0x450a0a);
    return;
  }
  if (evType == EV_3_DOI_THONG) {
    // Three pairs: three cyan waves rolling out from the table.
    playSound(SND_SHATTER, 0);
    addShake(10);
    triggerFlash(0x06b6d4, 0.26);
    for (let i = 0; i < 3; i++) ring(CX, CY, 170 + <f32>i * 60, 0x22d3ee, 640, <f32>i * 120);
    spawnSlash(CX - 230, CY + 60, CX + 230, CY - 60, 0x38bdf8, 440, 0);
    burst(CX, CY, 55, 0.48, 0x22d3ee, 0xfde047);
    if (target < 4) {
      ring(tx, ty, 100, 0x22d3ee, 600, 300);
      shards(CX, CY, 14, 0x0891b2);
    }
    banner(evType, actor, target, bonus, 2000, 0x67e8f9, 0x06b6d4, 0x083344);
    return;
  }
  if (evType == EV_TU_QUY) {
    // Four of a kind: four slams, each with its own shockwave.
    playSound(SND_SHATTER, 0);
    playSound(SND_BOOM, 0);
    addShake(15);
    triggerFlash(0xa855f7, 0.32);
    for (let i = 0; i < 4; i++) ring(CX, CY, 120 + <f32>i * 55, i % 2 == 0 ? 0xe879f9 : 0xfacc15, 560, <f32>i * 90);
    spawnSlash(CX - 200, CY - 100, CX + 200, CY + 100, 0xe879f9, 460, 0);
    spawnSlash(CX - 200, CY + 100, CX + 200, CY - 100, 0xfacc15, 460, 120);
    burst(CX, CY, 70, 0.55, 0xc084fc, 0xfacc15);
    if (target < 4) {
      shards(CX, CY, 20, 0x9333ea);
      ring(tx, ty, 110, 0xc084fc, 600, 300);
    }
    banner(evType, actor, target, bonus, 2200, 0xf5d0fe, 0xa855f7, 0x3b0764);
    return;
  }
  if (evType == EV_4_DOI_THONG) {
    // Four pairs: lightning strikes the table.
    playSound(SND_PERFECT, 0);
    playSound(SND_BOOM, 0);
    addShake(20);
    triggerFlash(0xfacc15, 0.45);
    spawnBolt(CX - 160, 0, CX - 40, CY, 0);
    spawnBolt(CX + 170, 0, CX + 30, CY, 120);
    spawnBolt(CX, 0, CX, CY, 240);
    for (let i = 0; i < 4; i++) ring(CX, CY, 180 + <f32>i * 70, i % 2 == 0 ? 0xfde047 : 0x38bdf8, 700, 200 + <f32>i * 100);
    burst(CX, CY, 110, 0.66, 0xfde047, 0xf43f5e);
    if (target < 4) {
      shards(CX, CY, 26, 0xf59e0b);
      ring(tx, ty, 120, 0xfde047, 640, 360);
    }
    banner(evType, actor, target, bonus, 2500, 0xfef08a, 0xf59e0b, 0x422006);
    return;
  }
  if (evType == EV_TOI_TRANG || evType == EV_ROUND_WIN) {
    if (evType == EV_TOI_TRANG) playSound(SND_PERFECT, 0);
    playSound(actor == localSeat ? SND_WIN : SND_LOSE, 0);
    burst(ax, ay, 60, 0.5, 0xfacc15, 0x34d399);
    confetti(evType == EV_TOI_TRANG ? 140 : 80);
    if (evType == EV_TOI_TRANG) {
      ring(CX, CY, 320, 0xfacc15, 900, 0);
      banner(evType, actor, target, bonus, 2600, 0xfef08a, 0xeab308, 0x422006);
    } else {
      playSound(SND_LOCK, 0);
    }
  }
}

export function updateFx(dt: f32): void {
  shake = shake * Mathf.pow(0.5, dt / 60);
  if (shake < 0.25) shake = 0;
  shakeX = (rngFloat() - 0.5) * 2 * shake;
  shakeY = (rngFloat() - 0.5) * 2 * shake;

  if (flashAlpha > 0) flashAlpha = Mathf.max(0, flashAlpha - dt / 380);
  if (bannerAge < bannerLife) bannerAge += dt;

  for (let i = 0; i < MAX_PARTICLES; i++) {
    if (PLIFE[i] <= 0) continue;
    PLIFE[i] -= dt;
    PVY[i] += dt * (PKIND[i] == 2 ? 0.0011 : 0.0008);
    PX[i] += PVX[i] * dt;
    PY[i] += PVY[i] * dt;
  }
  for (let i = 0; i < MAX_SLASHES; i++) if (SL_AGE[i] < SL_LIFE[i]) SL_AGE[i] += dt;
  for (let i = 0; i < MAX_RINGS; i++) if (RG_AGE[i] < RG_LIFE[i]) RG_AGE[i] += dt;
  for (let i = 0; i < MAX_BOLTS; i++) if (BOLT_AGE[i] < 420) BOLT_AGE[i] += dt;
}

function renderSlashes(): void {
  for (let i = 0; i < MAX_SLASHES; i++) {
    const life = SL_LIFE[i];
    const age = SL_AGE[i];
    if (age < 0 || age >= life) continue;
    const t = age / life;
    const alpha: f32 = t < 0.3 ? 1.0 : (1.0 - t) / 0.7;
    const drawFrac: f32 = Mathf.min(t / 0.2, 1.0);
    setAlpha(alpha);
    setGlow(20, SL_COLOR[i]);
    const steps: i32 = 26;
    for (let s = 0; s <= steps; s++) {
      const f = (<f32>s / <f32>steps) * drawFrac;
      const sx = SL_X1[i] + (SL_X2[i] - SL_X1[i]) * f;
      const sy = SL_Y1[i] + (SL_Y2[i] - SL_Y1[i]) * f;
      const thickness: f32 = (1.0 - Mathf.abs(f - 0.5) * 1.6) * 11 + 2;
      fillEllipse(sx, sy, thickness, thickness, s % 2 == 0 ? 0xffffff : SL_COLOR[i]);
    }
    setGlow(0, 0);
  }
  setAlpha(1);
}

function renderRings(): void {
  for (let i = 0; i < MAX_RINGS; i++) {
    const age = RG_AGE[i];
    const life = RG_LIFE[i];
    if (age < 0 || age >= life) continue;
    const t = age / life;
    const ease: f32 = 1 - (1 - t) * (1 - t);
    const r = RG_R[i] * (0.15 + 0.85 * ease);
    setAlpha((1 - t) * 0.9);
    setGlow(16, RG_COLOR[i]);
    strokeEllipse(RG_X[i], RG_Y[i], r, r * 0.62, 7 * (1 - t) + 1.5, RG_COLOR[i]);
    setGlow(0, 0);
  }
  setAlpha(1);
}

function renderBolts(): void {
  for (let b = 0; b < MAX_BOLTS; b++) {
    const age = BOLT_AGE[b];
    if (age < 0 || age >= 420) continue;
    const flicker: f32 = (<i32>(age / 50) & 1) == 0 ? 1.0 : 0.55;
    setAlpha((1 - age / 420) * flicker);
    setGlow(24, 0xfde047);
    for (let i = 0; i < BOLT_POINTS - 1; i++) {
      const x1 = BOLT_X[b * BOLT_POINTS + i];
      const y1 = BOLT_Y[b * BOLT_POINTS + i];
      const x2 = BOLT_X[b * BOLT_POINTS + i + 1];
      const y2 = BOLT_Y[b * BOLT_POINTS + i + 1];
      for (let s = 0; s < 6; s++) {
        const f = <f32>s / 6;
        fillEllipse(x1 + (x2 - x1) * f, y1 + (y2 - y1) * f, 3.5, 3.5, 0xffffff);
      }
    }
    setGlow(0, 0);
  }
  setAlpha(1);
}

function renderParticles(): void {
  for (let i = 0; i < MAX_PARTICLES; i++) {
    const life = PLIFE[i];
    if (life <= 0) continue;
    const k = life / PMAX[i];
    const sz = PSIZE[i] * (0.4 + 0.6 * k);
    setAlpha(Mathf.min(1, k * 1.4));
    const kind = PKIND[i];
    if (kind == 1) {
      fillEllipse(PX[i], PY[i], sz * 0.5, sz * 0.5, PCOLOR[i]);
    } else if (kind == 2) {
      // Card shard: a thin tumbling sliver (width oscillates to fake rotation).
      const spin = Mathf.abs(Mathf.sin(life * 0.012 + <f32>i));
      const w = sz * (0.25 + 0.75 * spin);
      fillRound(PX[i] - w * 0.5, PY[i] - sz * 0.7, w, sz * 1.4, 2, PCOLOR[i]);
      strokeRound(PX[i] - w * 0.5, PY[i] - sz * 0.7, w, sz * 1.4, 2, 1, 0x94a3b8);
    } else {
      fillRect(PX[i] - sz * 0.5, PY[i] - sz * 0.5, sz, sz, PCOLOR[i]);
    }
  }
  setAlpha(1);
}

function renderBanner(soloBots: bool): void {
  if (bannerAge >= bannerLife) return;
  const t = bannerAge / bannerLife;
  const alpha: f32 = t < 0.75 ? 1.0 : (1.0 - t) / 0.25;
  // Stamp: drops in large, overshoots and settles.
  let pop: f32 = 1.0;
  if (bannerAge < 140) pop = 2.1 - 1.2 * (bannerAge / 140);
  else if (bannerAge < 260) pop = 0.9 + 0.1 * ((bannerAge - 140) / 120);
  const big = bannerEv != EV_HEO;
  const y: f32 = 150;

  setAlpha(alpha);
  if (big) {
    // Ribbon plate behind the title.
    const pw: f32 = 560 * Mathf.min(1, bannerAge / 160);
    setAlpha(alpha * 0.88);
    fillRound(CX - pw * 0.5, y - 50, pw, 96, 18, bannerPlate);
    setAlpha(alpha);
    setGlow(18, bannerGlow);
    strokeRound(CX - pw * 0.5, y - 50, pw, 96, 18, 2.5, bannerGlow);
    setGlow(0, 0);
  }
  setTextAlign(ALIGN_CENTER);
  setFont(FONT_BOLD);
  setGlow(28, bannerGlow);
  tReset();
  if (bannerEv == EV_HEO) tStr("HEO!");
  else if (bannerEv == EV_CHAT_HEO) tStr("CHẶT HEO!");
  else if (bannerEv == EV_CHAT_DOI_HEO) tStr("CHẶT ĐÔI HEO!");
  else if (bannerEv == EV_3_DOI_THONG) tStr("3 ĐÔI THÔNG!");
  else if (bannerEv == EV_TU_QUY) tStr("TỨ QUÝ!");
  else if (bannerEv == EV_4_DOI_THONG) tStr("4 ĐÔI THÔNG!");
  else if (bannerEv == EV_TOI_TRANG) tStr("TỚI TRẮNG!");
  tDraw(CX, big ? y + 8 : y + 50, (big ? 50 : 38) * pop, bannerColor);
  setGlow(0, 0);

  setFont(FONT_SANS);
  if (bannerEv == EV_TOI_TRANG) {
    tReset();
    tName(bannerActor, soloBots);
    tStr(" – ");
    if (bannerTarget == TOI_SANH_RONG) tStr("Sảnh Rồng 3→A");
    else if (bannerTarget == TOI_TU_QUY_2) tStr("Tứ Quý Heo");
    else if (bannerTarget == TOI_TU_QUY_3) tStr("Tứ Quý 3 (Ván đầu)");
    else if (bannerTarget == TOI_5_DOI_THONG) tStr("5 Đôi Thông");
    else if (bannerTarget == TOI_6_DOI) tStr("6 Đôi");
    tDraw(CX, y + 34, 18, 0xffffff);
  } else if (big) {
    tReset();
    tName(bannerActor, soloBots);
    if (bannerTarget < 4 && bannerBonus > 0) {
      tStr(" chặt ");
      tName(bannerTarget, soloBots);
      tStr("  +");
      tNum(bannerBonus);
      tStr(" điểm");
    }
    tDraw(CX, y + 34, 17, 0xffffff);
  }
  setFont(FONT_MONO);
  setTextAlign(ALIGN_LEFT);
  setAlpha(1);
}

/** Effects under the hand and buttons (rings, slashes, lightning, particles). */
export function renderFx(): void {
  renderRings();
  renderBolts();
  renderSlashes();
  renderParticles();
}

/** Flash and banner, drawn on top of everything. */
export function renderFxOverlay(soloBots: bool): void {
  if (flashAlpha > 0) {
    setAlpha(flashAlpha);
    fillRect(0, 0, 1280, 720, flashColor);
    setAlpha(1);
  }
  renderBanner(soloBots);
}
