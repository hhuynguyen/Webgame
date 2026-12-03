// Visual effects: particles, flying coins and cards, banners, floating text, rings, slashes.
// All pools are preallocated; nothing allocates after start-up.
import {
  ALIGN_CENTER, FONT_BOLD, drawImage, drawImageRot, fillEllipse, fillRect, setAlpha, setFont, setGlow,
  setTextAlign, setTextMaxWidth, strokeEllipse, tDraw, tNum, tReset, tStr,
} from "./host";
import { tName } from "./names";
import { IMG_COIN, ROLE_NAMES } from "./shared";

export const W: f32 = 1280;
export const H: f32 = 720;

// ---------- tiny RNG for cosmetic randomness ----------
let rngState: u32 = 0x9e3779b9;
export function fxSeed(seed: i32): void {
  rngState = <u32>seed | 1;
}
export function rnd(): f32 {
  let x = rngState;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rngState = x;
  return <f32>(x >> 8) / <f32>16777216.0;
}
function rndRange(a: f32, b: f32): f32 {
  return a + (b - a) * rnd();
}

// ---------- particles ----------
const P_MAX: i32 = 420;
const px = new StaticArray<f32>(P_MAX);
const py = new StaticArray<f32>(P_MAX);
const pvx = new StaticArray<f32>(P_MAX);
const pvy = new StaticArray<f32>(P_MAX);
const plife = new StaticArray<f32>(P_MAX);
const pmax = new StaticArray<f32>(P_MAX);
const psize = new StaticArray<f32>(P_MAX);
const pgrav = new StaticArray<f32>(P_MAX);
const pcolor = new StaticArray<i32>(P_MAX);
const pkind = new StaticArray<i32>(P_MAX); // 0 spark, 1 confetti, 2 shard
let pNext: i32 = 0;

function spawn(x: f32, y: f32, vx: f32, vy: f32, life: f32, size: f32, grav: f32, color: i32, kind: i32): void {
  const i = pNext;
  pNext = (pNext + 1) % P_MAX;
  px[i] = x;
  py[i] = y;
  pvx[i] = vx;
  pvy[i] = vy;
  plife[i] = life;
  pmax[i] = life;
  psize[i] = size;
  pgrav[i] = grav;
  pcolor[i] = color;
  pkind[i] = kind;
}

export function burst(x: f32, y: f32, n: i32, color: i32, speed: f32, size: f32): void {
  for (let i = 0; i < n; i++) {
    const a = rnd() * Mathf.PI * 2;
    const s = speed * (0.3 + rnd() * 0.7);
    spawn(x, y, Mathf.cos(a) * s, Mathf.sin(a) * s, rndRange(400, 900), size * rndRange(0.5, 1.2), 0.0006, color, 0);
  }
}

/** Card breaking into falling shards. */
export function shatter(x: f32, y: f32, w: f32, h: f32, color: i32): void {
  for (let i = 0; i < 46; i++) {
    const sx = x + rnd() * w;
    const sy = y + rnd() * h;
    const dx = (sx - (x + w / 2)) * 0.004;
    spawn(sx, sy, dx + rndRange(-0.08, 0.08), rndRange(-0.35, 0.05), rndRange(700, 1300), rndRange(5, 13), 0.0011, i % 3 == 0 ? 0xffffff : color, 2);
  }
}

const CONFETTI_COLORS: StaticArray<i32> = [0xfbbf24, 0xf472b6, 0x60a5fa, 0x34d399, 0xf87171, 0xc084fc];

export function confetti(n: i32): void {
  const colors = CONFETTI_COLORS;
  for (let i = 0; i < n; i++) {
    spawn(rnd() * W, -10 - rnd() * 200, rndRange(-0.08, 0.08), rndRange(0.05, 0.25), rndRange(2200, 3600), rndRange(6, 11), 0.00015, colors[i % 6], 1);
  }
}

// ---------- flying coins ----------
const C_MAX: i32 = 40;
const cx0 = new StaticArray<f32>(C_MAX);
const cy0 = new StaticArray<f32>(C_MAX);
const cx1 = new StaticArray<f32>(C_MAX);
const cy1 = new StaticArray<f32>(C_MAX);
const ct = new StaticArray<f32>(C_MAX);
const cActive = new StaticArray<bool>(C_MAX);
const C_DURATION: f32 = 650;
let cNext: i32 = 0;

