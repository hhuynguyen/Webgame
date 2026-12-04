// Authoritative Settlers of Catan dealer (runs on Seat 0).

import {
  HEX_NUMBER, HEX_TERRAIN, HEX_VERTS, PORT_EDGE, PORT_TYPE, VERT_HEXES,
  VERT_HEX_COUNT, applyPortsToBoard, edgeCount, generateBalancedMap, hexCount,
  initTopology, isExtended, portCount, terrainToRes, vertexCount,
} from "./board";
import { netSendReliable, randU32 } from "./host";
import {
  botPickExpansionRoad, botPickMonopolyRes, botPickRobberHex, botPickSetupRoad,
  botPickSetupSettlement, botPickTrade, botScoreVertex, botShouldPlayKnightBeforeRoll,
  calcLongestRoad, canPlaceRoad, canPlaceSettlement, canUpgradeCity,
  hasAnyLegalRoad, tradeRatioFor,
} from "./rules";
import {
  BLD_CITY, BLD_NONE, BLD_SETTLEMENT, DEV_KNIGHT, DEV_MONOPOLY, DEV_ROAD_BUILDING,
  DEV_VP, DEV_YEAR_OF_PLENTY, EV_BUILD_CITY, EV_BUILD_ROAD, EV_BUILD_SETTLEMENT,
  EV_DEV_BUY, EV_DEV_PLAY, EV_DISCARD, EV_LARGEST_ARMY, EV_LONGEST_ROAD, EV_MAP,
  EV_NONE, EV_PRODUCTION, EV_ROBBER, EV_ROLL, EV_STEAL, EV_TRADE, EV_WIN,
  MAX_CITIES, MAX_DEV_DECK, MAX_EDGES, MAX_PLAYERS, MAX_PROD, MAX_ROADS,
  MAX_SETTLEMENTS, MAX_VERTICES, MSG_BUILD_CITY, MSG_BUILD_ROAD,
  MSG_BUILD_SETTLEMENT, MSG_BUY_DEV, MSG_DISCARD, MSG_END_TURN, MSG_HELLO,
  MSG_MARITIME_TRADE, MSG_MOVE_ROBBER, MSG_PLAY_DEV, MSG_REMATCH, MSG_REROLL_MAP,
  MSG_ROLL, MSG_STATE, MSG_STEAL_TARGET, MSG_TOGGLE_EXTENDED, MSG_TRADE_CANCEL,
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
  OFF_TURN, OFF_VERTEX_PACK, OFF_WINNER, PH_DISCARD, PH_GAME_OVER, PH_MAIN,
  PH_ROAD_BUILDING, PH_ROBBER_MOVE, PH_ROBBER_STEAL, PH_ROLL, PH_SETUP_ROAD,
  PH_SETUP_SETTLEMENT, RES_BRICK, RES_ORE, RES_SHEEP, RES_WHEAT, RES_WOOD,
  OFF_TURN_TIMER, OFF_TURN_TIMER_TOTAL, STATE_LEN, TURN_TIMEOUT_MS, WIN_VP,
} from "./shared";
import { viewOnState } from "./view";

// Authoritative game state
const RES = new StaticArray<i32>(MAX_PLAYERS * NUM_RES);
const DEV_HAND = new StaticArray<i32>(MAX_PLAYERS * NUM_DEV);
const DEV_NEW = new StaticArray<i32>(MAX_PLAYERS * NUM_DEV);
const BANK = new StaticArray<i32>(NUM_RES);
const KNIGHTS_PLAYED = new StaticArray<i32>(MAX_PLAYERS);
const ROAD_LENS = new StaticArray<i32>(MAX_PLAYERS);
const ROADS_BUILT = new StaticArray<i32>(MAX_PLAYERS);
const SETS_BUILT = new StaticArray<i32>(MAX_PLAYERS);
const CITIES_BUILT = new StaticArray<i32>(MAX_PLAYERS);
const DISCARD_OWED = new StaticArray<i32>(MAX_PLAYERS);
const PUBLIC_VP = new StaticArray<i32>(MAX_PLAYERS);
const RES_TOTALS = new StaticArray<i32>(MAX_PLAYERS);

const V_BLD = new StaticArray<u8>(MAX_VERTICES);
const V_OWN = new StaticArray<u8>(MAX_VERTICES);
const E_OWN = new StaticArray<u8>(MAX_EDGES);

const DEV_DECK = new StaticArray<u8>(MAX_DEV_DECK);
let devDeckSize: i32 = 25;
let devDeckTop: i32 = 0;

// Active domestic trade offer
let tradeActive: bool = false;
let tradeFrom: i32 = 0;
const TRADE_GIVE = new StaticArray<i32>(NUM_RES);
const TRADE_WANT = new StaticArray<i32>(NUM_RES);

// Production entries emitted on dice roll / setup 2nd settlement
let prodCount: i32 = 0;
const PROD_HEX = new StaticArray<u8>(MAX_PROD);
const PROD_RES = new StaticArray<u8>(MAX_PROD);
const PROD_AMT = new StaticArray<u8>(MAX_PROD);
const PROD_SEAT = new StaticArray<u8>(MAX_PROD);

const OWED = new StaticArray<i32>(MAX_PLAYERS * NUM_RES);
const DISCARD_PICK = new StaticArray<i32>(NUM_RES);

const OUT_BUF: usize = memory.data(STATE_LEN);

let humanCount: i32 = 1;
let seatCount: i32 = 4;
let soloBots: bool = true;
let localSeat: i32 = 0;
let phase: i32 = PH_SETUP_SETTLEMENT;
let turn: i32 = 0;
let setupStep: i32 = 0;
let lastSetupVertex: i32 = 0;
let die1: i32 = 0;
let die2: i32 = 0;
let robberHex: i32 = 0;
let robberBlockedHex: i32 = NO_OWNER;
let returnPhase: i32 = PH_MAIN;
let longestRoadOwner: i32 = NO_OWNER;
let largestArmyOwner: i32 = NO_OWNER;
let winner: i32 = NO_OWNER;
let devPlayedThisTurn: bool = false;
let freeRoadsLeft: i32 = 0;
let mapGen: i32 = 0;

let evSeq: i32 = 0;
let evType: i32 = EV_NONE;
let evActor: i32 = 0;
let evTarget: i32 = NO_OWNER;
let evArg0: i32 = 0;
let evArg1: i32 = 0;

let botTimer: f32 = 0;
let broadcastPending: bool = false;
let turnTimerMs: f32 = TURN_TIMEOUT_MS;
let timerPhase: i32 = -1;
let timerTurn: i32 = -1;
let timerEventSeq: i32 = -1;

function randBelow(n: i32): i32 {
  return <i32>((<u32>randU32()) % <u32>n);
}

function isBotSeat(seat: i32): bool {
  return soloBots && seat > 0;
}

function totalRes(p: i32): i32 {
  const b = p * NUM_RES;
  return RES[b] + RES[b + 1] + RES[b + 2] + RES[b + 3] + RES[b + 4];
}

function totalDev(p: i32): i32 {
  const b = p * NUM_DEV;
  let sum = 0;
  for (let i = 0; i < NUM_DEV; i++) sum += DEV_HAND[b + i] + DEV_NEW[b + i];
  return sum;
}

function secretVP(p: i32): i32 {
  return DEV_HAND[p * NUM_DEV + DEV_VP] + DEV_NEW[p * NUM_DEV + DEV_VP];
}

function computePublicVP(p: i32): i32 {
  let vp = SETS_BUILT[p] + CITIES_BUILT[p] * 2;
  if (longestRoadOwner == p) vp += 2;
  if (largestArmyOwner == p) vp += 2;
  return vp;
}

function totalVP(p: i32): i32 {
  return computePublicVP(p) + secretVP(p);
}

