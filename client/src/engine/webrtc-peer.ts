import type { IceCandidate, IceServerConfig, SignalPayload } from '../api/protocol';
import { RELAY_KIND_GAME, RELAY_KIND_RELIABLE, type RelayKind } from '../api/relay';

/** 'relay': no direct link, packets go through the signaling server. */
export type PeerStatus = 'connecting' | 'open' | 'relay' | 'closed';
export type PacketHandler = (fromPeerId: string, data: ArrayBuffer) => void;
export type MessageHandler = PacketHandler;

export interface PeerMeshEvents {
  sendSignal: (to: string, payload: SignalPayload) => void;
  /** Sends one packet through the server relay. Game packets may be dropped. */
  sendRelay: (to: string, kind: RelayKind, data: Uint8Array<ArrayBuffer>) => void;
  statusChange: (peerId: string, status: PeerStatus) => void;
}

// Peers that cannot open a direct link in this time switch to the server relay.
const RELAY_FALLBACK_MS = 6000;
// Debug switch: localStorage['hub.forceRelay'] = '1' skips WebRTC (tests the relay path).
const FORCE_RELAY_KEY = 'hub.forceRelay';

function forceRelay(): boolean {
  try {
    return localStorage.getItem(FORCE_RELAY_KEY) === '1';
  } catch {
    return false;
  }
}
const CHANNEL_LABEL = 'game';
// UDP-like semantics: no ordering, no retransmits.
const CHANNEL_OPTIONS: RTCDataChannelInit = { ordered: false, maxRetransmits: 0 };
// Drop outgoing packets instead of queueing when a peer cannot keep up.
const MAX_BUFFERED_BYTES = 64 * 1024;
// Second channel for turn-based games: TCP-like, ordered and retransmitted.
const RELIABLE_LABEL = 'reliable';
const RELIABLE_OPTIONS: RTCDataChannelInit = { ordered: true };
// Messages sent before the reliable channel opens wait here (per peer).
const MAX_RELIABLE_QUEUE = 256;

interface PeerLink {
  readonly pc: RTCPeerConnection;
  channel: RTCDataChannel | null;
  reliable: RTCDataChannel | null;
  reliableQueue: Uint8Array<ArrayBuffer>[];
  /** Sticky: once relayed, a link never switches back (keeps reliable messages in order). */
  relay: boolean;
  fallbackTimer: ReturnType<typeof setTimeout> | null;
  remoteDescriptionSet: boolean;
  pendingCandidates: IceCandidate[];
  status: PeerStatus;
}

function toIceCandidate(init: RTCIceCandidateInit): IceCandidate {
  return {
    candidate: init.candidate ?? '',
    sdpMid: init.sdpMid ?? null,
    sdpMLineIndex: init.sdpMLineIndex ?? null,
    usernameFragment: init.usernameFragment ?? null,
  };
}

/**
 * Full-mesh WebRTC between room members. The member who joined later sends
 * the offer, so two peers never offer to each other at the same time.
 * A link that cannot open (strict NAT, no TURN) falls back to the server relay.
 */
export class PeerMesh {
  private readonly selfId: string;
  private readonly events: PeerMeshEvents;
  private readonly iceServers: RTCIceServer[];
  private readonly links = new Map<string, PeerLink>();
  private members = new Set<string>();
  private packetHandler: PacketHandler | null = null;
  private messageHandler: MessageHandler | null = null;

  constructor(selfId: string, iceServers: readonly IceServerConfig[], events: PeerMeshEvents) {
    this.selfId = selfId;
    this.events = events;
    this.iceServers = iceServers.map((s) => ({ ...s }));
  }

  setPacketHandler(handler: PacketHandler | null): void {
    this.packetHandler = handler;
  }

  setMessageHandler(handler: MessageHandler | null): void {
    this.messageHandler = handler;
  }

  /** Round-trip time of the direct link in ms; null when relayed, not open, or unknown. */
  async getRtt(peerId: string): Promise<number | null> {
    const link = this.links.get(peerId);
    if (!link || link.relay || link.status !== 'open') return null;
    try {
      const stats = await link.pc.getStats();
      for (const report of stats.values() as IterableIterator<RTCStats>) {
        if (report.type !== 'candidate-pair') continue;
        const pair = report as RTCIceCandidatePairStats;
        if (pair.nominated && pair.state === 'succeeded' && typeof pair.currentRoundTripTime === 'number') {
          return Math.round(pair.currentRoundTripTime * 1000);
        }
      }
    } catch {
      // Connection closed mid-call.
    }
    return null;
  }

