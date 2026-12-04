// Client view, input handling, shuffle/deal animation, and crisp 52-card rendering for TLMN.
import {
  ALIGN_CENTER, ALIGN_LEFT, ALIGN_RIGHT, FONT_BOLD, FONT_MONO, FONT_SANS,
  SND_FLIP, SND_MOVE, SND_TICK,
  fillEllipse, fillRect, fillRound, hostClear, netSendReliable, playSound, setAlpha, setFont,
  setGlow, setOrigin, setTextAlign, setTextMaxWidth, strokeEllipse, strokeRound, tChar, tDraw, tNum,
  tReset, tStr, text,
} from "./host";
import { renderFx, resetFx, shakeX, shakeY, triggerEventFx, updateFx } from "./fx";
import { tName } from "./names";
import { canBeat, cardRank, cardSuit, evalCombo, evalHigh, evalLen, evalType, findBotMove, isRedCard } from "./rules";
import {
  COMBO_CONSEC_PAIRS, COMBO_FOUR, COMBO_INVALID, COMBO_PAIR, COMBO_SINGLE, COMBO_STRAIGHT,
  COMBO_TRIPLE, HAND_MAX, MAX_PLAYERS, MSG_HELLO, MSG_PASS, MSG_PLAY, MSG_REMATCH, OFF_BOTS,
  OFF_COUNTS, OFF_EV_ACTOR, OFF_EV_BONUS, OFF_EV_SEQ, OFF_EV_TARGET, OFF_EV_TYPE, OFF_MUST_3S,
  OFF_MY_HAND, OFF_MY_LEN, OFF_PASSED, OFF_PHASE, OFF_ROUND, OFF_SCORES, OFF_SEATS,
  OFF_SHUFFLE_MS, OFF_TABLE_OWNER, OFF_TBL_CARDS, OFF_TBL_HIGH, OFF_TBL_LEN, OFF_TBL_TYPE,
  OFF_THOI, OFF_TOI_TRANG, OFF_TURN, OFF_WINNER, PH_PLAYING, PH_ROUND_OVER, PH_SHUFFLE, SHUFFLE_MS,
  STATE_LEN, TOI_5_DOI_THONG, TOI_6_DOI, TOI_NONE, TOI_SANH_RONG, TOI_TU_QUY_2,
} from "./shared";

// ---------- Layout (1280 x 720) ----------
const W: f32 = 1280;
const H: f32 = 720;

const CARD_W: f32 = 78;
const CARD_H: f32 = 110;
const CARD_STEP: f32 = 52;
const HAND_Y: f32 = 540;
const HAND_LIFT: f32 = 22;

const TBL_CARD_W: f32 = 68;
const TBL_CARD_H: f32 = 96;
const TBL_CARD_STEP: f32 = 34;
const TBL_Y: f32 = 278;

// Action buttons (centered above hand or below hand)
const BTN_Y: f32 = 666;
const BTN_H: f32 = 40;
const BTN_PLAY_X: f32 = 440;
const BTN_PLAY_W: f32 = 136;
const BTN_PASS_X: f32 = 590;
const BTN_PASS_W: f32 = 120;
const BTN_HINT_X: f32 = 724;
const BTN_HINT_W: f32 = 108;
const BTN_CLR_X: f32 = 846;
const BTN_CLR_W: f32 = 108;

const REMATCH_X: f32 = 540;
const REMATCH_Y: f32 = 516;
const REMATCH_W: f32 = 200;
const REMATCH_H: f32 = 46;

const RANK_LABELS: StaticArray<string> = ["3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A", "2"];
// Unicode suit symbols: ♠ (9824), ♣ (9827), ♦ (9830), ♥ (9829)
const SUIT_CODES: StaticArray<i32> = [9824, 9827, 9830, 9829];

