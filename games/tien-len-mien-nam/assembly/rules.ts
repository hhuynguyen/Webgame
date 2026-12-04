// Pure Tiến Lên Miền Nam card evaluation, beat rules, Tới Trắng, Thối penalties & Bot AI.
import {
  COMBO_CONSEC_PAIRS, COMBO_FOUR, COMBO_INVALID, COMBO_PAIR, COMBO_SINGLE, COMBO_STRAIGHT, COMBO_TRIPLE,
  HAND_MAX, TOI_5_DOI_THONG, TOI_6_DOI, TOI_NONE, TOI_SANH_RONG, TOI_TU_QUY_2, TOI_TU_QUY_3,
} from "./shared";

@inline export function cardRank(card: i32): i32 {
  return card >> 2; // 0=3 .. 11=A, 12=2
}

@inline export function cardSuit(card: i32): i32 {
  return card & 3; // 0=♠, 1=♣, 2=♦, 3=♥
}

@inline export function isRedCard(card: i32): bool {
  return (card & 3) >= 2;
}

export function sortCards(arr: StaticArray<u8>, len: i32): void {
  for (let i = 1; i < len; i++) {
    const key = arr[i];
    let j = i - 1;
    while (j >= 0 && arr[j] > key) {
      arr[j + 1] = arr[j];
      j--;
    }
    arr[j + 1] = key;
  }
}

// Static result registers for evalCombo (zero allocation).
export let evalType: i32 = COMBO_INVALID;
export let evalLen: i32 = 0;
export let evalHigh: i32 = 0;

const TMP = new StaticArray<u8>(HAND_MAX);
const RANK_CNT = new StaticArray<i32>(13);

export function evalCombo(cards: StaticArray<u8>, len: i32): i32 {
  evalType = COMBO_INVALID;
  evalLen = len;
  evalHigh = 0;
  if (len <= 0 || len > HAND_MAX) return COMBO_INVALID;

  for (let i = 0; i < len; i++) {
    const c = <i32>cards[i];
    if (c < 0 || c >= 52) return COMBO_INVALID;
    TMP[i] = <u8>c;
  }
  sortCards(TMP, len);

  // Reject duplicates
  for (let i = 1; i < len; i++) {
    if (TMP[i] == TMP[i - 1]) return COMBO_INVALID;
  }

  if (len == 1) {
    evalType = COMBO_SINGLE;
    evalHigh = <i32>TMP[0];
    return COMBO_SINGLE;
  }

  // Same-rank groups (2, 3, or 4 of a kind)
  let allSame = true;
  const r0 = cardRank(<i32>TMP[0]);
  for (let i = 1; i < len; i++) {
    if (cardRank(<i32>TMP[i]) != r0) {
      allSame = false;
      break;
    }
  }
  if (allSame) {
    if (len == 2) evalType = COMBO_PAIR;
    else if (len == 3) evalType = COMBO_TRIPLE;
    else if (len == 4) evalType = COMBO_FOUR;
    else return COMBO_INVALID;
    evalHigh = <i32>TMP[len - 1];
    return evalType;
  }

  // Straight (len >= 3, no 2s allowed)
  if (len >= 3 && cardRank(<i32>TMP[len - 1]) < 12) {
    let isStraight = true;
    for (let i = 1; i < len; i++) {
      if (cardRank(<i32>TMP[i]) != cardRank(<i32>TMP[i - 1]) + 1) {
        isStraight = false;
        break;
      }
    }
    if (isStraight) {
      evalType = COMBO_STRAIGHT;
      evalHigh = <i32>TMP[len - 1];
      return COMBO_STRAIGHT;
    }
  }

  // Consecutive pairs: 3 đôi thông (6), 4 đôi thông (8), 5 đôi thông (10), no 2s
  if (len >= 6 && (len & 1) == 0 && cardRank(<i32>TMP[len - 1]) < 12) {
    const pairs = len >> 1;
    let ok = true;
    for (let p = 0; p < pairs; p++) {
      const ra = cardRank(<i32>TMP[p * 2]);
      const rb = cardRank(<i32>TMP[p * 2 + 1]);
      if (ra != rb) {
        ok = false;
        break;
      }
      if (p > 0 && ra != cardRank(<i32>TMP[(p - 1) * 2]) + 1) {
        ok = false;
        break;
      }
    }
    if (ok) {
      evalType = COMBO_CONSEC_PAIRS;
      evalHigh = <i32>TMP[len - 1];
      return COMBO_CONSEC_PAIRS;
    }
  }

  return COMBO_INVALID;
}