function pushEvent(type: i32, actor: i32, target: i32, arg0: i32, arg1: i32): void {
  evSeq = (evSeq + 1) & 0xffff;
  evType = type;
  evActor = actor;
  evTarget = target;
  evArg0 = arg0;
  evArg1 = arg1;
}

function pushProd(hexIdx: i32, resType: i32, amt: i32, seat: i32): void {
  if (prodCount >= MAX_PROD || amt <= 0) return;
  PROD_HEX[prodCount] = <u8>hexIdx;
  PROD_RES[prodCount] = <u8>resType;
  PROD_AMT[prodCount] = <u8>amt;
  PROD_SEAT[prodCount] = <u8>seat;
  prodCount++;
}

function buildDevDeck(extended: bool): void {
  let n = 0;
  const knights = extended ? 20 : 14;
  const vps = 5;
  const extras = extended ? 3 : 2;
  for (let i = 0; i < knights; i++) DEV_DECK[n++] = <u8>DEV_KNIGHT;
  for (let i = 0; i < vps; i++) DEV_DECK[n++] = <u8>DEV_VP;
  for (let i = 0; i < extras; i++) DEV_DECK[n++] = <u8>DEV_ROAD_BUILDING;
  for (let i = 0; i < extras; i++) DEV_DECK[n++] = <u8>DEV_YEAR_OF_PLENTY;
  for (let i = 0; i < extras; i++) DEV_DECK[n++] = <u8>DEV_MONOPOLY;
  devDeckSize = n;
  devDeckTop = 0;
  for (let i = n - 1; i > 0; i--) {
    const j = randBelow(i + 1);
    const tmp = DEV_DECK[i];
    DEV_DECK[i] = DEV_DECK[j];
    DEV_DECK[j] = tmp;
  }
}

function setupSeatForStep(step: i32): i32 {
  return step < seatCount ? step : 2 * seatCount - 1 - step;
}

function recomputeLongestRoad(): i32 {
  for (let p = 0; p < seatCount; p++) {
    ROAD_LENS[p] = calcLongestRoad(p, V_BLD, V_OWN, E_OWN);
  }
  const prev = longestRoadOwner;
  let maxLen = 0;
  for (let p = 0; p < seatCount; p++) {
    if (ROAD_LENS[p] > maxLen) maxLen = ROAD_LENS[p];
  }
  if (maxLen < 5) {
    longestRoadOwner = NO_OWNER;
    return prev != longestRoadOwner ? longestRoadOwner : -1;
  }
  if (prev != NO_OWNER && ROAD_LENS[prev] == maxLen) {
    return -1;
  }
  let topCount = 0;
  let topSeat = NO_OWNER;
  for (let p = 0; p < seatCount; p++) {
    if (ROAD_LENS[p] == maxLen) {
      topCount++;
      topSeat = p;
    }
  }
  longestRoadOwner = topCount == 1 ? topSeat : NO_OWNER;
  return prev != longestRoadOwner ? longestRoadOwner : -1;
}

function recomputeLargestArmy(): i32 {
  const prev = largestArmyOwner;
  const threshold = prev == NO_OWNER ? 3 : KNIGHTS_PLAYED[prev] + 1;
  let best = NO_OWNER;
  let bestVal = threshold - 1;
  for (let p = 0; p < seatCount; p++) {
    if (KNIGHTS_PLAYED[p] > bestVal) {
      bestVal = KNIGHTS_PLAYED[p];
      best = p;
    }
  }
  if (best != NO_OWNER) {
    largestArmyOwner = best;
    return prev != largestArmyOwner ? largestArmyOwner : -1;
  }
  return -1;
}

function refreshVPAndCheckWin(): bool {
  for (let p = 0; p < seatCount; p++) {
    RES_TOTALS[p] = totalRes(p);
    PUBLIC_VP[p] = computePublicVP(p);
  }
  if (phase != PH_SETUP_SETTLEMENT && phase != PH_SETUP_ROAD && totalVP(turn) >= WIN_VP) {
    winner = turn;
    phase = PH_GAME_OVER;
    tradeActive = false;
    pushEvent(EV_WIN, winner, NO_OWNER, totalVP(winner), 0);
    return true;
  }
  return false;
}

function buildStateFor(seat: i32): void {
  memory.fill(OUT_BUF, 0, STATE_LEN);
  store<u8>(OUT_BUF, <u8>MSG_STATE, 0);
  store<u8>(OUT_BUF, <u8>phase, OFF_PHASE);
  store<u8>(OUT_BUF, <u8>seatCount, OFF_SEATS);
  store<u8>(OUT_BUF, soloBots ? 1 : 0, OFF_BOTS);
  store<u8>(OUT_BUF, isExtended ? 1 : 0, OFF_EXTENDED);
  store<u8>(OUT_BUF, <u8>turn, OFF_TURN);
  store<u16>(OUT_BUF + OFF_TURN_TIMER, <u16>Mathf.ceil(turnTimerMs / 1000));
  store<u16>(OUT_BUF + OFF_TURN_TIMER_TOTAL, <u16>(TURN_TIMEOUT_MS / 1000));
  store<u8>(OUT_BUF, <u8>setupStep, OFF_SETUP_STEP);
  store<u8>(OUT_BUF, <u8>lastSetupVertex, OFF_LAST_SETUP_V);
  store<u8>(OUT_BUF, <u8>die1, OFF_DIE1);
  store<u8>(OUT_BUF, <u8>die2, OFF_DIE2);
  store<u8>(OUT_BUF, <u8>robberHex, OFF_ROBBER_HEX);
  store<u8>(OUT_BUF, <u8>robberBlockedHex, OFF_ROBBER_BLOCKED);
  store<u8>(OUT_BUF, <u8>longestRoadOwner, OFF_LONGEST_OWNER);
  store<u8>(OUT_BUF, <u8>largestArmyOwner, OFF_ARMY_OWNER);
  store<u8>(OUT_BUF, <u8>winner, OFF_WINNER);
  store<u8>(OUT_BUF, devPlayedThisTurn ? 1 : 0, OFF_DEV_PLAYED);
  store<u8>(OUT_BUF, <u8>freeRoadsLeft, OFF_FREE_ROADS);
  store<u8>(OUT_BUF, <u8>(devDeckSize - devDeckTop), OFF_DEV_DECK_LEFT);
  store<u16>(OUT_BUF + OFF_EV_SEQ, <u16>evSeq);
  store<u8>(OUT_BUF, <u8>evType, OFF_EV_TYPE);
  store<u8>(OUT_BUF, <u8>evActor, OFF_EV_ACTOR);
  store<u8>(OUT_BUF, <u8>evTarget, OFF_EV_TARGET);
  store<u8>(OUT_BUF, <u8>evArg0, OFF_EV_ARG0);
  store<u8>(OUT_BUF, <u8>evArg1, OFF_EV_ARG1);

  for (let r = 0; r < NUM_RES; r++) {
    store<u8>(OUT_BUF + OFF_BANK + <usize>r, <u8>BANK[r]);
  }
  for (let p = 0; p < seatCount; p++) {
    store<u8>(OUT_BUF + OFF_RES_COUNTS + <usize>p, <u8>totalRes(p));
    store<u8>(OUT_BUF + OFF_DEV_COUNTS + <usize>p, <u8>totalDev(p));
    store<u8>(OUT_BUF + OFF_KNIGHTS + <usize>p, <u8>KNIGHTS_PLAYED[p]);
    store<u8>(OUT_BUF + OFF_ROAD_LENS + <usize>p, <u8>ROAD_LENS[p]);
    store<u8>(OUT_BUF + OFF_PUBLIC_VP + <usize>p, <u8>computePublicVP(p));
    const reveal = phase == PH_GAME_OVER ? secretVP(p) : 0;
    store<u8>(OUT_BUF + OFF_REVEAL_VP + <usize>p, <u8>reveal);
    store<u8>(OUT_BUF + OFF_DISCARD_OWED + <usize>p, <u8>DISCARD_OWED[p]);
    store<u8>(OUT_BUF + OFF_ROADS_BUILT + <usize>p, <u8>ROADS_BUILT[p]);
    store<u8>(OUT_BUF + OFF_SETS_BUILT + <usize>p, <u8>SETS_BUILT[p]);
    store<u8>(OUT_BUF + OFF_CITIES_BUILT + <usize>p, <u8>CITIES_BUILT[p]);
  }
  for (let r = 0; r < NUM_RES; r++) {
    store<u8>(OUT_BUF + OFF_MY_RES + <usize>r, <u8>RES[seat * NUM_RES + r]);
  }
  for (let d = 0; d < NUM_DEV; d++) {
    store<u8>(OUT_BUF + OFF_MY_DEV + <usize>d, <u8>DEV_HAND[seat * NUM_DEV + d]);
    store<u8>(OUT_BUF + OFF_MY_DEV_NEW + <usize>d, <u8>DEV_NEW[seat * NUM_DEV + d]);
  }

  store<u8>(OUT_BUF, tradeActive ? 1 : 0, OFF_TRADE_ACTIVE);
  store<u8>(OUT_BUF, <u8>tradeFrom, OFF_TRADE_FROM);
  for (let r = 0; r < NUM_RES; r++) {
    store<u8>(OUT_BUF + OFF_TRADE_GIVE + <usize>r, <u8>TRADE_GIVE[r]);
    store<u8>(OUT_BUF + OFF_TRADE_WANT + <usize>r, <u8>TRADE_WANT[r]);
  }

  for (let h = 0; h < hexCount; h++) {
    store<u8>(OUT_BUF + OFF_HEX_TERRAIN + <usize>h, HEX_TERRAIN[h]);
    store<u8>(OUT_BUF + OFF_HEX_NUMBER + <usize>h, HEX_NUMBER[h]);
  }
  for (let i = 0; i < portCount; i++) {
    store<u8>(OUT_BUF + OFF_PORT_EDGE + <usize>i, PORT_EDGE[i]);
    store<u8>(OUT_BUF + OFF_PORT_TYPE + <usize>i, PORT_TYPE[i]);
  }
  for (let v = 0; v < vertexCount; v++) {
    const b = <i32>V_BLD[v];
    const pack = b == BLD_NONE ? NO_OWNER : ((b << 4) | <i32>V_OWN[v]);
    store<u8>(OUT_BUF + OFF_VERTEX_PACK + <usize>v, <u8>pack);
  }
  for (let e = 0; e < edgeCount; e++) {
    store<u8>(OUT_BUF + OFF_EDGE_OWNER + <usize>e, E_OWN[e]);
  }

  store<u8>(OUT_BUF, <u8>prodCount, OFF_PROD_COUNT);
  for (let i = 0; i < prodCount; i++) {
    const base = OFF_PROD_LIST + <usize>(i * 4);
    store<u8>(base, PROD_HEX[i]);
    store<u8>(base + 1, PROD_RES[i]);
    store<u8>(base + 2, PROD_AMT[i]);
    store<u8>(base + 3, PROD_SEAT[i]);
  }
  store<u16>(OUT_BUF + OFF_MAP_GEN, <u16>mapGen);
}

