// Authoritative game model (seat 0 only): bank, market, decks, patrons and every seat's holdings.
// Pure rule checks + mutations; networking and turn flow live in dealer.ts, AI in bot.ts.
import { cardColor, cardCost, cardPts, cardsInit, cardTier, isCard, patronReq, TIER_SIZE, TIER_START, tierValid } from "./cards";
import { randU32 } from "./host";
import {
  COLORS, DECK_CAP, DECK_SLOT, DOUBLE_MIN, GOLD, GOLD_SUPPLY, MARKET_SLOTS, MAX_PATRONS, MAX_PLAYERS,
  MAX_RESERVED, NO_CARD, NO_SEAT, PATRON_COUNT, PATRON_POINTS, SRC_RESERVED, TIERS, TOKEN_KINDS,
} from "./shared";

export const BANK = new StaticArray<i32>(TOKEN_KINDS);
export const TOK = new StaticArray<i32>(MAX_PLAYERS * TOKEN_KINDS);
export const BONUS = new StaticArray<i32>(MAX_PLAYERS * COLORS);
export const POINTS = new StaticArray<i32>(MAX_PLAYERS);
export const CARDS_N = new StaticArray<i32>(MAX_PLAYERS);
export const PAT_N = new StaticArray<i32>(MAX_PLAYERS);
export const RES = new StaticArray<i32>(MAX_PLAYERS * MAX_RESERVED);
export const RES_BLIND = new StaticArray<i32>(MAX_PLAYERS * MAX_RESERVED);
export const RES_N = new StaticArray<i32>(MAX_PLAYERS);
export const MARKET = new StaticArray<i32>(TIERS * MARKET_SLOTS);
export const DECK = new StaticArray<i32>(TIERS * DECK_CAP);
export const DECK_N = new StaticArray<i32>(TIERS);
export const PATRONS = new StaticArray<i32>(MAX_PATRONS);
export const PATRON_OWNER = new StaticArray<i32>(MAX_PATRONS);
const PATRON_POOL = new StaticArray<i32>(PATRON_COUNT);

let seats: i32 = 2;
let patronSlots: i32 = 3;
let lastGold: bool = false;

export function modelSeats(): i32 {
  return seats;
}

export function modelPatronSlots(): i32 {
  return patronSlots;
}

/** True if the last applyReserve handed out a gold token. */
export function modelLastGold(): bool {
  return lastGold;
}

function randBelow(n: i32): i32 {
  return <i32>(<u32>randU32() % <u32>n);
}

export function tokensPerColor(n: i32): i32 {
  if (n <= 2) return 4;
  if (n == 3) return 5;
  return 7;
}

/** New game for `n` seats. `shuffle` = false keeps the decks in id order (tests). */
export function modelReset(n: i32, shuffle: bool): void {
  cardsInit();
  seats = max(2, min(MAX_PLAYERS, n));
  const per = tokensPerColor(seats);
  for (let c = 0; c < COLORS; c++) BANK[c] = per;
  BANK[GOLD] = GOLD_SUPPLY;
  for (let i = 0; i < MAX_PLAYERS * TOKEN_KINDS; i++) TOK[i] = 0;
  for (let i = 0; i < MAX_PLAYERS * COLORS; i++) BONUS[i] = 0;
  for (let p = 0; p < MAX_PLAYERS; p++) {
    POINTS[p] = 0;
    CARDS_N[p] = 0;
    PAT_N[p] = 0;
    RES_N[p] = 0;
  }
  for (let i = 0; i < MAX_PLAYERS * MAX_RESERVED; i++) {
    RES[i] = NO_CARD;
    RES_BLIND[i] = 0;
  }
  for (let t = 0; t < TIERS; t++) {
    const size = TIER_SIZE[t];
    const base = t * DECK_CAP;
    for (let i = 0; i < size; i++) DECK[base + i] = TIER_START[t] + i;
    if (shuffle) {
      for (let i = size - 1; i > 0; i--) {
        const j = randBelow(i + 1);
        const tmp = DECK[base + i];
        DECK[base + i] = DECK[base + j];
        DECK[base + j] = tmp;
      }
    }
    DECK_N[t] = size;
    for (let s = 0; s < MARKET_SLOTS; s++) MARKET[t * MARKET_SLOTS + s] = drawFromDeck(t);
  }
  for (let i = 0; i < PATRON_COUNT; i++) PATRON_POOL[i] = i;
  if (shuffle) {
    for (let i = PATRON_COUNT - 1; i > 0; i--) {
      const j = randBelow(i + 1);
      const tmp = PATRON_POOL[i];
      PATRON_POOL[i] = PATRON_POOL[j];
      PATRON_POOL[j] = tmp;
    }
  }
  patronSlots = min(MAX_PATRONS, seats + 1);
  for (let i = 0; i < MAX_PATRONS; i++) {
    PATRONS[i] = i < patronSlots ? PATRON_POOL[i] : NO_CARD;
    PATRON_OWNER[i] = NO_SEAT;
  }
}

