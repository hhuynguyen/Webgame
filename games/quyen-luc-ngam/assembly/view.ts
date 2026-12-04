// The table as one player sees it: mirrors the dealer's state messages, turns their events
// into effects and sounds, and turns clicks into intents.
import {
  ALIGN_CENTER, ALIGN_LEFT, ALIGN_RIGHT, FONT_BOLD, FONT_SANS, SND_BOOM, SND_BUZZER, SND_CANCEL,
  SND_CHALLENGE, SND_COIN, SND_FLIP, SND_LOSE, SND_READY, SND_SHATTER, SND_SHIELD, SND_SHUFFLE,
  SND_SLASH, SND_TICK, SND_TRUTH, SND_TURN, SND_WIN, drawImage, fillEllipse, fillRect, fillRound, hostClear,
  netSendReliable, playSound, setAlpha, setFont, setGlow, setOrigin, setTextAlign,
  setTextMaxWidth, strokeEllipse, strokeRound, tDraw, tNum, tReset, tStr, text,
} from "./host";
import { dealerHandle } from "./dealer";
import {
  H, W, banner, burst, confetti, flash, floatAmount, floatText, flyCard, flyCoin,
  fxClear, fxRenderOverlay, fxRenderWorld, fxUpdate, ring, shake, shakeX, shakeY, shatter, slash,
} from "./fx";
import { tName } from "./names";
import {
  A_ASSASSINATE, A_COUP, A_EXAMINE, A_EXCHANGE, A_FOREIGN_AID, A_INCOME, A_STEAL, A_TAX,
  ACTION_HINTS, ACTION_NAMES, CAUSE_ASSASSINATED, CAUSE_BLUFF, CAUSE_CHALLENGE, CAUSE_COUP,
  EV_ACTION_FAIL, EV_ASSASSINATE, EV_BLOCK, EV_BLOCKED, EV_BLUFF, EV_CHALLENGE, EV_COINS, EV_COUP,
  EV_DECLARE, EV_ELIMINATED, EV_EXAMINE, EV_EXAMINE_RETURN, EV_EXCHANGE, EV_FORCE_SWAP, EV_LOSE,
  EV_NONE, EV_START, EV_SWAP, EV_TRUTH, EV_TURN, EV_WIN, F_ALIVE, F_REVEALED0, F_REVEALED1,
  IMG_BACK, IMG_COIN, IMG_COIN_EAGLE, IMG_TABLE, MAX_PLAYERS, MSG_ACTION, MSG_BLOCK, MSG_CHALLENGE,
  MSG_DECIDE, MSG_EXCHANGE, MSG_HELLO, MSG_LOSE, MSG_PASS, MSG_PROVE, MSG_SHOW, MSG_START, MSG_STATE, MSG_VARIANT,
  MUST_COUP_COINS, NOBODY, PH_ACTION, PH_BLOCK, PH_BLOCK_CHALLENGE, PH_CHALLENGE,
  PH_EXAMINE_DECIDE, PH_EXAMINE_SHOW, PH_EXCHANGE, PH_LOBBY, PH_LOSE, PH_OVER, PH_PROVE, PH_REVEAL,
  R_AMBASSADOR, R_ASSASSIN, R_CAPTAIN, R_CONTESSA, R_DUKE, R_INQUISITOR, ROLE_COLORS, ROLE_NAMES,
  S_ACTION, S_BLOCKER, S_CHALLENGER, S_CLAIM_ROLE, S_CLAIMANT, S_COUNT, S_DECK, S_ELIGIBLE, S_EV,
  S_EV_A, S_EV_AMOUNT, S_EV_B, S_EV_CARD, S_EV_ROLE, S_KEEP, S_LEN, S_LOSE_CAUSE, S_LOSER, S_NEXT_VARIANT,
  S_PASSED, S_PHASE, S_PLAYERS, S_POOL, S_POOL_COUNT, S_READY, S_SEQ, S_SHOWN_CARD,
  S_SHOWN_ROLE, S_TARGET, S_TIMER_LEFT, S_TIMER_TOTAL, S_TURN, S_TYPE, S_VARIANT, S_WINNER,
  TREASURY, actionCost, actionNeedsTarget, actionRole, canBlockWith,
} from "./shared";

// ---------- colors ----------
const C_BG: i32 = 0x070a10;
const C_GOLD: i32 = 0xfbbf24;
const C_TEXT: i32 = 0xe5e7eb;
const C_DIM: i32 = 0x9ca3af;
const C_RED: i32 = 0xef4444;
const C_BLUE: i32 = 0x60a5fa;
const C_GREEN: i32 = 0x34d399;
const C_PANEL: i32 = 0x0d1320;

// ---------- layout ----------
const TABLE_W: f32 = 960;
const DECK_X: f32 = 360;
const DECK_Y: f32 = 190;
const DECK_W: f32 = 70;
const DECK_H: f32 = 125;
const TREASURY_X: f32 = 590;
const TREASURY_Y: f32 = 252;
const SELF_CARD_W: f32 = 124;
const SELF_CARD_H: f32 = 222;
const SELF_CARD_X: f32 = 352;
const SELF_CARD_Y: f32 = 488;
const OPP_W: f32 = 178;
const OPP_H: f32 = 164;
const OPP_CARD_W: f32 = 62;
const OPP_CARD_H: f32 = 111;
const PROMPT_Y: f32 = 352;
const BUTTON_Y: f32 = 388;
const LOG_X: f32 = 974;

// ---------- mirrored state ----------
let local: i32 = 0;
let isDealer: bool = false;
let gotState: bool = false;
let phase: i32 = PH_LOBBY;
let seq: i32 = 0;
let count: i32 = 1;
let variant: i32 = 0;
let turn: i32 = 0;
let action: i32 = 0;
let target: i32 = NOBODY;
let claimant: i32 = NOBODY;
let claimRole: i32 = 0;
let challenger: i32 = NOBODY;
let loser: i32 = NOBODY;
let winner: i32 = NOBODY;
let deckCount: i32 = 0;
let timerTotal: f32 = 0;
let timerLeft: f32 = 0;
let eligible: i32 = 0;
let passed: i32 = 0;
let readyMask: i32 = 0;
let poolCount: i32 = 0;
const pool = new StaticArray<i32>(4);
let keepCount: i32 = 0;
let shownRole: i32 = 0;
let shownCard: i32 = -1;
let blocker: i32 = NOBODY;
let loseCause: i32 = 0;
const coins = new StaticArray<i32>(MAX_PLAYERS);
const flags = new StaticArray<i32>(MAX_PLAYERS);
const roles = new StaticArray<i32>(MAX_PLAYERS * 2);

// ---------- local UI state ----------
let pendingAction: i32 = 0; // waiting for a target click
let keepMask: i32 = 0;
let respondedSeq: i32 = -1; // hides response buttons right after a click
let chosenVariant: i32 = 0; // next game's deck, as broadcast by the dealer
let helloTimer: f32 = 0;
let clock: f32 = 0;
let dealClock: f32 = 99999;
let lastTickSecond: i32 = -1;
const peekRole = new StaticArray<i32>(MAX_PLAYERS * 2); // truthful reveal shown to everyone
const peekTime = new StaticArray<f32>(MAX_PLAYERS * 2);
const flipTime = new StaticArray<f32>(MAX_PLAYERS * 2);
const shieldTime = new StaticArray<f32>(MAX_PLAYERS);
const FLIP_MS: f32 = 600;
const PEEK_MS: f32 = 2600;
const SHIELD_MS: f32 = 2200;

// Pointer and immediate-mode buttons: render records the clicked command, update runs it.
let mouseX: f32 = -1;
let mouseY: f32 = -1;
let mouseButtons: i32 = 0;
let clickPending: bool = false;
let clickX: f32 = 0;
let clickY: f32 = 0;
let cmd: i32 = 0;
let cmdArg: i32 = 0;
let hoverRole: i32 = 0;

const CMD_ACTION: i32 = 1;
const CMD_TARGET: i32 = 2;
const CMD_CANCEL: i32 = 3;
const CMD_CHALLENGE: i32 = 4;
const CMD_PASS: i32 = 5;
const CMD_BLOCK: i32 = 6;
const CMD_LOSE: i32 = 7;
const CMD_SHOW: i32 = 8;
const CMD_POOL: i32 = 9;
const CMD_EXCHANGE: i32 = 10;
const CMD_DECIDE: i32 = 11;
const CMD_START: i32 = 12;
const CMD_VARIANT: i32 = 13;
const CMD_PROVE: i32 = 14;

