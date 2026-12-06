// Local view: parses MSG_STATE from the dealer, renders the table, turns clicks into intents.
import { busPushIntent } from "./bus";
import { cardColor, cardCost, cardPts, cardsInit, isCard } from "./cards";
import {
  COL_BG, COL_DIM, COL_FELT, COL_GOLD, COL_GREEN, COL_PANEL, COL_RED, COL_TEXT, colorName, drawBonusChip,
  drawCard, drawCardBack, drawMiniCard, drawPatron, drawToken, gemColor, gemText, mix, shade,
} from "./draw";
import {
  BN_BIG, BN_FINAL, BN_OVER, BN_PATRON, BN_START, BN_WIN, BN_YOUR_TURN, fxBanner, fxBurst, fxConfetti,
  fxFirework, fxFlash, fxFlyCard, fxFlyPatron, fxFlyToken, fxHalo, fxOriginX, fxOriginY, fxPopup, fxRenderOverlay,
  fxRenderWorld, fxReset, fxRing, fxShake, fxSparkles, fxTitleGem, fxUpdate, POP_GOLD, POP_PASS, POP_POINTS,
  POP_TIMEOUT,
} from "./fx";
import {
  ALIGN_CENTER, ALIGN_LEFT, ALIGN_RIGHT, FONT_BOLD, FONT_SANS, fillEllipse, fillRect, fillRound, hostClear,
  netSendReliable, playSound, setAlpha, setFont, setGlow, setOrigin, setTextAlign, setTextMaxWidth,
  SND_BIG_CLEAR, SND_BOOM, SND_BUZZER, SND_CANCEL, SND_COIN, SND_DANGER, SND_FLIP, SND_GO, SND_HOLD,
  SND_LOCK, SND_LOSE, SND_MOVE, SND_PERFECT, SND_READY, SND_SHUFFLE, SND_TICK, SND_TURN, SND_WIN,
  strokeEllipse, strokeRound, tDraw, text, tNum, tReset, tStr,
} from "./host";
import { tName } from "./names";
import {
  COLORS, DECK_SLOT, DOUBLE_MIN, EV_BUY, EV_DISCARD, EV_FINAL, EV_OVER, EV_PASS, EV_PATRON, EV_RESERVE,
  EV_START, EV_TAKE, EV_TIMEOUT, GOLD, HELLO_MS, MARKET_SLOTS, MAX_PATRONS, MAX_PLAYERS, MAX_RESERVED,
  MAX_TOKENS, MSG_BUY, MSG_DISCARD, MSG_HELLO, MSG_PASS, MSG_REMATCH, MSG_RESERVE, MSG_STATE, MSG_TAKE,
  NO_CARD, NO_SEAT, OFF_BANK, OFF_DECK, OFF_EV_A, OFF_EV_ACTOR, OFF_EV_B, OFF_EV_C, OFF_EV_D, OFF_EV_SEQ,
  OFF_EV_TYPE, OFF_FINAL, OFF_GAME_NO, OFF_MARKET, OFF_PATRON_OWNER, OFF_PATRONS, OFF_PHASE, OFF_SEAT_BASE,
  OFF_SEATS, OFF_SOLO, OFF_TIMER, OFF_TURN, OFF_TURN_NO, OFF_WINNER, PH_DISCARD, PH_OVER, PH_PLAY,
  SB_BONUS, SB_CARDS, SB_PATRONS, SB_POINTS, SB_RES, SB_RES_N, SB_TOKENS, SEAT_BLOCK, SRC_RESERVED,
  STATE_LEN, TIERS, TOKEN_KINDS, WIN_POINTS,
} from "./shared";

const S: usize = memory.data(128); // current state
const P: usize = memory.data(128); // previous state (for diff effects)
const OUT: usize = memory.data(8);

let me: i32 = 0;
let players: i32 = 1;
let isLocalDealer: bool = false;
let hasState: bool = false;
let helloTimer: f32 = 0;
let time: f32 = 0;
let timerMs: f32 = 0;
let lastTickSec: i32 = -1;
let overT: f32 = 0;
let fireworkT: f32 = 0;
let turnPulse: f32 = 0;

let ptrX: f32 = -100;
let ptrY: f32 = -100;
let ptrDown: bool = false;
let prevMask: i32 = 0;

const SEL = new StaticArray<i32>(COLORS);
const SEL_NONE: i32 = 0;
const SEL_MARKET: i32 = 1;
const SEL_DECK: i32 = 2;
const SEL_RES: i32 = 3;
let selKind: i32 = SEL_NONE;
let selTier: i32 = 0;
let selSlot: i32 = 0;

const DISP_PTS = new StaticArray<f32>(MAX_PLAYERS);
const DEAL_T = new StaticArray<f32>(TIERS * MARKET_SLOTS);
const ORDER = new StaticArray<i32>(MAX_PLAYERS);

// Buttons
const ACT_NONE: i32 = 0;
const ACT_TAKE: i32 = 1;
const ACT_CLEAR: i32 = 2;
const ACT_BUY: i32 = 3;
const ACT_RESERVE: i32 = 4;
const ACT_PASS: i32 = 5;
let b1Show: bool = false;
let b1On: bool = false;
let b1Act: i32 = ACT_NONE;
let b1Label: string = "";
let b2Show: bool = false;
let b2On: bool = false;
let b2Act: i32 = ACT_NONE;
let b2Label: string = "";

// ---------- Layout ----------
const PAT_X: f32 = 14;
const PAT_Y0: f32 = 62;
const PAT_W: f32 = 118;
const PAT_H: f32 = 94;
const PAT_GAP: f32 = 104;
const DECK_X: f32 = 152;
const DECK_W: f32 = 100;
const CARD_X0: f32 = 264;
const CARD_W: f32 = 104;
const CARD_H: f32 = 140;
const CARD_GAP: f32 = 114;
const ROW_Y0: f32 = 60;
const ROW_GAP: f32 = 150;
const BANK_X: f32 = 768;
const BANK_Y0: f32 = 98;
const BANK_GAP: f32 = 68;
const BANK_R: f32 = 28;
const RES_Y: f32 = 524;
const BTN_X: f32 = 612;
const BTN_W: f32 = 196;
const BTN_H: f32 = 54;
const BTN1_Y: f32 = 526;
const BTN2_Y: f32 = 590;
const PANEL_X: f32 = 826;
const PANEL_W: f32 = 442;
const PANEL_Y0: f32 = 56;
const PANEL_H: f32 = 156;
const PANEL_GAP: f32 = 164;
const OVER_BTN_X: f32 = 510;
const OVER_BTN_Y: f32 = 548;
const OVER_BTN_W: f32 = 260;
const OVER_BTN_H: f32 = 58;

function rowY(t: i32): f32 {
  const r = 2 - t;
  return ROW_Y0 + <f32>r * ROW_GAP;
}
function cardX(s: i32): f32 { return CARD_X0 + <f32>s * CARD_GAP; }
function bankY(c: i32): f32 { return BANK_Y0 + <f32>c * BANK_GAP; }
function resX(i: i32): f32 { return CARD_X0 + <f32>i * CARD_GAP; }
function panelY(p: i32): f32 { return PANEL_Y0 + <f32>p * PANEL_GAP; }
function panelTokX(c: i32): f32 { return PANEL_X + 30 + <f32>c * 44; }
function panelTokY(p: i32): f32 { return panelY(p) + 84; }
function panelBonusX(c: i32): f32 { return PANEL_X + 14 + <f32>c * 44; }
function panelBonusY(p: i32): f32 { return panelY(p) + 110; }
function panelResX(i: i32): f32 { return PANEL_X + 292 + <f32>i * 46; }
function panelResY(p: i32): f32 { return panelY(p) + 66; }
function patronY(i: i32): f32 { return PAT_Y0 + <f32>i * PAT_GAP; }