function broadcastState(): void {
  buildStateFor(localSeat);
  viewOnState(OUT_BUF, STATE_LEN);
  for (let s = 0; s < humanCount; s++) {
    if (s == localSeat) continue;
    buildStateFor(s);
    netSendReliable(s, OUT_BUF, STATE_LEN);
  }
  broadcastPending = false;
}

function startMatch(extended: bool): void {
  initTopology(extended);
  robberHex = generateBalancedMap();
  robberBlockedHex = NO_OWNER;
  mapGen = (mapGen + 1) & 0xffff;
  buildDevDeck(extended);

  const bankInit = extended ? 30 : 19;
  for (let r = 0; r < NUM_RES; r++) BANK[r] = bankInit;

  for (let p = 0; p < MAX_PLAYERS; p++) {
    KNIGHTS_PLAYED[p] = 0;
    ROAD_LENS[p] = 0;
    ROADS_BUILT[p] = 0;
    SETS_BUILT[p] = 0;
    CITIES_BUILT[p] = 0;
    DISCARD_OWED[p] = 0;
    PUBLIC_VP[p] = 0;
    RES_TOTALS[p] = 0;
    for (let r = 0; r < NUM_RES; r++) RES[p * NUM_RES + r] = 0;
    for (let d = 0; d < NUM_DEV; d++) {
      DEV_HAND[p * NUM_DEV + d] = 0;
      DEV_NEW[p * NUM_DEV + d] = 0;
    }
  }

  for (let v = 0; v < MAX_VERTICES; v++) {
    V_BLD[v] = <u8>BLD_NONE;
    V_OWN[v] = <u8>NO_OWNER;
  }
  for (let e = 0; e < MAX_EDGES; e++) {
    E_OWN[e] = <u8>NO_OWNER;
  }

  phase = PH_SETUP_SETTLEMENT;
  setupStep = 0;
  turn = 0;
  lastSetupVertex = 0;
  die1 = 0;
  die2 = 0;
  returnPhase = PH_MAIN;
  longestRoadOwner = NO_OWNER;
  largestArmyOwner = NO_OWNER;
  winner = NO_OWNER;
  devPlayedThisTurn = false;
  freeRoadsLeft = 0;
  tradeActive = false;
  prodCount = 0;
  botTimer = 0.45;
  turnTimerMs = TURN_TIMEOUT_MS;
  timerPhase = phase;
  timerTurn = turn;
  pushEvent(EV_MAP, 0, NO_OWNER, extended ? 1 : 0, 0);
  timerEventSeq = evSeq;
}

export function dealerInit(players: i32, local: i32): void {
  localSeat = local;
  humanCount = max(1, min(MAX_PLAYERS, players));
  soloBots = humanCount == 1;
  seatCount = soloBots ? 4 : humanCount;
  evSeq = 0;
  mapGen = 0;
  startMatch(seatCount >= 5);
  broadcastState();
}

// ---------- Core Game Actions (Authoritative) ----------

function tryBuildSettlement(p: i32, v: i32): bool {
  if (phase == PH_SETUP_SETTLEMENT) {
    if (p != turn) return false;
    if (!canPlaceSettlement(p, v, true, SETS_BUILT[p], V_BLD, V_OWN, E_OWN)) return false;

    V_BLD[v] = <u8>BLD_SETTLEMENT;
    V_OWN[v] = <u8>p;
    SETS_BUILT[p]++;
    lastSetupVertex = v;
    prodCount = 0;

    // Second settlement grants 1 resource from each adjacent non-desert hex
    if (setupStep >= seatCount) {
      const hc = <i32>VERT_HEX_COUNT[v];
      for (let i = 0; i < hc; i++) {
        const h = <i32>VERT_HEXES[v * 3 + i];
        const r = terrainToRes(<i32>HEX_TERRAIN[h]);
        if (r >= 0 && BANK[r] > 0) {
          BANK[r]--;
          RES[p * NUM_RES + r]++;
          pushProd(h, r, 1, p);
        }
      }
      pushEvent(EV_PRODUCTION, p, NO_OWNER, 0, prodCount);
    } else {
      pushEvent(EV_BUILD_SETTLEMENT, p, NO_OWNER, v, 0);
    }

    phase = PH_SETUP_ROAD;
    refreshVPAndCheckWin();
    broadcastPending = true;
    return true;
  }

  if (phase != PH_MAIN || p != turn) return false;
  const rb = p * NUM_RES;
  if (RES[rb + RES_WOOD] < 1 || RES[rb + RES_BRICK] < 1 || RES[rb + RES_SHEEP] < 1 || RES[rb + RES_WHEAT] < 1) {
    return false;
  }
  if (!canPlaceSettlement(p, v, false, SETS_BUILT[p], V_BLD, V_OWN, E_OWN)) return false;

  RES[rb + RES_WOOD]--;
  RES[rb + RES_BRICK]--;
  RES[rb + RES_SHEEP]--;
  RES[rb + RES_WHEAT]--;
  BANK[RES_WOOD]++;
  BANK[RES_BRICK]++;
  BANK[RES_SHEEP]++;
  BANK[RES_WHEAT]++;

  V_BLD[v] = <u8>BLD_SETTLEMENT;
  V_OWN[v] = <u8>p;
  SETS_BUILT[p]++;
  tradeActive = false;

  // Building a settlement on an opponent's road can break their Longest Road
  const roadChanged = recomputeLongestRoad();
  if (roadChanged >= 0) pushEvent(EV_LONGEST_ROAD, roadChanged, NO_OWNER, ROAD_LENS[roadChanged], 0);
  else pushEvent(EV_BUILD_SETTLEMENT, p, NO_OWNER, v, 0);

  refreshVPAndCheckWin();
  broadcastPending = true;
  return true;
}