// ---------- event log ----------
const LOG_MAX: i32 = 64;
const logEv = new StaticArray<i32>(LOG_MAX);
const logA = new StaticArray<i32>(LOG_MAX);
const logB = new StaticArray<i32>(LOG_MAX);
const logRole = new StaticArray<i32>(LOG_MAX);
const logAmount = new StaticArray<i32>(LOG_MAX);
let logCount: i32 = 0;

function pushLog(ev: i32, a: i32, b: i32, role: i32, amount: i32): void {
  const i = logCount % LOG_MAX;
  logEv[i] = ev;
  logA[i] = a;
  logB[i] = b;
  logRole[i] = role;
  logAmount[i] = amount;
  logCount++;
}

const INTENT: usize = memory.data(8);

export function viewInit(localIndex: i32, players: i32): void {
  local = localIndex;
  isDealer = localIndex == 0;
  count = players;
  helloTimer = 0;
}

// ---------- geometry ----------

function rel(p: i32): i32 {
  return (p - local + count) % count;
}

function oppCenterX(p: i32): f32 {
  const k = count - 1;
  const j = rel(p) - 1;
  if (k >= 4) return TABLE_W * (<f32>j + 0.5) / <f32>k;
  return TABLE_W * <f32>(j + 1) / <f32>(k + 1);
}

function oppTop(p: i32): f32 {
  const d = Mathf.abs(oppCenterX(p) - TABLE_W / 2) / (TABLE_W / 2);
  return 14 + d * 64;
}

function cardX(p: i32, c: i32): f32 {
  if (p == local) return SELF_CARD_X + <f32>c * (SELF_CARD_W + 14);
  return oppCenterX(p) - OPP_CARD_W - 4 + <f32>c * (OPP_CARD_W + 8);
}

function cardY(p: i32): f32 {
  return p == local ? SELF_CARD_Y : oppTop(p) + 26;
}

function cardW(p: i32): f32 {
  return p == local ? SELF_CARD_W : OPP_CARD_W;
}

function cardH(p: i32): f32 {
  return p == local ? SELF_CARD_H : OPP_CARD_H;
}

function seatX(p: i32): f32 {
  return p == local ? SELF_CARD_X + SELF_CARD_W + 7 : oppCenterX(p);
}

function seatY(p: i32): f32 {
  return p == local ? SELF_CARD_Y + 90 : oppTop(p) + 80;
}

function coinX(p: i32): f32 {
  return p == local ? 120 : oppCenterX(p) - 30;
}

function coinY(p: i32): f32 {
  return p == local ? 600 : oppTop(p) + 150;
}

function isAlive(p: i32): bool {
  return (flags[p] & F_ALIVE) != 0;
}

function isRevealed(p: i32, c: i32): bool {
  return (flags[p] & (c == 0 ? F_REVEALED0 : F_REVEALED1)) != 0;
}

function hiddenCount(p: i32): i32 {
  return (isRevealed(p, 0) ? 0 : 1) + (isRevealed(p, 1) ? 0 : 1);
}

function inside(x: f32, y: f32, w: f32, h: f32, px: f32, py: f32): bool {
  return px >= x && px < x + w && py >= y && py < y + h;
}

// ---------- intents ----------

function sendIntent(type: i32, a: i32, b: i32): void {
  store<u8>(INTENT, <u8>type);
  store<u16>(INTENT + 1, <u16>seq);
  store<u8>(INTENT + 3, <u8>a);
  store<u8>(INTENT + 4, <u8>b);
  if (isDealer) dealerHandle(local, INTENT, 5);
  else netSendReliable(0, INTENT, 5);
}

// ---------- state messages ----------

export function viewOnState(ptr: usize, len: i32): void {
  if (len < S_LEN || <i32>load<u8>(ptr + <usize>S_TYPE) != MSG_STATE) return;
  const prevSeq = seq;
  const prevPhase = phase;
  gotState = true;
  phase = load<u8>(ptr + <usize>S_PHASE);
  seq = load<u16>(ptr + <usize>S_SEQ);
  count = max(1, min(MAX_PLAYERS, <i32>load<u8>(ptr + <usize>S_COUNT)));
  variant = load<u8>(ptr + <usize>S_VARIANT);
  turn = load<u8>(ptr + <usize>S_TURN);
  action = load<u8>(ptr + <usize>S_ACTION);
  target = load<u8>(ptr + <usize>S_TARGET);
  claimant = load<u8>(ptr + <usize>S_CLAIMANT);
  claimRole = load<u8>(ptr + <usize>S_CLAIM_ROLE);
  challenger = load<u8>(ptr + <usize>S_CHALLENGER);
  loser = load<u8>(ptr + <usize>S_LOSER);
  winner = load<u8>(ptr + <usize>S_WINNER);
  deckCount = load<u8>(ptr + <usize>S_DECK);
  timerTotal = <f32>load<u16>(ptr + <usize>S_TIMER_TOTAL) * 100;
  timerLeft = <f32>load<u16>(ptr + <usize>S_TIMER_LEFT) * 100;
  eligible = load<u8>(ptr + <usize>S_ELIGIBLE);
  passed = load<u8>(ptr + <usize>S_PASSED);
  readyMask = load<u8>(ptr + <usize>S_READY);
  poolCount = min(4, <i32>load<u8>(ptr + <usize>S_POOL_COUNT));
  for (let i = 0; i < 4; i++) pool[i] = load<u8>(ptr + <usize>(S_POOL + i));
  keepCount = load<u8>(ptr + <usize>S_KEEP);
  shownRole = load<u8>(ptr + <usize>S_SHOWN_ROLE);
  shownCard = shownRole > 0 ? <i32>load<u8>(ptr + <usize>S_SHOWN_CARD) : -1;
  blocker = load<u8>(ptr + <usize>S_BLOCKER);
  loseCause = load<u8>(ptr + <usize>S_LOSE_CAUSE);
  chosenVariant = load<u8>(ptr + <usize>S_NEXT_VARIANT) != 0 ? 1 : 0;
  for (let p = 0; p < MAX_PLAYERS; p++) {
    const base = ptr + <usize>(S_PLAYERS + p * 4);
    coins[p] = load<u8>(base);
    flags[p] = load<u8>(base + 1);
    roles[p * 2] = load<u8>(base + 2);
    roles[p * 2 + 1] = load<u8>(base + 3);
  }
  if (seq != prevSeq) {
    pendingAction = 0;
    lastTickSecond = -1;
    if (phase == PH_EXCHANGE && prevPhase != PH_EXCHANGE) keepMask = 0;
  }
  const ev = <i32>load<u8>(ptr + <usize>S_EV);
  if (ev != EV_NONE) {
    onEvent(
      ev,
      load<u8>(ptr + <usize>S_EV_A),
      load<u8>(ptr + <usize>S_EV_B),
      load<u8>(ptr + <usize>S_EV_ROLE),
      load<u8>(ptr + <usize>S_EV_AMOUNT),
      load<u8>(ptr + <usize>S_EV_CARD),
    );
  }
}

function cardCenterX(p: i32, c: i32): f32 {
  return cardX(p, c) + cardW(p) / 2;
}

function cardCenterY(p: i32): f32 {
  return cardY(p) + cardH(p) / 2;
}

