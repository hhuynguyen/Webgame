// Local loopback for seat 0. The host never delivers a reliable message a player sends to its
// own index, so on seat 0 the view's intents and the dealer's MSG_STATE for seat 0 go through
// these static queues instead; index.ts drains them. Keeping this in its own module avoids an
// import cycle between dealer.ts and view.ts.
import { STATE_LEN } from "./shared";

const STATE_CAP: i32 = 32;
const STATES: usize = memory.data(128 * 32);
const STATE_LENS = new StaticArray<i32>(STATE_CAP);
let stateHead: i32 = 0;
let stateCount: i32 = 0;

const INTENT_SLOT: i32 = 8;
const INTENT_CAP: i32 = 16;
const INTENTS: usize = memory.data(8 * 16);
const INTENT_LENS = new StaticArray<i32>(INTENT_CAP);
let intentHead: i32 = 0;
let intentCount: i32 = 0;

/** Dealer -> local view. When full, the newest state replaces the last queued one. */
export function busPushState(ptr: usize, len: i32): void {
  const n = min(len, STATE_LEN);
  let slot: i32;
  if (stateCount < STATE_CAP) {
    slot = (stateHead + stateCount) % STATE_CAP;
    stateCount++;
  } else {
    slot = (stateHead + STATE_CAP - 1) % STATE_CAP;
  }
  memory.copy(STATES + <usize>(slot * STATE_LEN), ptr, <usize>n);
  STATE_LENS[slot] = n;
}

export function busHasState(): bool {
  return stateCount > 0;
}

export function busStatePtr(): usize {
  return STATES + <usize>(stateHead * STATE_LEN);
}

export function busStateLen(): i32 {
  return STATE_LENS[stateHead];
}

export function busPopState(): void {
  if (stateCount == 0) return;
  stateHead = (stateHead + 1) % STATE_CAP;
  stateCount--;
}

/** Local view (seat 0) -> dealer. Dropped when full (the player can just act again). */
export function busPushIntent(ptr: usize, len: i32): void {
  if (intentCount >= INTENT_CAP || len <= 0 || len > INTENT_SLOT) return;
  const slot = (intentHead + intentCount) % INTENT_CAP;
  intentCount++;
  memory.copy(INTENTS + <usize>(slot * INTENT_SLOT), ptr, <usize>len);
  INTENT_LENS[slot] = len;
}

export function busHasIntent(): bool {
  return intentCount > 0;
}

export function busIntentPtr(): usize {
  return INTENTS + <usize>(intentHead * INTENT_SLOT);
}

export function busIntentLen(): i32 {
  return INTENT_LENS[intentHead];
}

export function busPopIntent(): void {
  if (intentCount == 0) return;
  intentHead = (intentHead + 1) % INTENT_CAP;
  intentCount--;
}

export function busReset(): void {
  stateHead = 0;
  stateCount = 0;
  intentHead = 0;
  intentCount = 0;
}
