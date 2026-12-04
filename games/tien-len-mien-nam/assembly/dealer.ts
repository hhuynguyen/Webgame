// Authoritative Tiến Lên Miền Nam dealer (runs on Player 0).
import { netSendReliable, randU32 } from "./host";
import {
  calcThoiPenalty, canBeat, cardRank, checkToiTrang, chopPoints, containsCard, evalCombo, evalHigh,
  evalLen, evalType, findBotMove, isChop, sortCards,
} from "./rules";
import {
  COMBO_CONSEC_PAIRS, COMBO_FOUR, COMBO_INVALID, COMBO_PAIR, COMBO_SINGLE, DECK_SIZE,
  EV_3_DOI_THONG, EV_4_DOI_THONG, EV_CHAT_DOI_HEO, EV_CHAT_HEO, EV_DEAL, EV_HEO, EV_PASS,
  EV_PLAY, EV_ROUND_WIN, EV_TOI_TRANG, EV_TU_QUY, HAND_MAX, MAX_PLAYERS, MSG_HELLO, MSG_PASS,
  MSG_PLAY, MSG_REMATCH, MSG_STATE, OFF_BOTS, OFF_COUNTS, OFF_EV_ACTOR, OFF_EV_BONUS,
  OFF_EV_SEQ, OFF_EV_TARGET, OFF_EV_TYPE, OFF_MUST_CARD, NO_CARD, OFF_MY_HAND, OFF_MY_LEN, OFF_PASSED,
  OFF_PHASE, OFF_ROUND, OFF_SCORES, OFF_SEATS, OFF_SHUFFLE_MS, OFF_TABLE_OWNER, OFF_TBL_CARDS,
  OFF_TBL_HIGH, OFF_TBL_LEN, OFF_TBL_TYPE, OFF_THOI, OFF_TOI_TRANG, OFF_TURN, OFF_WINNER,
  OFF_TURN_TIMER, PH_PLAYING, PH_ROUND_OVER, PH_SHUFFLE, SHUFFLE_MS, STATE_LEN, TOI_NONE,
  TURN_TIMEOUT_MS,
} from "./shared";
import { viewOnState } from "./view";

const DECK = new StaticArray<u8>(DECK_SIZE);
const HANDS = new StaticArray<u8>(MAX_PLAYERS * HAND_MAX);
const HAND_COUNTS = new StaticArray<i32>(MAX_PLAYERS);
const PASSED = new StaticArray<u8>(MAX_PLAYERS);
const SCORES = new StaticArray<i32>(MAX_PLAYERS);
const THOI = new StaticArray<u8>(MAX_PLAYERS);

const TABLE_CARDS = new StaticArray<u8>(HAND_MAX);
const TMP_PLAY = new StaticArray<u8>(HAND_MAX);
const BOT_MOVE = new StaticArray<u8>(HAND_MAX);
const SEAT_HAND = new StaticArray<u8>(HAND_MAX);
const OUT_BUF: usize = memory.data(STATE_LEN);

let humanCount: i32 = 1;
let seatCount: i32 = 4;
let soloBots: bool = true;
let phase: i32 = PH_SHUFFLE;
let round: i32 = 0;
let turn: i32 = 0;
let tableOwner: i32 = 255;
let tableLen: i32 = 0;
let tableType: i32 = COMBO_INVALID;
let tableHigh: i32 = 0;
// Card the opening play of the first round must contain (3♠, or the lowest dealt card); -1 = none.
let mustCard: i32 = -1;
let winner: i32 = 255;
let lastWinner: i32 = -1;
let toiTrangKind: i32 = TOI_NONE;

let evSeq: i32 = 0;
let evType: i32 = 0;
let evActor: i32 = 0;
let evTarget: i32 = 255;
let evBonus: i32 = 0;

let shuffleTimer: f32 = 0;
let botTimer: f32 = 0;
let turnTimerMs: f32 = 0;
let localSeat: i32 = 0;

function randBelow(n: i32): i32 {
  return <i32>((<u32>randU32()) % <u32>n);
}

function pushEvent(type: i32, actor: i32, target: i32, bonus: i32): void {
  evSeq = (evSeq + 1) & 0xffff;
  evType = type;
  evActor = actor;
  evTarget = target;
  evBonus = bonus;
}

