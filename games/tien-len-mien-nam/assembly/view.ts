// Client view for Tiến Lên Miền Nam: table rendering, hand input, shuffle/deal animation,
// card flights and special-combo effects. Every seat runs this; seat 0 also runs the dealer.
import { dealerHandle } from "./dealer";
import {
  ALIGN_CENTER, ALIGN_LEFT, ALIGN_RIGHT, FONT_BOLD, FONT_MONO, FONT_SANS,
  SND_FLIP, SND_MOVE, SND_TICK, SND_TURN,
  fillEllipse, fillRect, fillRound, hostClear, netSendReliable, playSound, setAlpha, setFont,
  setGlow, setOrigin, setTextAlign, setTextMaxWidth, strokeEllipse, strokeRound, tChar, tDraw, tNum,
  tReset, tStr, text,
} from "./host";
import { bannerActive, renderFx, renderFxOverlay, resetFx, shakeX, shakeY, triggerEventFx, updateFx } from "./fx";
import { tName } from "./names";
import { canBeat, cardRank, cardSuit, containsCard, evalCombo, evalHigh, evalLen, evalType, findBotMove, isRedCard } from "./rules";
import {
  COMBO_CONSEC_PAIRS, COMBO_FOUR, COMBO_INVALID, COMBO_PAIR, COMBO_SINGLE, COMBO_STRAIGHT,
  COMBO_TRIPLE, EV_3_DOI_THONG, EV_4_DOI_THONG, EV_CHAT_DOI_HEO, EV_CHAT_HEO, EV_HEO, EV_PASS,
  EV_DEAL, EV_PLAY, EV_TU_QUY, HAND_MAX, MAX_PLAYERS, MSG_HELLO, MSG_PASS, MSG_PLAY, MSG_REMATCH, NO_CARD,
  OFF_BOTS, OFF_COUNTS, OFF_EV_ACTOR, OFF_EV_BONUS, OFF_EV_SEQ, OFF_EV_TARGET, OFF_EV_TYPE,
  OFF_MUST_CARD, OFF_MY_HAND, OFF_MY_LEN, OFF_PASSED, OFF_PHASE, OFF_ROUND, OFF_SCORES, OFF_SEATS,
  OFF_SHUFFLE_MS, OFF_TABLE_OWNER, OFF_TBL_CARDS, OFF_TBL_HIGH, OFF_TBL_LEN, OFF_TBL_TYPE,
  OFF_THOI, OFF_TOI_TRANG, OFF_TURN, OFF_WINNER, PH_PLAYING, PH_ROUND_OVER, PH_SHUFFLE, RIFFLE_MS,
  OFF_TURN_TIMER, SHUFFLE_MS, STATE_LEN, TOI_NONE,
} from "./shared";

// ---------- Layout (1280 x 720) ----------
const W: f32 = 1280;
const H: f32 = 720;
const TABLE_CX: f32 = 640;
const TABLE_CY: f32 = 300;

const CARD_W: f32 = 84;
const CARD_H: f32 = 120;
const CARD_STEP: f32 = 60;
const HAND_Y: f32 = 584;
const HAND_ARC: f32 = 10;
const HAND_LIFT: f32 = 30;
const HOVER_LIFT: f32 = 8;

const TBL_CARD_W: f32 = 76;
const TBL_CARD_H: f32 = 108;
const TBL_CARD_STEP: f32 = 40;

const BTN_Y: f32 = 514;
const BTN_H: f32 = 40;
const BTN_CLR_X: f32 = 384;
const BTN_CLR_W: f32 = 112;
const BTN_HINT_X: f32 = 508;
const BTN_HINT_W: f32 = 112;
const BTN_PASS_X: f32 = 632;
const BTN_PASS_W: f32 = 120;
const BTN_PLAY_X: f32 = 764;
const BTN_PLAY_W: f32 = 140;

const REMATCH_X: f32 = 540;
const REMATCH_Y: f32 = 552;
const REMATCH_W: f32 = 200;
const REMATCH_H: f32 = 46;

const FLY_MS: f32 = 300;
const DEAL_FLIGHT_MS: f32 = 240;

const RANK_LABELS: StaticArray<string> = ["3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A", "2"];
// ♠ ♣ ♦ ♥
const SUIT_CODES: StaticArray<i32> = [9824, 9827, 9830, 9829];
const SEAT_COLORS: StaticArray<i32> = [0x22c55e, 0x3b82f6, 0xf59e0b, 0xec4899];

// ---------- Local state mirror ----------
let localSeat: i32 = 0;
let seatCount: i32 = 4;
let soloBots: bool = false;
let hasState: bool = false;
let phase: i32 = PH_SHUFFLE;
let round: i32 = 0;
let turn: i32 = 0;
let turnTimerSeconds: i32 = 0;
let tableOwner: i32 = 255;
let mustCard: i32 = -1;
let winner: i32 = 255;
let toiTrangKind: i32 = TOI_NONE;
let lastEvSeq: i32 = -1;
let shuffleMsLocal: f32 = 0;
let dealSoundStep: i32 = 0;
let helloTimer: f32 = 0;
let clock: f32 = 0;

const COUNTS = new StaticArray<i32>(MAX_PLAYERS);
const PASSED = new StaticArray<u8>(MAX_PLAYERS);
const SCORES = new StaticArray<i32>(MAX_PLAYERS);
const THOI = new StaticArray<u8>(MAX_PLAYERS);

let myHandLen: i32 = 0;
const MY_HAND = new StaticArray<u8>(HAND_MAX);
const SELECTED = new StaticArray<u8>(HAND_MAX);

let tableLen: i32 = 0;
let tableType: i32 = COMBO_INVALID;
let tableHigh: i32 = 0;
const TABLE_CARDS = new StaticArray<u8>(HAND_MAX);
// The play that was beaten, drawn faded under the current one.
let ghostLen: i32 = 0;
const GHOST_CARDS = new StaticArray<u8>(HAND_MAX);

// Flight of the last play from its seat to the table.
let flyT: f32 = 1;
let flyFromX: f32 = 0;
let flyFromY: f32 = 0;
let flySlam: bool = false;

// Per-seat speech bubble ("Bỏ lượt") and floating score text.
const BUBBLE_T = new StaticArray<f32>(MAX_PLAYERS);
const FLOAT_T = new StaticArray<f32>(MAX_PLAYERS);
const FLOAT_V = new StaticArray<i32>(MAX_PLAYERS);
let toastT: f32 = 0;
let toastSeat: i32 = 0;

const TMP_SEL = new StaticArray<u8>(HAND_MAX);
const TMP_HINT = new StaticArray<u8>(HAND_MAX);
const MSG_BUF: usize = memory.data(20);

let px: f32 = -1;
let py: f32 = -1;
let prevButtons: i32 = 0;
let prevKeys: i32 = 0;

// ---------- Helpers ----------

function relSeat(seat: i32): i32 {
  const d = (seat - localSeat + seatCount) % seatCount;
  if (seatCount == 2 && d == 1) return 2; // the only opponent sits across
  if (seatCount == 3 && d == 2) return 3; // right, then left
  return d; // 0 bottom, 1 right, 2 top, 3 left
}

