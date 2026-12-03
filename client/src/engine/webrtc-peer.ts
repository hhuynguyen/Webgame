import type { IceCandidate, SignalPayload } from '../api/protocol';

export type PeerStatus = 'connecting' | 'open' | 'closed';
export type PacketHandler = (fromPeerId: string, data: ArrayBuffer) => void;
export type MessageHandler = PacketHandler;

export interface PeerMeshEvents {
  sendSignal: (to: string, payload: SignalPayload) => void;
  statusChange: (peerId: string, status: PeerStatus) => void;
}

const ICE_SERVERS: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }];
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
 */
export class PeerMesh {
  private readonly selfId: string;
  private readonly events: PeerMeshEvents;
  private readonly links = new Map<string, PeerLink>();
  private packetHandler: PacketHandler | null = null;
  private messageHandler: MessageHandler | null = null;

  constructor(selfId: string, events: PeerMeshEvents) {
    this.selfId = selfId;
    this.events = events;
  }

  setPacketHandler(handler: PacketHandler | null): void {
    this.packetHandler = handler;
  }

  setMessageHandler(handler: MessageHandler | null): void {
    this.messageHandler = handler;
  }

  /** Reconciles links with the room's member list (ordered by join time). */
  sync(memberIds: readonly string[]): void {
    const selfIndex = memberIds.indexOf(this.selfId);
    if (selfIndex === -1) return;

    const wanted = new Set(memberIds);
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

  /** Sends one binary packet to every open peer. Returns how many peers received it. */
  broadcast(data: Uint8Array<ArrayBuffer>): number {
    let sent = 0;
    for (const link of this.links.values()) {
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
      if (link) this.sendOnReliable(link, data);
      return;
    }
    for (const link of this.links.values()) this.sendOnReliable(link, data);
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
      this.setStatus(peerId, link, 'closed');
    }
  }

  private createLink(peerId: string): PeerLink {
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    const link: PeerLink = {
      pc,
      channel: null,
      reliable: null,
      reliableQueue: [],
      remoteDescriptionSet: false,
      pendingCandidates: [],
      status: 'connecting',
    };
    this.links.set(peerId, link);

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
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        this.setStatus(peerId, link, 'closed');
      }
    };

    this.events.statusChange(peerId, 'connecting');
    return link;
  }

  private bindChannel(peerId: string, link: PeerLink, channel: RTCDataChannel): void {
    link.channel = channel;
    channel.binaryType = 'arraybuffer';
    channel.onopen = () => this.setStatus(peerId, link, 'open');
    channel.onclose = () => this.setStatus(peerId, link, 'closed');
    channel.onmessage = (event: MessageEvent<unknown>) => {
      if (event.data instanceof ArrayBuffer) this.packetHandler?.(peerId, event.data);
    };
  }

  private bindReliable(link: PeerLink, peerId: string, channel: RTCDataChannel): void {
    link.reliable = channel;
    channel.binaryType = 'arraybuffer';
    channel.onopen = () => {
      const queued = link.reliableQueue.splice(0);
      for (const data of queued) this.sendOnReliable(link, data);
    };
    channel.onmessage = (event: MessageEvent<unknown>) => {
      if (event.data instanceof ArrayBuffer) this.messageHandler?.(peerId, event.data);
    };
  }

  private sendOnReliable(link: PeerLink, data: Uint8Array<ArrayBuffer>): void {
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

  private setStatus(peerId: string, link: PeerLink, status: PeerStatus): void {
    // Ignore late events from a link that was already replaced or dropped.
    if (this.links.get(peerId) !== link || link.status === status) return;
    link.status = status;
    this.events.statusChange(peerId, status);
  }

  private drop(peerId: string): void {
    const link = this.links.get(peerId);
    if (!link) return;
    this.links.delete(peerId);
    link.channel?.close();
    link.reliable?.close();
    link.reliableQueue.length = 0;
    link.pc.close();
  }
}
