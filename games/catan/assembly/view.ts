// Canvas 1280x720 renderer and input handler for Đảo Catan.

import {
  BOARD_CX, BOARD_CY, EDGE_ANGLE, EDGE_V0, EDGE_V1, EDGE_X, EDGE_Y, HEX_NUMBER,
  HEX_TERRAIN, HEX_X, HEX_Y, PORT_EDGE, PORT_TYPE, PORT_X, PORT_Y, VERT_ADJ_E,
  VERT_ADJ_V_COUNT, VERT_PORT, VERT_X, VERT_Y, applyPortsToBoard, edgeCount,
  hexCount, hexRadius, initTopology, isExtended, numberPips, portCount,
  vertexCount,
} from "./board";
import { dealerHandle } from "./dealer";
import {
  HEX_GLOW_T, RES_DOCK_BOUNCE, VERT_POP_T, blockedShakeT, diceRollT, fxSeed,
  renderFxOverlay, renderFxWorld, resetFx, robberFromX, robberFromY, robberJumpT,
  robberToX, robberToY, shakeT, spawnJumpingResource, triggerEventFx,
  triggerRobberBlock, triggerRobberMove, updateFx,
} from "./fx";
import {
  ALIGN_CENTER, ALIGN_LEFT, ALIGN_RIGHT, FONT_BOLD, FONT_MONO, FONT_SANS,
  SND_BUZZER, SND_CANCEL, SND_MOVE, SND_TICK, drawImage, drawImageRot,
  fillEllipse, fillRect, fillRound, hostClear, netSendReliable, playSound,
  setAlpha, setFont, setGlow, setOrigin, setTextAlign, setTextMaxWidth,
  strokeEllipse, strokeRound, tDraw, tNum, tReset, tStr, text,
} from "./host";
import { tName } from "./names";
import {
  canPlaceRoad, canPlaceSettlement, canUpgradeCity, tradeRatioFor,
} from "./rules";
import {
  BLD_CITY, BLD_NONE, BLD_SETTLEMENT, DEV_KNIGHT, DEV_MONOPOLY, DEV_ROAD_BUILDING,
  DEV_VP, DEV_YEAR_OF_PLENTY, EV_NONE, EV_PRODUCTION, EV_ROBBER, EV_STEAL,
  IMG_CITY_BASE, IMG_HEX_BASE, IMG_RES_BASE, IMG_ROAD_BASE, IMG_ROBBER,
  IMG_SET_BASE, MAX_CITIES, MAX_EDGES, MAX_PLAYERS, MAX_PORTS, MAX_ROADS,
  MAX_SETTLEMENTS, MAX_VERTICES, MSG_BUILD_CITY, MSG_BUILD_ROAD,
  MSG_BUILD_SETTLEMENT, MSG_BUY_DEV, MSG_DISCARD, MSG_END_TURN, MSG_HELLO,
  MSG_MARITIME_TRADE, MSG_MOVE_ROBBER, MSG_PLAY_DEV, MSG_REMATCH, MSG_REROLL_MAP,
  MSG_ROLL, MSG_STEAL_TARGET, MSG_TOGGLE_EXTENDED, MSG_TRADE_CANCEL,
  MSG_TRADE_OFFER, MSG_TRADE_RESPOND, NO_OWNER, NUM_DEV, NUM_RES, OFF_ARMY_OWNER,
  OFF_BANK, OFF_BOTS, OFF_CITIES_BUILT, OFF_DEV_COUNTS, OFF_DEV_DECK_LEFT,
  OFF_DEV_PLAYED, OFF_DIE1, OFF_DIE2, OFF_DISCARD_OWED, OFF_EDGE_OWNER,
  OFF_EV_ACTOR, OFF_EV_ARG0, OFF_EV_ARG1, OFF_EV_SEQ, OFF_EV_TARGET, OFF_EV_TYPE,
  OFF_EXTENDED, OFF_FREE_ROADS, OFF_HEX_NUMBER, OFF_HEX_TERRAIN, OFF_KNIGHTS,
  OFF_LAST_SETUP_V, OFF_LONGEST_OWNER, OFF_MAP_GEN, OFF_MY_DEV, OFF_MY_DEV_NEW,
  OFF_MY_RES, OFF_PHASE, OFF_PORT_EDGE, OFF_PORT_TYPE, OFF_PROD_COUNT,
  OFF_PROD_LIST, OFF_PUBLIC_VP, OFF_RES_COUNTS, OFF_REVEAL_VP, OFF_ROAD_LENS,
  OFF_ROADS_BUILT, OFF_ROBBER_BLOCKED, OFF_ROBBER_HEX, OFF_SEATS, OFF_SETS_BUILT,
  OFF_SETUP_STEP, OFF_TRADE_ACTIVE, OFF_TRADE_FROM, OFF_TRADE_GIVE, OFF_TRADE_WANT,
  OFF_TURN, OFF_TURN_TIMER, OFF_VERTEX_PACK, OFF_WINNER, PH_DISCARD, PH_GAME_OVER, PH_MAIN,
  PH_ROAD_BUILDING, PH_ROBBER_MOVE, PH_ROBBER_STEAL, PH_ROLL, PH_SETUP_ROAD,
  PH_SETUP_SETTLEMENT, PORT_3TO1, PORT_NONE, PORT_WOOD, RES_BRICK, RES_ORE,
  RES_SHEEP, RES_WHEAT, RES_WOOD, WIN_VP,
} from "./shared";

const W: f32 = 1280;
const H: f32 = 720;

const MODE_NONE: i32 = 0;
const MODE_ROAD: i32 = 1;
const MODE_SETTLEMENT: i32 = 2;
const MODE_CITY: i32 = 3;

const MODAL_NONE: i32 = 0;
const MODAL_MARITIME: i32 = 1;
const MODAL_TRADE_OFFER: i32 = 2;
const MODAL_YOP: i32 = 3;
const MODAL_MONOPOLY: i32 = 4;

const ACTION_X: f32 = 1004;
const ACTION_W: f32 = 254;
const ACTION_ROAD_Y: f32 = 196;
const ACTION_SETTLEMENT_Y: f32 = 238;
const ACTION_CITY_Y: f32 = 280;
const ACTION_DEV_Y: f32 = 322;
const ACTION_TRADE_Y: f32 = 366;
const ACTION_END_Y: f32 = 412;
const ACTION_TRADE_SECOND_X: f32 = 1136;
const ACTION_TRADE_W: f32 = 122;

const SEAT_COLORS: StaticArray<i32> = [0xef4444, 0x3b82f6, 0xf59e0b, 0x10b981, 0xa855f7, 0x06b6d4];
const RES_NAMES: StaticArray<string> = ["Gỗ", "Gạch", "Cừu", "Lúa", "Đá"];
const RES_COLORS: StaticArray<i32> = [0x22c55e, 0xf97316, 0xa3e635, 0xfacc15, 0x94a3b8];
const DEV_NAMES: StaticArray<string> = ["Hiệp Sĩ", "Thẻ Điểm (+1)", "Mở Đường", "Năm Phong Phú", "Độc Quyền"];

// Client state mirror
let localSeat: i32 = 0;
let seatCount: i32 = 4;
let soloBots: bool = true;
let hasState: bool = false;
let phase: i32 = PH_SETUP_SETTLEMENT;
let turn: i32 = 0;
let turnTimerSeconds: i32 = 0;
let setupStep: i32 = 0;
let lastSetupVertex: i32 = 0;
let die1: i32 = 0;
let die2: i32 = 0;
let robberHex: i32 = 0;
let prevRobberHex: i32 = -1;
let robberBlockedHex: i32 = NO_OWNER;
let longestOwner: i32 = NO_OWNER;
let armyOwner: i32 = NO_OWNER;
let winner: i32 = NO_OWNER;
let devPlayed: bool = false;
let freeRoadsLeft: i32 = 0;
let devDeckLeft: i32 = 25;
let lastEvSeq: i32 = -1;
let evType: i32 = EV_NONE;
let evActor: i32 = 0;
let evTarget: i32 = NO_OWNER;
let evArg0: i32 = 0;
let evArg1: i32 = 0;
let lastMapGen: i32 = -1;

const BANK = new StaticArray<i32>(NUM_RES);
const RES_COUNTS = new StaticArray<i32>(MAX_PLAYERS);
const DEV_COUNTS = new StaticArray<i32>(MAX_PLAYERS);
const KNIGHTS = new StaticArray<i32>(MAX_PLAYERS);
const ROAD_LENS = new StaticArray<i32>(MAX_PLAYERS);
const PUBLIC_VP = new StaticArray<i32>(MAX_PLAYERS);
const REVEAL_VP = new StaticArray<i32>(MAX_PLAYERS);
const DISCARD_OWED = new StaticArray<i32>(MAX_PLAYERS);
const ROADS_BUILT = new StaticArray<i32>(MAX_PLAYERS);
const SETS_BUILT = new StaticArray<i32>(MAX_PLAYERS);
const CITIES_BUILT = new StaticArray<i32>(MAX_PLAYERS);

const MY_RES = new StaticArray<i32>(NUM_RES);
const MY_DEV = new StaticArray<i32>(NUM_DEV);
const MY_DEV_NEW = new StaticArray<i32>(NUM_DEV);

const V_BLD = new StaticArray<u8>(MAX_VERTICES);
const V_OWN = new StaticArray<u8>(MAX_VERTICES);
const E_OWN = new StaticArray<u8>(MAX_EDGES);

let tradeActive: bool = false;
let tradeFrom: i32 = 0;
const TRADE_GIVE = new StaticArray<i32>(NUM_RES);
const TRADE_WANT = new StaticArray<i32>(NUM_RES);

// UI Interaction State
let buildMode: i32 = MODE_NONE;
let modal: i32 = MODAL_NONE;
let tradeIgnoredSeq: i32 = -1;

const DISCARD_SEL = new StaticArray<i32>(NUM_RES);
const OFFER_GIVE = new StaticArray<i32>(NUM_RES);
const OFFER_WANT = new StaticArray<i32>(NUM_RES);
let marGive: i32 = RES_WOOD;
let marWant: i32 = RES_ORE;
let yopPick0: i32 = -1;
let yopPick1: i32 = -1;
let monoPick: i32 = RES_ORE;

