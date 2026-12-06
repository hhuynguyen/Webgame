// Authoritative dealer. Runs on seat 0 only: shuffles with rand_u32 (peers cannot predict the
// decks from the shared seed), validates every intent, runs bots and turn timeouts, and sends
// each seat its own MSG_STATE (blind-reserved cards of other seats are masked).
import { botDecide, botLenOut, BOT_BUF } from "./bot";
import { busPushState } from "./bus";
import { cardPts, cardTier } from "./cards";
import { netSendReliable } from "./host";
import {
  applyBuy, applyDiscard, applyPatron, applyReserve, applyTake, BANK, BONUS, buyValid, CARDS_N, DECK_N,
  discardValid, eligiblePatron, hasLegalAction, MARKET, modelLastGold, modelReset, modelSetBank,
  modelSetBonus, modelSetCardsN, modelSetMarket, modelSetPatron, modelSetPoints, modelSetTok, PAT_N,
  PATRON_OWNER, PATRONS, POINTS, RES, RES_BLIND, RES_N, reserveValid, takeValid, TOK, tokenTotal,
} from "./model";
import {
  BOT_DELAY_MS, BOT_DISCARD_MS, COLORS, DECK_SLOT, EV_BUY, EV_DISCARD, EV_FINAL, EV_NONE, EV_OVER,
  EV_PASS, EV_PATRON, EV_RESERVE, EV_START, EV_TAKE, EV_TIMEOUT, HIDDEN_BASE, LEN_BUY, LEN_DISCARD,
  LEN_RESERVE, LEN_TAKE, MARKET_SLOTS, MAX_PATRONS, MAX_PLAYERS, MAX_RESERVED, MAX_TOKENS, MSG_BUY,
  MSG_DISCARD, MSG_HELLO, MSG_PASS, MSG_REMATCH, MSG_RESERVE, MSG_STATE, MSG_TAKE, NO_COLOR, NO_SEAT,
  OFF_BANK, OFF_DECK, OFF_EV_A, OFF_EV_ACTOR, OFF_EV_B, OFF_EV_C, OFF_EV_D, OFF_EV_SEQ, OFF_EV_TYPE,
  OFF_FINAL, OFF_GAME_NO, OFF_MARKET, OFF_PATRON_OWNER, OFF_PATRONS, OFF_PHASE, OFF_SEAT_BASE, OFF_SEATS,
  OFF_SOLO, OFF_START_SEAT, OFF_TIMER, OFF_TURN, OFF_TURN_NO, OFF_TYPE, OFF_WINNER, PH_DISCARD, PH_OVER,
  PH_PLAY, SB_BONUS, SB_CARDS, SB_PATRONS, SB_POINTS, SB_RES, SB_RES_N, SB_TOKENS, SEAT_BLOCK,
  SOLO_SEATS, STATE_LEN, TIERS, TOKEN_KINDS, TURN_TIMEOUT_MS, WIN_POINTS,
} from "./shared";

const OUT: usize = memory.data(128);
const TMP: usize = memory.data(8);

let humanCount: i32 = 1;
let seatCount: i32 = SOLO_SEATS;
let soloBots: bool = true;
let phase: i32 = PH_PLAY;
let turn: i32 = 0;
let startSeat: i32 = 0;
let finalRound: bool = false;
let winner: i32 = NO_SEAT;
let gameNo: i32 = 0;
let turnNo: i32 = 1;
let fast: bool = false;
let shuffle: bool = true;
let timeoutMs: f32 = TURN_TIMEOUT_MS;

let turnTimer: f32 = 0;
let botTimer: f32 = 0;

let evSeq: i32 = 0;
let evType: i32 = EV_NONE;
let evActor: i32 = 0;
let evA: i32 = 0;
let evB: i32 = 0;
let evC: i32 = 0;
let evD: i32 = 0;

function isBot(s: i32): bool {
  return soloBots && s > 0;
}

function emit(type: i32, actor: i32, a: i32, b: i32, c: i32, d: i32): void {
  evSeq = (evSeq + 1) & 0xff;
  evType = type;
  evActor = actor;
  evA = a;
  evB = b;
  evC = c;
  evD = d;
}

function put(off: i32, v: i32): void {
  store<u8>(OUT + <usize>off, <u8>v);
}