  /** Reconciles links with the room's member list (ordered by join time). */
  sync(memberIds: readonly string[]): void {
    const selfIndex = memberIds.indexOf(this.selfId);
    if (selfIndex === -1) return;

    const wanted = new Set(memberIds);
    this.members = wanted;
    for (const peerId of [...this.links.keys()]) {
      if (!wanted.has(peerId)) this.drop(peerId);
    }
    memberIds.forEach((peerId, index) => {
      if (peerId === this.selfId || this.links.has(peerId)) return;
      if (selfIndex > index) void this.initiate(peerId);
    });
  }

  async handleSignal(from: string, payload: SignalPayload): Promise<void> {
    try {
      if (payload.kind === 'candidate') {
        const link = this.links.get(from);
        if (!link) return;
        if (link.remoteDescriptionSet) await link.pc.addIceCandidate(payload.candidate);
        else link.pendingCandidates.push(payload.candidate);
        return;
      }

      const { description } = payload;
      if (description.type === 'offer') {
        const link = this.links.get(from) ?? this.createLink(from);
        await this.applyRemoteDescription(link, description);
        await link.pc.setLocalDescription(await link.pc.createAnswer());
        this.sendLocalDescription(from, link.pc);
      } else {
        const link = this.links.get(from);
        if (link) await this.applyRemoteDescription(link, description);
      }
    } catch (err) {
      console.warn(`[webrtc] signal from ${from} failed`, err);
    }
  }

  /** A relayed packet from `from` arrived through the signaling socket. */
  handleRelay(from: string, kind: RelayKind, data: ArrayBuffer): void {
    let link = this.links.get(from);
    if (!link) {
      // The offer never arrived but the peer is relaying already: answer on the relay.
      if (from === this.selfId || !this.members.has(from)) return;
      link = this.createLink(from);
    }
    // The other side gave up on the direct link: follow it, so both directions match.
    if (!link.relay) this.enableRelay(from, link);
    if (kind === RELAY_KIND_GAME) this.packetHandler?.(from, data);
    else this.messageHandler?.(from, data);
  }

  /** Sends one binary packet to every open peer. Returns how many peers received it. */
  broadcast(data: Uint8Array<ArrayBuffer>): number {
    let sent = 0;
    for (const [peerId, link] of this.links) {
      if (link.relay) {
        this.events.sendRelay(peerId, RELAY_KIND_GAME, data);
        sent++;
        continue;
      }
      const channel = link.channel;
      if (channel?.readyState !== 'open' || channel.bufferedAmount > MAX_BUFFERED_BYTES) continue;
      try {
        channel.send(data);
        sent++;
      } catch {
        // Channel closed between the check and the send.
      }
    }
    return sent;
  }

  /**
   * Sends one message on the reliable, ordered channel: to one peer, or to every peer when
   * `peerId` is null. Messages wait in a queue until the channel opens.
   */
  sendReliable(peerId: string | null, data: Uint8Array<ArrayBuffer>): void {
    if (peerId !== null) {
      const link = this.links.get(peerId);
      if (link) this.sendOnReliable(peerId, link, data);
      return;
    }
    for (const [id, link] of this.links) this.sendOnReliable(id, link, data);
  }

  close(): void {
    this.packetHandler = null;
    this.messageHandler = null;
    for (const peerId of [...this.links.keys()]) this.drop(peerId);
  }

  private async initiate(peerId: string): Promise<void> {
    const link = this.createLink(peerId);
    this.bindChannel(peerId, link, link.pc.createDataChannel(CHANNEL_LABEL, CHANNEL_OPTIONS));
    this.bindReliable(link, peerId, link.pc.createDataChannel(RELIABLE_LABEL, RELIABLE_OPTIONS));
    try {
      await link.pc.setLocalDescription(await link.pc.createOffer());
      this.sendLocalDescription(peerId, link.pc);
    } catch (err) {
      console.warn(`[webrtc] offer to ${peerId} failed`, err);
      this.enableRelay(peerId, link);
    }
  }

