// Bot AI. Reads the authoritative model and writes one intent (same wire format as a human's
// message) into BOT_BUF, so the dealer validates bot moves exactly like network moves.
import { cardColor, cardCost, cardPts, isCard, patronReq } from "./cards";
import {
  BANK, MARKET, PATRON_OWNER, PATRONS, RES, RES_N, anyColorInBank, bonus, canAfford, DECK_N,
  modelPatronSlots, reserveValid, shortfall, tok, tokenTotal,
} from "./model";
import {
  COLORS, DECK_SLOT, DOUBLE_MIN, GOLD, MARKET_SLOTS, MAX_RESERVED, MAX_TOKENS, MSG_BUY, MSG_DISCARD,
  MSG_PASS, MSG_RESERVE, MSG_TAKE, NO_CARD, NO_COLOR, NO_SEAT, SRC_RESERVED, TIERS, TOKEN_KINDS,
} from "./shared";

export const BOT_BUF: usize = memory.data(8);
let botLen: i32 = 0;

const NEED = new StaticArray<i32>(COLORS);
const WANT = new StaticArray<f32>(COLORS);
const PICK = new StaticArray<i32>(3);

// Target chosen by chooseTarget()
let tgtCard: i32 = NO_CARD;
let tgtSrc: i32 = 0;
let tgtIdx: i32 = 0;

export function botLenOut(): i32 {
  return botLen;
}

function put(i: i32, v: i32): void {
  store<u8>(BOT_BUF + <usize>i, <u8>v);
}

/** Unclaimed patrons on the table that still need more of `color` from seat p. */
function patronHelp(p: i32, color: i32): i32 {
  let n = 0;
  for (let s = 0; s < modelPatronSlots(); s++) {
    if (PATRON_OWNER[s] != NO_SEAT) continue;
    if (patronReq(PATRONS[s], color) > bonus(p, color)) n++;
  }
  return n;
}

/** How much a card is worth to seat p right now (ignoring its price). */
function cardValue(p: i32, card: i32): f32 {
  const pts = cardPts(card);
  let v: f32 = <f32>pts * 10.0 + 3.0;
  v += <f32>patronHelp(p, cardColor(card)) * 3.0;
  // Early engine: bonuses of colors that market cards ask for are worth more.
  v += WANT[cardColor(card)] * 0.6;
  if (pts == 0 && bonus(p, cardColor(card)) >= 4) v -= 2.0;
  return v;
}

function computeWant(p: i32): void {
  for (let c = 0; c < COLORS; c++) WANT[c] = 0;
  for (let i = 0; i < TIERS * MARKET_SLOTS; i++) {
    const card = MARKET[i];
    if (!isCard(card)) continue;
    const w: f32 = (<f32>cardPts(card) + 1.0) / (<f32>shortfall(p, card) + 1.0);
    for (let c = 0; c < COLORS; c++) {
      const need = cardCost(card, c) - bonus(p, c) - tok(p, c);
      if (need > 0) WANT[c] += w;
    }
  }
}

function considerTarget(p: i32, card: i32, src: i32, idx: i32, best: f32): f32 {
  if (!isCard(card)) return best;
  const miss = max(0, shortfall(p, card) - tok(p, GOLD));
  let score: f32 = (<f32>cardPts(card) * 4.0 + 3.0 + <f32>patronHelp(p, cardColor(card)) * 2.0) / (<f32>miss + 1.0);
  if (src == SRC_RESERVED) score += 1.5;
  if (miss > 7) score *= 0.4;
  if (score > best) {
    tgtCard = card;
    tgtSrc = src;
    tgtIdx = idx;
    return score;
  }
  return best;
}

function chooseTarget(p: i32): void {
  tgtCard = NO_CARD;
  let best: f32 = -1;
  for (let t = 0; t < TIERS; t++) {
    for (let s = 0; s < MARKET_SLOTS; s++) best = considerTarget(p, MARKET[t * MARKET_SLOTS + s], t, s, best);
  }
  for (let i = 0; i < RES_N[p]; i++) best = considerTarget(p, RES[p * MAX_RESERVED + i], SRC_RESERVED, i, best);
  for (let c = 0; c < COLORS; c++) NEED[c] = 0;
  if (tgtCard == NO_CARD) return;
  for (let c = 0; c < COLORS; c++) NEED[c] = max(0, cardCost(tgtCard, c) - bonus(p, c) - tok(p, c));
}

function writeBuy(src: i32, idx: i32): void {
  put(0, MSG_BUY);
  put(1, src);
  put(2, idx);
  botLen = 3;
}

function writeReserve(t: i32, slot: i32): void {
  put(0, MSG_RESERVE);
  put(1, t);
  put(2, slot);
  botLen = 3;
}

function writePass(): void {
  put(0, MSG_PASS);
  botLen = 1;
}

