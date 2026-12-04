// The dealer: player 0 runs the authoritative rules. Everyone (the dealer's own view too)
// sends intents here and receives personalized state messages that hide other hands.
import { netSendReliable, randU32 } from "./host";
import {
  A_ASSASSINATE, A_COUP, A_EXAMINE, A_EXCHANGE, A_FOREIGN_AID, A_INCOME, A_NONE, A_STEAL, A_TAX,
  ACTION_COUNT, CAUSE_ASSASSINATED, CAUSE_BLUFF, CAUSE_CHALLENGE, CAUSE_COUP, COPIES_PER_ROLE,
  EV_ACTION_FAIL, EV_ASSASSINATE, EV_BLOCK, EV_BLOCKED, EV_BLUFF, EV_CHALLENGE, EV_COINS, EV_COUP,
  EV_DECLARE, EV_ELIMINATED, EV_EXAMINE, EV_EXAMINE_RETURN, EV_EXCHANGE, EV_FORCE_SWAP, EV_LOSE,
  EV_NONE, EV_START, EV_SWAP, EV_TRUTH, EV_TURN, EV_WIN, F_ALIVE, F_REVEALED0, F_REVEALED1,
  MAX_PLAYERS, MSG_ACTION, MSG_BLOCK, MSG_CHALLENGE, MSG_DECIDE, MSG_EXCHANGE, MSG_HELLO, MSG_LOSE,
  MAX_COINS, MSG_PASS, MSG_PROVE, MSG_SHOW, MSG_START, MSG_STATE, MSG_VARIANT, MUST_COUP_COINS, NOBODY, PH_ACTION, PH_BLOCK,
  PH_BLOCK_CHALLENGE, PH_CHALLENGE, PH_EXAMINE_DECIDE, PH_EXAMINE_SHOW, PH_EXCHANGE, PH_LOBBY,
  PH_LOSE, PH_OVER, PH_PROVE, PH_REVEAL, R_AMBASSADOR, R_DUKE, R_INQUISITOR, S_ACTION, S_BLOCKER,
  S_CHALLENGER, S_CLAIM_ROLE, S_CLAIMANT, S_COUNT, S_DECK, S_ELIGIBLE, S_EV, S_EV_A, S_NEXT_VARIANT, S_EV_AMOUNT,
  S_EV_B, S_EV_CARD, S_EV_ROLE, S_KEEP, S_LEN, S_LOSE_CAUSE, S_LOSER, S_PASSED, S_PHASE,
  S_PLAYERS, S_POOL, S_POOL_COUNT, S_READY, S_SEQ, S_SHOWN_CARD, S_SHOWN_ROLE, S_TARGET,
  S_TIMER_LEFT, S_TIMER_TOTAL, S_TURN, S_TYPE, S_VARIANT, S_WINNER, TREASURY, actionCost,
  actionNeedsTarget, actionRole, canBlockWith, isBlockable,
} from "./shared";
import { viewOnState } from "./view";

// Decision windows (ms). Silence counts as "pass", so a missing player never stalls the table.
const T_ACTION: f32 = 60000;
const T_RESPOND: f32 = 12000;
const T_REVEAL_CHALLENGE: f32 = 1300;
const T_REVEAL_RESULT: f32 = 2300;
const T_LOSE: f32 = 25000;
const T_LOSE_AUTO: f32 = 1000;
const T_PROVE: f32 = 20000;
const T_EXCHANGE: f32 = 40000;
const T_EXAMINE: f32 = 20000;

// What happens after the pending influence loss.
const NEXT_ACTION_OK: i32 = 1; // the challenger was wrong: the action goes on
const NEXT_ACTION_FAIL: i32 = 2; // the actor bluffed: the action is cancelled
const NEXT_BLOCK_OK: i32 = 3; // the block was real: the action is blocked
const NEXT_BLOCK_FAIL: i32 = 4; // the blocker bluffed: the action resolves
const NEXT_END: i32 = 5;

const OUT: usize = memory.data(64);

let count: i32 = 0;
let selfIndex: i32 = 0;
let variant: i32 = 0;
// Deck picked by the dealer for the next game; broadcast in every state so late joiners see it.
let nextVariant: i32 = 0;
const deck = new StaticArray<i32>(16);
let deckCount: i32 = 0;
const coins = new StaticArray<i32>(MAX_PLAYERS);
const hand = new StaticArray<i32>(MAX_PLAYERS * 2);
const revealed = new StaticArray<bool>(MAX_PLAYERS * 2);
const alive = new StaticArray<bool>(MAX_PLAYERS);
let readyMask: i32 = 0;

