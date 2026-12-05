import { isRecord } from '../lib/guards';

/**
 * Game plugin ABI v1 (see games/README.md).
 *
 * Imports provided under "env":
 *   clear(color: i32)
 *   fill_rect(x: f32, y: f32, w: f32, h: f32, color: i32)
 *   draw_text(ptr: i32, len: i32, x: f32, y: f32, size: f32, color: i32)
 *   net_send(ptr: i32, len: i32)            broadcast bytes to all peers
 *   log(ptr: i32, len: i32)
 *   now_ms(): f64
 *   set_alpha(alpha: f32)                    0..1, applies to following draws
 *   set_glow(blur: f32, color: i32)          shadow glow, blur 0 = off
 *   set_text_align(align: i32)               0 left, 1 center, 2 right
 *   set_font(style: i32)                     0 monospace, 1 bold display, 2 regular sans
 *   set_text_max_width(w: f32)               squeeze following text to w pixels, 0 = off
 *   set_origin(x: f32, y: f32)               translate following draws (screen shake)
 *   play_sound(id: i32, param: i32)          synthesized preset, see engine/audio.ts
 *   draw_image(id, x, y, w, h: f32)          image from game.json "assets" (index = id)
 *   draw_image_rot(id, cx, cy, w, h, angle)  same, centered on (cx, cy), rotated (radians)
 *   fill_round_rect(x, y, w, h, r: f32, color)
 *   stroke_round_rect(x, y, w, h, r, width: f32, color)
 *   fill_ellipse(cx, cy, rx, ry: f32, color)
 *   stroke_ellipse(cx, cy, rx, ry, width: f32, color)
 *   net_send_reliable(to: i32, ptr, len)     ordered + reliable; to = player index or -1 for all
 *   rand_u32(): i32                          crypto-strength random (not shared between peers)
 *   report_progress(stage: i32)              host only: the room cleared campaign stage `stage`
 *   abort(msg, file, line, col)              AssemblyScript runtime abort
 *   clear() also resets alpha, glow, align, font, max width and origin.
 *
 * Required exports:
 *   memory, game_init(local, count, seed), game_update(dtMs: f32), game_render(),
 *   game_input(mask), game_on_packet(fromIndex, len), net_buffer_ptr(), net_buffer_size()
 * Optional exports:
 *   game_pointer(x: f32, y: f32, buttons: i32)
 *   game_on_message(fromIndex, len)   reliable message in the net buffer (else game_on_packet)
 *   game_player_name(index, len)      UTF-8 player name in the net buffer, called after game_init
 *   game_player_progress(index, stage) highest stage the player cleared on their account
 */
export const ABI_VERSION = 1;
const MAX_PACKET_BYTES = 1200; // stay below typical SCTP/MTU limits
const MAX_MESSAGE_BYTES = 16 * 1024;
const MAX_SAVE_BYTES = 256 * 1024;
const MAX_NAME_BYTES = 48;
const MAX_ASSETS = 64;
const MAX_BACKING_WIDTH = 2880;
const SVG_RASTER_SCALE = 3;

export type GameRuntime = 'wasm' | 'iframe';

export interface GameManifest {
  abi: number;
  runtime: GameRuntime;
  id: string;
  name: string;
  version: string;
  description: string;
  wasm: string;
  entry?: string;
  canvas: { width: number; height: number };
  maxPlayers: number;
  /** Image files relative to game.json, preloaded before init; draw_image ids are indexes. */
  assets: string[];
}

export interface GameHost {
  canvas: HTMLCanvasElement;
  /** Broadcast one packet to peers. The bytes are a private copy. */
  send: (bytes: Uint8Array<ArrayBuffer>) => void;
  /** Plays a synthesized sound preset. */
  playSound?: (id: number, param: number) => void;
  /** Reliable, ordered message to one player index, or to everyone when `toIndex` is -1. */
  sendReliable?: (toIndex: number, bytes: Uint8Array<ArrayBuffer>) => void;
  /** Persists a game save snapshot to the server. */
  onSave?: (bytes: Uint8Array<ArrayBuffer>) => void;
  /** The room cleared a campaign stage (sent by the host's game). */
  onProgress?: (stage: number) => void;
}

const FONT_FAMILY = [
  '{size}px ui-monospace, SFMono-Regular, Menlo, monospace',
  '800 {size}px system-ui, "Segoe UI", sans-serif',
  '500 {size}px system-ui, "Segoe UI", sans-serif',
] as const;
const TEXT_ALIGN: readonly CanvasTextAlign[] = ['left', 'center', 'right'];