let px: f32 = -1;
let py: f32 = -1;
let prevBtn: i32 = 0;
let prevKeys: i32 = 0;
let clock: f32 = 0;
let helloTimer: f32 = 0;

const MSG_BUF: usize = memory.data(32);

function sendToDealer(len: i32): void {
  if (localSeat == 0) dealerHandle(0, MSG_BUF, len);
  else netSendReliable(0, MSG_BUF, len);
}

function sendSimple(op: i32): void {
  store<u8>(MSG_BUF, <u8>op, 0);
  sendToDealer(1);
}

function sendByte1(op: i32, a: i32): void {
  store<u8>(MSG_BUF, <u8>op, 0);
  store<u8>(MSG_BUF, <u8>a, 1);
  sendToDealer(2);
}

function hitRect(x: f32, y: f32, w: f32, h: f32): bool {
  return px >= x && px <= x + w && py >= y && py <= y + h;
}

function playerCardY(p: i32): f32 {
  const step: f32 = seatCount <= 4 ? 140 : 96;
  return 14 + <f32>p * step;
}

function playerCardH(): f32 {
  return seatCount <= 4 ? 128 : 88;
}

function resCardX(r: i32): f32 {
  return 247 + <f32>r * 148;
}

function targetAnchorX(seat: i32, r: i32): f32 {
  return seat == localSeat ? (resCardX(r) + 69) : 120;
}

function targetAnchorY(seat: i32): f32 {
  return seat == localSeat ? 656 : (playerCardY(seat) + playerCardH() * 0.5);
}

// ---------- State Sync ----------

export function viewInit(local: i32, players: i32): void {
  localSeat = local;
  soloBots = players == 1;
  seatCount = soloBots ? 4 : max(2, min(MAX_PLAYERS, players));
  hasState = false;
  lastEvSeq = -1;
  lastMapGen = -1;
  prevRobberHex = -1;
  buildMode = MODE_NONE;
  modal = MODAL_NONE;
  helloTimer = 0;
  initTopology(seatCount >= 5);
  resetFx();
}

export function viewOnState(ptr: usize, len: i32): void {
  if (len < 389) return;
  hasState = true;
  phase = <i32>load<u8>(ptr + OFF_PHASE);
  seatCount = <i32>load<u8>(ptr + OFF_SEATS);
  soloBots = load<u8>(ptr + OFF_BOTS) != 0;
  const ext = load<u8>(ptr + OFF_EXTENDED) != 0;
  if (ext != isExtended) initTopology(ext);

  turn = <i32>load<u8>(ptr + OFF_TURN);
  turnTimerSeconds = <i32>load<u16>(ptr + OFF_TURN_TIMER);
  setupStep = <i32>load<u8>(ptr + OFF_SETUP_STEP);
  lastSetupVertex = <i32>load<u8>(ptr + OFF_LAST_SETUP_V);
  die1 = <i32>load<u8>(ptr + OFF_DIE1);
  die2 = <i32>load<u8>(ptr + OFF_DIE2);
  const newRobber = <i32>load<u8>(ptr + OFF_ROBBER_HEX);
  robberBlockedHex = <i32>load<u8>(ptr + OFF_ROBBER_BLOCKED);
  longestOwner = <i32>load<u8>(ptr + OFF_LONGEST_OWNER);
  armyOwner = <i32>load<u8>(ptr + OFF_ARMY_OWNER);
  winner = <i32>load<u8>(ptr + OFF_WINNER);
  devPlayed = load<u8>(ptr + OFF_DEV_PLAYED) != 0;
  freeRoadsLeft = <i32>load<u8>(ptr + OFF_FREE_ROADS);
  devDeckLeft = <i32>load<u8>(ptr + OFF_DEV_DECK_LEFT);

  for (let r = 0; r < NUM_RES; r++) BANK[r] = <i32>load<u8>(ptr + OFF_BANK + <usize>r);
  for (let p = 0; p < seatCount; p++) {
    RES_COUNTS[p] = <i32>load<u8>(ptr + OFF_RES_COUNTS + <usize>p);
    DEV_COUNTS[p] = <i32>load<u8>(ptr + OFF_DEV_COUNTS + <usize>p);
    KNIGHTS[p] = <i32>load<u8>(ptr + OFF_KNIGHTS + <usize>p);
    ROAD_LENS[p] = <i32>load<u8>(ptr + OFF_ROAD_LENS + <usize>p);
    PUBLIC_VP[p] = <i32>load<u8>(ptr + OFF_PUBLIC_VP + <usize>p);
    REVEAL_VP[p] = <i32>load<u8>(ptr + OFF_REVEAL_VP + <usize>p);
    DISCARD_OWED[p] = <i32>load<u8>(ptr + OFF_DISCARD_OWED + <usize>p);
    ROADS_BUILT[p] = <i32>load<u8>(ptr + OFF_ROADS_BUILT + <usize>p);
    SETS_BUILT[p] = <i32>load<u8>(ptr + OFF_SETS_BUILT + <usize>p);
    CITIES_BUILT[p] = <i32>load<u8>(ptr + OFF_CITIES_BUILT + <usize>p);
  }
  for (let r = 0; r < NUM_RES; r++) MY_RES[r] = <i32>load<u8>(ptr + OFF_MY_RES + <usize>r);
  for (let d = 0; d < NUM_DEV; d++) {
    MY_DEV[d] = <i32>load<u8>(ptr + OFF_MY_DEV + <usize>d);
    MY_DEV_NEW[d] = <i32>load<u8>(ptr + OFF_MY_DEV_NEW + <usize>d);
  }

  const prevTrade = tradeActive;
  tradeActive = load<u8>(ptr + OFF_TRADE_ACTIVE) != 0;
  tradeFrom = <i32>load<u8>(ptr + OFF_TRADE_FROM);
  for (let r = 0; r < NUM_RES; r++) {
    TRADE_GIVE[r] = <i32>load<u8>(ptr + OFF_TRADE_GIVE + <usize>r);
    TRADE_WANT[r] = <i32>load<u8>(ptr + OFF_TRADE_WANT + <usize>r);
  }
  if (!tradeActive && prevTrade) tradeIgnoredSeq = -1;

  for (let h = 0; h < hexCount; h++) {
    HEX_TERRAIN[h] = load<u8>(ptr + OFF_HEX_TERRAIN + <usize>h);
    HEX_NUMBER[h] = load<u8>(ptr + OFF_HEX_NUMBER + <usize>h);
  }
  for (let i = 0; i < portCount; i++) {
    PORT_EDGE[i] = load<u8>(ptr + OFF_PORT_EDGE + <usize>i);
    PORT_TYPE[i] = load<u8>(ptr + OFF_PORT_TYPE + <usize>i);
  }
  applyPortsToBoard();

  for (let v = 0; v < vertexCount; v++) {
    const pack = <i32>load<u8>(ptr + OFF_VERTEX_PACK + <usize>v);
    if (pack == NO_OWNER) {
      V_BLD[v] = <u8>BLD_NONE;
      V_OWN[v] = <u8>NO_OWNER;
    } else {
      V_BLD[v] = <u8>(pack >> 4);
      V_OWN[v] = <u8>(pack & 0x0f);
    }
  }
  for (let e = 0; e < edgeCount; e++) {
    E_OWN[e] = load<u8>(ptr + OFF_EDGE_OWNER + <usize>e);
  }

  // Clear temporary build mode when turn or phase transitions away
  if (phase != PH_MAIN || turn != localSeat) {
    buildMode = MODE_NONE;
    if (modal == MODAL_MARITIME || modal == MODAL_TRADE_OFFER || modal == MODAL_YOP || modal == MODAL_MONOPOLY) {
      modal = MODAL_NONE;
    }
  }
  if (phase != PH_DISCARD || DISCARD_OWED[localSeat] <= 0) {
    for (let r = 0; r < NUM_RES; r++) DISCARD_SEL[r] = 0;
  }

  const seq = <i32>load<u16>(ptr + OFF_EV_SEQ);
  evType = <i32>load<u8>(ptr + OFF_EV_TYPE);
  evActor = <i32>load<u8>(ptr + OFF_EV_ACTOR);
  evTarget = <i32>load<u8>(ptr + OFF_EV_TARGET);
  evArg0 = <i32>load<u8>(ptr + OFF_EV_ARG0);
  evArg1 = <i32>load<u8>(ptr + OFF_EV_ARG1);

  const mapGen = <i32>load<u16>(ptr + OFF_MAP_GEN);
  if (mapGen != lastMapGen) {
    lastMapGen = mapGen;
    resetFx();
    prevRobberHex = newRobber;
  }

  robberHex = newRobber;

  if (seq != lastEvSeq) {
    const firstSync = lastEvSeq == -1;
    lastEvSeq = seq;
    if (!firstSync) {
      let fxX: f32 = BOARD_CX;
      let fxY: f32 = BOARD_CY;
      if (evType == 5 && evArg0 < edgeCount) { // EV_BUILD_ROAD
        fxX = EDGE_X[evArg0];
        fxY = EDGE_Y[evArg0];
      } else if ((evType == 6 || evType == 7) && evArg0 < vertexCount) { // EV_BUILD_SETTLEMENT / CITY
        fxX = VERT_X[evArg0];
        fxY = VERT_Y[evArg0];
      }
      triggerEventFx(evType, evActor, evArg0, evArg1, fxX, fxY, evActor == localSeat);

      if (evType == EV_ROBBER || evType == EV_STEAL) {
        triggerRobberMove(prevRobberHex, robberHex);
      }
      if (robberBlockedHex != NO_OWNER) {
        triggerRobberBlock(robberBlockedHex);
      }

      // Trigger jumping resources out of every producing hex!
      if (evType == EV_PRODUCTION) {
        const pCount = min(36, <i32>load<u8>(ptr + OFF_PROD_COUNT));
        for (let i = 0; i < pCount; i++) {
          const base = OFF_PROD_LIST + <usize>(i * 4);
          const h = <i32>load<u8>(base);
          const r = <i32>load<u8>(base + 1);
          const amt = <i32>load<u8>(base + 2);
          const seat = <i32>load<u8>(base + 3);
          spawnJumpingResource(
            h, r, amt, seat,
            targetAnchorX(seat, r),
            targetAnchorY(seat),
            <f32>i * 0.08,
          );
        }
      }
    }
    prevRobberHex = robberHex;
  }
}

