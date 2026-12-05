// Catte client view: 1280x720 table for up to 6 seats, hand selection, Đánh / Úp buttons,
// shuffle & deal animation, card flights, round-6 reveal and the result panel.
// Every seat runs this. It never calls the dealer: on seat 0 intents go through bus.ts.
import { busPushIntent } from "./bus";
import {
  ALIGN_CENTER, ALIGN_LEFT, ALIGN_RIGHT, FONT_BOLD, FONT_MONO, FONT_SANS,
  SND_BOOM, SND_BUZZER, SND_FLIP, SND_LOCK, SND_LOSE, SND_MOVE, SND_PERFECT, SND_SHUFFLE, SND_TICK, SND_TURN, SND_WIN,
  fillEllipse, fillRect, fillRound, hostClear, netSendReliable, playSound, setAlpha, setFont, setGlow, setOrigin,
  setTextAlign, setTextMaxWidth, strokeEllipse, strokeRound, tChar, tDraw, tNum, tReset, tStr, text,
} from "./host";
import {
  BN_AN_TON, BN_CHET_TUNG, BN_CHUNG, BN_LAT_BAI, BN_THANG, BN_THANG_TRANG, BN_THANG_TUNG,
  addShake, banner, bannerActive, burst, confetti, drawAura, fireworks, renderFx, renderFxOverlay, resetFx, ring, shakeX, shakeY,
  stamp, triggerFlash, updateFx,
} from "./fx";
import { tName } from "./names";
import { beats, cardRank, cardSuit, isRedCard, isValidCard } from "./rules";
import {
  ACE_FINE, EV_CHET_TUNG, EV_DEAL, EV_FOLD, EV_PLAY, EV_REVEAL, EV_THANG_TRANG, EV_THANG_TUNG, EV_TRICK_WIN,
  EV_WIN, FL_ACTED, FL_CHET, FL_FOLDED, FL_TON, FOLD_MARK, HAND_SIZE, MAX_PLAYERS, MSG_FOLD, MSG_HELLO, MSG_PLAY,
  MSG_REMATCH, NO_CARD, NO_SEAT, OFF_ACE_PEN, OFF_BOTS, OFF_COUNTS, OFF_DELTA, OFF_EV_ARG, OFF_EV_ACTOR,
  OFF_EV_SEQ, OFF_EV_TARGET, OFF_EV_TYPE, OFF_FLAGS, OFF_FOLDS, OFF_GAME_NO, OFF_HIGH_CARD, OFF_HIGH_SEAT,
  OFF_LEADER, OFF_MY_HAND, OFF_MY_LEN, OFF_PHASE, OFF_REVEAL, OFF_ROUND, OFF_SCORES, OFF_SEATS, OFF_SHUFFLE_MS,
  OFF_TIMER, OFF_TONS, OFF_TRANG_HAND, OFF_TRANG_KIND, OFF_TRICK, OFF_TURN, OFF_UP_HIST, OFF_WIN_KIND, OFF_WINNER,
  PH_OVER, PH_PLAY, PH_REVEAL, PH_SHUFFLE, RIFFLE_MS, SHUFFLE_MS, SOLO_SEATS, STAKE, STATE_LEN, TRICK_ROUNDS,
  WIN_NONE, WIN_TRANG, WIN_TUNG,
} from "./shared";

// ---------- Layout ----------
const W: f32 = 1280;
const H: f32 = 720;
const TCX: f32 = 640;
const TCY: f32 = 300;

const CARD_W: f32 = 96;
const CARD_H: f32 = 136;
const CARD_STEP: f32 = 104;
const HAND_Y: f32 = 566;
const LIFT: f32 = 26;

const TR_W: f32 = 66;
const TR_H: f32 = 94;

const BTN_X: f32 = 984;
const BTN_W: f32 = 172;
const BTN_H: f32 = 50;
const BTN_PLAY_Y: f32 = 574;
const BTN_FOLD_Y: f32 = 638;

const RM_X: f32 = 540;
const RM_Y: f32 = 566;
const RM_W: f32 = 200;
const RM_H: f32 = 44;

const FLY_MS: f32 = 320;
const DEAL_FLIGHT_MS: f32 = 260;
const PI2: f32 = 6.2831853;

const RANK_LABELS: StaticArray<string> = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];
const SUIT_CODES: StaticArray<i32> = [9824, 9827, 9830, 9829]; // ♠ ♣ ♦ ♥
const SEAT_COLORS: StaticArray<i32> = [0x22c55e, 0x3b82f6, 0xf59e0b, 0xec4899, 0xa855f7, 0x14b8a6];

// ---------- State mirror ----------
let localSeat: i32 = 0;
let seatCount: i32 = SOLO_SEATS;
let soloBots: bool = false;
let hasState: bool = false;
let phase: i32 = PH_SHUFFLE;
let round: i32 = 1;
let turn: i32 = NO_SEAT;
let leader: i32 = 0;
let highSeat: i32 = NO_SEAT;
let highCard: i32 = NO_CARD;
let winner: i32 = NO_SEAT;
let winKind: i32 = WIN_NONE;
let trangKind: i32 = 0;
let timerMs: f32 = 0;
let gameNo: i32 = -1;
let lastEvSeq: i32 = -1;
let shuffleMs: f32 = 0;
let dealSoundStep: i32 = 0;
let helloTimer: f32 = 0;
let clock: f32 = 0;
let revealT: f32 = 0;

let myLen: i32 = 0;
const MY_HAND = new StaticArray<u8>(HAND_SIZE);
const COUNTS = new StaticArray<i32>(MAX_PLAYERS);
const FOLDS = new StaticArray<i32>(MAX_PLAYERS);
const FLAGS = new StaticArray<i32>(MAX_PLAYERS);
const TRICK = new StaticArray<i32>(MAX_PLAYERS);
const TONS = new StaticArray<i32>(MAX_PLAYERS);
const SCORES = new StaticArray<i32>(MAX_PLAYERS);
const DELTA = new StaticArray<i32>(MAX_PLAYERS);
const ACE_PEN = new StaticArray<i32>(MAX_PLAYERS);
const REVEAL = new StaticArray<i32>(MAX_PLAYERS);
const UP_HIST = new StaticArray<i32>(MAX_PLAYERS * TRICK_ROUNDS);
const TRANG_HAND = new StaticArray<i32>(HAND_SIZE);

// Per-seat flight of the card just played (0..1) and a short "Úp" bubble.
const FLY_T = new StaticArray<f32>(MAX_PLAYERS);
const BUBBLE_T = new StaticArray<f32>(MAX_PLAYERS);
const FLOAT_T = new StaticArray<f32>(MAX_PLAYERS);

let selCard: i32 = -1;
const MSG_BUF: usize = memory.data(8);

