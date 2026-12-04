// Texas Hold'em plugin (ABI v1): 2-6 players P2P or Solo vs five bots.
import {
  dealerDebugAct, dealerDebugContribution, dealerDebugPhase, dealerDebugPot, dealerDebugRequiredEquity,
  dealerDebugSetBoard, dealerDebugSetStack, dealerDebugShouldFoldBot, dealerDebugShouldReRaiseBot,
  dealerDebugShouldValueBet, dealerDebugStack, dealerDebugTimer, dealerDebugTurn, dealerHandle,
  dealerInit, dealerUpdate,
} from "./dealer";
import { setName } from "./names";
import { estimateEquity, evaluateBest } from "./rules";
import { viewDebugEquity, viewDebugHole, viewDebugPhase, viewDebugTurn, viewInit, viewInput, viewOnState, viewPointer, viewRender, viewShouldExit, viewUpdate } from "./view";
import { BOARD_CARDS, DECK_SIZE, MSG_STATE, STATE_LEN } from "./shared";

const INBOX_SIZE: i32 = 256;
const INBOX: usize = memory.data(INBOX_SIZE);
const TEST_CARDS = new StaticArray<u8>(7);
const TEST_BOARD = new StaticArray<u8>(BOARD_CARDS);

let localIndex: i32 = 0;
let isDealer: bool = false;
let matchSeed: i32 = 1;

export function game_init(local: i32, count: i32, seed: i32): void {
  localIndex = local;
  isDealer = local == 0;
  matchSeed = seed == 0 ? 1 : seed;
  const players = max(1, min(6, count));
  viewInit(local, players);
  if (isDealer) dealerInit(players, local, matchSeed);
}

export function game_player_name(index: i32, len: i32): void {
  setName(index, INBOX, min(len, INBOX_SIZE));
}

export function game_input(mask: i32): void { viewInput(mask); }
export function game_pointer(x: f32, y: f32, buttons: i32): void { viewPointer(x, y, buttons); }
export function game_update(dt: f32): void {
  if (isDealer) dealerUpdate(dt);
  viewUpdate(dt);
}
export function game_render(): void { viewRender(); }
export function game_should_exit(): bool { return viewShouldExit(); }

export function game_on_message(from: i32, len: i32): void {
  if (len <= 0 || len > INBOX_SIZE) return;
  if (isDealer) dealerHandle(from, INBOX, len);
  else if (from == 0 && <i32>load<u8>(INBOX) == MSG_STATE && len >= STATE_LEN) viewOnState(INBOX, len);
}

export function game_on_packet(from: i32, len: i32): void { game_on_message(from, len); }
export function net_buffer_ptr(): usize { return INBOX; }
export function net_buffer_size(): i32 { return INBOX_SIZE; }

// Headless test hooks.
export function debug_eval(len: i32): i32 {
  const n = min(max(len, 0), 7);
  for (let i = 0; i < n; i++) TEST_CARDS[i] = load<u8>(INBOX + <usize>i);
  return evaluateBest(TEST_CARDS, n);
}
export function debug_equity(hole0: i32, hole1: i32, boardLen: i32, opponents: i32, seed: i32): i32 {
  const n = min(max(boardLen, 0), BOARD_CARDS);
  for (let i = 0; i < n; i++) TEST_BOARD[i] = load<u8>(INBOX + <usize>i);
  return estimateEquity(hole0, hole1, TEST_BOARD, n, opponents, seed, 160);
}
export function debug_set_board(): void {
  dealerDebugSetBoard(
    <i32>load<u8>(INBOX, 0), <i32>load<u8>(INBOX, 1), <i32>load<u8>(INBOX, 2),
    <i32>load<u8>(INBOX, 3), <i32>load<u8>(INBOX, 4),
  );
}
export function debug_act(seat: i32, action: i32, amount: i32): void { dealerDebugAct(seat, action, amount); }
export function debug_phase(): i32 { return dealerDebugPhase(); }
export function debug_turn(): i32 { return dealerDebugTurn(); }
export function debug_timer(): i32 { return dealerDebugTimer(); }
export function debug_stack(seat: i32): i32 { return dealerDebugStack(seat); }
export function debug_set_stack(seat: i32, amount: i32): void { dealerDebugSetStack(seat, amount); }
export function debug_pot(): i32 { return dealerDebugPot(); }
export function debug_contribution(seat: i32): i32 { return dealerDebugContribution(seat); }
export function debug_required_equity(pot: i32, callAmount: i32): i32 {
  return dealerDebugRequiredEquity(pot, callAmount);
}
export function debug_should_fold_bot(equity: i32, pot: i32, owing: i32, stack: i32): bool {
  return dealerDebugShouldFoldBot(equity, pot, owing, stack);
}
export function debug_should_reraise_bot(
  equity: i32, pot: i32, owing: i32, stack: i32,
  current: i32, streetBet: i32, raiseFloor: i32,
): bool {
  return dealerDebugShouldReRaiseBot(equity, pot, owing, stack, current, streetBet, raiseFloor);
}
export function debug_should_value_bet(equity: i32, opponents: i32, latePosition: bool): bool {
  return dealerDebugShouldValueBet(equity, opponents, latePosition);
}
export function debug_view_phase(): i32 { return viewDebugPhase(); }
export function debug_view_turn(): i32 { return viewDebugTurn(); }
export function debug_view_equity(): i32 { return viewDebugEquity(); }
export function debug_view_hole(seat: i32, index: i32): i32 { return viewDebugHole(seat, index); }