function copySeatHand(seat: i32): i32 {
  const n = HAND_COUNTS[seat];
  const base = seat * HAND_MAX;
  for (let i = 0; i < n; i++) SEAT_HAND[i] = HANDS[base + i];
  return n;
}

function writeSeatHand(seat: i32, n: i32): void {
  HAND_COUNTS[seat] = n;
  const base = seat * HAND_MAX;
  for (let i = 0; i < n; i++) HANDS[base + i] = SEAT_HAND[i];
}

function buildStateFor(seat: i32): void {
  memory.fill(OUT_BUF, 0, STATE_LEN);
  store<u8>(OUT_BUF, <u8>MSG_STATE, 0);
  store<u8>(OUT_BUF, <u8>phase, OFF_PHASE);
  store<u8>(OUT_BUF, <u8>seatCount, OFF_SEATS);
  store<u8>(OUT_BUF, soloBots ? 1 : 0, OFF_BOTS);
  store<u8>(OUT_BUF, <u8>turn, OFF_TURN);
  store<u8>(OUT_BUF, <u8>tableOwner, OFF_TABLE_OWNER);
  store<u8>(OUT_BUF, <u8>(mustCard >= 0 ? mustCard : NO_CARD), OFF_MUST_CARD);
  store<u8>(OUT_BUF, <u8>winner, OFF_WINNER);
  store<u16>(OUT_BUF, <u16>round, OFF_ROUND);
  store<u16>(OUT_BUF, <u16>evSeq, OFF_EV_SEQ);
  store<u8>(OUT_BUF, <u8>evType, OFF_EV_TYPE);
  store<u8>(OUT_BUF, <u8>evActor, OFF_EV_ACTOR);
  store<u8>(OUT_BUF, <u8>evTarget, OFF_EV_TARGET);
  store<i8>(OUT_BUF, <i8>evBonus, OFF_EV_BONUS);

  for (let s = 0; s < MAX_PLAYERS; s++) {
    store<u8>(OUT_BUF + <usize>(OFF_COUNTS + s), <u8>HAND_COUNTS[s]);
    store<u8>(OUT_BUF + <usize>(OFF_PASSED + s), PASSED[s]);
    store<i32>(OUT_BUF + <usize>(OFF_SCORES + s * 4), SCORES[s]);
    store<u8>(OUT_BUF + <usize>(OFF_THOI + s), THOI[s]);
  }

  const myLen = HAND_COUNTS[seat];
  store<u8>(OUT_BUF + <usize>OFF_MY_LEN, <u8>myLen);
  const base = seat * HAND_MAX;
  for (let i = 0; i < myLen; i++) {
    store<u8>(OUT_BUF + <usize>(OFF_MY_HAND + i), HANDS[base + i]);
  }

  store<u8>(OUT_BUF + <usize>OFF_TBL_LEN, <u8>tableLen);
  store<u8>(OUT_BUF + <usize>OFF_TBL_TYPE, <u8>tableType);
  store<u8>(OUT_BUF + <usize>OFF_TBL_HIGH, <u8>tableHigh);
  for (let i = 0; i < tableLen; i++) {
    store<u8>(OUT_BUF + <usize>(OFF_TBL_CARDS + i), TABLE_CARDS[i]);
  }
  store<u8>(OUT_BUF + <usize>OFF_TOI_TRANG, <u8>toiTrangKind);
  store<u16>(OUT_BUF + <usize>OFF_SHUFFLE_MS, <u16>min(<i32>shuffleTimer, 65535));
  store<u16>(OUT_BUF + <usize>OFF_TURN_TIMER, <u16>Mathf.ceil(turnTimerMs / 1000));
}

function broadcastState(): void {
  buildStateFor(localSeat);
  viewOnState(OUT_BUF, STATE_LEN);
  for (let s = 0; s < humanCount; s++) {
    if (s == localSeat) continue;
    buildStateFor(s);
    netSendReliable(s, OUT_BUF, STATE_LEN);
  }
}

