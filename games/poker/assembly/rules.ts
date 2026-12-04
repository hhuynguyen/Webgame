// Texas Hold'em hand ranking and deterministic Monte Carlo equity estimation.
import {
  DECK_SIZE, HAND_FLUSH, HAND_FULL_HOUSE, HAND_HIGH_CARD, HAND_PAIR, HAND_QUADS,
  HAND_STRAIGHT, HAND_STRAIGHT_FLUSH, HAND_TRIPS, HAND_TWO_PAIR,
} from "./shared";

const RANK_COUNTS = new StaticArray<i32>(15);
const AVAILABLE = new StaticArray<u8>(DECK_SIZE);
const WORK_DECK = new StaticArray<u8>(DECK_SIZE);
const HAND_BUF = new StaticArray<u8>(7);
const BOARD_BUF = new StaticArray<u8>(5);
const USED = new StaticArray<u8>(DECK_SIZE);

export function cardRank(card: i32): i32 {
  return (card >> 2) + 2;
}

export function cardSuit(card: i32): i32 {
  return card & 3;
}

function packed(category: i32, a: i32, b: i32, c: i32, d: i32, e: i32): i32 {
  return (category << 24) | (a << 20) | (b << 16) | (c << 12) | (d << 8) | (e << 4);
}

function straightHigh(): i32 {
  for (let high = 14; high >= 6; high--) {
    let found = true;
    for (let r = high - 4; r <= high; r++) if (RANK_COUNTS[r] == 0) found = false;
    if (found) return high;
  }
  if (RANK_COUNTS[14] > 0 && RANK_COUNTS[5] > 0 && RANK_COUNTS[4] > 0 &&
      RANK_COUNTS[3] > 0 && RANK_COUNTS[2] > 0) return 5;
  return 0;
}

export function evaluateFive(cards: StaticArray<u8>, a: i32, b: i32, c: i32, d: i32, e: i32): i32 {
  for (let r = 2; r <= 14; r++) RANK_COUNTS[r] = 0;
  const i0 = <i32>cards[a];
  const i1 = <i32>cards[b];
  const i2 = <i32>cards[c];
  const i3 = <i32>cards[d];
  const i4 = <i32>cards[e];
  RANK_COUNTS[cardRank(i0)]++;
  RANK_COUNTS[cardRank(i1)]++;
  RANK_COUNTS[cardRank(i2)]++;
  RANK_COUNTS[cardRank(i3)]++;
  RANK_COUNTS[cardRank(i4)]++;

  const suit = cardSuit(i0);
  const flush = cardSuit(i1) == suit && cardSuit(i2) == suit &&
    cardSuit(i3) == suit && cardSuit(i4) == suit;
  const straight = straightHigh();

  if (flush && straight > 0) return packed(HAND_STRAIGHT_FLUSH, straight, 0, 0, 0, 0);

  let four = 0;
  let trips = 0;
  let highPair = 0;
  let lowPair = 0;
  for (let r = 14; r >= 2; r--) {
    const count = RANK_COUNTS[r];
    if (count == 4) four = r;
    else if (count == 3 && trips == 0) trips = r;
    else if (count == 2) {
      if (highPair == 0) highPair = r;
      else lowPair = r;
    }
  }

  if (four > 0) {
    for (let r = 14; r >= 2; r--) if (r != four && RANK_COUNTS[r] > 0) return packed(HAND_QUADS, four, r, 0, 0, 0);
  }
  if (trips > 0 && highPair > 0) return packed(HAND_FULL_HOUSE, trips, highPair, 0, 0, 0);
  if (flush) {
    let k0 = 0, k1 = 0, k2 = 0, k3 = 0, k4 = 0;
    let slot = 0;
    for (let r = 14; r >= 2; r--) {
      for (let n = 0; n < RANK_COUNTS[r]; n++) {
        if (slot == 0) k0 = r;
        else if (slot == 1) k1 = r;
        else if (slot == 2) k2 = r;
        else if (slot == 3) k3 = r;
        else k4 = r;
        slot++;
      }
    }
    return packed(HAND_FLUSH, k0, k1, k2, k3, k4);
  }
  if (straight > 0) return packed(HAND_STRAIGHT, straight, 0, 0, 0, 0);
  if (trips > 0) {
    let k0 = 0, k1 = 0;
    for (let r = 14; r >= 2; r--) {
      if (r == trips) continue;
      if (RANK_COUNTS[r] > 0) {
        if (k0 == 0) k0 = r;
        else k1 = r;
      }
    }
    return packed(HAND_TRIPS, trips, k0, k1, 0, 0);
  }
  if (lowPair > 0) {
    let kicker = 0;
    for (let r = 14; r >= 2; r--) {
      if (r != highPair && r != lowPair && RANK_COUNTS[r] > 0) { kicker = r; break; }
    }
    return packed(HAND_TWO_PAIR, highPair, lowPair, kicker, 0, 0);
  }
  if (highPair > 0) {
    let k0 = 0, k1 = 0, k2 = 0;
    for (let r = 14; r >= 2; r--) {
      if (r == highPair) continue;
      for (let n = 0; n < RANK_COUNTS[r]; n++) {
        if (k0 == 0) k0 = r;
        else if (k1 == 0) k1 = r;
        else k2 = r;
      }
    }
    return packed(HAND_PAIR, highPair, k0, k1, k2, 0);
  }

  let k0 = 0, k1 = 0, k2 = 0, k3 = 0, k4 = 0;
  let slot = 0;
  for (let r = 14; r >= 2; r--) {
    if (RANK_COUNTS[r] == 0) continue;
    if (slot == 0) k0 = r;
    else if (slot == 1) k1 = r;
    else if (slot == 2) k2 = r;
    else if (slot == 3) k3 = r;
    else k4 = r;
    slot++;
  }
  return packed(HAND_HIGH_CARD, k0, k1, k2, k3, k4);
}