function seatX(seat: i32): f32 {
  const rel = relSeat(seat);
  if (rel == 1) return 1150;
  if (rel == 3) return 130;
  return 640;
}

function seatY(seat: i32): f32 {
  const rel = relSeat(seat);
  if (rel == 0) return 640;
  if (rel == 2) return 70;
  return 300;
}

function ease(t: f32): f32 {
  const k = Mathf.min(1, Mathf.max(0, t));
  return 1 - (1 - k) * (1 - k) * (1 - k);
}

function handStartX(len: i32): f32 {
  if (len <= 0) return W * 0.5;
  const totalW = <f32>(len - 1) * CARD_STEP + CARD_W;
  return (W - totalW) * 0.5;
}

/** Base Y of hand card `i` on the arc (without lift). */
function handCardY(i: i32, len: i32): f32 {
  if (len <= 1) return HAND_Y;
  const mid = <f32>(len - 1) * 0.5;
  const d = (<f32>i - mid) / mid;
  return HAND_Y + d * d * HAND_ARC;
}

function hoveredCard(): i32 {
  const sx = handStartX(myHandLen);
  for (let i = myHandLen - 1; i >= 0; i--) {
    const cx = sx + <f32>i * CARD_STEP;
    const cy = handCardY(i, myHandLen) - (SELECTED[i] != 0 ? HAND_LIFT : 0);
    // Selected cards keep the area they left, so a lifted card is still easy to click.
    const bottom = handCardY(i, myHandLen) + CARD_H;
    if (px >= cx && px <= cx + CARD_W && py >= cy && py <= bottom) return i;
  }
  return -1;
}

function collectSelected(): i32 {
  let k = 0;
  for (let i = 0; i < myHandLen; i++) {
    if (SELECTED[i] != 0) TMP_SEL[k++] = MY_HAND[i];
  }
  return k;
}

function clearSelection(): void {
  for (let i = 0; i < HAND_MAX; i++) SELECTED[i] = 0;
}

/** True when the selected cards would be accepted by the dealer. */
function selectionPlayable(k: i32): bool {
  if (phase != PH_PLAYING || turn != localSeat || k <= 0) return false;
  if (evalCombo(TMP_SEL, k) == COMBO_INVALID) return false;
  if (!containsCard(TMP_SEL, k, mustCard)) return false;
  return canBeat(tableType, tableLen, tableHigh, evalType, evalLen, evalHigh);
}

/**
 * Sends an intent to the dealer. The dealer runs on seat 0 itself, and the host does not
 * deliver messages a player sends to its own index, so seat 0 calls the dealer directly.
 */
function sendToDealer(len: i32): void {
  if (localSeat == 0) dealerHandle(0, MSG_BUF, len);
  else netSendReliable(0, MSG_BUF, len);
}

function sendPlay(): void {
  const k = collectSelected();
  if (!selectionPlayable(k)) {
    if (k > 0 && phase == PH_PLAYING && turn == localSeat) playSound(SND_TICK, 0);
    return;
  }
  store<u8>(MSG_BUF, <u8>MSG_PLAY, 0);
  store<u8>(MSG_BUF, <u8>k, 1);
  for (let i = 0; i < k; i++) store<u8>(MSG_BUF + <usize>(2 + i), TMP_SEL[i]);
  clearSelection();
  sendToDealer(2 + k);
}

function canPassNow(): bool {
  return phase == PH_PLAYING && turn == localSeat && tableLen > 0 && tableOwner != localSeat;
}

function sendPass(): void {
  if (!canPassNow()) return;
  store<u8>(MSG_BUF, <u8>MSG_PASS, 0);
  clearSelection();
  sendToDealer(1);
}

function sendRematch(): void {
  if (phase != PH_ROUND_OVER) return;
  store<u8>(MSG_BUF, <u8>MSG_REMATCH, 0);
  sendToDealer(1);
}

function selectHint(): void {
  if (phase != PH_PLAYING || turn != localSeat) return;
  const n = findBotMove(MY_HAND, myHandLen, tableType, tableLen, tableHigh, mustCard, TMP_HINT);
  clearSelection();
  if (n <= 0) {
    playSound(SND_TICK, 0);
    return;
  }
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < myHandLen; j++) {
      if (MY_HAND[j] == TMP_HINT[i]) {
        SELECTED[j] = 1;
        break;
      }
    }
  }
  playSound(SND_MOVE, 0);
}

function hitRect(x: f32, y: f32, w: f32, h: f32): bool {
  return px >= x && px <= x + w && py >= y && py <= y + h;
}

function handleClick(): void {
  if (!hasState) return;
  if (phase == PH_ROUND_OVER) {
    if (hitRect(REMATCH_X, REMATCH_Y, REMATCH_W, REMATCH_H)) {
      playSound(SND_TICK, 0);
      sendRematch();
    }
    return;
  }
  if (phase != PH_PLAYING) return;

  if (hitRect(BTN_PLAY_X, BTN_Y, BTN_PLAY_W, BTN_H)) {
    sendPlay();
    return;
  }
  if (hitRect(BTN_PASS_X, BTN_Y, BTN_PASS_W, BTN_H)) {
    sendPass();
    return;
  }
  if (hitRect(BTN_HINT_X, BTN_Y, BTN_HINT_W, BTN_H)) {
    selectHint();
    return;
  }
  if (hitRect(BTN_CLR_X, BTN_Y, BTN_CLR_W, BTN_H)) {
    clearSelection();
    playSound(SND_MOVE, 0);
    return;
  }

  // Cards can be picked any time, so a player can prepare the next play while waiting.
  const i = hoveredCard();
  if (i >= 0) {
    SELECTED[i] = SELECTED[i] == 0 ? 1 : 0;
    playSound(SND_MOVE, 0);
  }
}

// ---------- State Sync ----------

export function viewInit(local: i32, players: i32): void {
  localSeat = local;
  seatCount = players == 1 ? 4 : max(2, min(MAX_PLAYERS, players));
  soloBots = players == 1;
  hasState = false;
  phase = PH_SHUFFLE;
  lastEvSeq = -1;
  shuffleMsLocal = 0;
  dealSoundStep = 0;
  helloTimer = 0;
  myHandLen = 0;
  tableLen = 0;
  ghostLen = 0;
  flyT = 1;
  for (let s = 0; s < MAX_PLAYERS; s++) {
    BUBBLE_T[s] = 0;
    FLOAT_T[s] = 0;
  }
  clearSelection();
  resetFx();
  if (local != 0) {
    store<u8>(MSG_BUF, <u8>MSG_HELLO, 0);
    netSendReliable(0, MSG_BUF, 1);
  }
}

function isPlayEvent(ev: i32): bool {
  return ev == EV_PLAY || ev == EV_HEO || ev == EV_CHAT_HEO || ev == EV_CHAT_DOI_HEO ||
    ev == EV_3_DOI_THONG || ev == EV_TU_QUY || ev == EV_4_DOI_THONG;
}

