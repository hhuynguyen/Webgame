// Visual effects: particles, flying tokens/cards, popups, banners, screen shake. Cosmetic only:
// uses its own local PRNG and never touches game state.
import { COL_GOLD, COL_TEXT, drawCard, drawGem, drawPatron, drawToken, gemColor, shade } from "./draw";
import {
  ALIGN_CENTER, FONT_BOLD, fillEllipse, fillRect, fillRound, setAlpha, setFont, setGlow, setTextAlign,
  strokeEllipse, tDraw, tNum, tReset, tStr,
} from "./host";
import { tName } from "./names";

// ---------- PRNG ----------
let rngState: u32 = 0x9e3779b9;

export function fxSeed(seed: i32): void {
  rngState = <u32>seed ^ 0x9e3779b9;
  if (rngState == 0) rngState = 1;
}

function rnd(): f32 {
  rngState ^= rngState << 13;
  rngState ^= rngState >> 17;
  rngState ^= rngState << 5;
  return <f32>(rngState & 0xffffff) / <f32>16777216.0;
}

function rr(a: f32, b: f32): f32 {
  return a + (b - a) * rnd();
}

// ---------- Particles ----------
const PK_DOT: i32 = 0;
const PK_SPARK: i32 = 1;
const PK_RING: i32 = 2;
const PK_CONFETTI: i32 = 3;

const PN: i32 = 420;
const PX = new StaticArray<f32>(PN);
const PY = new StaticArray<f32>(PN);
const PVX = new StaticArray<f32>(PN);
const PVY = new StaticArray<f32>(PN);
const PLIFE = new StaticArray<f32>(PN);
const PMAX = new StaticArray<f32>(PN);
const PSIZE = new StaticArray<f32>(PN);
const PSPIN = new StaticArray<f32>(PN);
const PCOL = new StaticArray<i32>(PN);
const PKIND = new StaticArray<i32>(PN);
let pNext: i32 = 0;

function spawn(kind: i32, x: f32, y: f32, vx: f32, vy: f32, life: f32, size: f32, color: i32): void {
  const i = pNext;
  pNext = (pNext + 1) % PN;
  PKIND[i] = kind;
  PX[i] = x;
  PY[i] = y;
  PVX[i] = vx;
  PVY[i] = vy;
  PLIFE[i] = life;
  PMAX[i] = life;
  PSIZE[i] = size;
  PSPIN[i] = rr(0, 6.28);
  PCOL[i] = color;
}

export function fxBurst(x: f32, y: f32, color: i32, count: i32, speed: f32): void {
  for (let k = 0; k < count; k++) {
    const a = rr(0, 6.2832);
    const s = rr(speed * 0.3, speed);
    spawn(PK_DOT, x, y, Mathf.cos(a) * s, Mathf.sin(a) * s - speed * 0.2, rr(450, 900), rr(2, 4.5), k % 3 == 0 ? 0xffffff : color);
  }
}

export function fxSparkles(x: f32, y: f32, color: i32, count: i32, spread: f32): void {
  for (let k = 0; k < count; k++) {
    spawn(PK_SPARK, x + rr(-spread, spread), y + rr(-spread, spread), rr(-20, 20), rr(-60, -10), rr(500, 1100), rr(4, 9), k % 2 == 0 ? 0xffffff : color);
  }
}

export function fxRing(x: f32, y: f32, color: i32, radius: f32): void {
  spawn(PK_RING, x, y, 0, 0, 650, radius, color);
}

export function fxConfetti(count: i32): void {
  for (let k = 0; k < count; k++) {
    const c = gemColor(k % 6);
    spawn(PK_CONFETTI, rr(0, 1280), rr(-120, -10), rr(-40, 40), rr(80, 220), rr(2400, 3800), rr(5, 9), c);
  }
}

export function fxFirework(x: f32, y: f32): void {
  const c = gemColor(<i32>(rnd() * 6.0) % 6);
  fxRing(x, y, c, 90);
  for (let k = 0; k < 36; k++) {
    const a: f32 = <f32>k / 36.0 * 6.2832;
    const s = rr(160, 260);
    spawn(PK_DOT, x, y, Mathf.cos(a) * s, Mathf.sin(a) * s, rr(800, 1300), rr(2.5, 4), k % 4 == 0 ? 0xffffff : c);
  }
}

