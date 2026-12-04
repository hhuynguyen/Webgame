// Texas Hold'em table, card presentation, betting controls and live hand odds.
import { dealerHandle } from "./dealer";
import {
  ALIGN_CENTER, ALIGN_LEFT, ALIGN_RIGHT, FONT_BOLD, FONT_MONO, FONT_SANS,
  SND_BUZZER, SND_FLIP, SND_PERFECT, SND_TICK, SND_TURN, SND_WIN,
  fillEllipse, fillRect, fillRound, hostClear, netSendReliable, playSound, setAlpha,
  setFont, setGlow, setTextAlign, setTextMaxWidth, strokeEllipse, strokeRound,
  tChar, tDraw, tNum, tReset, tStr, text,
} from "./host";
import { tName } from "./names";
import { cardRank, cardSuit, estimateEquity, evaluateBest } from "./rules";
import {
  ACT_ALL_IN, ACT_CHECK_CALL, ACT_FOLD, ACT_RAISE, BIG_BLIND, BOARD_CARDS,
  EV_ACTION, EV_DEAL, EV_FLOP, EV_RIVER, EV_SHOWDOWN, EV_TURN, EV_WIN,
  HAND_FLUSH, HAND_FULL_HOUSE, HAND_HIGH_CARD, HAND_PAIR, HAND_QUADS,
  HAND_STRAIGHT, HAND_STRAIGHT_FLUSH, HAND_TRIPS, HAND_TWO_PAIR,
  MAX_PLAYERS, MSG_ACTION, MSG_HELLO, MSG_NEXT_HAND, NO_CARD, NO_SEAT,
  OFF_ALL_IN, OFF_BOARD, OFF_BOARD_LEN, OFF_BOTS, OFF_BUTTON, OFF_CONTRIBUTIONS,
  OFF_CURRENT_BET, OFF_EV_ACTOR, OFF_EV_SEQ, OFF_EV_TYPE, OFF_FOLDED, OFF_HAND_NO,
  OFF_HOLES, OFF_MIN_RAISE, OFF_PHASE, OFF_POT, OFF_SEATS, OFF_STACKS,
  OFF_STREET_BETS, OFF_TURN, OFF_TURN_TIMER, OFF_WIN_CATEGORY, OFF_WINNER, PH_SHOWDOWN,
  PH_TOURNAMENT_OVER, PH_WAIT, SMALL_BLIND, STATE_LEN, isBettingPhase,
} from "./shared";

const W: f32 = 1280;
const H: f32 = 720;
const CARD_W: f32 = 68;
const CARD_H: f32 = 96;
const BOARD_STEP: f32 = 76;
const HOLE_W: f32 = 76;
const HOLE_H: f32 = 108;
const ACTION_Y: f32 = 628;
const ACTION_H: f32 = 48;
const RANKS: StaticArray<string> = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];
const SUITS: StaticArray<i32> = [9824, 9827, 9830, 9829];
const SEAT_COLORS: StaticArray<i32> = [0x34d399, 0x60a5fa, 0xfbbf24, 0xf472b6, 0xa78bfa, 0xfb7185];
const HAND_NAMES: StaticArray<string> = [
  "BÀI CAO", "MỘT ĐÔI", "HAI ĐÔI", "SÁM CÔ", "SẢNH",
  "THÙNG", "CÙ LŨ", "TỨ QUÝ", "THÙNG PHÁ SẢNH",
];
const MSG_BUF: usize = memory.data(8);
const STACKS = new StaticArray<i32>(MAX_PLAYERS);
const STREET_BETS = new StaticArray<i32>(MAX_PLAYERS);
const CONTRIBUTIONS = new StaticArray<i32>(MAX_PLAYERS);
const FOLDED = new StaticArray<u8>(MAX_PLAYERS);
const ALL_IN = new StaticArray<u8>(MAX_PLAYERS);
const HOLES = new StaticArray<u8>(MAX_PLAYERS * 2);
const BOARD = new StaticArray<u8>(BOARD_CARDS);
const EVAL_HAND = new StaticArray<u8>(7);