  private createLink(peerId: string): PeerLink {
    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    const link: PeerLink = {
      pc,
      channel: null,
      reliable: null,
      reliableQueue: [],
      relay: false,
      fallbackTimer: null,
      remoteDescriptionSet: false,
      pendingCandidates: [],
      status: 'connecting',
    };
    this.links.set(peerId, link);
    link.fallbackTimer = setTimeout(() => {
      link.fallbackTimer = null;
      if (this.links.get(peerId) === link && link.channel?.readyState !== 'open') this.enableRelay(peerId, link);
    }, forceRelay() ? 0 : RELAY_FALLBACK_MS);

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        this.events.sendSignal(peerId, {
          kind: 'candidate',
          candidate: toIceCandidate(event.candidate.toJSON()),
        });
      }
    };
    pc.ondatachannel = (event) => {
      if (event.channel.label === CHANNEL_LABEL) this.bindChannel(peerId, link, event.channel);
      else if (event.channel.label === RELIABLE_LABEL) this.bindReliable(link, peerId, event.channel);
    };
    pc.onconnectionstatechange = () => {
      // A failed direct link (no route between the two networks) continues over the relay.
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') this.enableRelay(peerId, link);
    };

    this.events.statusChange(peerId, 'connecting');
    return link;
  }

  private bindChannel(peerId: string, link: PeerLink, channel: RTCDataChannel): void {
    link.channel = channel;
    channel.binaryType = 'arraybuffer';
    channel.onopen = () => {
      if (forceRelay()) return;
      if (link.fallbackTimer) clearTimeout(link.fallbackTimer);
      link.fallbackTimer = null;
      this.setStatus(peerId, link, 'open');
    };
    channel.onclose = () => this.enableRelay(peerId, link);
    channel.onmessage = (event: MessageEvent<unknown>) => {
      if (event.data instanceof ArrayBuffer) this.packetHandler?.(peerId, event.data);
    };
  }

  private bindReliable(link: PeerLink, peerId: string, channel: RTCDataChannel): void {
    link.reliable = channel;
    channel.binaryType = 'arraybuffer';
    channel.onopen = () => {
      if (link.relay) return;
      const queued = link.reliableQueue.splice(0);
      for (const data of queued) this.sendOnReliable(peerId, link, data);
    };
    channel.onmessage = (event: MessageEvent<unknown>) => {
      if (event.data instanceof ArrayBuffer) this.messageHandler?.(peerId, event.data);
    };
  }

  private sendOnReliable(peerId: string, link: PeerLink, data: Uint8Array<ArrayBuffer>): void {
    if (link.relay) {
      this.events.sendRelay(peerId, RELAY_KIND_RELIABLE, data);
      return;
    }
    const channel = link.reliable;
    if (channel?.readyState !== 'open') {
      if (link.reliableQueue.length < MAX_RELIABLE_QUEUE) link.reliableQueue.push(data);
      return;
    }
    try {
      channel.send(data);
    } catch (err) {
      console.warn('[webrtc] reliable send failed', err);
    }
  }

  private async applyRemoteDescription(
    link: PeerLink,
    description: RTCSessionDescriptionInit,
  ): Promise<void> {
    await link.pc.setRemoteDescription(description);
    link.remoteDescriptionSet = true;
    const queued = link.pendingCandidates.splice(0);
    for (const candidate of queued) await link.pc.addIceCandidate(candidate);
  }

  private sendLocalDescription(peerId: string, pc: RTCPeerConnection): void {
    const local = pc.localDescription;
    if (!local || (local.type !== 'offer' && local.type !== 'answer')) return;
    this.events.sendSignal(peerId, {
      kind: 'description',
      description: { type: local.type, sdp: local.sdp },
    });
  }

  /** Moves a link to the server relay for good and flushes messages waiting for it. */
  private enableRelay(peerId: string, link: PeerLink): void {
    if (this.links.get(peerId) !== link || link.relay) return;
    link.relay = true;
    if (link.fallbackTimer) clearTimeout(link.fallbackTimer);
    link.fallbackTimer = null;
    const queued = link.reliableQueue.splice(0);
    for (const data of queued) this.events.sendRelay(peerId, RELAY_KIND_RELIABLE, data);
    this.setStatus(peerId, link, 'relay');
  }

  private setStatus(peerId: string, link: PeerLink, status: PeerStatus): void {
    // Ignore late events from a link that was already replaced or dropped.
    if (this.links.get(peerId) !== link || link.status === status) return;
    if (link.relay && status !== 'relay') return;
    link.status = status;
    this.events.statusChange(peerId, status);
  }

  private drop(peerId: string): void {
    const link = this.links.get(peerId);
    if (!link) return;
    this.links.delete(peerId);
    if (link.fallbackTimer) clearTimeout(link.fallbackTimer);
    link.fallbackTimer = null;
    link.channel?.close();
    link.reliable?.close();
    link.reliableQueue.length = 0;
    link.pc.close();
  }
}