let phase: i32 = PH_LOBBY;
let seq: i32 = 0;
let turn: i32 = 0;
let action: i32 = A_NONE;
let target: i32 = NOBODY;
let claimant: i32 = NOBODY;
let claimRole: i32 = 0;
let challenger: i32 = NOBODY;
let challengeOnBlock: bool = false;
let revealStage: i32 = 0;
let revealCard: i32 = -1;
let revealTruth: bool = false;
let blocker: i32 = NOBODY;
let blockRole: i32 = 0;
let loser: i32 = NOBODY;
let loseCause: i32 = 0;
let loseNext: i32 = 0;
let eligible: i32 = 0;
let passed: i32 = 0;
let timerMs: f32 = 0;
let timerTotalMs: f32 = 0;
const pool = new StaticArray<i32>(4);
let poolCount: i32 = 0;
let keepCount: i32 = 0;
let shownCard: i32 = -1;
let winner: i32 = NOBODY;
let dirty: bool = false;

export function dealerInit(players: i32, local: i32): void {
  count = players;
  selfIndex = local;
  readyMask = 1 << local;
  phase = PH_LOBBY;
  seq = 1;
  dirty = true;
}

// ---------- helpers ----------

function bit(p: i32): i32 {
  return 1 << p;
}

function randBelow(n: i32): i32 {
  return <i32>(<u32>randU32() % <u32>n);
}

function shuffleDeck(): void {
  for (let i = deckCount - 1; i > 0; i--) {
    const j = randBelow(i + 1);
    const t = deck[i];
    deck[i] = deck[j];
    deck[j] = t;
  }
}

function drawCard(): i32 {
  deckCount--;
  return deck[deckCount];
}

function returnCard(role: i32): void {
  deck[deckCount] = role;
  deckCount++;
}

function hiddenCount(p: i32): i32 {
  return (revealed[p * 2] ? 0 : 1) + (revealed[p * 2 + 1] ? 0 : 1);
}

function firstHidden(p: i32): i32 {
  return revealed[p * 2] ? 1 : 0;
}

function aliveOthers(p: i32): i32 {
  let mask = 0;
  for (let i = 0; i < count; i++) if (i != p && alive[i]) mask |= bit(i);
  return mask;
}

function aliveCount(): i32 {
  let n = 0;
  for (let i = 0; i < count; i++) if (alive[i]) n++;
  return n;
}

function setPhase(next: i32, ms: f32): void {
  phase = next;
  seq = (seq + 1) & 0xffff;
  timerMs = ms;
  timerTotalMs = ms;
  dirty = true;
}

/** Swaps a revealed-by-challenge card back into the deck and draws a fresh one. */
function replaceCard(p: i32, c: i32): void {
  returnCard(hand[p * 2 + c]);
  shuffleDeck();
  hand[p * 2 + c] = drawCard();
}

// ---------- state messages ----------