// ---------- Input & Click Handling ----------

function canAffordRoad(): bool {
  return MY_RES[RES_WOOD] >= 1 && MY_RES[RES_BRICK] >= 1 && ROADS_BUILT[localSeat] < MAX_ROADS;
}

function canAffordSettlement(): bool {
  return MY_RES[RES_WOOD] >= 1 && MY_RES[RES_BRICK] >= 1 &&
    MY_RES[RES_SHEEP] >= 1 && MY_RES[RES_WHEAT] >= 1 && SETS_BUILT[localSeat] < MAX_SETTLEMENTS;
}

function canAffordCity(): bool {
  return MY_RES[RES_WHEAT] >= 2 && MY_RES[RES_ORE] >= 3 && CITIES_BUILT[localSeat] < MAX_CITIES;
}

function canAffordDev(): bool {
  return MY_RES[RES_SHEEP] >= 1 && MY_RES[RES_WHEAT] >= 1 && MY_RES[RES_ORE] >= 1 && devDeckLeft > 0;
}

function hoveredVertex(): i32 {
  const rad: f32 = isExtended ? 18.0 : 21.0;
  let best = -1;
  let bestD2 = rad * rad;
  for (let v = 0; v < vertexCount; v++) {
    const dx = px - VERT_X[v];
    const dy = py - VERT_Y[v];
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = v;
    }
  }
  return best;
}

function hoveredEdge(): i32 {
  const rad: f32 = isExtended ? 18.0 : 22.0;
  let best = -1;
  let bestD2 = rad * rad;
  for (let e = 0; e < edgeCount; e++) {
    const dx = px - EDGE_X[e];
    const dy = py - EDGE_Y[e];
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = e;
    }
  }
  return best;
}

function hoveredHex(): i32 {
  const rad: f32 = hexRadius * 0.78;
  let best = -1;
  let bestD2 = rad * rad;
  for (let h = 0; h < hexCount; h++) {
    const dx = px - HEX_X[h];
    const dy = py - HEX_Y[h];
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = h;
    }
  }
  return best;
}

function handleDiscardModalClick(): bool {
  if (phase != PH_DISCARD || DISCARD_OWED[localSeat] <= 0) return false;
  const owe = DISCARD_OWED[localSeat];
  let selSum = 0;
  for (let r = 0; r < NUM_RES; r++) selSum += DISCARD_SEL[r];

  for (let r = 0; r < NUM_RES; r++) {
    const cx: f32 = <f32>432.0 + <f32>r * <f32>78.0;
    if (hitRect(cx + 2, 294, 30, 26)) { // -
      if (DISCARD_SEL[r] > 0) {
        DISCARD_SEL[r]--;
        playSound(SND_MOVE, 0);
      }
      return true;
    }
    if (hitRect(cx + 36, 294, 30, 26)) { // +
      if (DISCARD_SEL[r] < MY_RES[r] && selSum < owe) {
        DISCARD_SEL[r]++;
        playSound(SND_MOVE, 0);
      }
      return true;
    }
  }
  if (hitRect(522, 344, 180, 42) && selSum == owe) {
    store<u8>(MSG_BUF, <u8>MSG_DISCARD, 0);
    for (let r = 0; r < NUM_RES; r++) store<u8>(MSG_BUF + <usize>(1 + r), <u8>DISCARD_SEL[r]);
    sendToDealer(6);
    playSound(SND_TICK, 0);
    return true;
  }
  return true;
}

function handleStealModalClick(): bool {
  if (phase != PH_ROBBER_STEAL || turn != localSeat) return false;
  let idx = 0;
  for (let q = 0; q < seatCount; q++) {
    if (q == localSeat || RES_COUNTS[q] <= 0) continue;
    let touches = false;
    for (let v = 0; v < vertexCount; v++) {
      if (<i32>V_BLD[v] != BLD_NONE && <i32>V_OWN[v] == q) {
        const dx = VERT_X[v] - HEX_X[robberHex];
        const dy = VERT_Y[v] - HEX_Y[robberHex];
        if (dx * dx + dy * dy <= (hexRadius + 6) * (hexRadius + 6)) {
          touches = true;
          break;
        }
      }
    }
    if (!touches) continue;
    const by: f32 = 258 + <f32>idx * 42;
    if (hitRect(452, by, 320, 34)) {
      sendByte1(MSG_STEAL_TARGET, q);
      playSound(SND_TICK, 0);
      return true;
    }
    idx++;
  }
  return true;
}

function handleModalClick(): bool {
  if (modal == MODAL_MARITIME) {
    for (let r = 0; r < NUM_RES; r++) {
      const cx: f32 = <f32>420.0 + <f32>r * <f32>78.0;
      if (hitRect(cx, 206, 68, 62)) {
        marGive = r;
        if (marWant == marGive) marWant = (r + 1) % NUM_RES;
        playSound(SND_MOVE, 0);
        return true;
      }
      if (hitRect(cx, 304, 68, 54)) {
        marWant = r;
        playSound(SND_MOVE, 0);
        return true;
      }
    }
    const ratio = tradeRatioFor(localSeat, marGive, V_BLD, V_OWN);
    if (hitRect(442, 384, 170, 40) && marGive != marWant && MY_RES[marGive] >= ratio && BANK[marWant] >= 1) {
      store<u8>(MSG_BUF, <u8>MSG_MARITIME_TRADE, 0);
      store<u8>(MSG_BUF, <u8>marGive, 1);
      store<u8>(MSG_BUF, <u8>marWant, 2);
      sendToDealer(3);
      modal = MODAL_NONE;
      playSound(SND_TICK, 0);
      return true;
    }
    if (hitRect(626, 384, 140, 40)) {
      modal = MODAL_NONE;
      playSound(SND_CANCEL, 0);
      return true;
    }
    return true;
  }

  if (modal == MODAL_TRADE_OFFER) {
    for (let r = 0; r < NUM_RES; r++) {
      const cx: f32 = <f32>412.0 + <f32>r * <f32>82.0;
      if (hitRect(cx + 2, 232, 30, 24) && OFFER_GIVE[r] > 0) {
        OFFER_GIVE[r]--;
        playSound(SND_MOVE, 0);
        return true;
      }
      if (hitRect(cx + 38, 232, 30, 24) && OFFER_GIVE[r] < MY_RES[r]) {
        OFFER_GIVE[r]++;
        OFFER_WANT[r] = 0;
        playSound(SND_MOVE, 0);
        return true;
      }
      if (hitRect(cx + 2, 336, 30, 24) && OFFER_WANT[r] > 0) {
        OFFER_WANT[r]--;
        playSound(SND_MOVE, 0);
        return true;
      }
      if (hitRect(cx + 38, 336, 30, 24) && OFFER_WANT[r] < 9) {
        OFFER_WANT[r]++;
        OFFER_GIVE[r] = 0;
        playSound(SND_MOVE, 0);
        return true;
      }
    }
    let gs = 0;
    let ws = 0;
    for (let r = 0; r < NUM_RES; r++) { gs += OFFER_GIVE[r]; ws += OFFER_WANT[r]; }
    if (hitRect(432, 388, 180, 40) && gs > 0 && ws > 0) {
      store<u8>(MSG_BUF, <u8>MSG_TRADE_OFFER, 0);
      for (let r = 0; r < NUM_RES; r++) {
        store<u8>(MSG_BUF + <usize>(1 + r), <u8>OFFER_GIVE[r]);
        store<u8>(MSG_BUF + <usize>(6 + r), <u8>OFFER_WANT[r]);
      }
      sendToDealer(11);
      modal = MODAL_NONE;
      playSound(SND_TICK, 0);
      return true;
    }
    if (hitRect(626, 388, 140, 40)) {
      modal = MODAL_NONE;
      playSound(SND_CANCEL, 0);
      return true;
    }
    return true;
  }

  if (modal == MODAL_YOP) {
    for (let r = 0; r < NUM_RES; r++) {
      const cx: f32 = <f32>432.0 + <f32>r * <f32>74.0;
      if (hitRect(cx, 250, 64, 64) && BANK[r] > 0) {
        if (yopPick0 < 0) yopPick0 = r;
        else if (yopPick1 < 0) yopPick1 = r;
        else { yopPick0 = r; yopPick1 = -1; }
        playSound(SND_MOVE, 0);
        return true;
      }
    }
    if (hitRect(442, 342, 170, 38) && yopPick0 >= 0) {
      const p1 = yopPick1 >= 0 ? yopPick1 : (BANK[yopPick0] >= 2 ? yopPick0 : 255);
      store<u8>(MSG_BUF, <u8>MSG_PLAY_DEV, 0);
      store<u8>(MSG_BUF + 1, <u8>DEV_YEAR_OF_PLENTY);
      store<u8>(MSG_BUF + 2, <u8>yopPick0);
      store<u8>(MSG_BUF + 3, <u8>p1);
      sendToDealer(4);
      modal = MODAL_NONE;
      return true;
    }
    if (hitRect(626, 342, 130, 38)) {
      modal = MODAL_NONE;
      return true;
    }
    return true;
  }

  if (modal == MODAL_MONOPOLY) {
    for (let r = 0; r < NUM_RES; r++) {
      const cx: f32 = <f32>432.0 + <f32>r * <f32>74.0;
      if (hitRect(cx, 250, 64, 64)) {
        monoPick = r;
        playSound(SND_MOVE, 0);
        return true;
      }
    }
    if (hitRect(442, 342, 170, 38)) {
      store<u8>(MSG_BUF, <u8>MSG_PLAY_DEV, 0);
      store<u8>(MSG_BUF + 1, <u8>DEV_MONOPOLY);
      store<u8>(MSG_BUF + 2, <u8>monoPick);
      store<u8>(MSG_BUF + 3, 0);
      sendToDealer(4);
      modal = MODAL_NONE;
      return true;
    }
    if (hitRect(626, 342, 130, 38)) {
      modal = MODAL_NONE;
      return true;
    }
    return true;
  }

  return false;
}