// ---------- Local state mirror ----------
let localSeat: i32 = 0;
let seatCount: i32 = 4;
let soloBots: bool = false;
let hasState: bool = false;
let phase: i32 = PH_SHUFFLE;
let round: i32 = 0;
let turn: i32 = 0;
let tableOwner: i32 = 255;
let must3S: bool = false;
let winner: i32 = 255;
let toiTrangKind: i32 = TOI_NONE;
let lastEvSeq: i32 = -1;
let shuffleMsLocal: f32 = 0;
let dealSoundStep: i32 = 0;
let helloTimer: f32 = 0;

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

const TMP_SEL = new StaticArray<u8>(HAND_MAX);
const TMP_HINT = new StaticArray<u8>(HAND_MAX);
const MSG_BUF: usize = memory.data(20);

let px: f32 = 0;
let py: f32 = 0;
let prevButtons: i32 = 0;
let prevKeys: i32 = 0;

// ---------- Helpers ----------

function relSeat(seat: i32): i32 {
  const d = (seat - localSeat + seatCount) % seatCount;
  if (seatCount == 2 && d == 1) return 2; // Put sole opponent across top
  if (seatCount == 3 && d == 2) return 3; // Left & Top-ish -> Right & Left
  return d; // 0=bottom, 1=right, 2=top, 3=left
}

function seatCenterX(rel: i32): f32 {
  if (rel == 1) return 1140;
  if (rel == 3) return 140;
  return 640;
}

function seatCenterY(rel: i32): f32 {
  if (rel == 0) return 590;
  if (rel == 2) return 96;
  return 320;
}