function writeState(to: i32, ev: i32, a: i32, b: i32, role: i32, amount: i32, card: i32): void {
  memory.fill(OUT, 0, <usize>S_LEN);
  store<u8>(OUT + <usize>S_TYPE, <u8>MSG_STATE);
  store<u8>(OUT + <usize>S_PHASE, <u8>phase);
  store<u16>(OUT + <usize>S_SEQ, <u16>seq);
  store<u8>(OUT + <usize>S_COUNT, <u8>count);
  store<u8>(OUT + <usize>S_VARIANT, <u8>variant);
  store<u8>(OUT + <usize>S_TURN, <u8>turn);
  store<u8>(OUT + <usize>S_ACTION, <u8>action);
  store<u8>(OUT + <usize>S_TARGET, <u8>target);
  store<u8>(OUT + <usize>S_CLAIMANT, <u8>claimant);
  store<u8>(OUT + <usize>S_CLAIM_ROLE, <u8>claimRole);
  store<u8>(OUT + <usize>S_CHALLENGER, <u8>challenger);
  store<u8>(OUT + <usize>S_LOSER, <u8>loser);
  store<u8>(OUT + <usize>S_WINNER, <u8>winner);
  store<u8>(OUT + <usize>S_DECK, <u8>deckCount);
  const total = <i32>Mathf.ceil(timerTotalMs / 100);
  const left = timerMs > 0 ? <i32>Mathf.ceil(timerMs / 100) : 0;
  store<u16>(OUT + <usize>S_TIMER_TOTAL, <u16>total);
  store<u16>(OUT + <usize>S_TIMER_LEFT, <u16>left);
  store<u8>(OUT + <usize>S_EV, <u8>ev);
  store<u8>(OUT + <usize>S_EV_A, <u8>a);
  store<u8>(OUT + <usize>S_EV_B, <u8>b);
  store<u8>(OUT + <usize>S_EV_ROLE, <u8>role);
  store<u8>(OUT + <usize>S_EV_AMOUNT, <u8>amount);
  store<u8>(OUT + <usize>S_EV_CARD, <u8>card);
  store<u8>(OUT + <usize>S_ELIGIBLE, <u8>eligible);
  store<u8>(OUT + <usize>S_PASSED, <u8>passed);
  store<u8>(OUT + <usize>S_READY, <u8>readyMask);
  store<u8>(OUT + <usize>S_BLOCKER, <u8>blocker);
  store<u8>(OUT + <usize>S_LOSE_CAUSE, <u8>loseCause);
  store<u8>(OUT + <usize>S_NEXT_VARIANT, <u8>nextVariant);
  // Private parts: the exchange pool for the actor, the examined card for the Inquisitor.
  if (phase == PH_EXCHANGE && to == turn) {
    store<u8>(OUT + <usize>S_POOL_COUNT, <u8>poolCount);
    for (let i = 0; i < poolCount; i++) store<u8>(OUT + <usize>(S_POOL + i), <u8>pool[i]);
    store<u8>(OUT + <usize>S_KEEP, <u8>keepCount);
  }
  if (phase == PH_EXAMINE_DECIDE && (to == turn || to == target) && shownCard >= 0) {
    store<u8>(OUT + <usize>S_SHOWN_ROLE, <u8>hand[target * 2 + shownCard]);
    store<u8>(OUT + <usize>S_SHOWN_CARD, <u8>shownCard);
  }
  for (let p = 0; p < count; p++) {
    const base = OUT + <usize>(S_PLAYERS + p * 4);
    let flags = alive[p] ? F_ALIVE : 0;
    if (revealed[p * 2]) flags |= F_REVEALED0;
    if (revealed[p * 2 + 1]) flags |= F_REVEALED1;
    const open = p == to || phase == PH_OVER;
    store<u8>(base, <u8>coins[p]);
    store<u8>(base + 1, <u8>flags);
    store<u8>(base + 2, <u8>(open || revealed[p * 2] ? hand[p * 2] : 0));
    store<u8>(base + 3, <u8>(open || revealed[p * 2 + 1] ? hand[p * 2 + 1] : 0));
  }
}

function sendTo(p: i32, ev: i32, a: i32, b: i32, role: i32, amount: i32, card: i32): void {
  writeState(p, ev, a, b, role, amount, card);
  if (p == selfIndex) viewOnState(OUT, S_LEN);
  else netSendReliable(p, OUT, S_LEN);
}

/** Sends the current state with one event to every player. */
function emit(ev: i32, a: i32, b: i32, role: i32, amount: i32, card: i32): void {
  dirty = false;
  for (let p = 0; p < count; p++) sendTo(p, ev, a, b, role, amount, card);
}

function flush(): void {
  if (dirty) emit(EV_NONE, NOBODY, NOBODY, 0, 0, 0);
}

function give(from: i32, to: i32, amount: i32): void {
  if (to != TREASURY) amount = min(amount, MAX_COINS - coins[to]);
  if (amount <= 0) return;
  if (from != TREASURY) coins[from] -= amount;
  if (to != TREASURY) coins[to] += amount;
  emit(EV_COINS, from, to, 0, amount, 0);
}

// ---------- game flow ----------

