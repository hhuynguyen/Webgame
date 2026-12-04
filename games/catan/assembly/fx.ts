// Visual effects engine for Đảo Catan:
// - Bouncing & flying resource icons jumping out of producing hexes on dice roll
// - Dice tumble animation, hex golden shockwaves, Robber block shake & leap
// - Building pop-in particles, achievement banners, and victory confetti

import { HEX_X, HEX_Y } from "./board";
import {
  ALIGN_CENTER, FONT_BOLD, SND_BOOM, SND_COIN, SND_FLIP, SND_LOCK, SND_PERFECT,
  SND_SHUFFLE, SND_WIN, drawImage, fillEllipse, fillRect, fillRound, playSound,
  randU32, setAlpha, setFont, setGlow, setTextAlign, strokeEllipse, strokeRound,
  tDraw, tNum, tReset, tStr, text,
} from "./host";
import { tName } from "./names";
import {
  DEV_KNIGHT, DEV_MONOPOLY, DEV_ROAD_BUILDING, DEV_YEAR_OF_PLENTY, EV_BUILD_CITY,
  EV_BUILD_ROAD, EV_BUILD_SETTLEMENT, EV_DEV_BUY, EV_DEV_PLAY, EV_DISCARD,
  EV_LARGEST_ARMY, EV_LONGEST_ROAD, EV_MAP, EV_NONE, EV_PRODUCTION, EV_ROBBER,
  EV_ROLL, EV_STEAL, EV_TRADE, EV_WIN, IMG_RES_BASE, MAX_HEXES, MAX_PLAYERS,
  MAX_VERTICES, NO_OWNER, NUM_RES,
} from "./shared";

const MAX_PARTICLES: i32 = 96;
const MAX_JUMP_RES: i32 = 36;
const MAX_RINGS: i32 = 16;

// Particles
const PT_ACTIVE = new StaticArray<u8>(MAX_PARTICLES);
const PT_X = new StaticArray<f32>(MAX_PARTICLES);
const PT_Y = new StaticArray<f32>(MAX_PARTICLES);
const PT_VX = new StaticArray<f32>(MAX_PARTICLES);
const PT_VY = new StaticArray<f32>(MAX_PARTICLES);
const PT_LIFE = new StaticArray<f32>(MAX_PARTICLES);
const PT_MAX = new StaticArray<f32>(MAX_PARTICLES);
const PT_SIZE = new StaticArray<f32>(MAX_PARTICLES);
const PT_COL = new StaticArray<i32>(MAX_PARTICLES);
const PT_GRAV = new StaticArray<f32>(MAX_PARTICLES);

// Expanding shockwave rings
const RG_ACTIVE = new StaticArray<u8>(MAX_RINGS);
const RG_X = new StaticArray<f32>(MAX_RINGS);
const RG_Y = new StaticArray<f32>(MAX_RINGS);
const RG_T = new StaticArray<f32>(MAX_RINGS);
const RG_DUR = new StaticArray<f32>(MAX_RINGS);
const RG_R0 = new StaticArray<f32>(MAX_RINGS);
const RG_R1 = new StaticArray<f32>(MAX_RINGS);
const RG_COL = new StaticArray<i32>(MAX_RINGS);

// Jumping & flying resource tokens (spawned out of producing hexes!)
const JR_ACTIVE = new StaticArray<u8>(MAX_JUMP_RES);
const JR_RES = new StaticArray<u8>(MAX_JUMP_RES);
const JR_AMT = new StaticArray<u8>(MAX_JUMP_RES);
const JR_SEAT = new StaticArray<u8>(MAX_JUMP_RES);
const JR_T = new StaticArray<f32>(MAX_JUMP_RES);     // negative = staggered launch delay
const JR_SX = new StaticArray<f32>(MAX_JUMP_RES);
const JR_SY = new StaticArray<f32>(MAX_JUMP_RES);
const JR_TX = new StaticArray<f32>(MAX_JUMP_RES);
const JR_TY = new StaticArray<f32>(MAX_JUMP_RES);
const JR_ARRIVED = new StaticArray<u8>(MAX_JUMP_RES);