function handStartX(len: i32): f32 {
  if (len <= 0) return W * 0.5;
  const totalW = <f32>(len - 1) * CARD_STEP + CARD_W;
  return (W - totalW) * 0.5;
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

function sendPlay(): void {
  if (phase != PH_PLAYING || turn != localSeat) return;
  const k = collectSelected();
  if (k <= 0) return;
  const t = evalCombo(TMP_SEL, k);
  if (t == COMBO_INVALID) return;
  if (must3S) {
    let has3S = false;
    for (let i = 0; i < k; i++) if (<i32>TMP_SEL[i] == 0) has3S = true;
    if (!has3S) return;
  }
  if (!canBeat(tableType, tableLen, tableHigh, evalType, evalLen, evalHigh)) return;

  store<u8>(MSG_BUF, <u8>MSG_PLAY, 0);
  store<u8>(MSG_BUF, <u8>k, 1);
  for (let i = 0; i < k; i++) store<u8>(MSG_BUF + <usize>(2 + i), TMP_SEL[i]);
  netSendReliable(0, MSG_BUF, 2 + k);
  clearSelection();
}

function sendPass(): void {
  if (phase != PH_PLAYING || turn != localSeat || tableLen == 0 || tableOwner == localSeat) return;
  store<u8>(MSG_BUF, <u8>MSG_PASS, 0);
  netSendReliable(0, MSG_BUF, 1);
  clearSelection();
}

function sendRematch(): void {
  if (phase != PH_ROUND_OVER) return;
  store<u8>(MSG_BUF, <u8>MSG_REMATCH, 0);
  netSendReliable(0, MSG_BUF, 1);
}

function selectHint(): void {
  if (phase != PH_PLAYING || turn != localSeat) return;
  const n = findBotMove(MY_HAND, myHandLen, tableType, tableLen, tableHigh, must3S, TMP_HINT);
  clearSelection();
  if (n <= 0) return;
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

  // Check action buttons first
  if (turn == localSeat) {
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
  }

  // Check card hit top-to-bottom (rightmost card overlaps earlier ones)
  const sx = handStartX(myHandLen);
  for (let i = myHandLen - 1; i >= 0; i--) {
    const cx = sx + <f32>i * CARD_STEP;
    const cy = HAND_Y - (SELECTED[i] != 0 ? HAND_LIFT : 0);
    if (px >= cx && px <= cx + CARD_W && py >= cy && py <= cy + CARD_H) {
      SELECTED[i] = SELECTED[i] == 0 ? 1 : 0;
      playSound(SND_MOVE, 0);
      return;
    }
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
  clearSelection();
  resetFx();
  if (local != 0) {
    store<u8>(MSG_BUF, <u8>MSG_HELLO, 0);
    netSendReliable(0, MSG_BUF, 1);
  }
}

export function viewOnState(ptr: usize, len: i32): void {
  if (len < STATE_LEN) return;
  const oldRound = round;
  const prevPhase = phase;
  hasState = true;
  phase = <i32>load<u8>(ptr, OFF_PHASE);
  seatCount = <i32>load<u8>(ptr, OFF_SEATS);
  soloBots = load<u8>(ptr, OFF_BOTS) != 0;
  turn = <i32>load<u8>(ptr, OFF_TURN);
  tableOwner = <i32>load<u8>(ptr, OFF_TABLE_OWNER);
  must3S = load<u8>(ptr, OFF_MUST_3S) != 0;
  winner = <i32>load<u8>(ptr, OFF_WINNER);
  round = <i32>load<u16>(ptr, OFF_ROUND);
  toiTrangKind = <i32>load<u8>(ptr, OFF_TOI_TRANG);

  for (let s = 0; s < MAX_PLAYERS; s++) {
    COUNTS[s] = <i32>load<u8>(ptr + <usize>(OFF_COUNTS + s));
    PASSED[s] = load<u8>(ptr + <usize>(OFF_PASSED + s));
    SCORES[s] = load<i32>(ptr + <usize>(OFF_SCORES + s * 4));
    THOI[s] = load<u8>(ptr + <usize>(OFF_THOI + s));
  }

  const newLen = min(<i32>load<u8>(ptr, OFF_MY_LEN), HAND_MAX);
  if (newLen != myHandLen || round != oldRound || prevPhase != phase) {
    clearSelection();
  }
  myHandLen = newLen;
  for (let i = 0; i < myHandLen; i++) MY_HAND[i] = load<u8>(ptr + <usize>(OFF_MY_HAND + i));

  tableLen = min(<i32>load<u8>(ptr, OFF_TBL_LEN), HAND_MAX);
  tableType = <i32>load<u8>(ptr, OFF_TBL_TYPE);
  tableHigh = <i32>load<u8>(ptr, OFF_TBL_HIGH);
  for (let i = 0; i < tableLen; i++) TABLE_CARDS[i] = load<u8>(ptr + <usize>(OFF_TBL_CARDS + i));

  if (phase == PH_SHUFFLE && (prevPhase != PH_SHUFFLE || round != oldRound)) {
    shuffleMsLocal = <f32>load<u16>(ptr, OFF_SHUFFLE_MS);
    dealSoundStep = 0;
  }

  const evSeq = <i32>load<u16>(ptr, OFF_EV_SEQ);
  if (evSeq != lastEvSeq) {
    lastEvSeq = evSeq;
    const evType = <i32>load<u8>(ptr, OFF_EV_TYPE);
    const evActor = <i32>load<u8>(ptr, OFF_EV_ACTOR);
    const evTarget = <i32>load<u8>(ptr, OFF_EV_TARGET);
    const evBonus = <i32>load<i8>(ptr, OFF_EV_BONUS);
    triggerEventFx(evType, evActor, evTarget, evBonus, localSeat, soloBots);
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
  if (pressed & 16) {
    // Space: play cards or rematch
    if (phase == PH_PLAYING && turn == localSeat) sendPlay();
    else if (phase == PH_ROUND_OVER) sendRematch();
  }
}

export function viewUpdate(dt: f32): void {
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
    if (shuffleMsLocal >= 850) {
      const step = <i32>((shuffleMsLocal - 850) / 70);
      if (step > dealSoundStep && dealSoundStep < 11) {
        dealSoundStep = step;
        playSound(SND_FLIP, 0);
      }
    }
  }
}

// ---------- Card & Table Rendering ----------

function drawCardFace(x: f32, y: f32, w: f32, h: f32, card: i32, selected: bool, isSpecial: bool): void {
  const rank = cardRank(card);
  const suit = cardSuit(card);
  const color = isRedCard(card) ? 0xdc2626 : 0x111827;

  // Drop shadow
  setAlpha(0.28);
  fillRound(x + 2, y + 4, w, h, 8, 0x000000);
  setAlpha(1);

  if (selected) {
    setGlow(14, 0xfacc15);
    fillRound(x - 2, y - 2, w + 4, h + 4, 9, 0xfacc15);
    setGlow(0, 0);
  } else if (isSpecial) {
    setGlow(10, 0xf59e0b);
    fillRound(x - 1, y - 1, w + 2, h + 2, 9, 0xf59e0b);
    setGlow(0, 0);
  }

  fillRound(x, y, w, h, 8, 0xfafafa);
  strokeRound(x, y, w, h, 8, 1.5, selected ? 0xf59e0b : 0xcbd5e1);

  // Subtle red/gold tint corner if Heo (2)
  if (rank == 12) {
    setAlpha(0.08);
    fillRound(x + 3, y + 3, w - 6, h - 6, 6, 0xf59e0b);
    setAlpha(1);
  }

  // Top-left rank & suit
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_LEFT);
  text(RANK_LABELS[rank], x + 7, y + 22, w * 0.24, color);
  tReset();
  tChar(SUIT_CODES[suit]);
  tDraw(x + 8, y + 40, w * 0.22, color);

  // Center large suit symbol
  setTextAlign(ALIGN_CENTER);
  tReset();
  tChar(SUIT_CODES[suit]);
  tDraw(x + w * 0.5, y + h * 0.66, w * 0.48, color);

  // Bottom-right rank
  setTextAlign(ALIGN_RIGHT);
  text(RANK_LABELS[rank], x + w - 7, y + h - 8, w * 0.20, color);
  setTextAlign(ALIGN_LEFT);
}

function drawCardBack(x: f32, y: f32, w: f32, h: f32): void {
  setAlpha(0.25);
  fillRound(x + 2, y + 3, w, h, 6, 0x000000);
  setAlpha(1);
  fillRound(x, y, w, h, 6, 0xe2e8f0);
  fillRound(x + 3, y + 3, w - 6, h - 6, 4, 0x1e3a8a);
  strokeRound(x + 6, y + 6, w - 12, h - 12, 3, 1.2, 0x60a5fa);
}

function drawTableBackground(): void {
  hostClear(0x061f13);
  // Wooden table rim & green felt
  fillRound(36, 20, W - 72, H - 40, 120, 0x452412);
  strokeRound(36, 20, W - 72, H - 40, 120, 4, 0xca8a04);
  fillRound(52, 34, W - 104, H - 68, 108, 0x0b3d25);
  fillEllipse(640, 360, 480, 230, 0x0f5132);
  strokeEllipse(640, 360, 475, 225, 2, 0x15803d);
}

function drawOpponentSeat(seat: i32): void {
  const rel = relSeat(seat);
  const cx = seatCenterX(rel);
  const cy = seatCenterY(rel);
  const active = phase == PH_PLAYING && turn == seat;
  const passed = PASSED[seat] != 0;

  // Nameplate box
  const boxW: f32 = 176;
  const boxH: f32 = 58;
  const bx = cx - boxW * 0.5;
  const by = rel == 2 ? cy - 52 : cy - 86;

  if (active) {
    setGlow(16, 0xfacc15);
    fillRound(bx - 2, by - 2, boxW + 4, boxH + 4, 14, 0xfacc15);
    setGlow(0, 0);
  }
  fillRound(bx, by, boxW, boxH, 12, 0x091a12);
  strokeRound(bx, by, boxW, boxH, 12, 1.5, active ? 0xfacc15 : 0x265c42);

  setFont(FONT_SANS);
  setTextAlign(ALIGN_CENTER);
  setTextMaxWidth(boxW - 18);
  tReset();
  tName(seat, soloBots);
  tDraw(cx, by + 23, 15, active ? 0xfef08a : 0xf8fafc);
  setTextMaxWidth(0);

  setFont(FONT_MONO);
  tReset();
  tNum(COUNTS[seat]);
  tStr(" lá  •  ");
  tNum(SCORES[seat]);
  tStr("đ");
  tDraw(cx, by + 44, 12, 0x94a3b8);

  // Small fanned card backs
  const show = min(COUNTS[seat], 7);
  if (show > 0) {
    const bw: f32 = 34;
    const bh: f32 = 48;
    const step: f32 = 12;
    const fx = cx - (<f32>(show - 1) * step + bw) * 0.5;
    const fy = rel == 2 ? by + 66 : by + 66;
    for (let i = 0; i < show; i++) {
      drawCardBack(fx + <f32>i * step, fy, bw, bh);
    }
  }

  if (passed && phase == PH_PLAYING) {
    const pyOff: f32 = by + 95;
    fillRound(cx - 46, pyOff - 14, 92, 24, 12, 0x7f1d1d);
    setFont(FONT_BOLD);
    text("BỎ LƯỢT", cx, pyOff + 3, 12, 0xfecaca);
  }
  setTextAlign(ALIGN_LEFT);
}

function drawShuffleAnimation(): void {
  const cx: f32 = 640;
  const cy: f32 = 315;
  const w: f32 = 72;
  const h: f32 = 102;

  setFont(FONT_BOLD);
  setTextAlign(ALIGN_CENTER);
  setGlow(14, 0xfacc15);
  text(shuffleMsLocal < 850 ? "ĐANG XÀO BÀI..." : "ĐANG CHIA BÀI...", cx, 195, 22, 0xfef08a);
  setGlow(0, 0);

  if (shuffleMsLocal < 850) {
    // Two deck halves split & riffle back together
    const p = shuffleMsLocal / 850;
    const wave = Mathf.sin(p * 3.14159 * 3);
    const spread = Mathf.abs(wave) * 76;
    for (let i = 0; i < 6; i++) {
      const off = <f32>i * 2.5;
      drawCardBack(cx - w * 0.5 - spread + off, cy - h * 0.5 - off * 0.6, w, h);
      drawCardBack(cx - w * 0.5 + spread - off, cy - h * 0.5 + off * 0.4, w, h);
    }
  } else {
    // Center stack + cards flying to seats
    for (let i = 0; i < 4; i++) {
      drawCardBack(cx - w * 0.5 + <f32>i * 1.5, cy - h * 0.5 - <f32>i * 1.5, w, h);
    }
    const dealT = (shuffleMsLocal - 850) / (SHUFFLE_MS - 850);
    for (let k = 0; k < 8; k++) {
      const seat = k % seatCount;
      const rel = relSeat(seat);
      const tx = seatCenterX(rel);
      const ty = seatCenterY(rel);
      const localT = Mathf.max(0, Mathf.min(1, dealT * 1.8 - <f32>k * 0.1));
      if (localT > 0 && localT < 1) {
        const fx = cx + (tx - cx) * localT - 26;
        const fy = cy + (ty - cy) * localT - 36;
        drawCardBack(fx, fy, 52, 74);
      }
    }
  }
  setTextAlign(ALIGN_LEFT);
}

function drawTableCenter(): void {
  if (phase == PH_SHUFFLE) {
    drawShuffleAnimation();
    return;
  }

  // Turn banner above table cards
  setTextAlign(ALIGN_CENTER);
  if (phase == PH_PLAYING) {
    setFont(FONT_SANS);
    if (turn == localSeat) {
      setGlow(10, 0x22c55e);
      text(must3S ? "LƯỢT CỦA BẠN (Đánh 3♠ trước)" : "LƯỢT CỦA BẠN", 640, 250, 17, 0x86efac);
      setGlow(0, 0);
    } else {
      tReset();
      tStr("Lượt của ");
      tName(turn, soloBots);
      tDraw(640, 250, 16, 0xe2e8f0);
    }
  }

  if (tableLen > 0) {
    const totalW = <f32>(tableLen - 1) * TBL_CARD_STEP + TBL_CARD_W;
    const sx = (W - totalW) * 0.5;
    const special =
      tableType == COMBO_FOUR ||
      tableType == COMBO_CONSEC_PAIRS ||
      ((tableType == COMBO_SINGLE || tableType == COMBO_PAIR) && cardRank(tableHigh) == 12);
    for (let i = 0; i < tableLen; i++) {
      drawCardFace(sx + <f32>i * TBL_CARD_STEP, TBL_Y, TBL_CARD_W, TBL_CARD_H, <i32>TABLE_CARDS[i], false, special);
    }
    if (tableOwner < seatCount) {
      setFont(FONT_SANS);
      tReset();
      tName(tableOwner, soloBots);
      tStr(" vừa đánh");
      tDraw(640, TBL_Y + TBL_CARD_H + 22, 13, 0x94a3b8);
    }
  } else if (phase == PH_PLAYING) {
    setFont(FONT_SANS);
    text("Bàn trống — đánh bộ bài bất kỳ", 640, 326, 15, 0x6ee7b7);
  }
  setTextAlign(ALIGN_LEFT);
}

function drawComboBadge(selLen: i32): void {
  if (selLen <= 0 || phase != PH_PLAYING) return;
  const t = evalCombo(TMP_SEL, selLen);
  let has3S = !must3S;
  if (must3S) {
    for (let i = 0; i < selLen; i++) if (<i32>TMP_SEL[i] == 0) has3S = true;
  }
  const ok = t != COMBO_INVALID && has3S && canBeat(tableType, tableLen, tableHigh, evalType, evalLen, evalHigh);

  setTextAlign(ALIGN_CENTER);
  setFont(FONT_BOLD);
  fillRound(510, 484, 260, 28, 14, ok ? 0x064e3b : 0x7f1d1d);
  strokeRound(510, 484, 260, 28, 14, 1, ok ? 0x10b981 : 0xef4444);

  tReset();
  if (t == COMBO_INVALID) tStr("Bộ bài không hợp lệ");
  else {
    if (t == COMBO_SINGLE) tStr(cardRank(evalHigh) == 12 ? "Heo" : "Lá lẻ");
    else if (t == COMBO_PAIR) tStr(cardRank(evalHigh) == 12 ? "Đôi Heo" : "Đôi");
    else if (t == COMBO_TRIPLE) tStr("Sám cô");
    else if (t == COMBO_STRAIGHT) {
      tStr("Sảnh ");
      tNum(evalLen);
      tStr(" lá");
    } else if (t == COMBO_FOUR) tStr("Tứ Quý!");
    else if (t == COMBO_CONSEC_PAIRS) {
      tNum(evalLen >> 1);
      tStr(" Đôi Thông!");
    }
    if (turn == localSeat) tStr(ok ? "  •  Đánh được" : "  •  Chưa lớn hơn");
  }
  tDraw(640, 503, 13, ok ? 0x6ee7b7 : 0xfecaca);
  setTextAlign(ALIGN_LEFT);
}

function drawButton(x: f32, y: f32, w: f32, h: f32, label: string, enabled: bool, bg: i32, fg: i32): void {
  const hovered = enabled && hitRect(x, y, w, h);
  setAlpha(enabled ? 1.0 : 0.42);
  fillRound(x, y, w, h, 20, hovered ? bg + 0x101010 : bg);
  strokeRound(x, y, w, h, 20, 1.5, enabled ? 0xffffff : 0x475569);
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_CENTER);
  text(label, x + w * 0.5, y + 25, 14, fg);
  setTextAlign(ALIGN_LEFT);
  setAlpha(1);
}

