// Audition Rhythm plugin (ABI v1): 4-arrow + Space rhythm dancing, Solo with bots or 1-6 players P2P.
import {
  CHART_LEN, CHART_LEVEL, arrowDir, arrowRev, expectedKey, generateChart,
} from "./chart";
import { fxUpdate } from "./fx";
import { hostStart, netHandle, netInbox, netInit, netRejected, netUpdate } from "./net";
import { FINISH_MEASURE, MEASURES, NAME_CAP, NET_BUFFER_SIZE } from "./shared";
import {
  COUNTS, P_CHAIN, P_COMBO, P_FINISHED, P_JUDGE, P_MAX_COMBO, P_PERFECTS, P_SCORE, activeLevel,
  botJudgeFor, debugSetResultMs, debugSetTime, getActive, getBots, getCycleMs, getInputPos,
  getPhase, getRound, getSong, getSongMs, judgeForOffset, scoreFor, setName, slotCount, stateInit,
  stateKeys, stateUpdate, targetMs,
} from "./state";
import { viewInit, viewMenu, viewPointer, viewRenderCount, viewRender, viewUpdate } from "./view";

export function game_init(localIndex: i32, playerCount: i32, seed: i32): void {
  stateInit(localIndex, playerCount, seed);
  netInit();
  viewInit();
}

export function game_input(mask: i32): void {
  viewMenu(stateKeys(mask));
}

export function game_pointer(x: f32, y: f32, buttons: i32): void {
  viewPointer(x, y, buttons);
}

export function game_update(dtMs: f32): void {
  const dt = dtMs < 0 ? <f32>0 : dtMs > 100 ? <f32>100 : dtMs;
  stateUpdate(dt);
  netUpdate(dt);
  fxUpdate(dt);
  viewUpdate(dt);
}

export function game_render(): void {
  viewRender();
}

export function game_on_packet(fromIndex: i32, len: i32): void {
  netHandle(fromIndex, len);
}

export function game_on_message(fromIndex: i32, len: i32): void {
  netHandle(fromIndex, len);
}

export function game_player_name(index: i32, len: i32): void {
  if (len <= 0 || len > NET_BUFFER_SIZE) return;
  setName(index, netInbox(), min(len, NAME_CAP));
}

export function net_buffer_ptr(): usize {
  return netInbox();
}

export function net_buffer_size(): i32 {
  return NET_BUFFER_SIZE;
}

// ---- headless test hooks -------------------------------------------------------------------
export function debug_gen_chart(seed: i32, round: i32, song: i32): void { generateChart(seed, round, song); }
export function debug_measures(): i32 { return MEASURES; }
export function debug_finish_measure(): i32 { return FINISH_MEASURE; }
export function debug_chart_len(m: i32): i32 { return m >= 0 && m < MEASURES ? CHART_LEN[m] : -1; }
export function debug_chart_level(m: i32): i32 { return m >= 0 && m < MEASURES ? CHART_LEVEL[m] : -1; }
export function debug_chart_dir(m: i32, i: i32): i32 { return arrowDir(m, i); }
export function debug_chart_rev(m: i32, i: i32): i32 { return arrowRev(m, i) ? 1 : 0; }
export function debug_expected_key(m: i32, i: i32): i32 { return expectedKey(m, i); }
export function debug_judge_for_offset(ms: f64): i32 { return judgeForOffset(ms); }
export function debug_score_for(judge: i32, level: i32, chain: i32, finish: i32): i32 {
  return scoreFor(judge, level, chain, finish != 0);
}
export function debug_bot_judge(slot: i32, m: i32): i32 { return botJudgeFor(slot, m); }
export function debug_host_start(): void { hostStart(); }
export function debug_set_time(ms: f64): void { debugSetTime(ms); }
export function debug_set_result_ms(ms: f32): void { debugSetResultMs(ms); }
export function debug_target_ms(m: i32): f64 { return targetMs(m); }
export function debug_cycle_ms(): f64 { return getCycleMs(); }
export function debug_song_ms(): f64 { return getSongMs(); }
export function debug_phase(): i32 { return getPhase(); }
export function debug_round(): i32 { return getRound(); }
export function debug_song(): i32 { return getSong(); }
export function debug_bots(): i32 { return getBots(); }
export function debug_slots(): i32 { return slotCount(); }
export function debug_active(): i32 { return getActive(); }
export function debug_active_level(): i32 { return activeLevel(); }
export function debug_input_pos(): i32 { return getInputPos(); }
export function debug_score(slot: i32): i32 { return slot >= 0 && slot < 6 ? P_SCORE[slot] : -1; }
export function debug_combo(slot: i32): i32 { return slot >= 0 && slot < 6 ? P_COMBO[slot] : -1; }
export function debug_max_combo(slot: i32): i32 { return slot >= 0 && slot < 6 ? P_MAX_COMBO[slot] : -1; }
export function debug_chain(slot: i32): i32 { return slot >= 0 && slot < 6 ? P_CHAIN[slot] : -1; }
export function debug_perfects(slot: i32): i32 { return slot >= 0 && slot < 6 ? P_PERFECTS[slot] : -1; }
export function debug_last_judge(slot: i32): i32 { return slot >= 0 && slot < 6 ? P_JUDGE[slot] : -1; }
export function debug_finished(slot: i32): i32 { return slot >= 0 && slot < 6 ? P_FINISHED[slot] : -1; }
export function debug_count(judge: i32): i32 { return judge >= 0 && judge < 6 ? COUNTS[judge] : -1; }
export function debug_net_rejected(): i32 { return netRejected(); }
export function debug_render_count(): i32 { return viewRenderCount(); }