let px: f32 = -1;
let py: f32 = -1;
let prevButtons: i32 = 0;
let prevKeys: i32 = 0;

// ---------- Geometry ----------

function relSeat(seat: i32): i32 {
  return (seat - localSeat + seatCount) % seatCount;
}

/** Seats sit on an ellipse, clockwise on screen from the local seat at the bottom. */
function seatAngle(seat: i32): f32 {
  return PI2 * 0.25 + <f32>relSeat(seat) * PI2 / <f32>seatCount;
}

function seatX(seat: i32): f32 {
  if (relSeat(seat) == 0) return 210;
  return TCX + Mathf.cos(seatAngle(seat)) * 530;
}

function seatY(seat: i32): f32 {
  if (relSeat(seat) == 0) return 628;
  return Mathf.max(78, 318 + Mathf.sin(seatAngle(seat)) * 262);
}

function trickX(seat: i32): f32 {
  return TCX + Mathf.cos(seatAngle(seat)) * 262;
}

function trickY(seat: i32): f32 {
  return Mathf.max(206, TCY + Mathf.sin(seatAngle(seat)) * 128);
}

function ease(t: f32): f32 {
  const k = Mathf.min(1, Mathf.max(0, t));
  return 1 - (1 - k) * (1 - k) * (1 - k);
}

function handX(i: i32, n: i32): f32 {
  const total = <f32>(max(n, 1) - 1) * CARD_STEP + CARD_W;
  return (W - total) * 0.5 + <f32>i * CARD_STEP;
}

function isIn(seat: i32): bool {
  return seat >= 0 && seat < seatCount;
}

function myTurn(): bool {
  return phase == PH_PLAY && turn == localSeat;
}

function leadingNow(): bool {
  return highCard == NO_CARD;
}

function selIndex(): i32 {
  if (selCard < 0) return -1;
  for (let i = 0; i < myLen; i++) if (<i32>MY_HAND[i] == selCard) return i;
  return -1;
}

function canPlaySel(): bool {
  return myTurn() && selIndex() >= 0 && beats(selCard, highCard);
}

function canFoldSel(): bool {
  return myTurn() && selIndex() >= 0 && !leadingNow();
}

// ---------- Intents ----------

/** Seat 0 runs the dealer locally and the host drops self-addressed messages: use the bus. */
function sendToDealer(len: i32): void {
  if (localSeat == 0) busPushIntent(MSG_BUF, len);
  else netSendReliable(0, MSG_BUF, len);
}

function sendPlay(): void {
  if (!canPlaySel()) {
    if (myTurn()) playSound(SND_BUZZER, 0);
    return;
  }
  store<u8>(MSG_BUF, <u8>MSG_PLAY);
  store<u8>(MSG_BUF, <u8>selCard, 1);
  selCard = -1;
  sendToDealer(2);
}

function sendFold(): void {
  if (!canFoldSel()) {
    if (myTurn()) playSound(SND_BUZZER, 0);
    return;
  }
  store<u8>(MSG_BUF, <u8>MSG_FOLD);
  store<u8>(MSG_BUF, <u8>selCard, 1);
  selCard = -1;
  sendToDealer(2);
}

function sendRematch(): void {
  if (phase != PH_OVER) return;
  store<u8>(MSG_BUF, <u8>MSG_REMATCH);
  sendToDealer(1);
}

function hit(x: f32, y: f32, w: f32, h: f32): bool {
  return px >= x && px <= x + w && py >= y && py <= y + h;
}

function hoveredCard(): i32 {
  if (phase == PH_SHUFFLE || phase == PH_OVER) return -1;
  for (let i = myLen - 1; i >= 0; i--) {
    const x = handX(i, myLen);
    const lifted = <i32>MY_HAND[i] == selCard;
    const top = HAND_Y - (lifted ? LIFT : 0);
    if (px >= x && px <= x + CARD_W && py >= top && py <= HAND_Y + CARD_H) return i;
  }
  return -1;
}

function handleClick(): void {
  if (!hasState) return;
  if (phase == PH_OVER) {
    if (hit(RM_X, RM_Y, RM_W, RM_H)) {
      playSound(SND_TICK, 0);
      sendRematch();
    }
    return;
  }
  if (phase != PH_PLAY) return;
  if (hit(BTN_X, BTN_PLAY_Y, BTN_W, BTN_H)) {
    sendPlay();
    return;
  }
  if (hit(BTN_X, BTN_FOLD_Y, BTN_W, BTN_H)) {
    sendFold();
    return;
  }
  const i = hoveredCard();
  if (i >= 0) {
    const c = <i32>MY_HAND[i];
    selCard = selCard == c ? -1 : c;
    playSound(SND_MOVE, 0);
  }
}

// ---------- State sync ----------

export function viewInit(local: i32, players: i32): void {
  localSeat = local;
  soloBots = players == 1;
  seatCount = soloBots ? SOLO_SEATS : max(2, min(MAX_PLAYERS, players));
  hasState = false;
  phase = PH_SHUFFLE;
  lastEvSeq = -1;
  gameNo = -1;
  shuffleMs = 0;
  dealSoundStep = 0;
  helloTimer = 0;
  myLen = 0;
  selCard = -1;
  for (let s = 0; s < MAX_PLAYERS; s++) {
    FLY_T[s] = 1;
    BUBBLE_T[s] = 0;
    FLOAT_T[s] = 0;
    TRICK[s] = NO_CARD;
  }
  resetFx();
  if (local != 0) {
    store<u8>(MSG_BUF, <u8>MSG_HELLO);
    netSendReliable(0, MSG_BUF, 1);
  }
}

