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
 *
 * Required exports:
 *   memory, game_init(local, count, seed), game_update(dtMs: f32), game_render(),
 *   game_input(mask), game_on_packet(fromIndex, len), net_buffer_ptr(), net_buffer_size()
 * Optional exports:
 *   game_pointer(x: f32, y: f32, buttons: i32)
 */
export const ABI_VERSION = 1;
const MAX_PACKET_BYTES = 1200; // stay below typical SCTP/MTU limits

export interface GameManifest {
  abi: number;
  id: string;
  name: string;
  version: string;
  description: string;
  wasm: string;
  canvas: { width: number; height: number };
  maxPlayers: number;
}

export interface GameHost {
  canvas: HTMLCanvasElement;
  /** Broadcast one packet to peers. The bytes are a private copy. */
  send: (bytes: Uint8Array<ArrayBuffer>) => void;
}

export interface GameInstance {
  readonly manifest: GameManifest;
  init(localIndex: number, playerCount: number, seed: number): void;
  update(dtMs: number): void;
  render(): void;
  setInput(mask: number): void;
  setPointer(x: number, y: number, buttons: number): void;
  deliverPacket(fromIndex: number, bytes: Uint8Array): void;
}

type WasmFn = (...args: number[]) => unknown;

function isWasmFn(value: unknown): value is WasmFn {
  return typeof value === 'function';
}

function positiveInt(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null;
}

function parseManifest(value: unknown): GameManifest {
  if (!isRecord(value)) throw new Error('game.json: not an object');
  const { abi, id, name, version, description, wasm, canvas, maxPlayers } = value;
  if (abi !== ABI_VERSION) throw new Error(`game.json: unsupported abi ${String(abi)}, expected ${ABI_VERSION}`);
  if (typeof id !== 'string' || typeof name !== 'string' || typeof wasm !== 'string') {
    throw new Error('game.json: "id", "name" and "wasm" are required strings');
  }
  const width = isRecord(canvas) ? positiveInt(canvas.width) : null;
  const height = isRecord(canvas) ? positiveInt(canvas.height) : null;
  if (!width || !height) throw new Error('game.json: "canvas.width/height" must be positive integers');
  return {
    abi,
    id,
    name,
    version: typeof version === 'string' ? version : '0.0.0',
    description: typeof description === 'string' ? description : '',
    wasm,
    canvas: { width, height },
    maxPlayers: positiveInt(maxPlayers) ?? 8,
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
}

function readExports(exports: WebAssembly.Exports): GameExports {
  const fn = (name: string): WasmFn => {
    const value: unknown = exports[name];
    if (!isWasmFn(value)) throw new Error(`game.wasm: missing export "${name}"`);
    return value;
  };
  const memory = exports.memory;
  if (!(memory instanceof WebAssembly.Memory)) throw new Error('game.wasm: missing export "memory"');
  const pointer: unknown = exports.game_pointer;
  return {
    memory,
    game_init: fn('game_init'),
    game_update: fn('game_update'),
    game_render: fn('game_render'),
    game_input: fn('game_input'),
    game_on_packet: fn('game_on_packet'),
    net_buffer_ptr: fn('net_buffer_ptr'),
    net_buffer_size: fn('net_buffer_size'),
    game_pointer: isWasmFn(pointer) ? pointer : null,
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
  const wasmUrl = new URL(manifest.wasm, manifestAbsUrl).href;

  const { canvas } = host;
  canvas.width = manifest.canvas.width;
  canvas.height = manifest.canvas.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  ctx.textBaseline = 'alphabetic';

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

  const env = {
    clear(color: number): void {
      ctx.fillStyle = css(color);
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    },
    fill_rect(x: number, y: number, w: number, h: number, color: number): void {
      ctx.fillStyle = css(color);
      ctx.fillRect(x, y, w, h);
    },
    draw_text(ptr: number, len: number, x: number, y: number, size: number, color: number): void {
      ctx.fillStyle = css(color);
      ctx.font = `${size}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      ctx.fillText(decoder.decode(bytes(ptr, len)), x, y);
    },
    net_send(ptr: number, len: number): void {
      if (len <= 0 || len > MAX_PACKET_BYTES) return;
      host.send(bytes(ptr, len).slice());
    },
    log(ptr: number, len: number): void {
      console.log(`[game:${manifest.id}]`, decoder.decode(bytes(ptr, len)));
    },
    now_ms(): number {
      return performance.now();
    },
  };

  const instance = await instantiate(wasmUrl, { env });
  const game = readExports(instance.exports);
  memory = game.memory;

  return {
    manifest,
    init(localIndex, playerCount, seed) {
      game.game_init(localIndex, playerCount, seed | 0);
    },
    update(dtMs) {
      game.game_update(dtMs);
    },
    render() {
      game.game_render();
    },
    setInput(mask) {
      game.game_input(mask | 0);
    },
    setPointer(x, y, buttons) {
      game.game_pointer?.(x, y, buttons | 0);
    },
    deliverPacket(fromIndex, packet) {
      const ptr = Number(game.net_buffer_ptr());
      const capacity = Number(game.net_buffer_size());
      if (packet.length === 0 || packet.length > capacity) return;
      bytes(ptr, packet.length).set(packet);
      game.game_on_packet(fromIndex, packet.length);
    },
  };
}
