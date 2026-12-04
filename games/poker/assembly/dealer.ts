// Authoritative Texas Hold'em dealer. Only seat 0 mutates match state.
import { estimateEquity, evaluateBest } from "./rules";
import { viewOnState } from "./view";
import {
  ACT_ALL_IN, ACT_CHECK_CALL, ACT_FOLD, ACT_RAISE, BIG_BLIND, BOARD_CARDS, DECK_SIZE,
  EV_ACTION, EV_DEAL, EV_FLOP, EV_RIVER, EV_SHOWDOWN, EV_TURN, EV_WIN, HAND_HIGH_CARD,
  MAX_PLAYERS, MSG_ACTION, MSG_HELLO, MSG_NEXT_HAND, MSG_STATE, NO_CARD, NO_SEAT,
  OFF_ALL_IN, OFF_BOARD, OFF_BOARD_LEN, OFF_BOTS, OFF_BUTTON, OFF_CONTRIBUTIONS,
  OFF_CURRENT_BET, OFF_EV_ACTOR, OFF_EV_SEQ, OFF_EV_TYPE, OFF_FOLDED, OFF_HAND_NO,
  OFF_HOLES, OFF_MIN_RAISE, OFF_PHASE, OFF_POT, OFF_SEATS, OFF_STACKS, OFF_STREET_BETS,
  OFF_TURN, OFF_TURN_TIMER, OFF_WIN_CATEGORY, OFF_WINNER, PH_FLOP, PH_PREFLOP, PH_RIVER, PH_SHOWDOWN,
  PH_TOURNAMENT_OVER, PH_TURN, PH_WAIT, SMALL_BLIND, STARTING_STACK, STATE_LEN,
  TURN_TIMEOUT_MS, isBettingPhase,
} from "./shared";
import { netSendReliable, randU32 } from "./host";

const DECK = new StaticArray<u8>(DECK_SIZE);
const HOLES = new StaticArray<u8>(MAX_PLAYERS * 2);
const BOARD = new StaticArray<u8>(BOARD_CARDS);
const STACK = new StaticArray<i32>(MAX_PLAYERS);
const STREET_BET = new StaticArray<i32>(MAX_PLAYERS);
const CONTRIBUTION = new StaticArray<i32>(MAX_PLAYERS);
const FOLDED = new StaticArray<u8>(MAX_PLAYERS);
const ALL_IN = new StaticArray<u8>(MAX_PLAYERS);
const ACTED = new StaticArray<u8>(MAX_PLAYERS);
const SCORE = new StaticArray<i32>(MAX_PLAYERS);
const OUT_BUF: usize = memory.data(STATE_LEN);
const HAND_BUF = new StaticArray<u8>(7);

const BOT_FOLD_BUFFER: i32 = 4;
const BOT_RAISE_EDGE: i32 = 24;
const BOT_BASE_RAISE_EQUITY: i32 = 68;
const BOT_EQUITY_SAMPLES: i32 = 128;

let humanCount: i32 = 1;
let seatCount: i32 = MAX_PLAYERS;
let bots: bool = true;
let phase: i32 = PH_WAIT;
let button: i32 = NO_SEAT;
let turn: i32 = NO_SEAT;
let winner: i32 = NO_SEAT;
let winnerCategory: i32 = HAND_HIGH_CARD;
let boardLen: i32 = 0;
let currentBet: i32 = 0;
let minRaise: i32 = BIG_BLIND;
let deckPos: i32 = 0;
let handNo: i32 = 0;
let eventSeq: i32 = 0;
let eventType: i32 = 0;
let eventActor: i32 = NO_SEAT;
let botDelay: f32 = 0;
let turnTimerMs: f32 = 0;
let dealerSeat: i32 = 0;
let localSeed: i32 = 1;

function randBelow(n: i32): i32 {
  if (n <= 1) return 0;
  return <i32>((<u32>randU32()) % <u32>n);
}

function pushEvent(kind: i32, actor: i32, category: i32 = HAND_HIGH_CARD): void {
  eventSeq = (eventSeq + 1) & 0xffff;
  eventType = kind;
  eventActor = actor;
  if (kind == EV_WIN || kind == EV_SHOWDOWN) winnerCategory = category;
}

function potSize(): i32 {
  let total = 0;
  for (let s = 0; s < seatCount; s++) total += CONTRIBUTION[s];
  return total;
}