function onEvent(ev: i32, a: i32, b: i32, role: i32, amount: i32, card: i32): void {
  if (ev == EV_START) {
    fxClear();
    logCount = 0;
    for (let i = 0; i < MAX_PLAYERS * 2; i++) {
      peekTime[i] = 0;
      flipTime[i] = 0;
    }
    for (let i = 0; i < MAX_PLAYERS; i++) shieldTime[i] = 0;
    pushLog(ev, a, b, role, amount);
    banner("VÁN MỚI", a, " đi trước", 0, C_GOLD, 1600);
    playSound(SND_SHUFFLE, 0);
    dealClock = 0;
    for (let p = 0; p < count; p++) {
      for (let c = 0; c < 2; c++) {
        const delay = <f32>(rel(p) * 2 + c) * 90;
        flyCard(DECK_X + DECK_W / 2, DECK_Y + DECK_H / 2, cardCenterX(p, c), cardCenterY(p), cardW(p), cardH(p), IMG_BACK, delay);
      }
    }
  } else if (ev == EV_TURN) {
    if (a == local) {
      playSound(SND_TURN, 0);
      floatText("LƯỢT CỦA BẠN", -100000, seatX(a), seatY(a) - 120, C_GOLD, 28);
    }
  } else if (ev == EV_DECLARE) {
    pushLog(ev, a, b, role, amount);
    floatText(ACTION_NAMES[role], -100000, seatX(a), seatY(a) - 40, amount > 0 ? ROLE_COLORS[amount] : C_TEXT, 24);
    playSound(SND_READY, 0);
    if (b != NOBODY) ring(seatX(b), seatY(b), 120, 0xf97316, 700);
  } else if (ev == EV_COINS) {
    const fromX = a == TREASURY ? TREASURY_X : coinX(a);
    const fromY = a == TREASURY ? TREASURY_Y : coinY(a);
    const toX = b == TREASURY ? TREASURY_X : coinX(b);
    const toY = b == TREASURY ? TREASURY_Y : coinY(b);
    const shown = min(amount, 7);
    for (let i = 0; i < shown; i++) flyCoin(fromX, fromY, toX, toY, <f32>i * 80);
    if (b != TREASURY) floatAmount(amount, toX, toY - 24, C_GOLD);
    if (a != TREASURY) floatAmount(-amount, fromX, fromY - 24, 0xfca5a5);
    playSound(SND_COIN, amount);
  } else if (ev == EV_CHALLENGE) {
    pushLog(ev, a, b, role, amount);
    banner("THÁCH THỨC!", a, " không tin vào ", role, 0xf97316, 1300);
    playSound(SND_CHALLENGE, 0);
    shake(7);
    ring(seatX(b), seatY(b), 150, 0xf97316, 900);
  } else if (ev == EV_TRUTH) {
    pushLog(ev, a, b, role, amount);
    const i = a * 2 + card;
    peekRole[i] = role;
    peekTime[i] = PEEK_MS;
    flipTime[i] = FLIP_MS;
    banner("NÓI THẬT!", b, " thách thức sai và phải trả giá!", 0, C_GOLD, 2300);
    playSound(SND_TRUTH, 0);
    flash(C_GOLD, 0.28);
    shake(6);
    burst(cardCenterX(a, card), cardCenterY(a), 60, C_GOLD, 0.45, 6);
    ring(cardCenterX(a, card), cardCenterY(a), 160, C_GOLD, 1100);
  } else if (ev == EV_BLUFF) {
    pushLog(ev, a, b, role, amount);
    // Everyone sees the wrong card that was turned over before it is lost.
    const i = a * 2 + card;
    if (amount > 0) {
      peekRole[i] = amount;
      peekTime[i] = PEEK_MS;
      flipTime[i] = FLIP_MS;
    }
    banner("BỊ LẬT TẨY!", a, " không hề có ", role, C_RED, 2200);
    playSound(SND_BUZZER, 0);
    flash(C_RED, 0.25);
    shake(10);
    ring(seatX(a), seatY(a), 160, C_RED, 1000);
  } else if (ev == EV_SWAP) {
    const x = cardCenterX(a, card);
    const y = cardCenterY(a);
    flyCard(x, y, DECK_X + DECK_W / 2, DECK_Y + DECK_H / 2, cardW(a), cardH(a), IMG_BACK, 0);
    flyCard(DECK_X + DECK_W / 2, DECK_Y + DECK_H / 2, x, y, cardW(a), cardH(a), IMG_BACK, 450);
    playSound(SND_SHUFFLE, 0);
  } else if (ev == EV_BLOCK) {
    pushLog(ev, a, b, role, amount);
    shieldTime[a] = SHIELD_MS;
    banner("CHẶN!", a, " dùng ", role, C_BLUE, 1500);
    playSound(SND_SHIELD, 0);
    ring(seatX(a), seatY(a), 170, C_BLUE, 900);
    burst(seatX(a), seatY(a), 30, C_BLUE, 0.35, 5);
  } else if (ev == EV_BLOCKED) {
    pushLog(ev, a, b, role, amount);
    floatText("BỊ CHẶN", -100000, seatX(a), seatY(a) - 40, C_BLUE, 26);
    playSound(SND_CANCEL, 0);
  } else if (ev == EV_ASSASSINATE) {
    slash(seatX(b), seatY(b));
    banner("ÁM SÁT!", b, " bị nhắm tới", 0, C_RED, 1300);
    playSound(SND_SLASH, 0);
    flash(0x7f1d1d, 0.4);
    shake(12);
    burst(seatX(b), seatY(b), 50, 0xb91c1c, 0.5, 5);
  } else if (ev == EV_COUP) {
    banner("ĐẢO CHÍNH!", b, " bị lật đổ", 0, 0xf97316, 1700);
    playSound(SND_BOOM, 0);
    flash(0xffffff, 0.55);
    shake(20);
    ring(seatX(b), seatY(b), 260, 0xf97316, 1000);
    ring(seatX(b), seatY(b), 160, 0xfde68a, 700);
    burst(seatX(b), seatY(b), 80, 0xf97316, 0.6, 6);
  } else if (ev == EV_LOSE) {
    pushLog(ev, a, b, role, amount);
    const i = a * 2 + card;
    // A card already face up from a failed proof does not flip twice.
    if (peekTime[i] <= 0) flipTime[i] = FLIP_MS;
    peekTime[i] = 0;
    shatter(cardX(a, card), cardY(a), cardW(a), cardH(a), ROLE_COLORS[role]);
    playSound(SND_SHATTER, 0);
    if (a == local) flash(C_RED, 0.3);
  } else if (ev == EV_ELIMINATED) {
    pushLog(ev, a, b, role, amount);
    if (a != local) floatText("BỊ LOẠI", -100000, seatX(a), seatY(a), C_RED, 34);
    if (a == local) {
      banner("BẠN ĐÃ BỊ LOẠI", -1, "", 0, C_RED, 2200);
      playSound(SND_LOSE, 0);
    }
  } else if (ev == EV_EXCHANGE) {
    pushLog(ev, a, b, role, amount);
    const n = amount > 0 ? amount : 1;
    for (let i = 0; i < n; i++) {
      if (amount > 0) flyCard(DECK_X + DECK_W / 2, DECK_Y + DECK_H / 2, seatX(a), seatY(a), OPP_CARD_W, OPP_CARD_H, IMG_BACK, <f32>i * 150);
      else flyCard(seatX(a), seatY(a), DECK_X + DECK_W / 2, DECK_Y + DECK_H / 2, OPP_CARD_W, OPP_CARD_H, IMG_BACK, <f32>i * 150);
    }
    playSound(SND_SHUFFLE, 0);
  } else if (ev == EV_EXAMINE) {
    pushLog(ev, a, b, role, amount);
    ring(seatX(b), seatY(b), 150, 0xf472b6, 900);
    floatText("THẨM VẤN", -100000, seatX(b), seatY(b) - 40, 0xf472b6, 24);
    playSound(SND_FLIP, 0);
  } else if (ev == EV_FORCE_SWAP) {
    pushLog(ev, a, b, role, amount);
    const x = cardCenterX(b, card);
    const y = cardCenterY(b);
    flyCard(x, y, DECK_X + DECK_W / 2, DECK_Y + DECK_H / 2, cardW(b), cardH(b), IMG_BACK, 0);
    flyCard(DECK_X + DECK_W / 2, DECK_Y + DECK_H / 2, x, y, cardW(b), cardH(b), IMG_BACK, 450);
    playSound(SND_SHUFFLE, 0);
  } else if (ev == EV_EXAMINE_RETURN) {
    pushLog(ev, a, b, role, amount);
  } else if (ev == EV_ACTION_FAIL) {
    pushLog(ev, a, b, role, amount);
    floatText("THẤT BẠI", -100000, seatX(a), seatY(a) - 40, C_RED, 26);
  } else if (ev == EV_WIN) {
    pushLog(ev, a, b, role, amount);
    banner("CHIẾN THẮNG!", a, "", 0, C_GOLD, 4200);
    confetti(220);
    playSound(a == local ? SND_WIN : SND_LOSE, 0);
    if (a != NOBODY) burst(seatX(a), seatY(a), 90, C_GOLD, 0.6, 6);
  }
}