function tryBuildRoad(p: i32, e: i32): bool {
  if (phase == PH_SETUP_ROAD) {
    if (p != turn) return false;
    if (!canPlaceRoad(p, e, true, lastSetupVertex, ROADS_BUILT[p], V_BLD, V_OWN, E_OWN)) return false;
    E_OWN[e] = <u8>p;
    ROADS_BUILT[p]++;
    recomputeLongestRoad();
    pushEvent(EV_BUILD_ROAD, p, NO_OWNER, e, 0);

    setupStep++;
    if (setupStep >= seatCount * 2) {
      phase = PH_ROLL;
      turn = 0;
      devPlayedThisTurn = false;
    } else {
      phase = PH_SETUP_SETTLEMENT;
      turn = setupSeatForStep(setupStep);
    }
    refreshVPAndCheckWin();
    broadcastPending = true;
    return true;
  }

  if (phase == PH_ROAD_BUILDING) {
    if (p != turn) return false;
    if (!canPlaceRoad(p, e, false, 0, ROADS_BUILT[p], V_BLD, V_OWN, E_OWN)) return false;
    E_OWN[e] = <u8>p;
    ROADS_BUILT[p]++;
    freeRoadsLeft--;

    const roadChanged = recomputeLongestRoad();
    if (roadChanged >= 0) pushEvent(EV_LONGEST_ROAD, roadChanged, NO_OWNER, ROAD_LENS[roadChanged], 0);
    else pushEvent(EV_BUILD_ROAD, p, NO_OWNER, e, 1);

    if (!refreshVPAndCheckWin()) {
      if (freeRoadsLeft <= 0 || !hasAnyLegalRoad(p, ROADS_BUILT[p], V_BLD, V_OWN, E_OWN)) {
        freeRoadsLeft = 0;
        phase = PH_MAIN;
      }
    }
    broadcastPending = true;
    return true;
  }

  if (phase != PH_MAIN || p != turn) return false;
  const rb = p * NUM_RES;
  if (RES[rb + RES_WOOD] < 1 || RES[rb + RES_BRICK] < 1) return false;
  if (!canPlaceRoad(p, e, false, 0, ROADS_BUILT[p], V_BLD, V_OWN, E_OWN)) return false;

  RES[rb + RES_WOOD]--;
  RES[rb + RES_BRICK]--;
  BANK[RES_WOOD]++;
  BANK[RES_BRICK]++;

  E_OWN[e] = <u8>p;
  ROADS_BUILT[p]++;
  tradeActive = false;

  const roadChanged = recomputeLongestRoad();
  if (roadChanged >= 0) pushEvent(EV_LONGEST_ROAD, roadChanged, NO_OWNER, ROAD_LENS[roadChanged], 0);
  else pushEvent(EV_BUILD_ROAD, p, NO_OWNER, e, 0);

  refreshVPAndCheckWin();
  broadcastPending = true;
  return true;
}

function tryBuildCity(p: i32, v: i32): bool {
  if (phase != PH_MAIN || p != turn) return false;
  const rb = p * NUM_RES;
  if (RES[rb + RES_WHEAT] < 2 || RES[rb + RES_ORE] < 3) return false;
  if (!canUpgradeCity(p, v, CITIES_BUILT[p], V_BLD, V_OWN)) return false;

  RES[rb + RES_WHEAT] -= 2;
  RES[rb + RES_ORE] -= 3;
  BANK[RES_WHEAT] += 2;
  BANK[RES_ORE] += 3;

  V_BLD[v] = <u8>BLD_CITY;
  SETS_BUILT[p]--;
  CITIES_BUILT[p]++;
  tradeActive = false;

  pushEvent(EV_BUILD_CITY, p, NO_OWNER, v, 0);
  refreshVPAndCheckWin();
  broadcastPending = true;
  return true;
}

function executeDiceRoll(p: i32, d1: i32, d2: i32): bool {
  if (phase != PH_ROLL || p != turn) return false;
  die1 = d1;
  die2 = d2;
  const sum = d1 + d2;
  prodCount = 0;
  robberBlockedHex = NO_OWNER;

  if (sum == 7) {
    let anyDiscard = false;
    for (let q = 0; q < seatCount; q++) {
      const tot = totalRes(q);
      if (tot > 7) {
        DISCARD_OWED[q] = tot / 2;
        anyDiscard = true;
      } else {
        DISCARD_OWED[q] = 0;
      }
    }
    returnPhase = PH_MAIN;
    phase = anyDiscard ? PH_DISCARD : PH_ROBBER_MOVE;
    pushEvent(EV_ROLL, p, NO_OWNER, sum, 1);
    refreshVPAndCheckWin();
    broadcastPending = true;
    return true;
  }

  // Gather per-player owed counts across non-robber hexes matching `sum`
  for (let i = 0; i < MAX_PLAYERS * NUM_RES; i++) OWED[i] = 0;

  for (let h = 0; h < hexCount; h++) {
    if (<i32>HEX_NUMBER[h] != sum) continue;
    if (h == robberHex) {
      robberBlockedHex = h;
      continue;
    }
    const r = terrainToRes(<i32>HEX_TERRAIN[h]);
    if (r < 0) continue;
    for (let k = 0; k < 6; k++) {
      const v = <i32>HEX_VERTS[h * 6 + k];
      const b = <i32>V_BLD[v];
      if (b == BLD_NONE) continue;
      const o = <i32>V_OWN[v];
      OWED[o * NUM_RES + r] += b;
    }
  }

  // Apply official Bank Shortage Rule per resource
  for (let r = 0; r < NUM_RES; r++) {
    let sumOwed = 0;
    let receivers = 0;
    let soleSeat = -1;
    for (let q = 0; q < seatCount; q++) {
      const amt = OWED[q * NUM_RES + r];
      if (amt > 0) {
        sumOwed += amt;
        receivers++;
        soleSeat = q;
      }
    }
    if (sumOwed == 0) continue;
    if (sumOwed <= BANK[r]) {
      BANK[r] -= sumOwed;
      for (let q = 0; q < seatCount; q++) RES[q * NUM_RES + r] += OWED[q * NUM_RES + r];
    } else if (receivers == 1 && BANK[r] > 0) {
      OWED[soleSeat * NUM_RES + r] = BANK[r];
      RES[soleSeat * NUM_RES + r] += BANK[r];
      BANK[r] = 0;
    } else {
      // Bank shortage across 2+ players -> nobody receives this resource
      for (let q = 0; q < seatCount; q++) OWED[q * NUM_RES + r] = 0;
    }
  }

  // Record per-hex harvest entries for jumping resource visuals (respecting shortage outcome)
  for (let h = 0; h < hexCount; h++) {
    if (h == robberHex || <i32>HEX_NUMBER[h] != sum) continue;
    const r = terrainToRes(<i32>HEX_TERRAIN[h]);
    if (r < 0) continue;
    for (let q = 0; q < seatCount; q++) {
      if (OWED[q * NUM_RES + r] <= 0) continue;
      let hexAmt = 0;
      for (let k = 0; k < 6; k++) {
        const v = <i32>HEX_VERTS[h * 6 + k];
        if (<i32>V_BLD[v] != BLD_NONE && <i32>V_OWN[v] == q) hexAmt += <i32>V_BLD[v];
      }
      if (hexAmt > 0) {
        const pay = min(hexAmt, OWED[q * NUM_RES + r]);
        OWED[q * NUM_RES + r] -= pay;
        pushProd(h, r, pay, q);
      }
    }
  }

  phase = PH_MAIN;
  pushEvent(prodCount > 0 ? EV_PRODUCTION : EV_ROLL, p, NO_OWNER, sum, prodCount);
  refreshVPAndCheckWin();
  broadcastPending = true;
  return true;
}