function handleClick(): void {
  if (!hasState) return;

  if (phase == PH_GAME_OVER) {
    if (hitRect(512, 428, 200, 44)) {
      sendSimple(MSG_REMATCH);
      playSound(SND_TICK, 0);
    }
    return;
  }

  if (handleDiscardModalClick()) return;
  if (handleStealModalClick()) return;
  if (handleModalClick()) return;

  // Incoming or outgoing domestic trade bar
  if (phase == PH_MAIN && tradeActive) {
    if (tradeFrom == localSeat) {
      if (hitRect(532, 540, 160, 32)) {
        sendSimple(MSG_TRADE_CANCEL);
        playSound(SND_CANCEL, 0);
        return;
      }
    } else if (tradeIgnoredSeq != lastEvSeq) {
      let canPay = true;
      for (let r = 0; r < NUM_RES; r++) if (MY_RES[r] < TRADE_WANT[r]) canPay = false;
      if (canPay && hitRect(442, 540, 150, 32)) {
        sendByte1(MSG_TRADE_RESPOND, 1);
        return;
      }
      if (hitRect(612, 540, 150, 32)) {
        tradeIgnoredSeq = lastEvSeq;
        playSound(SND_CANCEL, 0);
        return;
      }
    }
  }

  // Pre-setup map controls for Seat 0
  if (phase == PH_SETUP_SETTLEMENT && setupStep == 0 && localSeat == 0) {
    if (hitRect(414, 64, 186, 32)) {
      sendSimple(MSG_REROLL_MAP);
      return;
    }
    if (seatCount <= 4 && hitRect(612, 64, 216, 32)) {
      sendSimple(MSG_TOGGLE_EXTENDED);
      return;
    }
  }

  // Right sidebar: Dice Roll button
  if (phase == PH_ROLL && turn == localSeat && hitRect(1172, 24, 84, 46)) {
    sendSimple(MSG_ROLL);
    return;
  }

  // Right sidebar: Build & Action Panel
  if (phase == PH_MAIN && turn == localSeat) {
    if (hitRect(ACTION_X, ACTION_ROAD_Y, ACTION_W, 36)) {
      if (canAffordRoad()) {
        buildMode = buildMode == MODE_ROAD ? MODE_NONE : MODE_ROAD;
        playSound(SND_MOVE, 0);
      } else playSound(SND_BUZZER, 0);
      return;
    }
    if (hitRect(ACTION_X, ACTION_SETTLEMENT_Y, ACTION_W, 36)) {
      if (canAffordSettlement()) {
        buildMode = buildMode == MODE_SETTLEMENT ? MODE_NONE : MODE_SETTLEMENT;
        playSound(SND_MOVE, 0);
      } else playSound(SND_BUZZER, 0);
      return;
    }
    if (hitRect(ACTION_X, ACTION_CITY_Y, ACTION_W, 36)) {
      if (canAffordCity()) {
        buildMode = buildMode == MODE_CITY ? MODE_NONE : MODE_CITY;
        playSound(SND_MOVE, 0);
      } else playSound(SND_BUZZER, 0);
      return;
    }
    if (hitRect(ACTION_X, ACTION_DEV_Y, ACTION_W, 36)) {
      if (canAffordDev()) {
        buildMode = MODE_NONE;
        sendSimple(MSG_BUY_DEV);
      } else playSound(SND_BUZZER, 0);
      return;
    }
    if (hitRect(ACTION_X, ACTION_TRADE_Y, ACTION_TRADE_W, 36)) {
      buildMode = MODE_NONE;
      modal = MODAL_MARITIME;
      playSound(SND_MOVE, 0);
      return;
    }
    if (hitRect(ACTION_TRADE_SECOND_X, ACTION_TRADE_Y, ACTION_TRADE_W, 36)) {
      buildMode = MODE_NONE;
      for (let r = 0; r < NUM_RES; r++) { OFFER_GIVE[r] = 0; OFFER_WANT[r] = 0; }
      modal = MODAL_TRADE_OFFER;
      playSound(SND_MOVE, 0);
      return;
    }
    if (hitRect(ACTION_X, ACTION_END_Y, ACTION_W, 36)) {
      buildMode = MODE_NONE;
      sendSimple(MSG_END_TURN);
      playSound(SND_TICK, 0);
      return;
    }
  }

  // Right sidebar: Playable Development Cards
  if (turn == localSeat && !devPlayed) {
    if ((phase == PH_ROLL || phase == PH_MAIN) && MY_DEV[DEV_KNIGHT] > 0 && hitRect(1004, 496, 254, 34)) {
      store<u8>(MSG_BUF, <u8>MSG_PLAY_DEV, 0);
      store<u8>(MSG_BUF + 1, <u8>DEV_KNIGHT);
      store<u8>(MSG_BUF + 2, 0);
      store<u8>(MSG_BUF + 3, 0);
      sendToDealer(4);
      return;
    }
    if (phase == PH_MAIN) {
      if (MY_DEV[DEV_ROAD_BUILDING] > 0 && hitRect(1004, 576, 254, 34)) {
        store<u8>(MSG_BUF, <u8>MSG_PLAY_DEV, 0);
        store<u8>(MSG_BUF + 1, <u8>DEV_ROAD_BUILDING);
        store<u8>(MSG_BUF + 2, 0);
        store<u8>(MSG_BUF + 3, 0);
        sendToDealer(4);
        return;
      }
      if (MY_DEV[DEV_YEAR_OF_PLENTY] > 0 && hitRect(1004, 616, 254, 34)) {
        yopPick0 = -1;
        yopPick1 = -1;
        modal = MODAL_YOP;
        playSound(SND_MOVE, 0);
        return;
      }
      if (MY_DEV[DEV_MONOPOLY] > 0 && hitRect(1004, 656, 254, 34)) {
        monoPick = RES_ORE;
        modal = MODAL_MONOPOLY;
        playSound(SND_MOVE, 0);
        return;
      }
    }
  }

  // Board Placement Clicks
  if (turn != localSeat) return;

  if (phase == PH_SETUP_SETTLEMENT || (phase == PH_MAIN && buildMode == MODE_SETTLEMENT)) {
    const v = hoveredVertex();
    if (v >= 0 && canPlaceSettlement(localSeat, v, phase == PH_SETUP_SETTLEMENT, SETS_BUILT[localSeat], V_BLD, V_OWN, E_OWN)) {
      sendByte1(MSG_BUILD_SETTLEMENT, v);
      buildMode = MODE_NONE;
    }
    return;
  }

  if (phase == PH_SETUP_ROAD || phase == PH_ROAD_BUILDING || (phase == PH_MAIN && buildMode == MODE_ROAD)) {
    const e = hoveredEdge();
    if (e >= 0 && canPlaceRoad(localSeat, e, phase == PH_SETUP_ROAD, lastSetupVertex, ROADS_BUILT[localSeat], V_BLD, V_OWN, E_OWN)) {
      sendByte1(MSG_BUILD_ROAD, e);
      if (phase == PH_MAIN) buildMode = MODE_NONE;
    }
    return;
  }

  if (phase == PH_MAIN && buildMode == MODE_CITY) {
    const v = hoveredVertex();
    if (v >= 0 && canUpgradeCity(localSeat, v, CITIES_BUILT[localSeat], V_BLD, V_OWN)) {
      sendByte1(MSG_BUILD_CITY, v);
      buildMode = MODE_NONE;
    }
    return;
  }

  if (phase == PH_ROBBER_MOVE) {
    const h = hoveredHex();
    if (h >= 0 && h != robberHex) {
      sendByte1(MSG_MOVE_ROBBER, h);
    }
  }
}

export function viewInput(mask: i32): void {
  const pressed = mask & ~prevKeys;
  prevKeys = mask;
  if ((pressed & 16) != 0 && hasState && turn == localSeat) { // Spacebar
    if (phase == PH_ROLL) sendSimple(MSG_ROLL);
    else if (phase == PH_MAIN && modal == MODAL_NONE) sendSimple(MSG_END_TURN);
  }
}

export function viewPointer(x: f32, y: f32, buttons: i32): void {
  px = x;
  py = y;
  const down = (buttons & 1) != 0;
  const wasDown = (prevBtn & 1) != 0;
  prevBtn = buttons;
  if (down && !wasDown) handleClick();
}

export function viewUpdate(dtMs: f32): void {
  clock += dtMs * 0.001;
  if (!hasState) {
    helloTimer -= dtMs * 0.001;
    if (helloTimer <= 0 && localSeat != 0) {
      helloTimer = 0.5;
      sendSimple(MSG_HELLO);
    }
  }
  updateFx(dtMs, localSeat);
}

// ---------- Rendering Helpers ----------

function drawButton(x: f32, y: f32, w: f32, h: f32, label: string, bg: i32, border: i32, active: bool): void {
  const hover = active && hitRect(x, y, w, h);
  fillRound(x, y, w, h, 8, active ? (hover ? 0x334155 : bg) : 0x1e293b);
  strokeRound(x, y, w, h, 8, hover ? 2.2 : 1.4, active ? border : 0x334155);
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_CENTER);
  text(label, x + w * 0.5, y + h * 0.5 + 5, 13, active ? 0xf8fafc : 0x64748b);
}

function drawDie(x: f32, y: f32, size: f32, val: i32, animT: f32): void {
  const wobX: f32 = animT > 0 ? <f32>Math.sin(<f64>(animT * 42.0)) * 4.0 : 0;
  const wobY: f32 = animT > 0 ? -<f32>Math.abs(Math.sin(<f64>(animT * 20.0))) * 7.0 : 0;
  const dx = x + wobX;
  const dy = y + wobY;
  fillRound(dx, dy, size, size, 9, 0xfef3c7);
  strokeRound(dx, dy, size, size, 9, 2, 0xd97706);

  const showVal = animT > 0.14 ? (1 + ((<i32>(animT * 30) + val) % 6)) : max(1, min(6, val));
  const c = dx + size * 0.5;
  const m = dy + size * 0.5;
  const d = size * 0.25;
  const r: f32 = 3.6;
  const dotCol = (showVal == 1 || showVal == 4) ? 0xdc2626 : 0x0f172a;

  if (showVal % 2 == 1) fillEllipse(c, m, r, r, dotCol);
  if (showVal >= 2) {
    fillEllipse(c - d, m - d, r, r, dotCol);
    fillEllipse(c + d, m + d, r, r, dotCol);
  }
  if (showVal >= 4) {
    fillEllipse(c + d, m - d, r, r, dotCol);
    fillEllipse(c - d, m + d, r, r, dotCol);
  }
  if (showVal == 6) {
    fillEllipse(c - d, m, r, r, dotCol);
    fillEllipse(c + d, m, r, r, dotCol);
  }
}