/** Draws the top card of a tier's deck, or NO_CARD when it is empty. */
export function drawFromDeck(t: i32): i32 {
  if (!tierValid(t) || DECK_N[t] <= 0) return NO_CARD;
  DECK_N[t] = DECK_N[t] - 1;
  return DECK[t * DECK_CAP + DECK_N[t]];
}

export function seatValid(p: i32): bool {
  return p >= 0 && p < seats;
}

export function tok(p: i32, c: i32): i32 {
  return TOK[p * TOKEN_KINDS + c];
}

export function bonus(p: i32, c: i32): i32 {
  return BONUS[p * COLORS + c];
}

export function tokenTotal(p: i32): i32 {
  let n = 0;
  for (let c = 0; c < TOKEN_KINDS; c++) n += TOK[p * TOKEN_KINDS + c];
  return n;
}

export function marketCard(t: i32, s: i32): i32 {
  if (!tierValid(t) || s < 0 || s >= MARKET_SLOTS) return NO_CARD;
  return MARKET[t * MARKET_SLOTS + s];
}

export function reservedCard(p: i32, i: i32): i32 {
  if (!seatValid(p) || i < 0 || i >= RES_N[p]) return NO_CARD;
  return RES[p * MAX_RESERVED + i];
}

/** Colored tokens still missing to buy `card` after bonuses (gold not counted). */
export function shortfall(p: i32, card: i32): i32 {
  let miss = 0;
  for (let c = 0; c < COLORS; c++) {
    const need = cardCost(card, c) - bonus(p, c);
    if (need > 0) {
      const have = tok(p, c);
      if (need > have) miss += need - have;
    }
  }
  return miss;
}

export function canAfford(p: i32, card: i32): bool {
  return isCard(card) && shortfall(p, card) <= tok(p, GOLD);
}

// ---------- Take gems ----------

export function takeValid(n: i32, c0: i32, c1: i32, c2: i32): bool {
  if (n < 1 || n > 3) return false;
  if (n == 2 && c0 == c1) return c0 >= 0 && c0 < COLORS && BANK[c0] >= DOUBLE_MIN;
  if (c0 < 0 || c0 >= COLORS || BANK[c0] < 1) return false;
  if (n >= 2) {
    if (c1 < 0 || c1 >= COLORS || c1 == c0 || BANK[c1] < 1) return false;
  }
  if (n == 3) {
    if (c2 < 0 || c2 >= COLORS || c2 == c0 || c2 == c1 || BANK[c2] < 1) return false;
  }
  return true;
}

function moveToken(p: i32, c: i32): void {
  BANK[c] = BANK[c] - 1;
  TOK[p * TOKEN_KINDS + c] = TOK[p * TOKEN_KINDS + c] + 1;
}

export function applyTake(p: i32, n: i32, c0: i32, c1: i32, c2: i32): void {
  moveToken(p, c0);
  if (n >= 2) moveToken(p, c1);
  if (n >= 3) moveToken(p, c2);
}

export function anyColorInBank(): bool {
  for (let c = 0; c < COLORS; c++) if (BANK[c] > 0) return true;
  return false;
}

// ---------- Reserve ----------

export function reserveValid(p: i32, t: i32, slot: i32): bool {
  if (!seatValid(p) || !tierValid(t) || RES_N[p] >= MAX_RESERVED) return false;
  if (slot == DECK_SLOT) return DECK_N[t] > 0;
  if (slot < 0 || slot >= MARKET_SLOTS) return false;
  return MARKET[t * MARKET_SLOTS + slot] != NO_CARD;
}

/** Reserves a card (market slot or blind from the deck). Returns its id. */
export function applyReserve(p: i32, t: i32, slot: i32): i32 {
  let card: i32;
  const blind = slot == DECK_SLOT;
  if (blind) {
    card = drawFromDeck(t);
  } else {
    card = MARKET[t * MARKET_SLOTS + slot];
    MARKET[t * MARKET_SLOTS + slot] = drawFromDeck(t);
  }
  const i = p * MAX_RESERVED + RES_N[p];
  RES[i] = card;
  RES_BLIND[i] = blind ? 1 : 0;
  RES_N[p] = RES_N[p] + 1;
  lastGold = BANK[GOLD] > 0;
  if (lastGold) moveToken(p, GOLD);
  return card;
}

// ---------- Buy ----------

export function buyCardId(p: i32, src: i32, idx: i32): i32 {
  if (!seatValid(p)) return NO_CARD;
  if (src == SRC_RESERVED) return reservedCard(p, idx);
  return marketCard(src, idx);
}

export function buyValid(p: i32, src: i32, idx: i32): bool {
  const card = buyCardId(p, src, idx);
  return card != NO_CARD && canAfford(p, card);
}