export function viewOnState(ptr: usize, len: i32): void {
  if (len < STATE_LEN) return;
  const oldRound = round;
  const prevPhase = phase;
  const prevTurn = turn;
  const prevTableLen = tableLen;
  const firstState = !hasState;
  hasState = true;
  phase = <i32>load<u8>(ptr, OFF_PHASE);
  seatCount = max(2, min(MAX_PLAYERS, <i32>load<u8>(ptr, OFF_SEATS)));
  soloBots = load<u8>(ptr, OFF_BOTS) != 0;
  turn = <i32>load<u8>(ptr, OFF_TURN);
  turnTimerSeconds = <i32>load<u16>(ptr, OFF_TURN_TIMER);
  tableOwner = <i32>load<u8>(ptr, OFF_TABLE_OWNER);
  const must = <i32>load<u8>(ptr, OFF_MUST_CARD);
  mustCard = must == NO_CARD ? -1 : must;
  winner = <i32>load<u8>(ptr, OFF_WINNER);
  round = <i32>load<u16>(ptr, OFF_ROUND);
  toiTrangKind = <i32>load<u8>(ptr, OFF_TOI_TRANG);

  for (let s = 0; s < MAX_PLAYERS; s++) {
    COUNTS[s] = <i32>load<u8>(ptr + <usize>(OFF_COUNTS + s));
    PASSED[s] = load<u8>(ptr + <usize>(OFF_PASSED + s));
    SCORES[s] = load<i32>(ptr + <usize>(OFF_SCORES + s * 4));
    THOI[s] = load<u8>(ptr + <usize>(OFF_THOI + s));
  }

  // Keep the selection while the hand is unchanged (others playing); drop it when it changes.
  const newLen = min(<i32>load<u8>(ptr, OFF_MY_LEN), HAND_MAX);
  if (newLen != myHandLen || round != oldRound || prevPhase != phase) clearSelection();
  myHandLen = newLen;
  for (let i = 0; i < myHandLen; i++) MY_HAND[i] = load<u8>(ptr + <usize>(OFF_MY_HAND + i));

  const evSeq = <i32>load<u16>(ptr, OFF_EV_SEQ);
  const newEvent = evSeq != lastEvSeq;
  const evType = <i32>load<u8>(ptr, OFF_EV_TYPE);

  // The beaten play stays visible, faded, under the new one.
  if (newEvent && isPlayEvent(evType) && prevTableLen > 0) {
    ghostLen = prevTableLen;
    for (let i = 0; i < ghostLen; i++) GHOST_CARDS[i] = TABLE_CARDS[i];
  }
  tableLen = min(<i32>load<u8>(ptr, OFF_TBL_LEN), HAND_MAX);
  tableType = <i32>load<u8>(ptr, OFF_TBL_TYPE);
  tableHigh = <i32>load<u8>(ptr, OFF_TBL_HIGH);
  for (let i = 0; i < tableLen; i++) TABLE_CARDS[i] = load<u8>(ptr + <usize>(OFF_TBL_CARDS + i));
  if (tableLen == 0) ghostLen = 0;

  if (phase == PH_SHUFFLE && (prevPhase != PH_SHUFFLE || round != oldRound || firstState)) {
    shuffleMsLocal = <f32>load<u16>(ptr, OFF_SHUFFLE_MS);
    dealSoundStep = 0;
    ghostLen = 0;
  }

  if (newEvent) {
    lastEvSeq = evSeq;
    const evActor = <i32>load<u8>(ptr, OFF_EV_ACTOR);
    const evTarget = <i32>load<u8>(ptr, OFF_EV_TARGET);
    const evBonus = <i32>load<i8>(ptr, OFF_EV_BONUS);
    onEvent(evType, evActor, evTarget, evBonus, firstState);
  }

  // New vòng: everyone else passed and the table was cleared.
  if (phase == PH_PLAYING && prevPhase == PH_PLAYING && prevTableLen > 0 && tableLen == 0) {
    toastT = 1600;
    toastSeat = turn;
  }
  if (phase == PH_PLAYING && turn == localSeat && (prevTurn != localSeat || prevPhase != PH_PLAYING) && !firstState) {
    playSound(SND_TURN, 0);
  }
}

function onEvent(ev: i32, actor: i32, target: i32, bonus: i32, firstState: bool): void {
  const valid = actor >= 0 && actor < seatCount;
  if (isPlayEvent(ev) && valid) {
    flyT = firstState ? 1 : 0;
    flyFromX = seatX(actor);
    flyFromY = actor == localSeat ? HAND_Y : seatY(actor);
    flySlam = ev != EV_PLAY;
  }
  if (ev == EV_PASS && valid) BUBBLE_T[actor] = 1400;
  if (bonus > 0 && valid && target < seatCount && target != actor) {
    FLOAT_T[actor] = 1800;
    FLOAT_V[actor] = bonus;
    FLOAT_T[target] = 1800;
    FLOAT_V[target] = -bonus;
  }
  if (firstState && ev != EV_DEAL) return; // joined mid-game: no replayed fanfare
  const ax = valid ? seatX(actor) : TABLE_CX;
  const ay = valid ? seatY(actor) : TABLE_CY;
  const hasTarget = target >= 0 && target < seatCount;
  triggerEventFx(
    ev, actor, target, bonus, localSeat, ax, ay,
    hasTarget ? seatX(target) : TABLE_CX, hasTarget ? seatY(target) : TABLE_CY,
  );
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
  if (pressed & 16) {
    // Space: play the selection, or start the next round.
    if (phase == PH_PLAYING) sendPlay();
    else if (phase == PH_ROUND_OVER) sendRematch();
  }
  if (pressed & 32) sendPass(); // Shift / C / K
  if (pressed & 64) selectHint(); // Z
  if (pressed & 128) clearSelection(); // X
}

export function viewUpdate(dt: f32): void {
  clock += dt;
  updateFx(dt);
  if (!hasState && localSeat != 0) {
    helloTimer += dt;
    if (helloTimer >= 500) {
      helloTimer = 0;
      store<u8>(MSG_BUF, <u8>MSG_HELLO, 0);
      netSendReliable(0, MSG_BUF, 1);
    }
  }
  if (phase == PH_SHUFFLE) {
    shuffleMsLocal = Mathf.min(shuffleMsLocal + dt, SHUFFLE_MS);
    const dealt = dealtCount();
    if (dealt > dealSoundStep) {
      if ((dealt & 3) == 1) playSound(SND_FLIP, 0);
      dealSoundStep = dealt;
    }
  }
  if (flyT < 1) flyT = Mathf.min(1, flyT + dt / FLY_MS);
  for (let s = 0; s < MAX_PLAYERS; s++) {
    if (BUBBLE_T[s] > 0) BUBBLE_T[s] -= dt;
    if (FLOAT_T[s] > 0) FLOAT_T[s] -= dt;
  }
  if (toastT > 0) toastT -= dt;
}