// Per-hex golden highlight & blocked shake timers
export const HEX_GLOW_T = new StaticArray<f32>(MAX_HEXES);
export const VERT_POP_T = new StaticArray<f32>(MAX_VERTICES);
export const RES_DOCK_BOUNCE = new StaticArray<f32>(NUM_RES);

// Dice tumble & Robber flight states
export let diceRollT: f32 = 0;
export let blockedShakeT: f32 = 0;
export let blockedHexIdx: i32 = NO_OWNER;
export let robberJumpT: f32 = 0;
export let robberFromX: f32 = 0;
export let robberFromY: f32 = 0;
export let robberToX: f32 = 0;
export let robberToY: f32 = 0;

// Center achievement banner
let bannerT: f32 = 0;
let bannerDur: f32 = 1.6;
let bannerKind: i32 = 0;
let bannerActor: i32 = 0;
let bannerCol: i32 = 0xfbbf24;

// Toast / floating event summary
export let shakeT: f32 = 0;
let confettiOn: bool = false;
let confettiTimer: f32 = 0;

const RES_COLORS: StaticArray<i32> = [0x22c55e, 0xf97316, 0xa3e635, 0xfacc15, 0x38bdf8];
const SEAT_COLORS: StaticArray<i32> = [0xef4444, 0x3b82f6, 0xf59e0b, 0x10b981, 0xa855f7, 0x06b6d4];

let rngState: u32 = 0x9e3779b9;

export function fxSeed(s: i32): void {
  rngState = <u32>s | 1;
}

function fxRand(): f32 {
  rngState ^= rngState << 13;
  rngState ^= rngState >>> 17;
  rngState ^= rngState << 5;
  return <f32>(rngState & 0xffff) / 65535.0;
}

export function resetFx(): void {
  for (let i = 0; i < MAX_PARTICLES; i++) PT_ACTIVE[i] = 0;
  for (let i = 0; i < MAX_JUMP_RES; i++) JR_ACTIVE[i] = 0;
  for (let i = 0; i < MAX_RINGS; i++) RG_ACTIVE[i] = 0;
  for (let h = 0; h < MAX_HEXES; h++) HEX_GLOW_T[h] = 0;
  for (let v = 0; v < MAX_VERTICES; v++) VERT_POP_T[v] = 0;
  for (let r = 0; r < NUM_RES; r++) RES_DOCK_BOUNCE[r] = 0;
  diceRollT = 0;
  blockedShakeT = 0;
  blockedHexIdx = NO_OWNER;
  robberJumpT = 0;
  bannerT = 0;
  shakeT = 0;
  confettiOn = false;
}

function spawnParticle(x: f32, y: f32, vx: f32, vy: f32, life: f32, size: f32, col: i32, grav: f32): void {
  for (let i = 0; i < MAX_PARTICLES; i++) {
    if (PT_ACTIVE[i] == 0) {
      PT_ACTIVE[i] = 1;
      PT_X[i] = x;
      PT_Y[i] = y;
      PT_VX[i] = vx;
      PT_VY[i] = vy;
      PT_LIFE[i] = life;
      PT_MAX[i] = life;
      PT_SIZE[i] = size;
      PT_COL[i] = col;
      PT_GRAV[i] = grav;
      return;
    }
  }
}

export function spawnBurst(x: f32, y: f32, count: i32, col: i32, speed: f32): void {
  for (let i = 0; i < count; i++) {
    const ang = fxRand() * 6.28318;
    const sp = speed * (0.4 + fxRand() * 0.8);
    spawnParticle(
      x, y,
      <f32>Math.cos(<f64>ang) * sp,
      <f32>Math.sin(<f64>ang) * sp - 25,
      0.45 + fxRand() * 0.35,
      2.5 + fxRand() * 3.5,
      col,
      160,
    );
  }
}

