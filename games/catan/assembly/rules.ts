// Pure Catan rules, Longest Road DFS, and multi-archetype AI heuristics (inspired by Catan-Simulator).

import {
  HEX_NUMBER, HEX_TERRAIN, VERT_ADJ_E, VERT_ADJ_V, VERT_ADJ_V_COUNT,
  VERT_HEXES, VERT_HEX_COUNT, VERT_PORT, edgeCount, EDGE_V0, EDGE_V1,
  numberPips, terrainToRes, vertexCount,
} from "./board";
import { randU32 } from "./host";
import {
  BLD_CITY, BLD_NONE, BLD_SETTLEMENT, DEV_KNIGHT, DEV_MONOPOLY, DEV_ROAD_BUILDING,
  DEV_VP, DEV_YEAR_OF_PLENTY, MAX_CITIES, MAX_EDGES, MAX_PLAYERS, MAX_ROADS,
  MAX_SETTLEMENTS, NO_OWNER, NUM_RES, PORT_3TO1, PORT_BRICK, PORT_NONE, PORT_ORE,
  PORT_SHEEP, PORT_WHEAT, PORT_WOOD, RES_BRICK, RES_ORE, RES_SHEEP, RES_WHEAT,
  RES_WOOD,
} from "./shared";

const DFS_USED = new StaticArray<u8>(MAX_EDGES);

function randBelow(n: i32): i32 {
  return <i32>((<u32>randU32()) % <u32>n);
}

export function canPlaceSettlement(
  p: i32,
  v: i32,
  isSetup: bool,
  setsBuilt: i32,
  vBld: StaticArray<u8>,
  vOwn: StaticArray<u8>,
  eOwn: StaticArray<u8>,
): bool {
  if (v < 0 || v >= vertexCount) return false;
  if (<i32>vBld[v] != BLD_NONE) return false;
  if (setsBuilt >= MAX_SETTLEMENTS) return false;

  // Official Distance Rule: no settlement/city at any adjacent vertex
  const ac = <i32>VERT_ADJ_V_COUNT[v];
  let touchesOwnRoad = false;
  for (let i = 0; i < ac; i++) {
    const nb = <i32>VERT_ADJ_V[v * 3 + i];
    if (<i32>vBld[nb] != BLD_NONE) return false;
    const ae = <i32>VERT_ADJ_E[v * 3 + i];
    if (<i32>eOwn[ae] == p) touchesOwnRoad = true;
  }

  return isSetup || touchesOwnRoad;
}

export function canUpgradeCity(
  p: i32,
  v: i32,
  citiesBuilt: i32,
  vBld: StaticArray<u8>,
  vOwn: StaticArray<u8>,
): bool {
  if (v < 0 || v >= vertexCount) return false;
  if (citiesBuilt >= MAX_CITIES) return false;
  return <i32>vBld[v] == BLD_SETTLEMENT && <i32>vOwn[v] == p;
}

export function canPlaceRoad(
  p: i32,
  e: i32,
  isSetup: bool,
  setupVertex: i32,
  roadsBuilt: i32,
  vBld: StaticArray<u8>,
  vOwn: StaticArray<u8>,
  eOwn: StaticArray<u8>,
): bool {
  if (e < 0 || e >= edgeCount) return false;
  if (<i32>eOwn[e] != NO_OWNER) return false;
  if (roadsBuilt >= MAX_ROADS) return false;

  const v0 = <i32>EDGE_V0[e];
  const v1 = <i32>EDGE_V1[e];
  if (isSetup) {
    return v0 == setupVertex || v1 == setupVertex;
  }

  return vertexConnectsRoad(p, v0, e, vBld, vOwn, eOwn) ||
    vertexConnectsRoad(p, v1, e, vBld, vOwn, eOwn);
}

function vertexConnectsRoad(
  p: i32,
  v: i32,
  skipEdge: i32,
  vBld: StaticArray<u8>,
  vOwn: StaticArray<u8>,
  eOwn: StaticArray<u8>,
): bool {
  if (<i32>vBld[v] != BLD_NONE) {
    // Own building connects; opponent building blocks road extension through this vertex
    return <i32>vOwn[v] == p;
  }
  const ac = <i32>VERT_ADJ_V_COUNT[v];
  for (let i = 0; i < ac; i++) {
    const ae = <i32>VERT_ADJ_E[v * 3 + i];
    if (ae != skipEdge && <i32>eOwn[ae] == p) return true;
  }
  return false;
}

