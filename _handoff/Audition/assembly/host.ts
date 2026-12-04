// Game Hub ABI v1 imports and a fixed scratch UTF-8 text buffer.
@external("env", "clear") export declare function hostClear(color: i32): void;
@external("env", "fill_rect") export declare function fillRect(x: f32, y: f32, w: f32, h: f32, color: i32): void;
@external("env", "fill_round_rect") export declare function fillRound(x: f32, y: f32, w: f32, h: f32, r: f32, color: i32): void;
@external("env", "stroke_round_rect") export declare function strokeRound(x: f32, y: f32, w: f32, h: f32, r: f32, width: f32, color: i32): void;
@external("env", "fill_ellipse") export declare function fillEllipse(cx: f32, cy: f32, rx: f32, ry: f32, color: i32): void;
@external("env", "stroke_ellipse") export declare function strokeEllipse(cx: f32, cy: f32, rx: f32, ry: f32, width: f32, color: i32): void;
@external("env", "draw_text") export declare function drawTextRaw(ptr: usize, len: i32, x: f32, y: f32, size: f32, color: i32): void;
@external("env", "draw_image") export declare function drawImage(id: i32, x: f32, y: f32, w: f32, h: f32): void;
@external("env", "draw_image_rot") export declare function drawImageRot(id: i32, cx: f32, cy: f32, w: f32, h: f32, angle: f32): void;
@external("env", "set_alpha") export declare function setAlpha(alpha: f32): void;
@external("env", "set_glow") export declare function setGlow(blur: f32, color: i32): void;
@external("env", "set_text_align") export declare function setTextAlign(align: i32): void;
@external("env", "set_font") export declare function setFont(style: i32): void;
@external("env", "set_text_max_width") export declare function setTextMaxWidth(width: f32): void;
@external("env", "set_origin") export declare function setOrigin(x: f32, y: f32): void;
@external("env", "play_sound") export declare function playSound(id: i32, param: i32): void;
@external("env", "net_send") export declare function netSend(ptr: usize, len: i32): void;
@external("env", "net_send_reliable") export declare function netSendReliable(to: i32, ptr: usize, len: i32): void;

export const ALIGN_LEFT: i32 = 0;
export const ALIGN_CENTER: i32 = 1;
export const ALIGN_RIGHT: i32 = 2;
export const FONT_MONO: i32 = 0;
export const FONT_BOLD: i32 = 1;
export const FONT_SANS: i32 = 2;

const TEXT_CAP: i32 = 256;
const TEXT_BUF: usize = memory.data(TEXT_CAP);
let textLen: i32 = 0;

export function tReset(): void {
  textLen = 0;
}

function tByte(value: i32): void {
  store<u8>(TEXT_BUF + <usize>textLen, <u8>value);
  textLen++;
}

export function tChar(code: i32): void {
  if (code < 0x80) {
    if (textLen + 1 <= TEXT_CAP) tByte(code);
  } else if (code < 0x800) {
    if (textLen + 2 > TEXT_CAP) return;
    tByte(0xc0 | (code >> 6));
    tByte(0x80 | (code & 0x3f));
  } else {
    if (textLen + 3 > TEXT_CAP) return;
    tByte(0xe0 | (code >> 12));
    tByte(0x80 | ((code >> 6) & 0x3f));
    tByte(0x80 | (code & 0x3f));
  }
}

export function tStr(value: string): void {
  for (let i = 0; i < value.length; i++) tChar(value.charCodeAt(i));
}

export function tBytes(ptr: usize, len: i32): void {
  if (len <= 0 || textLen + len > TEXT_CAP) return;
  memory.copy(TEXT_BUF + <usize>textLen, ptr, <usize>len);
  textLen += len;
}

export function tNum(value: i32): void {
  let number = value;
  if (number < 0) {
    tChar(45);
    number = -number;
  }
  let digits = 1;
  let power = 10;
  while (digits < 10 && power <= number) {
    digits++;
    power *= 10;
  }
  if (textLen + digits > TEXT_CAP) return;
  const start = textLen;
  textLen += digits;
  for (let i = digits - 1; i >= 0; i--) {
    store<u8>(TEXT_BUF + <usize>(start + i), <u8>(48 + number % 10));
    number /= 10;
  }
}

export function tDraw(x: f32, y: f32, size: f32, color: i32): void {
  drawTextRaw(TEXT_BUF, textLen, x, y, size, color);
}

export function text(value: string, x: f32, y: f32, size: f32, color: i32): void {
  tReset();
  tStr(value);
  tDraw(x, y, size, color);
}