let localSeat: i32 = 0;
let seatCount: i32 = 2;
let bots: bool = false;
let phase: i32 = PH_WAIT;
let button: i32 = NO_SEAT;
let turn: i32 = NO_SEAT;
let winner: i32 = NO_SEAT;
let winnerCategory: i32 = HAND_HIGH_CARD;
let boardLen: i32 = 0;
let currentBet: i32 = 0;
let minRaise: i32 = BIG_BLIND;
let pot: i32 = 0;
let handNo: i32 = 0;
let turnTimerSeconds: i32 = 0;
let lastEventSeq: i32 = -1;
let lastEventType: i32 = 0;
let lastEventActor: i32 = NO_SEAT;
let localHole0: i32 = NO_CARD;
let localHole1: i32 = NO_CARD;
let bestCategory: i32 = HAND_HIGH_CARD;
let equity: i32 = 0;
let equityHandNo: i32 = -1;
let equityBoardLen: i32 = -1;
let equityOpponents: i32 = -1;
let equityHole0: i32 = -1;
let equityHole1: i32 = -1;
let raiseTarget: i32 = BIG_BLIND;
let celebrationT: f32 = 0;
let bannerT: f32 = 0;
let bannerCategory: i32 = HAND_HIGH_CARD;
let bannerActor: i32 = NO_SEAT;
let dealT: f32 = 0;
let bustExitT: f32 = 0;
let exitRequested: bool = false;
let clock: f32 = 0;
let helloTimer: f32 = 0;
let px: f32 = -1;
let py: f32 = -1;
let prevButtons: i32 = 0;
let prevKeys: i32 = 0;
let hasState: bool = false;

function cardValue(card: i32): i32 {
  return card >= 0 && card < 52 ? cardRank(card) : 0;
}

function suitColor(suit: i32): i32 {
  return suit >= 2 ? 0xdc2626 : 0x111827;
}

function relativeSeat(seat: i32): i32 {
  return (seat - localSeat + seatCount) % seatCount;
}

function categoryName(category: i32, score: i32): string {
  if (category == HAND_STRAIGHT_FLUSH && ((score >> 20) & 15) == 14) return "ROYAL FLUSH";
  return HAND_NAMES[min(max(category, 0), 8)];
}

function evaluateLocalHand(): i32 {
  if (localHole0 == NO_CARD || localHole1 == NO_CARD || boardLen < 3) return HAND_HIGH_CARD;
  EVAL_HAND[0] = <u8>localHole0;
  EVAL_HAND[1] = <u8>localHole1;
  for (let i = 0; i < boardLen; i++) EVAL_HAND[i + 2] = BOARD[i];
  return (evaluateBest(EVAL_HAND, boardLen + 2) >> 24) & 15;
}

function updateEquity(): void {
  if (localHole0 == NO_CARD || localHole1 == NO_CARD) {
    equity = 0;
    equityHandNo = -1;
    return;
  }
  let opponents = 0;
  for (let s = 0; s < seatCount; s++) {
    if (s != localSeat && FOLDED[s] == 0) opponents++;
  }
  if (opponents == 0) {
    equity = 100;
    equityHandNo = handNo;
    equityBoardLen = boardLen;
    equityOpponents = 0;
    equityHole0 = localHole0;
    equityHole1 = localHole1;
    return;
  }
  if (equityHandNo == handNo && equityBoardLen == boardLen && equityOpponents == opponents &&
      equityHole0 == localHole0 && equityHole1 == localHole1) return;
  equityHandNo = handNo;
  equityBoardLen = boardLen;
  equityOpponents = opponents;
  equityHole0 = localHole0;
  equityHole1 = localHole1;
  equity = estimateEquity(
    localHole0, localHole1, BOARD, boardLen, opponents,
    handNo * 7919 + localSeat * 104729 + 31, 120,
  );
}

function onEvent(kind: i32, actor: i32): void {
  if (kind == EV_DEAL) {
    playSound(28, 0);
    dealT = 1200;
  } else if (kind == EV_FLOP || kind == EV_TURN || kind == EV_RIVER) {
    playSound(SND_FLIP, 0);
  } else if (kind == EV_ACTION) {
    if (actor == localSeat) playSound(SND_TICK, 0);
  } else if (kind == EV_SHOWDOWN || kind == EV_WIN) {
    celebrationT = 3200;
    bannerT = 3000;
    bannerCategory = winnerCategory;
    bannerActor = actor;
    playSound(winner == localSeat ? SND_WIN : SND_PERFECT, 0);
  }
}