function startGame(): void {
  variant = variant != 0 ? 1 : 0;
  deckCount = 0;
  for (let role = R_DUKE; role <= 5; role++) {
    const real = role == R_AMBASSADOR && variant != 0 ? R_INQUISITOR : role;
    for (let k = 0; k < COPIES_PER_ROLE; k++) returnCard(real);
  }
  shuffleDeck();
  const first = randBelow(count);
  for (let p = 0; p < count; p++) {
    hand[p * 2] = drawCard();
    hand[p * 2 + 1] = drawCard();
    revealed[p * 2] = false;
    revealed[p * 2 + 1] = false;
    alive[p] = true;
    // Two-player rule: the starting player begins with 1 coin instead of 2.
    coins[p] = count == 2 && p == first ? 1 : 2;
  }
  winner = NOBODY;
  turn = first;
  clearTurnState();
  setPhase(PH_ACTION, T_ACTION);
  emit(EV_START, first, NOBODY, 0, 0, 0);
  emit(EV_TURN, first, NOBODY, 0, 0, 0);
}

function clearTurnState(): void {
  action = A_NONE;
  target = NOBODY;
  claimant = NOBODY;
  claimRole = 0;
  challenger = NOBODY;
  blocker = NOBODY;
  blockRole = 0;
  loser = NOBODY;
  loseCause = 0;
  eligible = 0;
  passed = 0;
  poolCount = 0;
  keepCount = 0;
  shownCard = -1;
}

function endTurn(): void {
  let next = turn;
  for (let i = 0; i < count; i++) {
    next = (next + 1) % count;
    if (alive[next]) break;
  }
  turn = next;
  clearTurnState();
  setPhase(PH_ACTION, T_ACTION);
  emit(EV_TURN, turn, NOBODY, 0, 0, 0);
}

function declare(p: i32, act: i32, tgt: i32): void {
  action = act;
  target = actionNeedsTarget(act) ? tgt : NOBODY;
  const role = actionRole(act, variant);
  emit(EV_DECLARE, p, target, act, role, 0);
  give(p, TREASURY, actionCost(act));
  if (role != 0) {
    claimant = p;
    claimRole = role;
    eligible = aliveOthers(p);
    passed = 0;
    setPhase(PH_CHALLENGE, T_RESPOND);
    flush();
  } else if (act == A_FOREIGN_AID) {
    afterActionChallenge();
  } else {
    resolveAction();
  }
}

/** The action survived (or skipped) its challenge window: open blocks or resolve. */
function afterActionChallenge(): void {
  if (actionNeedsTarget(action) && !alive[target]) {
    endTurn();
    return;
  }
  if (isBlockable(action)) {
    eligible = action == A_FOREIGN_AID ? aliveOthers(turn) : bit(target);
    passed = 0;
    setPhase(PH_BLOCK, T_RESPOND);
    flush();
    return;
  }
  resolveAction();
}

function resolveAction(): void {
  const actor = turn;
  if (action == A_INCOME) {
    give(TREASURY, actor, 1);
  } else if (action == A_FOREIGN_AID) {
    give(TREASURY, actor, 2);
  } else if (action == A_TAX) {
    give(TREASURY, actor, 3);
  } else if (action == A_STEAL) {
    if (alive[target]) give(target, actor, min(2, coins[target]));
  } else if (action == A_ASSASSINATE) {
    if (alive[target]) {
      emit(EV_ASSASSINATE, actor, target, 0, 0, 0);
      startLose(target, CAUSE_ASSASSINATED, NEXT_END);
      return;
    }
  } else if (action == A_COUP) {
    emit(EV_COUP, actor, target, 0, 0, 0);
    startLose(target, CAUSE_COUP, NEXT_END);
    return;
  } else if (action == A_EXCHANGE) {
    poolCount = 0;
    for (let c = 0; c < 2; c++) {
      if (!revealed[actor * 2 + c]) pool[poolCount++] = hand[actor * 2 + c];
    }
    keepCount = poolCount;
    const draws = variant != 0 ? 1 : 2;
    for (let i = 0; i < draws; i++) pool[poolCount++] = drawCard();
    setPhase(PH_EXCHANGE, T_EXCHANGE);
    emit(EV_EXCHANGE, actor, NOBODY, 0, draws, 0);
    return;
  } else if (action == A_EXAMINE) {
    if (alive[target]) {
      if (hiddenCount(target) == 1) {
        shownCard = firstHidden(target);
        setPhase(PH_EXAMINE_DECIDE, T_EXAMINE);
      } else {
        shownCard = -1;
        setPhase(PH_EXAMINE_SHOW, T_EXAMINE);
      }
      emit(EV_EXAMINE, actor, target, 0, 0, 0);
      return;
    }
  }
  endTurn();
}