export function canBeat(
  prevType: i32, prevLen: i32, prevHigh: i32,
  nextType: i32, nextLen: i32, nextHigh: i32,
): bool {
  if (nextType == COMBO_INVALID) return false;
  if (prevType == COMBO_INVALID) return true;

  // Standard beat: same combo type and card count, strictly higher top card.
  if (nextType == prevType && nextLen == prevLen && nextHigh > prevHigh) {
    return true;
  }

  // Special Chặt rules:
  // 1. Heo đơn (2) -> beaten by 3+ Đôi Thông or Tứ Quý.
  if (prevType == COMBO_SINGLE && cardRank(prevHigh) == 12) {
    return nextType == COMBO_FOUR || (nextType == COMBO_CONSEC_PAIRS && nextLen >= 6);
  }
  // 2. Đôi Heo -> beaten by Tứ Quý or 4+ Đôi Thông.
  if (prevType == COMBO_PAIR && cardRank(prevHigh) == 12) {
    return nextType == COMBO_FOUR || (nextType == COMBO_CONSEC_PAIRS && nextLen >= 8);
  }
  // 3. 3 Đôi Thông -> beaten by Tứ Quý or 4+ Đôi Thông.
  if (prevType == COMBO_CONSEC_PAIRS && prevLen == 6) {
    return nextType == COMBO_FOUR || (nextType == COMBO_CONSEC_PAIRS && nextLen >= 8);
  }
  // 4. Tứ Quý -> beaten by 4+ Đôi Thông.
  if (prevType == COMBO_FOUR) {
    return nextType == COMBO_CONSEC_PAIRS && nextLen >= 8;
  }
  // 5. 4 Đôi Thông -> beaten by 5 Đôi Thông.
  if (prevType == COMBO_CONSEC_PAIRS && prevLen == 8) {
    return nextType == COMBO_CONSEC_PAIRS && nextLen >= 10;
  }
  return false;
}

export function isChop(prevType: i32, prevLen: i32, prevHigh: i32, nextType: i32, nextLen: i32): bool {
  if (prevType == COMBO_INVALID) return false;
  if (prevType == COMBO_SINGLE && cardRank(prevHigh) == 12) {
    return nextType == COMBO_FOUR || (nextType == COMBO_CONSEC_PAIRS && nextLen >= 6);
  }
  if (prevType == COMBO_PAIR && cardRank(prevHigh) == 12) {
    return nextType == COMBO_FOUR || (nextType == COMBO_CONSEC_PAIRS && nextLen >= 8);
  }
  if (prevType == COMBO_CONSEC_PAIRS && prevLen == 6) {
    return nextType == COMBO_FOUR || (nextType == COMBO_CONSEC_PAIRS && nextLen >= 8) ||
      (nextType == COMBO_CONSEC_PAIRS && nextLen == 6);
  }
  if (prevType == COMBO_FOUR) {
    return nextType == COMBO_FOUR || (nextType == COMBO_CONSEC_PAIRS && nextLen >= 8);
  }
  return false;
}

export function chopPoints(prevType: i32, prevLen: i32, prevHigh: i32): i32 {
  if (prevType == COMBO_SINGLE && cardRank(prevHigh) == 12) {
    return cardSuit(prevHigh) >= 2 ? 4 : 2; // Red 2 worth 4, Black 2 worth 2
  }
  if (prevType == COMBO_PAIR && cardRank(prevHigh) == 12) return 6;
  if (prevType == COMBO_CONSEC_PAIRS && prevLen == 6) return 4;
  if (prevType == COMBO_FOUR) return 6;
  if (prevType == COMBO_CONSEC_PAIRS && prevLen >= 8) return 8;
  return 0;
}

function countRanks(hand: StaticArray<u8>, len: i32): void {
  for (let r = 0; r < 13; r++) RANK_CNT[r] = 0;
  for (let i = 0; i < len; i++) RANK_CNT[cardRank(<i32>hand[i])]++;
}