function startRound(r: i32): void {
  round = r;
  for (let i = 0; i < DECK_SIZE; i++) DECK[i] = <u8>i;
  for (let i = DECK_SIZE - 1; i > 0; i--) {
    const j = randBelow(i + 1);
    const tmp = DECK[i];
    DECK[i] = DECK[j];
    DECK[j] = tmp;
  }

  for (let s = 0; s < MAX_PLAYERS; s++) {
    HAND_COUNTS[s] = 0;
    PASSED[s] = 0;
    THOI[s] = 0;
  }

  let minCard: i32 = 99;
  let minSeat: i32 = 0;
  let holder3S: i32 = -1;

  for (let s = 0; s < seatCount; s++) {
    for (let k = 0; k < HAND_MAX; k++) {
      const card = DECK[s * HAND_MAX + k];
      SEAT_HAND[k] = card;
      if (<i32>card == 0) holder3S = s;
      if (<i32>card < minCard) {
        minCard = <i32>card;
        minSeat = s;
      }
    }
    sortCards(SEAT_HAND, HAND_MAX);
    writeSeatHand(s, HAND_MAX);
  }

  phase = PH_SHUFFLE;
  shuffleTimer = 0;
  botTimer = 0;
  turnTimerMs = 0;
  tableLen = 0;
  tableType = COMBO_INVALID;
  tableHigh = 0;
  tableOwner = 255;
  winner = 255;
  toiTrangKind = TOI_NONE;

  if (r == 0 || lastWinner < 0 || lastWinner >= seatCount) {
    // First game: whoever holds 3♠ leads with it. With 2-3 players 3♠ may be undealt, then
    // the holder of the lowest dealt card leads with that card.
    if (holder3S >= 0) {
      turn = holder3S;
      mustCard = 0;
    } else {
      turn = minSeat;
      mustCard = minCard;
    }
  } else {
    turn = lastWinner;
    mustCard = -1;
  }

  pushEvent(EV_DEAL, turn, 255, 0);
  broadcastState();
}

function finishRound(winSeat: i32, toiKind: i32): void {
  phase = PH_ROUND_OVER;
  turnTimerMs = 0;
  winner = winSeat;
  lastWinner = winSeat;
  toiTrangKind = toiKind;

  let totalGain = 0;
  for (let s = 0; s < seatCount; s++) {
    if (s == winSeat) continue;
    const n = copySeatHand(s);
    const thoi = toiKind != TOI_NONE ? 0 : calcThoiPenalty(SEAT_HAND, n);
    THOI[s] = <u8>min(thoi, 255);
    const loss = (toiKind != TOI_NONE ? 26 : n) + thoi;
    SCORES[s] -= loss;
    totalGain += loss;
  }
  SCORES[winSeat] += totalGain;

  pushEvent(toiKind != TOI_NONE ? EV_TOI_TRANG : EV_ROUND_WIN, winSeat, toiKind, totalGain);
  broadcastState();
}

function nextActiveSeat(from: i32): i32 {
  for (let step = 1; step <= seatCount; step++) {
    const s = (from + step) % seatCount;
    if (PASSED[s] == 0 && HAND_COUNTS[s] > 0) return s;
  }
  return from;
}

function clearTableFor(leadSeat: i32): void {
  tableLen = 0;
  tableType = COMBO_INVALID;
  tableHigh = 0;
  tableOwner = 255;
  for (let s = 0; s < seatCount; s++) PASSED[s] = 0;
  turn = leadSeat;
}

function removeCardsFromHand(seat: i32, cards: StaticArray<u8>, count: i32): bool {
  const n = copySeatHand(seat);
  for (let i = 0; i < count; i++) {
    const target = cards[i];
    let found = -1;
    for (let j = 0; j < n; j++) {
      if (SEAT_HAND[j] == target) {
        found = j;
        break;
      }
    }
    if (found < 0) return false;
    SEAT_HAND[found] = 255;
  }
  let w = 0;
  for (let j = 0; j < n; j++) {
    if (SEAT_HAND[j] != 255) SEAT_HAND[w++] = SEAT_HAND[j];
  }
  writeSeatHand(seat, w);
  return true;
}

