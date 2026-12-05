// Authoritative Catte dealer. Runs on seat 0 only: shuffles with rand_u32 (peers cannot predict
// the deck from the shared seed), validates every intent, runs bots and turn timeouts, and
// sends each seat a MSG_STATE that contains only that seat's own hand.
import { busPushState } from "./bus";
import { netSendReliable, randU32 } from "./host";
import { beats, botChoose, botUp, cardRank, countAces, isValidCard, lowestIdx, sortHand, trangKind, trangScore } from "./rules";
import {
  ACE_FINE, BOT_DELAY_MS, DECK_SIZE, EV_CHET_TUNG, EV_DEAL, EV_FOLD, EV_PLAY, EV_REVEAL, EV_THANG_TRANG,
  EV_THANG_TUNG, EV_TRICK_WIN, EV_WIN, FL_ACTED, FL_CHET, FL_FOLDED, FL_TON, FOLD_MARK, HAND_SIZE,
  MAX_PLAYERS, MSG_FOLD, MSG_HELLO, MSG_PLAY, MSG_REMATCH, MSG_STATE, NO_CARD, NO_SEAT, OFF_ACE_PEN,
  OFF_BOTS, OFF_COUNTS, OFF_DELTA, OFF_EV_ARG, OFF_EV_ACTOR, OFF_EV_SEQ, OFF_EV_TARGET, OFF_EV_TYPE,
  OFF_FLAGS, OFF_FOLDS, OFF_GAME_NO, OFF_HIGH_CARD, OFF_HIGH_SEAT, OFF_LEADER, OFF_MY_HAND, OFF_MY_LEN,
  OFF_PHASE, OFF_REVEAL, OFF_ROUND, OFF_SCORES, OFF_SEATS, OFF_SHUFFLE_MS, OFF_TIMER, OFF_TONS,
  OFF_TRANG_HAND, OFF_TRANG_KIND, OFF_TRICK, OFF_TURN, OFF_UP_HIST, OFF_WIN_KIND, OFF_WINNER, PH_OVER,
  PH_PLAY, PH_REVEAL, PH_SHUFFLE, REVEAL_MS, SHUFFLE_MS, SOLO_SEATS, STAKE, STATE_LEN, TRANG_NONE,
  TRICK_PAUSE_MS, TRICK_ROUNDS, TURN_TIMEOUT_MS, WIN_NONE, WIN_NORMAL, WIN_TRANG, WIN_TUNG,
} from "./shared";

const DECK = new StaticArray<u8>(DECK_SIZE);
const HANDS = new StaticArray<u8>(MAX_PLAYERS * HAND_SIZE);
const ORIG = new StaticArray<u8>(MAX_PLAYERS * HAND_SIZE);
const HAND_N = new StaticArray<i32>(MAX_PLAYERS);
const FOLDS = new StaticArray<i32>(MAX_PLAYERS);
const HAS_TON = new StaticArray<u8>(MAX_PLAYERS);
const CHET = new StaticArray<u8>(MAX_PLAYERS);
const ACTED = new StaticArray<u8>(MAX_PLAYERS);
const TRICK_FOLD = new StaticArray<u8>(MAX_PLAYERS);
const TRICK_CARD = new StaticArray<u8>(MAX_PLAYERS);
const TONS = new StaticArray<i32>(MAX_PLAYERS);
const SCORES = new StaticArray<i32>(MAX_PLAYERS);
const DELTA = new StaticArray<i32>(MAX_PLAYERS);
const ACE_PEN = new StaticArray<i32>(MAX_PLAYERS);
const REVEAL = new StaticArray<u8>(MAX_PLAYERS);
const UP_HIST = new StaticArray<u8>(MAX_PLAYERS * TRICK_ROUNDS);
const OUT_BUF: usize = memory.data(160);

let humanCount: i32 = 1;
let seatCount: i32 = SOLO_SEATS;
let soloBots: bool = true;
let phase: i32 = PH_SHUFFLE;
let round: i32 = 1;
let turn: i32 = NO_SEAT;
let leader: i32 = 0;
let highCard: i32 = NO_CARD;
let highSeat: i32 = NO_SEAT;
let winner: i32 = NO_SEAT;
let winKind: i32 = WIN_NONE;
let trangK: i32 = TRANG_NONE;
let lastWinner: i32 = -1;
let gameNo: i32 = 0;
let fast: bool = false;