function inRect(x: f32, y: f32, rx: f32, ry: f32, w: f32, h: f32): bool {
  return x >= rx && x <= rx + w && y >= ry && y <= ry + h;
}

// ---------- State accessors ----------
function sb(off: i32): i32 { return <i32>load<u8>(S + <usize>off); }
function pb(off: i32): i32 { return <i32>load<u8>(P + <usize>off); }
function seatOff(p: i32): i32 { return OFF_SEAT_BASE + p * SEAT_BLOCK; }
function vSeats(): i32 { return sb(OFF_SEATS); }
function vPhase(): i32 { return sb(OFF_PHASE); }
function vTurn(): i32 { return sb(OFF_TURN); }
function vSolo(): bool { return sb(OFF_SOLO) != 0; }
function vBank(c: i32): i32 { return sb(OFF_BANK + c); }
function vMarket(t: i32, s: i32): i32 { return sb(OFF_MARKET + t * MARKET_SLOTS + s); }
function vDeck(t: i32): i32 { return sb(OFF_DECK + t); }
function vPatron(i: i32): i32 { return sb(OFF_PATRONS + i); }
function vPatronOwner(i: i32): i32 { return sb(OFF_PATRON_OWNER + i); }
function vTok(p: i32, c: i32): i32 { return sb(seatOff(p) + SB_TOKENS + c); }
function pTok(p: i32, c: i32): i32 { return pb(seatOff(p) + SB_TOKENS + c); }
function vBonus(p: i32, c: i32): i32 { return sb(seatOff(p) + SB_BONUS + c); }
function vPoints(p: i32): i32 { return sb(seatOff(p) + SB_POINTS); }
function vCards(p: i32): i32 { return sb(seatOff(p) + SB_CARDS); }
function vResN(p: i32): i32 { return sb(seatOff(p) + SB_RES_N); }
function vRes(p: i32, i: i32): i32 { return sb(seatOff(p) + SB_RES + i); }
function vPatN(p: i32): i32 { return sb(seatOff(p) + SB_PATRONS); }
function vTurnNo(): i32 { return <i32>load<u16>(S + <usize>OFF_TURN_NO); }
function pTurnNo(): i32 { return <i32>load<u16>(P + <usize>OFF_TURN_NO); }

function vTokTotal(p: i32): i32 {
  let n = 0;
  for (let c = 0; c < TOKEN_KINDS; c++) n += vTok(p, c);
  return n;
}

function vShort(p: i32, card: i32): i32 {
  let miss = 0;
  for (let c = 0; c < COLORS; c++) {
    const need = cardCost(card, c) - vBonus(p, c);
    if (need > vTok(p, c)) miss += need - vTok(p, c);
  }
  return miss;
}

function vCanAfford(p: i32, card: i32): bool {
  return isCard(card) && vShort(p, card) <= vTok(p, GOLD);
}

function vHasLegal(p: i32): bool {
  for (let c = 0; c < COLORS; c++) if (vBank(c) > 0) return true;
  if (vResN(p) < MAX_RESERVED) {
    for (let t = 0; t < TIERS; t++) {
      if (vDeck(t) > 0) return true;
      for (let s = 0; s < MARKET_SLOTS; s++) if (vMarket(t, s) != NO_CARD) return true;
    }
  }
  for (let t = 0; t < TIERS; t++) for (let s = 0; s < MARKET_SLOTS; s++) if (vCanAfford(p, vMarket(t, s))) return true;
  for (let i = 0; i < vResN(p); i++) if (vCanAfford(p, vRes(p, i))) return true;
  return false;
}

function myTurn(): bool {
  return hasState && vTurn() == me && vPhase() != PH_OVER;
}

function myTurnPlay(): bool {
  return myTurn() && vPhase() == PH_PLAY;
}

// ---------- Selection ----------
function selTotal(): i32 {
  let n = 0;
  for (let c = 0; c < COLORS; c++) n += SEL[c];
  return n;
}

function selDouble(): i32 {
  for (let c = 0; c < COLORS; c++) if (SEL[c] == 2) return c;
  return -1;
}

function clearSel(): void {
  for (let c = 0; c < COLORS; c++) SEL[c] = 0;
  selKind = SEL_NONE;
}

function selValid(): bool {
  const n = selTotal();
  if (n == 0) return false;
  const d = selDouble();
  if (d >= 0) return n == 2 && vBank(d) >= DOUBLE_MIN;
  if (n > 3) return false;
  for (let c = 0; c < COLORS; c++) if (SEL[c] > 0 && vBank(c) < SEL[c]) return false;
  return true;
}

function toggleGem(c: i32): void {
  const bank = vBank(c);
  selKind = SEL_NONE;
  if (SEL[c] == 0) {
    if (bank <= 0) {
      playSound(SND_BUZZER, 0);
      return;
    }
    if (selDouble() >= 0) {
      clearSel();
      SEL[c] = 1;
    } else if (selTotal() >= 3) {
      playSound(SND_BUZZER, 0);
      return;
    } else {
      SEL[c] = 1;
    }
  } else if (SEL[c] == 1) {
    if (selTotal() == 1 && bank >= DOUBLE_MIN) SEL[c] = 2;
    else SEL[c] = 0;
  } else {
    SEL[c] = 0;
  }
  playSound(SND_MOVE, 0);
}

function selectedCard(): i32 {
  if (selKind == SEL_MARKET) return vMarket(selTier, selSlot);
  if (selKind == SEL_RES) return vRes(me, selSlot);
  return NO_CARD;
}

// ---------- Sending ----------
function send(len: i32): void {
  if (isLocalDealer) busPushIntent(OUT, len);
  else netSendReliable(0, OUT, len);
}

function out(i: i32, v: i32): void {
  store<u8>(OUT + <usize>i, <u8>v);
}

function sendTake(): void {
  const d = selDouble();
  out(0, MSG_TAKE);
  if (d >= 0) {
    out(1, 2);
    out(2, d);
    out(3, d);
    out(4, 0);
  } else {
    let n = 0;
    out(2, 0);
    out(3, 0);
    out(4, 0);
    for (let c = 0; c < COLORS; c++) {
      if (SEL[c] > 0 && n < 3) {
        out(2 + n, c);
        n++;
      }
    }
    out(1, n);
  }
  send(5);
}

function doAction(act: i32): void {
  if (act == ACT_CLEAR) {
    clearSel();
    playSound(SND_CANCEL, 0);
    return;
  }
  if (!myTurnPlay()) return;
  if (act == ACT_TAKE) {
    if (!selValid()) {
      playSound(SND_BUZZER, 0);
      return;
    }
    sendTake();
  } else if (act == ACT_BUY) {
    out(0, MSG_BUY);
    if (selKind == SEL_MARKET) {
      out(1, selTier);
      out(2, selSlot);
    } else if (selKind == SEL_RES) {
      out(1, SRC_RESERVED);
      out(2, selSlot);
    } else {
      return;
    }
    send(3);
  } else if (act == ACT_RESERVE) {
    out(0, MSG_RESERVE);
    out(1, selTier);
    if (selKind == SEL_MARKET) out(2, selSlot);
    else if (selKind == SEL_DECK) out(2, DECK_SLOT);
    else return;
    send(3);
  } else if (act == ACT_PASS) {
    out(0, MSG_PASS);
    send(1);
  } else {
    return;
  }
  clearSel();
}

