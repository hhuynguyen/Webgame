// Shared drawing primitives: palette, gems, tokens, cards, patrons. Used by view.ts and fx.ts.
import { cardColor, cardCost, cardPts, cardTier, isCard, isPatron, patronReq } from "./cards";
import {
  ALIGN_CENTER, ALIGN_LEFT, FONT_BOLD, fillEllipse, fillRect, fillRound, setAlpha, setFont, setGlow,
  setTextAlign, strokeEllipse, strokeRound, tDraw, tNum, tReset, tStr,
} from "./host";
import { COLORS, GOLD, HIDDEN_BASE, PATRON_POINTS } from "./shared";

const GEM_RGB: StaticArray<i32> = [0xe8344e, 0x2f78e8, 0x1db86a, 0xeef3fa, 0x4a4058, 0xf4c430];
const GEM_TEXT: StaticArray<i32> = [0xffffff, 0xffffff, 0xffffff, 0x1a1a2a, 0xffffff, 0x3a2600];
const TIER_BG: StaticArray<i32> = [0x243447, 0x33284d, 0x4a2433];
const TIER_EDGE: StaticArray<i32> = [0x5a7fa8, 0x8e6cc9, 0xd2697f];

export const COL_BG: i32 = 0x120f1c;
export const COL_FELT: i32 = 0x1c1830;
export const COL_PANEL: i32 = 0x221d36;
export const COL_GOLD: i32 = 0xf4c430;
export const COL_TEXT: i32 = 0xf2eefc;
export const COL_DIM: i32 = 0x9c93b8;
export const COL_RED: i32 = 0xff5068;
export const COL_GREEN: i32 = 0x4ee08a;

export function gemColor(c: i32): i32 {
  return c >= 0 && c <= GOLD ? GEM_RGB[c] : 0x888888;
}

export function gemText(c: i32): i32 {
  return c >= 0 && c <= GOLD ? GEM_TEXT[c] : 0xffffff;
}

/** Multiplies each RGB channel by f (f > 1 lightens, clamped). */
export function shade(color: i32, f: f32): i32 {
  const r = <i32>Mathf.min(255, <f32>((color >> 16) & 0xff) * f);
  const g = <i32>Mathf.min(255, <f32>((color >> 8) & 0xff) * f);
  const b = <i32>Mathf.min(255, <f32>(color & 0xff) * f);
  return (r << 16) | (g << 8) | b;
}

/** Linear blend of two colors, t in 0..1. */
export function mix(a: i32, b: i32, t: f32): i32 {
  const u = Mathf.max(0, Mathf.min(1, t));
  const r = <i32>(<f32>((a >> 16) & 0xff) * (1 - u) + <f32>((b >> 16) & 0xff) * u);
  const g = <i32>(<f32>((a >> 8) & 0xff) * (1 - u) + <f32>((b >> 8) & 0xff) * u);
  const bl = <i32>(<f32>(a & 0xff) * (1 - u) + <f32>(b & 0xff) * u);
  return (r << 16) | (g << 8) | bl;
}

export function colorName(c: i32): void {
  if (c == 0) tStr("Hồng ngọc");
  else if (c == 1) tStr("Lam ngọc");
  else if (c == 2) tStr("Lục bảo");
  else if (c == 3) tStr("Kim cương");
  else if (c == 4) tStr("Hắc ngọc");
  else tStr("Vàng");
}

/** A faceted-looking gem: dark rim, body, upper facet, specular glint. */
export function drawGem(cx: f32, cy: f32, r: f32, c: i32): void {
  const col = gemColor(c);
  fillEllipse(cx, cy, r, r, shade(col, 0.55));
  fillEllipse(cx, cy + r * 0.06, r * 0.82, r * 0.8, col);
  setAlpha(0.45);
  fillEllipse(cx, cy - r * 0.28, r * 0.62, r * 0.34, shade(col, 1.5));
  setAlpha(0.85);
  fillEllipse(cx - r * 0.3, cy - r * 0.36, r * 0.18, r * 0.11, 0xffffff);
  setAlpha(1);
}