// ---------- input & clock ----------

export function viewPointer(x: f32, y: f32, buttons: i32): void {
  if ((buttons & 1) != 0 && (mouseButtons & 1) == 0) {
    clickPending = true;
    clickX = x;
    clickY = y;
  }
  mouseX = x;
  mouseY = y;
  mouseButtons = buttons;
}

export function viewUpdate(dt: f32): void {
  clock += dt;
  dealClock += dt;
  if (!isDealer && !gotState) {
    helloTimer -= dt;
    if (helloTimer <= 0) {
      helloTimer = 1000;
      sendIntent(MSG_HELLO, 0, 0);
    }
  }
  if (timerLeft > 0) timerLeft = max<f32>(0, timerLeft - dt);
  if (myDecisionPending() && timerLeft > 0 && timerLeft <= 5000) {
    const s = <i32>Mathf.ceil(timerLeft / 1000);
    if (s != lastTickSecond) {
      lastTickSecond = s;
      playSound(SND_TICK, 0);
    }
  }
  for (let i = 0; i < MAX_PLAYERS * 2; i++) {
    if (peekTime[i] > 0) peekTime[i] -= dt;
    if (flipTime[i] > 0) flipTime[i] -= dt;
  }
  for (let i = 0; i < MAX_PLAYERS; i++) if (shieldTime[i] > 0) shieldTime[i] -= dt;
  fxUpdate(dt);
  runCommand();
}

function runCommand(): void {
  const c = cmd;
  const arg = cmdArg;
  cmd = 0;
  if (c == 0) return;
  if (c == CMD_ACTION) {
    if (actionNeedsTarget(arg)) {
      pendingAction = arg;
      // Two players: there is only one possible target.
      if (count == 2) {
        sendIntent(MSG_ACTION, arg, (local + 1) % 2);
        pendingAction = 0;
      }
    } else {
      sendIntent(MSG_ACTION, arg, NOBODY);
    }
  } else if (c == CMD_TARGET) {
    if (pendingAction != 0) sendIntent(MSG_ACTION, pendingAction, arg);
    pendingAction = 0;
  } else if (c == CMD_CANCEL) {
    pendingAction = 0;
  } else if (c == CMD_CHALLENGE) {
    respondedSeq = seq;
    sendIntent(MSG_CHALLENGE, 0, 0);
  } else if (c == CMD_PASS) {
    respondedSeq = seq;
    sendIntent(MSG_PASS, 0, 0);
  } else if (c == CMD_BLOCK) {
    respondedSeq = seq;
    sendIntent(MSG_BLOCK, arg, 0);
  } else if (c == CMD_LOSE) {
    sendIntent(MSG_LOSE, arg, 0);
  } else if (c == CMD_PROVE) {
    sendIntent(MSG_PROVE, arg, 0);
  } else if (c == CMD_SHOW) {
    sendIntent(MSG_SHOW, arg, 0);
  } else if (c == CMD_POOL) {
    keepMask ^= 1 << arg;
    playSound(SND_FLIP, 0);
  } else if (c == CMD_EXCHANGE) {
    sendIntent(MSG_EXCHANGE, keepMask, 0);
  } else if (c == CMD_DECIDE) {
    sendIntent(MSG_DECIDE, arg, 0);
  } else if (c == CMD_START) {
    sendIntent(MSG_START, chosenVariant, 0);
  } else if (c == CMD_VARIANT) {
    // The dealer applies it and broadcasts the state, so every seat shows the same deck.
    sendIntent(MSG_VARIANT, chosenVariant != 0 ? 0 : 1, 0);
    playSound(SND_FLIP, 0);
  }
}

function canRespond(): bool {
  return (eligible & (1 << local)) != 0 && (passed & (1 << local)) == 0 && respondedSeq != seq;
}

function myDecisionPending(): bool {
  if (phase == PH_ACTION) return turn == local;
  if (phase == PH_CHALLENGE || phase == PH_BLOCK || phase == PH_BLOCK_CHALLENGE) return canRespond();
  if (phase == PH_LOSE) return loser == local && hiddenCount(local) > 1;
  if (phase == PH_PROVE) return claimant == local;
  if (phase == PH_EXCHANGE || phase == PH_EXAMINE_DECIDE) return turn == local;
  if (phase == PH_EXAMINE_SHOW) return target == local;
  return false;
}

// ---------- drawing helpers ----------

function hit(x: f32, y: f32, w: f32, h: f32): bool {
  return clickPending && inside(x, y, w, h, clickX, clickY);
}

function hovered(x: f32, y: f32, w: f32, h: f32): bool {
  return inside(x, y, w, h, mouseX, mouseY);
}

/** Draws a button; when clicked and enabled it queues (command, arg). */
function button(x: f32, y: f32, w: f32, h: f32, label: string, sub: string, color: i32, enabled: bool, command: i32, arg: i32): void {
  const over = enabled && hovered(x, y, w, h);
  setAlpha(enabled ? 1 : 0.35);
  if (over) setGlow(18, color);
  fillRound(x, y, w, h, 9, over ? 0x1f2937 : 0x111827);
  setGlow(0, 0);
  strokeRound(x + 1, y + 1, w - 2, h - 2, 8, 2, color);
  setTextAlign(ALIGN_CENTER);
  setFont(FONT_BOLD);
  setTextMaxWidth(w - 12);
  const hasSub = sub.length > 0;
  text(label, x + w / 2, y + (hasSub ? h / 2 - 1 : h / 2 + 6), 16, over ? 0xffffff : C_TEXT);
  if (hasSub) {
    setFont(FONT_SANS);
    text(sub, x + w / 2, y + h / 2 + 14, 12, color);
  }
  setTextMaxWidth(0);
  setAlpha(1);
  if (enabled && hit(x, y, w, h)) {
    cmd = command;
    cmdArg = arg;
    playSound(SND_FLIP, 0);
  }
}

/** One card: face or back, with flip animation, lost overlay and highlight outline. */
function drawCard(x: f32, y: f32, w: f32, h: f32, role: i32, lost: bool, highlight: i32, flipT: f32): void {
  let drawW = w;
  let img = role > 0 ? role : IMG_BACK;
  if (flipT > 0) {
    const k: f32 = 1 - flipT / FLIP_MS;
    drawW = w * max<f32>(0.04, Mathf.abs(Mathf.cos(k * Mathf.PI)));
    if (k < 0.5) img = IMG_BACK;
  }
  const dx = x + (w - drawW) / 2;
  if (highlight != 0) {
    setGlow(22, highlight);
    fillRound(dx - 3, y - 3, drawW + 6, h + 6, 9, highlight);
    setGlow(0, 0);
  }
  drawImage(img, dx, y, drawW, h);
  if (lost && flipT <= 0) {
    setAlpha(0.62);
    fillRect(dx, y, drawW, h, 0x000000);
    setAlpha(1);
    // A red diagonal cross: this influence is gone.
    const steps = 18;
    for (let i = 0; i < steps; i++) {
      const f = <f32>i / <f32>steps;
      fillRect(dx + f * (drawW - 6), y + f * (h - 6), 6, 6, 0xb91c1c);
      fillRect(dx + (1 - f) * (drawW - 6), y + f * (h - 6), 6, 6, 0xb91c1c);
    }
  }
  strokeRound(dx, y, drawW, h, 6, 1.5, lost ? 0x4b5563 : 0x1f2937);
  if (img != IMG_BACK && hovered(dx, y, drawW, h)) hoverRole = img;
}

function drawCoins(x: f32, y: f32, n: i32, size: f32): void {
  drawImage(IMG_COIN, x - size / 2, y - size / 2, size, size);
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_LEFT);
  tReset();
  tStr("× ");
  tNum(n);
  tDraw(x + size / 2 + 4, y + size * 0.3, size * 0.75, n >= MUST_COUP_COINS ? 0xfb923c : C_GOLD);
}

// ---------- table ----------