export function viewInit(local: i32, players: i32): void {
  localSeat = local;
  bots = players == 1;
  seatCount = bots ? MAX_PLAYERS : max(2, min(MAX_PLAYERS, players));
  hasState = false;
  lastEventSeq = -1;
  helloTimer = 0;
  equityHandNo = -1;
  equityBoardLen = -1;
  equityOpponents = -1;
  equityHole0 = -1;
  equityHole1 = -1;
  celebrationT = 0;
  bannerT = 0;
  dealT = 0;
  bustExitT = 0;
  exitRequested = false;
  raiseTarget = BIG_BLIND;
}

export function viewOnState(ptr: usize, len: i32): void {
  if (len < STATE_LEN) return;
  const previousTurn = turn;
  const previousPhase = phase;
  const first = !hasState;
  hasState = true;
  phase = <i32>load<u8>(ptr, OFF_PHASE);
  seatCount = <i32>load<u8>(ptr, OFF_SEATS);
  bots = load<u8>(ptr, OFF_BOTS) != 0;
  button = <i32>load<u8>(ptr, OFF_BUTTON);
  turn = <i32>load<u8>(ptr, OFF_TURN);
  winner = <i32>load<u8>(ptr, OFF_WINNER);
  boardLen = min(BOARD_CARDS, <i32>load<u8>(ptr, OFF_BOARD_LEN));
  winnerCategory = <i32>load<u8>(ptr, OFF_WIN_CATEGORY);
  currentBet = <i32>load<u16>(ptr, OFF_CURRENT_BET);
  minRaise = max(BIG_BLIND, <i32>load<u16>(ptr, OFF_MIN_RAISE));
  pot = <i32>load<u32>(ptr, OFF_POT);
  handNo = <i32>load<u16>(ptr, OFF_HAND_NO);
  turnTimerSeconds = <i32>load<u16>(ptr, OFF_TURN_TIMER);

  for (let s = 0; s < MAX_PLAYERS; s++) {
    STACKS[s] = <i32>load<u32>(ptr + <usize>(OFF_STACKS + s * 4));
    STREET_BETS[s] = <i32>load<u16>(ptr + <usize>(OFF_STREET_BETS + s * 2));
    CONTRIBUTIONS[s] = <i32>load<u32>(ptr + <usize>(OFF_CONTRIBUTIONS + s * 4));
    FOLDED[s] = load<u8>(ptr + <usize>(OFF_FOLDED + s));
    ALL_IN[s] = load<u8>(ptr + <usize>(OFF_ALL_IN + s));
    HOLES[s * 2] = load<u8>(ptr + <usize>(OFF_HOLES + s * 2));
    HOLES[s * 2 + 1] = load<u8>(ptr + <usize>(OFF_HOLES + s * 2 + 1));
  }
  for (let i = 0; i < BOARD_CARDS; i++) BOARD[i] = load<u8>(ptr + <usize>(OFF_BOARD + i));
  localHole0 = HOLES[localSeat * 2];
  localHole1 = HOLES[localSeat * 2 + 1];

  const seq = <i32>load<u16>(ptr, OFF_EV_SEQ);
  const eventType = <i32>load<u8>(ptr, OFF_EV_TYPE);
  const actor = <i32>load<u8>(ptr, OFF_EV_ACTOR);
  if (seq != lastEventSeq) {
    lastEventSeq = seq;
    lastEventType = eventType;
    lastEventActor = actor;
    if (!first || eventType == EV_DEAL) onEvent(eventType, actor);
  }
  if (phase == PH_TOURNAMENT_OVER && STACKS[localSeat] == 0 && !exitRequested && bustExitT <= 0) {
    bustExitT = 2500;
  }

  bestCategory = evaluateLocalHand();
  updateEquity();
  if (turn == localSeat && isBettingPhase(phase) && (previousTurn != localSeat || previousPhase != phase)) {
    raiseTarget = max(currentBet + minRaise, BIG_BLIND);
    playSound(SND_TURN, 0);
  }
}

function sendAction(action: i32, amount: i32 = 0): void {
  store<u8>(MSG_BUF, <u8>MSG_ACTION, 0);
  store<u8>(MSG_BUF, <u8>action, 1);
  store<u16>(MSG_BUF, <u16>max(0, min(65535, amount)), 2);
  if (localSeat == 0) dealerHandle(0, MSG_BUF, 4);
  else netSendReliable(0, MSG_BUF, 4);
}

function sendNextHand(): void {
  store<u8>(MSG_BUF, <u8>MSG_NEXT_HAND, 0);
  if (localSeat == 0) dealerHandle(0, MSG_BUF, 1);
  else netSendReliable(0, MSG_BUF, 1);
}