export function spawnRing(x: f32, y: f32, r0: f32, r1: f32, dur: f32, col: i32): void {
  for (let i = 0; i < MAX_RINGS; i++) {
    if (RG_ACTIVE[i] == 0) {
      RG_ACTIVE[i] = 1;
      RG_X[i] = x;
      RG_Y[i] = y;
      RG_T[i] = 0;
      RG_DUR[i] = dur;
      RG_R0[i] = r0;
      RG_R1[i] = r1;
      RG_COL[i] = col;
      return;
    }
  }
}

export function spawnJumpingResource(
  hexIdx: i32,
  resType: i32,
  amt: i32,
  seat: i32,
  targetX: f32,
  targetY: f32,
  delay: f32,
): void {
  if (hexIdx < 0 || hexIdx >= MAX_HEXES || resType < 0 || resType >= NUM_RES) return;
  for (let i = 0; i < MAX_JUMP_RES; i++) {
    if (JR_ACTIVE[i] == 0) {
      JR_ACTIVE[i] = 1;
      JR_RES[i] = <u8>resType;
      JR_AMT[i] = <u8>amt;
      JR_SEAT[i] = <u8>seat;
      JR_T[i] = -delay;
      JR_SX[i] = HEX_X[hexIdx] + (fxRand() - 0.5) * 18;
      JR_SY[i] = HEX_Y[hexIdx] + (fxRand() - 0.5) * 10;
      JR_TX[i] = targetX;
      JR_TY[i] = targetY;
      JR_ARRIVED[i] = 0;
      HEX_GLOW_T[hexIdx] = 1.15;
      return;
    }
  }
}

export function triggerRobberBlock(hexIdx: i32): void {
  if (hexIdx < 0 || hexIdx >= MAX_HEXES) return;
  blockedHexIdx = hexIdx;
  blockedShakeT = 1.25;
  spawnRing(HEX_X[hexIdx], HEX_Y[hexIdx], 12, 58, 0.7, 0xef4444);
}

export function triggerRobberMove(oldHex: i32, newHex: i32): void {
  if (oldHex >= 0 && oldHex < MAX_HEXES && newHex >= 0 && newHex < MAX_HEXES && oldHex != newHex) {
    robberFromX = HEX_X[oldHex];
    robberFromY = HEX_Y[oldHex];
    robberToX = HEX_X[newHex];
    robberToY = HEX_Y[newHex];
    robberJumpT = 0.45;
  }
  if (newHex >= 0 && newHex < MAX_HEXES) {
    spawnRing(HEX_X[newHex], HEX_Y[newHex], 14, 62, 0.55, 0xef4444);
    spawnBurst(HEX_X[newHex], HEX_Y[newHex], 14, 0xf87171, 130);
  }
  shakeT = 0.22;
  playSound(SND_BOOM, 0);
}

