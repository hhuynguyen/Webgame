import { useEffect, useState } from 'react';
import { isRecord } from './guards';

/** One row of the key hint bar: `keys` drawn as keycaps, `label` beside them. */
export interface ControlHint {
  keys: string[];
  label: string;
}

/** Optional presentation fields of game.json plus the Wasm download size. */
export interface GameMeta {
  tags: string[];
  controls: ControlHint[];
  wasmBytes: number | null;
}

const EMPTY_META: GameMeta = { tags: [], controls: [], wasmBytes: null };
const MAX_TAGS = 3;

const cache = new Map<string, Promise<GameMeta>>();

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

function parseControls(value: unknown): ControlHint[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item: unknown) => {
    if (!isRecord(item) || typeof item.label !== 'string') return [];
    const keys = stringList(item.keys);
    return keys.length > 0 ? [{ keys, label: item.label }] : [];
  });
}

async function wasmSize(url: string): Promise<number | null> {
  try {
    const response = await fetch(url, { method: 'HEAD' });
    const length = Number(response.headers.get('content-length'));
    return response.ok && length > 0 ? length : null;
  } catch {
    return null;
  }
}

async function loadMeta(manifestUrl: string): Promise<GameMeta> {
  try {
    const manifestAbsUrl = new URL(manifestUrl, location.href);
    const response = await fetch(manifestAbsUrl);
    if (!response.ok) return EMPTY_META;
    const json: unknown = await response.json();
    if (!isRecord(json)) return EMPTY_META;
    const wasmBytes = typeof json.wasm === 'string' ? await wasmSize(new URL(json.wasm, manifestAbsUrl).href) : null;
    return { tags: stringList(json.tags).slice(0, MAX_TAGS), controls: parseControls(json.controls), wasmBytes };
  } catch {
    return EMPTY_META;
  }
}

export function fetchGameMeta(manifestUrl: string): Promise<GameMeta> {
  let pending = cache.get(manifestUrl);
  if (!pending) {
    pending = loadMeta(manifestUrl);
    cache.set(manifestUrl, pending);
  }
  return pending;
}

export function useGameMeta(manifestUrl: string | undefined): GameMeta {
  const [meta, setMeta] = useState<GameMeta>(EMPTY_META);
  useEffect(() => {
    if (!manifestUrl) return;
    let live = true;
    void fetchGameMeta(manifestUrl).then((m) => {
      if (live) setMeta(m);
    });
    return () => {
      live = false;
    };
  }, [manifestUrl]);
  return meta;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