function startLose(p: i32, cause: i32, next: i32): void {
  loser = p;
  loseCause = cause;
  loseNext = next;
  setPhase(PH_LOSE, hiddenCount(p) == 1 ? T_LOSE_AUTO : T_LOSE);
  flush();
}

function loseCard(p: i32, c: i32): void {
  revealed[p * 2 + c] = true;
  const cause = loseCause;
  const next = loseNext;
  loser = NOBODY;
  dirty = true;
  emit(EV_LOSE, p, NOBODY, hand[p * 2 + c], cause, c);
  if (hiddenCount(p) == 0) {
    alive[p] = false;
    // An exiled player's coins go back to the treasury.
    if (coins[p] > 0) give(p, TREASURY, coins[p]);
    emit(EV_ELIMINATED, p, NOBODY, 0, 0, 0);
    if (aliveCount() <= 1) {
      for (let i = 0; i < count; i++) if (alive[i]) winner = i;
      clearTurnState();
      setPhase(PH_OVER, 0);
      emit(EV_WIN, winner, NOBODY, 0, 0, 0);
      return;
    }
  }
  runNext(next);
}

function runNext(next: i32): void {
  if (next == NEXT_ACTION_OK) {
    afterActionChallenge();
  } else if (next == NEXT_ACTION_FAIL) {
    emit(EV_ACTION_FAIL, turn, NOBODY, 0, 0, 0);
    endTurn();
  } else if (next == NEXT_BLOCK_OK) {
    emit(EV_BLOCKED, turn, NOBODY, 0, 0, 0);
    endTurn();
  } else if (next == NEXT_BLOCK_FAIL) {
    resolveAction();
  } else {
    endTurn();
  }
}

function startChallenge(from: i32): void {
  challenger = from;
  challengeOnBlock = phase == PH_BLOCK_CHALLENGE;
  if (challengeOnBlock) {
    claimant = blocker;
    claimRole = blockRole;
  } else {
    claimant = turn;
    claimRole = actionRole(action, variant);
  }
  revealStage = 0;
  revealCard = -1;
  setPhase(PH_REVEAL, T_REVEAL_CHALLENGE);
  emit(EV_CHALLENGE, from, claimant, claimRole, 0, 0);
}

function revealTick(): void {
  if (revealStage == 0) {
    // With one card left there is nothing to choose.
    if (hiddenCount(claimant) == 1) proveCard(firstHidden(claimant));
    else setPhase(PH_PROVE, T_PROVE);
    return;
  }
  if (revealTruth) {
    // The truthful claimant shuffles the proven card back and draws a new one.
    replaceCard(claimant, revealCard);
    emit(EV_SWAP, claimant, NOBODY, 0, 0, revealCard);
    startLose(challenger, CAUSE_CHALLENGE, challengeOnBlock ? NEXT_BLOCK_OK : NEXT_ACTION_OK);
  } else {
    // The card turned over to answer the challenge is the influence lost.
    loseCause = CAUSE_BLUFF;
    loseNext = challengeOnBlock ? NEXT_BLOCK_FAIL : NEXT_ACTION_FAIL;
    loseCard(claimant, revealCard);
  }
}

/** The challenged claimant turns card `c` over: it either proves the claim or is lost. */
function proveCard(c: i32): void {
  revealCard = c;
  revealTruth = hand[claimant * 2 + c] == claimRole;
  revealStage = 1;
  setPhase(PH_REVEAL, T_REVEAL_RESULT);
  if (revealTruth) {
    emit(EV_TRUTH, claimant, challenger, claimRole, 0, c);
  } else {
    emit(EV_BLUFF, claimant, challenger, claimRole, hand[claimant * 2 + c], c);
    // A failed Assassin claim refunds the 3 coins; a Contessa block does not.
    if (!challengeOnBlock && action == A_ASSASSINATE) give(TREASURY, turn, actionCost(action));
  }
}

/** Timeout default: show the claimed role if it is in hand, else the first hidden card. */
function bestProof(p: i32): i32 {
  for (let c = 0; c < 2; c++) {
    if (!revealed[p * 2 + c] && hand[p * 2 + c] == claimRole) return c;
  }
  return firstHidden(p);
}

