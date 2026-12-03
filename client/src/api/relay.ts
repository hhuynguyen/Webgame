// Binary relay frames through the signaling socket, used when a WebRTC link cannot open.
// Frame: [kind u8][peerId: 36 ASCII bytes][payload]. Outgoing peerId = target, incoming = sender.
// Keep in sync with server/src/signaling/relay.ts.

export const RELAY_KIND_GAME = 0;
export const RELAY_KIND_RELIABLE = 1;
export type RelayKind = typeof RELAY_KIND_GAME | typeof RELAY_KIND_RELIABLE;

const PEER_ID_LEN = 36;
const HEADER_LEN = 1 + PEER_ID_LEN;
export const RELAY_PAYLOAD_MAX = 16 * 1024;

export interface RelayFrame {
  kind: RelayKind;
  peerId: string;
  payload: ArrayBuffer;
}

export function encodeRelayFrame(kind: RelayKind, peerId: string, payload: Uint8Array): Uint8Array<ArrayBuffer> | null {
  if (peerId.length !== PEER_ID_LEN || payload.length > RELAY_PAYLOAD_MAX) return null;
  const frame = new Uint8Array(HEADER_LEN + payload.length);
  frame[0] = kind;
  for (let i = 0; i < PEER_ID_LEN; i++) frame[1 + i] = peerId.charCodeAt(i) & 0x7f;
  frame.set(payload, HEADER_LEN);
  return frame;
}

export function decodeRelayFrame(data: ArrayBuffer): RelayFrame | null {
  if (data.byteLength < HEADER_LEN) return null;
  const bytes = new Uint8Array(data);
  const kind = bytes[0];
  if (kind !== RELAY_KIND_GAME && kind !== RELAY_KIND_RELIABLE) return null;
  const peerId = String.fromCharCode(...bytes.subarray(1, HEADER_LEN));
  return { kind, peerId, payload: data.slice(HEADER_LEN) };
}
