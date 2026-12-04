// Tiến Lên Miền Nam: 52-card Vietnamese card game (2-4 players P2P or Solo vs 3 Bots, ABI v1).
import {
  dealerDebugSetHand, dealerDebugSetTurn, dealerDebugSkipShuffle, dealerDebugTimer, dealerHandle, dealerInit, dealerUpdate,
} from "./dealer";
import { fxSeed } from "./fx";
import { setName } from "./names";
import { canBeat, checkToiTrang, evalCombo, evalHigh, evalLen, isChop, chopPoints, calcThoiPenalty } from "./rules";
import { HAND_MAX, MAX_PLAYERS, MSG_STATE } from "./shared";
import {
  viewDebugCardX, viewDebugCardY, viewDebugClick, viewDebugCount, viewDebugHandLen, viewDebugHasState,
  viewDebugMustCard, viewDebugMyCard, viewDebugPassButton, viewDebugPassed, viewDebugPhase,
  viewDebugPlayButton, viewDebugScore, viewDebugSelect, viewDebugTableLen, viewDebugTurn, viewDebugWinner,
  viewInit, viewInput, viewOnState, viewPointer, viewRender, viewUpdate,
} from "./view";

const INBOX_SIZE: i32 = 256;
const INBOX: usize = memory.data(256);

let localIndex: i32 = 0;
let isDealer: bool = false;

export function game_init(local: i32, count: i32, seed: i32): void {
  localIndex = local;
  isDealer = local == 0;
  const players = max(1, min(MAX_PLAYERS, count));
  fxSeed(seed ^ (local * 0x45d9f3b));
  viewInit(local, players);
  if (isDealer) {
    dealerInit(players, local);
    dealerUpdate(0);
  }
}

export function game_player_name(index: i32, len: i32): void {
  setName(index, INBOX, min(len, INBOX_SIZE));
}

export function game_input(mask: i32): void {
  viewInput(mask);
}

export function game_pointer(x: f32, y: f32, buttons: i32): void {
  viewPointer(x, y, buttons);
}

export function game_update(dt: f32): void {
  if (isDealer) dealerUpdate(dt);
  viewUpdate(dt);
}

export function game_render(): void {
  viewRender();
}

export function game_on_message(from: i32, len: i32): void {
  if (len <= 0 || len > INBOX_SIZE) return;
  if (isDealer) {
    dealerHandle(from, INBOX, len);
  } else if (from == 0 && <i32>load<u8>(INBOX) == MSG_STATE) {
    viewOnState(INBOX, len);
  }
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

// ---------- Test hooks (for test.mjs) ----------
const DBG_CARDS = new StaticArray<u8>(HAND_MAX);

export function debug_eval(len: i32): i32 {
  const n = min(len, HAND_MAX);
  for (let i = 0; i < n; i++) DBG_CARDS[i] = load<u8>(INBOX + <usize>i);
  return evalCombo(DBG_CARDS, n);
}

export function debug_eval_high(): i32 { return evalHigh; }
export function debug_eval_len(): i32 { return evalLen; }

export function debug_can_beat(pt: i32, pl: i32, ph: i32, nt: i32, nl: i32, nh: i32): bool {
  return canBeat(pt, pl, ph, nt, nl, nh);
}

export function debug_skip_shuffle(): void { if (isDealer) dealerDebugSkipShuffle(); }
export function debug_set_hand(seat: i32, len: i32): void { if (isDealer) dealerDebugSetHand(seat, INBOX, len); }
/** Gives `seat` a free lead; `mustCard` >= 0 makes it the first-game opening (-1 = none). */
export function debug_set_turn(seat: i32, mustCard: i32): void { if (isDealer) dealerDebugSetTurn(seat, mustCard); }
export function debug_timer(): i32 { return dealerDebugTimer(); }
export function debug_phase(): i32 { return viewDebugPhase(); }
export function debug_turn(): i32 { return viewDebugTurn(); }
export function debug_hand_len(): i32 { return viewDebugHandLen(); }
export function debug_score(s: i32): i32 { return viewDebugScore(s); }
export function debug_has_state(): bool { return viewDebugHasState(); }
export function debug_count(s: i32): i32 { return viewDebugCount(s); }
export function debug_table_len(): i32 { return viewDebugTableLen(); }
export function debug_my_card(i: i32): i32 { return viewDebugMyCard(i); }
export function debug_must_card(): i32 { return viewDebugMustCard(); }
export function debug_passed(s: i32): i32 { return viewDebugPassed(s); }
export function debug_winner(): i32 { return viewDebugWinner(); }
export function debug_select(card: i32): bool { return viewDebugSelect(card); }
export function debug_click(x: f32, y: f32): void { viewDebugClick(x, y); }
export function debug_play_button(): void { viewDebugPlayButton(); }
export function debug_pass_button(): void { viewDebugPassButton(); }
export function debug_card_x(i: i32): f32 { return viewDebugCardX(i); }
export function debug_card_y(i: i32): f32 { return viewDebugCardY(i); }
export function debug_is_chop(pt: i32, pl: i32, ph: i32, nt: i32, nl: i32): bool { return isChop(pt, pl, ph, nt, nl); }
export function debug_chop_points(pt: i32, pl: i32, ph: i32): i32 { return chopPoints(pt, pl, ph); }

/** Tới Trắng kind for the `len` cards in the net buffer. */
export function debug_toi_trang(len: i32, firstRound: bool): i32 {
  const n = min(len, HAND_MAX);
  for (let i = 0; i < n; i++) DBG_CARDS[i] = load<u8>(INBOX + <usize>i);
  return checkToiTrang(DBG_CARDS, n, firstRound);
}

/** Thối penalty for the `len` cards in the net buffer. */
export function debug_thoi(len: i32): i32 {
  const n = min(len, HAND_MAX);
  for (let i = 0; i < n; i++) DBG_CARDS[i] = load<u8>(INBOX + <usize>i);
  return calcThoiPenalty(DBG_CARDS, n);
}