export interface GameInstance {
  readonly manifest: GameManifest;
  init(localIndex: number, playerCount: number, seed: number, names?: readonly string[]): void;
  /** Tells the game each player's cleared campaign stage; call after init. */
  setProgress(progress: readonly number[]): void;
  update(dtMs: number): void;
  render(): void;
  setInput(mask: number): void;
  setPointer(x: number, y: number, buttons: number): void;
  deliverPacket(fromIndex: number, bytes: Uint8Array): void;
  deliverMessage(fromIndex: number, bytes: Uint8Array): void;
  loadSave(bytes: Uint8Array): void;
  shouldExit(): boolean;
  dispose(): void;
}

type WasmFn = (...args: number[]) => unknown;

function isWasmFn(value: unknown): value is WasmFn {
  return typeof value === 'function';
}

function positiveInt(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null;
}

function isSafeRelativePath(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && !value.includes('..') && !/^[a-z]+:/i.test(value);
}

function parseAssets(value: unknown): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > MAX_ASSETS) {
    throw new Error(`game.json: "assets" must be an array of at most ${MAX_ASSETS} paths`);
  }
  return value.map((item: unknown) => {
    if (!isSafeRelativePath(item)) {
      throw new Error('game.json: "assets" entries must be relative paths inside the game folder');
    }
    return item;
  });
}

function parseManifest(value: unknown): GameManifest {
  if (!isRecord(value)) throw new Error('game.json: not an object');
  const { abi, runtime: rawRuntime, id, name, version, description, wasm, entry, canvas, maxPlayers, assets } = value;
  if (abi !== ABI_VERSION) throw new Error(`game.json: unsupported abi ${String(abi)}, expected ${ABI_VERSION}`);
  const runtime: GameRuntime = rawRuntime === undefined || rawRuntime === 'wasm'
    ? 'wasm'
    : rawRuntime === 'iframe'
      ? 'iframe'
      : (() => {
          throw new Error(`game.json: unsupported runtime ${String(rawRuntime)}`);
        })();
  if (typeof id !== 'string' || typeof name !== 'string') {
    throw new Error('game.json: "id" and "name" are required strings');
  }
  if (runtime === 'wasm' && typeof wasm !== 'string') {
    throw new Error('game.json: "wasm" is required for wasm runtime');
  }
  if (runtime === 'iframe' && !isSafeRelativePath(entry)) {
    throw new Error('game.json: "entry" must be a relative path for iframe runtime');
  }
  const width = isRecord(canvas) ? positiveInt(canvas.width) : null;
  const height = isRecord(canvas) ? positiveInt(canvas.height) : null;
  if (!width || !height) throw new Error('game.json: "canvas.width/height" must be positive integers');
  return {
    abi,
    runtime,
    id,
    name,
    version: typeof version === 'string' ? version : '0.0.0',
    description: typeof description === 'string' ? description : '',
    wasm: typeof wasm === 'string' ? wasm : '',
    entry: typeof entry === 'string' ? entry : undefined,
    canvas: { width, height },
    maxPlayers: positiveInt(maxPlayers) ?? 8,
    assets: parseAssets(assets),
  };
}

interface GameExports {
  memory: WebAssembly.Memory;
  game_init: WasmFn;
  game_update: WasmFn;
  game_render: WasmFn;
  game_input: WasmFn;
  game_on_packet: WasmFn;
  net_buffer_ptr: WasmFn;
  net_buffer_size: WasmFn;
  game_pointer: WasmFn | null;
  game_on_message: WasmFn | null;
  game_player_name: WasmFn | null;
  game_player_progress: WasmFn | null;
  game_load_save: WasmFn | null;
  game_should_exit: WasmFn | null;
  save_buffer_ptr: WasmFn | null;
  save_buffer_size: WasmFn | null;
}