function drawLocalSeat(): void {
  // Local nameplate (bottom-left)
  const active = phase == PH_PLAYING && turn == localSeat;
  fillRound(42, 608, 224, 62, 12, 0x091a12);
  strokeRound(42, 608, 224, 62, 12, 1.5, active ? 0xfacc15 : 0x265c42);
  setFont(FONT_SANS);
  setTextMaxWidth(200);
  tReset();
  tName(localSeat, soloBots);
  tStr(" (Bạn)");
  tDraw(56, 633, 15, active ? 0xfef08a : 0xf8fafc);
  setTextMaxWidth(0);

  setFont(FONT_MONO);
  tReset();
  tStr("Điểm: ");
  tNum(SCORES[localSeat]);
  tStr("  •  ");
  tNum(myHandLen);
  tStr(" lá");
  tDraw(56, 656, 13, 0x86efac);

  if (PASSED[localSeat] != 0 && phase == PH_PLAYING) {
    fillRound(280, 626, 94, 28, 14, 0x7f1d1d);
    setFont(FONT_BOLD);
    setTextAlign(ALIGN_CENTER);
    text("BỎ LƯỢT", 327, 645, 12, 0xfecaca);
    setTextAlign(ALIGN_LEFT);
  }

  // Hand cards (hidden during initial riffle, appear gradually in deal half)
  let visibleCards = myHandLen;
  if (phase == PH_SHUFFLE) {
    if (shuffleMsLocal < 850) visibleCards = 0;
    else visibleCards = min(myHandLen, <i32>((shuffleMsLocal - 850) / (SHUFFLE_MS - 850) * <f32>myHandLen) + 1);
  }
  const sx = handStartX(myHandLen);
  for (let i = 0; i < visibleCards; i++) {
    const sel = SELECTED[i] != 0;
    const cx = sx + <f32>i * CARD_STEP;
    const cy = HAND_Y - (sel ? HAND_LIFT : 0);
    drawCardFace(cx, cy, CARD_W, CARD_H, <i32>MY_HAND[i], sel, false);
  }

  // Action buttons
  const selLen = collectSelected();
  drawComboBadge(selLen);

  let canPlay = false;
  if (phase == PH_PLAYING && turn == localSeat && selLen > 0) {
    const t = evalCombo(TMP_SEL, selLen);
    let has3S = !must3S;
    if (must3S) for (let i = 0; i < selLen; i++) if (<i32>TMP_SEL[i] == 0) has3S = true;
    canPlay = t != COMBO_INVALID && has3S && canBeat(tableType, tableLen, tableHigh, evalType, evalLen, evalHigh);
  }
  const canPass = phase == PH_PLAYING && turn == localSeat && tableLen > 0 && tableOwner != localSeat;
  const myTurn = phase == PH_PLAYING && turn == localSeat;

  drawButton(BTN_PLAY_X, BTN_Y, BTN_PLAY_W, BTN_H, "Đánh bài", canPlay, 0x15803d, 0xffffff);
  drawButton(BTN_PASS_X, BTN_Y, BTN_PASS_W, BTN_H, "Bỏ lượt", canPass, 0x991b1b, 0xffffff);
  drawButton(BTN_HINT_X, BTN_Y, BTN_HINT_W, BTN_H, "Gợi ý", myTurn, 0x1d4ed8, 0xffffff);
  drawButton(BTN_CLR_X, BTN_Y, BTN_CLR_W, BTN_H, "Bỏ chọn", selLen > 0 && phase == PH_PLAYING, 0x334155, 0xf8fafc);
}

