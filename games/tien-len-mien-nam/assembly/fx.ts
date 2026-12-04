// Visual & audio effects for Tiến Lên Miền Nam: shuffle/deal, slashes, bursts, banners, screen shake.
import {
  ALIGN_CENTER, ALIGN_LEFT, FONT_BOLD, FONT_MONO,
  SND_BOOM, SND_CANCEL, SND_FLIP, SND_LOCK, SND_LOSE, SND_PERFECT, SND_SHATTER, SND_SHUFFLE, SND_SLASH, SND_WIN,
  fillEllipse, fillRect, playSound, setAlpha, setFont, setGlow, setTextAlign, tDraw, tNum, tReset, tStr,
} from "./host";
import { tName } from "./names";
import {
  EV_3_DOI_THONG, EV_4_DOI_THONG, EV_CHAT_DOI_HEO, EV_CHAT_HEO, EV_DEAL, EV_HEO, EV_PASS,
  EV_PLAY, EV_ROUND_WIN, EV_TOI_TRANG, EV_TU_QUY, TOI_5_DOI_THONG, TOI_6_DOI, TOI_SANH_RONG,
  TOI_TU_QUY_2,
} from "./shared";

// ---------- Deterministic visual RNG ----------
let rngState: u32 = 0x12345678;

export function fxSeed(seed: i32): void {
  rngState = seed == 0 ? 1 : <u32>seed;
}

function rngFloat(): f32 {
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
  shake = Mathf.min(shake + amount, 18);
}

export function triggerFlash(color: i32, alpha: f32): void {
  flashColor = color;
  flashAlpha = Mathf.max(flashAlpha, alpha);
}

// ---------- Particles ----------
const MAX_PARTICLES: i32 = 280;
const PX = new StaticArray<f32>(MAX_PARTICLES);
const PY = new StaticArray<f32>(MAX_PARTICLES);
const PVX = new StaticArray<f32>(MAX_PARTICLES);
const PVY = new StaticArray<f32>(MAX_PARTICLES);
const PLIFE = new StaticArray<f32>(MAX_PARTICLES);
const PMAX = new StaticArray<f32>(MAX_PARTICLES);
const PSIZE = new StaticArray<f32>(MAX_PARTICLES);
const PCOLOR = new StaticArray<i32>(MAX_PARTICLES);
let pNext: i32 = 0;

function spawnParticle(x: f32, y: f32, vx: f32, vy: f32, life: f32, size: f32, color: i32): void {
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
}

export function burst(x: f32, y: f32, count: i32, speed: f32, c1: i32, c2: i32): void {
  for (let i = 0; i < count; i++) {
    const a = rngFloat() * 6.2831853;
    const s = speed * (0.3 + rngFloat() * 0.75);
    spawnParticle(
      x, y,
      Mathf.cos(a) * s, Mathf.sin(a) * s - 0.05,
      450 + rngFloat() * 550,
      3 + rngFloat() * 4,
      (i & 1) == 0 ? c1 : c2,
    );
  }
}

// ---------- Slash streaks (for Chặt Heo / Tứ Quý / Đôi Thông) ----------
const MAX_SLASHES: i32 = 6;
const SL_X1 = new StaticArray<f32>(MAX_SLASHES);
const SL_Y1 = new StaticArray<f32>(MAX_SLASHES);
const SL_X2 = new StaticArray<f32>(MAX_SLASHES);
const SL_Y2 = new StaticArray<f32>(MAX_SLASHES);
const SL_AGE = new StaticArray<f32>(MAX_SLASHES);
const SL_LIFE = new StaticArray<f32>(MAX_SLASHES);
const SL_COLOR = new StaticArray<i32>(MAX_SLASHES);
let slNext: i32 = 0;

function spawnSlash(x1: f32, y1: f32, x2: f32, y2: f32, color: i32, life: f32 = 420): void {
  const i = slNext;
  slNext = (slNext + 1) % MAX_SLASHES;
  SL_X1[i] = x1;
  SL_Y1[i] = y1;
  SL_X2[i] = x2;
  SL_Y2[i] = y2;
  SL_AGE[i] = 0;
  SL_LIFE[i] = life;
  SL_COLOR[i] = color;
}

// ---------- Center Banner ----------
let bannerAge: f32 = 9999;
let bannerLife: f32 = 1600;
let bannerEv: i32 = 0;
let bannerActor: i32 = 0;
let bannerTarget: i32 = 0;
let bannerBonus: i32 = 0;
let bannerColor: i32 = 0xfacc15;
let bannerGlow: i32 = 0xf59e0b;

export function resetFx(): void {
  for (let i = 0; i < MAX_PARTICLES; i++) PLIFE[i] = 0;
  for (let i = 0; i < MAX_SLASHES; i++) SL_AGE[i] = 9999;
  shake = 0;
  flashAlpha = 0;
  bannerAge = 9999;
}