function hitRect(x: f32, y: f32, w: f32, h: f32): bool {
  return px >= x && px <= x + w && py >= y && py <= y + h;
}

function handleClick(): void {
  if (!hasState) return;
  if ((phase == PH_SHOWDOWN || phase == PH_TOURNAMENT_OVER) && hitRect(536, ACTION_Y, 208, ACTION_H)) {
    sendNextHand();
    return;
  }
  if (!isBettingPhase(phase) || turn != localSeat) return;

  const owing = max(0, currentBet - STREET_BETS[localSeat]);
  if (hitRect(170, ACTION_Y, 110, ACTION_H)) {
    sendAction(ACT_FOLD);
  } else if (hitRect(288, ACTION_Y, 150, ACTION_H)) {
    sendAction(ACT_CHECK_CALL);
  } else if (hitRect(448, ACTION_Y, 42, ACTION_H)) {
    raiseTarget = max(currentBet + minRaise, raiseTarget - BIG_BLIND);
  } else if (hitRect(496, ACTION_Y, 230, ACTION_H)) {
    const target = max(currentBet + minRaise, raiseTarget);
    if (target > currentBet && target <= STREET_BETS[localSeat] + STACKS[localSeat]) sendAction(ACT_RAISE, target);
    else playSound(SND_BUZZER, 0);
  } else if (hitRect(734, ACTION_Y, 42, ACTION_H)) {
    raiseTarget = min(STREET_BETS[localSeat] + STACKS[localSeat], raiseTarget + BIG_BLIND);
  } else if (hitRect(782, ACTION_Y, 110, ACTION_H) && STACKS[localSeat] > 0) {
    sendAction(ACT_ALL_IN);
  } else if (owing == 0 && hitRect(444, 636, 145, 42)) {
    sendAction(ACT_CHECK_CALL);
  }
}

export function viewPointer(x: f32, y: f32, buttons: i32): void {
  px = x;
  py = y;
  const down = (buttons & 1) != 0;
  const wasDown = (prevButtons & 1) != 0;
  prevButtons = buttons;
  if (down && !wasDown) handleClick();
}

export function viewInput(mask: i32): void {
  const pressed = mask & ~prevKeys;
  prevKeys = mask;
  if ((pressed & 16) != 0) {
    if (isBettingPhase(phase) && turn == localSeat) sendAction(ACT_CHECK_CALL);
    else if (phase == PH_SHOWDOWN) sendNextHand();
  }
  if ((pressed & 32) != 0 && isBettingPhase(phase) && turn == localSeat) sendAction(ACT_FOLD);
}

export function viewUpdate(dtMs: f32): void {
  clock += dtMs;
  if (bannerT > 0) bannerT = max<f32>(0, bannerT - dtMs);
  if (celebrationT > 0) celebrationT = max<f32>(0, celebrationT - dtMs);
  if (dealT > 0) dealT = max<f32>(0, dealT - dtMs);
  if (bustExitT > 0) {
    bustExitT = max<f32>(0, bustExitT - dtMs);
    if (bustExitT == 0) exitRequested = true;
  }
  if (!hasState && localSeat != 0) {
    helloTimer += dtMs;
    if (helloTimer >= 500) {
      helloTimer = 0;
      store<u8>(MSG_BUF, <u8>MSG_HELLO, 0);
      netSendReliable(0, MSG_BUF, 1);
    }
  }
}

function drawCardFace(x: f32, y: f32, w: f32, h: f32, card: i32, glow: bool): void {
  if (card < 0 || card >= 52) return;
  const rank = cardRank(card);
  const suit = cardSuit(card);
  const color = suitColor(suit);
  fillRound(x + 3, y + 4, w, h, 8, 0x020617);
  if (glow) {
    setGlow(15, 0xfbbf24);
    fillRound(x - 2, y - 2, w + 4, h + 4, 10, 0xfbbf24);
    setGlow(0, 0);
  }
  fillRound(x, y, w, h, 8, 0xfffdf7);
  strokeRound(x, y, w, h, 8, 1.2, glow ? 0xf59e0b : 0xd6d3d1);
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_CENTER);
  text(RANKS[rank - 2], x + w * 0.19, y + h * 0.22, w * 0.25, color);
  tReset();
  tChar(SUITS[suit]);
  tDraw(x + w * 0.19, y + h * 0.40, w * 0.22, color);
  tReset();
  tChar(SUITS[suit]);
  tDraw(x + w * 0.58, y + h * 0.70, w * 0.48, color);
  text(RANKS[rank - 2], x + w * 0.82, y + h * 0.94, w * 0.2, color);
  setTextAlign(ALIGN_LEFT);
}