let evSeq: i32 = 0;
let evType: i32 = 0;
let evActor: i32 = 0;
let evTarget: i32 = NO_SEAT;
let evArg: i32 = 0;

let shuffleTimer: f32 = 0;
let botTimer: f32 = 0;
let turnTimerMs: f32 = 0;
/** > 0 while a finished trick (or the round-6 reveal) stays on the table. */
let pauseTimer: f32 = 0;
let trickDone: bool = false;

function randBelow(n: i32): i32 {
  return <i32>((<u32>randU32()) % <u32>n);
}

function pushEvent(type: i32, actor: i32, target: i32, arg: i32): void {
  evSeq = (evSeq + 1) & 0xffff;
  evType = type;
  evActor = actor;
  evTarget = target;
  evArg = arg;
}

function isBot(seat: i32): bool {
  return soloBots && seat > 0;
}

/** Seat takes part in the current round (Chết Tùng seats sit out rounds 5-6). */
function isActive(seat: i32): bool {
  if (seat < 0 || seat >= seatCount) return false;
  return round <= 4 || CHET[seat] == 0;
}

function flagsOf(s: i32): i32 {
  let f = 0;
  if (HAS_TON[s] != 0) f |= FL_TON;
  if (CHET[s] != 0) f |= FL_CHET;
  if (ACTED[s] != 0) f |= FL_ACTED;
  if (TRICK_FOLD[s] != 0) f |= FL_FOLDED;
  return f;
}

function buildStateFor(seat: i32): void {
  memory.fill(OUT_BUF, 0, STATE_LEN);
  store<u8>(OUT_BUF, <u8>MSG_STATE, 0);
  store<u8>(OUT_BUF, <u8>phase, OFF_PHASE);
  store<u8>(OUT_BUF, <u8>seatCount, OFF_SEATS);
  store<u8>(OUT_BUF, soloBots ? 1 : 0, OFF_BOTS);
  store<u8>(OUT_BUF, <u8>round, OFF_ROUND);
  store<u8>(OUT_BUF, <u8>turn, OFF_TURN);
  store<u8>(OUT_BUF, <u8>leader, OFF_LEADER);
  store<u8>(OUT_BUF, <u8>highSeat, OFF_HIGH_SEAT);
  store<u8>(OUT_BUF, <u8>highCard, OFF_HIGH_CARD);
  store<u8>(OUT_BUF, <u8>winner, OFF_WINNER);
  store<u8>(OUT_BUF, <u8>winKind, OFF_WIN_KIND);
  store<u8>(OUT_BUF, <u8>trangK, OFF_TRANG_KIND);
  store<u16>(OUT_BUF, <u16>evSeq, OFF_EV_SEQ);
  store<u8>(OUT_BUF, <u8>evType, OFF_EV_TYPE);
  store<u8>(OUT_BUF, <u8>evActor, OFF_EV_ACTOR);
  store<u8>(OUT_BUF, <u8>evTarget, OFF_EV_TARGET);
  store<u8>(OUT_BUF, <u8>evArg, OFF_EV_ARG);
  store<u16>(OUT_BUF, <u16>(<i32>Mathf.ceil(turnTimerMs / 1000)), OFF_TIMER);
  store<u16>(OUT_BUF, <u16>min(<i32>shuffleTimer, 65535), OFF_SHUFFLE_MS);
  store<u16>(OUT_BUF, <u16>gameNo, OFF_GAME_NO);

  // Private: the receiving seat's own hand only.
  const myLen = seat >= 0 && seat < seatCount ? HAND_N[seat] : 0;
  store<u8>(OUT_BUF, <u8>myLen, OFF_MY_LEN);
  for (let i = 0; i < myLen; i++) store<u8>(OUT_BUF + <usize>(OFF_MY_HAND + i), HANDS[seat * HAND_SIZE + i]);

  const over = phase == PH_OVER;
  for (let s = 0; s < MAX_PLAYERS; s++) {
    const p = OUT_BUF + <usize>s;
    store<u8>(p, <u8>HAND_N[s], OFF_COUNTS);
    store<u8>(p, <u8>FOLDS[s], OFF_FOLDS);
    store<u8>(p, <u8>flagsOf(s), OFF_FLAGS);
    store<u8>(p, TRICK_CARD[s], OFF_TRICK);
    store<u8>(p, <u8>TONS[s], OFF_TONS);
    store<i32>(OUT_BUF + <usize>(s * 4), SCORES[s], OFF_SCORES);
    store<i32>(OUT_BUF + <usize>(s * 4), DELTA[s], OFF_DELTA);
    store<u8>(p, over ? <u8>ACE_PEN[s] : 0, OFF_ACE_PEN);
    store<u8>(p, REVEAL[s], OFF_REVEAL);
  }
  for (let i = 0; i < MAX_PLAYERS * TRICK_ROUNDS; i++) {
    store<u8>(OUT_BUF + <usize>i, UP_HIST[i], OFF_UP_HIST);
  }
  for (let i = 0; i < HAND_SIZE; i++) {
    const c = over && winKind == WIN_TRANG && winner < seatCount ? ORIG[winner * HAND_SIZE + i] : <u8>NO_CARD;
    store<u8>(OUT_BUF + <usize>i, c, OFF_TRANG_HAND);
  }
}