function drawBoard(): void {
  // Subtle animated sea ripples around the island
  const wave: f32 = <f32>Math.sin(<f64>(clock * <f32>1.4)) * <f32>6.0;
  setAlpha(<f32>0.18);
  strokeEllipse(BOARD_CX, BOARD_CY, <f32>255.0 + wave, <f32>232.0 + wave, <f32>2.5, 0x38bdf8);
  setAlpha(<f32>0.10);
  strokeEllipse(BOARD_CX, BOARD_CY, <f32>295.0 - wave * <f32>0.7, <f32>268.0 - wave * <f32>0.7, <f32>2.0, 0x7dd3fc);
  setAlpha(<f32>0.12);
  fillEllipse(BOARD_CX, BOARD_CY, isExtended ? <f32>236.0 : <f32>244.0, isExtended ? <f32>228.0 : <f32>226.0, 0xfde68a);
  setAlpha(<f32>1.0);

  // Harbor dock piers & port ratio badges
  for (let i = 0; i < portCount; i++) {
    const e = <i32>PORT_EDGE[i];
    const pt = <i32>PORT_TYPE[i];
    if (e < 0 || e >= edgeCount || pt == PORT_NONE) continue;
    const pxp: f32 = PORT_X[i];
    const pyp: f32 = PORT_Y[i];

    // Wooden dock bridge lines to edge's two vertices
    const v0 = <i32>EDGE_V0[e];
    const v1 = <i32>EDGE_V1[e];
    setAlpha(<f32>0.75);
    fillEllipse((pxp + VERT_X[v0]) * <f32>0.5, (pyp + VERT_Y[v0]) * <f32>0.5, 3, 3, 0xd97706);
    fillEllipse((pxp + VERT_X[v1]) * <f32>0.5, (pyp + VERT_Y[v1]) * <f32>0.5, 3, 3, 0xd97706);
    setAlpha(<f32>1.0);

    fillRound(pxp - 21, pyp - 14, 42, 28, 12, 0x0f172a);
    strokeRound(pxp - 21, pyp - 14, 42, 28, 12, <f32>1.8, pt == PORT_3TO1 ? 0x38bdf8 : 0xfbbf24);
    if (pt == PORT_3TO1) {
      setFont(FONT_BOLD);
      setTextAlign(ALIGN_CENTER);
      text("3:1", pxp, pyp + 5, 12, 0xe0f2fe);
    } else {
      const r = pt - PORT_WOOD;
      drawImage(IMG_RES_BASE + r, pxp - 18, pyp - 10, 20, 20);
      setFont(FONT_BOLD);
      setTextAlign(ALIGN_LEFT);
      text("2:1", pxp + 2, pyp + 4, 10, 0xfef08a);
    }
  }

  // Hexes + Number chits + active roll highlight
  const hexW: f32 = <f32>1.7320508 * hexRadius + <f32>2.0;
  const hexH: f32 = <f32>2.0 * hexRadius + <f32>2.0;
  const rolledSum = die1 + die2;
  const hovH = (phase == PH_ROBBER_MOVE && turn == localSeat && modal == MODAL_NONE) ? hoveredHex() : -1;

  for (let h = 0; h < hexCount; h++) {
    const hx: f32 = HEX_X[h];
    const hy: f32 = HEX_Y[h];
    const ter = <i32>HEX_TERRAIN[h];
    const num = <i32>HEX_NUMBER[h];

    if (HEX_GLOW_T[h] > 0) setGlow(<f32>18.0 * HEX_GLOW_T[h], 0xfacc15);
    drawImage(IMG_HEX_BASE + ter, hx - hexW * <f32>0.5, hy - hexH * <f32>0.5, hexW, hexH);
    setGlow(0, 0);

    // Golden ring if this hex rolled on the active dice!
    if (HEX_GLOW_T[h] > 0) {
      setAlpha(min<f32>(<f32>1.0, HEX_GLOW_T[h]));
      strokeEllipse(hx, hy, hexRadius * <f32>0.72, hexRadius * <f32>0.72, <f32>3.2, 0xfef08a);
      setAlpha(<f32>1.0);
    }

    // Hover ring for Robber relocation
    if (h == hovH && h != robberHex) {
      strokeEllipse(hx, hy, hexRadius * <f32>0.68, hexRadius * <f32>0.68, <f32>3.5, 0xf87171);
    }

    // Number chit
    if (num > 0) {
      const chitR: f32 = isExtended ? <f32>14.5 : <f32>18.0;
      const isHot = num == 6 || num == 8;
      const isHit = rolledSum == num && h != robberHex && diceRollT > 0;
      const chitCol = isHit ? 0xfef08a : 0xfef3c7;
      fillEllipse(hx, hy, chitR, chitR, chitCol);
      strokeEllipse(hx, hy, chitR, chitR, <f32>1.8, isHot ? 0xdc2626 : 0x78350f);
      setFont(FONT_BOLD);
      setTextAlign(ALIGN_CENTER);
      tReset();
      tNum(num);
      tDraw(hx, hy + (isExtended ? <f32>3.0 : <f32>4.0), isExtended ? <f32>13.0 : <f32>16.0, isHot ? 0xdc2626 : 0x1e293b);

      // Probability pips
      const pips = numberPips(num);
      const pipGap: f32 = isExtended ? <f32>3.5 : <f32>4.2;
      const startX: f32 = hx - <f32>(pips - 1) * pipGap * <f32>0.5;
      for (let p = 0; p < pips; p++) {
        fillEllipse(startX + <f32>p * pipGap, hy + (isExtended ? <f32>8.5 : <f32>10.5), <f32>1.3, <f32>1.3, isHot ? 0xdc2626 : 0x475569);
      }
    }
  }

  // Placed Roads
  const roadW: f32 = isExtended ? <f32>38.0 : <f32>50.0;
  const roadH: f32 = isExtended ? <f32>12.0 : <f32>15.0;
  for (let e = 0; e < edgeCount; e++) {
    const owner = <i32>E_OWN[e];
    if (owner == NO_OWNER) continue;
    drawImageRot(IMG_ROAD_BASE + (owner % 6), EDGE_X[e], EDGE_Y[e], roadW, roadH, EDGE_ANGLE[e]);
  }

  // Legal Edge Placement Highlights
  const showRoadTargets = turn == localSeat && modal == MODAL_NONE &&
    (phase == PH_SETUP_ROAD || phase == PH_ROAD_BUILDING || (phase == PH_MAIN && buildMode == MODE_ROAD));
  if (showRoadTargets) {
    const hovE = hoveredEdge();
    const pulse: f32 = <f32>0.55 + <f32>0.35 * <f32>Math.sin(<f64>(clock * <f32>6.0));
    for (let e = 0; e < edgeCount; e++) {
      if (!canPlaceRoad(localSeat, e, phase == PH_SETUP_ROAD, lastSetupVertex, ROADS_BUILT[localSeat], V_BLD, V_OWN, E_OWN)) continue;
      setAlpha(e == hovE ? <f32>0.95 : pulse);
      const sz: f32 = e == hovE ? <f32>9.5 : <f32>6.5;
      fillEllipse(EDGE_X[e], EDGE_Y[e], sz, sz, 0x4ade80);
      strokeEllipse(EDGE_X[e], EDGE_Y[e], sz, sz, <f32>1.8, 0xf8fafc);
    }
    setAlpha(<f32>1.0);
  }

  // Legal Vertex Placement Highlights (Settlement / City)
  const showSetTargets = turn == localSeat && modal == MODAL_NONE &&
    (phase == PH_SETUP_SETTLEMENT || (phase == PH_MAIN && buildMode == MODE_SETTLEMENT));
  const showCityTargets = turn == localSeat && modal == MODAL_NONE && phase == PH_MAIN && buildMode == MODE_CITY;
  if (showSetTargets || showCityTargets) {
    const hovV = hoveredVertex();
    const pulse: f32 = <f32>0.55 + <f32>0.35 * <f32>Math.sin(<f64>(clock * <f32>6.0));
    for (let v = 0; v < vertexCount; v++) {
      const ok = showSetTargets
        ? canPlaceSettlement(localSeat, v, phase == PH_SETUP_SETTLEMENT, SETS_BUILT[localSeat], V_BLD, V_OWN, E_OWN)
        : canUpgradeCity(localSeat, v, CITIES_BUILT[localSeat], V_BLD, V_OWN);
      if (!ok) continue;
      setAlpha(v == hovV ? <f32>1.0 : pulse);
      const rad: f32 = v == hovV ? <f32>11.5 : <f32>8.0;
      fillEllipse(VERT_X[v], VERT_Y[v], rad, rad, showCityTargets ? 0xfacc15 : 0x38bdf8);
      strokeEllipse(VERT_X[v], VERT_Y[v], rad, rad, <f32>2.0, 0xf8fafc);
    }
    setAlpha(<f32>1.0);
  }

  // Placed Settlements & Cities
  const baseSetSz: f32 = isExtended ? <f32>28.0 : <f32>34.0;
  const baseCitySz: f32 = isExtended ? <f32>34.0 : <f32>42.0;
  for (let v = 0; v < vertexCount; v++) {
    const b = <i32>V_BLD[v];
    if (b == BLD_NONE) continue;
    const o = <i32>V_OWN[v];
    const pop: f32 = VERT_POP_T[v] > 0 ? (<f32>1.0 + <f32>Math.sin(<f64>(VERT_POP_T[v] * <f32>8.0)) * <f32>0.28) : <f32>1.0;
    if (b == BLD_SETTLEMENT) {
      const sz: f32 = baseSetSz * pop;
      drawImage(IMG_SET_BASE + (o % 6), VERT_X[v] - sz * <f32>0.5, VERT_Y[v] - sz * <f32>0.55, sz, sz);
    } else {
      const sz: f32 = baseCitySz * pop;
      drawImage(IMG_CITY_BASE + (o % 6), VERT_X[v] - sz * <f32>0.5, VERT_Y[v] - sz * <f32>0.58, sz, sz);
    }
  }

  // Hooded Robber (either leaping in mid-air or standing on robberHex)
  if (robberHex >= 0 && robberHex < hexCount) {
    let rx: f32 = HEX_X[robberHex];
    let ry: f32 = HEX_Y[robberHex] - <f32>6.0;
    if (robberJumpT > 0) {
      const p: f32 = <f32>1.0 - robberJumpT / <f32>0.45;
      rx = robberFromX + (robberToX - robberFromX) * p;
      ry = robberFromY + (robberToY - robberFromY) * p - <f32>Math.sin(<f64>(p * <f32>3.14159)) * <f32>70.0;
    } else if (blockedShakeT > 0) {
      rx += <f32>Math.sin(<f64>(blockedShakeT * <f32>48.0)) * <f32>5.0;
    }
    const rSz: f32 = isExtended ? <f32>38.0 : <f32>46.0;
    drawImage(IMG_ROBBER, rx - rSz * <f32>0.5, ry - rSz * <f32>0.58, rSz, rSz);
  }

  renderFxWorld();
}