function sendDiscard(c: i32): void {
  if (vTok(me, c) <= 0) {
    playSound(SND_BUZZER, 0);
    return;
  }
  out(0, MSG_DISCARD);
  out(1, c);
  send(2);
}

function sendRematch(): void {
  out(0, MSG_REMATCH);
  send(1);
  playSound(SND_READY, 0);
}

function computeButtons(): void {
  b1Show = false;
  b2Show = false;
  b1On = false;
  b2On = false;
  b1Act = ACT_NONE;
  b2Act = ACT_NONE;
  if (!myTurnPlay()) return;
  if (selTotal() > 0) {
    b1Show = true;
    b1Label = "Lấy ngọc";
    b1On = selValid();
    b1Act = ACT_TAKE;
    b2Show = true;
    b2Label = "Huỷ chọn";
    b2On = true;
    b2Act = ACT_CLEAR;
    return;
  }
  if (selKind == SEL_MARKET) {
    const card = selectedCard();
    b1Show = true;
    b1Label = "Mua thẻ";
    b1On = vCanAfford(me, card);
    b1Act = ACT_BUY;
    b2Show = true;
    b2Label = vBank(GOLD) > 0 ? "Giữ thẻ (+1 Vàng)" : "Giữ thẻ";
    b2On = vResN(me) < MAX_RESERVED && card != NO_CARD;
    b2Act = ACT_RESERVE;
    return;
  }
  if (selKind == SEL_DECK) {
    b1Show = true;
    b1Label = "Giữ úp 1 thẻ";
    b1On = vResN(me) < MAX_RESERVED && vDeck(selTier) > 0;
    b1Act = ACT_RESERVE;
    b2Show = true;
    b2Label = "Huỷ";
    b2On = true;
    b2Act = ACT_CLEAR;
    return;
  }
  if (selKind == SEL_RES) {
    b1Show = true;
    b1Label = "Mua thẻ đang giữ";
    b1On = vCanAfford(me, selectedCard());
    b1Act = ACT_BUY;
    b2Show = true;
    b2Label = "Huỷ";
    b2On = true;
    b2Act = ACT_CLEAR;
    return;
  }
  if (!vHasLegal(me)) {
    b1Show = true;
    b1Label = "Bỏ lượt";
    b1On = true;
    b1Act = ACT_PASS;
  }
}

// ---------- Init / network ----------
export function viewInit(local: i32, count: i32): void {
  cardsInit();
  me = local;
  players = count;
  isLocalDealer = local == 0;
  hasState = false;
  helloTimer = 0;
  time = 0;
  clearSel();
  for (let p = 0; p < MAX_PLAYERS; p++) DISP_PTS[p] = 0;
  for (let i = 0; i < TIERS * MARKET_SLOTS; i++) DEAL_T[i] = 1;
  memory.fill(S, 0, 128);
  memory.fill(P, 0, 128);
  fxReset();
  if (!isLocalDealer) sendHello();
}

function sendHello(): void {
  out(0, MSG_HELLO);
  netSendReliable(0, OUT, 1);
}

export function viewOnState(ptr: usize, len: i32): void {
  if (len != STATE_LEN || <i32>load<u8>(ptr) != MSG_STATE) return;
  const seats = <i32>load<u8>(ptr + <usize>OFF_SEATS);
  const turn = <i32>load<u8>(ptr + <usize>OFF_TURN);
  const phase = <i32>load<u8>(ptr + <usize>OFF_PHASE);
  if (seats < 2 || seats > MAX_PLAYERS || turn >= seats || phase > PH_OVER || me >= seats) return;
  const first = !hasState;
  memory.copy(P, S, <usize>STATE_LEN);
  memory.copy(S, ptr, <usize>STATE_LEN);
  hasState = true;
  timerMs = <f32>sb(OFF_TIMER) * 1000.0;
  lastTickSec = -1;
  if (first) {
    memory.copy(P, S, <usize>STATE_LEN);
    for (let p = 0; p < MAX_PLAYERS; p++) DISP_PTS[p] = <f32>vPoints(p);
    if (sb(OFF_EV_TYPE) == EV_START) onEvent();
    else if (vPhase() == PH_OVER) overT = 5000;
    onTurnStart();
    return;
  }
  const newGame = sb(OFF_GAME_NO) != pb(OFF_GAME_NO);
  if (!newGame) {
    for (let i = 0; i < TIERS * MARKET_SLOTS; i++) {
      const now = sb(OFF_MARKET + i);
      if (now != pb(OFF_MARKET + i) && now != NO_CARD) DEAL_T[i] = -0.6;
    }
  }
  if (sb(OFF_EV_SEQ) != pb(OFF_EV_SEQ)) onEvent();
  if (vTurnNo() != pTurnNo() || newGame) {
    clearSel();
    onTurnStart();
  } else if (vPhase() == PH_DISCARD && pb(OFF_PHASE) != PH_DISCARD && vTurn() == me) {
    playSound(SND_HOLD, 0);
  }
}

function onTurnStart(): void {
  if (vPhase() != PH_PLAY || vTurn() != me) return;
  turnPulse = 1;
  playSound(SND_TURN, 0);
  if (!vSolo()) fxBanner(BN_YOUR_TURN, COL_GOLD, 1000, -1, false);
}

function cardCX(t: i32, s: i32): f32 { return cardX(s) + CARD_W * 0.5; }
function cardCY(t: i32): f32 { return rowY(t) + CARD_H * 0.5; }