/** Pays for and takes a card. Returns its id. Call only after buyValid. */
export function applyBuy(p: i32, src: i32, idx: i32): i32 {
  const card = buyCardId(p, src, idx);
  let goldPay = 0;
  for (let c = 0; c < COLORS; c++) {
    let need = cardCost(card, c) - bonus(p, c);
    if (need <= 0) continue;
    const have = tok(p, c);
    const pay = min(need, have);
    TOK[p * TOKEN_KINDS + c] = have - pay;
    BANK[c] = BANK[c] + pay;
    goldPay += need - pay;
  }
  TOK[p * TOKEN_KINDS + GOLD] = TOK[p * TOKEN_KINDS + GOLD] - goldPay;
  BANK[GOLD] = BANK[GOLD] + goldPay;
  BONUS[p * COLORS + cardColor(card)] = BONUS[p * COLORS + cardColor(card)] + 1;
  POINTS[p] = POINTS[p] + cardPts(card);
  CARDS_N[p] = CARDS_N[p] + 1;
  if (src == SRC_RESERVED) {
    const base = p * MAX_RESERVED;
    for (let i = idx; i < RES_N[p] - 1; i++) {
      RES[base + i] = RES[base + i + 1];
      RES_BLIND[base + i] = RES_BLIND[base + i + 1];
    }
    RES_N[p] = RES_N[p] - 1;
    RES[base + RES_N[p]] = NO_CARD;
    RES_BLIND[base + RES_N[p]] = 0;
  } else {
    MARKET[src * MARKET_SLOTS + idx] = drawFromDeck(cardTier(card));
  }
  return card;
}

export function anyBuy(p: i32): bool {
  for (let i = 0; i < TIERS * MARKET_SLOTS; i++) if (canAfford(p, MARKET[i])) return true;
  for (let i = 0; i < RES_N[p]; i++) if (canAfford(p, RES[p * MAX_RESERVED + i])) return true;
  return false;
}

export function anyReserve(p: i32): bool {
  if (RES_N[p] >= MAX_RESERVED) return false;
  for (let t = 0; t < TIERS; t++) {
    if (DECK_N[t] > 0) return true;
    for (let s = 0; s < MARKET_SLOTS; s++) if (MARKET[t * MARKET_SLOTS + s] != NO_CARD) return true;
  }
  return false;
}

export function hasLegalAction(p: i32): bool {
  return anyColorInBank() || anyReserve(p) || anyBuy(p);
}

// ---------- Discard ----------

export function discardValid(p: i32, c: i32): bool {
  return seatValid(p) && c >= 0 && c < TOKEN_KINDS && tok(p, c) > 0;
}

export function applyDiscard(p: i32, c: i32): void {
  TOK[p * TOKEN_KINDS + c] = TOK[p * TOKEN_KINDS + c] - 1;
  BANK[c] = BANK[c] + 1;
}

// ---------- Patrons ----------

export function patronMet(p: i32, id: i32): bool {
  for (let c = 0; c < COLORS; c++) if (bonus(p, c) < patronReq(id, c)) return false;
  return true;
}

/** First unclaimed patron slot whose requirement seat `p` meets, or -1. */
export function eligiblePatron(p: i32): i32 {
  for (let s = 0; s < patronSlots; s++) {
    if (PATRON_OWNER[s] != NO_SEAT) continue;
    if (patronMet(p, PATRONS[s])) return s;
  }
  return -1;
}

export function applyPatron(p: i32, s: i32): void {
  PATRON_OWNER[s] = p;
  PAT_N[p] = PAT_N[p] + 1;
  POINTS[p] = POINTS[p] + PATRON_POINTS;
}

// ---------- Debug setters (tests) ----------

export function modelSetTok(p: i32, c: i32, n: i32): void {
  if (seatValid(p) && c >= 0 && c < TOKEN_KINDS) TOK[p * TOKEN_KINDS + c] = max(0, n);
}

export function modelSetBank(c: i32, n: i32): void {
  if (c >= 0 && c < TOKEN_KINDS) BANK[c] = max(0, n);
}

export function modelSetBonus(p: i32, c: i32, n: i32): void {
  if (seatValid(p) && c >= 0 && c < COLORS) BONUS[p * COLORS + c] = max(0, n);
}

export function modelSetPoints(p: i32, n: i32): void {
  if (seatValid(p)) POINTS[p] = n;
}

export function modelSetCardsN(p: i32, n: i32): void {
  if (seatValid(p)) CARDS_N[p] = n;
}

export function modelSetMarket(t: i32, s: i32, card: i32): void {
  if (tierValid(t) && s >= 0 && s < MARKET_SLOTS) MARKET[t * MARKET_SLOTS + s] = card;
}

export function modelSetPatron(s: i32, id: i32): void {
  if (s >= 0 && s < MAX_PATRONS) PATRONS[s] = id;
}