export function flyCoin(x0: f32, y0: f32, x1: f32, y1: f32, delay: f32): void {
  const i = cNext;
  cNext = (cNext + 1) % C_MAX;
  cx0[i] = x0 + rndRange(-10, 10);
  cy0[i] = y0 + rndRange(-6, 6);
  cx1[i] = x1 + rndRange(-8, 8);
  cy1[i] = y1 + rndRange(-6, 6);
  ct[i] = -delay;
  cActive[i] = true;
}

// ---------- flying cards ----------
const K_MAX: i32 = 16;
const kx0 = new StaticArray<f32>(K_MAX);
const ky0 = new StaticArray<f32>(K_MAX);
const kx1 = new StaticArray<f32>(K_MAX);
const ky1 = new StaticArray<f32>(K_MAX);
const kt = new StaticArray<f32>(K_MAX);
const kw = new StaticArray<f32>(K_MAX);
const kh = new StaticArray<f32>(K_MAX);
const kimg = new StaticArray<i32>(K_MAX);
const kActive = new StaticArray<bool>(K_MAX);
const K_DURATION: f32 = 520;
let kNext: i32 = 0;

export function flyCard(x0: f32, y0: f32, x1: f32, y1: f32, w: f32, h: f32, img: i32, delay: f32): void {
  const i = kNext;
  kNext = (kNext + 1) % K_MAX;
  kx0[i] = x0;
  ky0[i] = y0;
  kx1[i] = x1;
  ky1[i] = y1;
  kw[i] = w;
  kh[i] = h;
  kimg[i] = img;
  kt[i] = -delay;
  kActive[i] = true;
}

// ---------- floating text ("+3", "CHẶN!") ----------
const T_MAX: i32 = 16;
const tStrPtr = new StaticArray<usize>(T_MAX);
const tAmount = new StaticArray<i32>(T_MAX);
const tx = new StaticArray<f32>(T_MAX);
const ty = new StaticArray<f32>(T_MAX);
const tLife = new StaticArray<f32>(T_MAX);
const tColor = new StaticArray<i32>(T_MAX);
const tSize = new StaticArray<f32>(T_MAX);
const T_DURATION: f32 = 1500;
const NO_AMOUNT: i32 = -100000;
let tNext: i32 = 0;

/** Floats `s` (a literal) followed by a signed amount, if given, upward from (x, y). */
export function floatText(s: string, amount: i32, x: f32, y: f32, color: i32, size: f32): void {
  const i = tNext;
  tNext = (tNext + 1) % T_MAX;
  tStrPtr[i] = changetype<usize>(s);
  tAmount[i] = amount;
  tx[i] = x;
  ty[i] = y;
  tLife[i] = T_DURATION;
  tColor[i] = color;
  tSize[i] = size;
}
export function floatAmount(amount: i32, x: f32, y: f32, color: i32): void {
  floatText("", amount, x, y, color, 26);
}

// ---------- banner (one at a time) ----------
let bTitle: usize = 0;
let bPlayer: i32 = -1;
let bSuffix: usize = 0;
let bRole: i32 = 0;
let bColor: i32 = 0xffffff;
let bLife: f32 = 0;
let bMax: f32 = 1;

/** Big center title; the subtitle reads "<player name><suffix><role name>". */
export function banner(title: string, player: i32, suffix: string, role: i32, color: i32, ms: f32): void {
  bRole = role;
  bTitle = changetype<usize>(title);
  bPlayer = player;
  bSuffix = changetype<usize>(suffix);
  bColor = color;
  bLife = ms;
  bMax = ms;
}

// ---------- rings, slashes, shake, flash ----------
const R_MAX: i32 = 8;
const rx = new StaticArray<f32>(R_MAX);
const ry = new StaticArray<f32>(R_MAX);
const rLife = new StaticArray<f32>(R_MAX);
const rMaxLife = new StaticArray<f32>(R_MAX);
const rRadius = new StaticArray<f32>(R_MAX);
const rColor = new StaticArray<i32>(R_MAX);
let rNext: i32 = 0;

export function ring(x: f32, y: f32, radius: f32, color: i32, ms: f32): void {
  const i = rNext;
  rNext = (rNext + 1) % R_MAX;
  rx[i] = x;
  ry[i] = y;
  rRadius[i] = radius;
  rColor[i] = color;
  rLife[i] = ms;
  rMaxLife[i] = ms;
}

const S_MAX: i32 = 4;
const sx = new StaticArray<f32>(S_MAX);
const sy = new StaticArray<f32>(S_MAX);
const sLife = new StaticArray<f32>(S_MAX);
const S_DURATION: f32 = 700;
let sNext: i32 = 0;