function tryDiscard(p: i32, c0: i32, c1: i32, c2: i32, c3: i32, c4: i32): bool {
  if (phase != PH_DISCARD || DISCARD_OWED[p] <= 0) return false;
  const sum = c0 + c1 + c2 + c3 + c4;
  if (sum != DISCARD_OWED[p]) return false;
  const rb = p * NUM_RES;
  if (c0 < 0 || c1 < 0 || c2 < 0 || c3 < 0 || c4 < 0) return false;
  if (c0 > RES[rb] || c1 > RES[rb + 1] || c2 > RES[rb + 2] || c3 > RES[rb + 3] || c4 > RES[rb + 4]) {
    return false;
  }

  RES[rb] -= c0; BANK[0] += c0;
  RES[rb + 1] -= c1; BANK[1] += c1;
  RES[rb + 2] -= c2; BANK[2] += c2;
  RES[rb + 3] -= c3; BANK[3] += c3;
  RES[rb + 4] -= c4; BANK[4] += c4;
  DISCARD_OWED[p] = 0;

  let remaining = false;
  for (let q = 0; q < seatCount; q++) {
    if (DISCARD_OWED[q] > 0) {
      remaining = true;
      break;
    }
  }
  pushEvent(EV_DISCARD, p, NO_OWNER, sum, 0);
  if (!remaining) phase = PH_ROBBER_MOVE;
  refreshVPAndCheckWin();
  broadcastPending = true;
  return true;
}

function countStealVictimsOnHex(actor: i32, h: i32): i32 {
  let mask = 0;
  for (let k = 0; k < 6; k++) {
    const v = <i32>HEX_VERTS[h * 6 + k];
    const b = <i32>V_BLD[v];
    if (b == BLD_NONE) continue;
    const o = <i32>V_OWN[v];
    if (o != actor && totalRes(o) > 0) mask |= (1 << o);
  }
  return mask;
}

function stealRandomCard(thief: i32, victim: i32): i32 {
  const tot = totalRes(victim);
  if (tot <= 0) return -1;
  let pick = randBelow(tot);
  const vb = victim * NUM_RES;
  for (let r = 0; r < NUM_RES; r++) {
    if (pick < RES[vb + r]) {
      RES[vb + r]--;
      RES[thief * NUM_RES + r]++;
      return r;
    }
    pick -= RES[vb + r];
  }
  return -1;
}

function tryMoveRobber(p: i32, h: i32): bool {
  if (phase != PH_ROBBER_MOVE || p != turn) return false;
  if (h < 0 || h >= hexCount || h == robberHex) return false;
  robberHex = h;
  robberBlockedHex = NO_OWNER;

  const mask = countStealVictimsOnHex(p, h);
  let cnt = 0;
  let soleVictim = -1;
  for (let q = 0; q < seatCount; q++) {
    if ((mask & (1 << q)) != 0) {
      cnt++;
      soleVictim = q;
    }
  }

  if (cnt == 0) {
    phase = returnPhase;
    pushEvent(EV_ROBBER, p, NO_OWNER, h, 0);
  } else if (cnt == 1) {
    const res = stealRandomCard(p, soleVictim);
    phase = returnPhase;
    pushEvent(EV_STEAL, p, soleVictim, max(0, res), h);
  } else {
    phase = PH_ROBBER_STEAL;
    pushEvent(EV_ROBBER, p, NO_OWNER, h, cnt);
  }
  refreshVPAndCheckWin();
  broadcastPending = true;
  return true;
}

function tryStealTarget(p: i32, victim: i32): bool {
  if (phase != PH_ROBBER_STEAL || p != turn) return false;
  if (victim < 0 || victim >= seatCount || victim == p) return false;
  const mask = countStealVictimsOnHex(p, robberHex);
  if ((mask & (1 << victim)) == 0) return false;
  const res = stealRandomCard(p, victim);
  phase = returnPhase;
  pushEvent(EV_STEAL, p, victim, max(0, res), robberHex);
  refreshVPAndCheckWin();
  broadcastPending = true;
  return true;
}

function tryBuyDev(p: i32): bool {
  if (phase != PH_MAIN || p != turn) return false;
  if (devDeckTop >= devDeckSize) return false;
  const rb = p * NUM_RES;
  if (RES[rb + RES_SHEEP] < 1 || RES[rb + RES_WHEAT] < 1 || RES[rb + RES_ORE] < 1) return false;

  RES[rb + RES_SHEEP]--;
  RES[rb + RES_WHEAT]--;
  RES[rb + RES_ORE]--;
  BANK[RES_SHEEP]++;
  BANK[RES_WHEAT]++;
  BANK[RES_ORE]++;

  const card = <i32>DEV_DECK[devDeckTop++];
  DEV_NEW[p * NUM_DEV + card]++;
  tradeActive = false;

  pushEvent(EV_DEV_BUY, p, NO_OWNER, card == DEV_VP ? 1 : 0, 0);
  refreshVPAndCheckWin();
  broadcastPending = true;
  return true;
}

function tryPlayDev(p: i32, devType: i32, arg0: i32, arg1: i32): bool {
  if (p != turn || devPlayedThisTurn) return false;
  if (devType == DEV_KNIGHT) {
    if (phase != PH_MAIN && phase != PH_ROLL) return false;
  } else {
    if (phase != PH_MAIN) return false;
  }
  if (devType < 0 || devType >= NUM_DEV || devType == DEV_VP) return false;
  const db = p * NUM_DEV;
  if (DEV_HAND[db + devType] <= 0) return false;

  DEV_HAND[db + devType]--;
  devPlayedThisTurn = true;
  tradeActive = false;

  if (devType == DEV_KNIGHT) {
    KNIGHTS_PLAYED[p]++;
    const armyWinner = recomputeLargestArmy();
    if (armyWinner >= 0) pushEvent(EV_LARGEST_ARMY, armyWinner, NO_OWNER, KNIGHTS_PLAYED[armyWinner], 0);
    else pushEvent(EV_DEV_PLAY, p, NO_OWNER, DEV_KNIGHT, 0);

    if (!refreshVPAndCheckWin()) {
      returnPhase = phase == PH_ROLL ? PH_ROLL : PH_MAIN;
      phase = PH_ROBBER_MOVE;
    }
    broadcastPending = true;
    return true;
  }

  if (devType == DEV_ROAD_BUILDING) {
    freeRoadsLeft = 2;
    pushEvent(EV_DEV_PLAY, p, NO_OWNER, DEV_ROAD_BUILDING, 0);
    if (hasAnyLegalRoad(p, ROADS_BUILT[p], V_BLD, V_OWN, E_OWN)) {
      phase = PH_ROAD_BUILDING;
    } else {
      freeRoadsLeft = 0;
    }
    refreshVPAndCheckWin();
    broadcastPending = true;
    return true;
  }

  if (devType == DEV_YEAR_OF_PLENTY) {
    let taken = 0;
    if (arg0 >= 0 && arg0 < NUM_RES && BANK[arg0] > 0) {
      BANK[arg0]--;
      RES[p * NUM_RES + arg0]++;
      taken++;
    }
    if (arg1 >= 0 && arg1 < NUM_RES && BANK[arg1] > 0) {
      BANK[arg1]--;
      RES[p * NUM_RES + arg1]++;
      taken++;
    }
    pushEvent(EV_DEV_PLAY, p, NO_OWNER, DEV_YEAR_OF_PLENTY, taken);
    refreshVPAndCheckWin();
    broadcastPending = true;
    return true;
  }

  if (devType == DEV_MONOPOLY) {
    if (arg0 < 0 || arg0 >= NUM_RES) {
      DEV_HAND[db + devType]++;
      devPlayedThisTurn = false;
      return false;
    }
    let gained = 0;
    for (let q = 0; q < seatCount; q++) {
      if (q == p) continue;
      const amt = RES[q * NUM_RES + arg0];
      if (amt > 0) {
        RES[q * NUM_RES + arg0] = 0;
        RES[p * NUM_RES + arg0] += amt;
        gained += amt;
      }
    }
    pushEvent(EV_DEV_PLAY, p, NO_OWNER, DEV_MONOPOLY, gained);
    refreshVPAndCheckWin();
    broadcastPending = true;
    return true;
  }

  return false;
}

