// Exact integer-lattice Catan board topology & balanced map generator
// supporting both Classic (19 hexes, 54 vertices, 72 edges, 9 ports) and
// Extended (30 hexes, 80 vertices, 109 edges, 11 ports) inspired by Japjappedulap/Catan.

import { randU32 } from "./host";
import {
  MAX_EDGES, MAX_HEXES, MAX_PORTS, MAX_VERTICES, NO_OWNER, PORT_3TO1, PORT_BRICK,
  PORT_NONE, PORT_ORE, PORT_SHEEP, PORT_WHEAT, PORT_WOOD, TER_BRICK, TER_DESERT,
  TER_ORE, TER_SHEEP, TER_WHEAT, TER_WOOD,
} from "./shared";

// Board pixel anchor on 1280x720 canvas
export const BOARD_CX: f32 = 612;
export const BOARD_CY: f32 = 314;

const SQRT3_2: f32 = 0.8660254;
const CORNER_DX: StaticArray<i32> = [0, 1, 1, 0, -1, -1];
const CORNER_DY: StaticArray<i32> = [-2, -1, 1, 2, 1, -1];

// Classic 19 terrains & 18 numbers
const CLASSIC_TERRAINS: StaticArray<i32> = [
  TER_DESERT,
  TER_WOOD, TER_WOOD, TER_WOOD, TER_WOOD,
  TER_SHEEP, TER_SHEEP, TER_SHEEP, TER_SHEEP,
  TER_WHEAT, TER_WHEAT, TER_WHEAT, TER_WHEAT,
  TER_BRICK, TER_BRICK, TER_BRICK,
  TER_ORE, TER_ORE, TER_ORE,
];
const CLASSIC_NUMS: StaticArray<i32> = [
  2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12,
];
const CLASSIC_PORTS: StaticArray<i32> = [
  PORT_3TO1, PORT_WOOD, PORT_BRICK, PORT_3TO1, PORT_SHEEP,
  PORT_3TO1, PORT_WHEAT, PORT_ORE, PORT_3TO1,
];

// Extended 30 terrains & 28 numbers (Japjappedulap/Catan 5-6 player layout)
const EXTENDED_TERRAINS: StaticArray<i32> = [
  TER_DESERT, TER_DESERT,
  TER_WOOD, TER_WOOD, TER_WOOD, TER_WOOD, TER_WOOD, TER_WOOD,
  TER_SHEEP, TER_SHEEP, TER_SHEEP, TER_SHEEP, TER_SHEEP, TER_SHEEP,
  TER_WHEAT, TER_WHEAT, TER_WHEAT, TER_WHEAT, TER_WHEAT, TER_WHEAT,
  TER_BRICK, TER_BRICK, TER_BRICK, TER_BRICK, TER_BRICK,
  TER_ORE, TER_ORE, TER_ORE, TER_ORE, TER_ORE,
];
const EXTENDED_NUMS: StaticArray<i32> = [
  2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6,
  8, 8, 8, 9, 9, 9, 10, 10, 10, 11, 11, 11, 12, 12,
];
const EXTENDED_PORTS: StaticArray<i32> = [
  PORT_3TO1, PORT_WOOD, PORT_3TO1, PORT_BRICK, PORT_SHEEP,
  PORT_3TO1, PORT_WHEAT, PORT_3TO1, PORT_ORE, PORT_3TO1, PORT_SHEEP,
];

// Topology tables (rebuilt deterministically whenever `isExtended` changes)
export let isExtended: bool = false;
export let hexCount: i32 = 19;
export let vertexCount: i32 = 54;
export let edgeCount: i32 = 72;
export let portCount: i32 = 9;
export let hexRadius: f32 = 54;

export const HEX_Q = new StaticArray<i32>(MAX_HEXES);
export const HEX_R = new StaticArray<i32>(MAX_HEXES);
export const HEX_X = new StaticArray<f32>(MAX_HEXES);
export const HEX_Y = new StaticArray<f32>(MAX_HEXES);
export const HEX_VERTS = new StaticArray<u8>(MAX_HEXES * 6);
export const HEX_NEIGH_COUNT = new StaticArray<u8>(MAX_HEXES);
export const HEX_NEIGHS = new StaticArray<u8>(MAX_HEXES * 6);