function onEvent(): void {
  const type = sb(OFF_EV_TYPE);
  const actor = sb(OFF_EV_ACTOR);
  const a = sb(OFF_EV_A);
  const b = sb(OFF_EV_B);
  const c = sb(OFF_EV_C);
  const d = sb(OFF_EV_D);
  const solo = vSolo();
  if (actor >= MAX_PLAYERS && type != EV_START) return;
  const py = panelY(actor);
  if (type == EV_START) {
    fxReset();
    overT = 0;
    for (let p = 0; p < MAX_PLAYERS; p++) DISP_PTS[p] = 0;
    for (let i = 0; i < TIERS * MARKET_SLOTS; i++) DEAL_T[i] = -<f32>i * 0.12;
    fxBanner(BN_START, COL_GOLD, 1700, -1, solo);
    playSound(SND_SHUFFLE, 0);
    playSound(SND_GO, 0);
  } else if (type == EV_TAKE) {
    let k = 0;
    if (a < COLORS) { fxFlyToken(a, BANK_X, bankY(a), panelTokX(a), panelTokY(actor), 0); k++; }
    if (b < COLORS) { fxFlyToken(b, BANK_X, bankY(b), panelTokX(b), panelTokY(actor), 90 * <f32>k); k++; }
    if (c < COLORS) { fxFlyToken(c, BANK_X, bankY(c), panelTokX(c), panelTokY(actor), 90 * <f32>k); k++; }
    playSound(SND_COIN, max(1, d));
  } else if (type == EV_RESERVE) {
    const ri = max(0, vResN(actor) - 1);
    const tx = actor == me ? resX(ri) + CARD_W * 0.5 : panelResX(ri) + 19;
    const ty = actor == me ? RES_Y + CARD_H * 0.5 : panelResY(actor) + 26;
    const tw: f32 = actor == me ? CARD_W : 38;
    const sx: f32 = c == DECK_SLOT ? DECK_X + DECK_W * 0.5 : cardCX(b, c);
    fxFlyCard(a, sx, cardCY(b), CARD_W, tx, ty, tw, 0);
    playSound(SND_FLIP, 0);
    if (d != 0) {
      fxFlyToken(GOLD, BANK_X, bankY(GOLD), panelTokX(GOLD), panelTokY(actor), 200);
      fxPopup(POP_GOLD, 0, panelTokX(GOLD), panelTokY(actor) - 20, COL_GOLD, 600);
      playSound(SND_COIN, 1);
    }
  } else if (type == EV_BUY) {
    let sx: f32;
    let sy: f32;
    let sw: f32 = CARD_W;
    if (b == SRC_RESERVED) {
      if (actor == me) {
        sx = resX(c) + CARD_W * 0.5;
        sy = RES_Y + CARD_H * 0.5;
      } else {
        sx = panelResX(c) + 19;
        sy = panelResY(actor) + 26;
        sw = 38;
      }
    } else {
      sx = cardCX(b, c);
      sy = cardCY(b);
    }
    const col = cardColor(a);
    const tx: f32 = panelBonusX(col) + 17;
    const ty: f32 = panelBonusY(actor) + 15;
    fxFlyCard(a, sx, sy, sw, tx, ty, 30, 0);
    // Payment flows back to the bank
    let k = 0;
    for (let cc = 0; cc < TOKEN_KINDS; cc++) {
      const paid = min(4, pTok(actor, cc) - vTok(actor, cc));
      for (let j = 0; j < paid; j++) {
        fxFlyToken(cc, panelTokX(cc), panelTokY(actor), BANK_X, bankY(cc), 60 * <f32>k);
        k++;
      }
    }
    if (d > 0) fxPopup(POP_POINTS, d, PANEL_X + 380, py + 40, COL_GOLD, 650);
    if (d >= 3) {
      fxShake(<f32>d * 2.0);
      fxFlash(gemColor(col), 0.6);
      fxRing(tx, ty, gemColor(col), 120);
      playSound(SND_BIG_CLEAR, d);
      if (d >= 4) {
        fxBanner(BN_BIG, gemColor(col), 1500, actor, solo);
        playSound(SND_BOOM, 0);
      }
    } else {
      playSound(SND_LOCK, 0);
    }
  } else if (type == EV_PATRON) {
    fxFlyPatron(a, PAT_X + PAT_W * 0.5, patronY(b) + PAT_H * 0.5, PANEL_X + 221, py + 78);
    fxBanner(BN_PATRON, COL_GOLD, 2300, actor, solo);
    fxConfetti(70);
    fxShake(6);
    fxFlash(COL_GOLD, 0.5);
    fxPopup(POP_POINTS, 3, PANEL_X + 380, py + 40, COL_GOLD, 1200);
    playSound(SND_PERFECT, 0);
  } else if (type == EV_DISCARD) {
    if (a < TOKEN_KINDS) fxFlyToken(a, panelTokX(a), panelTokY(actor), BANK_X, bankY(a), 0);
    playSound(SND_CANCEL, 0);
  } else if (type == EV_PASS) {
    fxPopup(POP_PASS, 0, PANEL_X + 221, py + 60, COL_DIM, 0);
    playSound(SND_CANCEL, 0);
  } else if (type == EV_FINAL) {
    fxBanner(BN_FINAL, COL_RED, 2600, actor, solo);
    fxShake(10);
    fxFlash(COL_RED, 0.7);
    playSound(SND_DANGER, 0);
  } else if (type == EV_OVER) {
    overT = 0;
    fireworkT = 0;
    if (actor == me) {
      fxBanner(BN_WIN, COL_GOLD, 2600, -1, solo);
      fxConfetti(150);
      fxFirework(400, 260);
      fxFirework(880, 220);
      playSound(SND_WIN, 0);
    } else {
      fxBanner(BN_OVER, 0x8fa8ff, 2600, actor, solo);
      playSound(SND_LOSE, 0);
    }
  } else if (type == EV_TIMEOUT) {
    fxPopup(POP_TIMEOUT, 0, PANEL_X + 221, py + 60, COL_RED, 0);
    playSound(SND_BUZZER, 0);
  }
}

// ---------- Input ----------
function bankHit(x: f32, y: f32): i32 {
  for (let c = 0; c < TOKEN_KINDS; c++) {
    const dx = x - BANK_X;
    const dy = y - bankY(c);
    if (dx * dx + dy * dy <= (BANK_R + 6) * (BANK_R + 6)) return c;
  }
  return -1;
}

function panelTokHit(x: f32, y: f32): i32 {
  const cy = panelTokY(me);
  for (let c = 0; c < TOKEN_KINDS; c++) {
    const dx = x - panelTokX(c);
    const dy = y - cy;
    if (dx * dx + dy * dy <= 20 * 20) return c;
  }
  return -1;
}

function overlayVisible(): bool {
  return hasState && vPhase() == PH_OVER && overT > 1400;
}

function click(x: f32, y: f32): void {
  if (!hasState) return;
  if (vPhase() == PH_OVER) {
    if (overlayVisible() && inRect(x, y, OVER_BTN_X, OVER_BTN_Y, OVER_BTN_W, OVER_BTN_H)) sendRematch();
    return;
  }
  if (vTurn() != me) return;
  if (vPhase() == PH_DISCARD) {
    let c = bankHit(x, y);
    if (c < 0) c = panelTokHit(x, y);
    if (c >= 0) sendDiscard(c);
    return;
  }
  computeButtons();
  if (b1Show && inRect(x, y, BTN_X, BTN1_Y, BTN_W, BTN_H)) {
    if (b1On) doAction(b1Act);
    else playSound(SND_BUZZER, 0);
    return;
  }
  if (b2Show && inRect(x, y, BTN_X, BTN2_Y, BTN_W, BTN_H)) {
    if (b2On) doAction(b2Act);
    else playSound(SND_BUZZER, 0);
    return;
  }
  const c = bankHit(x, y);
  if (c >= 0) {
    if (c == GOLD) playSound(SND_BUZZER, 0);
    else toggleGem(c);
    return;
  }
  for (let t = 0; t < TIERS; t++) {
    for (let s = 0; s < MARKET_SLOTS; s++) {
      if (!inRect(x, y, cardX(s), rowY(t), CARD_W, CARD_H)) continue;
      if (vMarket(t, s) == NO_CARD) return;
      if (selKind == SEL_MARKET && selTier == t && selSlot == s) {
        clearSel();
      } else {
        clearSel();
        selKind = SEL_MARKET;
        selTier = t;
        selSlot = s;
      }
      playSound(SND_MOVE, 0);
      return;
    }
    if (inRect(x, y, DECK_X, rowY(t), DECK_W, CARD_H)) {
      if (vDeck(t) <= 0) return;
      clearSel();
      selKind = SEL_DECK;
      selTier = t;
      playSound(SND_MOVE, 0);
      return;
    }
  }
  for (let i = 0; i < vResN(me); i++) {
    if (inRect(x, y, resX(i), RES_Y, CARD_W, CARD_H)) {
      clearSel();
      selKind = SEL_RES;
      selSlot = i;
      playSound(SND_MOVE, 0);
      return;
    }
  }
}

export function viewPointer(x: f32, y: f32, buttons: i32): void {
  ptrX = x;
  ptrY = y;
  const down = (buttons & 1) != 0;
  if (down && !ptrDown) click(x, y);
  ptrDown = down;
}

