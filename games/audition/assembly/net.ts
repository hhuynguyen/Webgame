// P2P sync: unreliable score/combo/pose broadcast plus reliable start/lobby/final handshake.
import { netSend, netSendReliable } from "./host";
import {
  HELLO_INTERVAL_MS, HELLO_LEN, LOBBY_LEN, MAX_PLAYERS, MAX_SCORE, MEASURES, MSG_FINAL, MSG_HELLO,
  MSG_LOBBY, MSG_START, NET_BUFFER_SIZE, OFF_CHAIN, OFF_COMBO, OFF_FINISHED, OFF_JUDGE, OFF_LEVEL,
  OFF_MAX_COMBO, OFF_MEASURE, OFF_PERFECTS, OFF_POSE, OFF_ROUND, OFF_SCORE, OFF_SEQ, OFF_SONG,
  OFF_TYPE, PH_LOBBY, PH_PLAY, PH_RESULT, PKT_LEN, PKT_STATE, POSE_COUNT, FINISH_LEVEL, J_MISS,
  SEND_INTERVAL_MS, START_LEAD_MS, START_LEN,
} from "./shared";
import {
  P_CHAIN, P_COMBO, P_FINISHED, P_JUDGE, P_LEVEL, P_MAX_COMBO, P_MEASURE, P_PERFECTS, P_POSE,
  P_SCORE, P_SEQ, consumeSendFinal, consumeSendNow, getBots, getLocal, getPhase, getPlayers,
  getRound, getSong, getSongMs, isHost, isSolo, setRemote, setSong, startSong, toLobby,
} from "./state";

const INBOX: usize = memory.data(NET_BUFFER_SIZE);
const OUTBOX: usize = memory.data(64);

let sendTimer: f32 = 0;
let helloTimer: f32 = 0;
let gotHost: bool = false;
let rejected: i32 = 0;

export function netInbox(): usize { return INBOX; }
export function netRejected(): i32 { return rejected; }
export function netGotHost(): bool { return gotHost; }

export function netInit(): void {
  sendTimer = 0;
  helloTimer = 0;
  gotHost = isHost();
  rejected = 0;
}

function writeState(type: i32): void {
  const me = getLocal();
  memory.fill(OUTBOX, 0, <usize>PKT_LEN);
  store<u8>(OUTBOX + <usize>OFF_TYPE, <u8>type);
  store<u8>(OUTBOX + <usize>OFF_ROUND, <u8>getRound());
  store<u8>(OUTBOX + <usize>OFF_JUDGE, <u8>P_JUDGE[me]);
  store<u8>(OUTBOX + <usize>OFF_POSE, <u8>P_POSE[me]);
  store<u8>(OUTBOX + <usize>OFF_LEVEL, <u8>P_LEVEL[me]);
  store<u8>(OUTBOX + <usize>OFF_FINISHED, <u8>P_FINISHED[me]);
  store<u8>(OUTBOX + <usize>OFF_SEQ, <u8>P_SEQ[me]);
  store<u8>(OUTBOX + <usize>OFF_MEASURE, <u8>P_MEASURE[me]);
  store<i32>(OUTBOX + <usize>OFF_SCORE, P_SCORE[me]);
  store<u16>(OUTBOX + <usize>OFF_COMBO, <u16>min(P_COMBO[me], 0xffff));
  store<u16>(OUTBOX + <usize>OFF_MAX_COMBO, <u16>min(P_MAX_COMBO[me], 0xffff));
  store<u16>(OUTBOX + <usize>OFF_CHAIN, <u16>min(P_CHAIN[me], 0xffff));
  store<u16>(OUTBOX + <usize>OFF_PERFECTS, <u16>min(P_PERFECTS[me], 0xffff));
  store<u8>(OUTBOX + <usize>OFF_SONG, <u8>getSong());
}

function sendStart(to: i32, elapsed: f64): void {
  store<u8>(OUTBOX, <u8>MSG_START);
  store<u8>(OUTBOX + 1, <u8>getSong());
  store<u8>(OUTBOX + 2, <u8>getRound());
  store<u8>(OUTBOX + 3, 0);
  store<i32>(OUTBOX + 4, <i32>elapsed);
  netSendReliable(to, OUTBOX, START_LEN);
}

function sendLobby(to: i32): void {
  store<u8>(OUTBOX, <u8>MSG_LOBBY);
  store<u8>(OUTBOX + 1, <u8>getSong());
  store<u8>(OUTBOX + 2, <u8>getRound());
  store<u8>(OUTBOX + 3, 0);
  netSendReliable(to, OUTBOX, LOBBY_LEN);
}

// ---- host (seat 0) actions; seat 0 applies them locally because the host drops self-sends ---
export function hostStart(): void {
  if (!isHost()) return;
  let next = (getRound() + 1) & 255;
  if (next == 0) next = 1;
  startSong(getSong(), next, getBots(), -START_LEAD_MS);
  if (!isSolo()) sendStart(-1, -START_LEAD_MS);
  sendTimer = 0;
}