function drawTable(): void {
  hostClear(C_BG);
  // The room and table art stay still; everything on the table shakes.
  drawImage(IMG_TABLE, 0, 0, W, H);
  setOrigin(shakeX(), shakeY());

  // Court deck.
  if (phase != PH_LOBBY) {
    const stack = min(4, (deckCount + 2) / 3);
    for (let i = 0; i < stack; i++) {
      drawImage(IMG_BACK, DECK_X - <f32>i * 2, DECK_Y - <f32>i * 2, DECK_W, DECK_H);
    }
    setTextAlign(ALIGN_CENTER);
    setFont(FONT_SANS);
    tReset();
    tStr("Bộ bài: ");
    tNum(deckCount);
    tDraw(DECK_X + DECK_W / 2, DECK_Y + DECK_H + 20, 13, C_DIM);

    // Treasury: a little pile of coins.
    for (let i = 0; i < 9; i++) {
      const ox: f32 = <f32>((i * 37) % 70) - 35;
      const oy: f32 = <f32>((i * 23) % 36) - 18;
      drawImage(i % 3 == 0 ? IMG_COIN_EAGLE : IMG_COIN, TREASURY_X + ox - 20, TREASURY_Y + oy - 20, 40, 40);
    }
    text("Ngân khố", TREASURY_X, TREASURY_Y + 52, 13, C_DIM);
  }
}

function cardVisible(p: i32, c: i32): bool {
  const delay = <f32>(rel(p) * 2 + c) * 90 + 520;
  return dealClock >= delay;
}

function roleShown(p: i32, c: i32): i32 {
  const i = p * 2 + c;
  if (peekTime[i] > 0) return peekRole[i];
  return roles[i];
}

function seatStatus(p: i32, x: f32, y: f32): void {
  // Response windows: who already passed, who is still thinking.
  if (phase != PH_CHALLENGE && phase != PH_BLOCK && phase != PH_BLOCK_CHALLENGE) return;
  const bitp = 1 << p;
  if ((eligible & bitp) == 0) return;
  setFont(FONT_SANS);
  setTextAlign(ALIGN_CENTER);
  if ((passed & bitp) != 0) {
    text("✓ cho qua", x, y, 13, C_GREEN);
  } else {
    const dots = (<i32>(clock / 350)) % 4;
    tReset();
    tStr("đang nghĩ");
    for (let i = 0; i < dots; i++) tStr(".");
    tDraw(x, y, 13, C_DIM);
  }
}

function drawOpponent(p: i32): void {
  const cx = oppCenterX(p);
  const top = oppTop(p);
  const x = cx - OPP_W / 2;
  const alive = isAlive(p) || phase == PH_LOBBY;
  const selectable = pendingAction != 0 && isAlive(p);
  let border: i32 = 0x334155;
  if (phase != PH_LOBBY && p == turn && phase != PH_OVER) border = C_GOLD;
  if (target == p && phase != PH_ACTION) border = 0xf97316;
  if (selectable) border = hovered(x, top, OPP_W, OPP_H) ? 0xffffff : C_RED;
  if (phase == PH_OVER && p == winner) border = C_GOLD;

  setAlpha(alive ? 0.92 : 0.5);
  if (border != 0x334155) setGlow(selectable || p == turn ? 18 : 8, border);
  fillRound(x, top, OPP_W, OPP_H, 12, C_PANEL);
  setGlow(0, 0);
  strokeRound(x, top, OPP_W, OPP_H, 12, 2, border);
  setAlpha(1);

  setTextAlign(ALIGN_CENTER);
  setFont(FONT_BOLD);
  setTextMaxWidth(OPP_W - 16);
  tReset();
  tName(p);
  tDraw(cx, top + 19, 15, alive ? C_TEXT : C_DIM);
  setTextMaxWidth(0);

  for (let c = 0; c < 2; c++) {
    if (phase != PH_LOBBY && !cardVisible(p, c)) continue;
    const i = p * 2 + c;
    let glow = peekTime[i] > 0 ? C_GOLD : 0;
    if (glow == 0 && !isRevealed(p, c) && ((phase == PH_PROVE && claimant == p) || (phase == PH_LOSE && loser == p))) {
      const pulse: f32 = 0.5 + 0.5 * Mathf.sin(clock * 0.008);
      if (pulse > 0.5) glow = phase == PH_PROVE ? 0xf97316 : C_RED;
    }
    drawCard(cardX(p, c), cardY(p), OPP_CARD_W, OPP_CARD_H, phase == PH_LOBBY ? 0 : roleShown(p, c), isRevealed(p, c), glow, flipTime[i]);
  }
  if (phase != PH_LOBBY) drawCoins(cx - 30, top + 150, coins[p], 20);
  if (!alive) {
    setFont(FONT_BOLD);
    setTextAlign(ALIGN_CENTER);
    setGlow(10, 0x000000);
    text("BỊ LOẠI", cx, top + 88, 26, C_RED);
    setGlow(0, 0);
  }
  if (shieldTime[p] > 0) drawShield(cx, top + 82, shieldTime[p] / SHIELD_MS);
  seatStatus(p, cx, top + OPP_H + 16);
  if (phase == PH_LOBBY) {
    setFont(FONT_SANS);
    setTextAlign(ALIGN_CENTER);
    const ready = (readyMask & (1 << p)) != 0;
    text(ready ? "✓ sẵn sàng" : "đang tải…", cx, top + OPP_H - 10, 13, ready ? C_GREEN : C_DIM);
  }
  if (selectable && hit(x, top, OPP_W, OPP_H)) {
    cmd = CMD_TARGET;
    cmdArg = p;
  }
}

function drawShield(x: f32, y: f32, k: f32): void {
  setAlpha(min<f32>(1, k * 2) * 0.85);
  setGlow(26, C_BLUE);
  const r: f32 = 46 + (1 - k) * 10;
  fillEllipse(x, y, r * 0.8, r, 0x1e3a8a);
  strokeEllipse(x, y, r * 0.8, r, 4, C_BLUE);
  setGlow(0, 0);
  fillRect(x - 3, y - r * 0.6, 6, r * 1.2, C_BLUE);
  fillRect(x - r * 0.45, y - r * 0.2, r * 0.9, 6, C_BLUE);
  setAlpha(1);
}

function drawSelf(): void {
  const p = local;
  const alive = isAlive(p) || phase == PH_LOBBY;
  // Name, coins and turn marker on the left.
  setTextAlign(ALIGN_LEFT);
  setFont(FONT_BOLD);
  setTextMaxWidth(260);
  tReset();
  tName(p);
  tStr(" (bạn)");
  tDraw(40, 530, 22, p == turn && phase != PH_LOBBY && phase != PH_OVER ? C_GOLD : C_TEXT);
  setTextMaxWidth(0);
  if (phase != PH_LOBBY) {
    drawCoins(coinX(p), coinY(p), coins[p], 40);
    setFont(FONT_SANS);
    setTextAlign(ALIGN_LEFT);
    if (!isAlive(p)) text("Bạn đã bị loại – hãy xem tiếp!", 40, 660, 15, C_RED);
    else if (coins[p] >= MUST_COUP_COINS) text("Từ 10 xu: bắt buộc Đảo chính", 40, 660, 14, 0xfb923c);
  }
  if (phase == PH_LOBBY) return;

  const choosingLose = phase == PH_LOSE && loser == p && hiddenCount(p) > 1;
  const choosingShow = phase == PH_EXAMINE_SHOW && target == p;
  const choosingProve = phase == PH_PROVE && claimant == p;
  for (let c = 0; c < 2; c++) {
    if (!cardVisible(p, c)) continue;
    const i = p * 2 + c;
    const x = cardX(p, c);
    const lost = isRevealed(p, c);
    let glow = peekTime[i] > 0 ? C_GOLD : 0;
    const pickable = (choosingLose || choosingShow || choosingProve) && !lost;
    if (pickable) {
      const pulse: f32 = 0.5 + 0.5 * Mathf.sin(clock * 0.008);
      const tone = choosingLose ? C_RED : choosingProve ? C_GOLD : 0xf472b6;
      glow = hovered(x, SELF_CARD_Y, SELF_CARD_W, SELF_CARD_H) ? 0xffffff : (pulse > 0.5 ? tone : 0x3f2a0c);
    }
    // Lift the card a little when it can be picked.
    const lift: f32 = pickable && hovered(x, SELF_CARD_Y, SELF_CARD_W, SELF_CARD_H) ? 10 : 0;
    drawCard(x, SELF_CARD_Y - lift, SELF_CARD_W, SELF_CARD_H, roleShown(p, c), lost, glow, flipTime[i]);
    if (!lost) {
      setFont(pickable ? FONT_BOLD : FONT_SANS);
      setTextAlign(ALIGN_CENTER);
      if (choosingLose) text("bỏ lá này", x + SELF_CARD_W / 2, SELF_CARD_Y - 6, 13, C_RED);
      else if (choosingProve) text("lật lá này", x + SELF_CARD_W / 2, SELF_CARD_Y - 6, 13, C_GOLD);
      else if (choosingShow) text("cho xem lá này", x + SELF_CARD_W / 2, SELF_CARD_Y - 6, 13, 0xf472b6);
      else text("lá ẩn", x + SELF_CARD_W / 2, SELF_CARD_Y - 6, 11, C_DIM);
    }
    if (pickable && hit(x, SELF_CARD_Y, SELF_CARD_W, SELF_CARD_H)) {
      cmd = choosingLose ? CMD_LOSE : choosingProve ? CMD_PROVE : CMD_SHOW;
      cmdArg = c;
    }
  }
  if (shieldTime[p] > 0) drawShield(seatX(p), SELF_CARD_Y + 100, shieldTime[p] / SHIELD_MS);
  seatStatus(p, seatX(p), SELF_CARD_Y - 20);
  if (!alive) {
    setFont(FONT_BOLD);
    setTextAlign(ALIGN_CENTER);
    setGlow(12, 0x000000);
    text("BỊ LOẠI", seatX(p), SELF_CARD_Y + 120, 40, C_RED);
    setGlow(0, 0);
  }
}