export function viewInput(mask: i32): void {
  const edge = mask & ~prevMask;
  prevMask = mask;
  if (!hasState || edge == 0) return;
  if (vPhase() == PH_OVER) {
    if ((edge & 16) != 0 && overlayVisible()) sendRematch();
    return;
  }
  if (!myTurnPlay()) return;
  computeButtons();
  if ((edge & 16) != 0 && b1Show && b1On) doAction(b1Act);
  else if ((edge & (32 | 64)) != 0) {
    if (b2Show && b2On && b2Act == ACT_CLEAR) doAction(ACT_CLEAR);
    else if (selKind != SEL_NONE || selTotal() > 0) doAction(ACT_CLEAR);
  }
}

// ---------- Update ----------
export function viewUpdate(dt: f32): void {
  time += dt;
  fxUpdate(dt);
  if (!hasState) {
    if (!isLocalDealer) {
      helloTimer += dt;
      if (helloTimer >= HELLO_MS) {
        helloTimer = 0;
        sendHello();
      }
    }
    return;
  }
  for (let i = 0; i < TIERS * MARKET_SLOTS; i++) {
    if (DEAL_T[i] < 1) DEAL_T[i] = Mathf.min(1, DEAL_T[i] + dt / 420.0);
  }
  for (let p = 0; p < MAX_PLAYERS; p++) {
    const target = <f32>vPoints(p);
    const d = target - DISP_PTS[p];
    if (Mathf.abs(d) < 0.02) DISP_PTS[p] = target;
    else DISP_PTS[p] += d * Mathf.min(1, dt * 0.006);
  }
  turnPulse = Mathf.max(0, turnPulse - dt / 1200.0);
  if (timerMs > 0 && vPhase() != PH_OVER) {
    timerMs = Mathf.max(0, timerMs - dt);
    const sec = <i32>Mathf.ceil(timerMs / 1000.0);
    if (vTurn() == me && sec <= 5 && sec > 0 && sec != lastTickSec) {
      lastTickSec = sec;
      playSound(SND_TICK, 0);
    }
  }
  if (vPhase() == PH_OVER) {
    overT += dt;
    if (vWinnerIsMe() && overT < 5000) {
      fireworkT += dt;
      if (fireworkT >= 650) {
        fireworkT = 0;
        const k: f32 = <f32>((<i32>(overT / 650.0)) % 5);
        fxFirework(220 + k * 210, 140 + (k % 2) * 90);
      }
    }
  }
}

function vWinnerIsMe(): bool {
  return sb(OFF_WINNER) == me;
}

// ---------- Render ----------
function drawButton(x: f32, y: f32, w: f32, h: f32, label: string, on: bool, primary: bool): void {
  const hover = inRect(ptrX, ptrY, x, y, w, h);
  let bg = primary ? COL_GOLD : 0x3b3460;
  let fg = primary ? 0x2a1a00 : COL_TEXT;
  if (!on) {
    bg = 0x26223a;
    fg = 0x6d6589;
  } else if (hover) {
    bg = shade(bg, 1.15);
  }
  fillRound(x, y + 4, w, h, 14, 0x07060c);
  if (on && primary) setGlow(hover ? 22 : 12, COL_GOLD);
  fillRound(x, y, w, h, 14, bg);
  setGlow(0, 0);
  setAlpha(on ? 0.25 : 0.08);
  fillRound(x + 4, y + 3, w - 8, h * 0.42, 10, 0xffffff);
  setAlpha(1);
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_CENTER);
  setTextMaxWidth(w - 16);
  text(label, x + w * 0.5, y + h * 0.5 + 7, 20, fg);
  setTextMaxWidth(0);
}

function renderBackground(): void {
  hostClear(COL_BG);
  setAlpha(0.18);
  fillEllipse(460, 330, 560, 380, 0x2c2260);
  fillEllipse(1080, 520, 420, 320, 0x4a1d48);
  setAlpha(1);
  // Slowly drifting glitter
  for (let i = 0; i < 24; i++) {
    const fi = <f32>i;
    const x: f32 = (fi * 137.0 + time * 0.01 * (1 + fi % 3)) % 1280.0;
    const y: f32 = (fi * 89.0 + Mathf.sin(time * 0.0007 + fi) * 30 + 720) % 720.0;
    setAlpha(0.12 + 0.12 * Mathf.sin(time * 0.002 + fi));
    fillEllipse(x, y, 1.6, 1.6, gemColor(i % 6));
  }
  setAlpha(1);
  fillRound(142, 52, 678, 662, 18, COL_FELT);
  setAlpha(0.5);
  strokeRound(142, 52, 678, 662, 18, 1.5, 0x3a3260);
  setAlpha(1);
}

function renderTopBar(): void {
  fillRect(0, 0, 1280, 48, 0x0b0914);
  setAlpha(0.6);
  fillRect(0, 47, 1280, 1, COL_GOLD);
  setAlpha(1);
  fxTitleGem(28, 24, 13, time);
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_LEFT);
  setGlow(8, 0x8a5cff);
  text("THƯƠNG HỘI ĐÁ QUÝ", 50, 32, 22, 0xfff1c8);
  setGlow(0, 0);
  if (!hasState) return;
  // Status
  setTextAlign(ALIGN_CENTER);
  setFont(FONT_BOLD);
  tReset();
  let col = COL_TEXT;
  if (vPhase() == PH_OVER) {
    tStr("Ván đấu đã kết thúc");
  } else if (vTurn() == me) {
    if (vPhase() == PH_DISCARD) {
      tStr("Bạn giữ quá 10 viên — hãy trả bớt ngọc");
      col = COL_RED;
    } else {
      tStr("★ LƯỢT CỦA BẠN ★");
      col = mix(COL_GOLD, 0xffffff, 0.5 + 0.5 * Mathf.sin(time * 0.006));
    }
  } else {
    tStr("Lượt của ");
    tName(vTurn(), vSolo());
    const dots = (<i32>(time / 400.0)) % 4;
    for (let i = 0; i < dots; i++) tStr(".");
    col = 0xc9c0e8;
  }
  tDraw(560, 32, 20, col);
  // Right side: goal, final round, timer
  setTextAlign(ALIGN_RIGHT);
  setFont(FONT_SANS);
  tReset();
  tStr("Mục tiêu: ");
  tNum(WIN_POINTS);
  tStr(" ★");
  tDraw(1262, 31, 16, COL_DIM);
  if (sb(OFF_FINAL) != 0 && vPhase() != PH_OVER) {
    const p: f32 = 0.5 + 0.5 * Mathf.sin(time * 0.008);
    setGlow(10 + 8 * p, COL_RED);
    fillRound(944, 10, 130, 28, 14, mix(0x8a1020, COL_RED, p));
    setGlow(0, 0);
    setTextAlign(ALIGN_CENTER);
    setFont(FONT_BOLD);
    text("VÒNG CUỐI", 1009, 30, 16, 0xffffff);
  }
  if (timerMs > 0 && vPhase() != PH_OVER) {
    const sec = <i32>Mathf.ceil(timerMs / 1000.0);
    setTextAlign(ALIGN_RIGHT);
    setFont(FONT_BOLD);
    tReset();
    tStr("⏱ ");
    tNum(sec);
    tStr("s");
    tDraw(930, 32, 20, sec <= 10 ? COL_RED : COL_TEXT);
  }
}