function tryMaritimeTrade(p: i32, giveRes: i32, wantRes: i32): bool {
  if (phase != PH_MAIN || p != turn) return false;
  if (giveRes < 0 || giveRes >= NUM_RES || wantRes < 0 || wantRes >= NUM_RES || giveRes == wantRes) {
    return false;
  }
  const ratio = tradeRatioFor(p, giveRes, V_BLD, V_OWN);
  const rb = p * NUM_RES;
  if (RES[rb + giveRes] < ratio || BANK[wantRes] < 1) return false;

  RES[rb + giveRes] -= ratio;
  BANK[giveRes] += ratio;
  BANK[wantRes]--;
  RES[rb + wantRes]++;
  tradeActive = false;

  pushEvent(EV_TRADE, p, NO_OWNER, giveRes, wantRes);
  refreshVPAndCheckWin();
  broadcastPending = true;
  return true;
}

function tryTradeOffer(p: i32, buf: usize): bool {
  if (phase != PH_MAIN || p != turn) return false;
  let giveSum = 0;
  let wantSum = 0;
  const rb = p * NUM_RES;
  for (let r = 0; r < NUM_RES; r++) {
    const g = <i32>load<u8>(buf + <usize>(1 + r));
    const w = <i32>load<u8>(buf + <usize>(6 + r));
    if (g > RES[rb + r] || (g > 0 && w > 0)) return false;
    TRADE_GIVE[r] = g;
    TRADE_WANT[r] = w;
    giveSum += g;
    wantSum += w;
  }
  if (giveSum <= 0 || wantSum <= 0) return false;
  tradeActive = true;
  tradeFrom = p;
  broadcastPending = true;
  return true;
}

function tryTradeRespond(p: i32, accept: bool): bool {
  if (phase != PH_MAIN || !tradeActive || p == tradeFrom) return false;
  if (!accept) {
    // When responder declines, leave active for other seats unless bot/sole opponent; caller may cancel
    return false;
  }
  const fb = tradeFrom * NUM_RES;
  const pb = p * NUM_RES;
  for (let r = 0; r < NUM_RES; r++) {
    if (RES[fb + r] < TRADE_GIVE[r] || RES[pb + r] < TRADE_WANT[r]) return false;
  }
  for (let r = 0; r < NUM_RES; r++) {
    RES[fb + r] -= TRADE_GIVE[r];
    RES[pb + r] += TRADE_GIVE[r];
    RES[pb + r] -= TRADE_WANT[r];
    RES[fb + r] += TRADE_WANT[r];
  }
  const actor = tradeFrom;
  tradeActive = false;
  pushEvent(EV_TRADE, actor, p, 1, 0);
  refreshVPAndCheckWin();
  broadcastPending = true;
  return true;
}

function tryEndTurn(p: i32): bool {
  if (phase != PH_MAIN || p != turn) return false;
  tradeActive = false;
  for (let d = 0; d < NUM_DEV; d++) {
    DEV_HAND[p * NUM_DEV + d] += DEV_NEW[p * NUM_DEV + d];
    DEV_NEW[p * NUM_DEV + d] = 0;
  }
  devPlayedThisTurn = false;
  freeRoadsLeft = 0;
  turn = (turn + 1) % seatCount;
  phase = PH_ROLL;
  robberBlockedHex = NO_OWNER;
  refreshVPAndCheckWin();
  broadcastPending = true;
  return true;
}

// ---------- Bot Turn Execution ----------

function botBuildDiscard(p: i32): void {
  let owe = DISCARD_OWED[p];
  for (let r = 0; r < NUM_RES; r++) DISCARD_PICK[r] = 0;
  const rb = p * NUM_RES;
  // Discard surplus resources iteratively from highest count
  while (owe > 0) {
    let bestR = -1;
    let bestRem = -1;
    for (let r = 0; r < NUM_RES; r++) {
      const rem = RES[rb + r] - DISCARD_PICK[r];
      if (rem > bestRem) {
        bestRem = rem;
        bestR = r;
      }
    }
    if (bestR < 0 || bestRem <= 0) break;
    DISCARD_PICK[bestR]++;
    owe--;
  }
  tryDiscard(p, DISCARD_PICK[0], DISCARD_PICK[1], DISCARD_PICK[2], DISCARD_PICK[3], DISCARD_PICK[4]);
}

