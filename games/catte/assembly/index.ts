// Catte (Sắc Tê): 6-card Vietnamese trick game, 2-6 players P2P or solo vs 3 bots (ABI v1).
// This entry point owns the seat-0 loopback: the dealer and the local view never import each
// other; their messages go through bus.ts and are delivered here.
import {
  busHasIntent, busHasState, busIntentLen, busIntentPtr, busPopIntent, busPopState, busReset,
  busStateLen, busStatePtr,
} from "./bus";
import {
  dealerDebugHandCard, dealerDebugSetFast, dealerDebugSetHand, dealerDebugSetLead, dealerDebugSkipShuffle,
  dealerDebugTimer, dealerHandle, dealerInit, dealerUpdate,
} from "./dealer";
import { fxSeed } from "./fx";
import { setName } from "./names";
import { beats, cardRank, trangKind, trangScore } from "./rules";
import { HAND_SIZE, INBOX_SIZE, MAX_PLAYERS, MSG_STATE } from "./shared";
import {
  viewDebugAcePen, viewDebugButtonX, viewDebugButtonY, viewDebugCardX, viewDebugCardY, viewDebugCount,
  viewDebugDelta, viewDebugFlags, viewDebugFoldButton, viewDebugHandLen, viewDebugHasState, viewDebugHighCard,
  viewDebugHighSeat, viewDebugLeader, viewDebugMyCard, viewDebugPhase, viewDebugPlayButton, viewDebugReveal,
  viewDebugRound, viewDebugScore, viewDebugSeatCount, viewDebugSelect, viewDebugTimer, viewDebugTrangKind,
  viewDebugTrick, viewDebugTurn, viewDebugUpHist, viewDebugWinKind, viewDebugWinner, viewInit, viewInput,
  viewOnState, viewPointer, viewRender, viewUpdate,
} from "./view";

const INBOX: usize = memory.data(512);
const DBG = new StaticArray<u8>(HAND_SIZE);

let isDealer: bool = false;

/** Delivers seat 0's loopback traffic: view intents to the dealer, dealer states to the view. */
function flushLoopback(): void {
  if (!isDealer) return;
  let guard = 0;
  while ((busHasIntent() || busHasState()) && guard < 256) {
    guard++;
    if (busHasIntent()) {
      dealerHandle(0, busIntentPtr(), busIntentLen());
      busPopIntent();
      continue;
    }
    viewOnState(busStatePtr(), busStateLen());
    busPopState();
  }
}

export function game_init(local: i32, count: i32, seed: i32): void {
  isDealer = local == 0;
  const players = max(1, min(MAX_PLAYERS, count));
  busReset();
  fxSeed(seed ^ (local * 0x45d9f3b));
  viewInit(local, players);
  if (isDealer) dealerInit(players);
  flushLoopback();
}

export function game_player_name(index: i32, len: i32): void {
  setName(index, INBOX, min(len, INBOX_SIZE));
}

export function game_input(mask: i32): void {
  viewInput(mask);
  flushLoopback();
}

export function game_pointer(x: f32, y: f32, buttons: i32): void {
  viewPointer(x, y, buttons);
  flushLoopback();
}

export function game_update(dtMs: f32): void {
  const dt = Mathf.min(100, Mathf.max(0, dtMs));
  if (isDealer) dealerUpdate(dt);
  flushLoopback();
  viewUpdate(dt);
  flushLoopback();
}

export function game_render(): void {
  viewRender();
}

export function game_on_message(fromIndex: i32, len: i32): void {
  if (len <= 0 || len > INBOX_SIZE) return;
  if (isDealer) {
    if (fromIndex != 0) dealerHandle(fromIndex, INBOX, len);
  } else if (fromIndex == 0 && <i32>load<u8>(INBOX) == MSG_STATE) {
    viewOnState(INBOX, len);
  }
  flushLoopback();
}

export function game_on_packet(fromIndex: i32, len: i32): void {
  game_on_message(fromIndex, len);
}