// ---------- prompt, timer, buttons ----------

function tActionWithRole(a: i32): void {
  tStr(ACTION_NAMES[a]);
  const role = actionRole(a, variant);
  if (role > 0) {
    tStr(" (");
    tStr(ROLE_NAMES[role]);
    tStr(")");
  }
}

function drawPrompt(): void {
  setTextAlign(ALIGN_CENTER);
  setFont(FONT_BOLD);
  setTextMaxWidth(TABLE_W - 60);
  tReset();
  let color = C_TEXT;
  if (phase == PH_ACTION) {
    if (turn == local) {
      color = C_GOLD;
      if (pendingAction != 0) {
        tStr("Chọn mục tiêu cho ");
        tStr(ACTION_NAMES[pendingAction]);
      } else if (coins[local] >= MUST_COUP_COINS) {
        tStr("Bạn có từ 10 xu: bắt buộc Đảo chính!");
      } else {
        tStr("Lượt của bạn – chọn hành động");
      }
    } else {
      tStr("Lượt của ");
      tName(turn);
    }
  } else if (phase == PH_CHALLENGE) {
    tName(turn);
    tStr(": ");
    tActionWithRole(action);
    if (target != NOBODY) {
      tStr(" → ");
      tName(target);
    }
    if (canRespond()) {
      tStr(" — Bạn có tin không?");
      color = 0xfdba74;
    }
  } else if (phase == PH_BLOCK) {
    tName(turn);
    tStr(": ");
    tStr(ACTION_NAMES[action]);
    if (target != NOBODY) {
      tStr(" → ");
      tName(target);
    }
    if (canRespond()) {
      tStr(" — Bạn có muốn chặn?");
      color = 0x93c5fd;
    } else {
      tStr(" — chờ chặn…");
    }
  } else if (phase == PH_BLOCK_CHALLENGE) {
    tName(blocker);
    tStr(" chặn bằng ");
    tStr(ROLE_NAMES[claimRole]);
    if (canRespond()) {
      tStr(" — Bạn có tin không?");
      color = 0xfdba74;
    }
  } else if (phase == PH_REVEAL) {
    tName(challenger);
    tStr(" thách thức ");
    tName(claimant);
    tStr(" có ");
    tStr(ROLE_NAMES[claimRole]);
    color = 0xfdba74;
  } else if (phase == PH_PROVE) {
    if (claimant == local) {
      tStr("Bị thách thức! Chọn lá để lật – lật trúng ");
      tStr(ROLE_NAMES[claimRole]);
      tStr(" là bạn thắng");
      color = C_GOLD;
    } else {
      tName(claimant);
      tStr(" đang chọn lá để lật chứng minh ");
      tStr(ROLE_NAMES[claimRole]);
      tStr("…");
      color = 0xfdba74;
    }
  } else if (phase == PH_LOSE) {
    if (loser == local && hiddenCount(local) > 1) {
      if (loseCause == CAUSE_ASSASSINATED) tStr("Bạn bị ám sát – chọn lá bài sẽ chết");
      else if (loseCause == CAUSE_COUP) tStr("Bạn bị đảo chính – chọn lá bài sẽ chết");
      else if (loseCause == CAUSE_CHALLENGE) tStr("Thách thức sai – chọn lá bài sẽ mất");
      else tStr("Bạn mất 1 ảnh hưởng – chọn lá bài sẽ mất");
      color = C_RED;
    } else {
      tName(loser);
      tStr(" mất 1 ảnh hưởng");
      if (loseCause == CAUSE_CHALLENGE) tStr(" (thách thức sai)");
      else if (loseCause == CAUSE_BLUFF) tStr(" (bị lật tẩy)");
      else if (loseCause == CAUSE_ASSASSINATED) tStr(" (bị ám sát)");
      else if (loseCause == CAUSE_COUP) tStr(" (bị đảo chính)");
    }
  } else if (phase == PH_EXCHANGE) {
    if (turn == local) {
      tStr("Chọn ");
      tNum(keepCount);
      tStr(" lá để giữ lại");
      color = C_GREEN;
    } else {
      tName(turn);
      tStr(" đang đổi bài…");
    }
  } else if (phase == PH_EXAMINE_SHOW) {
    if (target == local) {
      tStr("Chọn 1 lá cho ");
      tName(turn);
      tStr(" xem");
      color = 0xf472b6;
    } else {
      tName(target);
      tStr(" đang chọn lá cho ");
      tName(turn);
      tStr(" xem…");
    }
  } else if (phase == PH_EXAMINE_DECIDE) {
    if (turn == local) {
      tStr("Lá của ");
      tName(target);
      tStr(": trả lại hay buộc đổi?");
      color = 0xf472b6;
    } else {
      tName(turn);
      tStr(" đang xem bài của ");
      tName(target);
    }
  } else if (phase == PH_OVER) {
    tName(winner);
    tStr(" chiến thắng!");
    color = C_GOLD;
  }
  setGlow(8, 0x000000);
  tDraw(TABLE_W / 2, PROMPT_Y, 19, color);
  setGlow(0, 0);
  setTextMaxWidth(0);

  // Countdown bar for the current decision.
  if (timerTotal > 0 && phase != PH_REVEAL) {
    const k = min<f32>(1, timerLeft / timerTotal);
    const bw: f32 = 360;
    const bx = TABLE_W / 2 - bw / 2;
    fillRound(bx, PROMPT_Y + 10, bw, 6, 3, 0x1f2937);
    const col = k > 0.5 ? C_GREEN : k > 0.25 ? C_GOLD : C_RED;
    fillRound(bx, PROMPT_Y + 10, bw * k, 6, 3, col);
  }
}

function drawActionButtons(): void {
  if (phase != PH_ACTION || turn != local || !isAlive(local)) return;
  if (pendingAction != 0) {
    button(TABLE_W / 2 - 90, BUTTON_Y + 20, 180, 40, "Hủy", "", C_DIM, true, CMD_CANCEL, 0);
    return;
  }
  const mustCoup = coins[local] >= MUST_COUP_COINS;
  const n = variant != 0 ? 8 : 7;
  const perRow = 4;
  const bw: f32 = 214;
  const bh: f32 = 42;
  const gap: f32 = 10;
  for (let i = 0; i < n; i++) {
    const a = i + 1;
    const row = i / perRow;
    const col = i % perRow;
    const inRow = row == 0 ? perRow : n - perRow;
    const rowW = <f32>inRow * bw + <f32>(inRow - 1) * gap;
    const x = TABLE_W / 2 - rowW / 2 + <f32>col * (bw + gap);
    const y = BUTTON_Y + <f32>row * (bh + gap);
    const role = actionRole(a, variant);
    const enabled = coins[local] >= actionCost(a) && (!mustCoup || a == A_COUP);
    const color = role > 0 ? ROLE_COLORS[role] : a == A_COUP ? 0xf97316 : C_DIM;
    buttonAction(x, y, bw, bh, a, color, enabled);
  }
}