export function slash(x: f32, y: f32): void {
  const i = sNext;
  sNext = (sNext + 1) % S_MAX;
  sx[i] = x;
  sy[i] = y;
  sLife[i] = S_DURATION;
}

let shakeAmount: f32 = 0;
let flashColor: i32 = 0;
let flashAlpha: f32 = 0;

export function shake(amount: f32): void {
  shakeAmount = max(shakeAmount, amount);
}
export function flash(color: i32, alpha: f32): void {
  flashColor = color;
  flashAlpha = alpha;
}
export function shakeX(): f32 {
  return shakeAmount > 0.3 ? rndRange(-shakeAmount, shakeAmount) : 0;
}
export function shakeY(): f32 {
  return shakeAmount > 0.3 ? rndRange(-shakeAmount, shakeAmount) : 0;
}

export function fxClear(): void {
  for (let i = 0; i < P_MAX; i++) plife[i] = 0;
  for (let i = 0; i < C_MAX; i++) cActive[i] = false;
  for (let i = 0; i < K_MAX; i++) kActive[i] = false;
  for (let i = 0; i < T_MAX; i++) tLife[i] = 0;
  for (let i = 0; i < R_MAX; i++) rLife[i] = 0;
  for (let i = 0; i < S_MAX; i++) sLife[i] = 0;
  bLife = 0;
  shakeAmount = 0;
  flashAlpha = 0;
}

// ---------- update ----------

export function fxUpdate(dt: f32): void {
  for (let i = 0; i < P_MAX; i++) {
    if (plife[i] <= 0) continue;
    plife[i] -= dt;
    pvy[i] += pgrav[i] * dt;
    px[i] += pvx[i] * dt;
    py[i] += pvy[i] * dt;
  }
  for (let i = 0; i < C_MAX; i++) {
    if (!cActive[i]) continue;
    ct[i] += dt;
    if (ct[i] >= C_DURATION) {
      cActive[i] = false;
      burst(cx1[i], cy1[i], 6, 0xfde68a, 0.18, 3);
    }
  }
  for (let i = 0; i < K_MAX; i++) {
    if (!kActive[i]) continue;
    kt[i] += dt;
    if (kt[i] >= K_DURATION) kActive[i] = false;
  }
  for (let i = 0; i < T_MAX; i++) if (tLife[i] > 0) tLife[i] -= dt;
  for (let i = 0; i < R_MAX; i++) if (rLife[i] > 0) rLife[i] -= dt;
  for (let i = 0; i < S_MAX; i++) if (sLife[i] > 0) sLife[i] -= dt;
  if (bLife > 0) bLife -= dt;
  shakeAmount *= Mathf.pow(0.992, dt);
  flashAlpha = max<f32>(0, flashAlpha - dt * 0.0012);
}

function ease(t: f32): f32 {
  return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) * (-2 * t + 2) / 2;
}

// ---------- render ----------