export function viewOnState(ptr: usize, len: i32): void {
  if (len < STATE_LEN) return;
  const firstState = !hasState;
  const prevPhase = phase;
  const prevTurn = turn;
  hasState = true;
  phase = <i32>load<u8>(ptr, OFF_PHASE);
  seatCount = max(2, min(MAX_PLAYERS, <i32>load<u8>(ptr, OFF_SEATS)));
  soloBots = load<u8>(ptr, OFF_BOTS) != 0;
  round = <i32>load<u8>(ptr, OFF_ROUND);
  turn = <i32>load<u8>(ptr, OFF_TURN);
  leader = <i32>load<u8>(ptr, OFF_LEADER);
  highSeat = <i32>load<u8>(ptr, OFF_HIGH_SEAT);
  highCard = <i32>load<u8>(ptr, OFF_HIGH_CARD);
  winner = <i32>load<u8>(ptr, OFF_WINNER);
  winKind = <i32>load<u8>(ptr, OFF_WIN_KIND);
  trangKind = <i32>load<u8>(ptr, OFF_TRANG_KIND);
  timerMs = <f32>load<u16>(ptr, OFF_TIMER) * 1000;
  const newGame = <i32>load<u16>(ptr, OFF_GAME_NO);

  myLen = min(<i32>load<u8>(ptr, OFF_MY_LEN), HAND_SIZE);
  for (let i = 0; i < myLen; i++) MY_HAND[i] = load<u8>(ptr + <usize>(OFF_MY_HAND + i));
  for (let s = 0; s < MAX_PLAYERS; s++) {
    const p = ptr + <usize>s;
    COUNTS[s] = <i32>load<u8>(p, OFF_COUNTS);
    FOLDS[s] = <i32>load<u8>(p, OFF_FOLDS);
    FLAGS[s] = <i32>load<u8>(p, OFF_FLAGS);
    TRICK[s] = <i32>load<u8>(p, OFF_TRICK);
    TONS[s] = <i32>load<u8>(p, OFF_TONS);
    SCORES[s] = load<i32>(ptr + <usize>(s * 4), OFF_SCORES);
    DELTA[s] = load<i32>(ptr + <usize>(s * 4), OFF_DELTA);
    ACE_PEN[s] = <i32>load<u8>(p, OFF_ACE_PEN);
    REVEAL[s] = <i32>load<u8>(p, OFF_REVEAL);
  }
  for (let i = 0; i < MAX_PLAYERS * TRICK_ROUNDS; i++) UP_HIST[i] = <i32>load<u8>(ptr + <usize>i, OFF_UP_HIST);
  for (let i = 0; i < HAND_SIZE; i++) TRANG_HAND[i] = <i32>load<u8>(ptr + <usize>i, OFF_TRANG_HAND);
  if (selIndex() < 0) selCard = -1;

  if (newGame != gameNo) {
    gameNo = newGame;
    selCard = -1;
    shuffleMs = phase == PH_SHUFFLE ? <f32>load<u16>(ptr, OFF_SHUFFLE_MS) : SHUFFLE_MS;
    dealSoundStep = 0;
    for (let s = 0; s < MAX_PLAYERS; s++) FLY_T[s] = 1;
  }

  const evSeq = <i32>load<u16>(ptr, OFF_EV_SEQ);
  if (evSeq != lastEvSeq) {
    lastEvSeq = evSeq;
    onEvent(
      <i32>load<u8>(ptr, OFF_EV_TYPE), <i32>load<u8>(ptr, OFF_EV_ACTOR), <i32>load<u8>(ptr, OFF_EV_TARGET),
      <i32>load<u8>(ptr, OFF_EV_ARG), firstState,
    );
  }
  if (myTurn() && (prevTurn != localSeat || prevPhase != PH_PLAY) && !firstState) playSound(SND_TURN, 0);
}

function onEvent(ev: i32, actor: i32, target: i32, arg: i32, firstState: bool): void {
  const valid = isIn(actor);
  if (ev == EV_DEAL) {
    if (!firstState) playSound(SND_SHUFFLE, 0);
    return;
  }
  if (firstState) return; // joined mid-game: no replayed fanfare
  const ax = valid ? seatX(actor) : TCX;
  const ay = valid ? seatY(actor) : TCY;
  if (ev == EV_PLAY && valid) {
    FLY_T[actor] = 0;
    playSound(SND_FLIP, 0);
    if (round == 5 && actor == leader) {
      banner(BN_CHUNG, actor, 0, 1500);
      ring(trickX(actor), trickY(actor), 80, 0x38bdf8, 700, FLY_MS);
      playSound(SND_LOCK, 0);
    } else if (actor != leader) {
      // Beat the table: the new card takes Tồn for now.
      ring(trickX(actor), trickY(actor), 60, 0x4ade80, 520, FLY_MS);
      burst(trickX(actor), trickY(actor), 14, 0.25, 0x4ade80, 0xfacc15);
    }
  } else if (ev == EV_FOLD && valid) {
    FLY_T[actor] = 0;
    BUBBLE_T[actor] = 1100;
    playSound(SND_MOVE, 0);
  } else if (ev == EV_TRICK_WIN && valid) {
    banner(BN_AN_TON, actor, arg, 1100);
    ring(ax, ay, 70, 0x4ade80, 700, 0);
    burst(ax, ay, 22, 0.3, 0x4ade80, 0xfde68a);
    playSound(SND_LOCK, 0);
  } else if (ev == EV_CHET_TUNG) {
    banner(BN_CHET_TUNG, actor, arg, 1900);
    let k = 0;
    for (let s = 0; s < seatCount; s++) {
      if ((arg & (1 << s)) == 0) continue;
      stamp(s, seatX(s), seatY(s) - (relSeat(s) == 0 ? 50 : 0), <f32>k * 180);
      k++;
    }
    addShake(14);
    triggerFlash(0xdc2626, 0.35);
    playSound(SND_BOOM, 0);
    if ((arg & (1 << localSeat)) != 0) playSound(SND_LOSE, 0);
  } else if (ev == EV_REVEAL) {
    revealT = 0;
    banner(BN_LAT_BAI, actor, 0, 1500);
    playSound(SND_FLIP, 0);
  } else if (ev == EV_WIN || ev == EV_THANG_TUNG || ev == EV_THANG_TRANG) {
    for (let s = 0; s < MAX_PLAYERS; s++) FLOAT_T[s] = 2200;
    if (ev == EV_THANG_TRANG) {
      banner(BN_THANG_TRANG, actor, arg, 2600);
      fireworks(6);
      triggerFlash(0xfef08a, 0.5);
      playSound(SND_PERFECT, 0);
    } else if (ev == EV_THANG_TUNG) {
      banner(BN_THANG_TUNG, actor, arg, 2400);
      fireworks(4);
      triggerFlash(0xfef08a, 0.35);
      playSound(SND_PERFECT, 0);
    } else {
      banner(BN_THANG, actor, arg, 2000);
      fireworks(2);
    }
    confetti(70);
    addShake(6);
    playSound(actor == localSeat ? SND_WIN : SND_LOSE, 0);
  }
}

// ---------- Input & update ----------

export function viewPointer(x: f32, y: f32, buttons: i32): void {
  px = x;
  py = y;
  const down = (buttons & 1) != 0;
  const wasDown = (prevButtons & 1) != 0;
  prevButtons = buttons;
  if (down && !wasDown) handleClick();
}

function moveSelection(dir: i32): void {
  if (myLen <= 0) return;
  let i = selIndex();
  i = i < 0 ? (dir > 0 ? 0 : myLen - 1) : (i + dir + myLen) % myLen;
  selCard = <i32>MY_HAND[i];
  playSound(SND_MOVE, 0);
}

