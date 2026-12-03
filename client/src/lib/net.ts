import { useEffect, useState } from 'react';
import type { PeerStatus } from '../engine/webrtc-peer';
import { getPeerMesh } from '../stores/roomStore';

const RTT_POLL_MS = 1000;
const RTT_GOOD_MS = 40;
const RTT_MID_MS = 100;

export type NetTone = 'good' | 'mid' | 'bad';

/** Telemetry color bucket: < 40 ms good, 40-100 ms mediocre, else bad. */
export function rttTone(rtt: number | null, status: PeerStatus): NetTone {
  if (status === 'closed') return 'bad';
  if (status === 'connecting') return 'mid';
  if (rtt === null) return status === 'relay' ? 'mid' : 'good';
  if (rtt < RTT_GOOD_MS) return 'good';
  return rtt <= RTT_MID_MS ? 'mid' : 'bad';
}

export const TONE_TEXT: Record<NetTone, string> = {
  good: 'text-net-good',
  mid: 'text-net-mid',
  bad: 'text-net-bad',
};

export const TONE_DOT: Record<NetTone, string> = {
  good: 'bg-net-good',
  mid: 'bg-net-mid',
  bad: 'bg-net-bad',
};

/** Polls WebRTC stats for each peer; null when relayed or unknown. */
export function useRtt(peerIds: readonly string[]): Record<string, number | null> {
  const [rtt, setRtt] = useState<Record<string, number | null>>({});
  const key = peerIds.join(',');

  useEffect(() => {
    const ids = key ? key.split(',') : [];
    if (ids.length === 0) {
      setRtt({});
      return;
    }
    let live = true;
    const poll = async () => {
      const mesh = getPeerMesh();
      const values = await Promise.all(ids.map((id) => mesh?.getRtt(id) ?? Promise.resolve(null)));
      if (!live) return;
      setRtt(Object.fromEntries(ids.map((id, i) => [id, values[i] ?? null])));
    };
    void poll();
    const timer = setInterval(() => void poll(), RTT_POLL_MS);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [key]);

  return rtt;
}