export function checkToiTrang(hand: StaticArray<u8>, len: i32, firstRound: bool = false): i32 {
  if (len != HAND_MAX) return TOI_NONE;
  countRanks(hand, len);

  if (RANK_CNT[12] == 4) return TOI_TU_QUY_2;
  if (firstRound && RANK_CNT[0] == 4) return TOI_TU_QUY_3;

  let hasAll12 = true;
  for (let r = 0; r < 12; r++) {
    if (RANK_CNT[r] == 0) {
      hasAll12 = false;
      break;
    }
  }
  if (hasAll12) return TOI_SANH_RONG;

  let consecPairs = 0;
  for (let r = 0; r < 12; r++) {
    if (RANK_CNT[r] >= 2) {
      consecPairs++;
      if (consecPairs >= 5) return TOI_5_DOI_THONG;
    } else {
      consecPairs = 0;
    }
  }

  let pairs = 0;
  for (let r = 0; r < 13; r++) pairs += RANK_CNT[r] >> 1;
  if (pairs >= 6) return TOI_6_DOI;

  return TOI_NONE;
}

export function calcThoiPenalty(hand: StaticArray<u8>, len: i32): i32 {
  let penalty = 0;
  countRanks(hand, len);
  for (let i = 0; i < len; i++) {
    const c = <i32>hand[i];
    if (cardRank(c) == 12) penalty += isRedCard(c) ? 4 : 2;
  }
  let consecPairs = 0;
  for (let r = 0; r < 12; r++) {
    if (RANK_CNT[r] == 4) penalty += 4;
    if (RANK_CNT[r] >= 2) consecPairs++;
    else {
      if (consecPairs >= 3) penalty += 4;
      consecPairs = 0;
    }
  }
  if (consecPairs >= 3) penalty += 4;
  return penalty;
}

// ---------- Bot AI move picker ----------
const BOT_BY_RANK = new StaticArray<i32>(13);

function collectGroup(hand: StaticArray<u8>, len: i32, rank: i32, count: i32, out: StaticArray<u8>): i32 {
  let k = 0;
  for (let i = 0; i < len && k < count; i++) {
    if (cardRank(<i32>hand[i]) == rank) {
      out[k++] = hand[i];
    }
  }
  return k == count ? count : 0;
}

function findLowestStraight(
  hand: StaticArray<u8>, len: i32, straightLen: i32, minHigh: i32, mustCard: i32, out: StaticArray<u8>,
): i32 {
  for (let r = 0; r < 12; r++) BOT_BY_RANK[r] = -1;
  // Store lowest card of each rank, or if mustCard matches rank, prefer mustCard
  for (let i = 0; i < len; i++) {
    const c = <i32>hand[i];
    const r = cardRank(c);
    if (r >= 12) continue;
    if (BOT_BY_RANK[r] < 0 || c == mustCard) BOT_BY_RANK[r] = c;
  }
  for (let start = 0; start <= 12 - straightLen; start++) {
    let ok = true;
    let hasMust = mustCard < 0;
    for (let k = 0; k < straightLen; k++) {
      const c = BOT_BY_RANK[start + k];
      if (c < 0) {
        ok = false;
        break;
      }
      if (c == mustCard) hasMust = true;
      out[k] = <u8>c;
    }
    if (!ok || !hasMust) continue;
    // Try swapping last card for highest card of top rank to beat minHigh if needed
    const topRank = start + straightLen - 1;
    for (let i = 0; i < len; i++) {
      const c = <i32>hand[i];
      if (cardRank(c) == topRank && c > minHigh) {
        out[straightLen - 1] = <u8>c;
        return straightLen;
      }
    }
  }
  return 0;
}