/** Effects that sit on the table, under the HUD and modals. */
export function fxRenderWorld(): void {
  // Shockwave rings.
  for (let i = 0; i < R_MAX; i++) {
    if (rLife[i] <= 0) continue;
    const k: f32 = 1 - rLife[i] / rMaxLife[i];
    setAlpha(1 - k);
    const r = rRadius[i] * (0.15 + k);
    strokeEllipse(rx[i], ry[i], r, r * 0.72, 10 * (1 - k) + 2, rColor[i]);
  }
  setAlpha(1);

  // Assassin slash: three red claw lines sweeping across the target.
  for (let i = 0; i < S_MAX; i++) {
    if (sLife[i] <= 0) continue;
    const k: f32 = 1 - sLife[i] / S_DURATION;
    const grow = min<f32>(1, k * 4);
    setAlpha(min<f32>(1, (1 - k) * 2));
    setGlow(24, 0xff0000);
    for (let j = 0; j < 3; j++) {
      const off = <f32>(j - 1) * 26;
      const len: f32 = 190 * grow;
      for (let s = 0; s < 14; s++) {
        const f = <f32>s / 14;
        if (f > grow) break;
        const thick: f32 = 7 * Mathf.sin(f * Mathf.PI) + 1;
        fillRect(sx[i] - 95 + off + f * len * 0.9, sy[i] - 80 + f * 160 * grow - off * 0.3, thick, thick, 0xff3b3b);
      }
    }
    setGlow(0, 0);
  }
  setAlpha(1);

  // Flying cards.
  for (let i = 0; i < K_MAX; i++) {
    if (!kActive[i] || kt[i] < 0) continue;
    const k = ease(min<f32>(1, kt[i] / K_DURATION));
    const x = kx0[i] + (kx1[i] - kx0[i]) * k;
    const y = ky0[i] + (ky1[i] - ky0[i]) * k - Mathf.sin(k * Mathf.PI) * 40;
    drawImageRot(kimg[i], x, y, kw[i], kh[i], (1 - k) * 0.6);
  }

  // Flying coins: an arc with a spin (width squash).
  for (let i = 0; i < C_MAX; i++) {
    if (!cActive[i] || ct[i] < 0) continue;
    const k = ease(min<f32>(1, ct[i] / C_DURATION));
    const x = cx0[i] + (cx1[i] - cx0[i]) * k;
    const y = cy0[i] + (cy1[i] - cy0[i]) * k - Mathf.sin(k * Mathf.PI) * 90;
    const spin = Mathf.abs(Mathf.cos(ct[i] * 0.02));
    const size: f32 = 34;
    setGlow(12, 0xfbbf24);
    drawImage(IMG_COIN, x - size * spin * 0.5, y - size * 0.5, size * max<f32>(spin, 0.15), size);
    setGlow(0, 0);
  }

  // Particles.
  for (let i = 0; i < P_MAX; i++) {
    if (plife[i] <= 0) continue;
    const a = plife[i] / pmax[i];
    setAlpha(min<f32>(1, a * 1.5));
    const s = psize[i];
    if (pkind[i] == 1) {
      const wob = Mathf.abs(Mathf.sin(plife[i] * 0.01 + <f32>i));
      fillRect(px[i], py[i], s * wob + 1, s * 0.6, pcolor[i]);
    } else if (pkind[i] == 2) {
      fillRect(px[i], py[i], s, s * 0.7, pcolor[i]);
    } else {
      fillRect(px[i] - s / 2, py[i] - s / 2, s, s, pcolor[i]);
    }
  }
  setAlpha(1);
}

/** Texts, banner and the full-screen flash, drawn above everything. */
export function fxRenderOverlay(): void {
  setTextAlign(ALIGN_CENTER);
  setFont(FONT_BOLD);
  for (let i = 0; i < T_MAX; i++) {
    if (tLife[i] <= 0) continue;
    const k: f32 = 1 - tLife[i] / T_DURATION;
    setAlpha(min<f32>(1, (1 - k) * 2.5));
    setGlow(10, 0x000000);
    tReset();
    tStr(changetype<string>(tStrPtr[i]));
    if (tAmount[i] != NO_AMOUNT) {
      if (tAmount[i] > 0) tStr("+");
      tNum(tAmount[i]);
    }
    tDraw(tx[i], ty[i] - k * 50, tSize[i], tColor[i]);
  }
  setGlow(0, 0);
  setAlpha(1);

  if (bLife > 0) {
    const age = bMax - bLife;
    const inK = min<f32>(1, age / 180);
    const outK = min<f32>(1, bLife / 300);
    const a = min(inK, outK);
    setAlpha(a * 0.75);
    fillRect(0, H / 2 - 78, W, 150, 0x05060a);
    setAlpha(a);
    fillRect(0, H / 2 - 78, W, 3, bColor);
    fillRect(0, H / 2 + 69, W, 3, bColor);
    const scale: f32 = 1 + (1 - inK) * 0.6;
    setGlow(30, bColor);
    setTextMaxWidth(W - 80);
    tReset();
    tStr(changetype<string>(bTitle));
    tDraw(W / 2, H / 2 + 18, 64 * scale, bColor);
    setGlow(0, 0);
    if (bPlayer >= 0 || changetype<string>(bSuffix).length > 0) {
      setFont(2);
      tReset();
      if (bPlayer >= 0) tName(bPlayer);
      tStr(changetype<string>(bSuffix));
      if (bRole > 0) tStr(ROLE_NAMES[bRole]);
      tDraw(W / 2, H / 2 + 54, 22, 0xe5e7eb);
      setFont(FONT_BOLD);
    }
    setTextMaxWidth(0);
    setAlpha(1);
  }

  if (flashAlpha > 0) {
    setAlpha(flashAlpha);
    fillRect(-20, -20, W + 40, H + 40, flashColor);
    setAlpha(1);
  }
}

export function fillCircle(x: f32, y: f32, r: f32, color: i32): void {
  fillEllipse(x, y, r, r, color);
}
