// Map: 96x54 tiles of 40 px (3840x2160). The canvas shows a 1040x680 camera view of it
// (view.ts); the HUD row and the side panel are screen space, not map space.
//
// Chapter 1 "Sector Zero v2" (easy): 4 gates on the west edge, lanes merge pairwise into
// 2 boulevards, which merge into one core axis to a single door on the east core.
// Chapter 2 "Orbital Breach": 4 corner gates, lanes merge pairwise into 2 boulevards that
// reach a centre core from the west and the east (2 doors).
// Spec: docs/bastion-protocol/map-ch1-v2.md
import { MAX_PLAYERS } from "./data";

export const TILE: f32 = 40;
export const COLS: i32 = 96;
export const ROWS: i32 = 54;

export const CELL_FREE: u8 = 0;
export const CELL_PATH: u8 = 1;
export const CELL_CORE: u8 = 2;
export const CELL_BLOCKED: u8 = 3;

export const ZONE_PUBLIC: i32 = -1;

// Polylines in half-tile units (value / 2 = tile coordinate). Each lane is a private part
// followed by shared parts; the first point of a shared part repeats the last point before it.
const MAX_WP: i32 = 24;

// chapter 1
const C1_PRIV: StaticArray<i32> = [0, 5, 57, 5, 57, 15, 9, 15, 9, 23, 65, 23, 65, 27, 72, 27];
const C1_BLVD: StaticArray<i32> = [72, 27, 88, 27, 88, 12, 108, 12, 108, 40, 124, 40, 124, 54];
const C1_AXIS: StaticArray<i32> = [124, 54, 140, 54, 140, 38, 156, 38, 156, 70, 168, 70, 168, 54, 172, 54];
// chapter 2
const C2_PRIV: StaticArray<i32> = [0, 9, 81, 9, 81, 21, 17, 21, 17, 33, 49, 33, 49, 41, 17, 41, 17, 54];
const C2_BLVD: StaticArray<i32> = [17, 54, 28, 54, 28, 48, 44, 48, 44, 60, 60, 60, 60, 48, 76, 48, 76, 60, 84, 60, 84, 54, 92, 54];

const wpX = new StaticArray<f32>(MAX_PLAYERS * MAX_WP);
const wpY = new StaticArray<f32>(MAX_PLAYERS * MAX_WP);
const wpHW = new StaticArray<f32>(MAX_PLAYERS * MAX_WP); // half-width of the segment ending at i
const wpCount = new StaticArray<i32>(MAX_PLAYERS);
const grid = new StaticArray<u8>(COLS * ROWS);
const segStart = new StaticArray<f32>(MAX_PLAYERS * MAX_WP); // cumulative length at waypoint i
const laneLen = new StaticArray<f32>(MAX_PLAYERS);

let mapChapter: i32 = 1;
let coreCol: i32 = 86; // top-left cell of the 4x4 core
let coreRow: i32 = 25;

/** Appends a polyline (half-tile units) to `lane`, mirrored as asked. */
function append(lane: i32, poly: StaticArray<i32>, hw: f32, flipX: bool, flipY: bool, yAxis2: i32): void {
  const n = poly.length / 2;
  for (let i = 0; i < n; i++) {
    let x2 = poly[i * 2];
    let y2 = poly[i * 2 + 1];
    if (flipX) x2 = COLS * 2 - x2;
    if (flipY) y2 = yAxis2 - y2;
    const x = <f32>x2 * 0.5;
    const y = <f32>y2 * 0.5;
    const k = wpCount[lane];
    // skip the repeated joint point
    if (k > 0 && wpX[lane * MAX_WP + k - 1] == x && wpY[lane * MAX_WP + k - 1] == y) continue;
    wpX[lane * MAX_WP + k] = x;
    wpY[lane * MAX_WP + k] = y;
    wpHW[lane * MAX_WP + k] = hw;
    wpCount[lane] = k + 1;
  }
}

function buildLanes(chapter: i32): void {
  for (let lane = 0; lane < MAX_PLAYERS; lane++) wpCount[lane] = 0;
  if (chapter == 2) {
    // 0 top-left, 1 bottom-left, 2 top-right, 3 bottom-right
    for (let lane = 0; lane < MAX_PLAYERS; lane++) {
      const right = lane >= 2;
      const bottom = (lane & 1) == 1;
      append(lane, C2_PRIV, 0.5, right, bottom, ROWS * 2);
      append(lane, C2_BLVD, 1, right, false, 0);
    }
    coreCol = 46;
  } else {
    // west gates from top to bottom; the private lane mirrors around y = 13.5 / 27 / 40.5
    append(0, C1_PRIV, 0.5, false, false, 0);
    append(1, C1_PRIV, 0.5, false, true, 54);
    append(2, C1_PRIV, 0.5, false, false, 0);
    append(3, C1_PRIV, 0.5, false, true, ROWS * 2);
    // lane 2 is lane 0 shifted down by 27 tiles
    for (let i = 0; i < wpCount[2]; i++) wpY[2 * MAX_WP + i] += 27;
    append(0, C1_BLVD, 1, false, false, 0);
    append(1, C1_BLVD, 1, false, false, 0);
    append(2, C1_BLVD, 1, false, true, ROWS * 2);
    append(3, C1_BLVD, 1, false, true, ROWS * 2);
    for (let lane = 0; lane < MAX_PLAYERS; lane++) append(lane, C1_AXIS, 1, false, false, 0);
    coreCol = 86;
  }
  coreRow = 25;
}