function renderPatrons(): void {
  for (let i = 0; i < MAX_PATRONS; i++) {
    const id = vPatron(i);
    if (id == NO_CARD) continue;
    const owner = vPatronOwner(i);
    const y = patronY(i);
    const bob: f32 = owner == NO_SEAT ? Mathf.sin(time * 0.002 + <f32>i) * 2 : 0;
    drawPatron(id, PAT_X, y + bob, PAT_W, PAT_H, owner != NO_SEAT);
    if (owner != NO_SEAT && owner < MAX_PLAYERS) {
      setFont(FONT_BOLD);
      setTextAlign(ALIGN_CENTER);
      setTextMaxWidth(PAT_W - 10);
      tReset();
      tStr("✓ ");
      tName(owner, vSolo());
      tDraw(PAT_X + PAT_W * 0.5, y + PAT_H * 0.55, 14, COL_GOLD);
      setTextMaxWidth(0);
    }
  }
}

function renderMarket(): void {
  const mine = myTurnPlay();
  for (let t = TIERS - 1; t >= 0; t--) {
    const y = rowY(t);
    // Deck
    const dn = vDeck(t);
    if (dn > 0) {
      if (selKind == SEL_DECK && selTier == t) fxHalo(DECK_X, y, DECK_W, CARD_H, COL_GOLD, time);
      drawCardBack(t, DECK_X, y + 4, DECK_W, CARD_H - 4);
      drawCardBack(t, DECK_X, y, DECK_W, CARD_H - 4);
      setFont(FONT_BOLD);
      setTextAlign(ALIGN_CENTER);
      tReset();
      tNum(dn);
      tDraw(DECK_X + DECK_W * 0.5, y + CARD_H - 14, 16, 0xffffff);
    } else {
      setAlpha(0.3);
      strokeRound(DECK_X, y, DECK_W, CARD_H - 4, 10, 1.5, COL_DIM);
      setAlpha(1);
    }
    for (let s = 0; s < MARKET_SLOTS; s++) {
      const id = vMarket(t, s);
      const x = cardX(s);
      if (id == NO_CARD) {
        setAlpha(0.25);
        strokeRound(x, y, CARD_W, CARD_H, 10, 1.5, COL_DIM);
        setAlpha(1);
        continue;
      }
      const k = DEAL_T[t * MARKET_SLOTS + s];
      if (k < 0) continue;
      if (k < 1) {
        const e: f32 = 1 - (1 - k) * (1 - k);
        const dx: f32 = DECK_X + (x - DECK_X) * e;
        const sc: f32 = 0.6 + 0.4 * e;
        setAlpha(Mathf.min(1, k * 2));
        drawCard(id, dx + CARD_W * (1 - sc) * 0.5, y + CARD_H * (1 - sc) * 0.5, CARD_W * sc, CARD_H * sc);
        setAlpha(1);
        continue;
      }
      const hover = mine && inRect(ptrX, ptrY, x, y, CARD_W, CARD_H);
      const sel = selKind == SEL_MARKET && selTier == t && selSlot == s;
      const lift: f32 = sel ? 6 : (hover ? 3 : 0);
      if (sel) fxHalo(x, y - lift, CARD_W, CARD_H, COL_GOLD, time);
      else if (mine && vCanAfford(me, id)) fxHalo(x, y - lift, CARD_W, CARD_H, COL_GREEN, time);
      drawCard(id, x, y - lift, CARD_W, CARD_H);
      if (mine && vCanAfford(me, id)) {
        fillRound(x + CARD_W - 40, y - lift + CARD_H - 22, 34, 16, 8, COL_GREEN);
        setFont(FONT_BOLD);
        setTextAlign(ALIGN_CENTER);
        text("MUA", x + CARD_W - 23, y - lift + CARD_H - 9, 11, 0x06280f);
      }
    }
  }
}

function renderBank(): void {
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_CENTER);
  text("KHO NGỌC", BANK_X, 60, 12, COL_DIM);
  const mine = myTurnPlay();
  const discard = myTurn() && vPhase() == PH_DISCARD;
  for (let c = 0; c < TOKEN_KINDS; c++) {
    const n = vBank(c);
    const y = bankY(c);
    const sel = c < COLORS ? SEL[c] : 0;
    const hover = (mine || discard) && inRect(ptrX, ptrY, BANK_X - BANK_R, y - BANK_R, BANK_R * 2, BANK_R * 2);
    const lift: f32 = sel > 0 ? 5 : (hover ? 2 : 0);
    if (sel > 0) {
      const p: f32 = 0.5 + 0.5 * Mathf.sin(time * 0.01);
      setGlow(16 + 10 * p, gemColor(c));
      strokeEllipse(BANK_X, y - lift, BANK_R + 6, BANK_R + 6, 3, 0xffffff);
      setGlow(0, 0);
    }
    if (discard && vTok(me, c) > 0) {
      const p: f32 = 0.5 + 0.5 * Mathf.sin(time * 0.012);
      setAlpha(0.5 + 0.5 * p);
      strokeEllipse(BANK_X, y, BANK_R + 6, BANK_R + 6, 3, COL_RED);
      setAlpha(1);
    }
    if (n == 0) setAlpha(0.3);
    drawToken(BANK_X, y - lift, BANK_R, c, n, true);
    setAlpha(1);
    if (sel > 0) {
      fillRound(BANK_X - 44, y - lift - 10, 22, 20, 8, 0xffffff);
      setFont(FONT_BOLD);
      setTextAlign(ALIGN_CENTER);
      tReset();
      tStr("+");
      tNum(sel);
      tDraw(BANK_X - 33, y - lift + 5, 13, 0x1a1428);
    }
  }
}

function renderReserved(): void {
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_CENTER);
  text("THẺ ĐANG GIỮ", DECK_X + DECK_W * 0.5, RES_Y + 60, 13, COL_DIM);
  tReset();
  tNum(hasState ? vResN(me) : 0);
  tStr(" / 3");
  tDraw(DECK_X + DECK_W * 0.5, RES_Y + 86, 22, COL_TEXT);
  setFont(FONT_SANS);
  text("+1 Vàng mỗi lần giữ", DECK_X + DECK_W * 0.5, RES_Y + 108, 11, COL_DIM);
  const mine = myTurnPlay();
  for (let i = 0; i < MAX_RESERVED; i++) {
    const x = resX(i);
    if (i >= vResN(me)) {
      setAlpha(0.22);
      strokeRound(x, RES_Y, CARD_W, CARD_H, 10, 1.5, COL_DIM);
      setAlpha(1);
      continue;
    }
    const id = vRes(me, i);
    const sel = selKind == SEL_RES && selSlot == i;
    const hover = mine && inRect(ptrX, ptrY, x, RES_Y, CARD_W, CARD_H);
    const lift: f32 = sel ? 6 : (hover ? 3 : 0);
    if (sel) fxHalo(x, RES_Y - lift, CARD_W, CARD_H, COL_GOLD, time);
    else if (mine && vCanAfford(me, id)) fxHalo(x, RES_Y - lift, CARD_W, CARD_H, COL_GREEN, time);
    drawCard(id, x, RES_Y - lift, CARD_W, CARD_H);
  }
}

function renderButtons(): void {
  computeButtons();
  if (b1Show) drawButton(BTN_X, BTN1_Y, BTN_W, BTN_H, b1Label, b1On, true);
  if (b2Show) drawButton(BTN_X, BTN2_Y, BTN_W, BTN_H, b2Label, b2On, false);
}

