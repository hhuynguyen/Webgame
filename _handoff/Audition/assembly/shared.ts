// Shared constants: song table, judgement windows, packet layout and screen layout.

export const MAX_PLAYERS: i32 = 6;
export const MAX_BOTS: i32 = 3;
export const NAME_CAP: i32 = 24;

// Match phases.
export const PH_LOBBY: i32 = 0;
export const PH_PLAY: i32 = 1;
export const PH_RESULT: i32 = 2;

// Song structure (one measure = 4 beats = one arrow sequence).
// m0 countdown, m1..m22 Lv1 -> Lv9, m23 Finish Move, m24 outro.
export const MEASURES: i32 = 25;
export const MAX_ARROWS: i32 = 12;
export const FIRST_PLAY_MEASURE: i32 = 1;
export const LAST_LEVEL_MEASURE: i32 = 22;
export const FINISH_MEASURE: i32 = 23;
export const MAX_LEVEL: i32 = 9;
export const FINISH_LEVEL: i32 = 10;
export const FINISH_ARROWS: i32 = 8;
export const MAX_LEVEL_ARROWS: i32 = 10;
export const BEATS_PER_MEASURE: i32 = 4;
// The Space hit point sits at beat 3.5 of each measure.
export const TARGET_FRACTION: f64 = 0.875;
// Song clock starts negative so every peer receives START before beat 0.
export const START_LEAD_MS: f64 = 800;
export const RESULT_GUARD_MS: f32 = 1200;

// Judgements.
export const J_NONE: i32 = 0;
export const J_PERFECT: i32 = 1;
export const J_GREAT: i32 = 2;
export const J_COOL: i32 = 3;
export const J_BAD: i32 = 4;
export const J_MISS: i32 = 5;
export const JUDGE_KINDS: i32 = 6;

// Timing windows in ms (absolute offset from the hit point).
export const WIN_PERFECT: f64 = 45;
export const WIN_GREAT: f64 = 90;
export const WIN_COOL: f64 = 140;
export const WIN_BAD: f64 = 200;
// Space pressed earlier than this fraction of a measure is ignored (double-tap guard).
export const EARLY_IGNORE_FRACTION: f64 = 0.5;

export const MAX_CHAIN_BONUS: i32 = 10;

export function judgeBase(judge: i32): i32 {
  if (judge == J_PERFECT) return 1000;
  if (judge == J_GREAT) return 700;
  if (judge == J_COOL) return 400;
  if (judge == J_BAD) return 100;
  return 0;
}

export function judgeName(judge: i32): string {
  if (judge == J_PERFECT) return "PERFECT";
  if (judge == J_GREAT) return "GREAT";
  if (judge == J_COOL) return "COOL";
  if (judge == J_BAD) return "BAD";
  if (judge == J_MISS) return "MISS";
  return "";
}

export function judgeColor(judge: i32): i32 {
  if (judge == J_PERFECT) return 0xffe14d;
  if (judge == J_GREAT) return 0x5dffb0;
  if (judge == J_COOL) return 0x55c8ff;
  if (judge == J_BAD) return 0xc08cff;
  return 0xff4d6d;
}

// Songs: BPM presets with a synthesized groove.
export const SONG_COUNT: i32 = 3;
const SONG_BPMS: StaticArray<i32> = [100, 120, 140];
const SONG_ROOTS: StaticArray<i32> = [
  0, 5, 3, 7,
  2, 2, 9, 7,
  5, 3, 0, 10,
];
const SONG_STEPS: StaticArray<i32> = [0b10010010, 0b10100110, 0b11011010];

export function clampSong(song: i32): i32 {
  return song < 0 ? 0 : song >= SONG_COUNT ? SONG_COUNT - 1 : song;
}

export function songBpm(song: i32): i32 {
  return SONG_BPMS[clampSong(song)];
}

export function songName(song: i32): string {
  const s = clampSong(song);
  if (s == 0) return "Neon Sway";
  if (s == 1) return "City Pulse";
  return "Starlight Rush";
}

export function songMood(song: i32): string {
  const s = clampSong(song);
  if (s == 0) return "Chill · dễ";
  if (s == 1) return "Pop · vừa";
  return "Eurobeat · khó";
}

export function songRoot(song: i32, bar: i32): i32 {
  return SONG_ROOTS[clampSong(song) * 4 + (bar & 3)];
}

