// Map: 32x18 tiles of 40 px on a 1280x720 canvas. Columns 0..25 are the battlefield,
// row 0 is the top HUD and columns 26..31 the side panel.
import { MAX_PLAYERS } from "./data";

export const TILE: f32 = 40;
export const COLS: i32 = 32;
export const ROWS: i32 = 18;
export const FIELD_COLS: i32 = 26;
export const FIELD_TOP: i32 = 1;

export const CELL_FREE: u8 = 0;
export const CELL_PATH: u8 = 1;
export const CELL_CORE: u8 = 2;
export const CELL_BLOCKED: u8 = 3;

export const ZONE_PUBLIC: i32 = -1;

export const CORE_X: f32 = 24.5; // tile units (center of a 2x3 block, cols 24-25, rows 8-10)
export const CORE_Y: f32 = 9.5;

const MAX_WP: i32 = 8;
const WP_COUNT: StaticArray<i32> = [8, 8, 8, 8];
// Waypoints in tile coordinates (cell index; centers are +0.5). Each lane ends at the core.
const WP: StaticArray<i32> = [
  // lane 0: top-left
  0, 2, 10, 2, 10, 4, 2, 4, 2, 7, 11, 7, 11, 9, 24, 9,
  // lane 1: bottom-left
  0, 16, 10, 16, 10, 14, 2, 14, 2, 11, 11, 11, 11, 9, 24, 9,
  // lane 2: top-right
  25, 2, 15, 2, 15, 4, 23, 4, 23, 6, 14, 6, 14, 9, 24, 9,
  // lane 3: bottom-right
  25, 16, 15, 16, 15, 14, 23, 14, 23, 12, 14, 12, 14, 9, 24, 9,
];

const grid = new StaticArray<u8>(COLS * ROWS);
const segStart = new StaticArray<f32>(MAX_PLAYERS * MAX_WP); // cumulative length at waypoint i
const laneLen = new StaticArray<f32>(MAX_PLAYERS);

export function laneLength(lane: i32): f32 {
  return laneLen[lane];
}

function wpX(lane: i32, i: i32): f32 {
  return <f32>WP[(lane * MAX_WP + i) * 2] + 0.5;
}
function wpY(lane: i32, i: i32): f32 {
  return <f32>WP[(lane * MAX_WP + i) * 2 + 1] + 0.5;
}
export function laneStartX(lane: i32): f32 {
  return wpX(lane, 0);
}
export function laneStartY(lane: i32): f32 {
  return wpY(lane, 0);
}
export function laneWaypoints(lane: i32): i32 {
  return WP_COUNT[lane];
}
export function laneWpX(lane: i32, i: i32): f32 {
  return wpX(lane, i);
}
export function laneWpY(lane: i32, i: i32): f32 {
  return wpY(lane, i);
}

/** Rebuilds the grid for `activeLanes` lanes (inactive lanes stay buildable). */
export function mapInit(activeLanes: i32): void {
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      grid[r * COLS + c] = (r < FIELD_TOP || c >= FIELD_COLS) ? CELL_BLOCKED : CELL_FREE;
    }
  }
  for (let lane = 0; lane < MAX_PLAYERS; lane++) {
    let acc: f32 = 0;
    const n = WP_COUNT[lane];
    segStart[lane * MAX_WP] = 0;
    for (let i = 1; i < n; i++) {
      const dx = wpX(lane, i) - wpX(lane, i - 1);
      const dy = wpY(lane, i) - wpY(lane, i - 1);
      acc += Mathf.abs(dx) + Mathf.abs(dy); // axis-aligned segments
      segStart[lane * MAX_WP + i] = acc;
    }
    laneLen[lane] = acc;
    if (lane >= activeLanes) continue;
    for (let i = 1; i < n; i++) {
      let c = WP[(lane * MAX_WP + i - 1) * 2];
      let r = WP[(lane * MAX_WP + i - 1) * 2 + 1];
      const c1 = WP[(lane * MAX_WP + i) * 2];
      const r1 = WP[(lane * MAX_WP + i) * 2 + 1];
      const sc = c1 > c ? 1 : (c1 < c ? -1 : 0);
      const sr = r1 > r ? 1 : (r1 < r ? -1 : 0);
      while (true) {
        if (c >= 0 && c < FIELD_COLS && r >= FIELD_TOP && r < ROWS) grid[r * COLS + c] = CELL_PATH;
        if (c == c1 && r == r1) break;
        c += sc;
        r += sr;
      }
    }
  }
  for (let r = 8; r <= 10; r++) {
    for (let c = 24; c <= 25; c++) grid[r * COLS + c] = CELL_CORE;
  }
}

export function cellAt(c: i32, r: i32): u8 {
  if (c < 0 || r < 0 || c >= COLS || r >= ROWS) return CELL_BLOCKED;
  return grid[r * COLS + c];
}

/** Zone owner of a free cell: player index, or ZONE_PUBLIC. */
export function zoneOwner(c: i32, r: i32, players: i32): i32 {
  if (players <= 1) return 0;
  if (r >= 8 && r <= 10) return ZONE_PUBLIC;
  const zone = c <= 12 ? (r < 8 ? 0 : 1) : (r < 8 ? 2 : 3);
  return zone < players ? zone : ZONE_PUBLIC;
}

// Scratch outputs for lanePos (no allocation).
export let posX: f32 = 0;
export let posY: f32 = 0;

/** Position (tile units) at distance `s` along a lane; clamps to the ends. */
export function lanePos(lane: i32, s: f32): void {
  const n = WP_COUNT[lane];
  if (s <= 0) {
    posX = wpX(lane, 0);
    posY = wpY(lane, 0);
    return;
  }
  for (let i = 1; i < n; i++) {
    const end = segStart[lane * MAX_WP + i];
    if (s <= end || i == n - 1) {
      const start = segStart[lane * MAX_WP + i - 1];
      const len = end - start;
      const t = len > 0 ? min<f32>(1, (s - start) / len) : 1;
      const x0 = wpX(lane, i - 1);
      const y0 = wpY(lane, i - 1);
      posX = x0 + (wpX(lane, i) - x0) * t;
      posY = y0 + (wpY(lane, i) - y0) * t;
      return;
    }
  }
}