export function triggerEventFx(
  evType: i32,
  actor: i32,
  arg0: i32,
  arg1: i32,
  x: f32,
  y: f32,
  isLocal: bool,
): void {
  if (evType == EV_MAP) {
    confettiOn = false;
    playSound(SND_SHUFFLE, 0);
    return;
  }
  if (evType == EV_ROLL || evType == EV_PRODUCTION) {
    diceRollT = 0.52;
    playSound(SND_SHUFFLE, 0);
    if (evType == EV_PRODUCTION) playSound(SND_FLIP, 0);
    if (arg0 == 7) {
      shakeT = 0.25;
      playSound(SND_BOOM, 0);
    }
    return;
  }
  if (evType == EV_BUILD_ROAD) {
    spawnBurst(x, y, 10, SEAT_COLORS[actor % 6], 110);
    spawnRing(x, y, 8, 36, 0.4, SEAT_COLORS[actor % 6]);
    playSound(SND_LOCK, 0);
    return;
  }
  if (evType == EV_BUILD_SETTLEMENT) {
    if (arg0 >= 0 && arg0 < MAX_VERTICES) VERT_POP_T[arg0] = 0.45;
    spawnBurst(x, y, 16, SEAT_COLORS[actor % 6], 140);
    spawnRing(x, y, 10, 44, 0.45, 0xfef08a);
    playSound(SND_LOCK, 0);
    return;
  }
  if (evType == EV_BUILD_CITY) {
    if (arg0 >= 0 && arg0 < MAX_VERTICES) VERT_POP_T[arg0] = 0.55;
    spawnBurst(x, y, 22, 0xfbbf24, 165);
    spawnRing(x, y, 12, 54, 0.55, 0xfbbf24);
    shakeT = 0.16;
    playSound(SND_PERFECT, 0);
    return;
  }
  if (evType == EV_DEV_BUY) {
    playSound(SND_FLIP, 0);
    return;
  }
  if (evType == EV_DEV_PLAY) {
    bannerKind = 10 + arg0;
    bannerActor = actor;
    bannerT = 1.6;
    bannerDur = 1.6;
    bannerCol = arg0 == DEV_KNIGHT ? 0xf87171 : (arg0 == DEV_MONOPOLY ? 0xc084fc : 0x38bdf8);
    playSound(SND_PERFECT, 0);
    return;
  }
  if (evType == EV_TRADE) {
    playSound(SND_COIN, 1);
    return;
  }
  if (evType == EV_LONGEST_ROAD) {
    bannerKind = 1;
    bannerActor = actor;
    bannerT = 2.0;
    bannerDur = 2.0;
    bannerCol = 0xfbbf24;
    playSound(SND_PERFECT, 0);
    return;
  }
  if (evType == EV_LARGEST_ARMY) {
    bannerKind = 2;
    bannerActor = actor;
    bannerT = 2.0;
    bannerDur = 2.0;
    bannerCol = 0xf87171;
    playSound(SND_PERFECT, 0);
    return;
  }
  if (evType == EV_WIN) {
    confettiOn = true;
    bannerKind = 3;
    bannerActor = actor;
    bannerT = 2.6;
    bannerDur = 2.6;
    bannerCol = 0xfde047;
    if (isLocal) playSound(SND_WIN, 0);
    else playSound(SND_PERFECT, 0);
  }
}