function activeCount(): i32 {
  let count = 0;
  for (let s = 0; s < seatCount; s++) if (FOLDED[s] == 0) count++;
  return count;
}

function hasChipsCount(): i32 {
  let count = 0;
  for (let s = 0; s < seatCount; s++) if (STACK[s] > 0) count++;
  return count;
}

function nextSeat(from: i32, requireChips: bool = false): i32 {
  for (let step = 1; step <= seatCount; step++) {
    const s = (from + step + seatCount) % seatCount;
    if (!requireChips || STACK[s] > 0) return s;
  }
  return from;
}

function nextActor(from: i32): i32 {
  for (let step = 1; step <= seatCount; step++) {
    const s = (from + step + seatCount) % seatCount;
    if (FOLDED[s] == 0 && ALL_IN[s] == 0 && STACK[s] > 0 &&
        (ACTED[s] == 0 || STREET_BET[s] < currentBet)) return s;
  }
  return NO_SEAT;
}

function buildStateFor(seat: i32): void {
  memory.fill(OUT_BUF, 0, STATE_LEN);
  store<u8>(OUT_BUF, <u8>MSG_STATE, 0);
  store<u8>(OUT_BUF, <u8>phase, OFF_PHASE);
  store<u8>(OUT_BUF, <u8>seatCount, OFF_SEATS);
  store<u8>(OUT_BUF, bots ? 1 : 0, OFF_BOTS);
  store<u8>(OUT_BUF, <u8>button, OFF_BUTTON);
  store<u8>(OUT_BUF, <u8>turn, OFF_TURN);
  store<u8>(OUT_BUF, <u8>winner, OFF_WINNER);
  store<u8>(OUT_BUF, <u8>boardLen, OFF_BOARD_LEN);
  store<u16>(OUT_BUF, <u16>eventSeq, OFF_EV_SEQ);
  store<u8>(OUT_BUF, <u8>eventType, OFF_EV_TYPE);
  store<u8>(OUT_BUF, <u8>eventActor, OFF_EV_ACTOR);
  store<u8>(OUT_BUF, <u8>winnerCategory, OFF_WIN_CATEGORY);
  store<u16>(OUT_BUF, <u16>currentBet, OFF_CURRENT_BET);
  store<u16>(OUT_BUF, <u16>minRaise, OFF_MIN_RAISE);
  store<u32>(OUT_BUF, <u32>potSize(), OFF_POT);
  store<u16>(OUT_BUF, <u16>handNo, OFF_HAND_NO);
  store<u16>(OUT_BUF, <u16>Mathf.ceil(turnTimerMs / 1000), OFF_TURN_TIMER);

  for (let s = 0; s < MAX_PLAYERS; s++) {
    store<u32>(OUT_BUF + <usize>(OFF_STACKS + s * 4), <u32>STACK[s]);
    store<u16>(OUT_BUF + <usize>(OFF_STREET_BETS + s * 2), <u16>STREET_BET[s]);
    store<u32>(OUT_BUF + <usize>(OFF_CONTRIBUTIONS + s * 4), <u32>CONTRIBUTION[s]);
    store<u8>(OUT_BUF + <usize>(OFF_FOLDED + s), FOLDED[s]);
    store<u8>(OUT_BUF + <usize>(OFF_ALL_IN + s), ALL_IN[s]);
    const reveal = s == seat || ((phase == PH_SHOWDOWN || phase == PH_TOURNAMENT_OVER) && FOLDED[s] == 0);
    store<u8>(OUT_BUF + <usize>(OFF_HOLES + s * 2), reveal ? HOLES[s * 2] : <u8>NO_CARD);
    store<u8>(OUT_BUF + <usize>(OFF_HOLES + s * 2 + 1), reveal ? HOLES[s * 2 + 1] : <u8>NO_CARD);
  }
  for (let i = 0; i < BOARD_CARDS; i++) {
    store<u8>(OUT_BUF + <usize>(OFF_BOARD + i), i < boardLen ? BOARD[i] : <u8>NO_CARD);
  }
}

function broadcastState(): void {
  buildStateFor(dealerSeat);
  viewOnState(OUT_BUF, STATE_LEN);
  for (let s = 0; s < humanCount; s++) {
    if (s == dealerSeat) continue;
    buildStateFor(s);
    netSendReliable(s, OUT_BUF, STATE_LEN);
  }
}