function drawCardBack(x: f32, y: f32, w: f32, h: f32): void {
  fillRound(x + 3, y + 4, w, h, 8, 0x020617);
  fillRound(x, y, w, h, 8, 0xfff7ed);
  fillRound(x + 4, y + 4, w - 8, h - 8, 6, 0x7f1d1d);
  strokeRound(x + 8, y + 8, w - 16, h - 16, 5, 1.4, 0xfbbf24);
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_CENTER);
  text("♠", x + w * 0.5, y + h * 0.62, w * 0.35, 0xfde68a);
  setTextAlign(ALIGN_LEFT);
}

function drawButton(x: f32, y: f32, w: f32, h: f32, label: string, color: i32, border: i32, active: bool): void {
  const hover = active && hitRect(x, y, w, h);
  fillRound(x, y, w, h, 9, active ? (hover ? 0x334155 : color) : 0x1e293b);
  strokeRound(x, y, w, h, 9, hover ? 2.2 : 1.2, active ? border : 0x334155);
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_CENTER);
  setTextMaxWidth(w - 12);
  text(label, x + w * 0.5, y + h * 0.58, 13, active ? 0xf8fafc : 0x64748b);
  setTextMaxWidth(0);
  setTextAlign(ALIGN_LEFT);
}

function drawAmountButton(
  x: f32, y: f32, w: f32, h: f32, prefix: string, amount: i32,
  color: i32, border: i32, active: bool,
): void {
  drawButton(x, y, w, h, "", color, border, active);
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_CENTER);
  tReset();
  tStr(prefix);
  tNum(amount);
  tDraw(x + w * 0.5, y + h * 0.58, 13, active ? 0xf8fafc : 0x64748b);
  setTextAlign(ALIGN_LEFT);
}

function drawTable(): void {
  hostClear(0x06121b);
  fillRound(24, 20, W - 48, H - 40, 170, 0x50300f);
  strokeRound(24, 20, W - 48, H - 40, 170, 3, 0xd6a84f);
  fillRound(34, 30, W - 68, H - 60, 160, 0x0b3828);
  fillEllipse(W * 0.5, 348, 455, 238, 0x0d4933);
  strokeEllipse(W * 0.5, 348, 430, 215, 2, 0x1b7049);
  setAlpha(0.1);
  strokeEllipse(W * 0.5, 348, 400, 190, 1.2, 0xd6a84f);
  setAlpha(1);

  setFont(FONT_BOLD);
  setTextAlign(ALIGN_CENTER);
  text("TEXAS HOLD'EM", W * 0.5, 48, 20, 0xfde68a);
  setFont(FONT_MONO);
  text("VÁN ", 82, 48, 11, 0x9ca3af);
  tReset();
  tStr("VÁN ");
  tNum(handNo);
  tDraw(105, 48, 11, 0x9ca3af);
  setTextAlign(ALIGN_LEFT);
  if (dealT > 0) {
    setFont(FONT_BOLD);
    setTextAlign(ALIGN_RIGHT);
    text("XÀO & CHIA BÀI", 1195, 48, 11, 0xfde68a);
    setTextAlign(ALIGN_LEFT);
  }

  drawPlayers();
  drawPotAndBoard();
  drawHeroCardsAndOdds();
  drawActions();
  drawCelebration();
}

function drawPlayers(): void {
  const opponents = seatCount - 1;
  for (let s = 0; s < seatCount; s++) {
    if (s == localSeat) continue;
    const rel = relativeSeat(s);
    const cx = <f32>640.0 - <f32>(opponents - 1) * <f32>105.0 + <f32>(rel - 1) * <f32>210.0;
    const cy: f32 = 108;
    drawPlayerSeat(s, cx, cy, false);
  }
  drawPlayerSeat(localSeat, 350, 530, true);
}