function broadcastState(): void {
  // Seat 0 is the dealer itself: its state goes through the local loopback bus.
  buildStateFor(0);
  busPushState(OUT_BUF, STATE_LEN);
  for (let s = 1; s < humanCount; s++) {
    buildStateFor(s);
    netSendReliable(s, OUT_BUF, STATE_LEN);
  }
}

function resetTurnTimer(): void {
  turnTimerMs = turn != NO_SEAT && !isBot(turn) ? TURN_TIMEOUT_MS : 0;
  botTimer = 0;
}

function startGame(): void {
  gameNo = (gameNo + 1) & 0xffff;
  for (let i = 0; i < DECK_SIZE; i++) DECK[i] = <u8>i;
  for (let i = DECK_SIZE - 1; i > 0; i--) {
    const j = randBelow(i + 1);
    const tmp = DECK[i];
    DECK[i] = DECK[j];
    DECK[j] = tmp;
  }
  leader = lastWinner >= 0 && lastWinner < seatCount ? lastWinner : 0;
  for (let s = 0; s < MAX_PLAYERS; s++) {
    HAND_N[s] = 0;
    FOLDS[s] = 0;
    HAS_TON[s] = 0;
    CHET[s] = 0;
    ACTED[s] = 0;
    TRICK_FOLD[s] = 0;
    TRICK_CARD[s] = <u8>NO_CARD;
    TONS[s] = 0;
    DELTA[s] = 0;
    ACE_PEN[s] = 0;
    REVEAL[s] = <u8>NO_CARD;
  }
  for (let i = 0; i < MAX_PLAYERS * TRICK_ROUNDS; i++) UP_HIST[i] = <u8>NO_CARD;
  // Deal one card at a time, starting with the leader.
  for (let k = 0; k < HAND_SIZE * seatCount; k++) {
    const s = (leader + k) % seatCount;
    HANDS[s * HAND_SIZE + HAND_N[s]] = DECK[k];
    HAND_N[s]++;
  }
  for (let s = 0; s < seatCount; s++) {
    sortHand(HANDS, s * HAND_SIZE, HAND_SIZE);
    for (let i = 0; i < HAND_SIZE; i++) ORIG[s * HAND_SIZE + i] = HANDS[s * HAND_SIZE + i];
  }
  phase = PH_SHUFFLE;
  round = 1;
  turn = NO_SEAT;
  highCard = NO_CARD;
  highSeat = NO_SEAT;
  winner = NO_SEAT;
  winKind = WIN_NONE;
  trangK = TRANG_NONE;
  shuffleTimer = 0;
  pauseTimer = 0;
  trickDone = false;
  turnTimerMs = 0;
  pushEvent(EV_DEAL, leader, NO_SEAT, 0);
  broadcastState();
}