function takeFromStack(seat: i32, amount: i32): i32 {
  const paid = min(max(amount, 0), STACK[seat]);
  STACK[seat] -= paid;
  STREET_BET[seat] += paid;
  CONTRIBUTION[seat] += paid;
  if (STACK[seat] == 0) ALL_IN[seat] = 1;
  return paid;
}

function drawCard(): i32 {
  if (deckPos >= DECK_SIZE) return 0;
  return <i32>DECK[deckPos++];
}

function shuffleDeck(): void {
  for (let i = 0; i < DECK_SIZE; i++) DECK[i] = <u8>i;
  for (let i = DECK_SIZE - 1; i > 0; i--) {
    const j = randBelow(i + 1);
    const temp = DECK[i];
    DECK[i] = DECK[j];
    DECK[j] = temp;
  }
  deckPos = 0;
}

function dealCommunity(count: i32): void {
  if (deckPos < DECK_SIZE) drawCard(); // burn
  for (let i = 0; i < count && boardLen < BOARD_CARDS; i++) BOARD[boardLen++] = <u8>drawCard();
}

function evaluateSeat(seat: i32): i32 {
  HAND_BUF[0] = HOLES[seat * 2];
  HAND_BUF[1] = HOLES[seat * 2 + 1];
  for (let i = 0; i < boardLen; i++) HAND_BUF[i + 2] = BOARD[i];
  return evaluateBest(HAND_BUF, boardLen + 2);
}

function finishTournament(champ: i32): void {
  winner = champ;
  turn = NO_SEAT;
  turnTimerMs = 0;
  phase = PH_TOURNAMENT_OVER;
  pushEvent(EV_WIN, champ, HAND_HIGH_CARD);
  broadcastState();
}

function settleSoleSurvivor(seat: i32): void {
  const pot = potSize();
  STACK[seat] += pot;
  winner = seat;
  turn = NO_SEAT;
  turnTimerMs = 0;
  phase = PH_SHOWDOWN;
  const score = evaluateSeat(seat);
  pushEvent(EV_WIN, seat, (score >> 24) & 15);
  broadcastState();
}

function settleShowdown(): void {
  phase = PH_SHOWDOWN;
  turn = NO_SEAT;
  turnTimerMs = 0;
  let best = -1;
  winner = NO_SEAT;
  for (let s = 0; s < seatCount; s++) {
    SCORE[s] = FOLDED[s] == 0 ? evaluateSeat(s) : -1;
    if (SCORE[s] > best) {
      best = SCORE[s];
      winner = s;
    }
  }
  winnerCategory = best >= 0 ? ((best >> 24) & 15) : HAND_HIGH_CARD;

  let previousTier = 0;
  while (true) {
    let tier = 0;
    for (let s = 0; s < seatCount; s++) {
      const contribution = CONTRIBUTION[s];
      if (contribution > previousTier && (tier == 0 || contribution < tier)) tier = contribution;
    }
    if (tier == 0) break;

    let contributors = 0;
    let sideBest = -1;
    let winners = 0;
    for (let s = 0; s < seatCount; s++) {
      if (CONTRIBUTION[s] >= tier) {
        contributors++;
        if (FOLDED[s] == 0 && SCORE[s] > sideBest) {
          sideBest = SCORE[s];
          winners = 1;
        } else if (FOLDED[s] == 0 && SCORE[s] == sideBest) winners++;
      }
    }
    const sidePot = (tier - previousTier) * contributors;
    if (winners > 0) {
      const share = sidePot / winners;
      let remainder = sidePot - share * winners;
      for (let step = 1; step <= seatCount; step++) {
        const s = (button + step) % seatCount;
        if (CONTRIBUTION[s] >= tier && FOLDED[s] == 0 && SCORE[s] == sideBest) {
          STACK[s] += share;
          if (remainder > 0) {
            STACK[s]++;
            remainder--;
          }
        }
      }
    }
    previousTier = tier;
  }
  pushEvent(EV_SHOWDOWN, winner, winnerCategory);
  broadcastState();
}

function roundComplete(): bool {
  for (let s = 0; s < seatCount; s++) {
    if (FOLDED[s] != 0 || ALL_IN[s] != 0) continue;
    if (ACTED[s] == 0 || STREET_BET[s] < currentBet) return false;
  }
  return true;
}

