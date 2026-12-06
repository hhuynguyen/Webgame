// Original card set: 90 development cards in 3 tiers and 10 patrons, built once from patterns.
// Each pattern row is [cost k0, k1, k2, k3, k4, points], where k is the offset from the card's
// own gem color (k0 = same color), so every color gets the same shape rotated around the wheel.
import { CARD_COUNT, COLORS, PATRON_COUNT, TIERS } from "./shared";

const T1: StaticArray<i32> = [
  0, 1, 1, 1, 1, 0,
  0, 2, 1, 0, 0, 0,
  0, 0, 2, 2, 0, 0,
  0, 1, 1, 2, 0, 0,
  0, 0, 0, 3, 0, 0,
  0, 0, 0, 0, 4, 1,
  0, 1, 0, 2, 2, 0,
  1, 0, 0, 1, 3, 0,
];
const T2: StaticArray<i32> = [
  0, 2, 2, 3, 0, 1,
  0, 0, 3, 0, 3, 1,
  0, 4, 0, 2, 1, 2,
  0, 0, 0, 5, 0, 2,
  6, 0, 0, 0, 0, 3,
  0, 0, 5, 3, 0, 2,
];
const T3: StaticArray<i32> = [
  0, 3, 3, 5, 0, 3,
  0, 0, 0, 0, 7, 4,
  3, 7, 0, 0, 0, 5,
  0, 3, 3, 0, 6, 4,
];

export const TIER_START: StaticArray<i32> = [0, 40, 70];
export const TIER_SIZE: StaticArray<i32> = [40, 30, 20];

const CARD_TIER = new StaticArray<u8>(CARD_COUNT);
const CARD_COLOR = new StaticArray<u8>(CARD_COUNT);
const CARD_PTS = new StaticArray<u8>(CARD_COUNT);
const CARD_COST = new StaticArray<u8>(CARD_COUNT * COLORS);
const PATRON_REQ = new StaticArray<u8>(PATRON_COUNT * COLORS);

let built: bool = false;

function buildTier(tier: i32, pat: StaticArray<i32>, perColor: i32, start: i32): i32 {
  let id = start;
  for (let c = 0; c < COLORS; c++) {
    for (let j = 0; j < perColor; j++) {
      CARD_TIER[id] = <u8>tier;
      CARD_COLOR[id] = <u8>c;
      CARD_PTS[id] = <u8>pat[j * 6 + 5];
      for (let k = 0; k < COLORS; k++) CARD_COST[id * COLORS + (c + k) % COLORS] = <u8>pat[j * 6 + k];
      id++;
    }
  }
  return id;
}

/** Builds the card and patron tables (idempotent). */
export function cardsInit(): void {
  if (built) return;
  built = true;
  let id = buildTier(0, T1, 8, 0);
  id = buildTier(1, T2, 6, id);
  buildTier(2, T3, 4, id);
  // Patrons 0..4: 4 + 4 bonuses of two neighbouring colors.
  // Patrons 5..9: 3 + 3 + 3 bonuses of three colors.
  for (let i = 0; i < 5; i++) {
    PATRON_REQ[i * COLORS + i] = 4;
    PATRON_REQ[i * COLORS + (i + 1) % COLORS] = 4;
    const p = 5 + i;
    PATRON_REQ[p * COLORS + i] = 3;
    PATRON_REQ[p * COLORS + (i + 2) % COLORS] = 3;
    PATRON_REQ[p * COLORS + (i + 4) % COLORS] = 3;
  }
}

export function isCard(id: i32): bool {
  return id >= 0 && id < CARD_COUNT;
}

export function cardTier(id: i32): i32 {
  return isCard(id) ? <i32>CARD_TIER[id] : 0;
}

export function cardColor(id: i32): i32 {
  return isCard(id) ? <i32>CARD_COLOR[id] : 0;
}

export function cardPts(id: i32): i32 {
  return isCard(id) ? <i32>CARD_PTS[id] : 0;
}

export function cardCost(id: i32, c: i32): i32 {
  if (!isCard(id) || c < 0 || c >= COLORS) return 0;
  return <i32>CARD_COST[id * COLORS + c];
}

export function isPatron(id: i32): bool {
  return id >= 0 && id < PATRON_COUNT;
}

export function patronReq(id: i32, c: i32): i32 {
  if (!isPatron(id) || c < 0 || c >= COLORS) return 0;
  return <i32>PATRON_REQ[id * COLORS + c];
}

export function tierValid(t: i32): bool {
  return t >= 0 && t < TIERS;
}