function buttonAction(x: f32, y: f32, w: f32, h: f32, a: i32, color: i32, enabled: bool): void {
  const role = actionRole(a, variant);
  // Sub-label: effect plus the claimed role, e.g. "+3 xu · Công Tước".
  button(x, y, w, h, ACTION_NAMES[a], role > 0 ? roleHint(a) : ACTION_HINTS[a], color, enabled, CMD_ACTION, a);
}

// Prebuilt sub-labels (string concatenation would allocate).
function roleHint(a: i32): string {
  if (a == A_TAX) return "+3 xu · Công Tước";
  if (a == A_ASSASSINATE) return "-3 xu · Sát Thủ";
  if (a == A_STEAL) return "lấy 2 xu · Đại Úy";
  if (a == A_EXCHANGE) return variant != 0 ? "đổi 1 lá · Điều Tra Viên" : "rút 2 lá · Đại Sứ";
  if (a == A_EXAMINE) return "xem 1 lá · Điều Tra Viên";
  return "";
}

function drawResponseButtons(): void {
  if (!canRespond()) return;
  const y = BUTTON_Y + 14;
  const bh: f32 = 48;
  if (phase == PH_CHALLENGE || phase == PH_BLOCK_CHALLENGE) {
    button(TABLE_W / 2 - 230, y, 220, bh, "THÁCH THỨC!", "lật bài nếu nói dối", C_RED, true, CMD_CHALLENGE, 0);
    button(TABLE_W / 2 + 10, y, 220, bh, "Cho qua", "tin lời", C_DIM, true, CMD_PASS, 0);
    return;
  }
  if (phase == PH_BLOCK) {
    // Up to two blocking roles, then "accept".
    let n = 0;
    const roleA = action == A_FOREIGN_AID ? R_DUKE : action == A_ASSASSINATE ? R_CONTESSA : R_CAPTAIN;
    const roleB = action == A_STEAL ? (variant != 0 ? R_INQUISITOR : R_AMBASSADOR) : 0;
    n = roleB > 0 ? 3 : 2;
    const bw: f32 = 210;
    const total = <f32>n * bw + <f32>(n - 1) * 12;
    let x = TABLE_W / 2 - total / 2;
    if (canBlockWith(action, roleA, variant)) {
      button(x, y, bw, bh, "CHẶN", ROLE_NAMES[roleA], ROLE_COLORS[roleA], true, CMD_BLOCK, roleA);
      x += bw + 12;
    }
    if (roleB > 0) {
      button(x, y, bw, bh, "CHẶN", ROLE_NAMES[roleB], ROLE_COLORS[roleB], true, CMD_BLOCK, roleB);
      x += bw + 12;
    }
    button(x, y, bw, bh, "Chấp nhận", "không chặn", C_DIM, true, CMD_PASS, 0);
  }
}

// ---------- modals ----------

function dimTable(alpha: f32): void {
  setAlpha(alpha);
  fillRect(0, 0, TABLE_W, H, 0x000000);
  setAlpha(1);
}

function drawExchangeModal(): void {
  if (phase != PH_EXCHANGE || turn != local || poolCount == 0) return;
  dimTable(0.72);
  const cw: f32 = 150;
  const ch: f32 = 269;
  const gap: f32 = 22;
  const total = <f32>poolCount * cw + <f32>(poolCount - 1) * gap;
  const x0 = TABLE_W / 2 - total / 2;
  const y0: f32 = 130;
  setTextAlign(ALIGN_CENTER);
  setFont(FONT_BOLD);
  tReset();
  tStr("ĐỔI BÀI – chọn ");
  tNum(keepCount);
  tStr(" lá để giữ");
  tDraw(TABLE_W / 2, 100, 26, C_GREEN);
  let selected = 0;
  for (let i = 0; i < poolCount; i++) {
    const x = x0 + <f32>i * (cw + gap);
    const keep = (keepMask & (1 << i)) != 0;
    if (keep) selected++;
    const lift: f32 = keep ? 16 : 0;
    drawCard(x, y0 - lift, cw, ch, pool[i], false, keep ? C_GREEN : (hovered(x, y0, cw, ch) ? 0x475569 : 0), 0);
    setFont(FONT_SANS);
    setTextAlign(ALIGN_CENTER);
    text(keep ? "✓ GIỮ" : "trả lại", x + cw / 2, y0 + ch + 22, 15, keep ? C_GREEN : C_DIM);
    if (hit(x, y0 - lift, cw, ch)) {
      cmd = CMD_POOL;
      cmdArg = i;
    }
  }
  button(TABLE_W / 2 - 110, y0 + ch + 44, 220, 44, "Xác nhận", "", C_GREEN, selected == keepCount, CMD_EXCHANGE, 0);
}

function drawExamineModal(): void {
  if (phase != PH_EXAMINE_DECIDE || turn != local || shownRole == 0) return;
  dimTable(0.72);
  setTextAlign(ALIGN_CENTER);
  setFont(FONT_BOLD);
  tReset();
  tStr("THẨM VẤN ");
  tName(target);
  tDraw(TABLE_W / 2, 92, 26, 0xf472b6);
  const cw: f32 = 170;
  const ch: f32 = 305;
  drawCard(TABLE_W / 2 - cw / 2, 112, cw, ch, shownRole, false, 0xf472b6, 0);
  button(TABLE_W / 2 - 230, 440, 220, 46, "Trả lại", "giữ nguyên lá này", C_DIM, true, CMD_DECIDE, 0);
  button(TABLE_W / 2 + 10, 440, 220, 46, "Buộc đổi bài", "lá này về bộ bài", 0xf472b6, true, CMD_DECIDE, 1);
}

// ---------- lobby / game over ----------

const LOBBY_ROLES: StaticArray<i32> = [R_DUKE, R_ASSASSIN, R_CAPTAIN, R_AMBASSADOR, R_CONTESSA];

function drawLobby(): void {
  setTextAlign(ALIGN_CENTER);
  setFont(FONT_BOLD);
  setGlow(24, C_GOLD);
  text("QUYỀN LỰC NGẦM", TABLE_W / 2, 238, 46, C_GOLD);
  setGlow(0, 0);
  setFont(FONT_SANS);
  text("Lừa gạt, thách thức, đảo chính – người cuối cùng còn ảnh hưởng sẽ thắng.", TABLE_W / 2, 266, 15, C_DIM);

  // Showcase of the court cards in this deck.
  const cw: f32 = 82;
  const ch: f32 = 147;
  const x0 = TABLE_W / 2 - (5 * cw + 4 * 12) / 2;
  for (let i = 0; i < 5; i++) {
    let role = LOBBY_ROLES[i];
    if (role == R_AMBASSADOR && chosenVariantShown() != 0) role = R_INQUISITOR;
    drawCard(x0 + <f32>i * (cw + 12), 286, cw, ch, role, false, 0, 0);
  }

  if (!gotState) {
    text("Đang kết nối với chủ phòng…", TABLE_W / 2, 470, 16, C_DIM);
    return;
  }
  if (isDealer) {
    const label = chosenVariant != 0 ? "Bộ bài: Điều Tra Viên" : "Bộ bài: Cơ bản";
    const sub = chosenVariant != 0 ? "Điều Tra Viên thay Đại Sứ" : "Đại Sứ (bấm để đổi)";
    button(TABLE_W / 2 - 250, 446, 240, 46, label, sub, chosenVariant != 0 ? 0xf472b6 : 0x34d399, true, CMD_VARIANT, 0);
    const allReady = readyMask == (1 << count) - 1;
    const canStart = count >= 2 && allReady;
    button(TABLE_W / 2 + 10, 446, 240, 46, phase == PH_OVER ? "VÁN MỚI" : "BẮT ĐẦU", canStart ? "chia bài!" : count < 2 ? "cần ít nhất 2 người" : "chờ mọi người tải xong", C_GOLD, canStart, CMD_START, 0);
  } else {
    setFont(FONT_SANS);
    setTextAlign(ALIGN_CENTER);
    setFont(FONT_BOLD);
    text(chosenVariant != 0 ? "Bộ bài: Điều Tra Viên" : "Bộ bài: Cơ bản", TABLE_W / 2, 462, 18, chosenVariant != 0 ? 0xf472b6 : 0x34d399);
    setFont(FONT_SANS);
    text("Chờ chủ phòng chọn bộ bài và bắt đầu…", TABLE_W / 2, 486, 16, C_DIM);
  }
}