export function laneLength(lane: i32): f32 {
  return laneLen[lane];
}
export function laneStartX(lane: i32): f32 {
  return wpX[lane * MAX_WP];
}
export function laneStartY(lane: i32): f32 {
  return wpY[lane * MAX_WP];
}
export function laneWaypoints(lane: i32): i32 {
  return wpCount[lane];
}
export function laneWpX(lane: i32, i: i32): f32 {
  return wpX[lane * MAX_WP + i];
}
export function laneWpY(lane: i32, i: i32): f32 {
  return wpY[lane * MAX_WP + i];
}
/** Half-width (tiles) of the lane segment that ends at waypoint `i`. */
export function laneWpHalfWidth(lane: i32, i: i32): f32 {
  return wpHW[lane * MAX_WP + i];
}
/** Core centre in tile units. */
export function coreX(): f32 {
  return <f32>coreCol + 2;
}
export function coreY(): f32 {
  return <f32>coreRow + 2;
}
export function currentMapChapter(): i32 {
  return mapChapter;
}

function markSegment(x0: f32, y0: f32, x1: f32, y1: f32, hw: f32): void {
  const ax = min(x0, x1) - hw;
  const bx = max(x0, x1) + hw;
  const ay = min(y0, y1) - hw;
  const by = max(y0, y1) + hw;
  const c0 = max(0, <i32>Mathf.floor(ax));
  const c1 = min(COLS - 1, <i32>Mathf.ceil(bx));
  const r0 = max(0, <i32>Mathf.floor(ay));
  const r1 = min(ROWS - 1, <i32>Mathf.ceil(by));
  for (let r = r0; r <= r1; r++) {
    const cy = <f32>r + 0.5;
    if (cy <= ay || cy >= by) continue;
    for (let c = c0; c <= c1; c++) {
      const cx = <f32>c + 0.5;
      if (cx > ax && cx < bx) grid[r * COLS + c] = CELL_PATH;
    }
  }
}

/** Rebuilds the grid of `chapter` for `activeLanes` lanes (inactive lanes stay buildable). */
export function mapInit(activeLanes: i32, chapter: i32): void {
  mapChapter = chapter == 2 ? 2 : 1;
  buildLanes(mapChapter);
  for (let i = 0; i < COLS * ROWS; i++) grid[i] = CELL_FREE;
  for (let lane = 0; lane < MAX_PLAYERS; lane++) {
    let acc: f32 = 0;
    const n = wpCount[lane];
    segStart[lane * MAX_WP] = 0;
    for (let i = 1; i < n; i++) {
      const b = lane * MAX_WP + i;
      acc += Mathf.abs(wpX[b] - wpX[b - 1]) + Mathf.abs(wpY[b] - wpY[b - 1]); // axis-aligned
      segStart[b] = acc;
    }
    laneLen[lane] = acc;
    if (lane >= activeLanes) continue;
    for (let i = 1; i < n; i++) {
      const b = lane * MAX_WP + i;
      markSegment(wpX[b - 1], wpY[b - 1], wpX[b], wpY[b], wpHW[b]);
    }
  }
  for (let r = coreRow; r < coreRow + 4; r++) {
    for (let c = coreCol; c < coreCol + 4; c++) grid[r * COLS + c] = CELL_CORE;
  }
}

export function cellAt(c: i32, r: i32): u8 {
  if (c < 0 || r < 0 || c >= COLS || r >= ROWS) return CELL_BLOCKED;
  return grid[r * COLS + c];
}

/** Zone owner of a free cell: player index, or ZONE_PUBLIC. */
export function zoneOwner(c: i32, r: i32, players: i32): i32 {
  if (players <= 1) return 0;
  let zone = ZONE_PUBLIC;
  if (mapChapter == 2) {
    if (r < 22) zone = c < 48 ? 0 : 2;
    else if (r >= 32) zone = c < 48 ? 1 : 3;
  } else if (c < 37) {
    zone = r < 13 ? 0 : (r < 27 ? 1 : (r < 41 ? 2 : 3));
  }
  return zone >= 0 && zone < players ? zone : ZONE_PUBLIC;
}

// Scratch outputs for lanePos (no allocation).
export let posX: f32 = 0;
export let posY: f32 = 0;

/** Position (tile units) at distance `s` along a lane; clamps to the ends. */
export function lanePos(lane: i32, s: f32): void {
  const n = wpCount[lane];
  const b = lane * MAX_WP;
  if (s <= 0) {
    posX = wpX[b];
    posY = wpY[b];
    return;
  }
  for (let i = 1; i < n; i++) {
    const end = segStart[b + i];
    if (s <= end || i == n - 1) {
      const start = segStart[b + i - 1];
      const len = end - start;
      const t = len > 0 ? min<f32>(1, (s - start) / len) : 1;
      const x0 = wpX[b + i - 1];
      const y0 = wpY[b + i - 1];
      posX = x0 + (wpX[b + i] - x0) * t;
      posY = y0 + (wpY[b + i] - y0) * t;
      return;
    }
  }
}