function drawRoundOver(): void {
  setAlpha(0.74);
  fillRect(0, 0, W, H, 0x000000);
  setAlpha(1);

  fillRound(370, 150, 540, 430, 20, 0x0f172a);
  strokeRound(370, 150, 540, 430, 20, 2, 0xfacc15);

  setFont(FONT_BOLD);
  setTextAlign(ALIGN_CENTER);
  setGlow(16, 0xfacc15);
  tReset();
  if (toiTrangKind != TOI_NONE) {
    tStr("TỚI TRẮNG! ");
  } else {
    tStr("KẾT THÚC VÁN #");
    tNum(round + 1);
  }
  tDraw(640, 204, 28, 0xfef08a);
  setGlow(0, 0);

  setFont(FONT_SANS);
  tReset();
  tStr("Người thắng: ");
  tName(winner, soloBots);
  tDraw(640, 238, 17, 0x34d399);

  // Score table
  for (let s = 0; s < seatCount; s++) {
    const ry: f32 = 280 + <f32>s * 52;
    const isWin = s == winner;
    fillRound(406, ry, 468, 42, 10, isWin ? 0x064e3b : 0x1e293b);
    setTextAlign(ALIGN_LEFT);
    setFont(FONT_SANS);
    tReset();
    tName(s, soloBots);
    if (s == localSeat) tStr(" (Bạn)");
    tDraw(424, ry + 26, 15, isWin ? 0x6ee7b7 : 0xf8fafc);

    setTextAlign(ALIGN_RIGHT);
    setFont(FONT_MONO);
    tReset();
    if (!isWin && THOI[s] > 0) {
      tStr("Thối -");
      tNum(<i32>THOI[s]);
      tStr("  |  ");
    }
    tNum(SCORES[s]);
    tStr(" điểm");
    tDraw(856, ry + 26, 15, isWin ? 0xfde047 : 0xcbd5e1);
  }

  setTextAlign(ALIGN_LEFT);
  drawButton(REMATCH_X, REMATCH_Y, REMATCH_W, REMATCH_H, "Chơi ván mới", true, 0x15803d, 0xffffff);
}