export function updateFx(dtMs: f32, localSeat: i32): void {
  const dt = dtMs * 0.001;
  if (diceRollT > 0) diceRollT = max<f32>(0, diceRollT - dt);
  if (blockedShakeT > 0) blockedShakeT = max<f32>(0, blockedShakeT - dt);
  if (robberJumpT > 0) robberJumpT = max<f32>(0, robberJumpT - dt);
  if (bannerT > 0) bannerT = max<f32>(0, bannerT - dt);
  if (shakeT > 0) shakeT = max<f32>(0, shakeT - dt);

  for (let h = 0; h < MAX_HEXES; h++) {
    if (HEX_GLOW_T[h] > 0) HEX_GLOW_T[h] = max<f32>(0, HEX_GLOW_T[h] - dt);
  }
  for (let v = 0; v < MAX_VERTICES; v++) {
    if (VERT_POP_T[v] > 0) VERT_POP_T[v] = max<f32>(0, VERT_POP_T[v] - dt);
  }
  for (let r = 0; r < NUM_RES; r++) {
    if (RES_DOCK_BOUNCE[r] > 0) RES_DOCK_BOUNCE[r] = max<f32>(0, RES_DOCK_BOUNCE[r] - dt * 2.5);
  }

  for (let i = 0; i < MAX_RINGS; i++) {
    if (RG_ACTIVE[i] == 0) continue;
    RG_T[i] += dt;
    if (RG_T[i] >= RG_DUR[i]) RG_ACTIVE[i] = 0;
  }

  // Update jumping & flying resources
  for (let i = 0; i < MAX_JUMP_RES; i++) {
    if (JR_ACTIVE[i] == 0) continue;
    const prevT = JR_T[i];
    JR_T[i] += dt;
    const t = JR_T[i];
    if (prevT < 0 && t >= 0) {
      // Moment the resource jumps out of its hex
      const r = <i32>JR_RES[i];
      spawnBurst(JR_SX[i], JR_SY[i] - 12, 8, RES_COLORS[r], 95);
      spawnRing(JR_SX[i], JR_SY[i], 10, 44, 0.42, RES_COLORS[r]);
    }
    if (t >= 0.96) {
      const r = <i32>JR_RES[i];
      if (<i32>JR_SEAT[i] == localSeat) {
        RES_DOCK_BOUNCE[r] = 1.0;
        playSound(SND_COIN, 1);
      }
      spawnBurst(JR_TX[i], JR_TY[i], 6, RES_COLORS[r], 70);
      JR_ACTIVE[i] = 0;
    }
  }

  for (let i = 0; i < MAX_PARTICLES; i++) {
    if (PT_ACTIVE[i] == 0) continue;
    PT_LIFE[i] -= dt;
    if (PT_LIFE[i] <= 0) {
      PT_ACTIVE[i] = 0;
      continue;
    }
    PT_VY[i] += PT_GRAV[i] * dt;
    PT_X[i] += PT_VX[i] * dt;
    PT_Y[i] += PT_VY[i] * dt;
  }

  if (confettiOn) {
    confettiTimer -= dt;
    if (confettiTimer <= 0) {
      confettiTimer = 0.06;
      const cols: StaticArray<i32> = [0xfef08a, 0x38bdf8, 0xf87171, 0x4ade80, 0xc084fc];
      const idx = <i32>(rngState % 5);
      spawnParticle(
        220 + fxRand() * 840, -10,
        (fxRand() - 0.5) * 90, 80 + fxRand() * 90,
        2.6, 4 + fxRand() * 3,
        cols[idx], 45,
      );
    }
  }
}

export function renderFxWorld(): void {
  // Shockwave rings over board
  for (let i = 0; i < MAX_RINGS; i++) {
    if (RG_ACTIVE[i] == 0) continue;
    const p = RG_T[i] / RG_DUR[i];
    const rad = RG_R0[i] + (RG_R1[i] - RG_R0[i]) * p;
    setAlpha(1.0 - p);
    strokeEllipse(RG_X[i], RG_Y[i], rad, rad, 3.2 - p * 2.0, RG_COL[i]);
  }
  setAlpha(1.0);
}