// ---------- Deal timing ----------

function totalDealCards(): i32 {
  return seatCount * HAND_MAX;
}

function dealGap(): f32 {
  return (SHUFFLE_MS - RIFFLE_MS - DEAL_FLIGHT_MS - 120) / <f32>totalDealCards();
}

/** Cards that have left the deck so far. */
function dealtCount(): i32 {
  if (shuffleMsLocal < RIFFLE_MS) return 0;
  return min(totalDealCards(), <i32>((shuffleMsLocal - RIFFLE_MS) / dealGap()) + 1);
}

/** Cards that have landed at `seat`, during the deal. */
function landedFor(seat: i32): i32 {
  if (phase != PH_SHUFFLE) return HAND_MAX;
  // Card k goes to seat (turn order starting with the first player) k % seatCount.
  const t = shuffleMsLocal - RIFFLE_MS - DEAL_FLIGHT_MS;
  if (t < 0) return 0;
  const landed = min(totalDealCards(), <i32>(t / dealGap()) + 1);
  const offset = (seat - turn + seatCount) % seatCount;
  if (landed <= offset) return 0;
  return min(HAND_MAX, (landed - offset + seatCount - 1) / seatCount);
}

// ---------- Card rendering ----------

function suitColor(card: i32): i32 {
  return isRedCard(card) ? 0xdc2626 : 0x0f172a;
}

function drawCardFace(x: f32, y: f32, w: f32, h: f32, card: i32, selected: bool, glow: i32, dim: bool): void {
  const rank = cardRank(card);
  const suit = cardSuit(card);
  const color = suitColor(card);
  const r: f32 = w * 0.1;

  setAlpha(0.3);
  fillRound(x + 3, y + 5, w, h, r, 0x000000);
  setAlpha(1);

  if (selected) {
    setGlow(18, 0xfacc15);
    fillRound(x - 3, y - 3, w + 6, h + 6, r + 2, 0xfacc15);
    setGlow(0, 0);
  } else if (glow != 0) {
    setGlow(14, glow);
    fillRound(x - 2, y - 2, w + 4, h + 4, r + 2, glow);
    setGlow(0, 0);
  }

  fillRound(x, y, w, h, r, 0xfffdf7);
  strokeRound(x, y, w, h, r, 1.2, selected ? 0xf59e0b : 0xd6d3d1);

  // Heo (2) gets a gold inner frame.
  if (rank == 12) {
    strokeRound(x + 4, y + 4, w - 8, h - 8, r - 2, 1.5, 0xf59e0b);
  }

  // Corner index.
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_CENTER);
  const cornerX = x + w * 0.16;
  text(RANK_LABELS[rank], cornerX, y + h * 0.2, w * 0.25, color);
  tReset();
  tChar(SUIT_CODES[suit]);
  tDraw(cornerX, y + h * 0.36, w * 0.21, color);

  // Center: court letter in a frame for J Q K, otherwise a big pip.
  if (rank >= 8 && rank <= 10) {
    const fx = x + w * 0.3;
    const fy = y + h * 0.22;
    const fw = w * 0.6;
    const fh = h * 0.6;
    fillRound(fx, fy, fw, fh, 4, isRedCard(card) ? 0xfee2e2 : 0xe2e8f0);
    strokeRound(fx, fy, fw, fh, 4, 1, color);
    text(RANK_LABELS[rank], fx + fw * 0.5, fy + fh * 0.58, w * 0.4, color);
    tReset();
    tChar(SUIT_CODES[suit]);
    tDraw(fx + fw * 0.5, fy + fh * 0.9, w * 0.18, color);
  } else {
    tReset();
    tChar(SUIT_CODES[suit]);
    tDraw(x + w * 0.58, y + h * 0.7, w * (rank == 12 || rank == 11 ? 0.6 : 0.5), color);
  }

  // Bottom-right index.
  text(RANK_LABELS[rank], x + w * 0.84, y + h * 0.93, w * 0.2, color);
  setTextAlign(ALIGN_LEFT);

  if (dim) {
    setAlpha(0.45);
    fillRound(x, y, w, h, r, 0x0f172a);
    setAlpha(1);
  }
}

function drawCardBack(x: f32, y: f32, w: f32, h: f32): void {
  const r: f32 = w * 0.1;
  setAlpha(0.28);
  fillRound(x + 2, y + 3, w, h, r, 0x000000);
  setAlpha(1);
  fillRound(x, y, w, h, r, 0xfaf5e8);
  fillRound(x + 3, y + 3, w - 6, h - 6, r * 0.7, 0x8b1c1c);
  strokeRound(x + 6, y + 6, w - 12, h - 12, r * 0.5, 1.2, 0xfbbf24);
  // Diamond lattice.
  const cx = x + w * 0.5;
  const cy = y + h * 0.5;
  fillEllipse(cx, cy, w * 0.2, w * 0.2, 0x7f1d1d);
  strokeEllipse(cx, cy, w * 0.2, w * 0.2, 1, 0xfbbf24);
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_CENTER);
  tReset();
  tChar(9830);
  tDraw(cx, cy + w * 0.09, w * 0.26, 0xfbbf24);
  setTextAlign(ALIGN_LEFT);
}

// ---------- Table ----------

function drawTableBackground(): void {
  hostClear(0x05110b);
  // Wooden rim with brass trim.
  fillRound(20, 14, W - 40, H - 28, 150, 0x3a1d0c);
  fillRound(28, 20, W - 56, H - 40, 144, 0x5b2f14);
  strokeRound(28, 20, W - 56, H - 40, 144, 2, 0xb45309);
  fillRound(46, 36, W - 92, H - 72, 128, 0x0a3a24);
  // Felt: stacked ellipses fake a radial light from the center.
  const steps: i32 = 7;
  for (let i = 0; i < steps; i++) {
    const k = <f32>i / <f32>steps;
    const shade = i < 2 ? 0x0c4129 : i < 4 ? 0x0e4a2f : i < 6 ? 0x105536 : 0x126040;
    fillEllipse(TABLE_CX, TABLE_CY + 10, 560 * (1 - k * 0.55), 250 * (1 - k * 0.5), shade);
  }
  strokeEllipse(TABLE_CX, TABLE_CY + 10, 470, 200, 1.5, 0x1d7a50);
  setAlpha(0.35);
  strokeEllipse(TABLE_CX, TABLE_CY + 10, 455, 188, 1, 0xd4af37);
  setAlpha(0.07);
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_CENTER);
  text("TIẾN LÊN", TABLE_CX, TABLE_CY + 120, 58, 0xffffff);
  setTextAlign(ALIGN_LEFT);
  setAlpha(1);
}

