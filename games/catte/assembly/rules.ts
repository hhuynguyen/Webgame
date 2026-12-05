// Pure Catte rules: card order, beating, Thắng Trắng and the bot AI. No state, no host calls.
import {
  HAND_SIZE, NO_CARD, RANK_ACE, TRANG_DONG_HOA, TRANG_NHO, TRANG_NONE, TRANG_SCALE, TRANG_TU_QUY,
} from "./shared";

export function cardRank(card: i32): i32 {
  return card >> 2;
}

export function cardSuit(card: i32): i32 {
  return card & 3;
}

export function isRedCard(card: i32): bool {
  const s = card & 3;
  return s == 2 || s == 3;
}

export function isValidCard(card: i32): bool {
  return card >= 0 && card < 52;
}

/** Display order inside a hand: by suit, then by rank. */
export function handKey(card: i32): i32 {
  return cardSuit(card) * 16 + cardRank(card);
}

export function sortHand(cards: StaticArray<u8>, off: i32, n: i32): void {
  for (let i = 1; i < n; i++) {
    const v = cards[off + i];
    const k = handKey(<i32>v);
    let j = i - 1;
    while (j >= 0 && handKey(<i32>cards[off + j]) > k) {
      cards[off + j + 1] = cards[off + j];
      j--;
    }
    cards[off + j + 1] = v;
  }
}

/**
 * True when `card` may be played face up over the highest face-up card `high`:
 * any card leads an empty trick, otherwise it must be the same suit and higher.
 */
export function beats(card: i32, high: i32): bool {
  if (!isValidCard(card)) return false;
  if (high == NO_CARD) return true;
  if (!isValidCard(high)) return false;
  return cardSuit(card) == cardSuit(high) && cardRank(card) > cardRank(high);
}

/**
 * Thắng Trắng strength of a 6-card hand: kind * TRANG_SCALE + tie-break, 0 = none.
 * Priority: tứ quý (higher quad wins) > 6 lá đồng hoa (higher cards win, compared from the
 * top) > 6 lá đều nhỏ hơn 6 (lower point total wins, then the lower top card).
 */
export function trangScore(cards: StaticArray<u8>, off: i32, n: i32): i32 {
  if (n != HAND_SIZE) return 0;
  // Tứ quý
  let bestQuad = -1;
  for (let i = 0; i < n; i++) {
    const r = cardRank(<i32>cards[off + i]);
    let same = 0;
    for (let j = 0; j < n; j++) if (cardRank(<i32>cards[off + j]) == r) same++;
    if (same >= 4 && r > bestQuad) bestQuad = r;
  }
  if (bestQuad >= 0) return TRANG_TU_QUY * TRANG_SCALE + bestQuad;

  // Đồng hoa: ranks sorted high to low, read as a base-13 number.
  const suit = cardSuit(<i32>cards[off]);
  let flush = true;
  for (let i = 1; i < n; i++) if (cardSuit(<i32>cards[off + i]) != suit) flush = false;
  if (flush) {
    let tie = 0;
    let last = 99;
    for (let k = 0; k < n; k++) {
      // k-th highest rank (ranks inside one suit are distinct)
      let best = -1;
      for (let i = 0; i < n; i++) {
        const r = cardRank(<i32>cards[off + i]);
        if (r < last && r > best) best = r;
      }
      last = best;
      tie = tie * 13 + best;
    }
    return TRANG_DONG_HOA * TRANG_SCALE + tie;
  }

  // Six small cards: 2, 3, 4, 5 only (rank index 0..3, points rank + 2).
  let sum = 0;
  let top = 0;
  for (let i = 0; i < n; i++) {
    const r = cardRank(<i32>cards[off + i]);
    if (r > 3) return 0;
    sum += r + 2;
    if (r > top) top = r;
  }
  return TRANG_NHO * TRANG_SCALE + (10000 - sum * 16 - top);
}

export function trangKind(score: i32): i32 {
  if (score <= 0) return TRANG_NONE;
  return score / TRANG_SCALE;
}

export function countAces(cards: StaticArray<u8>, off: i32, n: i32): i32 {
  let c = 0;
  for (let i = 0; i < n; i++) if (cardRank(<i32>cards[off + i]) == RANK_ACE) c++;
  return c;
}

/** Index of the lowest-ranked card (ties: first in hand order). */
export function lowestIdx(cards: StaticArray<u8>, off: i32, n: i32): i32 {
  let best = -1;
  let bestRank = 99;
  for (let i = 0; i < n; i++) {
    const r = cardRank(<i32>cards[off + i]);
    if (r < bestRank) {
      bestRank = r;
      best = i;
    }
  }
  return best;
}

function highestIdx(cards: StaticArray<u8>, off: i32, n: i32): i32 {
  let best = -1;
  let bestRank = -1;
  for (let i = 0; i < n; i++) {
    const r = cardRank(<i32>cards[off + i]);
    if (r > bestRank) {
      bestRank = r;
      best = i;
    }
  }
  return best;
}

/** Index of the smallest card that beats `high`, or -1. */
export function smallestBeaterIdx(cards: StaticArray<u8>, off: i32, n: i32, high: i32): i32 {
  let best = -1;
  let bestRank = 99;
  for (let i = 0; i < n; i++) {
    const c = <i32>cards[off + i];
    if (beats(c, high) && cardRank(c) < bestRank) {
      bestRank = cardRank(c);
      best = i;
    }
  }
  return best;
}

/** Set by botChoose: true = play face up, false = fold face down. */
export let botUp: bool = true;

/**
 * Bot move for a seat holding `n` cards at `off`. Returns the hand index and sets `botUp`.
 * - Leading rounds 1-4 without Tồn: lead the highest card (an Át usually holds the trick).
 * - Leading with Tồn already: dump the lowest card, keep the big ones for later.
 * - Round 5 (Chưng): lead / beat with the higher card so the seat leads the round-6 reveal.
 * - Following: beat with the smallest card that wins when Tồn is still needed (or in round
 *   4-5); otherwise fold the lowest card (úp lá rác).
 */
export function botChoose(cards: StaticArray<u8>, off: i32, n: i32, leading: bool, high: i32, round: i32, hasTon: bool): i32 {
  if (n <= 0) return -1;
  if (leading) {
    botUp = true;
    if (round >= 5) return highestIdx(cards, off, n);
    return hasTon ? lowestIdx(cards, off, n) : highestIdx(cards, off, n);
  }
  const beat = smallestBeaterIdx(cards, off, n, high);
  if (beat >= 0) {
    const r = cardRank(<i32>cards[off + beat]);
    const wantTrick = !hasTon || round >= 4 || r < 10;
    if (wantTrick) {
      botUp = true;
      return beat;
    }
  }
  botUp = false;
  // Fold the lowest card that is not the planned beater, so the beater is kept for later.
  let best = -1;
  let bestRank = 99;
  for (let i = 0; i < n; i++) {
    if (i == beat && n > 1) continue;
    const rr = cardRank(<i32>cards[off + i]);
    if (rr < bestRank) {
      bestRank = rr;
      best = i;
    }
  }
  return best >= 0 ? best : 0;
}