export function viewInput(mask: i32): void {
  const pressed = mask & ~prevKeys;
  prevKeys = mask;
  if (pressed & 16) {
    if (phase == PH_PLAY) sendPlay();
    else if (phase == PH_OVER) sendRematch();
  }
  if (pressed & 32) sendFold();
  if (pressed & 4) moveSelection(-1);
  if (pressed & 8) moveSelection(1);
}

export function viewUpdate(dt: f32): void {
  clock += dt;
  updateFx(dt);
  if (!hasState && localSeat != 0) {
    helloTimer += dt;
    if (helloTimer >= 500) {
      helloTimer = 0;
      store<u8>(MSG_BUF, <u8>MSG_HELLO);
      netSendReliable(0, MSG_BUF, 1);
    }
  }
  if (phase == PH_SHUFFLE) {
    shuffleMs = Mathf.min(shuffleMs + dt, SHUFFLE_MS);
    const dealt = dealtCount();
    if (dealt > dealSoundStep) {
      if ((dealt & 1) == 1) playSound(SND_FLIP, 0);
      dealSoundStep = dealt;
    }
  }
  if (timerMs > 0) timerMs = Mathf.max(0, timerMs - dt);
  if (phase == PH_REVEAL || phase == PH_OVER) revealT += dt;
  for (let s = 0; s < MAX_PLAYERS; s++) {
    if (FLY_T[s] < 1) FLY_T[s] = Mathf.min(1, FLY_T[s] + dt / FLY_MS);
    if (BUBBLE_T[s] > 0) BUBBLE_T[s] -= dt;
    if (FLOAT_T[s] > 0) FLOAT_T[s] -= dt;
  }
}

// ---------- Deal timing ----------

function totalDeal(): i32 {
  return seatCount * HAND_SIZE;
}

function dealGap(): f32 {
  return (SHUFFLE_MS - RIFFLE_MS - DEAL_FLIGHT_MS - 120) / <f32>totalDeal();
}

function dealtCount(): i32 {
  if (shuffleMs < RIFFLE_MS) return 0;
  return min(totalDeal(), <i32>((shuffleMs - RIFFLE_MS) / dealGap()) + 1);
}

/** Cards already landed at `seat` during the deal (card k goes to (leader + k) % seats). */
function landedFor(seat: i32): i32 {
  if (phase != PH_SHUFFLE) return HAND_SIZE;
  const t = shuffleMs - RIFFLE_MS - DEAL_FLIGHT_MS;
  if (t < 0) return 0;
  const landed = min(totalDeal(), <i32>(t / dealGap()) + 1);
  const offset = (seat - leader + seatCount) % seatCount;
  if (landed <= offset) return 0;
  return min(HAND_SIZE, (landed - offset + seatCount - 1) / seatCount);
}

// ---------- Cards ----------

function suitColor(card: i32): i32 {
  return isRedCard(card) ? 0xdc2626 : 0x0f172a;
}

function drawSuit(card: i32, x: f32, y: f32, size: f32): void {
  tReset();
  tChar(SUIT_CODES[cardSuit(card)]);
  tDraw(x, y, size, suitColor(card));
}

/** Card face; `sx` (0..1) squeezes it horizontally for the flip animation. */
function drawCardFace(x: f32, y: f32, w: f32, h: f32, card: i32, glow: i32, dim: bool, sx: f32): void {
  if (!isValidCard(card)) return;
  const cw = w * Mathf.max(0.04, sx);
  const cx0 = x + (w - cw) * 0.5;
  const r: f32 = w * 0.1;
  const color = suitColor(card);
  const rank = cardRank(card);
  setAlpha(0.3);
  fillRound(cx0 + 3, y + 5, cw, h, r, 0x000000);
  setAlpha(1);
  if (glow != 0) {
    setGlow(16, glow);
    fillRound(cx0 - 3, y - 3, cw + 6, h + 6, r + 2, glow);
    setGlow(0, 0);
  }
  fillRound(cx0, y, cw, h, r, 0xfffdf7);
  strokeRound(cx0, y, cw, h, r, 1.2, 0xd6d3d1);
  if (sx < 0.5) return;
  if (rank == 12) strokeRound(cx0 + 4, y + 4, cw - 8, h - 8, r - 2, 1.5, 0xf59e0b);
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_CENTER);
  const ix = cx0 + cw * 0.17;
  text(RANK_LABELS[rank], ix, y + h * 0.2, w * 0.25, color);
  drawSuit(card, ix, y + h * 0.36, w * 0.21);
  if (rank >= 9 && rank <= 11) {
    const fx = cx0 + cw * 0.3;
    const fy = y + h * 0.22;
    const fw = cw * 0.6;
    const fh = h * 0.6;
    fillRound(fx, fy, fw, fh, 4, isRedCard(card) ? 0xfee2e2 : 0xe2e8f0);
    strokeRound(fx, fy, fw, fh, 4, 1, color);
    text(RANK_LABELS[rank], fx + fw * 0.5, fy + fh * 0.58, w * 0.4, color);
    drawSuit(card, fx + fw * 0.5, fy + fh * 0.9, w * 0.18);
  } else {
    drawSuit(card, cx0 + cw * 0.58, y + h * 0.7, w * (rank == 12 ? 0.62 : 0.5));
  }
  text(RANK_LABELS[rank], cx0 + cw * 0.84, y + h * 0.93, w * 0.2, color);
  setTextAlign(ALIGN_LEFT);
  if (dim) {
    setAlpha(0.45);
    fillRound(cx0, y, cw, h, r, 0x0f172a);
    setAlpha(1);
  }
}

function drawCardBack(x: f32, y: f32, w: f32, h: f32): void {
  const r: f32 = w * 0.1;
  setAlpha(0.28);
  fillRound(x + 2, y + 3, w, h, r, 0x000000);
  setAlpha(1);
  fillRound(x, y, w, h, r, 0xfaf5e8);
  fillRound(x + 3, y + 3, w - 6, h - 6, r * 0.7, 0x1e3a8a);
  strokeRound(x + 6, y + 6, w - 12, h - 12, r * 0.5, 1.2, 0xfbbf24);
  const cx = x + w * 0.5;
  const cy = y + h * 0.5;
  fillEllipse(cx, cy, w * 0.2, w * 0.2, 0x172554);
  strokeEllipse(cx, cy, w * 0.2, w * 0.2, 1, 0xfbbf24);
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_CENTER);
  tReset();
  tChar(9829);
  tDraw(cx, cy + w * 0.09, w * 0.26, 0xfbbf24);
  setTextAlign(ALIGN_LEFT);
}

function tCard(card: i32): void {
  if (!isValidCard(card)) {
    tStr("-");
    return;
  }
  tStr(RANK_LABELS[cardRank(card)]);
  tChar(SUIT_CODES[cardSuit(card)]);
}

// ---------- Table ----------