/** Builds seat `viewer`'s MSG_STATE into OUT. */
function build(viewer: i32): void {
  memory.fill(OUT, 0, <usize>STATE_LEN);
  put(OFF_TYPE, MSG_STATE);
  put(OFF_SEATS, seatCount);
  put(OFF_PHASE, phase);
  put(OFF_TURN, turn);
  put(OFF_SOLO, soloBots ? 1 : 0);
  put(OFF_GAME_NO, gameNo);
  put(OFF_FINAL, finalRound ? 1 : 0);
  put(OFF_WINNER, winner);
  for (let c = 0; c < TOKEN_KINDS; c++) put(OFF_BANK + c, BANK[c]);
  for (let i = 0; i < TIERS * MARKET_SLOTS; i++) put(OFF_MARKET + i, MARKET[i]);
  for (let t = 0; t < TIERS; t++) put(OFF_DECK + t, DECK_N[t]);
  for (let i = 0; i < MAX_PATRONS; i++) {
    put(OFF_PATRONS + i, PATRONS[i]);
    put(OFF_PATRON_OWNER + i, PATRON_OWNER[i]);
  }
  for (let p = 0; p < MAX_PLAYERS; p++) {
    const base = OFF_SEAT_BASE + p * SEAT_BLOCK;
    if (p >= seatCount) continue;
    for (let c = 0; c < TOKEN_KINDS; c++) put(base + SB_TOKENS + c, TOK[p * TOKEN_KINDS + c]);
    for (let c = 0; c < COLORS; c++) put(base + SB_BONUS + c, BONUS[p * COLORS + c]);
    put(base + SB_POINTS, POINTS[p]);
    put(base + SB_CARDS, CARDS_N[p]);
    put(base + SB_RES_N, RES_N[p]);
    for (let i = 0; i < MAX_RESERVED; i++) {
      let id = 255;
      if (i < RES_N[p]) {
        id = RES[p * MAX_RESERVED + i];
        if (RES_BLIND[p * MAX_RESERVED + i] != 0 && p != viewer) id = HIDDEN_BASE + cardTier(id);
      }
      put(base + SB_RES + i, id);
    }
    put(base + SB_PATRONS, PAT_N[p]);
  }
  put(OFF_EV_SEQ, evSeq);
  put(OFF_EV_TYPE, evType);
  put(OFF_EV_ACTOR, evActor);
  let a = evA;
  if (evType == EV_RESERVE && evC == DECK_SLOT && viewer != evActor) a = HIDDEN_BASE + evB;
  put(OFF_EV_A, a);
  put(OFF_EV_B, evB);
  put(OFF_EV_C, evC);
  put(OFF_EV_D, evD);
  let secs = 0;
  if (!soloBots && phase != PH_OVER) {
    secs = <i32>Mathf.ceil((timeoutMs - turnTimer) / 1000.0);
    secs = max(1, min(250, secs));
  }
  put(OFF_TIMER, secs);
  store<u16>(OUT + <usize>OFF_TURN_NO, <u16>turnNo);
  put(OFF_START_SEAT, startSeat);
}

function sendTo(s: i32): void {
  if (s < 0 || s >= seatCount || isBot(s)) return;
  build(s);
  if (s == 0) busPushState(OUT, STATE_LEN);
  else netSendReliable(s, OUT, STATE_LEN);
}

function broadcast(): void {
  for (let s = 0; s < seatCount; s++) sendTo(s);
}

function startGame(): void {
  modelReset(seatCount, shuffle);
  gameNo = (gameNo + 1) & 0xff;
  phase = PH_PLAY;
  startSeat = (max(1, gameNo) - 1) % seatCount;
  turn = startSeat;
  finalRound = false;
  winner = NO_SEAT;
  turnNo = 1;
  turnTimer = 0;
  botTimer = 0;
  emit(EV_START, turn, 0, 0, 0, 0);
  broadcast();
}

export function dealerInit(players: i32): void {
  humanCount = max(1, min(MAX_PLAYERS, players));
  soloBots = humanCount == 1;
  seatCount = soloBots ? SOLO_SEATS : humanCount;
  gameNo = 0;
  evSeq = 0;
  startGame();
}

function finish(): void {
  phase = PH_OVER;
  let best = 0;
  for (let p = 1; p < seatCount; p++) {
    if (POINTS[p] > POINTS[best] || (POINTS[p] == POINTS[best] && CARDS_N[p] < CARDS_N[best])) best = p;
  }
  winner = best;
  emit(EV_OVER, winner, POINTS[winner], 0, 0, 0);
  broadcast();
}