export function net_buffer_ptr(): usize {
  return INBOX;
}

export function net_buffer_size(): i32 {
  return INBOX_SIZE;
}

// ---------- Test hooks (test.mjs) ----------

function loadDbg(len: i32): i32 {
  const n = min(len, HAND_SIZE);
  for (let i = 0; i < n; i++) DBG[i] = load<u8>(INBOX + <usize>i);
  return n;
}

export function debug_beats(card: i32, high: i32): bool { return beats(card, high); }
export function debug_rank(card: i32): i32 { return cardRank(card); }
/** Thắng Trắng score of the cards in the net buffer. */
export function debug_trang_score(len: i32): i32 { return trangScore(DBG, 0, loadDbg(len)); }
export function debug_trang_kind(len: i32): i32 { return trangKind(trangScore(DBG, 0, loadDbg(len))); }

export function debug_set_fast(on: bool): void { if (isDealer) dealerDebugSetFast(on); }
export function debug_skip_shuffle(): void { if (isDealer) dealerDebugSkipShuffle(); flushLoopback(); }
export function debug_set_hand(seat: i32, len: i32): void {
  if (isDealer) dealerDebugSetHand(seat, INBOX, min(len, HAND_SIZE));
  flushLoopback();
}
export function debug_set_lead(seat: i32): void { if (isDealer) dealerDebugSetLead(seat); flushLoopback(); }
export function debug_dealer_timer(): i32 { return dealerDebugTimer(); }
export function debug_dealer_card(seat: i32, i: i32): i32 { return isDealer ? dealerDebugHandCard(seat, i) : -1; }

export function debug_phase(): i32 { return viewDebugPhase(); }
export function debug_round(): i32 { return viewDebugRound(); }
export function debug_turn(): i32 { return viewDebugTurn(); }
export function debug_leader(): i32 { return viewDebugLeader(); }
export function debug_high_card(): i32 { return viewDebugHighCard(); }
export function debug_high_seat(): i32 { return viewDebugHighSeat(); }
export function debug_winner(): i32 { return viewDebugWinner(); }
export function debug_win_kind(): i32 { return viewDebugWinKind(); }
export function debug_trang(): i32 { return viewDebugTrangKind(); }
export function debug_seat_count(): i32 { return viewDebugSeatCount(); }
export function debug_has_state(): bool { return viewDebugHasState(); }
export function debug_hand_len(): i32 { return viewDebugHandLen(); }
export function debug_my_card(i: i32): i32 { return viewDebugMyCard(i); }
export function debug_count(s: i32): i32 { return viewDebugCount(s); }
export function debug_flags(s: i32): i32 { return viewDebugFlags(s); }
export function debug_trick(s: i32): i32 { return viewDebugTrick(s); }
export function debug_score(s: i32): i32 { return viewDebugScore(s); }
export function debug_delta(s: i32): i32 { return viewDebugDelta(s); }
export function debug_ace_pen(s: i32): i32 { return viewDebugAcePen(s); }
export function debug_reveal(s: i32): i32 { return viewDebugReveal(s); }
export function debug_up_hist(s: i32, r: i32): i32 { return viewDebugUpHist(s, r); }
export function debug_timer(): i32 { return viewDebugTimer(); }
export function debug_select(card: i32): bool { return viewDebugSelect(card); }
export function debug_play_button(): void { viewDebugPlayButton(); flushLoopback(); }
export function debug_fold_button(): void { viewDebugFoldButton(); flushLoopback(); }
export function debug_card_x(i: i32): f32 { return viewDebugCardX(i); }
export function debug_card_y(i: i32): f32 { return viewDebugCardY(i); }
/** Button centers: 0 = Đánh bài, 1 = Úp bài, 2 = Chơi ván mới. */
export function debug_button_x(id: i32): f32 { return viewDebugButtonX(id); }
export function debug_button_y(id: i32): f32 { return viewDebugButtonY(id); }