function drawAvatar(seat: i32, cx: f32, cy: f32, r: f32, active: bool): void {
  if (active) {
    const pulse: f32 = 0.5 + 0.5 * Mathf.sin(clock * 0.008);
    setGlow(18 + pulse * 10, 0xfacc15);
    strokeEllipse(cx, cy, r + 6 + pulse * 3, r + 6 + pulse * 3, 3, 0xfacc15);
    setGlow(0, 0);
  }
  fillEllipse(cx, cy, r, r, 0x0b1a13);
  strokeEllipse(cx, cy, r, r, 2.5, SEAT_COLORS[seat & 3]);
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_CENTER);
  tReset();
  tChar(SUIT_CODES[seat & 3]);
  tDraw(cx, cy + r * 0.38, r * 1.05, SEAT_COLORS[seat & 3]);
  setTextAlign(ALIGN_LEFT);
}

function drawFloat(seat: i32, x: f32, y: f32): void {
  const t = FLOAT_T[seat];
  if (t <= 0) return;
  const k: f32 = 1 - t / 1800;
  const v = FLOAT_V[seat];
  setAlpha(Mathf.min(1, t / 500));
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_CENTER);
  setGlow(12, v > 0 ? 0x22c55e : 0xef4444);
  tReset();
  if (v > 0) tChar(43);
  tNum(v);
  tDraw(x, y - k * 46, 30, v > 0 ? 0x86efac : 0xfca5a5);
  setGlow(0, 0);
  setTextAlign(ALIGN_LEFT);
  setAlpha(1);
}

function drawBubble(seat: i32, x: f32, y: f32): void {
  const t = BUBBLE_T[seat];
  if (t <= 0) return;
  setAlpha(Mathf.min(1, t / 300));
  fillRound(x - 52, y - 16, 104, 30, 15, 0x7f1d1d);
  strokeRound(x - 52, y - 16, 104, 30, 15, 1.5, 0xfca5a5);
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_CENTER);
  text("Bỏ lượt", x, y + 5, 14, 0xfee2e2);
  setTextAlign(ALIGN_LEFT);
  setAlpha(1);
}

function drawOpponentSeat(seat: i32): void {
  const rel = relSeat(seat);
  const cx = seatX(seat);
  const cy = seatY(seat);
  const active = phase == PH_PLAYING && turn == seat;
  const passed = PASSED[seat] != 0 && phase == PH_PLAYING;
  const count = phase == PH_SHUFFLE ? min(COUNTS[seat], landedFor(seat)) : COUNTS[seat];

  if (passed) setAlpha(0.55);
  drawAvatar(seat, cx, cy, 28, active);

  // Name plate under the avatar.
  const pw: f32 = 170;
  fillRound(cx - pw * 0.5, cy + 34, pw, 44, 10, 0x08140e);
  strokeRound(cx - pw * 0.5, cy + 34, pw, 44, 10, 1.2, active ? 0xfacc15 : 0x1f5c40);
  setFont(FONT_SANS);
  setTextAlign(ALIGN_CENTER);
  setTextMaxWidth(pw - 16);
  tReset();
  tName(seat, soloBots);
  tDraw(cx, cy + 53, 14, active ? 0xfef08a : 0xf1f5f9);
  setTextMaxWidth(0);
  setFont(FONT_MONO);
  tReset();
  tNum(SCORES[seat]);
  tStr(" điểm");
  tDraw(cx, cy + 71, 12, SCORES[seat] >= 0 ? 0x86efac : 0xfca5a5);
  setAlpha(1);

  // Fan of card backs toward the table, with a count badge.
  if (count > 0) {
    const show = min(count, 13);
    const bw: f32 = 36;
    const bh: f32 = 52;
    let fx: f32 = 0;
    let fy: f32 = 0;
    let dx: f32 = 0;
    let dy: f32 = 0;
    if (rel == 2) {
      fx = cx + 100;
      fy = cy - 34;
      dx = 7;
    } else if (rel == 1) {
      fx = cx - 110;
      fy = cy - 90;
      dy = 7;
    } else {
      fx = cx + 74;
      fy = cy - 90;
      dy = 7;
    }
    for (let i = 0; i < show; i++) drawCardBack(fx + dx * <f32>i, fy + dy * <f32>i, bw, bh);
    const bx = fx + dx * <f32>(show - 1) + bw - 4;
    const by = fy + dy * <f32>(show - 1) + 4;
    const warn = count <= 2 && phase == PH_PLAYING;
    fillEllipse(bx, by, 15, 15, warn ? 0xdc2626 : 0x0f172a);
    strokeEllipse(bx, by, 15, 15, 1.5, warn ? 0xfecaca : 0xfacc15);
    setFont(FONT_BOLD);
    setTextAlign(ALIGN_CENTER);
    tReset();
    tNum(count);
    tDraw(bx, by + 5, 14, 0xffffff);
  }

  if (passed) drawBubble(seat, cx, cy - 46);
  else if (BUBBLE_T[seat] > 0) drawBubble(seat, cx, cy - 46);
  drawFloat(seat, cx, cy - 40);
  setTextAlign(ALIGN_LEFT);
}

// ---------- Shuffle & deal animation ----------

function drawShuffleAnimation(): void {
  const cx = TABLE_CX;
  const cy = TABLE_CY;
  const w: f32 = 72;
  const h: f32 = 102;

  setFont(FONT_BOLD);
  setTextAlign(ALIGN_CENTER);
  setGlow(14, 0xfacc15);
  text(shuffleMsLocal < RIFFLE_MS ? "ĐANG XÀO BÀI…" : "ĐANG CHIA BÀI…", cx, 166, 24, 0xfef08a);
  setGlow(0, 0);

  if (shuffleMsLocal < RIFFLE_MS) {
    // Two riffles: split into halves, cards fall alternately into the middle, square up.
    const cycle: f32 = RIFFLE_MS / 2;
    const u = (shuffleMsLocal % cycle) / cycle;
    const split: f32 = u < 0.25 ? ease(u / 0.25) : u < 0.8 ? 1 : 1 - ease((u - 0.8) / 0.2);
    const spread = split * 95;
    const lift = split * 14;
    const flow: f32 = u < 0.25 ? 0 : u < 0.8 ? (u - 0.25) / 0.55 : 1;
    const PER_SIDE: i32 = 9;
    const fallen = <i32>(flow * <f32>(PER_SIDE * 2));
    const leftLeft = PER_SIDE - (fallen + 1) / 2;
    const rightLeft = PER_SIDE - fallen / 2;
    // Merged pile in the middle.
    for (let i = 0; i < fallen; i++) {
      const o = <f32>i * 0.8;
      drawCardBack(cx - w * 0.5 + ((i & 1) == 0 ? -2 : 2), cy - h * 0.5 - o, w, h);
    }
    // Halves, tilted up while riffling.
    for (let i = 0; i < leftLeft; i++) {
      const o = <f32>i * 1.2;
      drawCardBack(cx - w * 0.5 - spread, cy - h * 0.5 - o - lift, w, h);
    }
    for (let i = 0; i < rightLeft; i++) {
      const o = <f32>i * 1.2;
      drawCardBack(cx - w * 0.5 + spread, cy - h * 0.5 - o - lift, w, h);
    }
    // The card in flight from each half.
    if (u >= 0.25 && u < 0.8) {
      const f = (flow * <f32>(PER_SIDE * 2)) % 1;
      const fromLeft = (fallen & 1) == 0;
      const sx = fromLeft ? cx - w * 0.5 - spread : cx - w * 0.5 + spread;
      const ex = cx - w * 0.5;
      const arc = Mathf.sin(f * 3.14159) * 26;
      drawCardBack(sx + (ex - sx) * f, cy - h * 0.5 - lift * (1 - f) - arc - <f32>fallen * 0.8, w, h);
    }
    setTextAlign(ALIGN_LEFT);
    return;
  }

  // Deal: the deck shrinks while cards fly to each seat in turn order.
  const total = totalDealCards();
  const dealt = dealtCount();
  const left = total - dealt;
  for (let i = 0; i < (left + 3) / 4; i++) {
    drawCardBack(cx - w * 0.5 + <f32>i * 0.6, cy - h * 0.5 - <f32>i * 0.9, w, h);
  }
  const gap = dealGap();
  for (let k = 0; k < total; k++) {
    const start = RIFFLE_MS + <f32>k * gap;
    const t = (shuffleMsLocal - start) / DEAL_FLIGHT_MS;
    if (t < 0) break;
    if (t >= 1) continue;
    const seat = (turn + k) % seatCount;
    const tx = seatX(seat);
    const ty = seat == localSeat ? HAND_Y + 30 : seatY(seat);
    const e = ease(t);
    const sz: f32 = 0.7 + 0.15 * Mathf.sin(t * 3.14159);
    drawCardBack(cx + (tx - cx) * e - 26 * sz, cy + (ty - cy) * e - 37 * sz, 52 * sz, 74 * sz);
  }
  setTextAlign(ALIGN_LEFT);
}