function endTurn(): void {
  const s = eligiblePatron(turn);
  if (s >= 0) {
    applyPatron(turn, s);
    emit(EV_PATRON, turn, PATRONS[s], s, 0, 0);
    broadcast();
  }
  if (!finalRound && POINTS[turn] >= WIN_POINTS) {
    finalRound = true;
    emit(EV_FINAL, turn, POINTS[turn], 0, 0, 0);
    broadcast();
  }
  const next = (turn + 1) % seatCount;
  if (finalRound && next == startSeat) {
    finish();
    return;
  }
  turn = next;
  turnNo = (turnNo + 1) & 0xffff;
  phase = PH_PLAY;
  turnTimer = 0;
  botTimer = 0;
  broadcast();
}

function afterAction(seat: i32): void {
  if (tokenTotal(seat) > MAX_TOKENS) {
    phase = PH_DISCARD;
    botTimer = 0;
    broadcast();
    return;
  }
  broadcast();
  endTurn();
}

/** Validates and applies one intent from `seat`. Returns true if it was legal. */
function applyIntent(seat: i32, ptr: usize, len: i32): bool {
  if (phase == PH_OVER || seat != turn || len < 1) return false;
  const t = <i32>load<u8>(ptr);
  if (phase == PH_DISCARD) {
    if (t != MSG_DISCARD || len != LEN_DISCARD) return false;
    const c = <i32>load<u8>(ptr + 1);
    if (!discardValid(seat, c)) return false;
    applyDiscard(seat, c);
    emit(EV_DISCARD, seat, c, 0, 0, 0);
    if (tokenTotal(seat) <= MAX_TOKENS) {
      phase = PH_PLAY;
      broadcast();
      endTurn();
    } else {
      broadcast();
    }
    return true;
  }
  if (t == MSG_TAKE) {
    if (len != LEN_TAKE) return false;
    const n = <i32>load<u8>(ptr + 1);
    const c0 = <i32>load<u8>(ptr + 2);
    const c1 = <i32>load<u8>(ptr + 3);
    const c2 = <i32>load<u8>(ptr + 4);
    if (!takeValid(n, c0, c1, c2)) return false;
    applyTake(seat, n, c0, c1, c2);
    emit(EV_TAKE, seat, c0, n >= 2 ? c1 : NO_COLOR, n >= 3 ? c2 : NO_COLOR, n);
    afterAction(seat);
    return true;
  }
  if (t == MSG_RESERVE) {
    if (len != LEN_RESERVE) return false;
    const tier = <i32>load<u8>(ptr + 1);
    const slot = <i32>load<u8>(ptr + 2);
    if (!reserveValid(seat, tier, slot)) return false;
    const card = applyReserve(seat, tier, slot);
    emit(EV_RESERVE, seat, card, tier, slot, modelLastGold() ? 1 : 0);
    afterAction(seat);
    return true;
  }
  if (t == MSG_BUY) {
    if (len != LEN_BUY) return false;
    const src = <i32>load<u8>(ptr + 1);
    const idx = <i32>load<u8>(ptr + 2);
    if (!buyValid(seat, src, idx)) return false;
    const card = applyBuy(seat, src, idx);
    emit(EV_BUY, seat, card, src, idx, cardPts(card));
    afterAction(seat);
    return true;
  }
  if (t == MSG_PASS) {
    if (len != 1 || hasLegalAction(seat)) return false;
    emit(EV_PASS, seat, 0, 0, 0, 0);
    broadcast();
    endTurn();
    return true;
  }
  return false;
}

/** Network (or seat-0 loopback) entry point. `from` is the host-verified sender seat. */
export function dealerHandle(from: i32, ptr: usize, len: i32): void {
  if (len < 1 || from < 0 || from >= humanCount) return;
  const t = <i32>load<u8>(ptr);
  if (t == MSG_HELLO) {
    if (len == 1) sendTo(from);
    return;
  }
  if (t == MSG_REMATCH) {
    if (len == 1 && phase == PH_OVER) startGame();
    return;
  }
  applyIntent(from, ptr, len);
}