function startTrick(lead: i32): void {
  leader = lead;
  turn = lead;
  highCard = NO_CARD;
  highSeat = NO_SEAT;
  trickDone = false;
  pauseTimer = 0;
  for (let s = 0; s < MAX_PLAYERS; s++) {
    ACTED[s] = 0;
    TRICK_FOLD[s] = 0;
    TRICK_CARD[s] = <u8>NO_CARD;
  }
  resetTurnTimer();
}

/** After the shuffle: check Thắng Trắng (best hand wins), else start round 1. */
function afterShuffle(): void {
  let best = 0;
  let bestSeat = -1;
  for (let step = 0; step < seatCount; step++) {
    const s = (leader + step) % seatCount;
    const sc = trangScore(HANDS, s * HAND_SIZE, HAND_N[s]);
    if (sc > best) {
      best = sc;
      bestSeat = s;
    }
  }
  if (bestSeat >= 0) {
    trangK = trangKind(best);
    finishGame(bestSeat, WIN_TRANG);
    return;
  }
  phase = PH_PLAY;
  round = 1;
  startTrick(leader);
  broadcastState();
}

function finishGame(w: i32, kind: i32): void {
  phase = PH_OVER;
  turn = NO_SEAT;
  turnTimerMs = 0;
  pauseTimer = 0;
  winner = w;
  winKind = kind;
  lastWinner = w;
  let gain = 0;
  for (let s = 0; s < seatCount; s++) {
    if (s == w) continue;
    let loss = STAKE;
    if (kind == WIN_TRANG) loss = STAKE * 2;
    else if (CHET[s] != 0) loss = STAKE * 2 + ACE_PEN[s] * ACE_FINE;
    DELTA[s] = -loss;
    SCORES[s] -= loss;
    gain += loss;
  }
  DELTA[w] = gain;
  SCORES[w] += gain;
  const ev = kind == WIN_TRANG ? EV_THANG_TRANG : kind == WIN_TUNG ? EV_THANG_TUNG : EV_WIN;
  pushEvent(ev, w, NO_SEAT, kind == WIN_TRANG ? trangK : gain);
  broadcastState();
}

function removeFromHand(seat: i32, idx: i32): void {
  const base = seat * HAND_SIZE;
  const n = HAND_N[seat];
  for (let i = idx; i < n - 1; i++) HANDS[base + i] = HANDS[base + i + 1];
  HANDS[base + n - 1] = <u8>NO_CARD;
  HAND_N[seat] = n - 1;
}

function findInHand(seat: i32, card: i32): i32 {
  const base = seat * HAND_SIZE;
  for (let i = 0; i < HAND_N[seat]; i++) if (<i32>HANDS[base + i] == card) return i;
  return -1;
}

function nextToAct(from: i32): i32 {
  for (let step = 1; step < seatCount; step++) {
    const s = (from + step) % seatCount;
    if (isActive(s) && ACTED[s] == 0) return s;
  }
  return NO_SEAT;
}

/** Validates and applies a face-up play (`up`) or a hidden fold of `card` by `seat`. */
function applyAction(seat: i32, card: i32, up: bool): bool {
  if (phase != PH_PLAY || trickDone || seat != turn || !isActive(seat) || ACTED[seat] != 0) return false;
  if (!isValidCard(card)) return false;
  const idx = findInHand(seat, card);
  if (idx < 0) return false;
  const leading = highCard == NO_CARD;
  if (up) {
    if (!beats(card, highCard)) return false;
  } else if (leading) {
    return false; // the leader must lead face up
  }

  removeFromHand(seat, idx);
  ACTED[seat] = 1;
  if (up) {
    TRICK_CARD[seat] = <u8>card;
    highCard = card;
    highSeat = seat;
    UP_HIST[seat * TRICK_ROUNDS + round - 1] = <u8>card;
    pushEvent(EV_PLAY, seat, NO_SEAT, card);
  } else {
    TRICK_FOLD[seat] = 1;
    FOLDS[seat]++;
    UP_HIST[seat * TRICK_ROUNDS + round - 1] = <u8>FOLD_MARK;
    pushEvent(EV_FOLD, seat, NO_SEAT, round);
  }

  const next = nextToAct(seat);
  if (next == NO_SEAT) {
    turn = NO_SEAT;
    turnTimerMs = 0;
    trickDone = true;
    pauseTimer = TRICK_PAUSE_MS;
    broadcastState();
    if (fast) resolveTrick();
  } else {
    turn = next;
    resetTurnTimer();
    broadcastState();
  }
  return true;
}