export function hasAnyLegalRoad(
  p: i32,
  roadsBuilt: i32,
  vBld: StaticArray<u8>,
  vOwn: StaticArray<u8>,
  eOwn: StaticArray<u8>,
): bool {
  if (roadsBuilt >= MAX_ROADS) return false;
  for (let e = 0; e < edgeCount; e++) {
    if (canPlaceRoad(p, e, false, 0, roadsBuilt, vBld, vOwn, eOwn)) return true;
  }
  return false;
}

export function tradeRatioFor(
  p: i32,
  res: i32,
  vBld: StaticArray<u8>,
  vOwn: StaticArray<u8>,
): i32 {
  let ratio = 4;
  const targetPort = PORT_WOOD + res;
  for (let v = 0; v < vertexCount; v++) {
    if (<i32>vBld[v] == BLD_NONE || <i32>vOwn[v] != p) continue;
    const pt = <i32>VERT_PORT[v];
    if (pt == targetPort) return 2;
    if (pt == PORT_3TO1 && ratio > 3) ratio = 3;
  }
  return ratio;
}

function roadDfs(
  p: i32,
  v: i32,
  depth: i32,
  vBld: StaticArray<u8>,
  vOwn: StaticArray<u8>,
  eOwn: StaticArray<u8>,
): i32 {
  if (depth > 0 && <i32>vBld[v] != BLD_NONE && <i32>vOwn[v] != p) {
    return 0;
  }
  let best = 0;
  const ac = <i32>VERT_ADJ_V_COUNT[v];
  for (let i = 0; i < ac; i++) {
    const e = <i32>VERT_ADJ_E[v * 3 + i];
    if (<i32>eOwn[e] != p || DFS_USED[e] != 0) continue;
    DFS_USED[e] = 1;
    const nb = <i32>VERT_ADJ_V[v * 3 + i];
    const len = 1 + roadDfs(p, nb, depth + 1, vBld, vOwn, eOwn);
    DFS_USED[e] = 0;
    if (len > best) best = len;
  }
  return best;
}

/** Exact simple-trail Longest Road length for player `p`, blocked at interior opponent buildings. */
export function calcLongestRoad(
  p: i32,
  vBld: StaticArray<u8>,
  vOwn: StaticArray<u8>,
  eOwn: StaticArray<u8>,
): i32 {
  for (let e = 0; e < edgeCount; e++) DFS_USED[e] = 0;
  let best = 0;
  for (let v = 0; v < vertexCount; v++) {
    // Quick prune: only start DFS from vertices incident to at least one owned road
    let hasOwned = false;
    const ac = <i32>VERT_ADJ_V_COUNT[v];
    for (let i = 0; i < ac; i++) {
      if (<i32>eOwn[<i32>VERT_ADJ_E[v * 3 + i]] == p) {
        hasOwned = true;
        break;
      }
    }
    if (!hasOwned) continue;
    const len = roadDfs(p, v, 0, vBld, vOwn, eOwn);
    if (len > best) best = len;
  }
  return best;
}

// ---------- Bot AI Scoring (Catan-Simulator Inspired Multi-Archetypes) ----------

function archetypeWeight(p: i32, res: i32): i32 {
  const arch = p % 3;
  if (arch == 1) {
    // Expansion / Road-Builder (Wood + Brick priority)
    if (res == RES_WOOD || res == RES_BRICK) return 14;
    if (res == RES_WHEAT || res == RES_SHEEP) return 10;
    return 7;
  }
  if (arch == 2) {
    // Ore-Wheat-Sheep (City & Dev Card spam)
    if (res == RES_ORE || res == RES_WHEAT) return 15;
    if (res == RES_SHEEP) return 12;
    return 7;
  }
  // Balanced / Harbor Trader
  if (res == RES_WHEAT) return 14;
  if (res == RES_ORE || res == RES_WOOD || res == RES_BRICK) return 11;
  return 10;
}

export function botScoreVertex(
  p: i32,
  v: i32,
  resSeenMask: i32,
  vBld: StaticArray<u8>,
  vOwn: StaticArray<u8>,
): i32 {
  let score = 0;
  let localMask = 0;
  const hc = <i32>VERT_HEX_COUNT[v];
  for (let i = 0; i < hc; i++) {
    const h = <i32>VERT_HEXES[v * 3 + i];
    const r = terrainToRes(<i32>HEX_TERRAIN[h]);
    if (r < 0) continue;
    const pips = numberPips(<i32>HEX_NUMBER[h]);
    score += pips * archetypeWeight(p, r);
    const bit = 1 << r;
    if ((localMask & bit) == 0) {
      localMask |= bit;
      if ((resSeenMask & bit) == 0) score += 26;
      else score += 10;
    }
  }
  const pt = <i32>VERT_PORT[v];
  if (pt == PORT_3TO1) score += 18;
  else if (pt >= PORT_WOOD && pt <= PORT_ORE) {
    const portBit = 1 << (pt - PORT_WOOD);
    if (((localMask | resSeenMask) & portBit) != 0) score += 32;
    else score += 10;
  }
  // Small coastal diversity penalty vs strong 3-hex intersections
  if (hc == 3) score += 8;
  score += randBelow(5);
  return score;
}