function drawTable(): void {
  hostClear(0x0b0610);
  fillRound(18, 12, W - 36, H - 24, 150, 0x2b1408);
  fillRound(26, 18, W - 52, H - 36, 144, 0x4a2410);
  strokeRound(26, 18, W - 52, H - 36, 144, 2, 0xb45309);
  fillRound(44, 34, W - 88, H - 68, 128, 0x3b0d1d);
  for (let i = 0; i < 7; i++) {
    const k = <f32>i / 7;
    const shade = i < 2 ? 0x4a1026 : i < 4 ? 0x58132e : i < 6 ? 0x661735 : 0x731a3c;
    fillEllipse(TCX, TCY + 10, 570 * (1 - k * 0.55), 255 * (1 - k * 0.5), shade);
  }
  strokeEllipse(TCX, TCY + 10, 480, 205, 1.5, 0x9f1239);
  setAlpha(0.35);
  strokeEllipse(TCX, TCY + 10, 465, 193, 1, 0xd4af37);
  setAlpha(0.06);
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_CENTER);
  text("CATTE", TCX, TCY + 70, 64, 0xffffff);
  setAlpha(1);
  setTextAlign(ALIGN_LEFT);
}

function drawCenterInfo(): void {
  setTextAlign(ALIGN_CENTER);
  setFont(FONT_BOLD);
  tReset();
  if (phase == PH_SHUFFLE) {
    tStr(shuffleMs < RIFFLE_MS ? "ĐANG XÀO BÀI…" : "ĐANG CHIA 6 LÁ…");
    setGlow(12, 0xfacc15);
    tDraw(TCX, TCY - 92, 24, 0xfef08a);
    setGlow(0, 0);
    setTextAlign(ALIGN_LEFT);
    return;
  }
  tStr("VÒNG ");
  tNum(min(round, 6));
  tStr("/6 · ");
  if (round <= 4) tStr("ĐÁNH TỒN");
  else if (round == 5) tStr("CHƯNG BÀI");
  else tStr("LẬT BÀI");
  tDraw(TCX, TCY - 6, 22, round == 5 ? 0x7dd3fc : round == 6 ? 0xf0abfc : 0xfde68a);
  setFont(FONT_SANS);
  tReset();
  if (phase == PH_PLAY && highCard != NO_CARD) {
    tStr("Lá cao nhất: ");
    tCard(highCard);
    tStr(" · ");
    tName(highSeat, soloBots);
  } else if (phase == PH_PLAY && isIn(turn)) {
    tName(turn, soloBots);
    tStr(" dẫn vòng: đánh ngửa 1 lá bất kỳ");
  } else if (phase == PH_REVEAL || phase == PH_OVER) {
    if (isIn(highSeat) && round == 6) {
      tStr("Lá thắng: ");
      tCard(highCard);
    }
  }
  tDraw(TCX, TCY + 20, 15, 0xf1f5f9);
  setTextAlign(ALIGN_LEFT);
}

function drawAvatar(seat: i32, cx: f32, cy: f32, r: f32, active: bool): void {
  const fl = FLAGS[seat];
  if ((fl & FL_TON) != 0 && (fl & FL_CHET) == 0) drawAura(cx, cy, r, clock, 0x16a34a);
  if (phase == PH_PLAY && highSeat == seat && round <= 5) drawAura(cx, cy, r + 4, clock * 1.5, 0xfacc15);
  if (active) {
    const pulse: f32 = 0.5 + 0.5 * Mathf.sin(clock * 0.008);
    setGlow(18 + pulse * 8, 0xfacc15);
    strokeEllipse(cx, cy, r + 6 + pulse * 3, r + 6 + pulse * 3, 3, 0xfacc15);
    setGlow(0, 0);
  }
  const col = SEAT_COLORS[seat % 6];
  fillEllipse(cx, cy, r, r, 0x140a10);
  strokeEllipse(cx, cy, r, r, 2.5, col);
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_CENTER);
  tReset();
  tChar(SUIT_CODES[seat & 3]);
  tDraw(cx, cy + r * 0.38, r * 1.05, col);
  setTextAlign(ALIGN_LEFT);
}

function drawTimer(cx: f32, cy: f32): void {
  const secs = <i32>Mathf.ceil(timerMs / 1000);
  if (secs <= 0) return;
  const warn = secs <= 5;
  fillRound(cx - 26, cy - 14, 52, 24, 12, warn ? 0x7f1d1d : 0x0f172a);
  strokeRound(cx - 26, cy - 14, 52, 24, 12, 1.5, warn ? 0xfca5a5 : 0xfacc15);
  setFont(FONT_MONO);
  setTextAlign(ALIGN_CENTER);
  tReset();
  tNum(secs);
  tChar(115);
  tDraw(cx, cy + 4, 14, 0xffffff);
  setTextAlign(ALIGN_LEFT);
}

function drawBadges(seat: i32, cx: f32, y: f32): void {
  const fl = FLAGS[seat];
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_CENTER);
  if ((fl & FL_CHET) != 0) {
    fillRound(cx - 54, y, 108, 22, 6, 0x7f1d1d);
    strokeRound(cx - 54, y, 108, 22, 6, 2, 0xef4444);
    text("CHẾT TÙNG", cx, y + 16, 13, 0xfecaca);
  } else if (TONS[seat] > 0) {
    fillRound(cx - 44, y, 88, 22, 6, 0x14532d);
    strokeRound(cx - 44, y, 88, 22, 6, 1.5, 0x4ade80);
    tReset();
    tStr("TỒN x");
    tNum(TONS[seat]);
    tDraw(cx, y + 16, 13, 0xbbf7d0);
  }
  setTextAlign(ALIGN_LEFT);
}

function drawFloat(seat: i32, x: f32, y: f32): void {
  const t = FLOAT_T[seat];
  if (t <= 0 || phase != PH_OVER || !isIn(seat)) return;
  const v = DELTA[seat];
  if (v == 0) return;
  const k: f32 = 1 - t / 2200;
  setAlpha(Mathf.min(1, t / 500));
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_CENTER);
  setGlow(12, v > 0 ? 0x22c55e : 0xef4444);
  tReset();
  if (v > 0) tChar(43);
  tNum(v);
  tDraw(x, y - k * 46, 28, v > 0 ? 0x86efac : 0xfca5a5);
  setGlow(0, 0);
  setTextAlign(ALIGN_LEFT);
  setAlpha(1);
}

