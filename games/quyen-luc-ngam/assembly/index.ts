// Quyền Lực Ngầm: a bluffing card game for 2-6 players (ABI v1 + reliable messages).
// Player 0 is the dealer and runs the rules; everyone else only renders and sends intents.
import {
  dealerDebugAlive, dealerDebugCoins, dealerDebugDeck, dealerDebugDeckRole, dealerDebugLoser, dealerDebugClaimant,
  dealerDebugPhase, dealerDebugRevealed, dealerDebugRole, dealerDebugSeq, dealerDebugSetCoins,
  dealerDebugSetHand, dealerDebugSetTurn, dealerDebugTurn, dealerDebugWinner, dealerHandle,
  dealerInit, dealerUpdate,
} from "./dealer";
import { fxSeed } from "./fx";
import { setName } from "./names";
import { MAX_PLAYERS, MSG_STATE } from "./shared";
import {
  viewDebugClick, viewDebugCoins, viewDebugNextVariant, viewDebugSetVariant, viewDebugStart, viewDebugLogCount, viewDebugPhase, viewDebugPool, viewDebugRole,
  viewDebugShown, viewInit, viewOnState, viewPointer, viewRender, viewUpdate,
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
  // Mouse only: everything happens through game_pointer.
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

/** Unreliable packets are not used; treat them like messages for hosts without the channel. */
export function game_on_packet(from: i32, len: i32): void {
  game_on_message(from, len);
}

export function net_buffer_ptr(): usize {
  return INBOX;
}

export function net_buffer_size(): i32 {
  return INBOX_SIZE;
}

// ---------- test hooks (used by test.mjs) ----------
export function debug_set_hand(p: i32, r0: i32, r1: i32): void { dealerDebugSetHand(p, r0, r1); }
export function debug_set_coins(p: i32, n: i32): void { dealerDebugSetCoins(p, n); }
export function debug_set_turn(p: i32): void { dealerDebugSetTurn(p); }
export function debug_coins(p: i32): i32 { return dealerDebugCoins(p); }
export function debug_role(p: i32, c: i32): i32 { return dealerDebugRole(p, c); }
export function debug_revealed(p: i32, c: i32): bool { return dealerDebugRevealed(p, c); }
export function debug_alive(p: i32): bool { return dealerDebugAlive(p); }
export function debug_phase(): i32 { return dealerDebugPhase(); }
export function debug_seq(): i32 { return dealerDebugSeq(); }
export function debug_turn(): i32 { return dealerDebugTurn(); }
export function debug_deck(): i32 { return dealerDebugDeck(); }
export function debug_deck_role(i: i32): i32 { return dealerDebugDeckRole(i); }
export function debug_winner(): i32 { return dealerDebugWinner(); }
export function debug_loser(): i32 { return dealerDebugLoser(); }
export function debug_claimant(): i32 { return dealerDebugClaimant(); }
export function debug_view_phase(): i32 { return viewDebugPhase(); }
export function debug_view_role(p: i32, c: i32): i32 { return viewDebugRole(p, c); }
export function debug_view_coins(p: i32): i32 { return viewDebugCoins(p); }
export function debug_view_pool(i: i32): i32 { return viewDebugPool(i); }
export function debug_view_shown(): i32 { return viewDebugShown(); }
export function debug_view_log(): i32 { return viewDebugLogCount(); }
export function debug_click(x: f32, y: f32): void { viewDebugClick(x, y); }
export function debug_view_next_variant(): i32 { return viewDebugNextVariant(); }
export function debug_set_variant(v: i32): void { viewDebugSetVariant(v); }
export function debug_start(): void { viewDebugStart(); }