/** A poker-chip style token with an optional count. */
export function drawToken(cx: f32, cy: f32, r: f32, c: i32, count: i32, showCount: bool): void {
  const col = gemColor(c);
  fillEllipse(cx, cy + r * 0.12, r, r, 0x000000);
  fillEllipse(cx, cy, r, r, shade(col, 0.6));
  strokeEllipse(cx, cy, r * 0.86, r * 0.86, r * 0.12, shade(col, 1.25));
  fillEllipse(cx, cy, r * 0.7, r * 0.7, col);
  drawGem(cx, cy, r * 0.42, c);
  if (showCount) {
    setFont(FONT_BOLD);
    setTextAlign(ALIGN_CENTER);
    fillEllipse(cx + r * 0.72, cy - r * 0.68, r * 0.42, r * 0.42, 0x0d0b16);
    tReset();
    tNum(count);
    tDraw(cx + r * 0.72, cy - r * 0.68 + r * 0.16, r * 0.46, count > 0 ? COL_TEXT : COL_DIM);
  }
}

/** A small colored "bonus card" chip with a number. */
export function drawBonusChip(x: f32, y: f32, w: f32, h: f32, c: i32, n: i32, dim: bool): void {
  const col = gemColor(c);
  if (dim) setAlpha(0.35);
  fillRound(x, y, w, h, 5, shade(col, 0.5));
  fillRound(x + 2, y + 2, w - 4, h - 4, 4, col);
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_CENTER);
  tReset();
  tNum(n);
  tDraw(x + w * 0.5, y + h * 0.5 + h * 0.2, h * 0.55, gemText(c));
  setAlpha(1);
}

export function drawCardBack(tier: i32, x: f32, y: f32, w: f32, h: f32): void {
  const t = tier >= 0 && tier < 3 ? tier : 0;
  fillRound(x, y + 3, w, h, 10, 0x05040a);
  fillRound(x, y, w, h, 10, shade(TIER_BG[t], 0.8));
  strokeRound(x + 5, y + 5, w - 10, h - 10, 7, 2, TIER_EDGE[t]);
  setAlpha(0.35);
  fillEllipse(x + w * 0.5, y + h * 0.5, w * 0.3, w * 0.3, TIER_EDGE[t]);
  setAlpha(1);
  for (let i = 0; i <= t; i++) {
    const px: f32 = x + w * 0.5 + (<f32>i - <f32>t * 0.5) * 14.0;
    fillEllipse(px, y + h * 0.5, 4.5, 4.5, COL_GOLD);
  }
}

/** Full development card. Hidden ids (HIDDEN_BASE + tier) draw as a card back. */
export function drawCard(id: i32, x: f32, y: f32, w: f32, h: f32): void {
  if (id >= HIDDEN_BASE && id < HIDDEN_BASE + 3) {
    drawCardBack(id - HIDDEN_BASE, x, y, w, h);
    return;
  }
  if (!isCard(id)) return;
  const tier = cardTier(id);
  const c = cardColor(id);
  const col = gemColor(c);
  const pts = cardPts(id);
  const rad: f32 = Mathf.max(4, w * 0.09);
  fillRound(x, y + 3, w, h, rad, 0x05040a);
  fillRound(x, y, w, h, rad, TIER_BG[tier]);
  // Big faint gem watermark
  setAlpha(0.16);
  fillEllipse(x + w * 0.62, y + h * 0.6, w * 0.34, w * 0.34, col);
  setAlpha(1);
  // Header band in the bonus color
  const band: f32 = h * 0.27;
  fillRound(x, y, w, band, rad, shade(col, 0.75));
  fillRect(x, y + band - rad, w, rad, shade(col, 0.75));
  setAlpha(0.35);
  fillRect(x, y + band * 0.1, w, band * 0.35, shade(col, 1.4));
  setAlpha(1);
  strokeRound(x + 1, y + 1, w - 2, h - 2, rad, Mathf.max(1, w * 0.02), TIER_EDGE[tier]);
  drawGem(x + w - band * 0.55, y + band * 0.5, band * 0.36, c);
  if (pts > 0) {
    setFont(FONT_BOLD);
    setTextAlign(ALIGN_LEFT);
    setGlow(6, 0x000000);
    tReset();
    tNum(pts);
    tDraw(x + w * 0.09, y + band * 0.8, band * 0.82, 0xffffff);
    setGlow(0, 0);
  }
  // Costs: stacked circles from the bottom-left
  const r: f32 = h * 0.072;
  let k = 0;
  for (let cc = COLORS - 1; cc >= 0; cc--) {
    const n = cardCost(id, cc);
    if (n <= 0) continue;
    const cy: f32 = y + h - r - h * 0.05 - <f32>k * (r * 2.0 + h * 0.025);
    const cx: f32 = x + w * 0.08 + r;
    fillEllipse(cx, cy, r + 1.5, r + 1.5, 0x0a0812);
    fillEllipse(cx, cy, r, r, gemColor(cc));
    setFont(FONT_BOLD);
    setTextAlign(ALIGN_CENTER);
    tReset();
    tNum(n);
    tDraw(cx, cy + r * 0.42, r * 1.25, gemText(cc));
    k++;
  }
  // Tier pips
  for (let i = 0; i <= tier; i++) {
    fillEllipse(x + w - w * 0.1 - <f32>i * w * 0.09, y + h - h * 0.06, w * 0.028, w * 0.028, TIER_EDGE[tier]);
  }
}