function readExports(exports: WebAssembly.Exports): GameExports {
  const fn = (name: string): WasmFn => {
    const value: unknown = exports[name];
    if (!isWasmFn(value)) throw new Error(`game.wasm: missing export "${name}"`);
    return value;
  };
  const memory = exports.memory;
  if (!(memory instanceof WebAssembly.Memory)) throw new Error('game.wasm: missing export "memory"');
  const optional = (name: string): WasmFn | null => {
    const value: unknown = exports[name];
    return isWasmFn(value) ? value : null;
  };
  return {
    memory,
    game_init: fn('game_init'),
    game_update: fn('game_update'),
    game_render: fn('game_render'),
    game_input: fn('game_input'),
    game_on_packet: fn('game_on_packet'),
    net_buffer_ptr: fn('net_buffer_ptr'),
    net_buffer_size: fn('net_buffer_size'),
    game_pointer: optional('game_pointer'),
    game_on_message: optional('game_on_message'),
    game_player_name: optional('game_player_name'),
    game_player_progress: optional('game_player_progress'),
    game_load_save: optional('game_load_save'),
    game_should_exit: optional('game_should_exit'),
    save_buffer_ptr: optional('save_buffer_ptr'),
    save_buffer_size: optional('save_buffer_size'),
  };
}

