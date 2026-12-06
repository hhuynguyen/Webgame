// Shared constants: world geometry, phases, input bits, network packet layouts.

// ---------- World ----------
export const WORLD_W: f32 = 3200;
export const WORLD_H: f32 = 620; // visible play area height; HUD strip below
export const LANE_TOP: f32 = 78;
export const LANE_BOT: f32 = 542;
export const LANE_MID: f32 = 310;
export const VIEW_W: f32 = 1280;
export const VIEW_H: f32 = 720;
export const HUD_Y: f32 = 620;

export const FOUNTAIN_X: f32 = 170; // team 0 fountain is x < 170, team 1 is x > WORLD_W - 170
export const CORE_X: f32 = 300;
export const INNER_TOWER_X: f32 = 640;
export const OUTER_TOWER_X: f32 = 1150;
export const TOWER_RANGE: f32 = 390;
export const TOWER_RADIUS: f32 = 38;
export const CORE_RADIUS: f32 = 62;

// ---------- Simulation ----------
export const TICK_MS: f32 = 33.333332;
export const TICK_S: f32 = 1.0 / 30.0;
export const MAX_STEPS: i32 = 4;
export const N_HEROES: i32 = 10;
export const TEAM_SIZE: i32 = 5;
export const MAX_SEATS: i32 = 4;
export const N_TOWERS: i32 = 4; // 0 = team0 outer, 1 = team0 inner, 2 = team1 outer, 3 = team1 inner
export const MINION_CAP: i32 = 60;
export const PROJ_CAP: i32 = 96;
export const ZONE_CAP: i32 = 16;
export const RELIC_COUNT: i32 = 4;
export const N_HERO_TYPES: i32 = 8;
export const AUG_PICKS: i32 = 4;
export const MAX_LEVEL: i32 = 18;
export const MATCH_LIMIT_S: f32 = 1200; // 20 minutes
export const COUNTDOWN_S: f32 = 3;
export const DISCONNECT_MS: f32 = 5000;

export const PH_LOBBY: i32 = 0;
export const PH_COUNTDOWN: i32 = 1;
export const PH_PLAY: i32 = 2;
export const PH_OVER: i32 = 3;

export const WIN_NONE: i32 = 255;
export const WIN_DRAW: i32 = 2;

export const DIFF_EASY: i32 = 0;
export const DIFF_NORMAL: i32 = 1;
export const DIFF_HARD: i32 = 2;

export const TEAMMODE_SPLIT: i32 = 0; // humans alternate between teams
export const TEAMMODE_COOP: i32 = 1;  // all humans on team 0 vs bots

// ---------- Input bits ----------
export const IN_UP: i32 = 1;
export const IN_DOWN: i32 = 2;
export const IN_LEFT: i32 = 4;
export const IN_RIGHT: i32 = 8;
export const IN_A1: i32 = 16;  // Space / J  -> skill 1
export const IN_A2: i32 = 32;  // Shift / K  -> skill 2
export const IN_A3: i32 = 64;  // Z          -> skill 3
export const IN_A4: i32 = 128; // X          -> ultimate

// ---------- Target encoding (kind * 256 + index) ----------
export const TK_HERO: i32 = 0;
export const TK_MINION: i32 = 1;
export const TK_TOWER: i32 = 2;
export const TK_CORE: i32 = 3;
export const NO_TARGET: i32 = -1;

// ---------- Network ----------
export const NET_CAP: i32 = 2048;
export const UNRELIABLE_MAX: i32 = 1200;

/*
 * MSG_HELLO (client -> seat 0, reliable), len 1
 *   0 u8 type
 */
export const MSG_HELLO: i32 = 1;

/*
 * MSG_INPUT (client -> broadcast, unreliable; only seat 0 reads it), len 10
 *   0 u8  type
 *   1 u16 seq       (wrapping; older packets dropped)
 *   3 u8  mask      (held keys, IN_* bits)
 *   4 u8  presses   (four 2-bit press counters, skill k in bits 2k..2k+1)
 *   5 u8  flags     (bit0 = aim point valid)
 *   6 i16 aimX      (world)
 *   8 i16 aimY      (world)
 */
export const MSG_INPUT: i32 = 2;
export const INPUT_LEN: i32 = 10;