/** Patron tile: points, crown, and the bonus requirement chips. */
export function drawPatron(id: i32, x: f32, y: f32, w: f32, h: f32, claimed: bool): void {
  if (!isPatron(id)) return;
  fillRound(x, y + 3, w, h, 12, 0x05040a);
  fillRound(x, y, w, h, 12, claimed ? 0x2a2438 : 0x3b2452);
  strokeRound(x + 1, y + 1, w - 2, h - 2, 12, 2, claimed ? 0x5a5070 : COL_GOLD);
  // Crown
  const cx: f32 = x + w * 0.72;
  const cy: f32 = y + h * 0.3;
  const s: f32 = h * 0.12;
  fillRect(cx - s * 1.3, cy, s * 2.6, s * 0.9, COL_GOLD);
  fillEllipse(cx - s * 1.1, cy - s * 0.3, s * 0.36, s * 0.36, COL_GOLD);
  fillEllipse(cx, cy - s * 0.65, s * 0.42, s * 0.42, COL_GOLD);
  fillEllipse(cx + s * 1.1, cy - s * 0.3, s * 0.36, s * 0.36, COL_GOLD);
  fillEllipse(cx, cy + s * 0.45, s * 0.22, s * 0.22, 0xe8344e);
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_LEFT);
  setGlow(8, COL_GOLD);
  tReset();
  tNum(PATRON_POINTS);
  tDraw(x + w * 0.1, y + h * 0.4, h * 0.32, 0xfff4c8);
  setGlow(0, 0);
  // Requirements
  let k = 0;
  const cw: f32 = w * 0.22;
  const ch: f32 = h * 0.34;
  for (let c = 0; c < COLORS; c++) {
    const n = patronReq(id, c);
    if (n <= 0) continue;
    drawBonusChip(x + w * 0.08 + <f32>k * (cw + w * 0.06), y + h - ch - h * 0.1, cw, ch, c, n, false);
    k++;
  }
  if (claimed) {
    setAlpha(0.55);
    fillRound(x, y, w, h, 12, 0x000000);
    setAlpha(1);
  }
}

/** Miniature card for the side panels (or a card back if hidden). */
export function drawMiniCard(id: i32, x: f32, y: f32, w: f32, h: f32): void {
  if (id >= HIDDEN_BASE && id < HIDDEN_BASE + 3) {
    drawCardBack(id - HIDDEN_BASE, x, y, w, h);
    return;
  }
  if (!isCard(id)) {
    setAlpha(0.25);
    strokeRound(x, y, w, h, 5, 1.5, COL_DIM);
    setAlpha(1);
    return;
  }
  const tier = cardTier(id);
  fillRound(x, y, w, h, 5, TIER_BG[tier]);
  fillRound(x, y, w, h * 0.34, 5, gemColor(cardColor(id)));
  strokeRound(x, y, w, h, 5, 1.5, TIER_EDGE[tier]);
  const pts = cardPts(id);
  if (pts > 0) {
    setFont(FONT_BOLD);
    setTextAlign(ALIGN_CENTER);
    tReset();
    tNum(pts);
    tDraw(x + w * 0.5, y + h * 0.78, h * 0.36, 0xffffff);
  }
}