// ---------- Table center ----------

function comboName(t: i32, len: i32, high: i32): void {
  if (t == COMBO_SINGLE) tStr(cardRank(high) == 12 ? "Heo" : "Lá lẻ");
  else if (t == COMBO_PAIR) tStr(cardRank(high) == 12 ? "Đôi Heo" : "Đôi");
  else if (t == COMBO_TRIPLE) tStr(cardRank(high) == 12 ? "Sám Heo" : "Sám cô");
  else if (t == COMBO_STRAIGHT) {
    tStr("Sảnh ");
    tNum(len);
    tStr(" lá");
  } else if (t == COMBO_FOUR) tStr("Tứ Quý");
  else if (t == COMBO_CONSEC_PAIRS) {
    tNum(len >> 1);
    tStr(" Đôi Thông");
  }
}

function tableGlow(): i32 {
  if (tableType == COMBO_FOUR) return 0xc084fc;
  if (tableType == COMBO_CONSEC_PAIRS) return tableLen >= 8 ? 0xfde047 : 0x22d3ee;
  if ((tableType == COMBO_SINGLE || tableType == COMBO_PAIR) && cardRank(tableHigh) == 12) return 0xf59e0b;
  return 0;
}

function drawTableCenter(): void {
  if (phase == PH_SHUFFLE) {
    drawShuffleAnimation();
    return;
  }

  // Beaten play, faded and smaller, behind.
  if (ghostLen > 0) {
    const gw: f32 = 58;
    const gh: f32 = 82;
    const step: f32 = 26;
    const total = <f32>(ghostLen - 1) * step + gw;
    const sx = TABLE_CX - total * 0.5 - 40;
    for (let i = 0; i < ghostLen; i++) {
      drawCardFace(sx + <f32>i * step, TABLE_CY - 96, gw, gh, <i32>GHOST_CARDS[i], false, 0, true);
    }
  }

  if (tableLen > 0) {
    const totalW = <f32>(tableLen - 1) * TBL_CARD_STEP + TBL_CARD_W;
    const sx = TABLE_CX - totalW * 0.5;
    const ty = TABLE_CY - TBL_CARD_H * 0.5 + 10;
    const glow = tableGlow();
    const e = ease(flyT);
    // Special plays slam down from above full size; normal plays glide in.
    let scale: f32 = 0.55 + 0.45 * e;
    if (flySlam) scale = flyT < 1 ? 1.6 - 0.6 * e : 1;
    for (let i = 0; i < tableLen; i++) {
      const fx = sx + <f32>i * TBL_CARD_STEP;
      let x = fx;
      let y = ty;
      if (flyT < 1) {
        const delay = <f32>i * 0.04;
        const k = ease((flyT - delay) / (1 - delay));
        x = flyFromX + (fx - flyFromX) * k;
        y = flyFromY + (ty - flyFromY) * k;
      }
      const w = TBL_CARD_W * scale;
      const h = TBL_CARD_H * scale;
      drawCardFace(x + (TBL_CARD_W - w) * 0.5, y + (TBL_CARD_H - h) * 0.5, w, h, <i32>TABLE_CARDS[i], false, glow, false);
    }
    // Caption: who played what.
    if (tableOwner < seatCount && flyT >= 1) {
      setTextAlign(ALIGN_CENTER);
      setFont(FONT_SANS);
      tReset();
      tName(tableOwner, soloBots);
      tStr(" · ");
      comboName(tableType, tableLen, tableHigh);
      const cw: f32 = 260;
      setAlpha(0.8);
      fillRound(TABLE_CX - cw * 0.5, ty + TBL_CARD_H + 12, cw, 26, 13, 0x05110b);
      setAlpha(1);
      tDraw(TABLE_CX, ty + TBL_CARD_H + 30, 14, glow != 0 ? glow : 0xcbd5e1);
    }
  } else if (phase == PH_PLAYING) {
    setTextAlign(ALIGN_CENTER);
    setFont(FONT_SANS);
    setAlpha(0.8);
    tReset();
    if (mustCard >= 0) {
      tStr("Ván đầu: phải đánh bộ có lá ");
      tStr(RANK_LABELS[cardRank(mustCard)]);
      tChar(SUIT_CODES[cardSuit(mustCard)]);
    } else {
      tStr("Bàn trống – ");
      tName(turn, soloBots);
      tStr(" ra bài tự do");
    }
    tDraw(TABLE_CX, TABLE_CY + 6, 16, 0xa7f3d0);
    setAlpha(1);
  }

  if (toastT > 0 && phase == PH_PLAYING) {
    setAlpha(Mathf.min(1, toastT / 400));
    setTextAlign(ALIGN_CENTER);
    setFont(FONT_BOLD);
    fillRound(TABLE_CX - 130, TABLE_CY - 150, 260, 34, 17, 0x064e3b);
    strokeRound(TABLE_CX - 130, TABLE_CY - 150, 260, 34, 17, 1.5, 0x34d399);
    tReset();
    tStr("Vòng mới · ");
    tName(toastSeat, soloBots);
    tDraw(TABLE_CX, TABLE_CY - 127, 15, 0xd1fae5);
    setAlpha(1);
  }
  setTextAlign(ALIGN_LEFT);
}

// ---------- Local seat, hand & controls ----------

