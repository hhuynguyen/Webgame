import type { PeerInfo } from '../api/protocol';
import { isRecord } from '../lib/guards';

export const IFRAME_PROTOCOL = 'webgame-iframe-v1';
const MAX_PACKET_BYTES = 1200;
const MAX_MESSAGE_BYTES = 16 * 1024;
const MAX_SAVE_BYTES = 256 * 1024;

export interface IframeInitPayload {
  gameId: string;
  localIndex: number;
  playerCount: number;
  seed: number;
  muted: boolean;
  players: ReadonlyArray<{ index: number; peerId: string; username: string }>;
}

export interface IframeBridgeOptions {
  init: Omit<IframeInitPayload, 'players'> & { players: readonly PeerInfo[] };
  onSend: (bytes: Uint8Array<ArrayBuffer>) => void;
  onSendReliable: (toIndex: number, bytes: Uint8Array<ArrayBuffer>) => void;
  onSave?: (bytes: Uint8Array<ArrayBuffer>) => void;
  onFps?: (fps: number) => void;
  onReady?: () => void;
  onExit: () => void;
}

export interface IframeBridge {
  deliverPacket(fromIndex: number, bytes: Uint8Array): void;
  deliverMessage(fromIndex: number, bytes: Uint8Array): void;
  setMuted(muted: boolean): void;
  dispose(): void;
}

function toBytes(value: unknown, maxLen: number): Uint8Array<ArrayBuffer> | null {
  let view: Uint8Array | null = null;
  if (value instanceof Uint8Array) view = value;
  else if (value instanceof ArrayBuffer) view = new Uint8Array(value);
  if (!view || view.byteLength === 0 || view.byteLength > maxLen) return null;
  const copy = new Uint8Array(new ArrayBuffer(view.byteLength));
  copy.set(view);
  return copy;
}

/** Connects a same-origin Emscripten/HTML iframe game to the Hub's P2P mesh and HUD. */
export function createIframeBridge(iframe: HTMLIFrameElement, options: IframeBridgeOptions): IframeBridge {
  let disposed = false;

  const postToFrame = (type: string, payload: Record<string, unknown>, transfer?: Transferable[]): void => {
    const target = iframe.contentWindow;
    if (disposed || !target) return;
    target.postMessage({ protocol: IFRAME_PROTOCOL, type, ...payload }, location.origin, transfer);
  };

  const sendInit = (): void => {
    postToFrame('init', {
      gameId: options.init.gameId,
      localIndex: options.init.localIndex,
      playerCount: options.init.playerCount,
      seed: options.init.seed,
      muted: options.init.muted,
      players: options.init.players.map((p, index) => ({
        index,
        peerId: p.peerId,
        username: p.username,
      })),
    });
  };

  const onMessage = (event: MessageEvent<unknown>): void => {
    if (disposed || event.origin !== location.origin || event.source !== iframe.contentWindow) return;
    const data = event.data;
    if (!isRecord(data) || data.protocol !== IFRAME_PROTOCOL || typeof data.type !== 'string') return;

    switch (data.type) {
      case 'ready':
        options.onReady?.();
        sendInit();
        break;
      case 'send': {
        const bytes = toBytes(data.bytes, MAX_PACKET_BYTES);
        if (bytes) options.onSend(bytes);
        break;
      }
      case 'send_reliable': {
        const toIndex = data.toIndex;
        if (typeof toIndex !== 'number' || !Number.isInteger(toIndex)) return;
        const bytes = toBytes(data.bytes, MAX_MESSAGE_BYTES);
        if (bytes) options.onSendReliable(toIndex, bytes);
        break;
      }
      case 'save': {
        const bytes = toBytes(data.bytes, MAX_SAVE_BYTES);
        if (bytes) options.onSave?.(bytes);
        break;
      }
      case 'fps':
        if (typeof data.fps === 'number' && Number.isFinite(data.fps) && data.fps >= 0) {
          options.onFps?.(Math.round(data.fps));
        }
        break;
      case 'exit':
        options.onExit();
        break;
    }
  };

  window.addEventListener('message', onMessage);

  return {
    deliverPacket(fromIndex, bytes) {
      const copy = toBytes(bytes, MAX_PACKET_BYTES);
      if (!copy) return;
      postToFrame('packet', { fromIndex, bytes: copy }, [copy.buffer]);
    },
    deliverMessage(fromIndex, bytes) {
      const copy = toBytes(bytes, MAX_MESSAGE_BYTES);
      if (!copy) return;
      postToFrame('message', { fromIndex, bytes: copy }, [copy.buffer]);
    },
    setMuted(muted) {
      postToFrame('muted', { muted });
    },
    dispose() {
      disposed = true;
      window.removeEventListener('message', onMessage);
    },
  };
}