function advanceStreet(): void {
  if (phase == PH_RIVER) {
    settleShowdown();
    return;
  }
  if (phase == PH_PREFLOP) {
    dealCommunity(3);
    phase = PH_FLOP;
    pushEvent(EV_FLOP, NO_SEAT);
  } else if (phase == PH_FLOP) {
    dealCommunity(1);
    phase = PH_TURN;
    pushEvent(EV_TURN, NO_SEAT);
  } else {
    dealCommunity(1);
    phase = PH_RIVER;
    pushEvent(EV_RIVER, NO_SEAT);
  }
  currentBet = 0;
  minRaise = BIG_BLIND;
  for (let s = 0; s < seatCount; s++) {
    STREET_BET[s] = 0;
    ACTED[s] = 0;
  }
  turn = nextActor(seatCount == 2 ? (button + seatCount - 1) % seatCount : button);
  if (turn == NO_SEAT) {
    turnTimerMs = 0;
    broadcastState();
    advanceStreet();
    return;
  }
  turnTimerMs = TURN_TIMEOUT_MS;
  botDelay = 0;
  broadcastState();
}

function settleAfterAction(actor: i32): void {
  if (activeCount() == 1) {
    for (let s = 0; s < seatCount; s++) if (FOLDED[s] == 0) { settleSoleSurvivor(s); return; }
  }
  if (roundComplete()) {
    advanceStreet();
    return;
  }
  turn = nextActor(actor);
  if (turn == NO_SEAT) {
    turnTimerMs = 0;
    advanceStreet();
    return;
  }
  turnTimerMs = TURN_TIMEOUT_MS;
  botDelay = 0;
  broadcastState();
}

function doFold(seat: i32): void {
  FOLDED[seat] = 1;
  ACTED[seat] = 1;
  pushEvent(EV_ACTION, seat);
  settleAfterAction(seat);
}

function doCheckCall(seat: i32): void {
  const owing = max(0, currentBet - STREET_BET[seat]);
  takeFromStack(seat, owing);
  ACTED[seat] = 1;
  pushEvent(EV_ACTION, seat);
  settleAfterAction(seat);
}

function doRaise(seat: i32, requestedTarget: i32): void {
  const oldBet = currentBet;
  const maxTarget = STREET_BET[seat] + STACK[seat];
  const target = min(requestedTarget, maxTarget);
  const raiseSize = target - oldBet;
  if (target <= oldBet || raiseSize < minRaise && target != maxTarget) return;

  takeFromStack(seat, target - STREET_BET[seat]);
  currentBet = target;
  const fullRaise = raiseSize >= minRaise;
  if (fullRaise) {
    minRaise = raiseSize;
    for (let s = 0; s < seatCount; s++) ACTED[s] = 0;
  }
  ACTED[seat] = 1;
  pushEvent(EV_ACTION, seat);
  settleAfterAction(seat);
}

function applyAction(seat: i32, action: i32, amount: i32): void {
  if (!isBettingPhase(phase) || seat != turn || FOLDED[seat] != 0 || ALL_IN[seat] != 0) return;
  if (action == ACT_FOLD) {
    doFold(seat);
    return;
  }
  if (action == ACT_CHECK_CALL) {
    doCheckCall(seat);
    return;
  }
  if (action == ACT_RAISE) {
    doRaise(seat, amount);
    return;
  }
  if (action == ACT_ALL_IN && STACK[seat] > 0) {
    const target = STREET_BET[seat] + STACK[seat];
    if (target > currentBet) doRaise(seat, target);
    else doCheckCall(seat);
  }
}

function postBlind(seat: i32, blind: i32): void {
  const paid = takeFromStack(seat, blind);
  if (paid > currentBet) currentBet = paid;
}