function drawTopBanner(): void {
  fillRound(242, 10, 740, 48, 12, 0x0f172a);
  strokeRound(242, 10, 740, 48, 12, 1.5, 0x1e3a5f);

  // Turn indicator
  fillEllipse(264, 34, 7, 7, SEAT_COLORS[turn % 6]);
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_LEFT);
  tReset();
  tName(turn, soloBots);
  if (phase == PH_SETUP_SETTLEMENT) tStr(": Đặt Làng khởi đầu");
  else if (phase == PH_SETUP_ROAD) tStr(": Đặt Đường nối liền Làng");
  else if (phase == PH_ROLL) tStr(": Lắc xúc xắc (hoặc đánh Hiệp Sĩ)");
  else if (phase == PH_DISCARD) tStr(": Bỏ một nửa tài nguyên (>7 lá)");
  else if (phase == PH_ROBBER_MOVE) tStr(": Chọn 1 ô đất để di chuyển Tên Cướp");
  else if (phase == PH_ROBBER_STEAL) tStr(": Chọn người chơi để cướp 1 lá");
  else if (phase == PH_ROAD_BUILDING) {
    tStr(": Xây Đường miễn phí (còn ");
    tNum(freeRoadsLeft);
    tStr(")");
  }
  else if (phase == PH_MAIN) tStr(": Xây dựng, Giao dịch hoặc Kết thúc lượt");
  else if (phase == PH_GAME_OVER) {
    tStr(" — ");
    tName(winner, soloBots);
    tStr(" CHIẾN THẮNG!");
  }
  setTextMaxWidth(700);
  tDraw(280, 39, 15, 0xf8fafc);
  setTextMaxWidth(0);

  // Pre-setup map controls for Seat 0
  if (phase == PH_SETUP_SETTLEMENT && setupStep == 0 && localSeat == 0) {
    drawButton(414, 64, 186, 32, "Đổi Bản Đồ Cân Bằng", 0x1e3a5f, 0x38bdf8, true);
    if (seatCount <= 4) {
      drawButton(
        612, 64, 216, 32,
        isExtended ? "Chuyển Cổ Điển (19 Ô)" : "Chuyển Mở Rộng (30 Ô)",
        0x1e3a5f, 0xfbbf24, true,
      );
    }
  }
}

function drawPlayerSidebar(): void {
  const h = playerCardH();
  const compact = seatCount >= 5;
  for (let p = 0; p < seatCount; p++) {
    const y = playerCardY(p);
    const isTurn = turn == p && phase != PH_GAME_OVER;
    fillRound(12, y, 216, h, 10, isTurn ? 0x172554 : 0x0f172a);
    strokeRound(12, y, 216, h, 10, isTurn ? 2.4 : 1.2, isTurn ? SEAT_COLORS[p % 6] : 0x1e293b);

    // Color accent bar
    fillRound(12, y, 7, h, 4, SEAT_COLORS[p % 6]);

    // Name & VP
    setFont(FONT_BOLD);
    setTextAlign(ALIGN_LEFT);
    setTextMaxWidth(134);
    tReset();
    tName(p, soloBots);
    if (p == localSeat) tStr(" (Bạn)");
    tDraw(26, y + (compact ? 21 : 24), compact ? 13 : 14, 0xf8fafc);
    setTextMaxWidth(0);

    // VP badge
    fillRound(170, y + 6, 50, 24, 8, 0x1e293b);
    strokeRound(170, y + 6, 50, 24, 8, 1.2, 0xfbbf24);
    setFont(FONT_BOLD);
    setTextAlign(ALIGN_CENTER);
    tReset();
    tNum(PUBLIC_VP[p] + (phase == PH_GAME_OVER ? REVEAL_VP[p] : 0));
    tStr(" Đ");
    tDraw(195, y + 23, 13, 0xfef08a);

    // Resource, Dev, Knight, Road stats
    setFont(FONT_SANS);
    setTextAlign(ALIGN_LEFT);
    tReset();
    tStr("TN: "); tNum(RES_COUNTS[p]);
    tStr("  |  PT: "); tNum(DEV_COUNTS[p]);
    tDraw(26, y + (compact ? 44 : 52), 12, 0xcbd5e1);

    tReset();
    tStr("Hiệp sĩ: "); tNum(KNIGHTS[p]);
    tStr("  |  Đường: "); tNum(ROAD_LENS[p]);
    tDraw(26, y + (compact ? 64 : 74), 12, 0x94a3b8);

    // Special bonus badges or remaining pieces
    let bx: f32 = 26;
    if (longestOwner == p) {
      fillRound(bx, y + (compact ? 69 : 90), 86, 18, 6, 0x78350f);
      setFont(FONT_BOLD);
      setTextAlign(ALIGN_CENTER);
      text("Đường Dài +2", bx + 43, y + (compact ? 82 : 103), 10, 0xfef08a);
      bx += 92;
    }
    if (armyOwner == p) {
      fillRound(bx, y + (compact ? 69 : 90), 86, 18, 6, 0x7f1d1d);
      setFont(FONT_BOLD);
      setTextAlign(ALIGN_CENTER);
      text("Quân Đội +2", bx + 43, y + (compact ? 82 : 103), 10, 0xfecaca);
    }
    if (!compact && longestOwner != p && armyOwner != p) {
      setFont(FONT_MONO);
      setTextAlign(ALIGN_LEFT);
      tReset();
      tStr("Còn: ");
      tNum(MAX_ROADS - ROADS_BUILT[p]); tStr("Đ ");
      tNum(MAX_SETTLEMENTS - SETS_BUILT[p]); tStr("L ");
      tNum(MAX_CITIES - CITIES_BUILT[p]); tStr("TP");
      tDraw(26, y + 106, 11, 0x64748b);
    }
  }
}

function drawBottomResourceDock(): void {
  fillRound(242, 596, 740, 114, 12, 0x0f172a);
  strokeRound(242, 596, 740, 114, 12, 1.5, 0x1e3a5f);
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_LEFT);
  text("Tài nguyên của bạn", 258, 612, 11, 0x94a3b8);

  for (let r = 0; r < NUM_RES; r++) {
    const x = resCardX(r);
    const bounce = RES_DOCK_BOUNCE[r];
    const y: f32 = 620 - bounce * 10.0;
    fillRound(x, y, 138, 82, 9, bounce > 0.1 ? 0x1e3a5f : 0x172338);
    strokeRound(x, y, 138, 82, 9, bounce > 0.1 ? 2.0 : 1.0, bounce > 0.1 ? 0xfacc15 : RES_COLORS[r]);

    drawImage(IMG_RES_BASE + r, x + 10, y + 7, 36, 36);
    setFont(FONT_BOLD);
    setTextAlign(ALIGN_CENTER);
    tReset();
    tNum(MY_RES[r]);
    tDraw(x + 105, y + 34, 24, 0xf8fafc);

    setFont(FONT_SANS);
    setTextAlign(ALIGN_LEFT);
    text(RES_NAMES[r], x + 12, y + 68, 12, 0xcbd5e1);

    // Harbor ratio badge
    const ratio = tradeRatioFor(localSeat, r, V_BLD, V_OWN);
    fillRound(x + 92, y + 50, 36, 18, 6, ratio == 2 ? 0x78350f : (ratio == 3 ? 0x0c4a6e : 0x0f172a));
    setFont(FONT_BOLD);
    setTextAlign(ALIGN_CENTER);
    tReset();
    tNum(ratio);
    tStr(":1");
    tDraw(x + 110, y + 63, 10, ratio == 2 ? 0xfef08a : (ratio == 3 ? 0x7dd3fc : 0x94a3b8));
  }
}