export function evaluateBest(cards: StaticArray<u8>, len: i32): i32 {
  if (len < 5 || len > 7) return 0;
  let best = 0;
  for (let a = 0; a < len - 4; a++) {
    for (let b = a + 1; b < len - 3; b++) {
      for (let c = b + 1; c < len - 2; c++) {
        for (let d = c + 1; d < len - 1; d++) {
          for (let e = d + 1; e < len; e++) {
            const score = evaluateFive(cards, a, b, c, d, e);
            if (score > best) best = score;
          }
        }
      }
    }
  }
  return best;
}

function nextRandom(state: i32): i32 {
  let x = state;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  return x;
}

export function estimateEquity(
  hole0: i32, hole1: i32, board: StaticArray<u8>, boardLen: i32,
  opponents: i32, seed: i32, iterations: i32 = 160,
): i32 {
  if (hole0 < 0 || hole0 >= DECK_SIZE || hole1 < 0 || hole1 >= DECK_SIZE || hole0 == hole1) return 0;
  const knownBoard = min(5, max(0, boardLen));
  const oppCount = min(5, max(0, opponents));
  for (let i = 0; i < DECK_SIZE; i++) USED[i] = 0;
  USED[hole0] = 1;
  USED[hole1] = 1;
  for (let i = 0; i < knownBoard; i++) USED[board[i]] = 1;

  let availableCount = 0;
  for (let i = 0; i < DECK_SIZE; i++) {
    if (USED[i] == 0) AVAILABLE[availableCount++] = <u8>i;
  }
  const drawCount = oppCount * 2 + (5 - knownBoard);
  if (drawCount > availableCount) return 0;

  let rng = seed ^ (hole0 * 0x45d9f3b) ^ (hole1 * 0x119de1f3) ^ (knownBoard * 7919) ^ (oppCount * 104729);
  for (let i = 0; i < knownBoard; i++) rng ^= <i32>board[i] * (i + 17);
  if (rng == 0) rng = 1;
  let equityTotal = 0;
  const sampleCount = max(1, iterations);

  for (let trial = 0; trial < sampleCount; trial++) {
    for (let i = 0; i < availableCount; i++) WORK_DECK[i] = AVAILABLE[i];
    for (let i = 0; i < drawCount; i++) {
      rng = nextRandom(rng);
      const j = i + ((<u32>rng) % <u32>(availableCount - i));
      const temp = WORK_DECK[i];
      WORK_DECK[i] = WORK_DECK[j];
      WORK_DECK[j] = temp;
    }

    for (let i = 0; i < knownBoard; i++) BOARD_BUF[i] = board[i];
    for (let i = knownBoard; i < 5; i++) BOARD_BUF[i] = WORK_DECK[oppCount * 2 + i - knownBoard];
    HAND_BUF[0] = <u8>hole0;
    HAND_BUF[1] = <u8>hole1;
    for (let i = 0; i < 5; i++) HAND_BUF[i + 2] = BOARD_BUF[i];
    const ownScore = evaluateBest(HAND_BUF, 7);

    let bestOpp = 0;
    let ties = 0;
    for (let p = 0; p < oppCount; p++) {
      HAND_BUF[0] = WORK_DECK[p * 2];
      HAND_BUF[1] = WORK_DECK[p * 2 + 1];
      for (let i = 0; i < 5; i++) HAND_BUF[i + 2] = BOARD_BUF[i];
      const score = evaluateBest(HAND_BUF, 7);
      if (score > bestOpp) {
        bestOpp = score;
        ties = 1;
      } else if (score == bestOpp) ties++;
    }
    if (oppCount == 0 || ownScore > bestOpp) equityTotal += 100;
    else if (ownScore == bestOpp) equityTotal += 100 / (ties + 1);
  }
  return equityTotal / sampleCount;
}