function startHand(): void {
  if (hasChipsCount() <= 1) {
    for (let s = 0; s < seatCount; s++) if (STACK[s] > 0) { finishTournament(s); return; }
  }

  if (button == NO_SEAT) button = 0;
  else button = nextSeat(button, true);
  phase = PH_PREFLOP;
  winner = NO_SEAT;
  winnerCategory = HAND_HIGH_CARD;
  boardLen = 0;
  currentBet = 0;
  minRaise = BIG_BLIND;
  handNo++;
  botDelay = 0;
  for (let s = 0; s < MAX_PLAYERS; s++) {
    STREET_BET[s] = 0;
    CONTRIBUTION[s] = 0;
    FOLDED[s] = s < seatCount && STACK[s] > 0 ? 0 : 1;
    ALL_IN[s] = 0;
    ACTED[s] = 0;
    HOLES[s * 2] = <u8>NO_CARD;
    HOLES[s * 2 + 1] = <u8>NO_CARD;
  }

  shuffleDeck();
  for (let pass = 0; pass < 2; pass++) {
    for (let step = 1; step <= seatCount; step++) {
      const s = (button + step) % seatCount;
      if (FOLDED[s] == 0) HOLES[s * 2 + pass] = <u8>drawCard();
    }
  }

  const smallBlindSeat = seatCount == 2 ? button : nextSeat(button);
  const bigBlindSeat = nextSeat(smallBlindSeat);
  postBlind(smallBlindSeat, SMALL_BLIND);
  postBlind(bigBlindSeat, BIG_BLIND);
  turn = nextActor(bigBlindSeat);
  turnTimerMs = turn == NO_SEAT ? 0 : TURN_TIMEOUT_MS;
  pushEvent(EV_DEAL, button);
  broadcastState();
}

function botAction(seat: i32): void {
  const opponents = max(1, activeCount() - 1);
  const seed = localSeed ^ (handNo * 7919) ^ (seat * 104729) ^ boardLen;
  const equity = estimateEquity(
    HOLES[seat * 2], HOLES[seat * 2 + 1], BOARD, boardLen, opponents, seed, BOT_EQUITY_SAMPLES,
  );
  const owing = max(0, currentBet - STREET_BET[seat]);
  const pot = potSize();
  const maxTarget = STREET_BET[seat] + STACK[seat];
  if (owing > 0) {
    if (botShouldFold(equity, pot, owing, STACK[seat])) {
      doFold(seat);
      return;
    }
    if (botShouldReRaise(equity, pot, owing, STACK[seat], currentBet, STREET_BET[seat], minRaise)) {
      const raiseSize = min(max(minRaise, pot / 2), maxTarget - currentBet);
      doRaise(seat, currentBet + raiseSize);
      return;
    }
    doCheckCall(seat);
    return;
  }

  const latePosition = seat == button && seatCount > 2;
  if (botShouldValueBet(equity, opponents, latePosition) && STACK[seat] > minRaise) {
    const betSize = max(minRaise, pot / 2);
    const target = min(maxTarget, currentBet + betSize);
    if (target > currentBet) {
      doRaise(seat, target);
      return;
    }
  }
  doCheckCall(seat);
}

function requiredCallEquity(pot: i32, callAmount: i32): i32 {
  const call = max(0, callAmount);
  const finalPot = max(0, pot) + call;
  if (call == 0 || finalPot == 0) return 0;
  return min(100, (call * 100 + finalPot - 1) / finalPot);
}

function botShouldFold(equity: i32, pot: i32, owing: i32, stack: i32): bool {
  const callAmount = min(max(0, owing), max(0, stack));
  return callAmount > 0 && equity < requiredCallEquity(pot, callAmount) + BOT_FOLD_BUFFER;
}

function botShouldReRaise(
  equity: i32, pot: i32, owing: i32, stack: i32,
  current: i32, streetBet: i32, raiseFloor: i32,
): bool {
  const callAmount = min(max(0, owing), max(0, stack));
  const required = requiredCallEquity(pot, callAmount);
  const maxTarget = max(0, streetBet) + max(0, stack);
  const raiseThreshold = max(BOT_BASE_RAISE_EQUITY, required + BOT_RAISE_EDGE);
  return callAmount > 0 && equity >= raiseThreshold && maxTarget >= current + raiseFloor;
}

function botValueBetThreshold(opponents: i32, latePosition: bool): i32 {
  return max(61, 72 + max(0, opponents - 2) * 3 - (latePosition ? 4 : 0));
}

function botShouldValueBet(equity: i32, opponents: i32, latePosition: bool): bool {
  return equity >= botValueBetThreshold(opponents, latePosition);
}

export function dealerInit(players: i32, local: i32, seed: i32): void {
  dealerSeat = local;
  localSeed = seed == 0 ? 1 : seed;
  humanCount = max(1, min(MAX_PLAYERS, players));
  bots = humanCount == 1;
  seatCount = bots ? MAX_PLAYERS : humanCount;
  phase = PH_WAIT;
  button = NO_SEAT;
  turn = NO_SEAT;
  handNo = 0;
  eventSeq = 0;
  for (let s = 0; s < MAX_PLAYERS; s++) STACK[s] = STARTING_STACK;
  startHand();
}