function drawRightSidebar(): void {
  // 1. Dice & Bank Panel
  fillRound(994, 10, 274, 144, 12, 0x0f172a);
  strokeRound(994, 10, 274, 144, 12, 1.4, 0x1e3a5f);

  drawDie(1010, 24, 46, die1, diceRollT);
  drawDie(1066, 24, 46, die2, diceRollT);

  const sum = die1 + die2;
  fillRound(1122, 28, 42, 38, 8, sum == 7 ? 0x7f1d1d : 0x1e293b);
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_CENTER);
  tReset();
  if (sum > 0) tNum(sum); else tStr("-");
  tDraw(1143, 53, 18, sum == 7 ? 0xfca5a5 : 0xfef08a);

  const canRoll = phase == PH_ROLL && turn == localSeat;
  drawButton(1172, 24, 84, 46, "Lắc!", 0x047857, 0x34d399, canRoll);

  // Bank resource chips
  setFont(FONT_SANS);
  setTextAlign(ALIGN_LEFT);
  text("Ngân hàng & Bộ bài:", 1008, 96, 11, 0x94a3b8);
  for (let r = 0; r < NUM_RES; r++) {
    const bx: f32 = <f32>1008.0 + <f32>r * <f32>42.0;
    fillRound(bx, 104, 36, 36, 7, 0x1e293b);
    drawImage(IMG_RES_BASE + r, bx + 8, 106, 20, 20);
    setFont(FONT_MONO);
    setTextAlign(ALIGN_CENTER);
    tReset();
    tNum(BANK[r]);
    tDraw(bx + 18, 136, 11, 0xf8fafc);
  }
  fillRound(1218, 104, 38, 36, 7, 0x312e81);
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_CENTER);
  tReset();
  tStr("PT ");
  tNum(devDeckLeft);
  tDraw(1237, 126, 11, 0xe0e7ff);

  // 2. Build & Action Panel
  const myMain = phase == PH_MAIN && turn == localSeat;
  fillRound(994, 162, 274, 298, 12, 0x0f172a);
  strokeRound(994, 162, 274, 298, 12, 1.4, myMain ? 0x0f766e : 0x1e3a5f);
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_LEFT);
  text("Hành động", 1008, 183, 12, 0xe2e8f0);
  setFont(FONT_SANS);
  setTextAlign(ALIGN_RIGHT);
  tReset();
  if (phase == PH_GAME_OVER) {
    tStr("KẾT THÚC");
    tDraw(1254, 183, 10, 0x64748b);
  } else if (soloBots && turn != localSeat) {
    tStr("BOT ĐANG ĐI");
    tDraw(1254, 183, 10, 0xfde68a);
  } else {
    tStr(turn == localSeat ? "LƯỢT CỦA BẠN · " : "CHỜ · ");
    tNum(turnTimerSeconds);
    tStr(" GIÂY");
    tDraw(1254, 183, 10, turnTimerSeconds <= 5 ? 0xf87171 : (myMain ? 0x5eead4 : 0x64748b));
  }
  fillRect(1008, 190, 246, 1, 0x243b53);

  drawButton(
    ACTION_X, ACTION_ROAD_Y, ACTION_W, 36,
    buildMode == MODE_ROAD ? "Chọn ô để đặt đường..." : "Đường · Gỗ + Gạch",
    buildMode == MODE_ROAD ? 0x065f46 : 0x1e293b,
    buildMode == MODE_ROAD ? 0x34d399 : 0x475569,
    myMain && canAffordRoad(),
  );
  drawButton(
    ACTION_X, ACTION_SETTLEMENT_Y, ACTION_W, 36,
    buildMode == MODE_SETTLEMENT ? "Chọn nút để xây làng..." : "Làng · Gỗ + Gạch + Cừu + Lúa",
    buildMode == MODE_SETTLEMENT ? 0x0c4a6e : 0x1e293b,
    buildMode == MODE_SETTLEMENT ? 0x38bdf8 : 0x475569,
    myMain && canAffordSettlement(),
  );
  drawButton(
    ACTION_X, ACTION_CITY_Y, ACTION_W, 36,
    buildMode == MODE_CITY ? "Chọn làng để nâng cấp..." : "Thành phố · 2 Lúa + 3 Đá",
    buildMode == MODE_CITY ? 0x78350f : 0x1e293b,
    buildMode == MODE_CITY ? 0xfbbf24 : 0x475569,
    myMain && canAffordCity(),
  );
  drawButton(
    ACTION_X, ACTION_DEV_Y, ACTION_W, 36,
    "Mua thẻ phát triển · Cừu + Lúa + Đá",
    0x312e81, 0x818cf8,
    myMain && canAffordDev(),
  );

  drawButton(ACTION_X, ACTION_TRADE_Y, ACTION_TRADE_W, 36, "Đổi cảng", 0x164e63, 0x22d3ee, myMain);
  drawButton(ACTION_TRADE_SECOND_X, ACTION_TRADE_Y, ACTION_TRADE_W, 36, "Giao dịch", 0x1e3a5f, 0x60a5fa, myMain);
  drawButton(ACTION_X, ACTION_END_Y, ACTION_W, 36, "Kết thúc lượt · Space", 0x15803d, 0x4ade80, myMain);

  // 3. My Development Cards Panel
  fillRound(994, 468, 274, 242, 12, 0x0f172a);
  strokeRound(994, 468, 274, 242, 12, 1.4, 0x1e3a5f);
  setFont(FONT_BOLD);
  setTextAlign(ALIGN_LEFT);
  text("Thẻ Phát Triển của Bạn", 1008, 488, 12, 0xcbd5e1);

  for (let d = 0; d < NUM_DEV; d++) {
    const ry: f32 = 496 + <f32>d * 40;
    const playable = d != DEV_VP && turn == localSeat && !devPlayed && MY_DEV[d] > 0 &&
      (d == DEV_KNIGHT ? (phase == PH_ROLL || phase == PH_MAIN) : phase == PH_MAIN);
    fillRound(1004, ry, 254, 34, 8, playable ? 0x1e1b4b : 0x1e293b);
    strokeRound(1004, ry, 254, 34, 8, playable ? 1.8 : 1.0, playable ? 0xa78bfa : 0x334155);

    setFont(FONT_SANS);
    setTextAlign(ALIGN_LEFT);
    text(DEV_NAMES[d], 1014, ry + 22, 12, playable ? 0xf8fafc : 0x94a3b8);

    setFont(FONT_BOLD);
    setTextAlign(ALIGN_RIGHT);
    tReset();
    tNum(MY_DEV[d]);
    if (MY_DEV_NEW[d] > 0) {
      tStr(" (+");
      tNum(MY_DEV_NEW[d]);
      tStr(" mới)");
    }
    tDraw(1248, ry + 22, 12, MY_DEV[d] > 0 ? 0xfef08a : 0x64748b);
  }
}

