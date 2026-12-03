// Binary relay frames for peers whose WebRTC link cannot open (strict NAT and no TURN).
// Frame: [kind u8][peerId: 36 ASCII bytes][payload]. From a client the peerId names the
// target; the server rewrites it to the sender before forwarding.
// Keep in sync with client/src/api/relay.ts.

export const RELAY_KIND_GAME = 0;
export const RELAY_KIND_RELIABLE = 1;
export const RELAY_PEER_ID_LEN = 36;
export const RELAY_HEADER_LEN = 1 + RELAY_PEER_ID_LEN;
export const RELAY_PAYLOAD_MAX = 16 * 1024;

export interface RelayFrame {
  kind: number;
  peerId: string;
  payload: Buffer;
}

const PEER_ID_RE = /^[0-9a-f-]{36}$/;

export function parseRelayFrame(data: Buffer): RelayFrame | null {
  if (data.length < RELAY_HEADER_LEN || data.length > RELAY_HEADER_LEN + RELAY_PAYLOAD_MAX) return null;
  const kind = data[0];
  if (kind !== RELAY_KIND_GAME && kind !== RELAY_KIND_RELIABLE) return null;
  const peerId = data.toString('latin1', 1, RELAY_HEADER_LEN);
  if (!PEER_ID_RE.test(peerId)) return null;
  return { kind, peerId, payload: data.subarray(RELAY_HEADER_LEN) };
}

export function encodeRelayFrame(kind: number, peerId: string, payload: Buffer): Buffer {
  const frame = Buffer.allocUnsafe(RELAY_HEADER_LEN + payload.length);
  frame[0] = kind;
  frame.write(peerId, 1, RELAY_PEER_ID_LEN, 'latin1');
  payload.copy(frame, RELAY_HEADER_LEN);
  return frame;
}

/** Turns ws RawData (Buffer, ArrayBuffer or fragments) into one Buffer. */
export function toBuffer(raw: Buffer | ArrayBuffer | Buffer[]): Buffer {
  if (Array.isArray(raw)) return Buffer.concat(raw);
  if (raw instanceof ArrayBuffer) return Buffer.from(raw);
  return raw;
}
