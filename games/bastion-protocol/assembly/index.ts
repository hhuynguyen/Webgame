// Bastion Protocol: co-op fixed-path tower defense (1-4 players, host-clocked lockstep, ABI v1).
import { MAX_PLAYERS } from "./data";
import { cellAt } from "./map";
import { fxClear } from "./fx";
import { setName, setProgress, progress } from "./names";
import { hostSelect, hostStart, localCommand, mode, netInit, netMessage, netUpdate, selectedChapter, chapterUnlocked } from "./net";
import { applyCommand, core3, enemyCount, gold, phase, simHash, simStart, simTick, wave, tAlive, T_CAP } from "./sim";
import { viewInput, viewPointer, viewRender, viewReset, viewUpdate } from "./view";

const INBOX_SIZE: i32 = 1024;
const INBOX: usize = memory.data(1024);

export function game_init(local: i32, count: i32, seed: i32): void {
  netInit(local, max(1, min(MAX_PLAYERS, count)));
  viewReset();
  fxClear();
  if (seed == 0x7fffffff) return; // never true; keeps the signature in use
}

export function game_player_name(index: i32, len: i32): void {
  setName(index, INBOX, min(len, INBOX_SIZE));
}

export function game_player_progress(index: i32, value: i32): void {
  setProgress(index, value);
}

export function game_input(mask: i32): void {
  viewInput(mask);
}

export function game_pointer(x: f32, y: f32, buttons: i32): void {
  viewPointer(x, y, buttons);
}

export function game_update(dt: f32): void {
  netUpdate(dt);
  viewUpdate(dt);
}

export function game_render(): void {
  viewRender();
}

export function game_on_message(from: i32, len: i32): void {
  if (len <= 0 || len > INBOX_SIZE) return;
  netMessage(from, INBOX, len);
}

export function game_on_packet(from: i32, len: i32): void {
  game_on_message(from, len);
}

export function net_buffer_ptr(): usize {
  return INBOX;
}

export function net_buffer_size(): i32 {
  return INBOX_SIZE;
}

// ---------- Test hooks (test.mjs) ----------
export function debug_sim_start(players: i32, chapter: i32): void {
  simStart(players, chapter);
}
export function debug_cmd(player: i32, cmd: i32, a: i32, b: i32, c: i32): void {
  applyCommand(player, cmd, a, b, c);
}
export function debug_tick(n: i32): void {
  for (let i = 0; i < n; i++) simTick();
}
export function debug_hash(): i32 {
  return simHash();
}
export function debug_wave(): i32 {
  return wave;
}
export function debug_phase(): i32 {
  return phase;
}
export function debug_gold(p: i32): i32 {
  return gold[p];
}
export function debug_core3(): i32 {
  return core3;
}
export function debug_enemies(): i32 {
  return enemyCount;
}
export function debug_towers(): i32 {
  let n = 0;
  for (let i = 0; i < T_CAP; i++) if (tAlive[i]) n++;
  return n;
}
export function debug_progress(p: i32): i32 {
  return progress[p];
}
export function debug_mode(): i32 {
  return mode;
}
export function debug_selected_chapter(): i32 {
  return selectedChapter;
}
export function debug_unlocked(ch: i32): i32 {
  return chapterUnlocked(ch) ? 1 : 0;
}
export function debug_host_select(ch: i32): void {
  hostSelect(ch);
}
export function debug_host_start(): void {
  hostStart();
}
export function debug_local_cmd(cmd: i32, a: i32, b: i32, c: i32): void {
  localCommand(cmd, a, b, c);
}
export function debug_cell(c: i32, r: i32): i32 {
  return <i32>cellAt(c, r);
}