/** One AI move for `seat` (bot or timed-out human). Always makes progress. */
function runBot(seat: i32): void {
  botDecide(seat, phase == PH_DISCARD);
  if (applyIntent(seat, BOT_BUF, botLenOut())) return;
  // Fallbacks: never stall the table.
  if (phase == PH_DISCARD) {
    for (let c = 0; c < TOKEN_KINDS; c++) {
      store<u8>(TMP, <u8>MSG_DISCARD);
      store<u8>(TMP + 1, <u8>c);
      if (applyIntent(seat, TMP, LEN_DISCARD)) return;
    }
    return;
  }
  for (let c = 0; c < COLORS; c++) {
    store<u8>(TMP, <u8>MSG_TAKE);
    store<u8>(TMP + 1, 1);
    store<u8>(TMP + 2, <u8>c);
    store<u8>(TMP + 3, 0);
    store<u8>(TMP + 4, 0);
    if (applyIntent(seat, TMP, LEN_TAKE)) return;
  }
  for (let t = 0; t < TIERS; t++) {
    store<u8>(TMP, <u8>MSG_RESERVE);
    store<u8>(TMP + 1, <u8>t);
    store<u8>(TMP + 2, <u8>DECK_SLOT);
    if (applyIntent(seat, TMP, LEN_RESERVE)) return;
  }
  store<u8>(TMP, <u8>MSG_PASS);
  if (applyIntent(seat, TMP, 1)) return;
  // Truly stuck (cannot happen with valid rules): skip the turn.
  emit(EV_PASS, seat, 0, 0, 0, 0);
  phase = PH_PLAY;
  broadcast();
  endTurn();
}

export function dealerUpdate(dt: f32): void {
  if (phase == PH_OVER) return;
  if (isBot(turn)) {
    botTimer += dt;
    const delay: f32 = fast ? 0 : (phase == PH_DISCARD ? BOT_DISCARD_MS : BOT_DELAY_MS);
    if (botTimer >= delay) {
      botTimer = 0;
      runBot(turn);
    }
    return;
  }
  if (soloBots) return; // the solo human has all the time in the world
  turnTimer += dt;
  if (turnTimer >= timeoutMs) {
    const seat = turn;
    turnTimer = 0;
    emit(EV_TIMEOUT, seat, 0, 0, 0, 0);
    broadcast();
    let guard = 0;
    runBot(seat);
    while (phase == PH_DISCARD && turn == seat && guard < 16) {
      guard++;
      runBot(seat);
    }
  }
}

// ---------- Debug hooks (tests) ----------

export function dealerDebugSetFast(on: bool): void { fast = on; }
export function dealerDebugSetTimeout(ms: f32): void { timeoutMs = Mathf.max(10, ms); }
export function dealerDebugSetShuffle(on: bool): void { shuffle = on; }
export function dealerDebugRestart(): void { gameNo = 0; startGame(); }
export function dealerDebugSetTok(p: i32, c: i32, n: i32): void { modelSetTok(p, c, n); }
export function dealerDebugSetBank(c: i32, n: i32): void { modelSetBank(c, n); }
export function dealerDebugSetBonus(p: i32, c: i32, n: i32): void { modelSetBonus(p, c, n); }
export function dealerDebugSetPoints(p: i32, n: i32): void { modelSetPoints(p, n); }
export function dealerDebugSetCardsN(p: i32, n: i32): void { modelSetCardsN(p, n); }
export function dealerDebugSetMarket(t: i32, s: i32, card: i32): void { modelSetMarket(t, s, card); }
export function dealerDebugSetPatron(s: i32, id: i32): void { modelSetPatron(s, id); }
export function dealerDebugSetTurn(s: i32): void {
  if (s >= 0 && s < seatCount) {
    turn = s;
    phase = PH_PLAY;
    botTimer = 0;
    turnTimer = 0;
  }
}
export function dealerDebugSetStartSeat(s: i32): void { if (s >= 0 && s < seatCount) startSeat = s; }
export function dealerDebugResync(): void { broadcast(); }
export function dealerDebugDeck(t: i32): i32 { return t >= 0 && t < TIERS ? DECK_N[t] : -1; }
export function dealerDebugRes(p: i32, i: i32): i32 { return RES[p * MAX_RESERVED + i]; }
export function dealerDebugTurn(): i32 { return turn; }
export function dealerDebugPhase(): i32 { return phase; }
export function dealerDebugIsBotTurn(): bool { return isBot(turn); }
/** Runs the bot brain for the current turn's seat and returns the intent it would send. */
export function dealerDebugBotIntent(): usize {
  botDecide(turn, phase == PH_DISCARD);
  return BOT_BUF;
}
export function dealerDebugBotLen(): i32 { return botLenOut(); }
