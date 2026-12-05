// Thương Hội Đá Quý: gem-trading engine-building card game, 2-4 players P2P or solo vs 3 bots
// (ABI v1). This entry point owns the seat-0 loopback: the dealer and the local view never
// import each other; their messages go through bus.ts and are delivered here.
import {
  busHasIntent, busHasState, busIntentLen, busIntentPtr, busPopIntent, busPopState, busPushIntent, busReset,
  busStateLen, busStatePtr,
} from "./bus";
import { cardColor, cardCost, cardPts, cardsInit, cardTier, patronReq } from "./cards";
import {
  dealerDebugBotIntent, dealerDebugBotLen, dealerDebugDeck, dealerDebugIsBotTurn, dealerDebugPhase,
  dealerDebugRes, dealerDebugRestart, dealerDebugResync, dealerDebugSetBank, dealerDebugSetBonus,
  dealerDebugSetCardsN, dealerDebugSetFast, dealerDebugSetMarket, dealerDebugSetPatron, dealerDebugSetPoints,
  dealerDebugSetShuffle, dealerDebugSetStartSeat, dealerDebugSetTimeout, dealerDebugSetTok, dealerDebugSetTurn,
  dealerDebugTurn, dealerHandle, dealerInit, dealerUpdate,
} from "./dealer";
import { fxSeed } from "./fx";
import { setName } from "./names";
import { INBOX_SIZE, MAX_PLAYERS, MSG_STATE } from "./shared";
import {
  viewDebugBankX, viewDebugBankY, viewDebugBtnOn, viewDebugBtnX, viewDebugBtnY, viewDebugByte, viewDebugCardX,
  viewDebugCardY, viewDebugDeckX, viewDebugHasState, viewDebugOverlay, viewDebugPanelTokX, viewDebugPanelTokY,
  viewDebugResX, viewDebugResY, viewDebugSelKind, viewDebugSelTotal, viewInit, viewInput, viewOnState,
  viewPointer, viewRender, viewUpdate,
} from "./view";

const INBOX: usize = memory.data(1024);

let isDealer: bool = false;
let localSeat: i32 = 0;

/** Delivers seat 0's loopback traffic: view intents to the dealer, dealer states to the view. */
function flushLoopback(): void {
  if (!isDealer) return;
  let guard = 0;
  while ((busHasIntent() || busHasState()) && guard < 512) {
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

export function game_init(localIndex: i32, playerCount: i32, seed: i32): void {
  const players = max(1, min(MAX_PLAYERS, playerCount));
  localSeat = max(0, min(players - 1, localIndex));
  isDealer = localSeat == 0;
  cardsInit();
  busReset();
  fxSeed(seed ^ (localSeat * 0x45d9f3b));
  viewInit(localSeat, players);
  if (isDealer) dealerInit(players);
  flushLoopback();
}

export function game_player_name(index: i32, len: i32): void {
  setName(index, INBOX, min(len, 48));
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
    if (fromIndex > 0 && fromIndex < MAX_PLAYERS) dealerHandle(fromIndex, INBOX, len);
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

export function game_should_exit(): i32 {
  return 0;
}

// ---------- Test hooks (test.mjs) ----------

export function debug_card_tier(id: i32): i32 { cardsInit(); return cardTier(id); }
export function debug_card_color(id: i32): i32 { cardsInit(); return cardColor(id); }
export function debug_card_pts(id: i32): i32 { cardsInit(); return cardPts(id); }
export function debug_card_cost(id: i32, c: i32): i32 { cardsInit(); return cardCost(id, c); }
export function debug_patron_req(id: i32, c: i32): i32 { cardsInit(); return patronReq(id, c); }

export function debug_is_dealer(): bool { return isDealer; }
export function debug_set_fast(on: bool): void { if (isDealer) dealerDebugSetFast(on); }
export function debug_set_timeout(ms: f32): void { if (isDealer) dealerDebugSetTimeout(ms); }
export function debug_set_shuffle(on: bool): void { if (isDealer) dealerDebugSetShuffle(on); }
export function debug_restart(): void { if (isDealer) dealerDebugRestart(); flushLoopback(); }
export function debug_set_tok(p: i32, c: i32, n: i32): void { if (isDealer) dealerDebugSetTok(p, c, n); }
export function debug_set_bank(c: i32, n: i32): void { if (isDealer) dealerDebugSetBank(c, n); }
export function debug_set_bonus(p: i32, c: i32, n: i32): void { if (isDealer) dealerDebugSetBonus(p, c, n); }
export function debug_set_points(p: i32, n: i32): void { if (isDealer) dealerDebugSetPoints(p, n); }
export function debug_set_cards_n(p: i32, n: i32): void { if (isDealer) dealerDebugSetCardsN(p, n); }
export function debug_set_market(t: i32, s: i32, card: i32): void { if (isDealer) dealerDebugSetMarket(t, s, card); }
export function debug_set_patron(s: i32, id: i32): void { if (isDealer) dealerDebugSetPatron(s, id); }
export function debug_set_turn(s: i32): void { if (isDealer) dealerDebugSetTurn(s); }
export function debug_set_start_seat(s: i32): void { if (isDealer) dealerDebugSetStartSeat(s); }
export function debug_resync(): void { if (isDealer) dealerDebugResync(); flushLoopback(); }
export function debug_dealer_deck(t: i32): i32 { return isDealer ? dealerDebugDeck(t) : -1; }
export function debug_dealer_res(p: i32, i: i32): i32 { return isDealer ? dealerDebugRes(p, i) : -1; }
export function debug_dealer_turn(): i32 { return isDealer ? dealerDebugTurn() : -1; }
export function debug_dealer_phase(): i32 { return isDealer ? dealerDebugPhase() : -1; }
export function debug_bot_turn(): bool { return isDealer && dealerDebugIsBotTurn(); }

/** Seat 0 only: lets the bot brain play the local seat's turn through the normal intent path. */
export function debug_autoplay(): bool {
  if (!isDealer || dealerDebugTurn() != localSeat || dealerDebugIsBotTurn()) return false;
  const ptr = dealerDebugBotIntent();
  busPushIntent(ptr, dealerDebugBotLen());
  flushLoopback();
  return true;
}

export function debug_has_state(): bool { return viewDebugHasState(); }
/** Raw byte of the last MSG_STATE this peer accepted. */
export function debug_state(off: i32): i32 { return viewDebugByte(off); }
export function debug_sel_total(): i32 { return viewDebugSelTotal(); }
export function debug_sel_kind(): i32 { return viewDebugSelKind(); }
export function debug_bank_x(c: i32): f32 { return viewDebugBankX(c); }
export function debug_bank_y(c: i32): f32 { return viewDebugBankY(c); }
export function debug_card_x(t: i32, s: i32): f32 { return viewDebugCardX(t, s); }
export function debug_card_y(t: i32): f32 { return viewDebugCardY(t); }
export function debug_deck_x(): f32 { return viewDebugDeckX(); }
export function debug_res_x(i: i32): f32 { return viewDebugResX(i); }
export function debug_res_y(): f32 { return viewDebugResY(); }
export function debug_panel_tok_x(c: i32): f32 { return viewDebugPanelTokX(c); }
export function debug_panel_tok_y(): f32 { return viewDebugPanelTokY(); }
export function debug_btn_x(i: i32): f32 { return viewDebugBtnX(i); }
export function debug_btn_y(i: i32): f32 { return viewDebugBtnY(i); }
export function debug_btn_on(i: i32): bool { return viewDebugBtnOn(i); }
export function debug_overlay(): bool { return viewDebugOverlay(); }