function renderHint(): void {
  if (!hasState) return;
  setFont(FONT_SANS);
  setTextAlign(ALIGN_LEFT);
  setTextMaxWidth(650);
  tReset();
  let col = COL_DIM;
  if (vPhase() == PH_OVER) {
    tStr("Ván đấu kết thúc. Bấm \"Chơi lại\" để bắt đầu ván mới.");
  } else if (vTurn() != me) {
    tStr("Đang chờ ");
    tName(vTurn(), vSolo());
    tStr(" hành động. Bạn có thể xem bàn và lên kế hoạch.");
  } else if (vPhase() == PH_DISCARD) {
    tStr("Bạn đang có ");
    tNum(vTokTotal(me));
    tStr(" viên (tối đa 10). Bấm vào ngọc trong kho hoặc trên bảng của bạn để trả lại.");
    col = COL_RED;
  } else if (selTotal() > 0) {
    const after = vTokTotal(me) + selTotal();
    if (!selValid()) tStr("Lấy 3 viên khác màu, hoặc bấm 2 lần một màu để lấy 2 viên (kho phải còn ≥ 4).");
    else if (after > MAX_TOKENS) {
      tStr("Sau khi lấy bạn có ");
      tNum(after);
      tStr(" viên — sẽ phải trả lại ");
      tNum(after - MAX_TOKENS);
      tStr(" viên.");
      col = 0xffb35c;
    } else {
      tStr("Nhấn \"Lấy ngọc\" (Space) để xác nhận, Shift để huỷ.");
      col = COL_TEXT;
    }
  } else if (selKind == SEL_MARKET || selKind == SEL_RES) {
    const card = selectedCard();
    const miss = vShort(me, card) - vTok(me, GOLD);
    if (miss <= 0) {
      tStr("Bạn đủ ngọc để mua thẻ này! Thẻ cho +1 ");
      colorName(cardColor(card));
      tStr(" vĩnh viễn");
      if (cardPts(card) > 0) {
        tStr(" và ");
        tNum(cardPts(card));
        tStr(" ★");
      }
      tStr(".");
      col = COL_GREEN;
    } else {
      tStr("Còn thiếu ");
      tNum(miss);
      tStr(" viên để mua. Bạn có thể giữ thẻ này lại (tối đa 3).");
    }
  } else if (selKind == SEL_DECK) {
    tStr("Giữ úp 1 thẻ bí mật từ chồng bài này (người khác không thấy).");
  } else if (!vHasLegal(me)) {
    tStr("Bạn không còn nước đi hợp lệ — hãy bỏ lượt.");
    col = 0xffb35c;
  } else {
    tStr("Chọn ngọc trong kho (3 màu khác nhau / 2 cùng màu), hoặc chọn thẻ để mua / giữ.");
    col = COL_TEXT;
  }
  tDraw(152, 704, 14, col);
  setTextMaxWidth(0);
}

function drawPanelToken(cx: f32, cy: f32, c: i32, n: i32): void {
  const col = gemColor(c);
  if (n == 0) setAlpha(0.28);
  fillEllipse(cx, cy, 16, 16, shade(col, 0.55));
  fillEllipse(cx, cy, 13, 13, col);
  setAlpha(n == 0 ? 0.1 : 0.35);
  fillEllipse(cx, cy - 5, 9, 4.5, 0xffffff);
  setAlpha(n == 0 ? 0.28 : 1);
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_CENTER);
  tReset();
  tNum(n);
  tDraw(cx, cy + 6, 16, gemText(c));
  setAlpha(1);
}

function renderPanels(): void {
  const seats = vSeats();
  const solo = vSolo();
  const discardMe = myTurn() && vPhase() == PH_DISCARD;
  for (let p = 0; p < seats; p++) {
    const y = panelY(p);
    const active = vTurn() == p && vPhase() != PH_OVER;
    if (active) {
      const pulse: f32 = 0.5 + 0.5 * Mathf.sin(time * 0.006);
      setGlow(14 + 10 * pulse, COL_GOLD);
      fillRound(PANEL_X - 2, y - 2, PANEL_W + 4, PANEL_H + 4, 16, mix(0x8a6a10, COL_GOLD, pulse));
      setGlow(0, 0);
    }
    fillRound(PANEL_X, y, PANEL_W, PANEL_H, 14, p == me ? 0x2a2446 : COL_PANEL);
    if (p == me && turnPulse > 0) {
      setAlpha(turnPulse * 0.4);
      fillRound(PANEL_X, y, PANEL_W, PANEL_H, 14, COL_GOLD);
      setAlpha(1);
    }
    // Name + tag
    setFont(FONT_BOLD);
    setTextAlign(ALIGN_LEFT);
    setTextMaxWidth(220);
    tReset();
    tName(p, solo);
    tDraw(PANEL_X + 16, y + 30, 18, COL_TEXT);
    setTextMaxWidth(0);
    if (p == me) {
      fillRound(PANEL_X + 242, y + 13, 44, 22, 11, COL_GOLD);
      setTextAlign(ALIGN_CENTER);
      text("BẠN", PANEL_X + 264, y + 29, 13, 0x2a1a00);
    } else if (solo) {
      fillRound(PANEL_X + 242, y + 13, 44, 22, 11, 0x3b3460);
      setTextAlign(ALIGN_CENTER);
      text("BOT", PANEL_X + 264, y + 29, 13, COL_DIM);
    }
    // Points
    const pts = vPoints(p);
    setTextAlign(ALIGN_RIGHT);
    setGlow(pts >= WIN_POINTS ? 16 : 6, COL_GOLD);
    tReset();
    tNum(<i32>Mathf.round(DISP_PTS[p]));
    tStr(" ★");
    tDraw(PANEL_X + PANEL_W - 14, y + 36, 30, pts >= WIN_POINTS ? 0xffe27a : COL_GOLD);
    setGlow(0, 0);
    // Progress bar to 15
    const prog: f32 = Mathf.min(1, DISP_PTS[p] / <f32>WIN_POINTS);
    fillRound(PANEL_X + 16, y + 42, 270, 6, 3, 0x14111f);
    if (prog > 0) fillRound(PANEL_X + 16, y + 42, Mathf.max(6, 270 * prog), 6, 3, mix(0x8a5cff, COL_GOLD, prog));
    // Stats
    setFont(FONT_SANS);
    setTextAlign(ALIGN_LEFT);
    tReset();
    tNum(vCards(p));
    tStr(" thẻ · ");
    tNum(vPatN(p));
    tStr(" quý nhân · ");
    tNum(vTokTotal(p));
    tStr("/10 ngọc");
    tDraw(PANEL_X + 16, y + 64, 13, COL_DIM);
    // Tokens
    for (let c = 0; c < TOKEN_KINDS; c++) {
      const tx = panelTokX(c);
      const ty = panelTokY(p) + 4;
      if (p == me && discardMe && vTok(p, c) > 0) {
        const pulse: f32 = 0.5 + 0.5 * Mathf.sin(time * 0.012);
        setAlpha(0.5 + 0.5 * pulse);
        strokeEllipse(tx, ty, 20, 20, 2.5, COL_RED);
        setAlpha(1);
      }
      drawPanelToken(tx, ty, c, vTok(p, c));
    }
    // Bonuses
    for (let c = 0; c < COLORS; c++) {
      const n = vBonus(p, c);
      drawBonusChip(panelBonusX(c), panelBonusY(p) + 4, 34, 32, c, n, n == 0);
    }
    // Reserved minis
    for (let i = 0; i < MAX_RESERVED; i++) {
      const id = i < vResN(p) ? vRes(p, i) : NO_CARD;
      drawMiniCard(id, panelResX(i), panelResY(p) + 8, 38, 52);
    }
    setFont(FONT_SANS);
    setTextAlign(ALIGN_CENTER);
    text("Giữ", panelResX(1) + 19, panelResY(p) + 80, 11, COL_DIM);
  }
}