/** Every eligible player passed (or the window timed out). */
function windowClosed(): void {
  if (phase == PH_CHALLENGE) afterActionChallenge();
  else if (phase == PH_BLOCK) resolveAction();
  else if (phase == PH_BLOCK_CHALLENGE) {
    emit(EV_BLOCKED, turn, NOBODY, 0, 0, 0);
    endTurn();
  }
}

function finishExchange(keepMask: i32): void {
  const actor = turn;
  let kept = 0;
  for (let i = 0; i < poolCount; i++) {
    if ((keepMask & bit(i)) == 0) {
      returnCard(pool[i]);
      continue;
    }
    pool[kept] = pool[i]; // compact kept cards to the front (kept <= i)
    kept++;
  }
  // Fill the actor's hidden slots in order.
  let k = 0;
  for (let c = 0; c < 2; c++) {
    if (!revealed[actor * 2 + c]) hand[actor * 2 + c] = pool[k++];
  }
  shuffleDeck();
  poolCount = 0;
  emit(EV_EXCHANGE, actor, NOBODY, 0, 0, 0);
  endTurn();
}

function popcount(mask: i32): i32 {
  return <i32>popcnt<u32>(<u32>mask);
}

// ---------- intents ----------

/** Handles one intent from player `from`. `ptr` points at INTENT_LEN bytes. */
export function dealerHandle(from: i32, ptr: usize, len: i32): void {
  if (len < 1 || from < 0 || from >= count) return;
  const type = <i32>load<u8>(ptr);
  if (type == MSG_HELLO) {
    readyMask |= bit(from);
    dirty = true;
    flush();
    // Always answer, so a player who reloaded gets the full state back.
    sendTo(from, EV_NONE, NOBODY, NOBODY, 0, 0, 0);
    return;
  }
  if (len < 5) return;
  const msgSeq = <i32>load<u16>(ptr + 1);
  const a = <i32>load<u8>(ptr + 3);
  const b = <i32>load<u8>(ptr + 4);

  if (type == MSG_VARIANT) {
    if (from != selfIndex || (phase != PH_LOBBY && phase != PH_OVER)) return;
    nextVariant = a != 0 ? 1 : 0;
    // In the lobby the shown deck is the next deck; after a game keep the old one for the log.
    if (phase == PH_LOBBY) variant = nextVariant;
    dirty = true;
    flush();
    return;
  }
  if (type == MSG_START) {
    const allReady = readyMask == (1 << count) - 1;
    if (from != selfIndex || count < 2 || !allReady || (phase != PH_LOBBY && phase != PH_OVER)) return;
    variant = a;
    nextVariant = a != 0 ? 1 : 0;
    startGame();
    return;
  }
  if (msgSeq != seq) return; // stale click from an earlier decision window

  if (type == MSG_ACTION) {
    if (phase != PH_ACTION || from != turn || a <= A_NONE || a >= ACTION_COUNT) return;
    if (a == A_EXAMINE && variant == 0) return;
    if (coins[from] >= MUST_COUP_COINS && a != A_COUP) return;
    if (coins[from] < actionCost(a)) return;
    if (actionNeedsTarget(a) && (b >= count || b == from || !alive[b])) return;
    declare(from, a, b);
  } else if (type == MSG_CHALLENGE) {
    if (phase != PH_CHALLENGE && phase != PH_BLOCK_CHALLENGE) return;
    if ((eligible & bit(from)) == 0 || (passed & bit(from)) != 0) return;
    startChallenge(from);
  } else if (type == MSG_PASS) {
    if (phase != PH_CHALLENGE && phase != PH_BLOCK && phase != PH_BLOCK_CHALLENGE) return;
    if ((eligible & bit(from)) == 0) return;
    passed |= bit(from);
    dirty = true;
    if (passed == eligible) windowClosed();
    flush();
  } else if (type == MSG_BLOCK) {
    if (phase != PH_BLOCK || (eligible & bit(from)) == 0 || (passed & bit(from)) != 0) return;
    if (!canBlockWith(action, a, variant)) return;
    blocker = from;
    blockRole = a;
    claimant = from; // views show the blocker's claim during the block-challenge window
    claimRole = a;
    eligible = aliveOthers(from);
    passed = 0;
    setPhase(PH_BLOCK_CHALLENGE, T_RESPOND);
    emit(EV_BLOCK, from, turn, a, 0, 0);
  } else if (type == MSG_PROVE) {
    if (phase != PH_PROVE || from != claimant || a > 1 || revealed[from * 2 + a]) return;
    proveCard(a);
  } else if (type == MSG_LOSE) {
    if (phase != PH_LOSE || from != loser || a > 1 || revealed[from * 2 + a]) return;
    loseCard(from, a);
  } else if (type == MSG_EXCHANGE) {
    if (phase != PH_EXCHANGE || from != turn) return;
    if (a >= (1 << poolCount) || popcount(a) != keepCount) return;
    finishExchange(a);
  } else if (type == MSG_SHOW) {
    if (phase != PH_EXAMINE_SHOW || from != target || a > 1 || revealed[from * 2 + a]) return;
    shownCard = a;
    setPhase(PH_EXAMINE_DECIDE, T_EXAMINE);
    flush();
  } else if (type == MSG_DECIDE) {
    if (phase != PH_EXAMINE_DECIDE || from != turn) return;
    decideExamine(a != 0);
  }
}