function drawOpponent(seat: i32): void {
  const cx = seatX(seat);
  const cy = seatY(seat);
  const active = phase == PH_PLAY && turn == seat;
  const dead = (FLAGS[seat] & FL_CHET) != 0;
  const count = phase == PH_SHUFFLE ? landedFor(seat) : COUNTS[seat];
  if (dead) setAlpha(0.55);
  drawAvatar(seat, cx, cy, 26, active);
  const pw: f32 = 156;
  fillRound(cx - pw * 0.5, cy + 30, pw, 42, 10, 0x12080d);
  strokeRound(cx - pw * 0.5, cy + 30, pw, 42, 10, 1.2, active ? 0xfacc15 : 0x6b2139);
  setFont(FONT_SANS);
  setTextAlign(ALIGN_CENTER);
  setTextMaxWidth(pw - 14);
  tReset();
  tName(seat, soloBots);
  tDraw(cx, cy + 48, 14, active ? 0xfef08a : 0xf1f5f9);
  setTextMaxWidth(0);
  setFont(FONT_MONO);
  tReset();
  tNum(SCORES[seat]);
  tStr(" điểm");
  tDraw(cx, cy + 65, 12, SCORES[seat] >= 0 ? 0x86efac : 0xfca5a5);
  setAlpha(1);

  // Card backs beside the avatar.
  const left = seatX(seat) > TCX + 200;
  const bx: f32 = left ? cx - 104 : cx + 40;
  for (let i = 0; i < count; i++) drawCardBack(bx + <f32>i * 9, cy - 34, 30, 42);
  if (FOLDS[seat] > 0 && phase != PH_SHUFFLE) {
    setFont(FONT_SANS);
    setTextAlign(ALIGN_CENTER);
    tReset();
    tStr("úp ");
    tNum(FOLDS[seat]);
    tDraw(bx + 30, cy + 22, 11, 0xcbd5e1);
  }
  drawBadges(seat, cx, cy - 60);
  if (active) drawTimer(cx + 84, cy - 2);
  if (BUBBLE_T[seat] > 0) drawBubble(cx, cy + 4);
  drawFloat(seat, cx, cy - 30);
  setTextAlign(ALIGN_LEFT);
}

function drawBubble(x: f32, y: f32): void {
  fillRound(x - 40, y - 15, 80, 28, 14, 0x1e293b);
  strokeRound(x - 40, y - 15, 80, 28, 14, 1.5, 0x94a3b8);
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_CENTER);
  text("Úp bài", x, y + 5, 14, 0xe2e8f0);
  setTextAlign(ALIGN_LEFT);
}

/** Cards on the table for the current round (face up, folded backs, or the round-6 reveal). */
function drawTrick(): void {
  if (phase == PH_SHUFFLE) return;
  for (let k = 0; k < seatCount; k++) {
    const s = (leader + k) % seatCount;
    const folded = (FLAGS[s] & FL_FOLDED) != 0;
    const c = TRICK[s];
    if (!folded && !isValidCard(c)) continue;
    const t = ease(FLY_T[s]);
    const fromX = relSeat(s) == 0 ? TCX : seatX(s);
    const fromY = relSeat(s) == 0 ? HAND_Y : seatY(s);
    const x = fromX + (trickX(s) - fromX) * t - TR_W * 0.5;
    const y = fromY + (trickY(s) - fromY) * t - TR_H * 0.5;
    if (folded) {
      drawCardBack(x, y, TR_W, TR_H);
      continue;
    }
    let sx: f32 = 1;
    if (phase == PH_REVEAL || (phase == PH_OVER && round == 6)) {
      // Leader flips first, then everyone else together.
      const delay: f32 = s == leader ? 0 : 650;
      sx = Mathf.min(1, Mathf.max(0, (revealT - delay) / 320));
      if (sx <= 0.02) {
        drawCardBack(x, y, TR_W, TR_H);
        continue;
      }
    }
    const top = s == highSeat && (phase == PH_PLAY || revealT > 1000);
    drawCardFace(x, y, TR_W, TR_H, c, top ? 0xfacc15 : 0, false, sx);
  }
}

function drawShuffle(): void {
  const w: f32 = 66;
  const h: f32 = 94;
  if (shuffleMs < RIFFLE_MS) {
    const cycle: f32 = RIFFLE_MS / 2;
    const t = (shuffleMs % cycle) / cycle;
    const spread: f32 = Mathf.sin(t * 3.1415926) * 70;
    for (let i = 0; i < 8; i++) {
      const fi = <f32>i;
      drawCardBack(TCX - w * 0.5 - spread - fi * 0.6, TCY - 70 - fi * 1.2, w, h);
      drawCardBack(TCX - w * 0.5 + spread + fi * 0.6, TCY - 70 - fi * 1.2, w, h);
    }
    return;
  }
  const dealt = dealtCount();
  const left = totalDeal() - dealt;
  for (let i = 0; i < min(left, 10); i++) drawCardBack(TCX - w * 0.5 - <f32>i * 0.6, TCY - 70 - <f32>i * 1.2, w, h);
  // Cards in flight.
  const gap = dealGap();
  for (let k = 0; k < dealt; k++) {
    const t = (shuffleMs - RIFFLE_MS - <f32>k * gap) / DEAL_FLIGHT_MS;
    if (t >= 1 || t < 0) continue;
    const s = (leader + k) % seatCount;
    const tx = relSeat(s) == 0 ? TCX : seatX(s);
    const ty = relSeat(s) == 0 ? HAND_Y + 20 : seatY(s);
    const e = ease(t);
    drawCardBack(TCX - w * 0.5 + (tx - TCX) * e, TCY - 70 + (ty - TCY + 70) * e, w * 0.8, h * 0.8);
  }
}

function drawButton(x: f32, y: f32, label: string, hint: string, enabled: bool, color: i32): void {
  const hover = enabled && hit(x, y, BTN_W, BTN_H);
  setAlpha(enabled ? 1 : 0.35);
  if (enabled) setGlow(hover ? 20 : 10, color);
  fillRound(x, y, BTN_W, BTN_H, 12, enabled ? color : 0x334155);
  setGlow(0, 0);
  strokeRound(x, y, BTN_W, BTN_H, 12, 2, hover ? 0xffffff : 0x0f172a);
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_CENTER);
  text(label, x + BTN_W * 0.5, y + 26, 19, 0xffffff);
  setFont(FONT_SANS);
  text(hint, x + BTN_W * 0.5, y + 42, 11, 0xe2e8f0);
  setTextAlign(ALIGN_LEFT);
  setAlpha(1);
}

