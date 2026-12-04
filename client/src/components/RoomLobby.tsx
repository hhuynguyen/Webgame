import { AnimatePresence, motion } from 'framer-motion';
import { QRCodeSVG } from 'qrcode.react';
import {
  ArrowLeft,
  Check,
  Crown,
  Link2,
  Loader2,
  Play,
  QrCode,
  Radio,
  Server,
  UserPlus,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { PeerInfo } from '../api/protocol';
import type { PeerStatus } from '../engine/webrtc-peer';
import { rttTone, TONE_DOT, TONE_TEXT, useRtt } from '../lib/net';
import { useCatalogStore } from '../stores/catalogStore';
import { useRoomStore } from '../stores/roomStore';
import { useToastStore } from '../stores/toastStore';
import { Avatar } from './ui/Avatar';

const STROKE = 1.75;

export function inviteLink(roomId: string): string {
  return `${location.origin}${location.pathname}?room=${roomId}`;
}

// ---------- Room code + invite ----------

function RoomCode({ roomId }: { roomId: string }) {
  const push = useToastStore((s) => s.push);
  const [qrOpen, setQrOpen] = useState(false);
  const link = inviteLink(roomId);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      push('Đã sao chép link mời');
    } catch {
      push('Không thể sao chép — hãy copy mã phòng');
    }
  };

  return (
    <section className="card relative overflow-hidden p-6 text-center" aria-labelledby="room-code">
      <div className="absolute -top-16 left-1/2 h-40 w-72 -translate-x-1/2 rounded-full bg-primary/20 blur-3xl" aria-hidden="true" />
      <h2 id="room-code" className="text-xs font-semibold tracking-[0.2em] text-muted uppercase">
        Mã phòng
      </h2>
      <p className="sr-only">{roomId.split('').join(' ')}</p>
      <div className="mt-3 flex justify-center gap-1.5 sm:gap-2" aria-hidden="true">
        {roomId
          .toUpperCase()
          .split('')
          .map((ch, i) => (
            <span
              key={i}
              className="flex h-12 w-9 items-center justify-center rounded-xl border border-line-strong bg-elevated font-mono text-2xl font-semibold text-heading sm:h-14 sm:w-11 sm:text-3xl"
            >
              {ch}
            </span>
          ))}
      </div>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <button type="button" onClick={() => void copy()} className="btn-primary">
          <Link2 aria-hidden="true" className="h-4 w-4" strokeWidth={STROKE} /> Sao chép link mời
        </button>
        <button type="button" onClick={() => setQrOpen(true)} className="btn-ghost" aria-haspopup="dialog">
          <QrCode aria-hidden="true" className="h-4 w-4" strokeWidth={STROKE} /> QR
        </button>
      </div>

      <AnimatePresence>
        {qrOpen && (
          <motion.div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setQrOpen(false)}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Mã QR mời vào phòng"
              initial={{ scale: 0.92, y: 12 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.96, y: 8 }}
              transition={{ type: 'spring', stiffness: 380, damping: 28 }}
              onClick={(e) => e.stopPropagation()}
              className="card relative w-full max-w-xs p-6 text-center"
            >
              <button
                type="button"
                onClick={() => setQrOpen(false)}
                className="icon-btn absolute top-2 right-2"
                aria-label="Đóng"
                autoFocus
              >
                <X aria-hidden="true" className="h-5 w-5" strokeWidth={STROKE} />
              </button>
              <h3 className="text-lg font-bold">Quét để vào phòng</h3>
              <div className="mx-auto mt-4 w-fit rounded-2xl bg-white p-3">
                <QRCodeSVG value={link} size={200} level="M" />
              </div>
              <p className="mt-3 font-mono text-sm break-all text-body">{link}</p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

// ---------- Connection pipeline ----------

type StepState = 'done' | 'active' | 'idle';

function Pipeline({ signaling, peerStatuses }: { signaling: boolean; peerStatuses: PeerStatus[] }) {
  const alone = peerStatuses.length === 0;
  const anyRelay = peerStatuses.includes('relay');
  const allLinked = !alone && peerStatuses.every((s) => s === 'open' || s === 'relay');

  const steps: { label: string; icon: typeof Radio; state: StepState }[] = [
    { label: 'Signaling', icon: Radio, state: signaling ? 'done' : 'active' },
    {
      label: alone ? 'Chờ người chơi' : 'Connecting',
      icon: Loader2,
      state: !signaling ? 'idle' : allLinked ? 'done' : 'active',
    },
    {
      label: anyRelay ? 'Relay Ready' : 'P2P Direct Ready',
      icon: anyRelay ? Server : Zap,
      state: allLinked ? 'done' : 'idle',
    },
  ];

  return (
    <ol className="flex items-center gap-2" aria-label="Trạng thái kết nối">
      {steps.map((step, i) => {
        const Icon = step.state === 'done' ? Check : step.icon;
        return (
          <li key={step.label} className="flex flex-1 items-center gap-2 last:flex-none">
            <span
              className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition ${
                step.state === 'done'
                  ? 'bg-net-good/15 text-mint-ink'
                  : step.state === 'active'
                    ? 'bg-primary/15 text-primary-ink'
                    : 'bg-elevated text-muted'
              }`}
            >
              <Icon
                aria-hidden="true"
                className={`h-3.5 w-3.5 ${step.state === 'active' && step.icon === Loader2 ? 'animate-spin' : ''}`}
                strokeWidth={STROKE}
              />
              {step.label}
              <span className="sr-only">
                {step.state === 'done' ? ' (xong)' : step.state === 'active' ? ' (đang chạy)' : ' (chờ)'}
              </span>
            </span>
            {i < steps.length - 1 && (
              <span
                aria-hidden="true"
                className={`h-px flex-1 ${step.state === 'done' ? 'bg-net-good/50' : 'bg-line-strong'}`}
              />
            )}
          </li>
        );
      })}
    </ol>
  );
}

// ---------- Player slots ----------

interface SlotProps {
  member: PeerInfo;
  isSelf: boolean;
  isHost: boolean;
  status: PeerStatus;
  rtt: number | null;
}

function PeerState({ status, rtt }: { status: PeerStatus; rtt: number | null }) {
  const tone = rttTone(rtt, status);
  if (status === 'closed') {
    return (
      <span className="flex items-center gap-1 text-xs font-semibold text-net-bad">
        <WifiOff aria-hidden="true" className="h-4 w-4" strokeWidth={STROKE} /> Mất kết nối
      </span>
    );
  }
  if (status === 'connecting') {
    return (
      <span className="flex items-center gap-1 text-xs font-medium text-net-mid">
        <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" strokeWidth={STROKE} /> Đang nối
      </span>
    );
  }
  return (
    <span className="flex items-center gap-2">
      <span
        className={`font-mono text-xs ${TONE_TEXT[tone]}`}
        title={status === 'relay' ? 'Không có đường P2P trực tiếp: gói tin đi qua server' : 'P2P trực tiếp'}
      >
        {status === 'relay' ? 'relay' : rtt !== null ? `${rtt}ms` : 'P2P'}
      </span>
      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-mint text-white" title="Sẵn sàng">
        <Check aria-hidden="true" className="h-4 w-4" strokeWidth={2.5} />
        <span className="sr-only">Sẵn sàng</span>
      </span>
    </span>
  );
}

function PlayerSlot({ member, isSelf, isHost, status, rtt }: SlotProps) {
  return (
    <motion.li
      layout
      initial={{ opacity: 0, x: -8 }}
      animate={{ opacity: 1, x: 0 }}
      className="card flex items-center gap-3 px-4 py-3"
    >
      <Avatar name={member.username} />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 truncate font-semibold text-heading">
          <span className="truncate">{member.username}</span>
          {isSelf && <span className="text-xs font-medium text-muted">(bạn)</span>}
        </p>
        {isHost && (
          <span className="mt-0.5 inline-flex items-center gap-1 rounded-full bg-host/15 px-2 py-0.5 text-[11px] font-bold text-amber-700 dark:text-host">
            <Crown aria-hidden="true" className="h-3 w-3" strokeWidth={2} /> HOST
          </span>
        )}
      </div>
      {isSelf ? (
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-mint text-white" title="Sẵn sàng">
          <Check aria-hidden="true" className="h-4 w-4" strokeWidth={2.5} />
          <span className="sr-only">Sẵn sàng</span>
        </span>
      ) : (
        <PeerState status={status} rtt={rtt} />
      )}
    </motion.li>
  );
}

function EmptySlot() {
  return (
    <li className="flex items-center gap-3 rounded-2xl border border-dashed border-line-strong px-4 py-3 motion-safe:animate-pulse">
      <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-dashed border-line-strong text-muted">
        <UserPlus aria-hidden="true" className="h-4 w-4" strokeWidth={STROKE} />
      </span>
      <span className="text-sm text-muted">Đang chờ người chơi…</span>
    </li>
  );
}

// ---------- Page ----------

export function RoomLobby() {
  const room = useRoomStore((s) => s.room);
  const selfPeerId = useRoomStore((s) => s.selfPeerId);
  const peers = useRoomStore((s) => s.peers);
  const signaling = useRoomStore((s) => s.connection === 'online');
  const lastPeerLeft = useRoomStore((s) => s.lastPeerLeft);
  const clearLastPeerLeft = useRoomStore((s) => s.clearLastPeerLeft);
  const leaveRoom = useRoomStore((s) => s.leaveRoom);
  const startGame = useRoomStore((s) => s.startGame);
  const games = useCatalogStore((s) => s.games);
  const loadGames = useCatalogStore((s) => s.load);

  useEffect(() => {
    if (games.length === 0) void loadGames();
  }, [games.length, loadGames]);

  const others = room && selfPeerId ? room.members.filter((m) => m.peerId !== selfPeerId) : [];
  const rtt = useRtt(others.map((m) => m.peerId));

  if (!room || !selfPeerId) return null;

  const info = games.find((g) => g.id === room.gameId);
  const isHost = room.hostPeerId === selfPeerId;
  const statuses = others.map((m) => peers[m.peerId] ?? 'connecting');
  const allConnected = statuses.every((s) => s === 'open' || s === 'relay');
  const emptySlots = Math.max(0, room.maxPlayers - room.members.length);

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="mx-auto max-w-5xl space-y-6"
    >
      <div className="flex items-center gap-3">
        <button type="button" onClick={leaveRoom} className="icon-btn border border-line-strong" aria-label="Rời phòng">
          <ArrowLeft aria-hidden="true" className="h-5 w-5" strokeWidth={STROKE} />
        </button>
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-extrabold tracking-tight">{room.name}</h1>
          <p className="text-sm text-body">{info?.name ?? room.gameId}</p>
        </div>
      </div>

      {lastPeerLeft && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-net-bad/30 bg-net-bad/10 px-4 py-3 text-sm text-red-700 dark:text-red-200"
        >
          <span>
            <strong>{lastPeerLeft}</strong> đã rời phòng. Đang chờ người chơi khác tham gia.
          </span>
          <button
            type="button"
            onClick={clearLastPeerLeft}
            className="shrink-0 rounded-lg p-1 transition hover:bg-black/10"
            aria-label="Đóng thông báo người chơi đã rời phòng"
          >
            <X aria-hidden="true" className="h-4 w-4" strokeWidth={STROKE} />
          </button>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="space-y-6">
          <RoomCode roomId={room.id} />
          <div className="card space-y-5 p-5">
            <Pipeline signaling={signaling} peerStatuses={statuses} />
            {isHost ? (
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={startGame}
                  disabled={!info}
                  className="btn-primary w-full py-3.5 text-base"
                >
                  <Play aria-hidden="true" className="h-5 w-5" strokeWidth={STROKE} fill="currentColor" />
                  {others.length === 0 ? 'Chơi một mình' : 'Bắt đầu trận'}
                </button>
                {!allConnected && (
                  <p className="text-center text-xs text-net-mid">Một số người chơi vẫn đang kết nối P2P.</p>
                )}
              </div>
            ) : (
              <p className="flex items-center justify-center gap-2 rounded-full bg-elevated py-3 text-sm text-body">
                <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" strokeWidth={STROKE} />
                Chờ chủ phòng bắt đầu…
              </p>
            )}
          </div>
        </div>

        <section aria-labelledby="players">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 id="players" className="text-lg font-bold">
              Người chơi
            </h2>
            <span className="font-mono text-sm text-muted">
              {room.members.length}/{room.maxPlayers}
            </span>
          </div>
          <ul className="space-y-2">
            {room.members.map((member) => {
              const status = peers[member.peerId] ?? 'connecting';
              return (
                <PlayerSlot
                  key={member.peerId}
                  member={member}
                  isSelf={member.peerId === selfPeerId}
                  isHost={member.peerId === room.hostPeerId}
                  status={status}
                  rtt={rtt[member.peerId] ?? null}
                />
              );
            })}
            {Array.from({ length: emptySlots }, (_, i) => (
              <EmptySlot key={`empty-${i}`} />
            ))}
          </ul>
          {others.length > 0 && (
            <p className="mt-3 flex items-center gap-3 text-xs text-muted">
              {(['good', 'mid', 'bad'] as const).map((tone) => (
                <span key={tone} className="flex items-center gap-1">
                  <span className={`h-2 w-2 rounded-full ${TONE_DOT[tone]}`} aria-hidden="true" />
                  {tone === 'good' ? '< 40ms' : tone === 'mid' ? '40–100ms' : 'mất / chậm'}
                </span>
              ))}
            </p>
          )}
        </section>
      </div>
    </motion.div>
  );
}