export const VERT_GX = new StaticArray<i32>(MAX_VERTICES);
export const VERT_GY = new StaticArray<i32>(MAX_VERTICES);
export const VERT_X = new StaticArray<f32>(MAX_VERTICES);
export const VERT_Y = new StaticArray<f32>(MAX_VERTICES);
export const VERT_ADJ_V_COUNT = new StaticArray<u8>(MAX_VERTICES);
export const VERT_ADJ_V = new StaticArray<u8>(MAX_VERTICES * 3);
export const VERT_ADJ_E = new StaticArray<u8>(MAX_VERTICES * 3);
export const VERT_HEX_COUNT = new StaticArray<u8>(MAX_VERTICES);
export const VERT_HEXES = new StaticArray<u8>(MAX_VERTICES * 3);
export const VERT_PORT = new StaticArray<u8>(MAX_VERTICES);

export const EDGE_V0 = new StaticArray<u8>(MAX_EDGES);
export const EDGE_V1 = new StaticArray<u8>(MAX_EDGES);
export const EDGE_X = new StaticArray<f32>(MAX_EDGES);
export const EDGE_Y = new StaticArray<f32>(MAX_EDGES);
export const EDGE_ANGLE = new StaticArray<f32>(MAX_EDGES);
export const EDGE_HEX_COUNT = new StaticArray<u8>(MAX_EDGES);
export const EDGE_HEX0 = new StaticArray<u8>(MAX_EDGES);

export const PORT_EDGE = new StaticArray<u8>(MAX_PORTS);
export const PORT_TYPE = new StaticArray<u8>(MAX_PORTS);
export const PORT_X = new StaticArray<f32>(MAX_PORTS);
export const PORT_Y = new StaticArray<f32>(MAX_PORTS);

// Map contents (synced via MSG_STATE)
export const HEX_TERRAIN = new StaticArray<u8>(MAX_HEXES);
export const HEX_NUMBER = new StaticArray<u8>(MAX_HEXES);

// Temporary buffers for balanced map generation & boundary port placement
const BOUNDARY_EDGES = new StaticArray<u8>(64);
const BOUNDARY_ANG = new StaticArray<f32>(64);
const TMP_TERRAINS = new StaticArray<u8>(MAX_HEXES);
const TMP_NUMS = new StaticArray<u8>(MAX_HEXES);
const TMP_RED_ORDER = new StaticArray<u8>(MAX_HEXES);
const TMP_NON_DESERT = new StaticArray<u8>(MAX_HEXES);

function findOrAddVertex(gx: i32, gy: i32, xShift: f32, rPx: f32): i32 {
  for (let i = 0; i < vertexCount; i++) {
    if (VERT_GX[i] == gx && VERT_GY[i] == gy) return i;
  }
  const idx = vertexCount++;
  VERT_GX[idx] = gx;
  VERT_GY[idx] = gy;
  VERT_X[idx] = BOARD_CX + (<f32>gx + xShift) * SQRT3_2 * rPx;
  VERT_Y[idx] = BOARD_CY + <f32>gy * 0.5 * rPx;
  VERT_ADJ_V_COUNT[idx] = 0;
  VERT_HEX_COUNT[idx] = 0;
  VERT_PORT[idx] = <u8>PORT_NONE;
  return idx;
}

function addVertexAdj(v: i32, nb: i32, e: i32): void {
  const c = <i32>VERT_ADJ_V_COUNT[v];
  for (let i = 0; i < c; i++) {
    if (<i32>VERT_ADJ_V[v * 3 + i] == nb) return;
  }
  if (c < 3) {
    VERT_ADJ_V[v * 3 + c] = <u8>nb;
    VERT_ADJ_E[v * 3 + c] = <u8>e;
    VERT_ADJ_V_COUNT[v] = <u8>(c + 1);
  }
}

