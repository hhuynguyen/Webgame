// Player names (UTF-8 bytes copied in by the host) and cleared-chapter progress.
import { MAX_PLAYERS } from "./data";
import { tBytes, tNum, tStr } from "./host";

const NAME_CAP: i32 = 48;
const NAMES: usize = memory.data(48 * 4);
const nameLen = new StaticArray<i32>(MAX_PLAYERS);
/** Highest chapter each player has cleared on their account (0 = none). */
export const progress = new StaticArray<i32>(MAX_PLAYERS);

export function setName(index: i32, src: usize, len: i32): void {
  if (index < 0 || index >= MAX_PLAYERS) return;
  const n = min(len, NAME_CAP);
  memory.copy(NAMES + <usize>(index * NAME_CAP), src, <usize>n);
  nameLen[index] = n;
}

export function setProgress(index: i32, value: i32): void {
  if (index < 0 || index >= MAX_PLAYERS) return;
  progress[index] = max(0, value);
}

export function tName(p: i32): void {
  if (p < 0 || p >= MAX_PLAYERS) {
    tStr("?");
    return;
  }
  if (nameLen[p] > 0) {
    tBytes(NAMES + <usize>(p * NAME_CAP), nameLen[p]);
  } else {
    tStr("Người chơi ");
    tNum(p + 1);
  }
}