export function renderFxOverlay(soloBots: bool): void {
  // Blocked robber warning badge over hex
  if (blockedShakeT > 0 && blockedHexIdx >= 0 && blockedHexIdx < MAX_HEXES) {
    const a = min<f32>(1.0, blockedShakeT * 1.6);
    const hx = HEX_X[blockedHexIdx];
    const hy = HEX_Y[blockedHexIdx] - 32 - (1.25 - blockedShakeT) * 12;
    setAlpha(a);
    fillRound(hx - 62, hy - 14, 124, 24, 12, 0x991b1b);
    strokeRound(hx - 62, hy - 14, 124, 24, 12, 1.5, 0xfca5a5);
    setFont(FONT_BOLD);
    setTextAlign(ALIGN_CENTER);
    text("BỊ CƯỚP CHẶN!", hx, hy + 3, 12, 0xfef2f2);
  }

  // Jumping & flying resource tokens!
  for (let i = 0; i < MAX_JUMP_RES; i++) {
    if (JR_ACTIVE[i] == 0) continue;
    const t = JR_T[i];
    if (t < 0) continue;

    const r = <i32>JR_RES[i];
    const amt = <i32>JR_AMT[i];
    const sx = JR_SX[i];
    const sy = JR_SY[i];
    const tx = JR_TX[i];
    const ty = JR_TY[i];

    let x: f32 = sx;
    let y: f32 = sy;
    let scale: f32 = 1.0;

    if (t < <f32>0.44) {
      // Phase 1: Jump high upward out of the producing hex!
      const p: f32 = t / <f32>0.44;
      const arc: f32 = <f32>Math.sin(<f64>(p * <f32>3.14159265));
      y = sy - arc * 58.0 - p * 18.0;
      scale = p < <f32>0.3 ? (<f32>0.4 + p * <f32>3.2) : (<f32>1.36 - (p - <f32>0.3) * <f32>0.32);
    } else {
      // Phase 2: Smooth Bezier arc from peak into player's resource dock / scoreboard
      const p: f32 = min<f32>(1.0, (t - <f32>0.44) / <f32>0.52);
      const q: f32 = <f32>1.0 - p;
      const peakX: f32 = sx;
      const peakY: f32 = sy - 18.0;
      const ctrlX: f32 = (peakX + tx) * <f32>0.5;
      const ctrlY: f32 = min<f32>(peakY, ty) - 65.0;
      x = q * q * peakX + <f32>2.0 * q * p * ctrlX + p * p * tx;
      y = q * q * peakY + <f32>2.0 * q * p * ctrlY + p * p * ty;
      scale = <f32>1.14 - p * <f32>0.34;
    }

    const sz: f32 = <f32>42.0 * scale;
    setAlpha(1.0);
    setGlow(14, RES_COLORS[r]);
    drawImage(IMG_RES_BASE + r, x - sz * <f32>0.5, y - sz * <f32>0.5, sz, sz);
    setGlow(0, 0);

    // Floating "+1" / "+2" pill badge while jumping out of hex
    if (t < <f32>0.65) {
      setAlpha(min<f32>(1.0, (<f32>0.65 - t) * <f32>3.5));
      const bx: f32 = x + sz * <f32>0.25;
      const by: f32 = y - sz * <f32>0.52;
      fillRound(bx, by, 28, 20, 10, 0x0f172a);
      strokeRound(bx, by, 28, 20, 10, 1.5, RES_COLORS[r]);
      setFont(FONT_BOLD);
      setTextAlign(ALIGN_CENTER);
      tReset();
      tStr("+");
      tNum(amt);
      tDraw(bx + 14.0, by + 14.0, 12, 0xfef08a);
    }
  }

  // Particles & sparkles
  for (let i = 0; i < MAX_PARTICLES; i++) {
    if (PT_ACTIVE[i] == 0) continue;
    const a = max<f32>(0, PT_LIFE[i] / PT_MAX[i]);
    setAlpha(a);
    fillEllipse(PT_X[i], PT_Y[i], PT_SIZE[i], PT_SIZE[i], PT_COL[i]);
  }
  setAlpha(1.0);

  // Achievement / Event Banner
  if (bannerT > 0) {
    const a = min<f32>(1.0, min<f32>(bannerT * 3.0, (bannerDur - bannerT) * 5.0));
    setAlpha(max<f32>(0, a));
    fillRound(422, 82, 380, 46, 23, 0x0f172a);
    strokeRound(422, 82, 380, 46, 23, 2.5, bannerCol);
    setFont(FONT_BOLD);
    setTextAlign(ALIGN_CENTER);
    tReset();
    tName(bannerActor, soloBots);
    if (bannerKind == 1) tStr(" giành Con Đường Dài Nhất! (+2 Đ)");
    else if (bannerKind == 2) tStr(" giành Quân Đội Lớn Nhất! (+2 Đ)");
    else if (bannerKind == 3) tStr(" CHIẾN THẮNG ĐẢO CATAN!");
    else if (bannerKind == 10 + DEV_KNIGHT) tStr(" tung Thẻ Hiệp Sĩ!");
    else if (bannerKind == 10 + DEV_ROAD_BUILDING) tStr(" dùng Mở Đường (+2 đường)!");
    else if (bannerKind == 10 + DEV_YEAR_OF_PLENTY) tStr(" dùng Năm Phong Phú!");
    else if (bannerKind == 10 + DEV_MONOPOLY) tStr(" kích hoạt Độc Quyền!");
    tDraw(612, 111, 15, bannerCol);
    setAlpha(1.0);
  }
}
