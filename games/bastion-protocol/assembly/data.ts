// Balance data for Bastion Protocol (docs/bastion-protocol/balance-datasheet.md).
// Ranges are in tiles (1 tile = 40 px), times in seconds, speeds in tiles/second.

export const MAX_PLAYERS: i32 = 4;
export const TICK_MS: f32 = 50;
export const DT: f32 = 0.05;
export const TICKS_PER_SEC: i32 = 20;

// ---------- Damage vs armor (GDD section 4) ----------
export const DMG_KINETIC: i32 = 0;
export const DMG_PLASMA: i32 = 1;
export const DMG_EMP: i32 = 2;
export const DMG_CORROSIVE: i32 = 3;

export const ARM_LIGHT: i32 = 0;
export const ARM_HEAVY: i32 = 1;
export const ARM_SHIELD: i32 = 2;
export const ARM_SWARM: i32 = 3;

const MULT: StaticArray<f32> = [
  1.0, 1.5, 0.5, 0.75,
  1.0, 0.75, 2.0, 0.5,
  1.5, 0.75, 1.25, 0.5,
  0.75, 0.5, 0.25, 2.0,
];

export function dmgMult(dmgType: i32, armor: i32): f32 {
  return unchecked(MULT[dmgType * 4 + armor]);
}

// ---------- Towers ----------
export const T_KINETIC: i32 = 0;
export const T_PLASMA: i32 = 1;
export const T_MORTAR: i32 = 2;
export const T_EMP: i32 = 3;
export const TOWER_TYPES: i32 = 4;

// slot: 0..2 = Tier 1..3, 3 = Tier 4A, 4 = Tier 4B
export const K_SINGLE: i32 = 0;
export const K_PIERCE: i32 = 1;
export const K_SPOOL: i32 = 2;
export const K_RAMP: i32 = 3;
export const K_MULTI: i32 = 4;
export const K_AOE: i32 = 5;
export const K_EMP_AOE: i32 = 6;
export const K_EMP_CHAIN: i32 = 7;
export const K_HUB: i32 = 8;

export const TOWER_COST: StaticArray<i32> = [
  100, 150, 350, 950, 900,
  125, 200, 450, 1100, 1000,
  175, 275, 550, 1200, 1250,
  150, 250, 500, 1150, 1050,
];
export const TOWER_DMG: StaticArray<f32> = [
  25, 60, 130, 1100, 40,
  10, 24, 50, 110, 25,
  60, 140, 320, 700, 450,
  8, 50, 130, 120, 0,
];
export const TOWER_IV: StaticArray<f32> = [
  1.0, 0.9, 0.7, 2.5, 0.1,
  0.3, 0.25, 0.2, 0.2, 0.25,
  2.5, 2.3, 2.0, 1.8, 3.0,
  1.5, 1.3, 1.1, 2.5, 1.0,
];
export const TOWER_RANGE: StaticArray<f32> = [
  3.0, 3.25, 3.5, 5.0, 3.5,
  2.75, 3.0, 3.25, 3.75, 3.25,
  5.0, 5.25, 5.5, 5.75, 5.5,
  2.5, 2.75, 3.0, 3.25, 3.0,
];
export const TOWER_MIN_RANGE: StaticArray<f32> = [
  0, 0, 0, 0, 0,
  0, 0, 0, 0, 0,
  1.5, 1.5, 1.25, 1.25, 1.25,
  0, 0, 0, 0, 0,
];
export const TOWER_KIND: StaticArray<i32> = [
  0, 0, 0, 1, 2,
  0, 0, 3, 3, 4,
  5, 5, 5, 5, 5,
  6, 7, 7, 6, 8,
];
// Mortar blast radius / EMP slow fraction / Hub haste (by kind).
export const TOWER_AUX: StaticArray<f32> = [
  0, 0, 0, 0, 0,
  0, 0, 0, 0, 0,
  1.25, 1.5, 1.75, 2.0, 2.5,
  0.25, 0.35, 0.45, 0.45, 0.30,
];

export function towerDamageType(type: i32): i32 {
  return type; // tower type order matches damage type order
}

export function slotOf(tier: i32, branch: i32): i32 {
  return tier < 3 ? tier : (branch == 2 ? 4 : 3);
}