export function hostSetSong(song: i32): void {
  if (!isHost()) return;
  setSong(song);
  if (!isSolo()) sendLobby(-1);
}

export function hostToLobby(): void {
  if (!isHost()) return;
  toLobby();
  if (!isSolo()) sendLobby(-1);
}

// ---- per frame -----------------------------------------------------------------------------
export function netUpdate(dt: f32): void {
  const now = consumeSendNow();
  const finalNow = consumeSendFinal();
  if (isSolo()) return;
  if (!isHost() && !gotHost) {
    helloTimer -= dt;
    if (helloTimer <= 0) {
      helloTimer = HELLO_INTERVAL_MS;
      store<u8>(OUTBOX, <u8>MSG_HELLO);
      store<u8>(OUTBOX + 1, <u8>getRound());
      netSendReliable(0, OUTBOX, HELLO_LEN);
    }
  }
  const phase = getPhase();
  if (phase == PH_PLAY || phase == PH_RESULT) {
    sendTimer -= dt;
    if (now || (phase == PH_PLAY && sendTimer <= 0)) {
      sendTimer = SEND_INTERVAL_MS;
      writeState(PKT_STATE);
      netSend(OUTBOX, PKT_LEN);
    }
  }
  if (finalNow) {
    writeState(MSG_FINAL);
    netSendReliable(-1, OUTBOX, PKT_LEN);
  }
}

// ---- inbound -------------------------------------------------------------------------------
function applyState(from: i32, len: i32, isFinal: bool): void {
  if (len < PKT_LEN) { rejected++; return; }
  const phase = getPhase();
  if (phase == PH_LOBBY) return;
  if (<i32>load<u8>(INBOX + <usize>OFF_ROUND) != getRound()) { rejected++; return; }
  const score = load<i32>(INBOX + <usize>OFF_SCORE);
  if (score < 0 || score > MAX_SCORE) { rejected++; return; }
  const judge = <i32>load<u8>(INBOX + <usize>OFF_JUDGE);
  const pose = <i32>load<u8>(INBOX + <usize>OFF_POSE);
  const level = <i32>load<u8>(INBOX + <usize>OFF_LEVEL);
  const measure = <i32>load<u8>(INBOX + <usize>OFF_MEASURE);
  const finished = isFinal || load<u8>(INBOX + <usize>OFF_FINISHED) != 0;
  setRemote(
    from, score,
    <i32>load<u16>(INBOX + <usize>OFF_COMBO),
    <i32>load<u16>(INBOX + <usize>OFF_MAX_COMBO),
    <i32>load<u16>(INBOX + <usize>OFF_CHAIN),
    <i32>load<u16>(INBOX + <usize>OFF_PERFECTS),
    judge > J_MISS ? 0 : judge,
    pose >= POSE_COUNT ? 0 : pose,
    level > FINISH_LEVEL ? 0 : level,
    finished,
    <i32>load<u8>(INBOX + <usize>OFF_SEQ),
    measure >= MEASURES ? 0 : measure,
  );
}

export function netHandle(from: i32, len: i32): void {
  const players = getPlayers();
  if (from < 0 || from >= players || from >= MAX_PLAYERS || from == getLocal()) { rejected++; return; }
  if (len < 1 || len > NET_BUFFER_SIZE) { rejected++; return; }
  const type = <i32>load<u8>(INBOX);
  if (type == PKT_STATE || type == MSG_FINAL) {
    applyState(from, len, type == MSG_FINAL);
    return;
  }
  if (type == MSG_HELLO) {
    if (!isHost() || len < HELLO_LEN) { rejected++; return; }
    const phase = getPhase();
    if (phase == PH_PLAY) sendStart(from, getSongMs());
    else sendLobby(from);
    return;
  }
  if (from != 0) { rejected++; return; }
  if (type == MSG_START) {
    if (len < START_LEN) { rejected++; return; }
    const song = <i32>load<u8>(INBOX + 1);
    const round = <i32>load<u8>(INBOX + 2);
    const elapsed = load<i32>(INBOX + 4);
    gotHost = true;
    if (song > 2 || round == 0 || elapsed < -60000 || elapsed > 600000) { rejected++; return; }
    if (getPhase() == PH_PLAY && round == getRound()) return;
    startSong(song, round, 0, <f64>elapsed);
    sendTimer = 0;
    return;
  }
  if (type == MSG_LOBBY) {
    if (len < LOBBY_LEN) { rejected++; return; }
    gotHost = true;
    const song = <i32>load<u8>(INBOX + 1);
    if (song <= 2 && getPhase() != PH_PLAY) setSong(song);
    if (getPhase() == PH_RESULT) toLobby();
    return;
  }
  rejected++;
}