// ---------- Flyers ----------
const FL_TOKEN: i32 = 0;
const FL_CARD: i32 = 1;
const FL_PATRON: i32 = 2;
const FL_TEXT: i32 = 3;

export const POP_POINTS: i32 = 0; // "+N ★"
export const POP_PASS: i32 = 1;
export const POP_TIMEOUT: i32 = 2;
export const POP_GOLD: i32 = 3;
export const POP_RETURN: i32 = 4;

const FN: i32 = 64;
const FKIND = new StaticArray<i32>(FN);
const FARG = new StaticArray<i32>(FN);
const FNUM = new StaticArray<i32>(FN);
const FCOL = new StaticArray<i32>(FN);
const FX0 = new StaticArray<f32>(FN);
const FY0 = new StaticArray<f32>(FN);
const FX1 = new StaticArray<f32>(FN);
const FY1 = new StaticArray<f32>(FN);
const FW0 = new StaticArray<f32>(FN);
const FW1 = new StaticArray<f32>(FN);
const FT = new StaticArray<f32>(FN);
const FDUR = new StaticArray<f32>(FN);
const FON = new StaticArray<bool>(FN);
let fNext: i32 = 0;

function addFlyer(kind: i32, arg: i32, x0: f32, y0: f32, w0: f32, x1: f32, y1: f32, w1: f32, delay: f32, dur: f32): i32 {
  let i = -1;
  for (let k = 0; k < FN; k++) {
    if (!FON[k]) {
      i = k;
      break;
    }
  }
  if (i < 0) {
    i = fNext;
    fNext = (fNext + 1) % FN;
  }
  FKIND[i] = kind;
  FARG[i] = arg;
  FNUM[i] = 0;
  FCOL[i] = 0xffffff;
  FX0[i] = x0;
  FY0[i] = y0;
  FX1[i] = x1;
  FY1[i] = y1;
  FW0[i] = w0;
  FW1[i] = w1;
  FT[i] = -delay;
  FDUR[i] = dur;
  FON[i] = true;
  return i;
}

export function fxFlyToken(c: i32, x0: f32, y0: f32, x1: f32, y1: f32, delay: f32): void {
  addFlyer(FL_TOKEN, c, x0, y0, 26, x1, y1, 16, delay, 560);
}

export function fxFlyCard(id: i32, x0: f32, y0: f32, w0: f32, x1: f32, y1: f32, w1: f32, delay: f32): void {
  addFlyer(FL_CARD, id, x0, y0, w0, x1, y1, w1, delay, 700);
}

export function fxFlyPatron(id: i32, x0: f32, y0: f32, x1: f32, y1: f32): void {
  addFlyer(FL_PATRON, id, x0, y0, 120, x1, y1, 60, 250, 1000);
}

export function fxPopup(kind: i32, num: i32, x: f32, y: f32, color: i32, delay: f32): void {
  const i = addFlyer(FL_TEXT, kind, x, y, 1, x, y - 56, 1, delay, 1400);
  FNUM[i] = num;
  FCOL[i] = color;
}

function ease(t: f32): f32 {
  const u = Mathf.max(0, Mathf.min(1, t));
  return u < 0.5 ? 4 * u * u * u : 1 - Mathf.pow(-2 * u + 2, 3) / 2;
}

// ---------- Banner & shake ----------
export const BN_START: i32 = 1;
export const BN_YOUR_TURN: i32 = 2;
export const BN_PATRON: i32 = 3;
export const BN_FINAL: i32 = 4;
export const BN_WIN: i32 = 5;
export const BN_OVER: i32 = 6;
export const BN_BIG: i32 = 7;

let bannerKind: i32 = 0;
let bannerT: f32 = 0;
let bannerDur: f32 = 0;
let bannerColor: i32 = 0;
let bannerActor: i32 = -1;
let bannerSolo: bool = false;