function drawComboBadge(selLen: i32): void {
  if (selLen <= 0 || phase != PH_PLAYING) return;
  const t = evalCombo(TMP_SEL, selLen);
  const len = evalLen;
  const high = evalHigh;
  const myTurn = turn == localSeat;
  const ok = selectionPlayable(selLen);
  const hasMust = containsCard(TMP_SEL, selLen, mustCard);

  setTextAlign(ALIGN_CENTER);
  setFont(FONT_BOLD);
  const bw: f32 = 340;
  const bx = TABLE_CX - bw * 0.5;
  const by: f32 = 474;
  const good = t != COMBO_INVALID && (ok || !myTurn);
  fillRound(bx, by, bw, 30, 15, good ? 0x064e3b : 0x450a0a);
  strokeRound(bx, by, bw, 30, 15, 1.2, good ? 0x10b981 : 0xef4444);
  tReset();
  if (t == COMBO_INVALID) tStr("Bộ bài không hợp lệ");
  else {
    comboName(t, len, high);
    if (myTurn) {
      if (ok) tStr("  ·  Đánh được");
      else if (!hasMust) {
        tStr("  ·  Phải có lá ");
        tStr(RANK_LABELS[cardRank(mustCard)]);
        tChar(SUIT_CODES[cardSuit(mustCard)]);
      } else tStr("  ·  Không chặn được");
    } else tStr("  ·  chờ tới lượt");
  }
  tDraw(TABLE_CX, by + 20, 14, good ? 0x6ee7b7 : 0xfecaca);
  setTextAlign(ALIGN_LEFT);
}

function drawButton(x: f32, y: f32, w: f32, h: f32, label: string, key: string, enabled: bool, bg: i32, accent: i32): void {
  const hovered = enabled && hitRect(x, y, w, h);
  setAlpha(enabled ? 1.0 : 0.38);
  if (hovered) {
    setGlow(14, accent);
    fillRound(x, y, w, h, h * 0.5, accent);
    setGlow(0, 0);
  }
  fillRound(x + 1.5, y + 1.5, w - 3, h - 3, h * 0.5 - 1.5, bg);
  strokeRound(x, y, w, h, h * 0.5, 1.5, enabled ? accent : 0x475569);
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_CENTER);
  text(label, x + w * 0.5 - 8, y + h * 0.5 + 5, 15, 0xffffff);
  setFont(FONT_MONO);
  text(key, x + w - 16, y + h * 0.5 + 4, 10, 0xcbd5e1);
  setTextAlign(ALIGN_LEFT);
  setAlpha(1);
}

function drawLocalSeat(): void {
  const active = phase == PH_PLAYING && turn == localSeat;
  // Name plate, bottom-left.
  drawAvatar(localSeat, 52, 652, 24, active);
  fillRound(82, 626, 148, 52, 10, 0x08140e);
  strokeRound(82, 626, 148, 52, 10, 1.2, active ? 0xfacc15 : 0x1f5c40);
  setFont(FONT_SANS);
  setTextMaxWidth(134);
  tReset();
  tName(localSeat, soloBots);
  tStr(" (Bạn)");
  tDraw(92, 648, 14, active ? 0xfef08a : 0xf8fafc);
  setTextMaxWidth(0);
  setFont(FONT_MONO);
  tReset();
  tNum(SCORES[localSeat]);
  tStr(" điểm · ");
  tNum(myHandLen);
  tStr(" lá");
  tDraw(92, 667, 12, SCORES[localSeat] >= 0 ? 0x86efac : 0xfca5a5);
  drawFloat(localSeat, 156, 610);
  if (PASSED[localSeat] != 0 && phase == PH_PLAYING) drawBubble(localSeat, 156, 604);
  else if (BUBBLE_T[localSeat] > 0) drawBubble(localSeat, 156, 604);

  // Hand. During the deal cards appear as they land, face-up.
  const visible = phase == PH_SHUFFLE ? min(myHandLen, landedFor(localSeat)) : myHandLen;
  const sx = handStartX(myHandLen);
  const hover = phase == PH_PLAYING ? hoveredCard() : -1;
  for (let i = 0; i < visible; i++) {
    const sel = SELECTED[i] != 0;
    const cx = sx + <f32>i * CARD_STEP;
    let cy = handCardY(i, myHandLen);
    if (sel) cy -= HAND_LIFT;
    else if (i == hover) cy -= HOVER_LIFT;
    const must = mustCard >= 0 && <i32>MY_HAND[i] == mustCard && phase == PH_PLAYING;
    drawCardFace(cx, cy, CARD_W, CARD_H, <i32>MY_HAND[i], sel, must ? 0x22c55e : 0, false);
  }

  if (phase != PH_PLAYING) return;
  const selLen = collectSelected();
  drawComboBadge(selLen);

  const canPlay = selectionPlayable(selLen);
  const canPass = canPassNow();
  drawButton(BTN_CLR_X, BTN_Y, BTN_CLR_W, BTN_H, "Bỏ chọn", "X", selLen > 0, 0x1e293b, 0x94a3b8);
  drawButton(BTN_HINT_X, BTN_Y, BTN_HINT_W, BTN_H, "Gợi ý", "Z", active, 0x1e3a8a, 0x60a5fa);
  drawButton(BTN_PASS_X, BTN_Y, BTN_PASS_W, BTN_H, "Bỏ lượt", "C", canPass, 0x7f1d1d, 0xf87171);
  drawButton(BTN_PLAY_X, BTN_Y, BTN_PLAY_W, BTN_H, "Đánh bài", "Space", canPlay, 0x14532d, 0x4ade80);

  if (active) {
    setTextAlign(ALIGN_CENTER);
    setFont(FONT_BOLD);
    const pulse: f32 = 0.6 + 0.4 * Mathf.sin(clock * 0.006);
    setAlpha(pulse);
    setGlow(12, 0x22c55e);
    tReset();
    tStr("LƯỢT CỦA BẠN · ");
    tNum(turnTimerSeconds);
    tStr(" GIÂY");
    tDraw(TABLE_CX, 462, 15, turnTimerSeconds <= 5 ? 0xf87171 : 0x86efac);
    setGlow(0, 0);
    setAlpha(1);
    setTextAlign(ALIGN_LEFT);
  }
}

function drawTurnPointer(): void {
  if (phase != PH_PLAYING || turn == localSeat || turn >= seatCount) return;
  // Small chevron from the table toward the active seat.
  const tx = seatX(turn);
  const ty = seatY(turn);
  const dx = tx - TABLE_CX;
  const dy = ty - TABLE_CY;
  const d = Mathf.sqrt(dx * dx + dy * dy);
  if (d < 1) return;
  const bob: f32 = 6 * Mathf.sin(clock * 0.008);
  const r: f32 = 150 + bob;
  const x = TABLE_CX + dx / d * r * 1.6;
  const y = TABLE_CY + dy / d * r * 0.75;
  setGlow(10, 0xfacc15);
  for (let i = 0; i < 3; i++) {
    const k = <f32>i * 9;
    fillEllipse(x + dx / d * k, y + dy / d * k * 0.5, 4 - <f32>i, 4 - <f32>i, 0xfacc15);
  }
  setGlow(0, 0);
  setTextAlign(ALIGN_CENTER);
  setFont(FONT_BOLD);
  tReset();
  if (soloBots) {
    tStr("BOT ĐANG ĐÁNH");
    tDraw(tx, ty - 48, 10, 0xfde68a);
  } else {
    tStr("CÒN ");
    tNum(turnTimerSeconds);
    tStr(" GIÂY");
    tDraw(tx, ty - 48, 10, turnTimerSeconds <= 5 ? 0xf87171 : 0xfde68a);
  }
  setTextAlign(ALIGN_LEFT);
}