function drawLocal(): void {
  const cx = seatX(localSeat);
  const cy = seatY(localSeat);
  const active = myTurn();
  drawAvatar(localSeat, cx - 70, cy, 26, active);
  setFont(FONT_SANS);
  setTextMaxWidth(150);
  tReset();
  tName(localSeat, soloBots);
  tStr(" (Bạn)");
  tDraw(cx - 36, cy - 6, 15, active ? 0xfef08a : 0xf8fafc);
  setTextMaxWidth(0);
  setFont(FONT_MONO);
  tReset();
  tNum(SCORES[localSeat]);
  tStr(" điểm");
  tDraw(cx - 36, cy + 14, 13, SCORES[localSeat] >= 0 ? 0x86efac : 0xfca5a5);
  drawBadges(localSeat, cx - 70, cy - 64);
  if (active) drawTimer(cx - 70, cy + 50);
  drawFloat(localSeat, TCX, HAND_Y - 40);

  // Hand.
  const n = phase == PH_SHUFFLE ? min(myLen, landedFor(localSeat)) : myLen;
  const dead = (FLAGS[localSeat] & FL_CHET) != 0;
  const hov = hoveredCard();
  for (let i = 0; i < n; i++) {
    const c = <i32>MY_HAND[i];
    const sel = c == selCard;
    const x = handX(i, myLen);
    const y = HAND_Y - (sel ? LIFT : 0) - (i == hov && !sel ? 6 : 0);
    let glow = 0;
    if (sel) glow = 0xfacc15;
    else if (active && beats(c, highCard)) glow = 0x4ade80;
    const dim = dead || (active && !leadingNow() && !beats(c, highCard));
    drawCardFace(x, y, CARD_W, CARD_H, c, glow, dim, 1);
  }

  if (phase == PH_PLAY && !dead) {
    const lead = active && leadingNow();
    drawButton(BTN_X, BTN_PLAY_Y, "ĐÁNH BÀI", "Space · đánh ngửa", canPlaySel(), 0x16a34a);
    drawButton(BTN_X, BTN_FOLD_Y, "ÚP BÀI", lead ? "Dẫn vòng: không được úp" : "Shift · úp lá đã chọn", canFoldSel(), 0x7c3aed);
    if (active) {
      setFont(FONT_BOLD);
      setTextAlign(ALIGN_CENTER);
      setGlow(10, 0xfacc15);
      tReset();
      if (selCard < 0) tStr(lead ? "Lượt bạn dẫn vòng: chọn 1 lá để đánh ngửa" : "Lượt bạn: chọn lá cùng chất lớn hơn để đè, hoặc úp 1 lá");
      else if (canPlaySel()) tStr("Đánh lá này để giành Tồn?");
      else tStr("Lá này không đè được: chỉ có thể úp");
      tDraw(TCX, HAND_Y - 40, 17, 0xfef08a);
      setGlow(0, 0);
      setTextAlign(ALIGN_LEFT);
    }
  } else if (phase == PH_PLAY && dead) {
    setFont(FONT_BOLD);
    setTextAlign(ALIGN_CENTER);
    text("Bạn đã Chết Tùng: chờ ván sau", TCX, HAND_Y - 40, 18, 0xfca5a5);
    setTextAlign(ALIGN_LEFT);
  }
}

/** Rule reminder and game number, top right (scores live on every seat plate). */
function drawRuleBox(): void {
  const y: f32 = 26;
  const rx: f32 = 1046;
  fillRound(rx, y, 196, 64, 10, 0x12080d);
  strokeRound(rx, y, 196, 64, 10, 1, 0x6b2139);
  setFont(FONT_SANS);
  setTextAlign(ALIGN_CENTER);
  tReset();
  tStr("Ván ");
  tNum(gameNo);
  tStr(" · Đè: cùng chất & lớn hơn");
  tDraw(rx + 98, y + 19, 12, 0xe2e8f0);
  text("2 < 3 < … < 10 < J < Q < K < A", rx + 98, y + 37, 12, 0xfde68a);
  text("Úp lá: đối thủ không thấy mặt", rx + 98, y + 55, 11, 0x94a3b8);
  setTextAlign(ALIGN_LEFT);
}

function drawResult(): void {
  const t = Mathf.min(1, revealT / 400);
  // Let the round-6 flip and the win banner play over the table first.
  if (bannerActive() || (round == 6 && revealT < 1400 && winKind != WIN_TRANG && winKind != WIN_TUNG)) return;
  setAlpha(0.7 * t);
  fillRect(0, 0, W, H, 0x05020a);
  setAlpha(t);
  const x: f32 = 330;
  const y: f32 = 100;
  const pw: f32 = 620;
  const ph: f32 = 524;
  fillRound(x, y, pw, ph, 20, 0x1a0b14);
  setGlow(20, 0xfacc15);
  strokeRound(x, y, pw, ph, 20, 2.5, 0xfacc15);
  setGlow(0, 0);
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_CENTER);
  tReset();
  if (winKind == WIN_TRANG) tStr("THẮNG TRẮNG");
  else if (winKind == WIN_TUNG) tStr("THẮNG TÙNG");
  else tStr("KẾT QUẢ VÁN");
  tDraw(TCX, y + 46, 30, 0xfde68a);
  setFont(FONT_SANS);
  tReset();
  tName(winner, soloBots);
  if (winKind == WIN_TRANG) {
    if (trangKind == 3) tStr(" có Tứ Quý");
    else if (trangKind == 2) tStr(" có 6 lá đồng chất");
    else tStr(" có 6 lá đều nhỏ hơn 6");
  } else if (winKind == WIN_TUNG) {
    tStr(" là người duy nhất ăn Tồn sau 4 vòng");
  } else {
    tStr(" thắng vòng Lật bài");
  }
  tDraw(TCX, y + 74, 16, 0xf1f5f9);

  // One row per seat.
  for (let s = 0; s < seatCount; s++) {
    const ry = y + 112 + <f32>s * 36;
    const win = s == winner;
    fillRound(x + 24, ry - 22, pw - 48, 30, 8, win ? 0x3f2d0a : 0x24121c);
    setTextAlign(ALIGN_LEFT);
    setFont(win ? FONT_BOLD : FONT_SANS);
    setTextMaxWidth(190);
    tReset();
    tName(s, soloBots);
    if (s == localSeat) tStr(" (Bạn)");
    tDraw(x + 40, ry - 1, 15, win ? 0xfde68a : 0xf1f5f9);
    setTextMaxWidth(0);
    setFont(FONT_SANS);
    tReset();
    if (win) tStr("Thắng");
    else if (winKind == WIN_TRANG) tStr("Thua trắng x2");
    else if ((FLAGS[s] & FL_CHET) != 0) {
      tStr("Chết Tùng x2");
      if (ACE_PEN[s] > 0) {
        tStr(" + giữ ");
        tNum(ACE_PEN[s]);
        tStr(" Át");
      }
    } else {
      tStr("Thua");
      if (isValidCard(REVEAL[s])) {
        tStr(" · lật ");
        tCard(REVEAL[s]);
      }
    }
    setTextMaxWidth(230);
    tDraw(x + 236, ry - 1, 14, 0xcbd5e1);
    setTextMaxWidth(0);
    setTextAlign(ALIGN_RIGHT);
    setFont(FONT_MONO);
    tReset();
    tStr("Tổng ");
    tNum(SCORES[s]);
    tDraw(x + pw - 110, ry - 1, 13, SCORES[s] >= 0 ? 0x86efac : 0xfca5a5);
    setFont(FONT_BOLD);
    tReset();
    if (DELTA[s] > 0) tChar(43);
    tNum(DELTA[s]);
    tDraw(x + pw - 40, ry - 1, 17, DELTA[s] >= 0 ? 0x86efac : 0xfca5a5);
  }

  // Winning hand for Thắng Trắng.
  if (winKind == WIN_TRANG) {
    const cy = y + 120 + <f32>seatCount * 36;
    for (let i = 0; i < HAND_SIZE; i++) {
      drawCardFace(TCX - 3 * 58 + <f32>i * 58, cy, 52, 74, TRANG_HAND[i], 0, false, 1);
    }
  }

  setTextAlign(ALIGN_CENTER);
  setFont(FONT_SANS);
  tReset();
  tStr("Thắng thường -");
  tNum(STAKE);
  tStr("/người · Chết Tùng x2 (-");
  tNum(STAKE * 2);
  tStr(") + giữ Át -");
  tNum(ACE_FINE);
  tStr("/lá · Thắng Trắng -");
  tNum(STAKE * 2);
  tStr("/người");
  setTextMaxWidth(pw - 40);
  tDraw(TCX, y + ph - 76, 12, 0x94a3b8);
  setTextMaxWidth(0);

  const hover = hit(RM_X, RM_Y, RM_W, RM_H);
  setGlow(hover ? 22 : 12, 0x22c55e);
  fillRound(RM_X, RM_Y, RM_W, RM_H, 12, 0x16a34a);
  setGlow(0, 0);
  strokeRound(RM_X, RM_Y, RM_W, RM_H, 12, 2, hover ? 0xffffff : 0x14532d);
  setFont(FONT_BOLD);
  text("CHƠI VÁN MỚI", TCX, RM_Y + 29, 18, 0xffffff);
  setTextAlign(ALIGN_LEFT);
  setAlpha(1);
}