let shakeAmp: f32 = 0;
let originX: f32 = 0;
let originY: f32 = 0;
let flash: f32 = 0;
let flashColor: i32 = 0xffffff;

export function fxBanner(kind: i32, color: i32, dur: f32, actor: i32, solo: bool): void {
  bannerKind = kind;
  bannerT = 0;
  bannerDur = dur;
  bannerColor = color;
  bannerActor = actor;
  bannerSolo = solo;
}

export function fxShake(amp: f32): void {
  shakeAmp = Mathf.max(shakeAmp, amp);
}

export function fxFlash(color: i32, strength: f32): void {
  flash = Mathf.max(flash, strength);
  flashColor = color;
}

export function fxOriginX(): f32 {
  return originX;
}

export function fxOriginY(): f32 {
  return originY;
}

export function fxBusy(): bool {
  for (let k = 0; k < FN; k++) if (FON[k] && FKIND[k] != FL_TEXT) return true;
  return false;
}

export function fxReset(): void {
  for (let i = 0; i < PN; i++) PLIFE[i] = 0;
  for (let k = 0; k < FN; k++) FON[k] = false;
  bannerKind = 0;
  shakeAmp = 0;
  flash = 0;
}

export function fxUpdate(dt: f32): void {
  const s: f32 = dt / 1000.0;
  for (let i = 0; i < PN; i++) {
    if (PLIFE[i] <= 0) continue;
    PLIFE[i] -= dt;
    const k = PKIND[i];
    if (k == PK_DOT) {
      PVY[i] += 420 * s;
      PVX[i] *= 0.985;
    } else if (k == PK_SPARK) {
      PVY[i] *= 0.96;
    } else if (k == PK_CONFETTI) {
      PVX[i] = Mathf.sin(PLIFE[i] * 0.004 + PSPIN[i]) * 70;
    }
    PX[i] += PVX[i] * s;
    PY[i] += PVY[i] * s;
  }
  for (let i = 0; i < FN; i++) {
    if (!FON[i]) continue;
    const before = FT[i];
    FT[i] += dt;
    if (before < FDUR[i] && FT[i] >= FDUR[i]) {
      // Arrival sparkle
      const kind = FKIND[i];
      if (kind == FL_TOKEN) {
        fxSparkles(FX1[i], FY1[i], gemColor(FARG[i]), 6, 8);
      } else if (kind == FL_CARD) {
        fxBurst(FX1[i], FY1[i], 0xffffff, 14, 160);
        fxRing(FX1[i], FY1[i], COL_GOLD, 40);
      } else if (kind == FL_PATRON) {
        fxBurst(FX1[i], FY1[i], COL_GOLD, 30, 240);
        fxRing(FX1[i], FY1[i], COL_GOLD, 70);
      }
    }
    if (FT[i] >= FDUR[i]) FON[i] = false;
  }
  if (bannerKind != 0) {
    bannerT += dt;
    if (bannerT >= bannerDur) bannerKind = 0;
  }
  shakeAmp = Mathf.max(0, shakeAmp - dt * 0.03);
  if (shakeAmp > 0.1) {
    originX = rr(-shakeAmp, shakeAmp);
    originY = rr(-shakeAmp, shakeAmp);
  } else {
    originX = 0;
    originY = 0;
  }
  flash = Mathf.max(0, flash - dt * 0.0025);
}