function findOrAddEdge(v0: i32, v1: i32, hexIdx: i32): i32 {
  const a = min(v0, v1);
  const b = max(v0, v1);
  for (let e = 0; e < edgeCount; e++) {
    if (<i32>EDGE_V0[e] == a && <i32>EDGE_V1[e] == b) {
      EDGE_HEX_COUNT[e] = <u8>(<i32>EDGE_HEX_COUNT[e] + 1);
      return e;
    }
  }
  const e = edgeCount++;
  EDGE_V0[e] = <u8>a;
  EDGE_V1[e] = <u8>b;
  const x0 = VERT_X[a];
  const y0 = VERT_Y[a];
  const x1 = VERT_X[b];
  const y1 = VERT_Y[b];
  EDGE_X[e] = (x0 + x1) * 0.5;
  EDGE_Y[e] = (y0 + y1) * 0.5;
  EDGE_ANGLE[e] = <f32>Math.atan2(<f64>(y1 - y0), <f64>(x1 - x0));
  EDGE_HEX_COUNT[e] = 1;
  EDGE_HEX0[e] = <u8>hexIdx;
  addVertexAdj(a, b, e);
  addVertexAdj(b, a, e);
  return e;
}

function addHexNeighbor(h: i32, nb: i32): void {
  const c = <i32>HEX_NEIGH_COUNT[h];
  for (let i = 0; i < c; i++) {
    if (<i32>HEX_NEIGHS[h * 6 + i] == nb) return;
  }
  if (c < 6) {
    HEX_NEIGHS[h * 6 + c] = <u8>nb;
    HEX_NEIGH_COUNT[h] = <u8>(c + 1);
  }
}

/** Rebuilds hex, vertex, edge, and coastal anchor geometry for Classic or Extended mode. */
export function initTopology(extended: bool): void {
  isExtended = extended;
  hexCount = 0;
  vertexCount = 0;
  edgeCount = 0;
  portCount = extended ? 11 : 9;
  hexRadius = extended ? 40 : 54;
  const xShift: f32 = extended ? 1.0 : 0.0;

  if (!extended) {
    for (let r = -2; r <= 2; r++) {
      const qMin = max(-2, -2 - r);
      const qMax = min(2, 2 - r);
      for (let q = qMin; q <= qMax; q++) {
        HEX_Q[hexCount] = q;
        HEX_R[hexCount] = r;
        hexCount++;
      }
    }
  } else {
    // 3-4-5-6-5-4-3 layout centered at gx = -1
    for (let r = -3; r <= 3; r++) {
      const qMin = max(-3, -3 - r);
      const qMax = min(2, 2 - r);
      for (let q = qMin; q <= qMax; q++) {
        HEX_Q[hexCount] = q;
        HEX_R[hexCount] = r;
        hexCount++;
      }
    }
  }

  for (let h = 0; h < hexCount; h++) {
    const gx = 2 * HEX_Q[h] + HEX_R[h];
    const gy = 3 * HEX_R[h];
    HEX_X[h] = BOARD_CX + (<f32>gx + xShift) * SQRT3_2 * hexRadius;
    HEX_Y[h] = BOARD_CY + <f32>gy * 0.5 * hexRadius;
    HEX_NEIGH_COUNT[h] = 0;

    for (let k = 0; k < 6; k++) {
      const v = findOrAddVertex(gx + CORNER_DX[k], gy + CORNER_DY[k], xShift, hexRadius);
      HEX_VERTS[h * 6 + k] = <u8>v;
      const vc = <i32>VERT_HEX_COUNT[v];
      if (vc < 3) {
        VERT_HEXES[v * 3 + vc] = <u8>h;
        VERT_HEX_COUNT[v] = <u8>(vc + 1);
      }
    }
    for (let k = 0; k < 6; k++) {
      const v0 = <i32>HEX_VERTS[h * 6 + k];
      const v1 = <i32>HEX_VERTS[h * 6 + ((k + 1) % 6)];
      findOrAddEdge(v0, v1, h);
    }
  }

  // Hex adjacency from shared coordinates
  for (let a = 0; a < hexCount; a++) {
    for (let b = a + 1; b < hexCount; b++) {
      const dq = HEX_Q[a] - HEX_Q[b];
      const dr = HEX_R[a] - HEX_R[b];
      const ds = (HEX_Q[a] + HEX_R[a]) - (HEX_Q[b] + HEX_R[b]);
      if (abs(dq) + abs(dr) + abs(ds) == 2) {
        addHexNeighbor(a, b);
        addHexNeighbor(b, a);
      }
    }
  }

  // Gather and angle-sort coastal boundary edges for deterministic even harbor spacing
  let bCount = 0;
  for (let e = 0; e < edgeCount; e++) {
    if (<i32>EDGE_HEX_COUNT[e] == 1) {
      BOUNDARY_EDGES[bCount] = <u8>e;
      BOUNDARY_ANG[bCount] = <f32>Math.atan2(<f64>(EDGE_Y[e] - BOARD_CY), <f64>(EDGE_X[e] - BOARD_CX));
      bCount++;
    }
  }
  for (let i = 1; i < bCount; i++) {
    const keyE = BOUNDARY_EDGES[i];
    const keyA = BOUNDARY_ANG[i];
    let j = i - 1;
    while (j >= 0 && BOUNDARY_ANG[j] > keyA) {
      BOUNDARY_EDGES[j + 1] = BOUNDARY_EDGES[j];
      BOUNDARY_ANG[j + 1] = BOUNDARY_ANG[j];
      j--;
    }
    BOUNDARY_EDGES[j + 1] = keyE;
    BOUNDARY_ANG[j + 1] = keyA;
  }

  // Default harbor assignment (overridden when ports are shuffled on map generation)
  for (let i = 0; i < portCount; i++) {
    const bi = (i * bCount) / portCount;
    const e = <i32>BOUNDARY_EDGES[bi];
    const pt = extended ? EXTENDED_PORTS[i] : CLASSIC_PORTS[i];
    PORT_EDGE[i] = <u8>e;
    PORT_TYPE[i] = <u8>pt;
  }
  applyPortsToBoard();
}