/** The local seat's earlier rounds (face up, or a back for a fold), above the buttons. */
function drawHistory(): void {
  if (phase == PH_SHUFFLE || round <= 1) return;
  const rounds = min(round - 1, TRICK_ROUNDS);
  for (let r = 0; r < rounds; r++) {
    const v = UP_HIST[localSeat * TRICK_ROUNDS + r];
    const x: f32 = BTN_X + <f32>r * 35;
    const y: f32 = 524;
    if (v == FOLD_MARK) drawCardBack(x, y, 32, 44);
    else if (isValidCard(v)) drawCardFace(x, y, 32, 44, v, 0, false, 1);
  }
}

export function viewRender(): void {
  setOrigin(shakeX, shakeY);
  drawTable();
  if (!hasState) {
    setFont(FONT_BOLD);
    setTextAlign(ALIGN_CENTER);
    text("Đang kết nối nhà cái…", TCX, TCY, 26, 0xfef08a);
    setTextAlign(ALIGN_LEFT);
    return;
  }
  drawRuleBox();
  if (phase == PH_SHUFFLE) drawShuffle();
  drawCenterInfo();
  for (let s = 0; s < seatCount; s++) if (s != localSeat) drawOpponent(s);
  drawTrick();
  drawLocal();
  if (phase == PH_PLAY) drawHistory();
  renderFx();
  if (phase == PH_OVER) drawResult();
  setOrigin(0, 0);
  renderFxOverlay(soloBots);
}

// ---------- Test hooks ----------

export function viewDebugPhase(): i32 { return hasState ? phase : -1; }
export function viewDebugRound(): i32 { return round; }
export function viewDebugTurn(): i32 { return turn; }
export function viewDebugLeader(): i32 { return leader; }
export function viewDebugHighCard(): i32 { return highCard; }
export function viewDebugHighSeat(): i32 { return highSeat; }
export function viewDebugWinner(): i32 { return winner; }
export function viewDebugWinKind(): i32 { return winKind; }
export function viewDebugTrangKind(): i32 { return trangKind; }
export function viewDebugSeatCount(): i32 { return seatCount; }
export function viewDebugHasState(): bool { return hasState; }
export function viewDebugHandLen(): i32 { return myLen; }
export function viewDebugMyCard(i: i32): i32 { return i >= 0 && i < myLen ? <i32>MY_HAND[i] : -1; }
export function viewDebugCount(s: i32): i32 { return s >= 0 && s < MAX_PLAYERS ? COUNTS[s] : 0; }
export function viewDebugFlags(s: i32): i32 { return s >= 0 && s < MAX_PLAYERS ? FLAGS[s] : 0; }
export function viewDebugTrick(s: i32): i32 { return s >= 0 && s < MAX_PLAYERS ? TRICK[s] : NO_CARD; }
export function viewDebugScore(s: i32): i32 { return s >= 0 && s < MAX_PLAYERS ? SCORES[s] : 0; }
export function viewDebugDelta(s: i32): i32 { return s >= 0 && s < MAX_PLAYERS ? DELTA[s] : 0; }
export function viewDebugAcePen(s: i32): i32 { return s >= 0 && s < MAX_PLAYERS ? ACE_PEN[s] : 0; }
export function viewDebugReveal(s: i32): i32 { return s >= 0 && s < MAX_PLAYERS ? REVEAL[s] : NO_CARD; }
export function viewDebugUpHist(s: i32, r: i32): i32 {
  if (s < 0 || s >= MAX_PLAYERS || r < 0 || r >= TRICK_ROUNDS) return NO_CARD;
  return UP_HIST[s * TRICK_ROUNDS + r];
}
export function viewDebugTimer(): i32 { return <i32>Mathf.ceil(timerMs / 1000); }

export function viewDebugSelect(card: i32): bool {
  for (let i = 0; i < myLen; i++) {
    if (<i32>MY_HAND[i] == card) {
      selCard = card;
      return true;
    }
  }
  return false;
}

export function viewDebugPlayButton(): void { sendPlay(); }
export function viewDebugFoldButton(): void { sendFold(); }
export function viewDebugCardX(i: i32): f32 { return handX(i, myLen) + CARD_W * 0.5; }
export function viewDebugCardY(i: i32): f32 { return HAND_Y + CARD_H * 0.6; }

export function viewDebugButtonX(id: i32): f32 {
  return id == 2 ? RM_X + RM_W * 0.5 : BTN_X + BTN_W * 0.5;
}

export function viewDebugButtonY(id: i32): f32 {
  if (id == 0) return BTN_PLAY_Y + BTN_H * 0.5;
  if (id == 1) return BTN_FOLD_Y + BTN_H * 0.5;
  return RM_Y + RM_H * 0.5;
}