function stepBots(force: bool = false): void {
  if (phase == PH_GAME_OVER) return;

  // Discard phase can apply to any seat (bots discard immediately before active player moves robber)
  if (phase == PH_DISCARD) {
    for (let q = 0; q < seatCount; q++) {
      if (DISCARD_OWED[q] > 0 && (force || isBotSeat(q))) {
        botBuildDiscard(q);
        return;
      }
    }
    return;
  }

  // Domestic trade evaluation by bots when a human offers a trade
  if (phase == PH_MAIN && tradeActive && isBotSeat((tradeFrom + 1) % seatCount)) {
    for (let q = 0; q < seatCount; q++) {
      if (!isBotSeat(q) || q == tradeFrom) continue;
      let canPay = true;
      let giveSum = 0;
      let wantSum = 0;
      const qb = q * NUM_RES;
      for (let r = 0; r < NUM_RES; r++) {
        if (RES[qb + r] < TRADE_WANT[r]) canPay = false;
        giveSum += TRADE_GIVE[r];
        wantSum += TRADE_WANT[r];
      }
      // Accept fair or favorable trades when bot has surplus
      if (canPay && giveSum >= wantSum && tryTradeRespond(q, true)) return;
    }
    tradeActive = false;
    broadcastPending = true;
    return;
  }

  if (!force && !isBotSeat(turn)) return;
  const p = turn;

  if (phase == PH_SETUP_SETTLEMENT) {
    const v = botPickSetupSettlement(p, V_BLD, V_OWN, E_OWN);
    if (v >= 0) tryBuildSettlement(p, v);
    return;
  }
  if (phase == PH_SETUP_ROAD) {
    const e = botPickSetupRoad(p, lastSetupVertex, V_BLD, V_OWN, E_OWN);
    if (e >= 0) tryBuildRoad(p, e);
    return;
  }
  if (phase == PH_ROLL) {
    if (!devPlayedThisTurn && DEV_HAND[p * NUM_DEV + DEV_KNIGHT] > 0 &&
      botShouldPlayKnightBeforeRoll(p, robberHex, HEX_VERTS, V_BLD, V_OWN)) {
      if (tryPlayDev(p, DEV_KNIGHT, 0, 0)) return;
    }
    executeDiceRoll(p, 1 + randBelow(6), 1 + randBelow(6));
    return;
  }
  if (phase == PH_ROBBER_MOVE) {
    const h = botPickRobberHex(p, robberHex, hexCount, V_BLD, V_OWN, PUBLIC_VP, RES_TOTALS, HEX_VERTS);
    tryMoveRobber(p, h);
    return;
  }
  if (phase == PH_ROBBER_STEAL) {
    const mask = countStealVictimsOnHex(p, robberHex);
    let bestV = -1;
    let bestScore = -1;
    for (let q = 0; q < seatCount; q++) {
      if ((mask & (1 << q)) == 0) continue;
      const sc = PUBLIC_VP[q] * 10 + RES_TOTALS[q];
      if (sc > bestScore) {
        bestScore = sc;
        bestV = q;
      }
    }
    if (bestV >= 0) tryStealTarget(p, bestV);
    return;
  }
  if (phase == PH_ROAD_BUILDING) {
    const e = botPickExpansionRoad(p, ROADS_BUILT[p], V_BLD, V_OWN, E_OWN);
    if (e >= 0) tryBuildRoad(p, e);
    else {
      freeRoadsLeft = 0;
      phase = PH_MAIN;
      broadcastPending = true;
    }
    return;
  }
  if (phase == PH_MAIN) {
    const rb = p * NUM_RES;
    // 1. Upgrade a City if affordable
    if (RES[rb + RES_WHEAT] >= 2 && RES[rb + RES_ORE] >= 3 && CITIES_BUILT[p] < MAX_CITIES) {
      let bestV = -1;
      let bestS = -1;
      for (let v = 0; v < vertexCount; v++) {
        if (!canUpgradeCity(p, v, CITIES_BUILT[p], V_BLD, V_OWN)) continue;
        const sc = botScoreVertex(p, v, 0, V_BLD, V_OWN);
        if (sc > bestS) {
          bestS = sc;
          bestV = v;
        }
      }
      if (bestV >= 0 && tryBuildCity(p, bestV)) return;
    }
    // 2. Build a Settlement if affordable
    if (RES[rb + RES_WOOD] >= 1 && RES[rb + RES_BRICK] >= 1 && RES[rb + RES_SHEEP] >= 1 && RES[rb + RES_WHEAT] >= 1 && SETS_BUILT[p] < MAX_SETTLEMENTS) {
      let bestV = -1;
      let bestS = -1;
      for (let v = 0; v < vertexCount; v++) {
        if (!canPlaceSettlement(p, v, false, SETS_BUILT[p], V_BLD, V_OWN, E_OWN)) continue;
        const sc = botScoreVertex(p, v, 0, V_BLD, V_OWN);
        if (sc > bestS) {
          bestS = sc;
          bestV = v;
        }
      }
      if (bestV >= 0 && tryBuildSettlement(p, bestV)) return;
    }
    // 3. Play helpful Dev Card if eligible
    if (!devPlayedThisTurn) {
      if (DEV_HAND[p * NUM_DEV + DEV_ROAD_BUILDING] > 0 && hasAnyLegalRoad(p, ROADS_BUILT[p], V_BLD, V_OWN, E_OWN)) {
        if (tryPlayDev(p, DEV_ROAD_BUILDING, 0, 0)) return;
      }
      if (DEV_HAND[p * NUM_DEV + DEV_YEAR_OF_PLENTY] > 0 && (BANK[RES_ORE] > 0 || BANK[RES_WHEAT] > 0)) {
        const a0 = BANK[RES_WHEAT] > 0 ? RES_WHEAT : RES_WOOD;
        const a1 = BANK[RES_ORE] > 0 ? RES_ORE : RES_BRICK;
        if (tryPlayDev(p, DEV_YEAR_OF_PLENTY, a0, a1)) return;
      }
      if (DEV_HAND[p * NUM_DEV + DEV_MONOPOLY] > 0) {
        const mr = botPickMonopolyRes(p, seatCount, RES);
        if (tryPlayDev(p, DEV_MONOPOLY, mr, 0)) return;
      }
      if (DEV_HAND[p * NUM_DEV + DEV_KNIGHT] > 0) {
        if (tryPlayDev(p, DEV_KNIGHT, 0, 0)) return;
      }
    }
    // 4. Build Road if expansion archetype or has excess wood+brick
    if (RES[rb + RES_WOOD] >= 1 && RES[rb + RES_BRICK] >= 1 && ROADS_BUILT[p] < MAX_ROADS) {
      const wantRoad = (p % 3 == 1) || (RES[rb + RES_WOOD] >= 2 && RES[rb + RES_BRICK] >= 2) || ROAD_LENS[p] >= 4;
      if (wantRoad) {
        const e = botPickExpansionRoad(p, ROADS_BUILT[p], V_BLD, V_OWN, E_OWN);
        if (e >= 0 && tryBuildRoad(p, e)) return;
      }
    }
    // 5. Buy Dev Card if affordable
    if (RES[rb + RES_SHEEP] >= 1 && RES[rb + RES_WHEAT] >= 1 && RES[rb + RES_ORE] >= 1 && devDeckTop < devDeckSize) {
      if (tryBuyDev(p)) return;
    }
    // 6. Maritime / Harbor Trade toward next build
    const tradePack = botPickTrade(p, rb, RES, BANK, V_BLD, V_OWN);
    if (tradePack >= 0) {
      if (tryMaritimeTrade(p, tradePack >> 8, tradePack & 0xff)) return;
    }
    // 7. End Turn
    tryEndTurn(p);
  }
}

function autoTimedOutTurn(): void {
  if (phase == PH_DISCARD) {
    for (let p = 0; p < seatCount; p++) {
      if (DISCARD_OWED[p] > 0) {
        botBuildDiscard(p);
        return;
      }
    }
    return;
  }
  if (phase == PH_MAIN) {
    tryEndTurn(turn);
    return;
  }
  stepBots(true);
}

export function dealerUpdate(dtMs: f32): void {
  if (localSeat != 0) return;
  const dt = dtMs * 0.001;
  if (phase != PH_GAME_OVER) {
    let botShouldAct = false;
    if (phase == PH_DISCARD) {
      for (let q = 0; q < seatCount; q++) {
        if (DISCARD_OWED[q] > 0 && isBotSeat(q)) {
          botShouldAct = true;
          break;
        }
      }
    } else if (isBotSeat(turn) || (phase == PH_MAIN && tradeActive && soloBots)) {
      botShouldAct = true;
    }

    if (botShouldAct) {
      botTimer -= dt;
      if (botTimer <= 0) {
        stepBots();
        botTimer = 0.34;
      }
    }
  }
  if (phase == PH_GAME_OVER) {
    turnTimerMs = 0;
  } else {
    if (phase != timerPhase || turn != timerTurn || evSeq != timerEventSeq) {
      timerPhase = phase;
      timerTurn = turn;
      timerEventSeq = evSeq;
      turnTimerMs = TURN_TIMEOUT_MS;
    }
    let hasHumanDiscard = false;
    if (phase == PH_DISCARD) {
      for (let p = 0; p < seatCount; p++) {
        if (DISCARD_OWED[p] > 0 && !isBotSeat(p)) {
          hasHumanDiscard = true;
          break;
        }
      }
    }
    const shouldTime = phase == PH_DISCARD ? hasHumanDiscard : !isBotSeat(turn);
    if (shouldTime) {
      const previousSeconds = <i32>Mathf.ceil(turnTimerMs / 1000);
      turnTimerMs = max<f32>(0, turnTimerMs - dtMs);
      if (turnTimerMs <= 0) {
        autoTimedOutTurn();
        turnTimerMs = TURN_TIMEOUT_MS;
        timerPhase = phase;
        timerTurn = turn;
        timerEventSeq = evSeq;
        if (!broadcastPending) broadcastState();
      } else if (<i32>Mathf.ceil(turnTimerMs / 1000) != previousSeconds) {
        broadcastState();
      }
    } else {
      turnTimerMs = 0;
    }
  }
  if (broadcastPending) broadcastState();
}