/** Updates `PORT_X/Y` and `VERT_PORT` from `PORT_EDGE` & `PORT_TYPE`. */
export function applyPortsToBoard(): void {
  for (let v = 0; v < vertexCount; v++) VERT_PORT[v] = <u8>PORT_NONE;
  for (let i = 0; i < portCount; i++) {
    const e = <i32>PORT_EDGE[i];
    const pt = PORT_TYPE[i];
    if (e < 0 || e >= edgeCount) continue;
    const v0 = <i32>EDGE_V0[e];
    const v1 = <i32>EDGE_V1[e];
    VERT_PORT[v0] = pt;
    VERT_PORT[v1] = pt;
    const landH = <i32>EDGE_HEX0[e];
    const dx = EDGE_X[e] - HEX_X[landH];
    const dy = EDGE_Y[e] - HEX_Y[landH];
    const len = <f32>Math.sqrt(<f64>(dx * dx + dy * dy));
    const push: f32 = isExtended ? 26.0 : 32.0;
    if (len > 0.01) {
      PORT_X[i] = EDGE_X[e] + (dx / len) * push;
      PORT_Y[i] = EDGE_Y[e] + (dy / len) * push;
    } else {
      PORT_X[i] = EDGE_X[e];
      PORT_Y[i] = EDGE_Y[e];
    }
  }
}

function randBelow(n: i32): i32 {
  return <i32>((<u32>randU32()) % <u32>n);
}

function shuffleBytes(arr: StaticArray<u8>, len: i32): void {
  for (let i = len - 1; i > 0; i--) {
    const j = randBelow(i + 1);
    const t = arr[i];
    arr[i] = arr[j];
    arr[j] = t;
  }
}

function hasAdjacentRed(): bool {
  for (let h = 0; h < hexCount; h++) {
    const n = <i32>HEX_NUMBER[h];
    if (n != 6 && n != 8) continue;
    const c = <i32>HEX_NEIGH_COUNT[h];
    for (let i = 0; i < c; i++) {
      const nb = <i32>HEX_NEIGHS[h * 6 + i];
      const m = <i32>HEX_NUMBER[nb];
      if (m == 6 || m == 8) return true;
    }
  }
  return false;
}

function hasAdjacentSame(): bool {
  for (let h = 0; h < hexCount; h++) {
    const n = <i32>HEX_NUMBER[h];
    if (n == 0) continue;
    const c = <i32>HEX_NEIGH_COUNT[h];
    for (let i = 0; i < c; i++) {
      const nb = <i32>HEX_NEIGHS[h * 6 + i];
      if (<i32>HEX_NUMBER[nb] == n) return true;
    }
  }
  return false;
}