function drawModals(): void {
  // Incoming or outgoing domestic trade bar
  if (phase == PH_MAIN && tradeActive && modal == MODAL_NONE) {
    if (tradeFrom == localSeat) {
      fillRound(372, 468, 480, 114, 12, 0x0f172a);
      strokeRound(372, 468, 480, 114, 12, 2.0, 0x38bdf8);
      setFont(FONT_BOLD);
      setTextAlign(ALIGN_CENTER);
      text("Đang gửi đề nghị giao dịch tới người chơi khác...", 612, 496, 14, 0xf8fafc);
      drawButton(532, 540, 160, 32, "Hủy Đề Nghị", 0x7f1d1d, 0xf87171, true);
    } else if (tradeIgnoredSeq != lastEvSeq) {
      fillRound(352, 468, 520, 114, 12, 0x0f172a);
      strokeRound(352, 468, 520, 114, 12, 2.2, 0xfbbf24);
      setFont(FONT_BOLD);
      setTextAlign(ALIGN_CENTER);
      tReset();
      tName(tradeFrom, soloBots);
      tStr(" đề nghị đổi: Cho ");
      for (let r = 0; r < NUM_RES; r++) if (TRADE_GIVE[r] > 0) { tNum(TRADE_GIVE[r]); tStr(" "); tStr(RES_NAMES[r]); tStr(" "); }
      tStr(" -> Lấy ");
      for (let r = 0; r < NUM_RES; r++) if (TRADE_WANT[r] > 0) { tNum(TRADE_WANT[r]); tStr(" "); tStr(RES_NAMES[r]); tStr(" "); }
      setTextMaxWidth(490);
      tDraw(612, 504, 13, 0xfef08a);
      setTextMaxWidth(0);

      let canPay = true;
      for (let r = 0; r < NUM_RES; r++) if (MY_RES[r] < TRADE_WANT[r]) canPay = false;
      drawButton(442, 540, 150, 32, "Đồng Ý", 0x15803d, 0x4ade80, canPay);
      drawButton(612, 540, 150, 32, "Bỏ Qua", 0x334155, 0x94a3b8, true);
    }
  }

  // 7-Discard Modal
  if (phase == PH_DISCARD && DISCARD_OWED[localSeat] > 0) {
    fillRound(402, 164, 420, 240, 14, 0x0f172a);
    strokeRound(402, 164, 420, 240, 14, 2.4, 0xef4444);
    setFont(FONT_BOLD);
    setTextAlign(ALIGN_CENTER);
    let selSum = 0;
    for (let r = 0; r < NUM_RES; r++) selSum += DISCARD_SEL[r];
    tReset();
    tStr("Xúc xắc ra 7! Hãy bỏ ");
    tNum(DISCARD_OWED[localSeat]);
    tStr(" tài nguyên (Đã chọn ");
    tNum(selSum);
    tStr(")");
    tDraw(612, 196, 15, 0xfca5a5);

    for (let r = 0; r < NUM_RES; r++) {
      const cx: f32 = <f32>432.0 + <f32>r * <f32>78.0;
      drawImage(IMG_RES_BASE + r, cx + 12, 214, 42, 42);
      setFont(FONT_BOLD);
      setTextAlign(ALIGN_CENTER);
      tReset();
      tNum(DISCARD_SEL[r]);
      tStr("/");
      tNum(MY_RES[r]);
      tDraw(cx + 33, 278, 13, 0xf8fafc);
      drawButton(cx + 2, 294, 30, 26, "-", 0x334155, 0x94a3b8, DISCARD_SEL[r] > 0);
      drawButton(cx + 36, 294, 30, 26, "+", 0x1e3a5f, 0x38bdf8, DISCARD_SEL[r] < MY_RES[r] && selSum < DISCARD_OWED[localSeat]);
    }
    drawButton(522, 344, 180, 42, "Xác Nhận Bỏ", 0x991b1b, 0xf87171, selSum == DISCARD_OWED[localSeat]);
    return;
  }

  // Steal Victim Picker Modal
  if (phase == PH_ROBBER_STEAL && turn == localSeat) {
    fillRound(422, 194, 380, 236, 14, 0x0f172a);
    strokeRound(422, 194, 380, 236, 14, 2.4, 0xfbbf24);
    setFont(FONT_BOLD);
    setTextAlign(ALIGN_CENTER);
    text("Chọn người chơi để cướp 1 tài nguyên", 612, 228, 15, 0xfef08a);

    let idx = 0;
    for (let q = 0; q < seatCount; q++) {
      if (q == localSeat || RES_COUNTS[q] <= 0) continue;
      let touches = false;
      for (let v = 0; v < vertexCount; v++) {
        if (<i32>V_BLD[v] != BLD_NONE && <i32>V_OWN[v] == q) {
          const dx = VERT_X[v] - HEX_X[robberHex];
          const dy = VERT_Y[v] - HEX_Y[robberHex];
          if (dx * dx + dy * dy <= (hexRadius + 6) * (hexRadius + 6)) {
            touches = true;
            break;
          }
        }
      }
      if (!touches) continue;
      const by: f32 = 258 + <f32>idx * 42;
      fillRound(452, by, 320, 34, 8, 0x1e293b);
      strokeRound(452, by, 320, 34, 8, 1.5, SEAT_COLORS[q % 6]);
      setFont(FONT_BOLD);
      setTextAlign(ALIGN_CENTER);
      tReset();
      tName(q, soloBots);
      tStr(" ("); tNum(RES_COUNTS[q]); tStr(" lá)");
      tDraw(612, by + 22, 13, 0xf8fafc);
      idx++;
    }
    return;
  }

  // Maritime Trade Modal
  if (modal == MODAL_MARITIME) {
    fillRound(392, 150, 440, 296, 14, 0x0f172a);
    strokeRound(392, 150, 440, 296, 14, 2.2, 0x22d3ee);
    setFont(FONT_BOLD);
    setTextAlign(ALIGN_CENTER);
    text("Đổi Tài Nguyên với Ngân Hàng / Cảng", 612, 182, 15, 0xe0f2fe);

    for (let r = 0; r < NUM_RES; r++) {
      const cx: f32 = <f32>420.0 + <f32>r * <f32>78.0;
      const ratio = tradeRatioFor(localSeat, r, V_BLD, V_OWN);
      fillRound(cx, 206, 68, 62, 8, marGive == r ? 0x164e63 : 0x1e293b);
      strokeRound(cx, 206, 68, 62, 8, marGive == r ? 2.2 : 1.0, marGive == r ? 0x22d3ee : 0x475569);
      drawImage(IMG_RES_BASE + r, cx + 18, 212, 32, 32);
      setFont(FONT_BOLD);
      setTextAlign(ALIGN_CENTER);
      tReset();
      tNum(ratio);
      tStr(":1");
      tDraw(cx + 34, 260, 11, MY_RES[r] >= ratio ? 0xfef08a : 0x64748b);

      fillRound(cx, 304, 68, 54, 8, marWant == r ? 0x14532d : 0x1e293b);
      strokeRound(cx, 304, 68, 54, 8, marWant == r ? 2.2 : 1.0, marWant == r ? 0x4ade80 : 0x475569);
      drawImage(IMG_RES_BASE + r, cx + 18, 310, 32, 32);
      tReset();
      tStr("Nhận");
      tDraw(cx + 34, 353, 10, 0xcbd5e1);
    }

    const rUse = tradeRatioFor(localSeat, marGive, V_BLD, V_OWN);
    drawButton(442, 384, 170, 40, "Đổi Ngay", 0x0e7490, 0x22d3ee, marGive != marWant && MY_RES[marGive] >= rUse && BANK[marWant] >= 1);
    drawButton(626, 384, 140, 40, "Đóng", 0x334155, 0x94a3b8, true);
    return;
  }

  // Domestic Player Trade Offer Modal
  if (modal == MODAL_TRADE_OFFER) {
    fillRound(382, 144, 460, 304, 14, 0x0f172a);
    strokeRound(382, 144, 460, 304, 14, 2.2, 0x60a5fa);
    setFont(FONT_BOLD);
    setTextAlign(ALIGN_CENTER);
    text("Tạo Đề Nghị Giao Dịch", 612, 174, 15, 0xe0f2fe);
    setFont(FONT_SANS);
    setTextAlign(ALIGN_LEFT);
    text("Bạn cho đi:", 412, 198, 12, 0x93c5fd);
    text("Bạn muốn nhận:", 412, 298, 12, 0x86efac);

    let gs = 0;
    let ws = 0;
    for (let r = 0; r < NUM_RES; r++) {
      gs += OFFER_GIVE[r];
      ws += OFFER_WANT[r];
      const cx: f32 = <f32>412.0 + <f32>r * <f32>82.0;
      drawImage(IMG_RES_BASE + r, cx + 2, 204, 24, 24);
      setFont(FONT_BOLD);
      setTextAlign(ALIGN_LEFT);
      tReset(); tNum(OFFER_GIVE[r]); tDraw(cx + 32, 222, 14, 0xfef08a);
      drawButton(cx + 2, 232, 30, 24, "-", 0x334155, 0x94a3b8, OFFER_GIVE[r] > 0);
      drawButton(cx + 38, 232, 30, 24, "+", 0x1e3a5f, 0x38bdf8, OFFER_GIVE[r] < MY_RES[r]);

      drawImage(IMG_RES_BASE + r, cx + 2, 306, 24, 24);
      tReset(); tNum(OFFER_WANT[r]); tDraw(cx + 32, 324, 14, 0x86efac);
      drawButton(cx + 2, 336, 30, 24, "-", 0x334155, 0x94a3b8, OFFER_WANT[r] > 0);
      drawButton(cx + 38, 336, 30, 24, "+", 0x14532d, 0x4ade80, OFFER_WANT[r] < 9);
    }
    drawButton(432, 388, 180, 40, "Gửi Đề Nghị", 0x1d4ed8, 0x60a5fa, gs > 0 && ws > 0);
    drawButton(626, 388, 140, 40, "Đóng", 0x334155, 0x94a3b8, true);
    return;
  }

  if (modal == MODAL_YOP || modal == MODAL_MONOPOLY) {
    fillRound(412, 190, 400, 210, 14, 0x0f172a);
    strokeRound(412, 190, 400, 210, 14, 2.2, 0xc084fc);
    setFont(FONT_BOLD);
    setTextAlign(ALIGN_CENTER);
    text(modal == MODAL_YOP ? "Năm Phong Phú: Chọn 2 tài nguyên từ Ngân hàng" : "Độc Quyền: Chọn 1 loại tài nguyên để thu toàn bộ", 612, 222, 14, 0xf3e8ff);

    for (let r = 0; r < NUM_RES; r++) {
      const cx: f32 = <f32>432.0 + <f32>r * <f32>74.0;
      const sel = modal == MODAL_YOP ? (yopPick0 == r || yopPick1 == r) : (monoPick == r);
      fillRound(cx, 250, 64, 64, 8, sel ? 0x581c87 : 0x1e293b);
      strokeRound(cx, 250, 64, 64, 8, sel ? 2.4 : 1.0, sel ? 0xe879f9 : 0x475569);
      drawImage(IMG_RES_BASE + r, cx + 12, 256, 40, 40);
      setFont(FONT_SANS);
      setTextAlign(ALIGN_CENTER);
      text(RES_NAMES[r], cx + 32, 310, 10, 0xe2e8f0);
    }
    drawButton(442, 342, 170, 38, "Xác Nhận", 0x7e22ce, 0xd8b4fe, modal == MODAL_MONOPOLY || yopPick0 >= 0);
    drawButton(626, 342, 130, 38, "Đóng", 0x334155, 0x94a3b8, true);
    return;
  }

  // Game Over Overlay
  if (phase == PH_GAME_OVER) {
    fillRound(362, 128, 500, 360, 16, 0x0f172a);
    strokeRound(362, 128, 500, 360, 16, 3.0, 0xfacc15);
    setFont(FONT_BOLD);
    setTextAlign(ALIGN_CENTER);
    tReset();
    tName(winner, soloBots);
    tStr(" CHIẾN THẮNG ĐẢO CATAN!");
    tDraw(612, 172, 20, 0xfef08a);

    for (let p = 0; p < seatCount; p++) {
      const ry: f32 = 198 + <f32>p * 36;
      const tot = PUBLIC_VP[p] + REVEAL_VP[p];
      fillRound(402, ry, 420, 30, 8, p == winner ? 0x422006 : 0x1e293b);
      fillEllipse(418, ry + 15, 6, 6, SEAT_COLORS[p % 6]);
      setFont(FONT_BOLD);
      setTextAlign(ALIGN_LEFT);
      tReset();
      tName(p, soloBots);
      tDraw(432, ry + 20, 13, 0xf8fafc);

      setTextAlign(ALIGN_RIGHT);
      tReset();
      tNum(tot);
      tStr(" Điểm");
      if (REVEAL_VP[p] > 0) {
        tStr(" (gồm ");
        tNum(REVEAL_VP[p]);
        tStr(" Thẻ VP)");
      }
      tDraw(808, ry + 20, 13, p == winner ? 0xfef08a : 0xcbd5e1);
    }

    drawButton(512, 428, 200, 44, "Chơi Ván Mới", 0x15803d, 0x4ade80, true);
  }
}

export function viewRender(): void {
  hostClear(0x071e34);
  if (shakeT > 0) {
    const mag: f32 = shakeT * 18.0;
    setOrigin(<f32>Math.sin(<f64>(clock * 60.0)) * mag, <f32>Math.cos(<f64>(clock * 52.0)) * mag * 0.6);
  }

  if (!hasState) {
    setFont(FONT_BOLD);
    setTextAlign(ALIGN_CENTER);
    text("Đang kết nối Đảo Catan...", W * 0.5, H * 0.5, 22, 0xe2e8f0);
    return;
  }

  drawBoard();
  setOrigin(0, 0);
  drawTopBanner();
  drawPlayerSidebar();
  drawBottomResourceDock();
  drawRightSidebar();
  drawModals();
  renderFxOverlay(soloBots);
}

// ---------- Debug getters for headless test.mjs ----------
export function viewDebugPhase(): i32 { return phase; }
export function viewDebugTurn(): i32 { return turn; }
export function viewDebugWinner(): i32 { return winner; }
export function viewDebugLongestOwner(): i32 { return longestOwner; }
export function viewDebugArmyOwner(): i32 { return armyOwner; }
export function viewDebugRobberHex(): i32 { return robberHex; }
export function viewDebugHasState(): bool { return hasState; }
export function viewDebugResCount(p: i32): i32 { return RES_COUNTS[p]; }
export function viewDebugPublicVP(p: i32): i32 { return PUBLIC_VP[p]; }
export function viewDebugMyRes(r: i32): i32 { return MY_RES[r]; }
export function viewDebugMyDev(d: i32): i32 { return MY_DEV[d]; }
export function viewDebugMyDevNew(d: i32): i32 { return MY_DEV_NEW[d]; }
export function viewDebugRoadLen(p: i32): i32 { return ROAD_LENS[p]; }
export function viewDebugDiscardOwed(p: i32): i32 { return DISCARD_OWED[p]; }