export function songStepOn(song: i32, step: i32): bool {
  return ((SONG_STEPS[clampSong(song)] >> (step & 7)) & 1) != 0;
}

export function measureMs(song: i32): f64 {
  return 240000.0 / <f64>songBpm(song);
}

// Input mask bits (host standard).
export const KEY_UP: i32 = 1;
export const KEY_DOWN: i32 = 2;
export const KEY_LEFT: i32 = 4;
export const KEY_RIGHT: i32 = 8;
export const KEY_SPACE: i32 = 16;
export const KEY_ACTION2: i32 = 32;

// Arrow directions; opposite(d) == d ^ 1.
export const DIR_UP: i32 = 0;
export const DIR_DOWN: i32 = 1;
export const DIR_LEFT: i32 = 2;
export const DIR_RIGHT: i32 = 3;

// WebAudio presets from client/src/engine/audio.ts.
export const SND_MOVE: i32 = 0;
export const SND_ROTATE: i32 = 1;
export const SND_LOCK: i32 = 2;
export const SND_HOLD: i32 = 4;
export const SND_BIGCLEAR: i32 = 6;
export const SND_COMBO: i32 = 8;
export const SND_STREAK: i32 = 9;
export const SND_PERFECT: i32 = 10;
export const SND_TICK: i32 = 13;
export const SND_GO: i32 = 14;
export const SND_WIN: i32 = 15;
export const SND_LOSE: i32 = 16;
export const SND_READY: i32 = 17;
export const SND_CANCEL: i32 = 20;
export const SND_FLIP: i32 = 24;
export const SND_BUZZER: i32 = 26;
export const SND_TURN: i32 = 31;

// Asset ids (index in game.json "assets").
export const IMG_ARROW: i32 = 0;
export const IMG_ARROW_RED: i32 = 1;
export const IMG_ARROW_HIT: i32 = 2;
export const IMG_SPOT: i32 = 3;

// Network.
export const NET_BUFFER_SIZE: i32 = 512;
export const PKT_STATE: i32 = 1; // unreliable, every ~100 ms or right after a Space judgement
export const MSG_HELLO: i32 = 10; // client -> seat 0: [type, round]
export const MSG_START: i32 = 11; // seat 0 -> all: [type, song, round, 0, elapsedMs i32]
export const MSG_LOBBY: i32 = 12; // seat 0 -> all: [type, song, round, 0]
export const MSG_FINAL: i32 = 13; // reliable final state, same layout as PKT_STATE
export const PKT_LEN: i32 = 24;
export const HELLO_LEN: i32 = 2;
export const START_LEN: i32 = 8;
export const LOBBY_LEN: i32 = 4;
// PKT_STATE / MSG_FINAL offsets.
export const OFF_TYPE: i32 = 0;
export const OFF_ROUND: i32 = 1;
export const OFF_JUDGE: i32 = 2;
export const OFF_POSE: i32 = 3;
export const OFF_LEVEL: i32 = 4;
export const OFF_FINISHED: i32 = 5;
export const OFF_SEQ: i32 = 6;
export const OFF_MEASURE: i32 = 7;
export const OFF_SCORE: i32 = 8;
export const OFF_COMBO: i32 = 12;
export const OFF_MAX_COMBO: i32 = 14;
export const OFF_CHAIN: i32 = 16;
export const OFF_PERFECTS: i32 = 18;
export const OFF_SONG: i32 = 20;
export const SEND_INTERVAL_MS: f32 = 100;
export const HELLO_INTERVAL_MS: f32 = 1000;
export const MAX_SCORE: i32 = 99999999;

// Dancer poses.
export const POSE_IDLE: i32 = 0;
export const POSE_SLUMP: i32 = 7;
export const POSE_FINISH: i32 = 8;
export const POSE_COUNT: i32 = 9;

// Layout (1280 x 720).
export const SCREEN_W: f32 = 1280;
export const SCREEN_H: f32 = 720;
export const FLOOR_Y: f32 = 488;
export const ARROW_Y: f32 = 576;
export const ARROW_SIZE: f32 = 54;
export const ARROW_GAP: f32 = 62;
export const BAR_X: f32 = 290;
export const BAR_Y: f32 = 640;
export const BAR_W: f32 = 700;
export const BAR_H: f32 = 28;

export const PLAYER_COLORS: StaticArray<i32> = [0xff4fd8, 0x4fd2ff, 0xffd84f, 0x7dff6a, 0xff8a4f, 0xb48cff];