/** Probability pips (1..5) for number chit 2..12. */
export function numberPips(num: i32): i32 {
  if (num < 2 || num > 12 || num == 7) return 0;
  return 6 - abs(7 - num);
}

/** Generates a balanced Classic or Extended board (zero adjacent 6/8 red numbers), returning desert hex index. */
export function generateBalancedMap(): i32 {
  const nHex = hexCount;
  const nPorts = portCount;
  const numCount = isExtended ? 28 : 18;

  for (let i = 0; i < nHex; i++) {
    TMP_TERRAINS[i] = <u8>(isExtended ? EXTENDED_TERRAINS[i] : CLASSIC_TERRAINS[i]);
  }
  shuffleBytes(TMP_TERRAINS, nHex);

  let nonDesertCount = 0;
  let firstDesert = 0;
  let foundDesert = false;
  for (let h = 0; h < nHex; h++) {
    HEX_TERRAIN[h] = TMP_TERRAINS[h];
    HEX_NUMBER[h] = 0;
    if (HEX_TERRAIN[h] == <u8>TER_DESERT) {
      if (!foundDesert) {
        firstDesert = h;
        foundDesert = true;
      }
    } else {
      TMP_NON_DESERT[nonDesertCount++] = <u8>h;
    }
  }

  // Shuffle port types on coastal anchors
  for (let i = 0; i < nPorts; i++) {
    PORT_TYPE[i] = <u8>(isExtended ? EXTENDED_PORTS[i] : CLASSIC_PORTS[i]);
  }
  shuffleBytes(PORT_TYPE, nPorts);
  applyPortsToBoard();

  for (let i = 0; i < numCount; i++) {
    TMP_NUMS[i] = <u8>(isExtended ? EXTENDED_NUMS[i] : CLASSIC_NUMS[i]);
  }

  let ok = false;
  for (let attempt = 0; attempt < 220; attempt++) {
    shuffleBytes(TMP_NUMS, numCount);
    for (let i = 0; i < nonDesertCount; i++) {
      HEX_NUMBER[<i32>TMP_NON_DESERT[i]] = TMP_NUMS[i];
    }
    if (hasAdjacentRed()) continue;
    if (attempt < 90 && hasAdjacentSame()) continue;
    ok = true;
    break;
  }

  if (!ok) {
    // Deterministic non-adjacent placement of red (6/8) tokens, then fill remaining tokens
    const redNeed = isExtended ? 6 : 4;
    let placedReds = false;
    for (let tries = 0; tries < 200 && !placedReds; tries++) {
      shuffleBytes(TMP_NON_DESERT, nonDesertCount);
      for (let h = 0; h < nHex; h++) HEX_NUMBER[h] = 0;
      let count = 0;
      for (let i = 0; i < nonDesertCount && count < redNeed; i++) {
        const h = <i32>TMP_NON_DESERT[i];
        let conflict = false;
        const nc = <i32>HEX_NEIGH_COUNT[h];
        for (let j = 0; j < nc; j++) {
          const nb = <i32>HEX_NEIGHS[h * 6 + j];
          const m = <i32>HEX_NUMBER[nb];
          if (m == 6 || m == 8) {
            conflict = true;
            break;
          }
        }
        if (!conflict) {
          HEX_NUMBER[h] = count < redNeed / 2 ? 6 : 8;
          TMP_RED_ORDER[count] = <u8>h;
          count++;
        }
      }
      if (count == redNeed) placedReds = true;
    }
    // Fill remaining non-desert hexes with non-red numbers
    let idx = 0;
    for (let i = 0; i < numCount; i++) {
      const val = TMP_NUMS[i];
      if (val == 6 || val == 8) continue;
      while (idx < nonDesertCount && <i32>HEX_NUMBER[<i32>TMP_NON_DESERT[idx]] != 0) idx++;
      if (idx < nonDesertCount) {
        HEX_NUMBER[<i32>TMP_NON_DESERT[idx]] = val;
        idx++;
      }
    }
  }

  return firstDesert;
}

/** Converts terrain id (TER_*) to resource id (RES_*) or -1 for desert. */
export function terrainToRes(ter: i32): i32 {
  return ter >= TER_WOOD && ter <= TER_ORE ? ter - 1 : -1;
}