function resolveTrick(): void {
  if (!trickDone) return;
  trickDone = false;
  pauseTimer = 0;
  const w = highSeat;
  TONS[w]++;
  if (round <= 4) HAS_TON[w] = 1;

  if (round < 4) {
    round++;
    startTrick(w);
    pushEvent(EV_TRICK_WIN, w, NO_SEAT, round - 1);
    broadcastState();
    return;
  }

  if (round == 4) {
    // Chết Tùng: no Tồn in rounds 1-4.
    let mask = 0;
    let alive = 0;
    for (let s = 0; s < seatCount; s++) {
      if (HAS_TON[s] == 0) {
        CHET[s] = 1;
        mask |= 1 << s;
        // Every Át never played face up (still held or folded) is fined.
        ACE_PEN[s] = countAces(ORIG, s * HAND_SIZE, HAND_SIZE) - upAces(s);
      } else {
        alive++;
      }
    }
    if (alive <= 1) {
      finishGame(w, WIN_TUNG);
      return;
    }
    round = 5;
    startTrick(w);
    if (mask != 0) pushEvent(EV_CHET_TUNG, w, NO_SEAT, mask);
    else pushEvent(EV_TRICK_WIN, w, NO_SEAT, 4);
    broadcastState();
    return;
  }

  // Round 5 done: round 6 reveal. The Chưng winner turns their last card first; a survivor
  // with a higher card of the same suit takes the game, else the Chưng winner wins.
  round = 6;
  leader = w;
  turn = NO_SEAT;
  for (let s = 0; s < MAX_PLAYERS; s++) {
    ACTED[s] = 0;
    TRICK_FOLD[s] = 0;
    TRICK_CARD[s] = <u8>NO_CARD;
  }
  const leadCard = <i32>HANDS[w * HAND_SIZE];
  let bestSeat = w;
  let bestCard = leadCard;
  for (let step = 0; step < seatCount; step++) {
    const s = (w + step) % seatCount;
    if (!isActive(s) || HAND_N[s] <= 0) continue;
    const c = <i32>HANDS[s * HAND_SIZE];
    REVEAL[s] = <u8>c;
    TRICK_CARD[s] = <u8>c;
    HAND_N[s] = 0;
    HANDS[s * HAND_SIZE] = <u8>NO_CARD;
    if (s != w && beats(c, bestCard)) {
      bestCard = c;
      bestSeat = s;
    }
  }
  highCard = bestCard;
  highSeat = bestSeat;
  phase = PH_REVEAL;
  pauseTimer = REVEAL_MS;
  pushEvent(EV_REVEAL, w, bestSeat, leadCard);
  broadcastState();
  if (fast) finishGame(bestSeat, WIN_NORMAL);
}

function upAces(seat: i32): i32 {
  let c = 0;
  for (let r = 0; r < TRICK_ROUNDS; r++) {
    const v = <i32>UP_HIST[seat * TRICK_ROUNDS + r];
    if (isValidCard(v) && cardRank(v) == 12) c++;
  }
  return c;
}

/** Bot move or timeout move for the seat on turn. */
function autoAct(useBot: bool): void {
  const seat = turn;
  if (seat == NO_SEAT) return;
  const n = HAND_N[seat];
  if (n <= 0) return;
  const base = seat * HAND_SIZE;
  const leading = highCard == NO_CARD;
  let idx: i32;
  let up: bool;
  if (useBot) {
    idx = botChoose(HANDS, base, n, leading, highCard, round, HAS_TON[seat] != 0);
    up = botUp;
  } else {
    // Timeout: lead the lowest card face up, otherwise fold the lowest card.
    idx = lowestIdx(HANDS, base, n);
    up = leading;
  }
  if (idx < 0 || idx >= n) idx = 0;
  const card = <i32>HANDS[base + idx];
  if (applyAction(seat, card, up)) return;
  // Safety net: any legal action, so the table never hangs.
  if (applyAction(seat, card, !up)) return;
  for (let i = 0; i < HAND_N[seat]; i++) {
    const c = <i32>HANDS[base + i];
    if (applyAction(seat, c, true) || applyAction(seat, c, false)) return;
  }
}