export function towerTotalCost(type: i32, tier: i32, branch: i32): i32 {
  let sum = 0;
  for (let t = 0; t < min(tier, 3); t++) sum += TOWER_COST[type * 5 + t];
  if (tier >= 3) sum += TOWER_COST[type * 5 + slotOf(tier, branch)];
  return sum;
}

// ---------- Enemies ----------
export const E_LIGHT: i32 = 0;
export const E_HEAVY: i32 = 1;
export const E_SHIELD: i32 = 2;
export const E_MITE: i32 = 3;
export const E_AIR: i32 = 4;
export const E_SPLITTER: i32 = 5;
export const E_SHARD: i32 = 6;
export const E_BOSS: i32 = 7;

export const ENEMY_HP: StaticArray<f32> = [1.0, 2.6, 0.9, 0.22, 0.8, 1.6, 0.55, 0];
export const ENEMY_SHIELD: StaticArray<f32> = [0, 0, 1.2, 0, 0, 0, 0, 0];
export const ENEMY_ARMOR_TYPE: StaticArray<i32> = [0, 1, 0, 3, 0, 1, 0, 1];
// The 96x54 map lanes are ~4x longer than the original 26x17 field. Creeps move faster
// and have less HP (0.45 rather than 0.5: wider creep spacing weakens splash), so a wave
// is as hard per tower as before and still crosses the map in about a minute.
export const MAP_SPEED: f32 = 2;
export const MAP_HP: f32 = 0.45;
export const ENEMY_SPEED: StaticArray<f32> = [1.6, 0.8, 1.1, 1.8, 1.4, 1.0, 1.4, 0.5];
/** Core damage in thirds (a mite does 1/3). */
export const ENEMY_CORE3: StaticArray<i32> = [3, 6, 3, 1, 3, 6, 3, 15];
export const ENEMY_BOUNTY: StaticArray<f32> = [1.0, 2.0, 2.0, 0.4, 1.2, 1.4, 0.3, 0];
/** Spawn slot weight (a swarm pack of 5 mites uses 2 slots). */
export const ENEMY_SLOTS: StaticArray<f32> = [1, 2, 2, 2, 1, 2, 0, 0];
export const SPAWN_GAP: StaticArray<f32> = [0.8, 1.4, 1.1, 1.2, 0.9, 1.5, 0, 0];

export function enemyArmorValue(type: i32, wave: i32): f32 {
  switch (type) {
    case E_LIGHT: return <f32>(wave / 4);
    case E_HEAVY: return <f32>min(80, 30 + wave);
    case E_SHIELD: return <f32>(wave / 4);
    case E_AIR: return <f32>(wave / 5 + 5);
    case E_SPLITTER: return <f32>min(60, 15 + wave / 2);
    default: return 0;
  }
}

// ---------- Bosses (waves 10/20/30/40) ----------
export const BOSS_COUNT: i32 = 4;
export const BOSS_HP: StaticArray<f32> = [12, 12, 8, 7];
export const BOSS_SH: StaticArray<f32> = [4, 0, 4, 3];
export const BOSS_ARMOR: StaticArray<f32> = [50, 60, 70, 60];
export const BOSS_SPEED: StaticArray<f32> = [0.5, 0.5, 0.55, 0.45];
export const BOSS_CORE3: StaticArray<i32> = [15, 21, 24, 30];
export const BOSS_BOUNTY: StaticArray<i32> = [150, 300, 500, 0];
export const BOSS_SPAWN_EVERY: StaticArray<f32> = [0, 8, 0, 6];
export const BOSS_SPAWN_N: StaticArray<i32> = [0, 4, 0, 5];
/** Continuous shield regen per second (fraction of max), blocked by plasma. */
export const BOSS_REGEN: StaticArray<f32> = [0, 0, 0.02, 0];

export function bossIndex(wave: i32): i32 {
  return wave % 10 == 0 ? wave / 10 - 1 : -1;
}

// ---------- Waves ----------
export const WAVES: i32 = 40;
export const CHAPTERS: i32 = 2;
export const WAVES_PER_CHAPTER: i32 = 20;