function applyPlay(seat: i32, cards: StaticArray<u8>, count: i32): bool {
  if (phase != PH_PLAYING || seat != turn || count <= 0 || count > HAND_COUNTS[seat]) return false;

  const t = evalCombo(cards, count);
  if (t == COMBO_INVALID) return false;

  if (!containsCard(cards, count, mustCard)) return false;

  if (!canBeat(tableType, tableLen, tableHigh, evalType, evalLen, evalHigh)) return false;

  // Snapshot sorted copy for validation & table display
  for (let i = 0; i < count; i++) TMP_PLAY[i] = cards[i];
  sortCards(TMP_PLAY, count);
  for (let i = 1; i < count; i++) if (TMP_PLAY[i] == TMP_PLAY[i - 1]) return false;

  // Verify ownership before mutating state
  const oldCount = copySeatHand(seat);
  for (let i = 0; i < count; i++) {
    let ok = false;
    for (let j = 0; j < oldCount; j++) {
      if (SEAT_HAND[j] == TMP_PLAY[i]) {
        ok = true;
        break;
      }
    }
    if (!ok) return false;
  }

  // Classify special event / chop
  let ev = EV_PLAY;
  let target = 255;
  let bonus = 0;
  if (isChop(tableType, tableLen, tableHigh, evalType, evalLen)) {
    target = tableOwner;
    bonus = chopPoints(tableType, tableLen, tableHigh);
    if (target < seatCount && target != seat) {
      SCORES[seat] += bonus;
      SCORES[target] -= bonus;
    }
    if (tableType == COMBO_SINGLE && cardRank(tableHigh) == 12) ev = EV_CHAT_HEO;
    else if (tableType == COMBO_PAIR && cardRank(tableHigh) == 12) ev = EV_CHAT_DOI_HEO;
    else if (evalType == COMBO_FOUR) ev = EV_TU_QUY;
    else if (evalType == COMBO_CONSEC_PAIRS && evalLen >= 8) ev = EV_4_DOI_THONG;
    else ev = EV_3_DOI_THONG;
  } else if (evalType == COMBO_FOUR) {
    ev = EV_TU_QUY;
  } else if (evalType == COMBO_CONSEC_PAIRS && evalLen >= 8) {
    ev = EV_4_DOI_THONG;
  } else if (evalType == COMBO_CONSEC_PAIRS && evalLen == 6) {
    ev = EV_3_DOI_THONG;
  } else if ((evalType == COMBO_SINGLE || evalType == COMBO_PAIR) && cardRank(evalHigh) == 12) {
    ev = EV_HEO;
  }

  removeCardsFromHand(seat, TMP_PLAY, count);
  mustCard = -1;

  tableType = evalType;
  tableLen = evalLen;
  tableHigh = evalHigh;
  tableOwner = seat;
  for (let i = 0; i < count; i++) TABLE_CARDS[i] = TMP_PLAY[i];

  if (HAND_COUNTS[seat] == 0) {
    // If the final blow was also a special chop, keep that event or celebrate round win
    finishRound(seat, TOI_NONE);
    return true;
  }

  const next = nextActiveSeat(seat);
  if (next == seat) {
    clearTableFor(seat);
  } else {
    turn = next;
  }

  turnTimerMs = soloBots && turn > 0 ? 0 : TURN_TIMEOUT_MS;
  pushEvent(ev, seat, target, bonus);
  botTimer = 0;
  broadcastState();
  return true;
}

function applyPass(seat: i32): bool {
  if (phase != PH_PLAYING || seat != turn || tableLen == 0 || tableOwner == seat) return false;
  PASSED[seat] = 1;
  const next = nextActiveSeat(seat);
  if (next == tableOwner) {
    clearTableFor(tableOwner);
  } else {
    turn = next;
  }
  turnTimerMs = soloBots && turn > 0 ? 0 : TURN_TIMEOUT_MS;
  pushEvent(EV_PASS, seat, 255, 0);
  botTimer = 0;
  broadcastState();
  return true;
}

function enterPlayingAfterShuffle(): void {
  // Check Tới Trắng starting from turn seat
  for (let step = 0; step < seatCount; step++) {
    const s = (turn + step) % seatCount;
    const n = copySeatHand(s);
    const toi = checkToiTrang(SEAT_HAND, n, round == 0);
    if (toi != TOI_NONE) {
      finishRound(s, toi);
      return;
    }
  }
  phase = PH_PLAYING;
  botTimer = 0;
  turnTimerMs = soloBots && turn > 0 ? 0 : TURN_TIMEOUT_MS;
  broadcastState();
}

