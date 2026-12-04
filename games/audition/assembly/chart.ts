// Deterministic arrow charts: every peer derives the same song from (seed, round, song).
import {
  FINISH_ARROWS, FINISH_LEVEL, FINISH_MEASURE, FIRST_PLAY_MEASURE, LAST_LEVEL_MEASURE,
  MAX_ARROWS, MAX_LEVEL, MAX_LEVEL_ARROWS, MEASURES,
} from "./shared";

export const CHART_LEN = new StaticArray<i32>(MEASURES);
export const CHART_LEVEL = new StaticArray<i32>(MEASURES);
export const CHART_DIR = new StaticArray<u8>(MEASURES * MAX_ARROWS);
export const CHART_REV = new StaticArray<u8>(MEASURES * MAX_ARROWS);

let rng: u32 = 1;

function nextRand(): u32 {
  let x = rng;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rng = x;
  return x;
}

export function fmix(value: u32): u32 {
  let h = value;
  h ^= h >> 16;
  h *= 0x85ebca6b;
  h ^= h >> 13;
  h *= 0xc2b2ae35;
  h ^= h >> 16;
  return h;
}

export function hash4(a: i32, b: i32, c: i32, d: i32): u32 {
  let h = fmix(<u32>a ^ 0x9e3779b9);
  h = fmix(h ^ (<u32>b * 0x27d4eb2d));
  h = fmix(h ^ (<u32>c * 0x165667b1));
  h = fmix(h ^ (<u32>d * 0x85ebca77));
  return h;
}

export function levelForMeasure(m: i32): i32 {
  if (m == FINISH_MEASURE) return FINISH_LEVEL;
  if (m < FIRST_PLAY_MEASURE || m > LAST_LEVEL_MEASURE) return 0;
  const span = LAST_LEVEL_MEASURE - FIRST_PLAY_MEASURE + 1;
  return 1 + ((m - FIRST_PLAY_MEASURE) * MAX_LEVEL) / span;
}

export function arrowCount(level: i32): i32 {
  if (level <= 0) return 0;
  if (level == FINISH_LEVEL) return FINISH_ARROWS;
  return min(level + 2, MAX_LEVEL_ARROWS);
}

// Chance (percent) that an arrow is red: press the opposite direction.
function reverseChance(level: i32): u32 {
  if (level == FINISH_LEVEL) return 45;
  if (level >= 6) return <u32>((level - 5) * 8);
  return 0;
}

export function generateChart(seed: i32, round: i32, song: i32): void {
  rng = hash4(seed, round, song, 0x41554449);
  if (rng == 0) rng = 1;
  for (let m = 0; m < MEASURES; m++) {
    const level = levelForMeasure(m);
    const len = arrowCount(level);
    CHART_LEVEL[m] = level;
    CHART_LEN[m] = len;
    const chance = reverseChance(level);
    for (let i = 0; i < MAX_ARROWS; i++) {
      const at = m * MAX_ARROWS + i;
      if (i >= len) {
        CHART_DIR[at] = 0;
        CHART_REV[at] = 0;
        continue;
      }
      let dir = <i32>(nextRand() & 3);
      // Avoid three identical arrows in a row.
      if (i >= 2 && dir == <i32>CHART_DIR[at - 1] && dir == <i32>CHART_DIR[at - 2]) {
        dir = (dir + 1 + <i32>(nextRand() % 3)) & 3;
      }
      CHART_DIR[at] = <u8>dir;
      let rev = chance > 0 && nextRand() % 100 < chance;
      if (level == FINISH_LEVEL && i == 1) rev = true;
      CHART_REV[at] = rev ? 1 : 0;
    }
  }
}

export function arrowDir(m: i32, i: i32): i32 {
  if (m < 0 || m >= MEASURES || i < 0 || i >= MAX_ARROWS) return 0;
  return <i32>CHART_DIR[m * MAX_ARROWS + i];
}

export function arrowRev(m: i32, i: i32): bool {
  if (m < 0 || m >= MEASURES || i < 0 || i >= MAX_ARROWS) return false;
  return CHART_REV[m * MAX_ARROWS + i] != 0;
}

// Direction the player must press: red arrows are reversed.
export function expectedKey(m: i32, i: i32): i32 {
  const dir = arrowDir(m, i);
  return arrowRev(m, i) ? dir ^ 1 : dir;
}

export function measureLen(m: i32): i32 {
  return m >= 0 && m < MEASURES ? CHART_LEN[m] : 0;
}

export function measureLevel(m: i32): i32 {
  return m >= 0 && m < MEASURES ? CHART_LEVEL[m] : 0;
}

// First measure >= from that has arrows, or -1.
export function nextPlayable(from: i32): i32 {
  for (let m = max(from, 0); m < MEASURES; m++) if (CHART_LEN[m] > 0) return m;
  return -1;
}