function drawPlayerSeat(seat: i32, cx: f32, cy: f32, hero: bool): void {
  const active = turn == seat && isBettingPhase(phase);
  const folded = FOLDED[seat] != 0;
  const width: f32 = hero ? 230 : 190;
  const height: f32 = hero ? 58 : 54;
  const left = cx - width * 0.5;
  const top = cy - height * 0.5;
  fillRound(left, top, width, height, 12, active ? 0x172b33 : 0x0b1c22);
  strokeRound(left, top, width, height, 12, active ? 2.4 : 1.1, active ? SEAT_COLORS[seat % MAX_PLAYERS] : 0x385344);
  fillRound(left, top, 5, height, 3, SEAT_COLORS[seat % MAX_PLAYERS]);
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_LEFT);
  tReset();
  tName(seat, bots);
  if (hero) tStr(" · BẠN");
  setTextMaxWidth(width - 62);
  tDraw(left + 15, top + 23, 12, folded ? 0x64748b : 0xf8fafc);
  setTextMaxWidth(0);

  setFont(FONT_MONO);
  setTextAlign(ALIGN_RIGHT);
  tReset();
  tNum(STACKS[seat]);
  tStr(" chips");
  tDraw(left + width - 12, top + 23, 11, 0xfde68a);
  setTextAlign(ALIGN_LEFT);
  setFont(FONT_SANS);
  tReset();
  if (folded) tStr("BỎ BÀI");
  else if (ALL_IN[seat] != 0) tStr("ALL-IN");
  else if (STREET_BETS[seat] > 0) { tStr("Cược "); tNum(STREET_BETS[seat]); }
  else if (active) tStr("Đang hành động");
  else tStr("Sẵn sàng");
  tDraw(left + 15, top + 47, 10, folded ? 0x64748b : 0xb9c9c1);

  if (seat == button) {
    fillEllipse(left + width - 18, top + height - 14, 11, 11, 0xfef3c7);
    setFont(FONT_BOLD);
    setTextAlign(ALIGN_CENTER);
    text("D", left + width - 18, top + height - 10, 10, 0x713f12);
    setTextAlign(ALIGN_LEFT);
  }
  if (!hero && !folded) {
    const c0 = <i32>HOLES[seat * 2];
    const c1 = <i32>HOLES[seat * 2 + 1];
    drawAnimatedHole(cx - 36, top + height - 2, 34, 48, c0, c0 != NO_CARD, (relativeSeat(seat) - 1) * 2);
    drawAnimatedHole(cx + 2, top + height - 2, 34, 48, c1, c1 != NO_CARD, (relativeSeat(seat) - 1) * 2 + 1);
  }
}

function drawAnimatedHole(
  targetX: f32, targetY: f32, w: f32, h: f32, card: i32, face: bool, order: i32,
): void {
  if (dealT <= 0) {
    if (face && card != NO_CARD) drawCardFace(targetX, targetY, w, h, card, celebrationT > 0);
    else drawCardBack(targetX, targetY, w, h);
    return;
  }

  const progress: f32 = <f32>1.0 - dealT / <f32>1200.0;
  const delayed = max<f32>(0, progress - <f32>order * <f32>0.035);
  const flight = min<f32>(1, max<f32>(0, (delayed - 0.16) / 0.64));
  const eased = flight * flight * (3 - 2 * flight);
  const wobbleX = progress < 0.16 ? <f32>Math.sin(<f64>(clock * 0.035 + <f32>order)) * 6 : 0;
  const wobbleY = progress < 0.16 ? <f32>Math.cos(<f64>(clock * 0.028 + <f32>order)) * 3 : 0;
  const x: f32 = <f32>640.0 + (targetX - <f32>640.0) * eased + wobbleX;
  const y: f32 = <f32>214.0 + (targetY - <f32>214.0) * eased + wobbleY;
  if (flight >= 1 && face && card != NO_CARD) drawCardFace(x, y, w, h, card, false);
  else drawCardBack(x, y, w, h);
}