function drawRoundOver(): void {
  setAlpha(0.72);
  fillRect(0, 0, W, H, 0x000000);
  setAlpha(1);

  const pw: f32 = 560;
  const ph: f32 = 470;
  const x0 = TABLE_CX - pw * 0.5;
  const y0: f32 = 132;
  fillRound(x0, y0, pw, ph, 22, 0x0b1220);
  setGlow(20, 0xfacc15);
  strokeRound(x0, y0, pw, ph, 22, 2, 0xfacc15);
  setGlow(0, 0);

  setFont(FONT_BOLD);
  setTextAlign(ALIGN_CENTER);
  setGlow(16, 0xfacc15);
  tReset();
  if (toiTrangKind != TOI_NONE) tStr("TỚI TRẮNG!");
  else {
    tStr("KẾT THÚC VÁN #");
    tNum(round + 1);
  }
  tDraw(TABLE_CX, y0 + 56, 30, 0xfef08a);
  setGlow(0, 0);

  setFont(FONT_SANS);
  tReset();
  tStr("Về nhất: ");
  tName(winner, soloBots);
  tDraw(TABLE_CX, y0 + 90, 18, 0x34d399);

  for (let s = 0; s < seatCount; s++) {
    const ry = y0 + 120 + <f32>s * 58;
    const isWin = s == winner;
    fillRound(x0 + 30, ry, pw - 60, 48, 12, isWin ? 0x064e3b : 0x1e293b);
    if (isWin) strokeRound(x0 + 30, ry, pw - 60, 48, 12, 1.5, 0x34d399);
    drawAvatar(s, x0 + 58, ry + 24, 15, false);
    setTextAlign(ALIGN_LEFT);
    setFont(FONT_SANS);
    tReset();
    tName(s, soloBots);
    if (s == localSeat) tStr(" (Bạn)");
    tDraw(x0 + 84, ry + 21, 15, isWin ? 0x6ee7b7 : 0xf8fafc);
    setFont(FONT_MONO);
    tReset();
    if (isWin) tStr("Thắng ván");
    else {
      tNum(COUNTS[s]);
      tStr(" lá còn lại");
      if (THOI[s] > 0) {
        tStr(" · thối ");
        tNum(<i32>THOI[s]);
      }
    }
    tDraw(x0 + 84, ry + 39, 11, 0x94a3b8);
    setTextAlign(ALIGN_RIGHT);
    setFont(FONT_BOLD);
    tReset();
    tNum(SCORES[s]);
    tStr(" điểm");
    tDraw(x0 + pw - 46, ry + 30, 17, SCORES[s] >= 0 ? 0xfde047 : 0xfca5a5);
  }

  setTextAlign(ALIGN_LEFT);
  drawButton(REMATCH_X, REMATCH_Y, REMATCH_W, REMATCH_H, "Chơi ván mới", "Space", true, 0x14532d, 0x4ade80);
}

export function viewRender(): void {
  drawTableBackground();
  setOrigin(shakeX, shakeY);

  // Header badge.
  fillRound(52, 40, 196, 32, 16, 0x08140e);
  strokeRound(52, 40, 196, 32, 16, 1, 0x1f5c40);
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_CENTER);
  tReset();
  tStr("Ván #");
  tNum(round + 1);
  tStr(soloBots ? " · Đấu Bot" : " · P2P");
  tDraw(150, 61, 13, 0x86efac);
  setTextAlign(ALIGN_LEFT);

  if (!hasState) {
    setFont(FONT_SANS);
    setTextAlign(ALIGN_CENTER);
    text("Đang đồng bộ bàn chơi…", TABLE_CX, 360, 20, 0xe2e8f0);
    setTextAlign(ALIGN_LEFT);
    setOrigin(0, 0);
    return;
  }

  for (let s = 0; s < seatCount; s++) {
    if (s != localSeat) drawOpponentSeat(s);
  }
  drawTurnPointer();
  if (bannerActive()) {
    setAlpha(0.25);
    fillRect(0, 0, W, H, 0x000000);
    setAlpha(1);
  }
  drawTableCenter();
  renderFx();
  drawLocalSeat();

  if (phase == PH_ROUND_OVER) drawRoundOver();
  renderFxOverlay(soloBots);
  setOrigin(0, 0);
}

// ---------- Debug hooks ----------
export function viewDebugPhase(): i32 { return phase; }
export function viewDebugTurn(): i32 { return turn; }
export function viewDebugHandLen(): i32 { return myHandLen; }
export function viewDebugScore(s: i32): i32 { return s >= 0 && s < MAX_PLAYERS ? SCORES[s] : 0; }
export function viewDebugHasState(): bool { return hasState; }
export function viewDebugCount(s: i32): i32 { return s >= 0 && s < MAX_PLAYERS ? COUNTS[s] : 0; }
export function viewDebugTableLen(): i32 { return tableLen; }
export function viewDebugMyCard(i: i32): i32 { return i >= 0 && i < myHandLen ? <i32>MY_HAND[i] : -1; }
export function viewDebugMustCard(): i32 { return mustCard; }
export function viewDebugPassed(s: i32): i32 { return s >= 0 && s < MAX_PLAYERS ? <i32>PASSED[s] : 0; }
export function viewDebugWinner(): i32 { return winner; }
/** Selects the given card in the local hand (as a click would). */
export function viewDebugSelect(card: i32): bool {
  for (let i = 0; i < myHandLen; i++) {
    if (<i32>MY_HAND[i] == card) {
      SELECTED[i] = 1;
      return true;
    }
  }
  return false;
}
/** Clicks canvas point (x, y). */
export function viewDebugClick(x: f32, y: f32): void {
  viewPointer(x, y, 1);
  viewPointer(x, y, 0);
}
export function viewDebugPlayButton(): void {
  viewDebugClick(BTN_PLAY_X + BTN_PLAY_W * 0.5, BTN_Y + BTN_H * 0.5);
}
export function viewDebugPassButton(): void {
  viewDebugClick(BTN_PASS_X + BTN_PASS_W * 0.5, BTN_Y + BTN_H * 0.5);
}
/** Canvas point at the middle of the visible part of hand card `i`. */
export function viewDebugCardX(i: i32): f32 {
  return handStartX(myHandLen) + <f32>i * CARD_STEP + CARD_STEP * 0.5;
}
export function viewDebugCardY(i: i32): f32 {
  return handCardY(i, myHandLen) + CARD_H * 0.5;
}