export function triggerEventFx(
  evType: i32, actor: i32, target: i32, bonus: i32, localSeat: i32, soloBots: bool,
): void {
  const cx: f32 = 640;
  const cy: f32 = 305;

  if (evType == EV_DEAL) {
    playSound(SND_SHUFFLE, 0);
    return;
  }
  if (evType == EV_PLAY) {
    playSound(SND_FLIP, 0);
    burst(cx, cy, 8, 0.14, 0xfef08a, 0xffffff);
    return;
  }
  if (evType == EV_PASS) {
    playSound(SND_CANCEL, 0);
    return;
  }
  if (evType == EV_HEO) {
    playSound(SND_SLASH, 0);
    addShake(4);
    burst(cx, cy, 24, 0.28, 0xf59e0b, 0xfef08a);
    bannerEv = evType;
    bannerActor = actor;
    bannerTarget = target;
    bannerBonus = bonus;
    bannerAge = 0;
    bannerLife = 1200;
    bannerColor = 0xfde047;
    bannerGlow = 0xf59e0b;
    return;
  }
  if (evType == EV_CHAT_HEO || evType == EV_CHAT_DOI_HEO) {
    playSound(SND_SLASH, 0);
    playSound(SND_BOOM, 0);
    addShake(14);
    triggerFlash(0xef4444, 0.35);
    spawnSlash(cx - 180, cy - 110, cx + 180, cy + 110, 0xfef08a, 460);
    spawnSlash(cx + 180, cy - 110, cx - 180, cy + 110, 0xf87171, 460);
    burst(cx, cy, 70, 0.55, 0xef4444, 0xfacc15);
    bannerEv = evType;
    bannerActor = actor;
    bannerTarget = target;
    bannerBonus = bonus;
    bannerAge = 0;
    bannerLife = 2100;
    bannerColor = 0xfef08a;
    bannerGlow = 0xef4444;
    return;
  }
  if (evType == EV_3_DOI_THONG) {
    playSound(SND_SHATTER, 0);
    addShake(10);
    triggerFlash(0x06b6d4, 0.25);
    spawnSlash(cx - 210, cy + 50, cx + 210, cy - 50, 0x38bdf8, 420);
    burst(cx, cy, 55, 0.48, 0x22d3ee, 0xfde047);
    bannerEv = evType;
    bannerActor = actor;
    bannerTarget = target;
    bannerBonus = bonus;
    bannerAge = 0;
    bannerLife = 1850;
    bannerColor = 0x67e8f9;
    bannerGlow = 0x06b6d4;
    return;
  }
  if (evType == EV_TU_QUY) {
    playSound(SND_SHATTER, 0);
    playSound(SND_BOOM, 0);
    addShake(13);
    triggerFlash(0xa855f7, 0.28);
    spawnSlash(cx - 190, cy - 90, cx + 190, cy + 90, 0xe879f9, 440);
    spawnSlash(cx - 190, cy + 90, cx + 190, cy - 90, 0xfacc15, 440);
    burst(cx, cy, 65, 0.52, 0xc084fc, 0xfacc15);
    bannerEv = evType;
    bannerActor = actor;
    bannerTarget = target;
    bannerBonus = bonus;
    bannerAge = 0;
    bannerLife = 2000;
    bannerColor = 0xf5d0fe;
    bannerGlow = 0xa855f7;
    return;
  }
  if (evType == EV_4_DOI_THONG) {
    playSound(SND_PERFECT, 0);
    playSound(SND_BOOM, 0);
    addShake(16);
    triggerFlash(0xfacc15, 0.35);
    spawnSlash(cx - 230, cy - 100, cx + 230, cy + 100, 0xfef08a, 520);
    spawnSlash(cx + 230, cy - 100, cx - 230, cy + 100, 0x38bdf8, 520);
    burst(cx, cy, 90, 0.62, 0xfde047, 0xf43f5e);
    bannerEv = evType;
    bannerActor = actor;
    bannerTarget = target;
    bannerBonus = bonus;
    bannerAge = 0;
    bannerLife = 2200;
    bannerColor = 0xfef08a;
    bannerGlow = 0xf59e0b;
    return;
  }
  if (evType == EV_TOI_TRANG || evType == EV_ROUND_WIN) {
    if (evType == EV_TOI_TRANG) playSound(SND_PERFECT, 0);
    playSound(actor == localSeat ? SND_WIN : SND_LOSE, 0);
    burst(cx, cy - 40, 80, 0.55, 0xfacc15, 0x34d399);
    if (evType == EV_TOI_TRANG) {
      bannerEv = evType;
      bannerActor = actor;
      bannerTarget = target;
      bannerBonus = bonus;
      bannerAge = 0;
      bannerLife = 2400;
      bannerColor = 0xfef08a;
      bannerGlow = 0xeab308;
    } else {
      playSound(SND_LOCK, 0);
    }
  }
  if (soloBots) {
    // Keep parameter referenced consistently
  }
}