export function botPickSetupSettlement(
  p: i32,
  vBld: StaticArray<u8>,
  vOwn: StaticArray<u8>,
  eOwn: StaticArray<u8>,
): i32 {
  let resMask = 0;
  for (let v = 0; v < vertexCount; v++) {
    if (<i32>vBld[v] != BLD_NONE && <i32>vOwn[v] == p) {
      const hc = <i32>VERT_HEX_COUNT[v];
      for (let i = 0; i < hc; i++) {
        const r = terrainToRes(<i32>HEX_TERRAIN[<i32>VERT_HEXES[v * 3 + i]]);
        if (r >= 0) resMask |= (1 << r);
      }
    }
  }

  let bestV = -1;
  let bestScore = -1;
  for (let v = 0; v < vertexCount; v++) {
    if (!canPlaceSettlement(p, v, true, 0, vBld, vOwn, eOwn)) continue;
    const s = botScoreVertex(p, v, resMask, vBld, vOwn);
    if (s > bestScore) {
      bestScore = s;
      bestV = v;
    }
  }
  return bestV;
}

export function botPickSetupRoad(
  p: i32,
  setupV: i32,
  vBld: StaticArray<u8>,
  vOwn: StaticArray<u8>,
  eOwn: StaticArray<u8>,
): i32 {
  let bestE = -1;
  let bestScore = -999;
  const ac = <i32>VERT_ADJ_V_COUNT[setupV];
  for (let i = 0; i < ac; i++) {
    const e = <i32>VERT_ADJ_E[setupV * 3 + i];
    if (<i32>eOwn[e] != NO_OWNER) continue;
    const nb = <i32>VERT_ADJ_V[setupV * 3 + i];
    // Favor pointing toward high-value open 2-step expansion spots or ports
    let s = <i32>VERT_HEX_COUNT[nb] * 10 + (<i32>VERT_PORT[nb] != PORT_NONE ? 18 : 0);
    const ac2 = <i32>VERT_ADJ_V_COUNT[nb];
    for (let j = 0; j < ac2; j++) {
      const nb2 = <i32>VERT_ADJ_V[nb * 3 + j];
      if (nb2 != setupV && canPlaceSettlement(p, nb2, true, 0, vBld, vOwn, eOwn)) {
        s += botScoreVertex(p, nb2, 0, vBld, vOwn) / 6;
      }
    }
    s += randBelow(4);
    if (s > bestScore) {
      bestScore = s;
      bestE = e;
    }
  }
  return bestE;
}

export function botPickExpansionRoad(
  p: i32,
  roadsBuilt: i32,
  vBld: StaticArray<u8>,
  vOwn: StaticArray<u8>,
  eOwn: StaticArray<u8>,
): i32 {
  let bestE = -1;
  let bestScore = -999;
  for (let e = 0; e < edgeCount; e++) {
    if (!canPlaceRoad(p, e, false, 0, roadsBuilt, vBld, vOwn, eOwn)) continue;
    const v0 = <i32>EDGE_V0[e];
    const v1 = <i32>EDGE_V1[e];
    let s = 10 + randBelow(6);
    if (canPlaceSettlement(p, v0, true, 0, vBld, vOwn, eOwn)) {
      s += 40 + botScoreVertex(p, v0, 0, vBld, vOwn) / 4;
    }
    if (canPlaceSettlement(p, v1, true, 0, vBld, vOwn, eOwn)) {
      s += 40 + botScoreVertex(p, v1, 0, vBld, vOwn) / 4;
    }
    if (<i32>VERT_PORT[v0] != PORT_NONE || <i32>VERT_PORT[v1] != PORT_NONE) s += 15;
    if (s > bestScore) {
      bestScore = s;
      bestE = e;
    }
  }
  return bestE;
}