function playAutomaticTurn(): void {
  const seat = turn;
  const count = copySeatHand(seat);
  const moveLen = findBotMove(SEAT_HAND, count, tableType, tableLen, tableHigh, mustCard, BOT_MOVE);
  if (moveLen > 0 && applyPlay(seat, BOT_MOVE, moveLen)) return;
  if (applyPass(seat)) return;
  if (tableLen == 0 && count > 0) {
    let card = <i32>SEAT_HAND[0];
    if (mustCard >= 0) {
      for (let i = 0; i < count; i++) {
        if (<i32>SEAT_HAND[i] == mustCard) { card = mustCard; break; }
      }
    }
    BOT_MOVE[0] = <u8>card;
    applyPlay(seat, BOT_MOVE, 1);
  }
}

// ---------- Public Dealer Entrypoints ----------

export function dealerInit(players: i32, local: i32): void {
  localSeat = local;
  humanCount = max(1, min(MAX_PLAYERS, players));
  soloBots = humanCount == 1;
  seatCount = soloBots ? 4 : humanCount;
  lastWinner = -1;
  for (let s = 0; s < MAX_PLAYERS; s++) SCORES[s] = 0;
  startRound(0);
}

export function dealerUpdate(dt: f32): void {
  if (localSeat != 0) return;
  if (phase == PH_SHUFFLE) {
    shuffleTimer += dt;
    if (shuffleTimer >= SHUFFLE_MS) {
      enterPlayingAfterShuffle();
    }
    return;
  }
  if (phase != PH_PLAYING) return;
  if (soloBots && turn > 0) {
    botTimer += dt;
    if (botTimer >= 850) {
      botTimer = 0;
      playAutomaticTurn();
    }
    return;
  }
  const previousSeconds = <i32>Mathf.ceil(turnTimerMs / 1000);
  turnTimerMs = max<f32>(0, turnTimerMs - dt);
  if (turnTimerMs <= 0) {
    playAutomaticTurn();
  } else if (<i32>Mathf.ceil(turnTimerMs / 1000) != previousSeconds) {
    broadcastState();
  }
}

export function dealerHandle(from: i32, ptr: usize, len: i32): void {
  if (from < 0 || from >= humanCount || len <= 0) return;
  const kind = <i32>load<u8>(ptr, 0);
  if (kind == MSG_HELLO) {
    buildStateFor(from);
    netSendReliable(from, OUT_BUF, STATE_LEN);
    return;
  }
  if (kind == MSG_PLAY) {
    if (len < 2) return;
    const count = <i32>load<u8>(ptr, 1);
    if (count <= 0 || count > HAND_MAX || len < 2 + count) return;
    for (let i = 0; i < count; i++) TMP_PLAY[i] = load<u8>(ptr + <usize>(2 + i));
    applyPlay(from, TMP_PLAY, count);
    return;
  }
  if (kind == MSG_PASS) {
    applyPass(from);
    return;
  }
  if (kind == MSG_REMATCH && phase == PH_ROUND_OVER) {
    startRound(round + 1);
  }
}

// ---------- Test Hooks ----------

export function dealerDebugSkipShuffle(): void {
  if (phase == PH_SHUFFLE) enterPlayingAfterShuffle();
}

export function dealerDebugSetHand(seat: i32, ptr: usize, len: i32): void {
  if (seat < 0 || seat >= seatCount || len < 0 || len > HAND_MAX) return;
  for (let i = 0; i < len; i++) SEAT_HAND[i] = load<u8>(ptr + <usize>i);
  sortCards(SEAT_HAND, len);
  writeSeatHand(seat, len);
  broadcastState();
}

export function dealerDebugSetTurn(seat: i32, requiredCard: i32): void {
  if (seat < 0 || seat >= seatCount) return;
  turn = seat;
  turnTimerMs = soloBots && turn > 0 ? 0 : TURN_TIMEOUT_MS;
  mustCard = requiredCard >= 0 && requiredCard < DECK_SIZE ? requiredCard : -1;
  clearTableFor(seat);
  broadcastState();
}

export function dealerDebugTimer(): i32 {
  return <i32>Mathf.ceil(turnTimerMs / 1000);
}