// Slot share in percent: Light, Heavy, Shield, Swarm, Air, Splitter.
const COMP: StaticArray<u8> = [
  100, 0, 0, 0, 0, 0,
  100, 0, 0, 0, 0, 0,
  100, 0, 0, 0, 0, 0,
  70, 30, 0, 0, 0, 0,
  40, 60, 0, 0, 0, 0,
  40, 0, 0, 60, 0, 0,
  50, 50, 0, 0, 0, 0,
  40, 0, 60, 0, 0, 0,
  40, 20, 20, 20, 0, 0,
  50, 50, 0, 0, 0, 0, // 10 boss escort
  30, 70, 0, 0, 0, 0,
  40, 0, 0, 0, 60, 0,
  0, 0, 30, 70, 0, 0,
  0, 40, 60, 0, 0, 0,
  40, 0, 0, 0, 0, 60,
  25, 25, 25, 25, 0, 0,
  0, 0, 50, 0, 50, 0,
  0, 60, 0, 40, 0, 0,
  0, 0, 50, 0, 0, 50,
  0, 0, 0, 70, 30, 0, // 20 boss escort
  30, 0, 70, 0, 0, 0,
  0, 0, 0, 60, 40, 0,
  0, 70, 0, 0, 0, 30,
  0, 30, 30, 0, 40, 0,
  0, 0, 0, 40, 0, 60,
  15, 20, 20, 15, 15, 15,
  0, 80, 20, 0, 0, 0,
  0, 0, 50, 0, 50, 0,
  0, 0, 0, 50, 0, 50,
  0, 40, 60, 0, 0, 0, // 30 boss escort
  0, 40, 0, 0, 60, 0,
  0, 20, 40, 0, 0, 40,
  0, 40, 0, 60, 0, 0,
  0, 0, 60, 0, 0, 40,
  10, 20, 20, 20, 15, 15,
  0, 50, 0, 0, 50, 0,
  0, 0, 40, 30, 0, 30,
  0, 30, 30, 0, 40, 0,
  0, 25, 25, 20, 15, 15,
  0, 30, 30, 0, 20, 20, // 40 boss escort
];
const COMP_TYPE: StaticArray<i32> = [E_LIGHT, E_HEAVY, E_SHIELD, E_MITE, E_AIR, E_SPLITTER];

export function compShare(wave: i32, k: i32): i32 {
  return <i32>COMP[(wave - 1) * 6 + k];
}
export function compType(k: i32): i32 {
  return COMP_TYPE[k];
}

export function baseHP(wave: i32): f32 {
  const w = <f32>wave;
  return Mathf.round(60 + 2 * w * w + 0.03 * w * w * w);
}
export function waveSlots(wave: i32): f32 {
  return Mathf.round(10 + 0.6 * <f32>wave);
}
export function waveBounty(wave: i32): f32 {
  return <f32>(wave * 9 + 24);
}
export function clearBonus(wave: i32): i32 {
  return 40 + 5 * wave;
}
export function interestCap(wave: i32): i32 {
  return wave <= 10 ? 50 : wave <= 20 ? 100 : wave <= 30 ? 200 : 400;
}
export function hpScale(players: i32): f32 {
  return 1 + <f32>(players - 1) * 0.15;
}
export function countScale(players: i32): f32 {
  return 1 + <f32>(players - 1) * 0.10;
}
export function bossScale(players: i32): f32 {
  return 1 + <f32>(players - 1) * 0.05;
}
export function coreHP(players: i32): i32 {
  return 30 + (players - 1) * 15;
}
export function startGold(chapter: i32, players: i32): i32 {
  return chapter == 1 ? 400 : 5500 + 700 * (players - 1);
}
export function firstWave(chapter: i32): i32 {
  return (chapter - 1) * WAVES_PER_CHAPTER + 1;
}
export function lastWave(chapter: i32): i32 {
  return chapter * WAVES_PER_CHAPTER;
}

export const INTEREST_RATE: f32 = 0.10;
export const ASSIST_RATE: f32 = 0.15;
export const SELL_RATE: f32 = 0.75;
export const SELL_DELAY_TICKS: i32 = 60;
export const BUILD_TIME_FIRST: i32 = 30 * 20;
export const BUILD_TIME: i32 = 20 * 20;