function chosenVariantShown(): i32 {
  return chosenVariant;
}

function drawGameOver(): void {
  if (phase != PH_OVER) return;
  if (isDealer) {
    button(TABLE_W / 2 - 250, BUTTON_Y + 14, 240, 46, chosenVariant != 0 ? "Bộ bài: Điều Tra Viên" : "Bộ bài: Cơ bản", "bấm để đổi", chosenVariant != 0 ? 0xf472b6 : 0x34d399, true, CMD_VARIANT, 0);
    const allReady = readyMask == (1 << count) - 1;
    button(TABLE_W / 2 + 10, BUTTON_Y + 14, 240, 46, "VÁN MỚI", "chia lại bài", C_GOLD, allReady && count >= 2, CMD_START, 0);
  } else {
    setFont(FONT_SANS);
    setTextAlign(ALIGN_CENTER);
    text(chosenVariant != 0 ? "Chờ chủ phòng mở ván mới… (bộ bài: Điều Tra Viên)" : "Chờ chủ phòng mở ván mới… (bộ bài: Cơ bản)", TABLE_W / 2, BUTTON_Y + 40, 16, C_DIM);
  }
}

// ---------- log panel ----------

function tLogLine(i: i32): i32 {
  const ev = logEv[i];
  const a = logA[i];
  const b = logB[i];
  const role = logRole[i];
  const amount = logAmount[i];
  if (ev == EV_START) {
    tStr("— Ván mới: ");
    tName(a);
    tStr(" đi trước —");
    return C_GOLD;
  }
  if (ev == EV_DECLARE) {
    tName(a);
    tStr(": ");
    tStr(ACTION_NAMES[role]);
    if (amount > 0) {
      tStr(" (");
      tStr(ROLE_NAMES[amount]);
      tStr(")");
    }
    if (b != NOBODY) {
      tStr(" → ");
      tName(b);
    }
    return C_TEXT;
  }
  if (ev == EV_CHALLENGE) {
    tName(a);
    tStr(" thách thức ");
    tName(b);
    return 0xfdba74;
  }
  if (ev == EV_TRUTH) {
    tName(a);
    tStr(" có ");
    tStr(ROLE_NAMES[role]);
    tStr(" – nói thật!");
    return C_GOLD;
  }
  if (ev == EV_BLUFF) {
    tName(a);
    tStr(" lật ra ");
    tStr(ROLE_NAMES[amount]);
    tStr(", không phải ");
    tStr(ROLE_NAMES[role]);
    tStr("!");
    return 0xfca5a5;
  }
  if (ev == EV_BLOCK) {
    tName(a);
    tStr(" chặn bằng ");
    tStr(ROLE_NAMES[role]);
    return 0x93c5fd;
  }
  if (ev == EV_BLOCKED) {
    tStr("Hành động của ");
    tName(a);
    tStr(" bị chặn");
    return 0x93c5fd;
  }
  if (ev == EV_LOSE) {
    tName(a);
    tStr(" mất ");
    tStr(ROLE_NAMES[role]);
    return C_RED;
  }
  if (ev == EV_ELIMINATED) {
    tName(a);
    tStr(" bị loại!");
    return C_RED;
  }
  if (ev == EV_EXCHANGE) {
    tName(a);
    tStr(amount > 0 ? " rút bài để đổi" : " trả bài về bộ");
    return C_GREEN;
  }
  if (ev == EV_EXAMINE) {
    tName(a);
    tStr(" thẩm vấn ");
    tName(b);
    return 0xf9a8d4;
  }
  if (ev == EV_FORCE_SWAP) {
    tName(a);
    tStr(" buộc ");
    tName(b);
    tStr(" đổi 1 lá");
    return 0xf9a8d4;
  }
  if (ev == EV_EXAMINE_RETURN) {
    tName(a);
    tStr(" trả lại lá cho ");
    tName(b);
    return 0xf9a8d4;
  }
  if (ev == EV_ACTION_FAIL) {
    tStr("Hành động của ");
    tName(a);
    tStr(" thất bại");
    return 0xfca5a5;
  }
  if (ev == EV_WIN) {
    tName(a);
    tStr(" CHIẾN THẮNG!");
    return C_GOLD;
  }
  return C_DIM;
}

function drawLog(): void {
  setAlpha(0.82);
  fillRound(LOG_X, 10, W - LOG_X - 10, H - 20, 12, C_PANEL);
  setAlpha(1);
  strokeRound(LOG_X, 10, W - LOG_X - 10, H - 20, 12, 1.5, 0x1f2937);
  setTextAlign(ALIGN_LEFT);
  setFont(FONT_BOLD);
  text("NHẬT KÝ", LOG_X + 16, 38, 15, C_GOLD);
  setFont(FONT_SANS);
  setTextAlign(ALIGN_RIGHT);
  tReset();
  tNum(count);
  tStr(" người chơi");
  tDraw(W - 26, 38, 12, C_DIM);

  // Newest at the bottom.
  const lineH: f32 = 21;
  const maxLines = 30;
  const shown = min(logCount, min(LOG_MAX, maxLines));
  setTextAlign(ALIGN_LEFT);
  setTextMaxWidth(W - LOG_X - 40);
  for (let k = 0; k < shown; k++) {
    const idx = (logCount - shown + k) % LOG_MAX;
    tReset();
    const color = tLogLine(idx);
    const y: f32 = 66 + <f32>k * lineH;
    const age = shown - 1 - k;
    setAlpha(age == 0 ? 1 : max<f32>(0.45, 1 - <f32>age * 0.04));
    tDraw(LOG_X + 16, y, 13, color);
  }
  setAlpha(1);
  setTextMaxWidth(0);

  // Hint at the bottom of the panel.
  setFont(FONT_SANS);
  setTextAlign(ALIGN_LEFT);
  text("Di chuột lên lá bài để xem rõ.", LOG_X + 16, H - 24, 12, 0x6b7280);
}

function drawPreview(): void {
  if (hoverRole <= 0) return;
  const w: f32 = 270;
  const h: f32 = 484;
  const x = LOG_X + (W - LOG_X - 10) / 2 - w / 2;
  const y: f32 = 60;
  setAlpha(0.85);
  fillRound(LOG_X, 10, W - LOG_X - 10, H - 20, 12, 0x000000);
  setAlpha(1);
  setGlow(30, ROLE_COLORS[hoverRole]);
  drawImage(hoverRole, x, y, w, h);
  setGlow(0, 0);
  setTextAlign(ALIGN_CENTER);
  setFont(FONT_BOLD);
  text(ROLE_NAMES[hoverRole], x + w / 2, y + h + 34, 22, ROLE_COLORS[hoverRole]);
}

// ---------- frame ----------

export function viewRender(): void {
  hoverRole = 0;
  drawTable();
  for (let p = 0; p < count; p++) if (p != local) drawOpponent(p);
  if (phase == PH_LOBBY) {
    drawLobby();
  } else {
    drawPrompt();
    drawActionButtons();
    drawResponseButtons();
    drawGameOver();
  }
  drawSelf();
  fxRenderWorld();
  drawExchangeModal();
  drawExamineModal();
  setOrigin(0, 0);
  drawLog();
  drawPreview();
  fxRenderOverlay();
  clickPending = false;
}

// ---------- test hooks ----------

export function viewDebugNextVariant(): i32 {
  return chosenVariant;
}
/** Presses the lobby deck button until the shown deck is `v`. */
export function viewDebugSetVariant(v: i32): void {
  if ((chosenVariant != 0) != (v != 0)) { cmd = CMD_VARIANT; cmdArg = 0; runCommand(); }
}
export function viewDebugStart(): void {
  cmd = CMD_START;
  cmdArg = 0;
  runCommand();
}
export function viewDebugPhase(): i32 {
  return phase;
}
export function viewDebugRole(p: i32, c: i32): i32 {
  return roles[p * 2 + c];
}
export function viewDebugCoins(p: i32): i32 {
  return coins[p];
}
export function viewDebugPool(i: i32): i32 {
  return i < poolCount ? pool[i] : 0;
}
export function viewDebugShown(): i32 {
  return shownRole;
}
export function viewDebugLogCount(): i32 {
  return logCount;
}
export function viewDebugClick(x: f32, y: f32): void {
  viewPointer(x, y, 1);
  viewPointer(x, y, 0);
}