function renderFinalVignette(): void {
  if (sb(OFF_FINAL) == 0 || vPhase() == PH_OVER) return;
  const p: f32 = 0.5 + 0.5 * Mathf.sin(time * 0.005);
  setAlpha(0.25 + 0.25 * p);
  setGlow(30, COL_RED);
  strokeRound(3, 3, 1274, 714, 20, 4, COL_RED);
  setGlow(0, 0);
  setAlpha(1);
}

function sortRanking(): void {
  const n = vSeats();
  for (let i = 0; i < n; i++) ORDER[i] = i;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const a = ORDER[i];
      const b = ORDER[j];
      const better = vPoints(b) > vPoints(a) || (vPoints(b) == vPoints(a) && vCards(b) < vCards(a));
      if (better) {
        ORDER[i] = b;
        ORDER[j] = a;
      }
    }
  }
  // The dealer's tie-break is authoritative: keep the declared winner on top.
  const w = sb(OFF_WINNER);
  for (let i = 1; i < n; i++) {
    if (ORDER[i] == w) {
      ORDER[i] = ORDER[0];
      ORDER[0] = w;
    }
  }
}

function renderOverlay(): void {
  if (!overlayVisible()) return;
  const a: f32 = Mathf.min(1, (overT - 1400) / 500);
  setAlpha(a * 0.7);
  fillRect(0, 0, 1280, 720, 0x05040a);
  setAlpha(a);
  const x: f32 = 350;
  const y: f32 = 120;
  const w: f32 = 580;
  const h: f32 = 520;
  setGlow(30, 0x8a5cff);
  fillRound(x, y, w, h, 24, 0x1d1832);
  setGlow(0, 0);
  strokeRound(x, y, w, h, 24, 2, COL_GOLD);
  const win = vWinnerIsMe();
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_CENTER);
  setGlow(18, win ? COL_GOLD : 0x8fa8ff);
  tReset();
  if (win) tStr("BẠN ĐÃ CHIẾN THẮNG!");
  else {
    tName(sb(OFF_WINNER), vSolo());
    tStr(" THẮNG!");
  }
  setTextMaxWidth(w - 40);
  tDraw(640, y + 66, 38, win ? 0xffe27a : 0xdfe6ff);
  setTextMaxWidth(0);
  setGlow(0, 0);
  setFont(FONT_SANS);
  text("Bảng xếp hạng (hoà điểm: ít thẻ hơn xếp trên)", 640, y + 98, 15, COL_DIM);
  sortRanking();
  const n = vSeats();
  for (let i = 0; i < n; i++) {
    const p = ORDER[i];
    const ry: f32 = y + 124 + <f32>i * 64;
    fillRound(x + 30, ry, w - 60, 54, 12, p == me ? 0x302858 : 0x252040);
    const medal = i == 0 ? COL_GOLD : (i == 1 ? 0xc8d0e0 : (i == 2 ? 0xd08a50 : 0x5a5478));
    fillEllipse(x + 62, ry + 27, 17, 17, medal);
    setFont(FONT_BOLD);
    setTextAlign(ALIGN_CENTER);
    tReset();
    tNum(i + 1);
    tDraw(x + 62, ry + 34, 18, 0x1a1428);
    setTextAlign(ALIGN_LEFT);
    setTextMaxWidth(250);
    tReset();
    tName(p, vSolo());
    if (p == me) tStr(" (bạn)");
    tDraw(x + 92, ry + 34, 19, COL_TEXT);
    setTextMaxWidth(0);
    setTextAlign(ALIGN_RIGHT);
    tReset();
    tNum(vPoints(p));
    tStr(" ★");
    tDraw(x + w - 140, ry + 36, 24, COL_GOLD);
    setFont(FONT_SANS);
    tReset();
    tNum(vCards(p));
    tStr(" thẻ");
    tDraw(x + w - 48, ry + 34, 15, COL_DIM);
  }
  drawButton(OVER_BTN_X, OVER_BTN_Y, OVER_BTN_W, OVER_BTN_H, "Chơi lại", true, true);
  setFont(FONT_SANS);
  setTextAlign(ALIGN_CENTER);
  text("hoặc nhấn Space", 640, OVER_BTN_Y + OVER_BTN_H + 22, 13, COL_DIM);
  setAlpha(1);
}

function renderWaiting(): void {
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_CENTER);
  fxTitleGem(640, 300, 34, time);
  text("Đang kết nối với chủ phòng...", 640, 390, 24, COL_TEXT);
  setFont(FONT_SANS);
  text("Ván đấu sẽ bắt đầu ngay khi nhận được dữ liệu bàn chơi.", 640, 422, 16, COL_DIM);
}

export function viewRender(): void {
  renderBackground();
  renderTopBar();
  if (!hasState) {
    renderWaiting();
    fxRenderOverlay();
    return;
  }
  setOrigin(fxOriginX(), fxOriginY());
  renderPatrons();
  renderMarket();
  renderBank();
  renderReserved();
  renderButtons();
  renderPanels();
  fxRenderWorld();
  setOrigin(0, 0);
  renderHint();
  renderFinalVignette();
  fxRenderOverlay();
  renderOverlay();
}

// ---------- Debug hooks (tests) ----------
export function viewDebugHasState(): bool { return hasState; }
export function viewDebugByte(off: i32): i32 { return off >= 0 && off < STATE_LEN ? sb(off) : -1; }
export function viewDebugSelTotal(): i32 { return selTotal(); }
export function viewDebugSelKind(): i32 { return selKind; }
export function viewDebugBankX(c: i32): f32 { return c >= 0 ? BANK_X : BANK_X; }
export function viewDebugBankY(c: i32): f32 { return bankY(c); }
export function viewDebugCardX(t: i32, s: i32): f32 { return t >= 0 ? cardX(s) + CARD_W * 0.5 : cardX(s) + CARD_W * 0.5; }
export function viewDebugCardY(t: i32): f32 { return rowY(t) + CARD_H * 0.5; }
export function viewDebugDeckX(): f32 { return DECK_X + DECK_W * 0.5; }
export function viewDebugResX(i: i32): f32 { return resX(i) + CARD_W * 0.5; }
export function viewDebugResY(): f32 { return RES_Y + CARD_H * 0.5; }
export function viewDebugPanelTokX(c: i32): f32 { return panelTokX(c); }
export function viewDebugPanelTokY(): f32 { return panelTokY(me) + 4; }
/** 0 = primary button, 1 = secondary, 2 = rematch. */
export function viewDebugBtnX(i: i32): f32 { return i == 2 ? OVER_BTN_X + OVER_BTN_W * 0.5 : BTN_X + BTN_W * 0.5; }
export function viewDebugBtnY(i: i32): f32 {
  if (i == 2) return OVER_BTN_Y + OVER_BTN_H * 0.5;
  return (i == 0 ? BTN1_Y : BTN2_Y) + BTN_H * 0.5;
}
export function viewDebugBtnOn(i: i32): bool {
  computeButtons();
  return i == 0 ? b1Show && b1On : b2Show && b2On;
}
export function viewDebugOverlay(): bool { return overlayVisible(); }