/*
 * MSG_PICK (client -> seat 0, reliable), len 2: 0 u8 type, 1 u8 heroType (0..7)
 */
export const MSG_PICK: i32 = 3;

/*
 * MSG_AUG (client -> seat 0, reliable), len 3
 *   0 u8 type, 1 u8 choice (0..2 pick card, 3 = reroll), 2 u8 pickIndex (offer being answered)
 */
export const MSG_AUG: i32 = 4;

/*
 * MSG_SNAP (seat 0 -> broadcast, unreliable, 15 Hz)
 *   0  u8  type
 *   1  u32 tick
 *   5  u8  phase
 *   6  u16 clock (tenths of seconds: match time in PLAY, remaining in COUNTDOWN)
 *   8  u8  killsTeam0
 *   9  u8  killsTeam1
 *   10 u16 towerHp[4]
 *   18 u16 coreHp[2]
 *   22 u8  relic bits (bit r = relic r available)
 *   23 u8  nMinions
 *   24 u8  nProj
 *   25 u8  nZones
 *   26 heroes, 10 x 22 bytes:
 *     +0 i16 x, +2 i16 y, +4 u16 hp, +6 u16 maxHp, +8 u16 shield, +10 u8 level,
 *     +11 u8 flags (1 alive, 2 stunned, 4 slowed, 8 invulnerable, 16 buffed, 32 bot, 64 giant, 128 burning aura),
 *     +12 u8 respawn (quarter seconds), +13 u8 facing (angle * 256 / 2pi),
 *     +14 u8 cd[4] (quarter seconds), +18 u8 castSeq, +19 u8 castSlot, +20 u8 xp (0..255 of level), +21 u8 atkSeq
 *   minions, n x 7: u8 pool index, i16 x, i16 y, u8 hp (0..255), u8 bits (1 team1, 2 ranged, 4 attacking)
 *   projectiles, n x 7: u8 pool index, i16 x, i16 y, u8 visual, u8 team
 *   zones, n x 7: i16 x, i16 y, u8 radius / 4, u8 progress (0..255), u8 visual
 */
export const MSG_SNAP: i32 = 10;
export const SNAP_HEADER: i32 = 26;
export const SNAP_HERO: i32 = 22;
export const SNAP_ENT: i32 = 7;
export const SNAP_MAX_PROJ: i32 = 48;
export const SNAP_MAX_ZONES: i32 = 12;

/*
 * MSG_META (seat 0 -> one seat, reliable; built per seat, contains only that seat's private offer), len 94
 *   0  u8 type
 *   1  u8 phase
 *   2  u8 winner (0, 1, 2 = draw, 255 = none)
 *   3  u8 difficulty
 *   4  u8 teamMode
 *   5  u8 mySlot (hero slot of the receiving seat, 255 = none)
 *   6  u8 seatOfSlot[10] (255 = bot)
 *   16 u8 heroOfSlot[10] (255 = not picked yet)
 *   26 u8 kills[10]
 *   36 u8 deaths[10]
 *   46 u8 augments[10][4] (255 = empty)
 *   86 u8 offerOpen
 *   87 u8 offerPick (which pick 0..3 the offer is for)
 *   88 u8 offerIds[3]
 *   91 u8 rerollsLeft
 *   92 u8 matchSeq
 *   93 u8 connectedMask (seats seen by seat 0)
 */
export const MSG_META: i32 = 11;
export const META_LEN: i32 = 94;

/*
 * MSG_KILL (seat 0 -> all, reliable), len 4
 *   0 u8 type, 1 u8 killer slot (255 = minion/tower), 2 u8 victim slot, 3 u8 killer streak
 */
export const MSG_KILL: i32 = 12;
export const KILL_LEN: i32 = 4;

/** Team of a hero slot: slots 0..4 are team 0, 5..9 are team 1. */
export function slotTeam(slot: i32): i32 {
  return slot < TEAM_SIZE ? 0 : 1;
}

/** Deterministic xorshift32 step. */
export function xorshift(s: u32): u32 {
  let x = s;
  if (x == 0) x = 0x9e3779b9;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  return x;
}

/** Clamp helper for f32. */
export function clampf(v: f32, lo: f32, hi: f32): f32 {
  return v < lo ? lo : (v > hi ? hi : v);
}