export function botPickRobberHex(
  p: i32,
  robberHex: i32,
  hexCountVal: i32,
  vBld: StaticArray<u8>,
  vOwn: StaticArray<u8>,
  publicVP: StaticArray<i32>,
  resCounts: StaticArray<i32>,
  hexVerts: StaticArray<u8>,
): i32 {
  let bestH = -1;
  let bestScore = -9999;
  for (let h = 0; h < hexCountVal; h++) {
    if (h == robberHex) continue;
    let s = numberPips(<i32>HEX_NUMBER[h]) * 6;
    let hitsSelf = false;
    let hitsEnemy = false;
    for (let k = 0; k < 6; k++) {
      const v = <i32>hexVerts[h * 6 + k];
      const b = <i32>vBld[v];
      if (b == BLD_NONE) continue;
      const o = <i32>vOwn[v];
      if (o == p) {
        hitsSelf = true;
        s -= b * 80;
      } else {
        hitsEnemy = true;
        s += b * (18 + publicVP[o] * 5 + (resCounts[o] > 0 ? 12 : 0));
      }
    }
    if (!hitsSelf && hitsEnemy) s += 30;
    s += randBelow(5);
    if (s > bestScore) {
      bestScore = s;
      bestH = h;
    }
  }
  return bestH >= 0 ? bestH : (robberHex == 0 ? 1 : 0);
}

/** Chooses a maritime trade `(give << 8) | want` toward a target need, or -1. */
export function botPickTrade(
  p: i32,
  resBase: i32,
  res: StaticArray<i32>,
  bank: StaticArray<i32>,
  vBld: StaticArray<u8>,
  vOwn: StaticArray<u8>,
): i32 {
  // Identify highest deficit resource among City / Settlement / Dev priorities
  let want = -1;
  const w = res[resBase + RES_WOOD];
  const b = res[resBase + RES_BRICK];
  const s = res[resBase + RES_SHEEP];
  const g = res[resBase + RES_WHEAT];
  const o = res[resBase + RES_ORE];

  if (o >= 3 && g == 1 && bank[RES_WHEAT] > 0) want = RES_WHEAT;
  else if (g >= 2 && o == 2 && bank[RES_ORE] > 0) want = RES_ORE;
  else if (w >= 1 && b >= 1 && s >= 1 && g == 0 && bank[RES_WHEAT] > 0) want = RES_WHEAT;
  else if (w >= 1 && b >= 1 && g >= 1 && s == 0 && bank[RES_SHEEP] > 0) want = RES_SHEEP;
  else if (w >= 1 && s >= 1 && g >= 1 && b == 0 && bank[RES_BRICK] > 0) want = RES_BRICK;
  else if (b >= 1 && s >= 1 && g >= 1 && w == 0 && bank[RES_WOOD] > 0) want = RES_WOOD;
  else {
    // General surplus overflow (>4 cards) -> trade for scarcest resource
    let minAmt = 99;
    for (let r = 0; r < NUM_RES; r++) {
      if (bank[r] > 0 && res[resBase + r] < minAmt) {
        minAmt = res[resBase + r];
        want = r;
      }
    }
  }
  if (want < 0) return -1;

  for (let give = 0; give < NUM_RES; give++) {
    if (give == want) continue;
    const ratio = tradeRatioFor(p, give, vBld, vOwn);
    const keep = res[resBase + give] > 4 ? 1 : ratio;
    if (res[resBase + give] >= ratio && (res[resBase + give] - ratio >= 1 || res[resBase + give] >= ratio + 1 || (give == RES_WOOD && w >= ratio && b == 0))) {
      return (give << 8) | want;
    }
    if (res[resBase + give] >= ratio && keep == ratio && res[resBase + give] >= 4) {
      return (give << 8) | want;
    }
  }
  return -1;
}

/** Suggests a dev card for bot to play if beneficial, else -1. */
export function botShouldPlayKnightBeforeRoll(
  p: i32,
  robberHex: i32,
  hexVerts: StaticArray<u8>,
  vBld: StaticArray<u8>,
  vOwn: StaticArray<u8>,
): bool {
  for (let k = 0; k < 6; k++) {
    const v = <i32>hexVerts[robberHex * 6 + k];
    if (<i32>vBld[v] != BLD_NONE && <i32>vOwn[v] == p) return true;
  }
  return false;
}

/** Returns most abundant resource held by opponents for Monopoly dev card. */
export function botPickMonopolyRes(
  p: i32,
  seatCount: i32,
  res: StaticArray<i32>,
): i32 {
  let bestR = RES_ORE;
  let bestSum = -1;
  for (let r = 0; r < NUM_RES; r++) {
    let sum = 0;
    for (let q = 0; q < seatCount; q++) {
      if (q != p) sum += res[q * NUM_RES + r];
    }
    if (sum > bestSum) {
      bestSum = sum;
      bestR = r;
    }
  }
  return bestR;
}

/** Evaluates dev card play priority in PH_MAIN. */
export function botDevTypeScore(devType: i32): i32 {
  if (devType == DEV_ROAD_BUILDING) return 4;
  if (devType == DEV_YEAR_OF_PLENTY) return 3;
  if (devType == DEV_MONOPOLY) return 2;
  if (devType == DEV_KNIGHT) return 1;
  return 0;
}