function drawPotAndBoard(): void {
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_CENTER);
  text("POT", 640, 192, 11, 0xa7f3d0);
  tReset();
  tNum(pot);
  tStr(" chips");
  tDraw(640, 214, 18, 0xfde68a);

  const start: f32 = <f32>640.0 - (BOARD_STEP * <f32>4.0 + CARD_W) * <f32>0.5;
  for (let i = 0; i < BOARD_CARDS; i++) {
    const card = i < boardLen ? <i32>BOARD[i] : NO_CARD;
    if (card != NO_CARD) drawCardFace(start + <f32>i * BOARD_STEP, 230, CARD_W, CARD_H, card, celebrationT > 0);
    else {
      fillRound(start + <f32>i * BOARD_STEP, 230, CARD_W, CARD_H, 8, 0x0b3828);
      strokeRound(start + <f32>i * BOARD_STEP, 230, CARD_W, CARD_H, 8, 1, 0x286347);
    }
  }
  if (boardLen > 0) {
    setFont(FONT_BOLD);
    setTextAlign(ALIGN_CENTER);
    const score = evaluateLocalScore();
    const label = categoryName(bestCategory, score);
    const activeGlow = bestCategory >= HAND_PAIR && celebrationT > 0;
    fillRound(484, 334, 312, 34, 16, activeGlow ? 0x713f12 : 0x102e25);
    if (activeGlow) {
      setGlow(14, 0xfbbf24);
      strokeRound(484, 334, 312, 34, 16, 2, 0xfbbf24);
      setGlow(0, 0);
    } else strokeRound(484, 334, 312, 34, 16, 1, 0x286347);
    text(label, 640, 356, 14, activeGlow ? 0xfef3c7 : 0x86efac);
  }
  setTextAlign(ALIGN_LEFT);
}

function evaluateLocalScore(): i32 {
  if (localHole0 == NO_CARD || localHole1 == NO_CARD || boardLen < 3) return 0;
  EVAL_HAND[0] = <u8>localHole0;
  EVAL_HAND[1] = <u8>localHole1;
  for (let i = 0; i < boardLen; i++) EVAL_HAND[i + 2] = BOARD[i];
  return evaluateBest(EVAL_HAND, boardLen + 2);
}

function drawHeroCardsAndOdds(): void {
  if (localHole0 == NO_CARD || localHole1 == NO_CARD) return;
  drawAnimatedHole(558, 374, HOLE_W, HOLE_H, localHole0, true, seatCount * 2);
  drawAnimatedHole(646, 374, HOLE_W, HOLE_H, localHole1, true, seatCount * 2 + 1);
  const color = equity >= 60 ? 0x4ade80 : equity >= 35 ? 0xfacc15 : 0xf87171;
  fillRound(790, 390, 240, 92, 12, 0x0a201b);
  strokeRound(790, 390, 240, 92, 12, 1.3, color);
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_CENTER);
  text("CƠ HỘI THẮNG", 910, 414, 11, 0xa7f3d0);
  tReset();
  tNum(equity);
  tStr("%");
  tDraw(910, 449, 25, color);
  const callAmount = min(max(0, currentBet - STREET_BETS[localSeat]), STACKS[localSeat]);
  if (callAmount > 0 && turn == localSeat && isBettingPhase(phase)) {
    const finalPot = pot + callAmount;
    const requiredEquity = finalPot > 0 ? min(100, (callAmount * 100 + finalPot - 1) / finalPot) : 0;
    tReset();
    tStr("CẦN ");
    tNum(requiredEquity);
    tStr("% ĐỂ THEO");
    tDraw(910, 470, 10, equity >= requiredEquity ? 0x86efac : 0xfde68a);
  } else if (bestCategory >= HAND_PAIR) {
    const handLabel = categoryName(bestCategory, evaluateLocalScore());
    text(handLabel, 910, 470, 10, 0xfde68a);
  }
  setTextAlign(ALIGN_LEFT);
}