export function updateFx(dt: f32): void {
  shake = shake * Mathf.pow(0.5, dt / 60);
  if (shake < 0.25) shake = 0;
  shakeX = (rngFloat() - 0.5) * 2 * shake;
  shakeY = (rngFloat() - 0.5) * 2 * shake;

  if (flashAlpha > 0) flashAlpha = Mathf.max(0, flashAlpha - dt / 360);
  if (bannerAge < bannerLife) bannerAge += dt;

  for (let i = 0; i < MAX_PARTICLES; i++) {
    if (PLIFE[i] <= 0) continue;
    PLIFE[i] -= dt;
    PVY[i] += dt * 0.0008;
    PX[i] += PVX[i] * dt;
    PY[i] += PVY[i] * dt;
  }
  for (let i = 0; i < MAX_SLASHES; i++) {
    if (SL_AGE[i] < SL_LIFE[i]) SL_AGE[i] += dt;
  }
}

export function renderFx(soloBots: bool): void {
  // Screen flash
  if (flashAlpha > 0) {
    setAlpha(flashAlpha);
    fillRect(0, 0, 1280, 720, flashColor);
    setAlpha(1);
  }

  // Diagonal slash streaks (rendered as glowing stepped capsules)
  for (let i = 0; i < MAX_SLASHES; i++) {
    const life = SL_LIFE[i];
    const age = SL_AGE[i];
    if (age >= life) continue;
    const t = age / life;
    const alpha: f32 = t < 0.3 ? <f32>1.0 : (<f32>1.0 - t) / <f32>0.7;
    const drawFrac: f32 = Mathf.min(t / <f32>0.22, <f32>1.0);
    setAlpha(alpha);
    setGlow(18, SL_COLOR[i]);
    const steps: i32 = 22;
    for (let s = 0; s <= steps; s++) {
      const f = (<f32>s / <f32>steps) * drawFrac;
      const sx = SL_X1[i] + (SL_X2[i] - SL_X1[i]) * f;
      const sy = SL_Y1[i] + (SL_Y2[i] - SL_Y1[i]) * f;
      const thickness: f32 = (1.0 - Mathf.abs(f - 0.5) * 1.4) * 10 + 3;
      fillEllipse(sx, sy, thickness, thickness, s % 2 == 0 ? 0xffffff : SL_COLOR[i]);
    }
    setGlow(0, 0);
  }
  setAlpha(1);

  // Particles
  for (let i = 0; i < MAX_PARTICLES; i++) {
    const life = PLIFE[i];
    if (life <= 0) continue;
    const k = life / PMAX[i];
    const sz = PSIZE[i] * (0.4 + 0.6 * k);
    setAlpha(k);
    fillRect(PX[i] - sz * 0.5, PY[i] - sz * 0.5, sz, sz, PCOLOR[i]);
  }
  setAlpha(1);

  // Dramatic center banner
  if (bannerAge < bannerLife) {
    const t = bannerAge / bannerLife;
    const alpha: f32 = t < 0.72 ? 1.0 : (1.0 - t) / 0.28;
    const pop: f32 = bannerAge < 160 ? 1.65 - 0.65 * (bannerAge / 160) : 1.0;

    setAlpha(alpha);
    setTextAlign(ALIGN_CENTER);
    setFont(FONT_BOLD);
    setGlow(26, bannerGlow);

    tReset();
    if (bannerEv == EV_HEO) tStr("HEO!");
    else if (bannerEv == EV_CHAT_HEO) tStr("CHẶT HEO!");
    else if (bannerEv == EV_CHAT_DOI_HEO) tStr("CHẶT ĐÔI HEO!");
    else if (bannerEv == EV_3_DOI_THONG) tStr("3 ĐÔI THÔNG!");
    else if (bannerEv == EV_TU_QUY) tStr("TỨ QUÝ!");
    else if (bannerEv == EV_4_DOI_THONG) tStr("4 ĐÔI THÔNG!");
    else if (bannerEv == EV_TOI_TRANG) tStr("TỚI TRẮNG!");
    tDraw(640, 210, 44 * pop, bannerColor);

    if (bannerEv == EV_TOI_TRANG) {
      setGlow(10, bannerGlow);
      tReset();
      tName(bannerActor, soloBots);
      tStr(" - ");
      if (bannerTarget == TOI_SANH_RONG) tStr("Sảnh Rồng 3→A!");
      else if (bannerTarget == TOI_TU_QUY_2) tStr("Tứ Quý Heo!");
      else if (bannerTarget == TOI_5_DOI_THONG) tStr("5 Đôi Thông!");
      else if (bannerTarget == TOI_6_DOI) tStr("6 Đôi!");
      tDraw(640, 246, 20, 0xffffff);
    } else if (bannerBonus > 0) {
      setGlow(10, bannerGlow);
      tReset();
      tName(bannerActor, soloBots);
      if (bannerTarget < 4) {
        tStr(" chặt ");
        tName(bannerTarget, soloBots);
      }
      tStr(" (+");
      tNum(bannerBonus);
      tStr(" điểm)");
      tDraw(640, 244, 18, 0xffffff);
    }

    setGlow(0, 0);
    setFont(FONT_MONO);
    setTextAlign(ALIGN_LEFT);
    setAlpha(1);
  }
}