export function dealerHandle(from: i32, ptr: usize, len: i32): void {
  if (from < 0 || from >= humanCount || len < 1) return;
  const msg = <i32>load<u8>(ptr);

  if (msg == MSG_HELLO) {
    buildStateFor(from);
    netSendReliable(from, OUT_BUF, STATE_LEN);
    return;
  }
  if (msg == MSG_REROLL_MAP) {
    if (from == 0 && phase == PH_SETUP_SETTLEMENT && setupStep == 0) {
      startMatch(isExtended);
      broadcastState();
    }
    return;
  }
  if (msg == MSG_TOGGLE_EXTENDED) {
    if (from == 0 && phase == PH_SETUP_SETTLEMENT && setupStep == 0 && seatCount <= 4) {
      startMatch(!isExtended);
      broadcastState();
    }
    return;
  }
  if (msg == MSG_REMATCH) {
    if (phase == PH_GAME_OVER) {
      startMatch(seatCount >= 5);
      broadcastState();
    }
    return;
  }
  if (msg == MSG_BUILD_SETTLEMENT && len >= 2) {
    if (tryBuildSettlement(from, <i32>load<u8>(ptr + 1))) broadcastState();
    return;
  }
  if (msg == MSG_BUILD_ROAD && len >= 2) {
    if (tryBuildRoad(from, <i32>load<u8>(ptr + 1))) broadcastState();
    return;
  }
  if (msg == MSG_BUILD_CITY && len >= 2) {
    if (tryBuildCity(from, <i32>load<u8>(ptr + 1))) broadcastState();
    return;
  }
  if (msg == MSG_ROLL) {
    if (executeDiceRoll(from, 1 + randBelow(6), 1 + randBelow(6))) broadcastState();
    return;
  }
  if (msg == MSG_DISCARD && len >= 6) {
    const ok = tryDiscard(
      from,
      <i32>load<u8>(ptr + 1), <i32>load<u8>(ptr + 2), <i32>load<u8>(ptr + 3),
      <i32>load<u8>(ptr + 4), <i32>load<u8>(ptr + 5),
    );
    if (ok) broadcastState();
    return;
  }
  if (msg == MSG_MOVE_ROBBER && len >= 2) {
    if (tryMoveRobber(from, <i32>load<u8>(ptr + 1))) broadcastState();
    return;
  }
  if (msg == MSG_STEAL_TARGET && len >= 2) {
    if (tryStealTarget(from, <i32>load<u8>(ptr + 1))) broadcastState();
    return;
  }
  if (msg == MSG_BUY_DEV) {
    if (tryBuyDev(from)) broadcastState();
    return;
  }
  if (msg == MSG_PLAY_DEV && len >= 4) {
    if (tryPlayDev(from, <i32>load<u8>(ptr + 1), <i32>load<u8>(ptr + 2), <i32>load<u8>(ptr + 3))) {
      broadcastState();
    }
    return;
  }
  if (msg == MSG_MARITIME_TRADE && len >= 3) {
    if (tryMaritimeTrade(from, <i32>load<u8>(ptr + 1), <i32>load<u8>(ptr + 2))) broadcastState();
    return;
  }
  if (msg == MSG_TRADE_OFFER && len >= 11) {
    if (tryTradeOffer(from, ptr)) broadcastState();
    return;
  }
  if (msg == MSG_TRADE_RESPOND && len >= 2) {
    if (tryTradeRespond(from, load<u8>(ptr + 1) != 0)) broadcastState();
    return;
  }
  if (msg == MSG_TRADE_CANCEL) {
    if (phase == PH_MAIN && from == tradeFrom && tradeActive) {
      tradeActive = false;
      broadcastState();
    }
    return;
  }
  if (msg == MSG_END_TURN) {
    if (tryEndTurn(from)) broadcastState();
  }
}

// ---------- Deterministic Debug Hooks for Headless Tests ----------

export function dealerDebugSetRes(seat: i32, buf: usize): void {
  for (let r = 0; r < NUM_RES; r++) RES[seat * NUM_RES + r] = <i32>load<u8>(buf + <usize>r);
  refreshVPAndCheckWin();
  broadcastState();
}

export function dealerDebugSetBank(buf: usize): void {
  for (let r = 0; r < NUM_RES; r++) BANK[r] = <i32>load<u8>(buf + <usize>r);
  broadcastState();
}

export function dealerDebugSetDev(seat: i32, buf: usize): void {
  for (let d = 0; d < NUM_DEV; d++) {
    DEV_HAND[seat * NUM_DEV + d] = <i32>load<u8>(buf + <usize>d);
    DEV_NEW[seat * NUM_DEV + d] = 0;
  }
  broadcastState();
}

export function dealerDebugSetHex(h: i32, ter: i32, num: i32): void {
  if (h < 0 || h >= hexCount) return;
  HEX_TERRAIN[h] = <u8>ter;
  HEX_NUMBER[h] = <u8>num;
  broadcastState();
}

export function dealerDebugSetRobber(h: i32): void {
  if (h < 0 || h >= hexCount) return;
  robberHex = h;
  broadcastState();
}

export function dealerDebugSetPort(pIdx: i32, edgeIdx: i32, portType: i32): void {
  if (pIdx < 0 || pIdx >= portCount || edgeIdx < 0 || edgeIdx >= edgeCount) return;
  PORT_EDGE[pIdx] = <u8>edgeIdx;
  PORT_TYPE[pIdx] = <u8>portType;
  applyPortsToBoard();
  broadcastState();
}

export function dealerDebugSetTurnPhase(seat: i32, ph: i32): void {
  turn = seat;
  phase = ph;
  timerPhase = phase;
  timerTurn = turn;
  timerEventSeq = evSeq;
  turnTimerMs = TURN_TIMEOUT_MS;
  devPlayedThisTurn = false;
  freeRoadsLeft = ph == PH_ROAD_BUILDING ? 2 : 0;
  refreshVPAndCheckWin();
  broadcastState();
}
export function dealerDebugTimer(): i32 { return <i32>Mathf.ceil(turnTimerMs / 1000); }

export function dealerDebugPlaceBuilding(seat: i32, v: i32, bld: i32): void {
  if (v < 0 || v >= vertexCount) return;
  if (bld == BLD_NONE) {
    if (<i32>V_BLD[v] == BLD_SETTLEMENT) SETS_BUILT[<i32>V_OWN[v]]--;
    else if (<i32>V_BLD[v] == BLD_CITY) CITIES_BUILT[<i32>V_OWN[v]]--;
    V_BLD[v] = <u8>BLD_NONE;
    V_OWN[v] = <u8>NO_OWNER;
  } else {
    V_BLD[v] = <u8>bld;
    V_OWN[v] = <u8>seat;
    if (bld == BLD_SETTLEMENT) SETS_BUILT[seat]++;
    else CITIES_BUILT[seat]++;
  }
  recomputeLongestRoad();
  refreshVPAndCheckWin();
  broadcastState();
}

export function dealerDebugPlaceRoad(seat: i32, e: i32): void {
  if (e < 0 || e >= edgeCount) return;
  E_OWN[e] = <u8>seat;
  ROADS_BUILT[seat]++;
  recomputeLongestRoad();
  refreshVPAndCheckWin();
  broadcastState();
}

export function dealerDebugRoll(d1: i32, d2: i32): bool {
  const ok = executeDiceRoll(turn, d1, d2);
  if (ok) broadcastState();
  return ok;
}

export function dealerDebugToggleExtended(extended: bool): void {
  startMatch(extended);
  broadcastState();
}

export function dealerDebugGetRes(seat: i32, r: i32): i32 {
  return RES[seat * NUM_RES + r];
}

export function dealerDebugGetVP(seat: i32): i32 {
  return totalVP(seat);
}

export function dealerDebugStepBots(): void {
  stepBots();
  if (broadcastPending) broadcastState();
}