// ---------- Public entry points ----------

export function dealerInit(players: i32): void {
  humanCount = max(1, min(MAX_PLAYERS, players));
  soloBots = humanCount == 1;
  seatCount = soloBots ? SOLO_SEATS : humanCount;
  lastWinner = -1;
  gameNo = 0;
  for (let s = 0; s < MAX_PLAYERS; s++) SCORES[s] = 0;
  startGame();
}

export function dealerUpdate(dt: f32): void {
  if (phase == PH_SHUFFLE) {
    shuffleTimer += dt;
    if (shuffleTimer >= SHUFFLE_MS) afterShuffle();
    return;
  }
  if (phase == PH_REVEAL) {
    pauseTimer -= dt;
    if (pauseTimer <= 0) finishGame(highSeat, WIN_NORMAL);
    return;
  }
  if (phase != PH_PLAY) return;
  if (trickDone) {
    pauseTimer -= dt;
    if (pauseTimer <= 0) resolveTrick();
    return;
  }
  if (turn == NO_SEAT) return;
  if (isBot(turn)) {
    botTimer += dt;
    if (botTimer >= (fast ? 0 : BOT_DELAY_MS)) {
      botTimer = 0;
      autoAct(true);
    }
    return;
  }
  const before = <i32>Mathf.ceil(turnTimerMs / 1000);
  turnTimerMs = max<f32>(0, turnTimerMs - dt);
  if (turnTimerMs <= 0) autoAct(false);
  else if (<i32>Mathf.ceil(turnTimerMs / 1000) != before) broadcastState();
}

/** Intent from `from` (host-assigned index). Malformed or illegal messages are ignored. */
export function dealerHandle(from: i32, ptr: usize, len: i32): void {
  if (from < 0 || from >= humanCount || len <= 0) return;
  const kind = <i32>load<u8>(ptr);
  if (kind == MSG_HELLO) {
    if (len != 1 || from == 0) return;
    buildStateFor(from);
    netSendReliable(from, OUT_BUF, STATE_LEN);
    return;
  }
  if (kind == MSG_PLAY || kind == MSG_FOLD) {
    if (len != 2) return;
    applyAction(from, <i32>load<u8>(ptr, 1), kind == MSG_PLAY);
    return;
  }
  if (kind == MSG_REMATCH) {
    if (len != 1 || phase != PH_OVER) return;
    startGame();
  }
}

// ---------- Test hooks ----------

export function dealerDebugSetFast(on: bool): void {
  fast = on;
}

export function dealerDebugSkipShuffle(): void {
  if (phase == PH_SHUFFLE) afterShuffle();
}

/** Replaces `seat`'s hand (and its dealt hand) with `len` cards at `ptr`. */
export function dealerDebugSetHand(seat: i32, ptr: usize, len: i32): void {
  if (seat < 0 || seat >= seatCount || len < 0 || len > HAND_SIZE) return;
  for (let i = 0; i < HAND_SIZE; i++) {
    const c = i < len ? load<u8>(ptr + <usize>i) : <u8>NO_CARD;
    HANDS[seat * HAND_SIZE + i] = c;
    ORIG[seat * HAND_SIZE + i] = c;
  }
  HAND_N[seat] = len;
  sortHand(HANDS, seat * HAND_SIZE, len);
  broadcastState();
}

/** Restarts the current round with `seat` leading. */
export function dealerDebugSetLead(seat: i32): void {
  if (seat < 0 || seat >= seatCount || phase != PH_PLAY) return;
  startTrick(seat);
  broadcastState();
}

export function dealerDebugTimer(): i32 {
  return <i32>Mathf.ceil(turnTimerMs / 1000);
}

export function dealerDebugHandCard(seat: i32, i: i32): i32 {
  if (seat < 0 || seat >= seatCount || i < 0 || i >= HAND_N[seat]) return -1;
  return <i32>HANDS[seat * HAND_SIZE + i];
}