export function dealerUpdate(dtMs: f32): void {
  if (dealerSeat != 0) return;
  if (bots && isBettingPhase(phase) && turn > 0 && turn < seatCount) {
    botDelay += dtMs;
    if (botDelay >= 720) {
      botDelay = 0;
      botAction(turn);
      return;
    }
  }
  if (!isBettingPhase(phase) || turn < 0 || turn >= seatCount) {
    turnTimerMs = 0;
    return;
  }
  const previousSeconds = <i32>Mathf.ceil(turnTimerMs / 1000);
  turnTimerMs = max<f32>(0, turnTimerMs - dtMs);
  if (turnTimerMs <= 0) {
    const owing = max(0, currentBet - STREET_BET[turn]);
    applyAction(turn, owing > 0 ? ACT_FOLD : ACT_CHECK_CALL, 0);
    return;
  }
  if (<i32>Mathf.ceil(turnTimerMs / 1000) != previousSeconds) broadcastState();
}

export function dealerHandle(from: i32, ptr: usize, len: i32): void {
  if (from < 0 || from >= humanCount || len <= 0) return;
  const kind = <i32>load<u8>(ptr, 0);
  if (kind == MSG_HELLO) {
    buildStateFor(from);
    netSendReliable(from, OUT_BUF, STATE_LEN);
  } else if (kind == MSG_ACTION && len >= 4) {
    applyAction(from, <i32>load<u8>(ptr, 1), <i32>load<u16>(ptr, 2));
  } else if (kind == MSG_NEXT_HAND && len >= 1 && (phase == PH_SHOWDOWN || phase == PH_TOURNAMENT_OVER)) {
    startHand();
  }
}

export function dealerDebugSetHands(h0: i32, h1: i32, h2: i32, h3: i32): void {
  HOLES[0] = <u8>h0;
  HOLES[1] = <u8>h1;
  HOLES[2] = <u8>h2;
  HOLES[3] = <u8>h3;
  for (let i = 0; i < BOARD_CARDS; i++) BOARD[i] = <u8>DECK[i];
  boardLen = 5;
  broadcastState();
}

export function dealerDebugSetBoard(c0: i32, c1: i32, c2: i32, c3: i32, c4: i32): void {
  BOARD[0] = <u8>c0;
  BOARD[1] = <u8>c1;
  BOARD[2] = <u8>c2;
  BOARD[3] = <u8>c3;
  BOARD[4] = <u8>c4;
  boardLen = 5;
  broadcastState();
}

export function dealerDebugAct(seat: i32, action: i32, amount: i32): void {
  applyAction(seat, action, amount);
}

export function dealerDebugStack(seat: i32): i32 {
  return seat >= 0 && seat < seatCount ? STACK[seat] : -1;
}

export function dealerDebugSetStack(seat: i32, amount: i32): void {
  if (seat < 0 || seat >= seatCount || amount < 0) return;
  STACK[seat] = amount;
  broadcastState();
}

export function dealerDebugPot(): i32 { return potSize(); }
export function dealerDebugContribution(seat: i32): i32 {
  return seat >= 0 && seat < seatCount ? CONTRIBUTION[seat] : -1;
}
export function dealerDebugTurn(): i32 { return turn; }
export function dealerDebugPhase(): i32 { return phase; }
export function dealerDebugTimer(): i32 { return <i32>Mathf.ceil(turnTimerMs / 1000); }
export function dealerDebugRequiredEquity(pot: i32, callAmount: i32): i32 {
  return requiredCallEquity(pot, callAmount);
}
export function dealerDebugShouldFoldBot(equity: i32, pot: i32, owing: i32, stack: i32): bool {
  return botShouldFold(equity, pot, owing, stack);
}
export function dealerDebugShouldReRaiseBot(
  equity: i32, pot: i32, owing: i32, stack: i32,
  current: i32, streetBet: i32, raiseFloor: i32,
): bool {
  return botShouldReRaise(equity, pot, owing, stack, current, streetBet, raiseFloor);
}
export function dealerDebugShouldValueBet(equity: i32, opponents: i32, latePosition: bool): bool {
  return botShouldValueBet(equity, opponents, latePosition);
}