function decideExamine(force: bool): void {
  if (force) {
    const c = shownCard;
    replaceCard(target, c);
    emit(EV_FORCE_SWAP, turn, target, 0, 0, c);
  } else {
    emit(EV_EXAMINE_RETURN, turn, target, 0, 0, 0);
  }
  endTurn();
}

// ---------- clock ----------

export function dealerUpdate(dt: f32): void {
  if (timerTotalMs <= 0) return;
  timerMs -= dt;
  if (timerMs > 0) return;
  timerMs = 0;
  onTimeout();
  flush();
}

function onTimeout(): void {
  if (phase == PH_ACTION) {
    // Idle player: forced Income, or a Coup on the next opponent when it is mandatory.
    if (coins[turn] >= MUST_COUP_COINS) {
      let tgt = turn;
      for (let i = 0; i < count; i++) {
        tgt = (tgt + 1) % count;
        if (alive[tgt] && tgt != turn) break;
      }
      declare(turn, A_COUP, tgt);
    } else {
      declare(turn, A_INCOME, NOBODY);
    }
  } else if (phase == PH_CHALLENGE || phase == PH_BLOCK || phase == PH_BLOCK_CHALLENGE) {
    passed = eligible;
    windowClosed();
  } else if (phase == PH_REVEAL) {
    revealTick();
  } else if (phase == PH_PROVE) {
    proveCard(bestProof(claimant));
  } else if (phase == PH_LOSE) {
    loseCard(loser, firstHidden(loser));
  } else if (phase == PH_EXCHANGE) {
    finishExchange((1 << keepCount) - 1);
  } else if (phase == PH_EXAMINE_SHOW) {
    shownCard = firstHidden(target);
    setPhase(PH_EXAMINE_DECIDE, T_EXAMINE);
  } else if (phase == PH_EXAMINE_DECIDE) {
    decideExamine(false);
  }
}

// ---------- test hooks ----------

export function dealerDebugSetHand(p: i32, r0: i32, r1: i32): void {
  hand[p * 2] = r0;
  hand[p * 2 + 1] = r1;
}
export function dealerDebugSetCoins(p: i32, n: i32): void {
  coins[p] = n;
}
export function dealerDebugSetTurn(p: i32): void {
  turn = p;
  clearTurnState();
  setPhase(PH_ACTION, T_ACTION);
  flush();
}
export function dealerDebugCoins(p: i32): i32 {
  return coins[p];
}
export function dealerDebugRole(p: i32, c: i32): i32 {
  return hand[p * 2 + c];
}
export function dealerDebugRevealed(p: i32, c: i32): bool {
  return revealed[p * 2 + c];
}
export function dealerDebugAlive(p: i32): bool {
  return alive[p];
}
export function dealerDebugPhase(): i32 {
  return phase;
}
export function dealerDebugSeq(): i32 {
  return seq;
}
export function dealerDebugTurn(): i32 {
  return turn;
}
export function dealerDebugDeck(): i32 {
  return deckCount;
}
export function dealerDebugWinner(): i32 {
  return winner;
}
export function dealerDebugLoser(): i32 {
  return loser;
}
export function dealerDebugClaimant(): i32 {
  return claimant;
}
export function dealerDebugDeckRole(i: i32): i32 {
  return deck[i];
}
