// Player names supplied by Game Hub before the match starts.
import { tBytes, tNum, tStr } from "./host";
import { MAX_PLAYERS } from "./shared";

const NAME_CAP: i32 = 48;
const NAMES: usize = memory.data(NAME_CAP * MAX_PLAYERS);
const NAME_LEN = new StaticArray<i32>(MAX_PLAYERS);

export function setName(index: i32, src: usize, len: i32): void {
  if (index < 0 || index >= MAX_PLAYERS) return;
  const count = min(NAME_CAP, len);
  memory.copy(NAMES + <usize>(index * NAME_CAP), src, <usize>count);
  NAME_LEN[index] = count;
}

export function tName(index: i32, bots: bool): void {
  if (index < 0 || index >= MAX_PLAYERS) {
    tStr("?");
  } else if (bots && index > 0) {
    tStr("Bot ");
    tNum(index);
  } else if (NAME_LEN[index] > 0) {
    tBytes(NAMES + <usize>(index * NAME_CAP), NAME_LEN[index]);
  } else {
    tStr("Người chơi ");
    tNum(index + 1);
  }
}