function renderParticles(): void {
  for (let i = 0; i < PN; i++) {
    if (PLIFE[i] <= 0) continue;
    const a: f32 = Mathf.max(0, Mathf.min(1, PLIFE[i] / PMAX[i]));
    const k = PKIND[i];
    if (k == PK_RING) {
      const t: f32 = 1 - a;
      setAlpha(a * 0.9);
      strokeEllipse(PX[i], PY[i], PSIZE[i] * (0.2 + t), PSIZE[i] * (0.2 + t), 3 + 5 * a, PCOL[i]);
    } else if (k == PK_SPARK) {
      setAlpha(a);
      const sz: f32 = PSIZE[i] * (0.4 + 0.6 * Mathf.abs(Mathf.sin(PLIFE[i] * 0.012 + PSPIN[i])));
      fillEllipse(PX[i], PY[i], sz, sz * 0.22, PCOL[i]);
      fillEllipse(PX[i], PY[i], sz * 0.22, sz, PCOL[i]);
    } else if (k == PK_CONFETTI) {
      setAlpha(Mathf.min(1, a * 3));
      const w: f32 = PSIZE[i] * Mathf.abs(Mathf.cos(PLIFE[i] * 0.008 + PSPIN[i]));
      fillRect(PX[i] - w * 0.5, PY[i] - PSIZE[i] * 0.3, Mathf.max(1, w), PSIZE[i] * 0.6, PCOL[i]);
    } else {
      setAlpha(a);
      fillEllipse(PX[i], PY[i], PSIZE[i], PSIZE[i], PCOL[i]);
    }
  }
  setAlpha(1);
}

function popupText(kind: i32, num: i32): void {
  tReset();
  if (kind == POP_POINTS) {
    tStr("+");
    tNum(num);
    tStr(" ★");
  } else if (kind == POP_PASS) {
    tStr("Bỏ lượt");
  } else if (kind == POP_TIMEOUT) {
    tStr("Hết giờ!");
  } else if (kind == POP_GOLD) {
    tStr("+1 Vàng");
  } else {
    tStr("-1");
  }
}

function renderFlyers(): void {
  for (let i = 0; i < FN; i++) {
    if (!FON[i] || FT[i] < 0) continue;
    const t: f32 = FT[i] / FDUR[i];
    const kind = FKIND[i];
    if (kind == FL_TEXT) {
      const e: f32 = 1 - (1 - t) * (1 - t);
      const y: f32 = FY0[i] + (FY1[i] - FY0[i]) * e;
      setAlpha(t < 0.7 ? 1 : Mathf.max(0, (1 - t) / 0.3));
      setFont(FONT_BOLD);
      setTextAlign(ALIGN_CENTER);
      setGlow(10, FCOL[i]);
      popupText(FARG[i], FNUM[i]);
      tDraw(FX0[i], y, 26 + 6 * Mathf.sin(Mathf.min(1, t * 4) * 3.1416), FCOL[i] == 0 ? COL_TEXT : shade(FCOL[i], 1.2));
      setGlow(0, 0);
      setAlpha(1);
      continue;
    }
    const e = ease(t);
    const x: f32 = FX0[i] + (FX1[i] - FX0[i]) * e;
    const arc: f32 = Mathf.sin(e * 3.1416) * (kind == FL_TOKEN ? 60 : 90);
    const y: f32 = FY0[i] + (FY1[i] - FY0[i]) * e - arc;
    const w: f32 = FW0[i] + (FW1[i] - FW0[i]) * e;
    if (kind == FL_TOKEN) {
      const c = FARG[i];
      // Trail
      for (let k = 1; k <= 4; k++) {
        const te = ease(Mathf.max(0, t - <f32>k * 0.035));
        const tx: f32 = FX0[i] + (FX1[i] - FX0[i]) * te;
        const ty: f32 = FY0[i] + (FY1[i] - FY0[i]) * te - Mathf.sin(te * 3.1416) * 60;
        setAlpha(0.35 - <f32>k * 0.07);
        fillEllipse(tx, ty, w * 0.6, w * 0.6, gemColor(c));
      }
      setAlpha(1);
      setGlow(14, gemColor(c));
      drawToken(x, y, w, c, 0, false);
      setGlow(0, 0);
    } else if (kind == FL_CARD) {
      const h: f32 = w * 1.35;
      setGlow(18, COL_GOLD);
      drawCard(FARG[i], x - w * 0.5, y - h * 0.5, w, h);
      setGlow(0, 0);
    } else if (kind == FL_PATRON) {
      const h: f32 = w * 0.8;
      setGlow(26, COL_GOLD);
      drawPatron(FARG[i], x - w * 0.5, y - h * 0.5, w, h, false);
      setGlow(0, 0);
    }
  }
}