async function instantiate(
  url: string,
  imports: WebAssembly.Imports,
): Promise<WebAssembly.Instance> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Cannot load ${url}: HTTP ${response.status}`);
  const isWasmMime = response.headers.get('content-type')?.startsWith('application/wasm') ?? false;
  if (isWasmMime) {
    const { instance } = await WebAssembly.instantiateStreaming(response, imports);
    return instance;
  }
  const { instance } = await WebAssembly.instantiate(await response.arrayBuffer(), imports);
  return instance;
}

type GameImage = HTMLImageElement | HTMLCanvasElement;

async function loadImage(url: string): Promise<GameImage> {
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  try {
    await img.decode();
  } catch {
    throw new Error(`Cannot load image ${url}`);
  }
  if (!new URL(url).pathname.endsWith('.svg')) return img;
  // Vector art is rasterized once at high resolution so HiDPI and upscaled draws stay sharp.
  const baseW = img.naturalWidth || 1;
  const baseH = img.naturalHeight || 1;
  const scale = Math.max(1, Math.min(SVG_RASTER_SCALE, MAX_BACKING_WIDTH / baseW));
  const raster = document.createElement('canvas');
  raster.width = Math.max(1, Math.round(baseW * scale));
  raster.height = Math.max(1, Math.round(baseH * scale));
  img.width = raster.width;
  img.height = raster.height;
  const rctx = raster.getContext('2d');
  if (rctx) {
    rctx.imageSmoothingEnabled = true;
    rctx.imageSmoothingQuality = 'high';
    rctx.drawImage(img, 0, 0, raster.width, raster.height);
  }
  return raster;
}

export async function fetchManifest(manifestUrl: string): Promise<GameManifest> {
  const response = await fetch(manifestUrl);
  if (!response.ok) throw new Error(`Cannot load ${manifestUrl}: HTTP ${response.status}`);
  const data: unknown = await response.json();
  return parseManifest(data);
}

/** Loads `game.json`, instantiates its Wasm module, and binds it to a canvas and the network. */
export async function loadGame(manifestUrl: string, host: GameHost): Promise<GameInstance> {
  const manifestAbsUrl = new URL(manifestUrl, location.href);
  const manifest = await fetchManifest(manifestAbsUrl.href);
  if (manifest.runtime !== 'wasm') {
    throw new Error(`Manifest runtime "${manifest.runtime}" cannot be started with loadGame()`);
  }
  const wasmUrl = new URL(manifest.wasm, manifestAbsUrl).href;
  const images: GameImage[] = await Promise.all(
    manifest.assets.map((asset) => loadImage(new URL(asset, manifestAbsUrl).href)),
  );

  const { canvas } = host;
  const logicalW = manifest.canvas.width;
  const logicalH = manifest.canvas.height;
  const maxW = Math.max(logicalW, MAX_BACKING_WIDTH);
  const aspect = logicalW / logicalH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  let scaleX = 1;
  let scaleY = 1;
  let needsResize = true;

  const applyContextDefaults = (): void => {
    ctx.textBaseline = 'alphabetic';
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
  };

  const syncCanvasSize = (): void => {
    if (!needsResize) return;
    needsResize = false;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const desiredW = rect.width > 0 ? rect.width * dpr : logicalW * dpr;
    const targetW = Math.min(maxW, Math.max(logicalW, Math.round(desiredW)));
    const targetH = Math.max(logicalH, Math.round(targetW / aspect));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
      applyContextDefaults();
    }
    scaleX = canvas.width / logicalW;
    scaleY = canvas.height / logicalH;
  };

  const markResize = (): void => {
    needsResize = true;
  };
  const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(markResize) : null;
  resizeObserver?.observe(canvas);
  window.addEventListener('resize', markResize);

  syncCanvasSize();
  applyContextDefaults();

  // Set after instantiation; imports are only called from exported functions.
  let memory: WebAssembly.Memory | null = null;
  const decoder = new TextDecoder();
  const colorCache = new Map<number, string>();

  const bytes = (ptr: number, len: number): Uint8Array<ArrayBuffer> => {
    if (!memory) throw new Error('Wasm memory not ready');
    // Re-create the view each call: memory.grow() detaches old buffers.
    return new Uint8Array(memory.buffer, ptr >>> 0, len >>> 0);
  };
  const css = (color: number): string => {
    const rgb = color & 0xffffff;
    let value = colorCache.get(rgb);
    if (value === undefined) {
      value = `#${rgb.toString(16).padStart(6, '0')}`;
      colorCache.set(rgb, value);
    }
    return value;
  };

  let fontStyle = 0;
  let maxTextWidth = 0;
  const resetDrawState = (): void => {
    maxTextWidth = 0;
    ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
    ctx.shadowColor = 'transparent';
    ctx.textAlign = 'left';
    fontStyle = 0;
  };
  const readString = (ptr: number, len: number): string => decoder.decode(bytes(ptr, len));
  // AssemblyScript strings: UTF-16LE, byte length stored as u32 right before the data.
  const utf16 = new TextDecoder('utf-16le');
  const readAsString = (ptr: number): string => {
    if (!memory || ptr < 4) return '?';
    try {
      const byteLength = new DataView(memory.buffer).getUint32(ptr - 4, true);
      return utf16.decode(bytes(ptr, Math.min(byteLength, 512)));
    } catch {
      return '?';
    }
  };

  const roundRect = (x: number, y: number, w: number, h: number, r: number): void => {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2)));
  };
  const ellipse = (cx: number, cy: number, rx: number, ry: number): void => {
    ctx.beginPath();
    ctx.ellipse(cx, cy, Math.max(rx, 0), Math.max(ry, 0), 0, 0, Math.PI * 2);
  };
  const random = new Uint32Array(1);

  const env = {
    clear(color: number): void {
      resetDrawState();
      ctx.fillStyle = css(color);
      ctx.fillRect(0, 0, logicalW, logicalH);
    },
    set_alpha(alpha: number): void {
      ctx.globalAlpha = Math.min(Math.max(alpha, 0), 1);
    },
    set_glow(blur: number, color: number): void {
      ctx.shadowBlur = Math.max(blur, 0) * scaleX;
      ctx.shadowColor = blur > 0 ? css(color) : 'transparent';
    },
    set_text_align(align: number): void {
      ctx.textAlign = TEXT_ALIGN[align] ?? 'left';
    },
    set_font(style: number): void {
      fontStyle = style === 1 || style === 2 ? style : 0;
    },
    set_origin(x: number, y: number): void {
      ctx.setTransform(scaleX, 0, 0, scaleY, x * scaleX, y * scaleY);
    },
    set_text_max_width(width: number): void {
      maxTextWidth = Math.max(width, 0);
    },
    play_sound(id: number, param: number): void {
      host.playSound?.(id, param);
    },
    abort(msgPtr: number, filePtr: number, line: number, column: number): void {
      throw new Error(
        `[game:${manifest.id}] abort: ${readAsString(msgPtr)} (${readAsString(filePtr)}:${line}:${column})`,
      );
    },
    fill_rect(x: number, y: number, w: number, h: number, color: number): void {
      ctx.fillStyle = css(color);
      ctx.fillRect(x, y, w, h);
    },
    draw_text(ptr: number, len: number, x: number, y: number, size: number, color: number): void {
      ctx.fillStyle = css(color);
      ctx.font = FONT_FAMILY[fontStyle]?.replace('{size}', String(size)) ?? FONT_FAMILY[0];
      const value = readString(ptr, len);
      if (maxTextWidth > 0) ctx.fillText(value, x, y, maxTextWidth);
      else ctx.fillText(value, x, y);
    },
    draw_image(id: number, x: number, y: number, w: number, h: number): void {
      const img = images[id];
      if (img && w > 0 && h > 0) ctx.drawImage(img, x, y, w, h);
    },
    draw_image_rot(id: number, cx: number, cy: number, w: number, h: number, angle: number): void {
      const img = images[id];
      if (!img || w <= 0 || h <= 0) return;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
      ctx.restore();
    },
    fill_round_rect(x: number, y: number, w: number, h: number, r: number, color: number): void {
      ctx.fillStyle = css(color);
      roundRect(x, y, w, h, r);
      ctx.fill();
    },
    stroke_round_rect(x: number, y: number, w: number, h: number, r: number, width: number, color: number): void {
      ctx.strokeStyle = css(color);
      ctx.lineWidth = width;
      roundRect(x, y, w, h, r);
      ctx.stroke();
    },
    fill_ellipse(cx: number, cy: number, rx: number, ry: number, color: number): void {
      ctx.fillStyle = css(color);
      ellipse(cx, cy, rx, ry);
      ctx.fill();
    },
    stroke_ellipse(cx: number, cy: number, rx: number, ry: number, width: number, color: number): void {
      ctx.strokeStyle = css(color);
      ctx.lineWidth = width;
      ellipse(cx, cy, rx, ry);
      ctx.stroke();
    },
    net_send_reliable(to: number, ptr: number, len: number): void {
      if (len <= 0 || len > MAX_MESSAGE_BYTES) return;
      host.sendReliable?.(to, bytes(ptr, len).slice());
    },
    rand_u32(): number {
      crypto.getRandomValues(random);
      return random[0] | 0;
    },
    net_send(ptr: number, len: number): void {
      if (len <= 0 || len > MAX_PACKET_BYTES) return;
      host.send(bytes(ptr, len).slice());
    },
    report_progress(stage: number): void {
      if (Number.isInteger(stage) && stage >= 1) host.onProgress?.(stage);
    },
    save_state(ptr: number, len: number): void {
      if (len <= 0 || len > MAX_SAVE_BYTES) return;
      host.onSave?.(bytes(ptr, len).slice());
    },
    log(ptr: number, len: number): void {
      console.log(`[game:${manifest.id}]`, readString(ptr, len));
    },
    now_ms(): number {
      return performance.now();
    },
  };

  const instance = await instantiate(wasmUrl, { env });
  const game = readExports(instance.exports);
  memory = game.memory;

  const writeNetBuffer = (data: Uint8Array): boolean => {
    const ptr = Number(game.net_buffer_ptr());
    const capacity = Number(game.net_buffer_size());
    if (data.length === 0 || data.length > capacity) return false;
    bytes(ptr, data.length).set(data);
    return true;
  };
  const encoder = new TextEncoder();

  return {
    manifest,
    init(localIndex, playerCount, seed, names) {
      game.game_init(localIndex, playerCount, seed | 0);
      const setName = game.game_player_name;
      if (!setName || !names) return;
      names.forEach((name, index) => {
        let utf8 = encoder.encode(name);
        // Cut on a character boundary so the game never sees half a UTF-8 sequence.
        while (utf8.length > MAX_NAME_BYTES) utf8 = encoder.encode((name = name.slice(0, -1)));
        if (writeNetBuffer(utf8)) setName(index, utf8.length);
      });
    },
    setProgress(progress) {
      const setStage = game.game_player_progress;
      if (!setStage) return;
      progress.forEach((stage, index) => setStage(index, stage | 0));
    },
    update(dtMs) {
      game.game_update(dtMs);
    },
    render() {
      syncCanvasSize();
      game.game_render();
    },
    setInput(mask) {
      game.game_input(mask | 0);
    },
    setPointer(x, y, buttons) {
      game.game_pointer?.(x, y, buttons | 0);
    },
    deliverPacket(fromIndex, packet) {
      if (writeNetBuffer(packet)) game.game_on_packet(fromIndex, packet.length);
    },
    deliverMessage(fromIndex, message) {
      if (!writeNetBuffer(message)) return;
      (game.game_on_message ?? game.game_on_packet)(fromIndex, message.length);
    },
    loadSave(saveBytes) {
      if (!game.game_load_save) return;
      const ptr = Number(game.save_buffer_ptr ? game.save_buffer_ptr() : game.net_buffer_ptr());
      const cap = Number(game.save_buffer_size ? game.save_buffer_size() : game.net_buffer_size());
      if (saveBytes.length === 0 || saveBytes.length > cap) return;
      bytes(ptr, saveBytes.length).set(saveBytes);
      game.game_load_save(saveBytes.length);
    },
    shouldExit() {
      return Number(game.game_should_exit?.() ?? 0) !== 0;
    },
    dispose() {
      resizeObserver?.disconnect();
      window.removeEventListener('resize', markResize);
    },
  };
}