function tryBuy(p: i32): bool {
  let best: f32 = -1;
  let bs = -1;
  let bi = -1;
  for (let t = 0; t < TIERS; t++) {
    for (let s = 0; s < MARKET_SLOTS; s++) {
      const card = MARKET[t * MARKET_SLOTS + s];
      if (!canAfford(p, card)) continue;
      const v = cardValue(p, card);
      if (v > best) {
        best = v;
        bs = t;
        bi = s;
      }
    }
  }
  for (let i = 0; i < RES_N[p]; i++) {
    const card = RES[p * MAX_RESERVED + i];
    if (!canAfford(p, card)) continue;
    const v = cardValue(p, card) + 2.0; // frees a reserve slot
    if (v > best) {
      best = v;
      bs = SRC_RESERVED;
      bi = i;
    }
  }
  if (bs < 0) return false;
  writeBuy(bs, bi);
  return true;
}

/** Reserves the current target if it sits in the market, else the best-looking blind deck. */
function tryReserve(p: i32): bool {
  if (RES_N[p] >= MAX_RESERVED) return false;
  if (tgtCard != NO_CARD && tgtSrc != SRC_RESERVED && reserveValid(p, tgtSrc, tgtIdx)) {
    writeReserve(tgtSrc, tgtIdx);
    return true;
  }
  // Most valuable market card, then any deck.
  let best = -1;
  let bt = -1;
  let bs = -1;
  for (let t = TIERS - 1; t >= 0; t--) {
    for (let s = 0; s < MARKET_SLOTS; s++) {
      const card = MARKET[t * MARKET_SLOTS + s];
      if (!isCard(card)) continue;
      const v = cardPts(card) * 10 - shortfall(p, card);
      if (v > best) {
        best = v;
        bt = t;
        bs = s;
      }
    }
  }
  if (bt >= 0) {
    writeReserve(bt, bs);
    return true;
  }
  for (let t = TIERS - 1; t >= 0; t--) {
    if (DECK_N[t] > 0) {
      writeReserve(t, DECK_SLOT);
      return true;
    }
  }
  return false;
}

function tryTake(p: i32): bool {
  if (!anyColorInBank()) return false;
  const room = MAX_TOKENS - tokenTotal(p);
  // Two of one color when the target only lacks that color.
  let needColors = 0;
  let needOne = -1;
  for (let c = 0; c < COLORS; c++) {
    if (NEED[c] > 0) {
      needColors++;
      needOne = c;
    }
  }
  if (needColors == 1 && NEED[needOne] >= 2 && BANK[needOne] >= DOUBLE_MIN && room >= 2) {
    put(0, MSG_TAKE);
    put(1, 2);
    put(2, needOne);
    put(3, needOne);
    put(4, 0);
    botLen = 5;
    return true;
  }
  const limit = min(3, max(1, room));
  let n = 0;
  for (let k = 0; k < 3; k++) PICK[k] = NO_COLOR;
  while (n < limit) {
    let best: f32 = -1;
    let bc = -1;
    for (let c = 0; c < COLORS; c++) {
      if (BANK[c] <= 0) continue;
      let taken = false;
      for (let k = 0; k < n; k++) if (PICK[k] == c) taken = true;
      if (taken) continue;
      const key: f32 = <f32>NEED[c] * 10.0 + WANT[c] + <f32>BANK[c] * 0.05;
      if (key > best) {
        best = key;
        bc = c;
      }
    }
    if (bc < 0) break;
    // Do not grab useless gems when close to the cap.
    if (n > 0 && room < 3 && NEED[bc] == 0) break;
    PICK[n] = bc;
    n++;
  }
  if (n == 0) return false;
  put(0, MSG_TAKE);
  put(1, n);
  put(2, PICK[0]);
  put(3, n >= 2 ? PICK[1] : 0);
  put(4, n >= 3 ? PICK[2] : 0);
  botLen = 5;
  return true;
}

/** Fills BOT_BUF with seat p's move. `discard` = choose a token to return instead. */
export function botDecide(p: i32, discard: bool): void {
  computeWant(p);
  chooseTarget(p);
  if (discard) {
    let best = -1000;
    let bc = -1;
    for (let c = 0; c < TOKEN_KINDS; c++) {
      const have = tok(p, c);
      if (have <= 0) continue;
      let key = c == GOLD ? -100 + have : have * 4 - (NEED[c] * 10) - <i32>WANT[c];
      if (key > best) {
        best = key;
        bc = c;
      }
    }
    put(0, MSG_DISCARD);
    put(1, max(0, bc));
    botLen = 2;
    return;
  }
  if (tryBuy(p)) return;
  // Snatch a strong target that the bank cannot supply, or when holding too many gems.
  if (tgtCard != NO_CARD && tgtSrc != SRC_RESERVED && RES_N[p] < 2 && BANK[GOLD] > 0) {
    let supply = 0;
    for (let c = 0; c < COLORS; c++) if (NEED[c] > 0 && BANK[c] > 0) supply++;
    const miss = shortfall(p, tgtCard) - tok(p, GOLD);
    if (cardPts(tgtCard) >= 3 && miss <= 3 && supply == 0) {
      if (tryReserve(p)) return;
    }
  }
  if (tokenTotal(p) >= MAX_TOKENS - 1 && RES_N[p] < MAX_RESERVED && BANK[GOLD] > 0) {
    if (tryReserve(p)) return;
  }
  if (tryTake(p)) return;
  if (tryReserve(p)) return;
  writePass();
}

