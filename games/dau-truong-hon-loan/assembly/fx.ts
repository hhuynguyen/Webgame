// Cosmetic effects: particle pool, floating numbers, rings, screen shake. Purely local, never networked.
import { fillEllipse, strokeEllipse, setAlpha, setGlow, setTextAlign, setFont, tReset, tNum, tChar, tDraw, ALIGN_CENTER, FONT_BOLD } from "./host";

const PCAP: i32 = 320;
const pxX = new StaticArray<f32>(PCAP);
const pxY = new StaticArray<f32>(PCAP);
const pxVX = new StaticArray<f32>(PCAP);
const pxVY = new StaticArray<f32>(PCAP);
const pxLife = new StaticArray<f32>(PCAP);
const pxMax = new StaticArray<f32>(PCAP);
const pxSize = new StaticArray<f32>(PCAP);
const pxColor = new StaticArray<i32>(PCAP);
let pxNext: i32 = 0;

const NCAP: i32 = 48;
const nX = new StaticArray<f32>(NCAP);
const nY = new StaticArray<f32>(NCAP);
const nVal = new StaticArray<i32>(NCAP);
const nColor = new StaticArray<i32>(NCAP);
const nLife = new StaticArray<f32>(NCAP);
let nNext: i32 = 0;

const RCAP: i32 = 24;
const rX = new StaticArray<f32>(RCAP);
const rY = new StaticArray<f32>(RCAP);
const rR = new StaticArray<f32>(RCAP);
const rLife = new StaticArray<f32>(RCAP);
const rColor = new StaticArray<i32>(RCAP);
let rNext: i32 = 0;

let shakeAmt: f32 = 0;
export let shakeX: f32 = 0;
export let shakeY: f32 = 0;
let fxSeed: u32 = 12345;

function frand(): f32 {
  fxSeed ^= fxSeed << 13;
  fxSeed ^= fxSeed >> 17;
  fxSeed ^= fxSeed << 5;
  return <f32>(fxSeed >> 8) / <f32>16777216.0;
}

/** Removes every effect. */
export function fxClear(): void {
  for (let i = 0; i < PCAP; i++) pxLife[i] = 0;
  for (let i = 0; i < NCAP; i++) nLife[i] = 0;
  for (let i = 0; i < RCAP; i++) rLife[i] = 0;
  shakeAmt = 0;
}

/** Radial particle burst. */
export function burst(x: f32, y: f32, color: i32, count: i32, speed: f32, size: f32): void {
  for (let k = 0; k < count; k++) {
    const i = pxNext;
    pxNext = (pxNext + 1) % PCAP;
    const a = frand() * Mathf.PI * 2;
    const s = speed * (<f32>0.3 + frand() * 0.7);
    pxX[i] = x;
    pxY[i] = y;
    pxVX[i] = Mathf.cos(a) * s;
    pxVY[i] = Mathf.sin(a) * s;
    pxMax[i] = <f32>300 + frand() * 400;
    pxLife[i] = pxMax[i];
    pxSize[i] = size * (<f32>0.6 + frand() * 0.6);
    pxColor[i] = color;
  }
}

/** Expanding ring. */
export function ring(x: f32, y: f32, r: f32, color: i32): void {
  const i = rNext;
  rNext = (rNext + 1) % RCAP;
  rX[i] = x;
  rY[i] = y;
  rR[i] = r;
  rLife[i] = 450;
  rColor[i] = color;
}

/** Floating damage / heal number. */
export function floatNum(x: f32, y: f32, val: i32, color: i32): void {
  const i = nNext;
  nNext = (nNext + 1) % NCAP;
  nX[i] = x + (frand() - 0.5) * 20;
  nY[i] = y;
  nVal[i] = val;
  nColor[i] = color;
  nLife[i] = 900;
}

export function shake(amount: f32): void {
  if (amount > shakeAmt) shakeAmt = amount;
}

export function fxUpdate(dt: f32): void {
  const s = dt / <f32>1000;
  for (let i = 0; i < PCAP; i++) {
    if (pxLife[i] <= 0) continue;
    pxLife[i] -= dt;
    pxX[i] += pxVX[i] * s;
    pxY[i] += pxVY[i] * s;
    pxVX[i] *= 0.94;
    pxVY[i] *= 0.94;
  }
  for (let i = 0; i < NCAP; i++) {
    if (nLife[i] <= 0) continue;
    nLife[i] -= dt;
    nY[i] -= <f32>40 * s;
  }
  for (let i = 0; i < RCAP; i++) if (rLife[i] > 0) rLife[i] -= dt;
  if (shakeAmt > 0) {
    shakeAmt -= dt * 0.03;
    if (shakeAmt < 0) shakeAmt = 0;
    shakeX = (frand() - 0.5) * shakeAmt * 2;
    shakeY = (frand() - 0.5) * shakeAmt * 2;
  } else {
    shakeX = 0;
    shakeY = 0;
  }
}

/** Draws world-space effects with camera offset camX. */
export function fxRender(camX: f32): void {
  for (let i = 0; i < RCAP; i++) {
    if (rLife[i] <= 0) continue;
    const k = rLife[i] / <f32>450;
    setAlpha(k * 0.8);
    const r = rR[i] * (<f32>1.15 - k * 0.15);
    strokeEllipse(rX[i] - camX, rY[i], r, r * 0.75, 3, rColor[i]);
  }
  setGlow(8, 0xffffff);
  for (let i = 0; i < PCAP; i++) {
    if (pxLife[i] <= 0) continue;
    const x = pxX[i] - camX;
    if (x < -20 || x > 1300) continue;
    const k = pxLife[i] / pxMax[i];
    setAlpha(k);
    const sz = pxSize[i] * (<f32>0.4 + k * 0.6);
    fillEllipse(x, pxY[i], sz, sz, pxColor[i]);
  }
  setGlow(0, 0);
  setTextAlign(ALIGN_CENTER);
  setFont(FONT_BOLD);
  for (let i = 0; i < NCAP; i++) {
    if (nLife[i] <= 0) continue;
    const k = nLife[i] / <f32>900;
    setAlpha(k < 0.3 ? k / 0.3 : <f32>1);
    tReset();
    if (nVal[i] > 0) tChar(43);
    tNum(nVal[i] < 0 ? -nVal[i] : nVal[i]);
    tDraw(nX[i] - camX + 1, nY[i] + 1, 17, 0x000000);
    tDraw(nX[i] - camX, nY[i], 17, nColor[i]);
  }
  setAlpha(1);
}
