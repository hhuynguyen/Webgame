// Mật Lệnh Hoàng Cung: an original hidden-role court game for 1-8 players (5-8 seats, bots fill).
// WebGame Hub ABI v1, network model A: Seat 0 is the authoritative dealer; every seat runs the view.
import {
  dbgAllBots, dbgBots, dbgCensor, dbgChancellor, dbgCheckTarget, dbgHistRes, dbgMark, dbgMatch,
  dbgPhase, dbgPhaseId, dbgRejects, dbgRole, dbgRound, dbgSealed, dbgSeats, dbgSetChancellor,
  dbgSetRoles, dbgTeam, dbgTeamSize, dbgVoted, dbgWinner, dbgWins, dealerHandle, dealerInit,
  dealerLocalPtr, dealerStep, dealerTakeLocal,
} from "./dealer";
import { fxSeed } from "./fx";
import { netSendReliable } from "./host";
import { setName } from "./names";
import { MAX_SEATS, MAX_STEPS, MSG_STATE, NET_BUF_SIZE, STATE_LEN, STEP_MS } from "./shared";
import {
  viewDbgByte, viewDbgCursor, viewDbgDiff, viewDbgGotState, viewDbgPress, viewDbgSel,
  viewDbgSetCursor, viewDbgSetSel, viewInit, viewKeys, viewOnState, viewOutClear, viewOutCount,
  viewOutLen, viewOutPtr, viewPointer, viewRender, viewStep, viewWantsExit,
} from "./view";

const INBOX: usize = memory.data(1024);

let localIndex: i32 = 0;
let playerCount: i32 = 1;
let isDealer: bool = false;
let acc: f32 = 0.0;

/** Delivers the dealer's pending Seat 0 state to the local view (self-messages never travel). */
function flushLocal(): void {
  if (isDealer && dealerTakeLocal()) viewOnState(dealerLocalPtr(), STATE_LEN);
}

/** Sends the view's queued actions: Seat 0 calls its own dealer directly. */
function drainOutbox(): void {
  const n = viewOutCount();
  for (let i = 0; i < n; i++) {
    const p = viewOutPtr(i);
    const len = viewOutLen(i);
    if (isDealer) {
      dealerHandle(0, p, len);
      flushLocal();
    } else {
      netSendReliable(0, p, len);
    }
  }
  viewOutClear();
}

export function game_init(local: i32, count: i32, seed: i32): void {
  playerCount = count < 1 ? 1 : (count > MAX_SEATS ? MAX_SEATS : count);
  localIndex = local < 0 ? 0 : (local >= playerCount ? playerCount - 1 : local);
  isDealer = localIndex == 0;
  acc = <f32>0.0;
  fxSeed(seed ^ (localIndex * 0x45d9f3b));
  viewInit(localIndex, playerCount);
  if (isDealer) {
    dealerInit(playerCount, seed);
    flushLocal();
  }
}

export function game_player_name(index: i32, len: i32): void {
  setName(index, INBOX, len > NET_BUF_SIZE ? NET_BUF_SIZE : len);
}

export function game_input(mask: i32): void {
  viewKeys(mask);
  drainOutbox();
}

export function game_pointer(x: f32, y: f32, buttons: i32): void {
  viewPointer(x, y, buttons);
  drainOutbox();
}

export function game_update(dtMs: f32): void {
  let dt = dtMs;
  if (!(dt > <f32>0.0)) dt = <f32>0.0;
  if (dt > <f32>100.0) dt = <f32>100.0;
  acc += dt;
  let steps = 0;
  while (acc >= STEP_MS && steps < MAX_STEPS) {
    acc -= STEP_MS;
    steps++;
    if (isDealer) {
      dealerStep(STEP_MS);
      flushLocal();
    }
    viewStep(STEP_MS);
    drainOutbox();
  }
  if (steps == MAX_STEPS && acc > STEP_MS) acc = <f32>0.0; // drop backlog: no spiral of death
}

export function game_render(): void {
  viewRender();
}

export function game_on_message(fromIndex: i32, len: i32): void {
  if (len <= 0 || len > NET_BUF_SIZE) return;
  if (fromIndex < 0 || fromIndex >= playerCount || fromIndex == localIndex) return;
  if (isDealer) {
    dealerHandle(fromIndex, INBOX, len);
    flushLocal();
  } else if (fromIndex == 0 && <i32>load<u8>(INBOX) == MSG_STATE) {
    viewOnState(INBOX, len);
  }
}

/** Unreliable packets are not used by this game; treat them like messages. */
export function game_on_packet(fromIndex: i32, len: i32): void {
  game_on_message(fromIndex, len);
}

export function net_buffer_ptr(): usize {
  return INBOX;
}

export function net_buffer_size(): i32 {
  return NET_BUF_SIZE;
}

export function game_should_exit(): i32 {
  return viewWantsExit() ? 1 : 0;
}

// ---------- Debug hooks for test.mjs (no default parameters) ----------
export function debug_phase(): i32 { return dbgPhase(); }
export function debug_phase_id(): i32 { return dbgPhaseId(); }
export function debug_round(): i32 { return dbgRound(); }
export function debug_wins(side: i32): i32 { return dbgWins(side); }
export function debug_rejects(): i32 { return dbgRejects(); }
export function debug_chancellor(): i32 { return dbgChancellor(); }
export function debug_team(): i32 { return dbgTeam(); }
export function debug_team_size(): i32 { return dbgTeamSize(); }
export function debug_seats(): i32 { return dbgSeats(); }
export function debug_role(seat: i32): i32 { return dbgRole(seat); }
export function debug_censor(): i32 { return dbgCensor(); }
export function debug_winner(): i32 { return dbgWinner(); }
export function debug_bots(): i32 { return dbgBots(); }
export function debug_match(): i32 { return dbgMatch(); }
export function debug_voted(): i32 { return dbgVoted(); }
export function debug_sealed(): i32 { return dbgSealed(); }
export function debug_hist_res(r: i32): i32 { return dbgHistRes(r); }
export function debug_mark(seat: i32): i32 { return dbgMark(seat); }
export function debug_check_target(): i32 { return dbgCheckTarget(); }
export function debug_set_roles(traitorMask: i32, censor: i32): void { dbgSetRoles(traitorMask, censor); flushLocal(); }
export function debug_set_chancellor(seat: i32): void { dbgSetChancellor(seat); flushLocal(); }
export function debug_all_bots(on: i32): void { dbgAllBots(on); }
export function debug_view_got_state(): i32 { return viewDbgGotState() ? 1 : 0; }
export function debug_view_byte(off: i32): i32 { return viewDbgByte(off); }
export function debug_view_cursor(): i32 { return viewDbgCursor(); }
export function debug_view_set_cursor(s: i32): void { viewDbgSetCursor(s); }
export function debug_view_sel(): i32 { return viewDbgSel(); }
export function debug_view_set_sel(m: i32): void { viewDbgSetSel(m); }
export function debug_view_diff(): i32 { return viewDbgDiff(); }
export function debug_view_press(id: i32): void { viewDbgPress(id); drainOutbox(); }