function drawActions(): void {
  fillRound(150, 584, 980, 120, 14, 0x071813);
  strokeRound(150, 584, 980, 120, 14, 1.4, 0x47604b);
  const myTurn = isBettingPhase(phase) && turn == localSeat && FOLDED[localSeat] == 0 && ALL_IN[localSeat] == 0;
  const owing = max(0, currentBet - STREET_BETS[localSeat]);
  if (phase == PH_SHOWDOWN || phase == PH_TOURNAMENT_OVER) {
    const champion = winner == localSeat;
    if (phase == PH_TOURNAMENT_OVER && STACKS[localSeat] == 0) {
      setFont(FONT_BOLD);
      setTextAlign(ALIGN_CENTER);
      const seconds = <i32>Mathf.ceil(bustExitT / 1000);
      tReset();
      tStr("HẾT CHIP · TRỞ VỀ GAME HUB SAU ");
      tNum(seconds);
      tStr(" GIÂY");
      tDraw(640, 621, 13, 0xfca5a5);
      setTextAlign(ALIGN_LEFT);
      return;
    }
    drawButton(536, ACTION_Y, 208, ACTION_H, phase == PH_TOURNAMENT_OVER ? "THẮNG GIẢI" : "VÁN TIẾP THEO",
      champion ? 0x15803d : 0x14532d, 0x4ade80, phase == PH_SHOWDOWN);
    return;
  }

  setFont(FONT_SANS);
  setTextAlign(ALIGN_CENTER);
  if (myTurn) {
    tReset();
    tStr(owing == 0 ? "ĐẾN LƯỢT BẠN · CHECK HOẶC CƯỢC · " : "ĐẾN LƯỢT BẠN · THEO CƯỢC · ");
    tNum(turnTimerSeconds);
    tStr(" GIÂY");
    tDraw(640, 612, 11, turnTimerSeconds <= 5 ? 0xf87171 : 0xa7f3d0);
  } else {
    text("Chờ người chơi hành động...", 640, 612, 11, 0x94a3b8);
  }

  drawButton(170, ACTION_Y, 110, ACTION_H, "BỎ BÀI", 0x7f1d1d, 0xf87171, myTurn);
  if (owing == 0) drawButton(288, ACTION_Y, 150, ACTION_H, "CHECK", 0x14532d, 0x4ade80, myTurn);
  else drawAmountButton(288, ACTION_Y, 150, ACTION_H, "THEO ", min(owing, STACKS[localSeat]), 0x14532d, 0x4ade80, myTurn);

  drawButton(448, ACTION_Y, 42, ACTION_H, "−", 0x1e293b, 0x64748b, myTurn);
  drawAmountButton(496, ACTION_Y, 230, ACTION_H, currentBet == 0 ? "CƯỢC " : "TĂNG ",
    max(0, raiseTarget), 0x1d4ed8, 0x60a5fa,
    myTurn && STACKS[localSeat] > owing && raiseTarget > currentBet);
  drawButton(734, ACTION_Y, 42, ACTION_H, "+", 0x1e293b, 0x64748b,
    myTurn && raiseTarget < STREET_BETS[localSeat] + STACKS[localSeat]);
  drawButton(782, ACTION_Y, 110, ACTION_H, "ALL-IN", 0x7c2d12, 0xfb923c, myTurn && STACKS[localSeat] > 0);
  setTextAlign(ALIGN_LEFT);
}

function drawCelebration(): void {
  if (bannerT <= 0 || bannerActor == NO_SEAT) return;
  const alpha: f32 = min<f32>(1, bannerT / 450);
  setAlpha(alpha);
  const cat = bannerCategory;
  const color = cat >= HAND_FULL_HOUSE ? 0xfbbf24 : cat >= HAND_STRAIGHT ? 0x60a5fa : 0x4ade80;
  const glow: f32 = cat >= HAND_QUADS ? 22 : cat >= HAND_STRAIGHT ? 15 : 8;
  setGlow(glow, color);
  fillRound(790, 490, 320, 48, 18, 0x0b1c22);
  strokeRound(790, 490, 320, 48, 18, cat >= HAND_STRAIGHT ? 2.5 : 1.5, color);
  setGlow(0, 0);
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_CENTER);
  tReset();
  tStr(bannerActor == localSeat ? "BẠN THẮNG · " : "TAY BÀI · ");
  tStr(categoryName(cat, bannerActor == localSeat ? evaluateLocalScore() : 0));
  tDraw(950, 520, 12, color);
  setAlpha(1);
  setTextAlign(ALIGN_LEFT);
}

export function viewRender(): void {
  if (!hasState) {
    hostClear(0x06121b);
    setFont(FONT_BOLD);
    setTextAlign(ALIGN_CENTER);
    text("Đang kết nối bàn Poker...", W * 0.5, H * 0.5, 22, 0xe2e8f0);
    return;
  }
  drawTable();
}

export function viewDebugCategory(cardsLen: i32): i32 {
  return cardsLen >= 5 && cardsLen <= 7 ? ((evaluateBest(EVAL_HAND, cardsLen) >> 24) & 15) : 0;
}
export function viewDebugEquity(): i32 { return equity; }
export function viewDebugPhase(): i32 { return phase; }
export function viewDebugTurn(): i32 { return turn; }
export function viewShouldExit(): bool { return exitRequested; }
export function viewDebugHole(seat: i32, index: i32): i32 {
  return seat >= 0 && seat < MAX_PLAYERS && index >= 0 && index < 2 ? HOLES[seat * 2 + index] : -1;
}