function bannerTitle(): void {
  tReset();
  if (bannerKind == BN_START) tStr("VÁN MỚI BẮT ĐẦU");
  else if (bannerKind == BN_YOUR_TURN) tStr("LƯỢT CỦA BẠN");
  else if (bannerKind == BN_PATRON) tStr("QUÝ NHÂN GHÉ THĂM!");
  else if (bannerKind == BN_FINAL) tStr("VÒNG CUỐI!");
  else if (bannerKind == BN_WIN) tStr("CHIẾN THẮNG!");
  else if (bannerKind == BN_OVER) tStr("KẾT THÚC VÁN");
  else tStr("THƯƠNG VỤ LỚN!");
}

function bannerSub(): bool {
  tReset();
  if (bannerActor < 0) return false;
  if (bannerKind == BN_PATRON) {
    tStr("Quý nhân chọn ");
    tName(bannerActor, bannerSolo);
    tStr(" (+3 ★)");
    return true;
  }
  if (bannerKind == BN_FINAL) {
    tName(bannerActor, bannerSolo);
    tStr(" đạt 15 ★ — mọi người chơi nốt vòng này");
    return true;
  }
  if (bannerKind == BN_BIG) {
    tName(bannerActor, bannerSolo);
    tStr(" mua thẻ giá trị cao");
    return true;
  }
  if (bannerKind == BN_OVER) {
    tName(bannerActor, bannerSolo);
    tStr(" giành chiến thắng");
    return true;
  }
  return false;
}

function renderBanner(): void {
  if (bannerKind == 0) return;
  const t: f32 = bannerT / bannerDur;
  let a: f32 = 1;
  if (t < 0.12) a = t / 0.12;
  else if (t > 0.8) a = (1 - t) / 0.2;
  const pop: f32 = t < 0.12 ? 0.6 + 0.4 * ease(t / 0.12) : 1;
  const cy: f32 = 320;
  const bh: f32 = 110 * pop;
  setAlpha(a * 0.78);
  fillRect(0, cy - bh * 0.5, 1280, bh, 0x0a0814);
  setAlpha(a);
  fillRect(0, cy - bh * 0.5, 1280, 3, bannerColor);
  fillRect(0, cy + bh * 0.5 - 3, 1280, 3, bannerColor);
  // Light sweep
  const sx: f32 = -200 + 1680 * Mathf.min(1, t * 1.6);
  setAlpha(a * 0.18);
  fillRect(sx, cy - bh * 0.5, 120, bh, 0xffffff);
  setAlpha(a);
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_CENTER);
  setGlow(24, bannerColor);
  bannerTitle();
  tDraw(640, cy + 10 * pop, 54 * pop, 0xffffff);
  setGlow(0, 0);
  if (bannerSub()) {
    setFont(2);
    tDraw(640, cy + 44 * pop, 20 * pop, shade(bannerColor, 1.3));
  }
  setAlpha(1);
}

/** Draws particles and flyers (call inside the shaken origin). */
export function fxRenderWorld(): void {
  renderParticles();
  renderFlyers();
}

/** Draws screen-space overlays: flash and banner. */
export function fxRenderOverlay(): void {
  if (flash > 0.01) {
    setAlpha(flash * 0.35);
    fillRect(0, 0, 1280, 720, flashColor);
    setAlpha(1);
  }
  renderBanner();
}

/** Spinning gem used as a decorative loader / title glyph. */
export function fxTitleGem(x: f32, y: f32, r: f32, time: f32): void {
  const c = (<i32>(time / 900.0)) % 5;
  setGlow(12, gemColor(c));
  drawGem(x, y, r, c);
  setGlow(0, 0);
}

/** A subtle pulsing halo used to highlight clickable things. */
export function fxHalo(x: f32, y: f32, w: f32, h: f32, color: i32, time: f32): void {
  const p: f32 = 0.5 + 0.5 * Mathf.sin(time * 0.006);
  setAlpha(0.25 + 0.35 * p);
  setGlow(12 + 10 * p, color);
  fillRound(x - 3, y - 3, w + 6, h + 6, 12, color);
  setGlow(0, 0);
  setAlpha(1);
}