function findConsecPairs(hand: StaticArray<u8>, len: i32, pairs: i32, minHigh: i32, out: StaticArray<u8>): i32 {
  countRanks(hand, len);
  for (let start = 0; start <= 12 - pairs; start++) {
    let ok = true;
    for (let k = 0; k < pairs; k++) {
      if (RANK_CNT[start + k] < 2) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    let w = 0;
    for (let k = 0; k < pairs - 1; k++) {
      let taken = 0;
      for (let i = 0; i < len && taken < 2; i++) {
        if (cardRank(<i32>hand[i]) == start + k) {
          out[w++] = hand[i];
          taken++;
        }
      }
    }
    // Last pair: pick pair whose high card > minHigh
    const topRank = start + pairs - 1;
    let highFound = false;
    let firstCard: u8 = 0;
    let hasFirst = false;
    for (let i = 0; i < len; i++) {
      if (cardRank(<i32>hand[i]) != topRank) continue;
      if (!hasFirst) {
        firstCard = hand[i];
        hasFirst = true;
      } else if (<i32>hand[i] > minHigh) {
        out[w++] = firstCard;
        out[w++] = hand[i];
        highFound = true;
        break;
      }
    }
    if (highFound) return pairs * 2;
  }
  return 0;
}

/** True when `cards` contains `mustCard` (or no card is required). */
export function containsCard(cards: StaticArray<u8>, len: i32, mustCard: i32): bool {
  if (mustCard < 0) return true;
  for (let i = 0; i < len; i++) if (<i32>cards[i] == mustCard) return true;
  return false;
}

export function findBotMove(
  hand: StaticArray<u8>, len: i32,
  tableType: i32, tableLen: i32, tableHigh: i32, mustCard: i32,
  out: StaticArray<u8>,
): i32 {
  if (len <= 0) return 0;

  if (tableType == COMBO_INVALID) {
    if (mustCard >= 0) {
      // Opening play must contain mustCard: straight, then pair / triple of its rank, else single.
      for (let sl = 5; sl >= 3; sl--) {
        if (findLowestStraight(hand, len, sl, -1, mustCard, out) > 0) return sl;
      }
      const r = cardRank(mustCard);
      let k = 0;
      out[k++] = <u8>mustCard;
      for (let i = 0; i < len && k < 2; i++) {
        if (cardRank(<i32>hand[i]) == r && <i32>hand[i] != mustCard) out[k++] = hand[i];
      }
      return k;
    }
    // Free lead: prefer 3-5 card straight, then pair, then lowest single
    for (let sl = 5; sl >= 3; sl--) {
      if (findLowestStraight(hand, len, sl, -1, -1, out) > 0) return sl;
    }
    countRanks(hand, len);
    for (let r = 0; r < 12; r++) {
      if (RANK_CNT[r] == 2) return collectGroup(hand, len, r, 2, out);
    }
    out[0] = hand[0];
    return 1;
  }

  if (tableType == COMBO_SINGLE) {
    for (let i = 0; i < len; i++) {
      if (<i32>hand[i] > tableHigh) {
        out[0] = hand[i];
        return 1;
      }
    }
    if (cardRank(tableHigh) == 12) {
      const c3 = findConsecPairs(hand, len, 3, -1, out);
      if (c3 > 0) return c3;
      countRanks(hand, len);
      for (let r = 0; r < 13; r++) {
        if (RANK_CNT[r] == 4) return collectGroup(hand, len, r, 4, out);
      }
    }
    return 0;
  }

  if (tableType == COMBO_PAIR) {
    countRanks(hand, len);
    const minR = cardRank(tableHigh);
    for (let r = minR; r < 13; r++) {
      if (RANK_CNT[r] < 2) continue;
      let first: u8 = 0;
      let gotFirst = false;
      for (let i = 0; i < len; i++) {
        if (cardRank(<i32>hand[i]) != r) continue;
        if (!gotFirst) {
          first = hand[i];
          gotFirst = true;
        } else if (<i32>hand[i] > tableHigh) {
          out[0] = first;
          out[1] = hand[i];
          return 2;
        }
      }
    }
    if (cardRank(tableHigh) == 12) {
      for (let r = 0; r < 13; r++) {
        if (RANK_CNT[r] == 4) return collectGroup(hand, len, r, 4, out);
      }
      const c4 = findConsecPairs(hand, len, 4, -1, out);
      if (c4 > 0) return c4;
    }
    return 0;
  }

  if (tableType == COMBO_TRIPLE) {
    countRanks(hand, len);
    const minR = cardRank(tableHigh);
    for (let r = minR + 1; r < 13; r++) {
      if (RANK_CNT[r] >= 3) return collectGroup(hand, len, r, 3, out);
    }
    return 0;
  }

  if (tableType == COMBO_STRAIGHT) {
    return findLowestStraight(hand, len, tableLen, tableHigh, -1, out);
  }

  if (tableType == COMBO_FOUR) {
    countRanks(hand, len);
    const minR = cardRank(tableHigh);
    for (let r = minR + 1; r < 13; r++) {
      if (RANK_CNT[r] == 4) return collectGroup(hand, len, r, 4, out);
    }
    return findConsecPairs(hand, len, 4, -1, out);
  }

  if (tableType == COMBO_CONSEC_PAIRS) {
    const pairs = tableLen >> 1;
    const same = findConsecPairs(hand, len, pairs, tableHigh, out);
    if (same > 0) return same;
    if (pairs == 3) {
      countRanks(hand, len);
      for (let r = 0; r < 13; r++) {
        if (RANK_CNT[r] == 4) return collectGroup(hand, len, r, 4, out);
      }
    }
    if (pairs < 5) return findConsecPairs(hand, len, pairs + 1, -1, out);
  }
  return 0;
}