export function viewRender(): void {
  drawTableBackground();
  setOrigin(shakeX, shakeY);

  // Header badge
  fillRound(46, 28, 184, 34, 17, 0x091a12);
  strokeRound(46, 28, 184, 34, 17, 1, 0x265c42);
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_CENTER);
  tReset();
  tStr("Ván #");
  tNum(round + 1);
  tStr(soloBots ? " • Solo Bot" : " • P2P");
  tDraw(138, 50, 13, 0x86efac);
  setTextAlign(ALIGN_LEFT);

  if (!hasState) {
    setFont(FONT_SANS);
    setTextAlign(ALIGN_CENTER);
    text("Đang đồng bộ bàn chơi...", 640, 360, 20, 0xe2e8f0);
    setTextAlign(ALIGN_LEFT);
    setOrigin(0, 0);
    return;
  }

  for (let s = 0; s < seatCount; s++) {
    if (s != localSeat) drawOpponentSeat(s);
  }
  drawTableCenter();
  drawLocalSeat();
  renderFx(soloBots);

  if (phase == PH_ROUND_OVER) drawRoundOver();
  setOrigin(0, 0);
}

// ---------- Debug getters ----------
export function viewDebugPhase(): i32 { return phase; }
export function viewDebugTurn(): i32 { return turn; }
export function viewDebugHandLen(): i32 { return myHandLen; }
export function viewDebugScore(s: i32): i32 { return s >= 0 && s < MAX_PLAYERS ? SCORES[s] : 0; }
export function viewDebugHasState(): bool { return hasState; }
export function viewDebugCount(s: i32): i32 { return s >= 0 && s < MAX_PLAYERS ? COUNTS[s] : 0; }
export function viewDebugTableLen(): i32 { return tableLen; }
export function viewDebugMyCard(i: i32): i32 { return i >= 0 && i < myHandLen ? <i32>MY_HAND[i] : -1; }
