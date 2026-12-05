import { AnimatePresence, motion } from 'framer-motion';
import { Loader2, LogOut, Maximize, MessageCircle, Minimize, RotateCcw, Volume2, VolumeX, WifiOff } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api/client';
import type { PeerInfo } from '../api/protocol';
import { SoundBoard } from '../engine/audio';
import { createIframeBridge, type IframeBridge } from '../engine/iframe-bridge';
import { InputManager } from '../engine/input-manager';
import { fetchManifest, loadGame, type GameInstance } from '../engine/wasm-loader';
import type { PeerStatus } from '../engine/webrtc-peer';
import { errorMessage } from '../lib/guards';
import { useGameMeta, type ControlHint } from '../lib/gameMeta';
import { rttTone, TONE_DOT, TONE_TEXT, useRtt } from '../lib/net';
import { useCatalogStore } from '../stores/catalogStore';
import { getPeerMesh, useRoomStore } from '../stores/roomStore';
import { socialBadge, useSocialStore } from '../stores/socialStore';
import { useToastStore } from '../stores/toastStore';

const STROKE = 1.75;
const MAX_FRAME_MS = 100; // clamp dt after tab switches
const FPS_SAMPLE_MS = 500;
const HUD_IDLE_MS = 2500;
const RECONNECT_SECONDS = 15;
/** Arena padding (rem) on each side; the canvas fits inside the rest of the viewport. */
const STAGE_PAD_REM = 1;

// ---------- Hooks ----------

/** Native fullscreen where allowed; the arena is already a full-window overlay otherwise. */
function useFullscreen(target: React.RefObject<HTMLElement | null>) {
  const [full, setFull] = useState(false);

  useEffect(() => {
    const onChange = () => setFull(document.fullscreenElement !== null);
    document.addEventListener('fullscreenchange', onChange);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    };
  }, []);

  const toggle = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
      return;
    }
    const el = target.current;
    if (el && typeof el.requestFullscreen === 'function' && document.fullscreenEnabled) {
      void el.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
    }
  }, [target]);

  return { full, toggle, supported: typeof document !== 'undefined' && document.fullscreenEnabled };
}

/** True while the pointer moved recently; HUD fades out after HUD_IDLE_MS of stillness. */
function useActivity(target: React.RefObject<HTMLElement | null>): boolean {
  const [active, setActive] = useState(true);
  useEffect(() => {
    const el = target.current;
    if (!el) return;
    let timer = setTimeout(() => setActive(false), HUD_IDLE_MS);
    const wake = () => {
      setActive(true);
      clearTimeout(timer);
      timer = setTimeout(() => setActive(false), HUD_IDLE_MS);
    };
    el.addEventListener('pointermove', wake);
    el.addEventListener('pointerdown', wake);
    return () => {
      clearTimeout(timer);
      el.removeEventListener('pointermove', wake);
      el.removeEventListener('pointerdown', wake);
    };
  }, [target]);
  return active;
}

interface Signal {
  lost: boolean;
  label: string;
  tone: ReturnType<typeof rttTone>;
  rtt: number | null;
}

function summarize(statuses: PeerStatus[], rtts: (number | null)[], disconnectedCount: number): Signal {
  if (statuses.length === 0) return { lost: false, label: 'Solo', tone: 'good', rtt: null };
  // 'connecting' is normal right after start (host may start before every link opens);
  // only a dropped link counts as lost.
  const lost = disconnectedCount > 0 || statuses.includes('closed');
  const connecting = statuses.includes('connecting');
  const known = rtts.filter((r): r is number => r !== null);
  const worst = known.length > 0 ? Math.max(...known) : null;
  const relay = statuses.includes('relay');
  const tone = lost ? 'bad' : connecting || (relay && worst === null) ? 'mid' : rttTone(worst, 'open');
  const label = disconnectedCount > 0
    ? 'Disconnected'
    : lost
      ? 'Reconnecting'
      : connecting
        ? 'Connecting'
        : relay
          ? 'Relay'
          : 'P2P Direct';
  return { lost, label, tone, rtt: worst };
}

// ---------- HUD pieces ----------

function Keycap({ children }: { children: string }) {
  return (
    <kbd className="inline-flex h-7 min-w-7 items-center justify-center rounded-md border border-white/20 border-b-[3px] bg-white/10 px-1.5 font-mono text-[11px] font-semibold text-white">
      {children}
    </kbd>
  );
}

function ControlsBar({ controls }: { controls: ControlHint[] }) {
  if (controls.length === 0) return null;
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-2" aria-label="Phím điều khiển">
      {controls.map((c) => (
        <li key={c.label} className="flex items-center gap-1.5">
          {c.keys.map((k) => (
            <Keycap key={k}>{k}</Keycap>
          ))}
          <span className="text-xs text-white/70">{c.label}</span>
        </li>
      ))}
    </ul>
  );
}

function TelemetryPill({ signal, fps }: { signal: Signal; fps: number }) {
  return (
    <div
      className="flex items-center gap-2.5 rounded-full border border-white/10 bg-black/50 px-3.5 py-1.5 font-mono text-xs text-white/90 backdrop-blur-xl"
      role="status"
      aria-label={`${signal.label}${signal.rtt !== null ? `, ${signal.rtt} mili giây` : ''}, ${fps} FPS`}
    >
      <span className="flex items-center gap-1.5">
        <span className={`h-2 w-2 rounded-full ${TONE_DOT[signal.tone]} ${signal.lost ? 'animate-pulse' : ''}`} aria-hidden="true" />
        <span className="font-sans font-semibold">{signal.label}</span>
      </span>
      {signal.rtt !== null && (
        <>
          <span className="text-white/30" aria-hidden="true">|</span>
          <span className={TONE_TEXT[signal.tone]}>{signal.rtt}ms</span>
        </>
      )}
      <span className="text-white/30" aria-hidden="true">|</span>
      <span>{fps} FPS</span>
    </div>
  );
}

function DisconnectModal({
  disconnectedNames,
  onLeave,
  onStay,
}: {
  disconnectedNames: string[];
  onLeave: () => void;
  onStay: () => void;
}) {
  const [left, setLeft] = useState(RECONNECT_SECONDS);
  const hasLeftRoom = disconnectedNames.length > 0;
  useEffect(() => {
    if (hasLeftRoom) return;
    const timer = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(timer);
  }, [hasLeftRoom]);
  const expired = hasLeftRoom || left === 0;
  const progress = left / RECONNECT_SECONDS;

  return (
    <motion.div
      className="absolute inset-0 z-20 flex items-center justify-center bg-black/60 p-4 backdrop-blur-md"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
    >
      <motion.div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="dc-title"
        initial={{ scale: 0.94, y: 10 }}
        animate={{ scale: 1, y: 0 }}
        className="w-full max-w-sm rounded-2xl border border-white/10 bg-zinc-900/90 p-6 text-center text-white"
      >
        <div className="relative mx-auto h-20 w-20">
          <svg viewBox="0 0 80 80" className="h-20 w-20 -rotate-90" aria-hidden="true">
            <circle cx="40" cy="40" r="34" fill="none" stroke="rgb(255 255 255 / 0.1)" strokeWidth="6" />
            <circle
              cx="40"
              cy="40"
              r="34"
              fill="none"
              stroke="#f43f5e"
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={2 * Math.PI * 34}
              strokeDashoffset={2 * Math.PI * 34 * (1 - (hasLeftRoom ? 0 : progress))}
              className="transition-[stroke-dashoffset] duration-1000 ease-linear"
            />
          </svg>
          <span className="absolute inset-0 flex items-center justify-center font-mono text-2xl font-semibold">
            {expired ? <WifiOff className="h-7 w-7 text-net-bad" strokeWidth={STROKE} aria-hidden="true" /> : left}
          </span>
        </div>
        <h2 id="dc-title" className="mt-4 text-lg font-bold text-white">
          {hasLeftRoom
            ? 'Người chơi đã ngắt kết nối'
            : expired
              ? 'Không thể kết nối lại'
              : 'Mất tín hiệu đối thủ'}
        </h2>
        <p className="mt-1 text-sm text-white/70">
          {hasLeftRoom
            ? `${disconnectedNames.join(', ')} đã rời phòng (Disconnected). Bạn có thể ở lại hoặc thoát phòng.`
            : expired
              ? 'Đối thủ có thể đã rời đi. Bạn có thể chờ thêm hoặc thoát phòng.'
              : 'Đang kết nối lại tự động…'}
        </p>
        <div className="mt-5 flex justify-center gap-2">
          {hasLeftRoom ? (
            <button type="button" onClick={onStay} className="btn-ghost border-white/20 text-white hover:bg-white/10">
              Ở lại
            </button>
          ) : (
            expired && (
              <button type="button" onClick={() => setLeft(RECONNECT_SECONDS)} className="btn-ghost border-white/20 text-white hover:bg-white/10">
                Chờ thêm
              </button>
            )
          )}
          <button type="button" onClick={onLeave} className="btn-ghost border-white/20 text-white hover:bg-white/10">
            <LogOut aria-hidden="true" className="h-4 w-4" strokeWidth={STROKE} /> Thoát phòng
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

// ---------- Stage ----------

interface StageProps {
  gameId: string;
  manifestUrl: string;
  players: PeerInfo[];
  progress: number[];
  selfPeerId: string;
  seed: number;
  aspect: number;
  muted: boolean;
  onAspect: (aspect: number) => void;
  onFps: (fps: number) => void;
  onExit: () => void;
  soundRef: React.RefObject<SoundBoard | null>;
  onMutedChange: (muted: boolean) => void;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  iframeRef: React.RefObject<HTMLIFrameElement | null>;
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function Stage({
  gameId,
  manifestUrl,
  players,
  progress,
  selfPeerId,
  seed,
  aspect,
  muted,
  onAspect,
  onFps,
  onExit,
  soundRef,
  onMutedChange,
  canvasRef,
  iframeRef,
}: StageProps) {
  const [state, setState] = useState<'loading' | 'running' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);
  const [iframeSrc, setIframeSrc] = useState<string | null>(null);
  const bridgeRef = useRef<IframeBridge | null>(null);

  useEffect(() => {
    bridgeRef.current?.setMuted(muted);
  }, [muted]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let disposed = false;
    let frameId = 0;
    let activeGame: GameInstance | null = null;
    const input = new InputManager(canvas);
    const sound = new SoundBoard();
    soundRef.current = sound;
    onMutedChange(sound.muted);
    // Browsers only start audio after a user gesture.
    const unlockAudio = () => sound.unlock();
    window.addEventListener('keydown', unlockAudio);
    window.addEventListener('pointerdown', unlockAudio);
    const mesh = getPeerMesh();
    const indexByPeer = new Map(players.map((p, i) => [p.peerId, i]));
    const localIndex = indexByPeer.get(selfPeerId) ?? 0;

    const fail = (err: unknown) => {
      if (disposed) return;
      cancelAnimationFrame(frameId);
      mesh?.setPacketHandler(null);
      mesh?.setMessageHandler(null);
      setError(errorMessage(err));
      setState('error');
    };

    const sendReliableToIndex = (toIndex: number, bytes: Uint8Array<ArrayBuffer>) => {
      if (toIndex < 0) {
        mesh?.sendReliable(null, bytes);
        return;
      }
      const peer = players[toIndex];
      if (peer && peer.peerId !== selfPeerId) mesh?.sendReliable(peer.peerId, bytes);
    };

    const saveSnapshot = (bytes: Uint8Array<ArrayBuffer>) => {
      void api
        .putSave(gameId, 'autosave', toBase64(bytes), true)
        .then(() => useToastStore.getState().push('Đã lưu tiến độ lên server'))
        .catch(() => useToastStore.getState().push('Lưu game thất bại'));
    };

    setState('loading');
    setError(null);
    setIframeSrc(null);

    const manifestAbsUrl = new URL(manifestUrl, location.href);
    fetchManifest(manifestAbsUrl.href)
      .then((manifest) => {
        if (disposed) return;
        const { width: logicalW, height: logicalH } = manifest.canvas;
        if (logicalW > 0 && logicalH > 0) onAspect(logicalW / logicalH);

        if (manifest.runtime === 'iframe') {
          const entryUrl = new URL(manifest.entry ?? 'index.html', manifestAbsUrl).href;
          setIframeSrc(entryUrl);
          return;
        }

        return loadGame(manifestUrl, {
          canvas,
          send: (bytes) => mesh?.broadcast(bytes),
          playSound: (id, param) => sound.play(id, param),
          sendReliable: sendReliableToIndex,
          onSave: saveSnapshot,
          onProgress: (stage) => useRoomStore.getState().reportProgress(stage),
        }).then((game) => {
          if (disposed) {
            game.dispose();
            return;
          }
          activeGame = game;
          input.setLogicalSize(logicalW, logicalH);
          game.init(localIndex, players.length, seed, players.map((p) => p.username));
          game.setProgress(progress);

          mesh?.setMessageHandler((peerId, data) => {
            const fromIndex = indexByPeer.get(peerId);
            if (fromIndex === undefined) return;
            try {
              game.deliverMessage(fromIndex, new Uint8Array(data));
            } catch (err) {
              fail(err);
            }
          });

          mesh?.setPacketHandler((peerId, data) => {
            const fromIndex = indexByPeer.get(peerId);
            if (fromIndex === undefined) return;
            try {
              game.deliverPacket(fromIndex, new Uint8Array(data));
            } catch (err) {
              fail(err);
            }
          });

          let last = performance.now();
          let fpsFrames = 0;
          let fpsSince = last;
          const frame = (now: number) => {
            const dt = Math.min(now - last, MAX_FRAME_MS);
            last = now;
            try {
              const { x, y, buttons } = input.readPointerFrame();
              game.setInput(input.mask);
              game.setPointer(x, y, buttons);
              game.update(dt);
              if (game.shouldExit()) {
                onExit();
                return;
              }
              game.render();
            } catch (err) {
              fail(err); // Wasm trap: stop the loop instead of spamming errors
              return;
            }
            fpsFrames++;
            if (now - fpsSince >= FPS_SAMPLE_MS) {
              onFps(Math.round((fpsFrames * 1000) / (now - fpsSince)));
              fpsFrames = 0;
              fpsSince = now;
            }
            frameId = requestAnimationFrame(frame);
          };
          frameId = requestAnimationFrame(frame);
          setState('running');
          canvas.focus();
        });
      })
      .catch(fail);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      activeGame?.dispose();
      input.detach();
      mesh?.setPacketHandler(null);
      mesh?.setMessageHandler(null);
      window.removeEventListener('keydown', unlockAudio);
      window.removeEventListener('pointerdown', unlockAudio);
      sound.dispose();
      soundRef.current = null;
    };
  }, [gameId, manifestUrl, players, progress, selfPeerId, seed, canvasRef, soundRef, onAspect, onFps, onExit, onMutedChange]);

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframeSrc || !iframe) return;

    const mesh = getPeerMesh();
    const indexByPeer = new Map(players.map((p, i) => [p.peerId, i]));
    const localIndex = indexByPeer.get(selfPeerId) ?? 0;

    const bridge = createIframeBridge(iframe, {
      init: {
        gameId,
        localIndex,
        playerCount: players.length,
        seed,
        muted: soundRef.current?.muted ?? false,
        players,
      },
      onSend: (bytes) => mesh?.broadcast(bytes),
      onSendReliable: (toIndex, bytes) => {
        if (toIndex < 0) {
          mesh?.sendReliable(null, bytes);
          return;
        }
        const peer = players[toIndex];
        if (peer && peer.peerId !== selfPeerId) mesh?.sendReliable(peer.peerId, bytes);
      },
      onSave: (bytes) => {
        void api
          .putSave(gameId, 'autosave', toBase64(bytes), true)
          .then(() => useToastStore.getState().push('Đã lưu tiến độ lên server'))
          .catch(() => useToastStore.getState().push('Lưu game thất bại'));
      },
      onFps,
      onReady: () => {
        setState('running');
        iframe.focus();
      },
      onExit,
    });
    bridgeRef.current = bridge;

    mesh?.setMessageHandler((peerId, data) => {
      const fromIndex = indexByPeer.get(peerId);
      if (fromIndex !== undefined) bridge.deliverMessage(fromIndex, new Uint8Array(data));
    });
    mesh?.setPacketHandler((peerId, data) => {
      const fromIndex = indexByPeer.get(peerId);
      if (fromIndex !== undefined) bridge.deliverPacket(fromIndex, new Uint8Array(data));
    });

    return () => {
      bridge.dispose();
      bridgeRef.current = null;
      mesh?.setPacketHandler(null);
      mesh?.setMessageHandler(null);
    };
  }, [iframeSrc, gameId, players, selfPeerId, seed, soundRef, iframeRef, onFps, onExit]);

  const pad = `${STAGE_PAD_REM * 2}rem`;
  const frameStyle = {
    width: `min(100vw - ${pad}, (100dvh - ${pad}) * ${aspect})`,
    aspectRatio: String(aspect),
  };

  return (
    <div className="relative overflow-hidden rounded-2xl bg-black shadow-[0_0_60px_rgb(0_0_0/0.6)] ring-1 ring-white/10">
      {iframeSrc ? (
        <iframe
          ref={iframeRef}
          src={iframeSrc}
          title={gameId}
          tabIndex={0}
          allow="cross-origin-isolated; autoplay"
          sandbox="allow-scripts allow-same-origin allow-pointer-lock allow-downloads"
          className="block border-0 outline-none"
          style={frameStyle}
        />
      ) : (
        <canvas
          ref={canvasRef}
          tabIndex={0}
          aria-label="Màn hình game"
          className="block h-auto outline-none"
          style={frameStyle}
        />
      )}
      {state === 'loading' && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center gap-2 text-white/80">
          <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin" strokeWidth={STROKE} /> Đang tải game…
        </div>
      )}
      {state === 'error' && (
        <div role="alert" className="absolute inset-0 flex items-center justify-center bg-black/90 p-6 text-center text-sm text-net-bad">
          {error}
        </div>
      )}
    </div>
  );
}

// ---------- Arena ----------

export function GameArena() {
  const room = useRoomStore((s) => s.room);
  const selfPeerId = useRoomStore((s) => s.selfPeerId);
  const game = useRoomStore((s) => s.game);
  const peers = useRoomStore((s) => s.peers);
  const disconnectedPeers = useRoomStore((s) => s.disconnectedPeers);
  const rematchReady = useRoomStore((s) => s.rematchReady);
  const rematchInviter = useRoomStore((s) => s.rematchInviter);
  const leaveRoom = useRoomStore((s) => s.leaveRoom);
  const requestRematch = useRoomStore((s) => s.requestRematch);
  const games = useCatalogStore((s) => s.games);
  const panelOpen = useSocialStore((s) => s.panelOpen);
  const togglePanel = useSocialStore((s) => s.togglePanel);
  const unread = useSocialStore((s) => socialBadge(s) + s.unreadGlobal + s.unreadRoom);

  const info = games.find((g) => g.id === room?.gameId);
  const meta = useGameMeta(info?.manifestUrl);

  const arenaRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const soundRef = useRef<SoundBoard | null>(null);
  const { full, toggle: toggleFullscreen, supported: fullscreenSupported } = useFullscreen(arenaRef);
  const active = useActivity(arenaRef);
  const [aspect, setAspect] = useState(16 / 9);
  const [fps, setFps] = useState(0);
  const [muted, setMuted] = useState(false);
  const [dismissedDisconnectKey, setDismissedDisconnectKey] = useState('');

  const otherIds = useMemo(
    () => (game && selfPeerId ? game.players.map((p) => p.peerId).filter((id) => id !== selfPeerId) : []),
    [game, selfPeerId],
  );
  const disconnectedNames = useMemo(() => Object.values(disconnectedPeers), [disconnectedPeers]);
  const disconnectedKey = disconnectedNames.join('|');
  const rtt = useRtt(otherIds);
  const signal = summarize(
    otherIds.map((id) => peers[id] ?? 'connecting'),
    otherIds.map((id) => rtt[id] ?? null),
    disconnectedNames.length,
  );

  const focusCanvas = () => (iframeRef.current ?? canvasRef.current)?.focus();
  const exitToHub = useCallback(() => leaveRoom(), [leaveRoom]);
  const toggleMute = () => {
    const sound = soundRef.current;
    if (!sound) return;
    sound.setMuted(!sound.muted);
    setMuted(sound.muted);
    focusCanvas();
  };

  if (!room || !selfPeerId || !game || !info) return null;

  const totalMembers = room.members.length;
  const iRequestedRematch = rematchReady.includes(selfPeerId);
  const rematchLabel = iRequestedRematch
    ? `Chờ chơi lại (${rematchReady.length}/${totalMembers})`
    : rematchReady.length > 0
      ? `Chấp nhận (${rematchReady.length}/${totalMembers})`
      : totalMembers > 1
        ? 'Mời chơi lại'
        : 'Chơi lại';
  const showDisconnectModal =
    signal.lost && (disconnectedNames.length === 0 || dismissedDisconnectKey !== disconnectedKey);
  const hud = `transition-opacity duration-500 ${active || signal.lost || rematchReady.length > 0 ? 'opacity-100' : 'opacity-0 focus-within:opacity-100 hover:opacity-100'}`;

  return (
    <div
      ref={arenaRef}
      className={`fixed inset-0 z-30 flex items-center justify-center bg-zinc-950 ${active ? '' : 'cursor-none'}`}
      style={{ padding: `${STAGE_PAD_REM}rem` }}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgb(139_92_246/0.15),transparent_65%)]"
      />

      <Stage
        key={game.matchId}
        gameId={info.id}
        manifestUrl={info.manifestUrl}
        players={game.players}
        progress={game.progress}
        selfPeerId={selfPeerId}
        seed={game.seed}
        aspect={aspect}
        muted={muted}
        onAspect={setAspect}
        onFps={setFps}
        onExit={exitToHub}
        soundRef={soundRef}
        onMutedChange={setMuted}
        canvasRef={canvasRef}
        iframeRef={iframeRef}
      />

      {/* Top-left: leave + title + rematch */}
      <div className={`absolute top-4 left-4 flex flex-wrap items-center gap-2 ${hud}`}>
        <button
          type="button"
          onClick={leaveRoom}
          className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-black/50 text-white/80 backdrop-blur-xl transition hover:bg-white/10 hover:text-white"
          aria-label="Thoát phòng"
          title="Thoát phòng"
        >
          <LogOut aria-hidden="true" className="h-4 w-4 -scale-x-100" strokeWidth={STROKE} />
        </button>
        <span className="rounded-full border border-white/10 bg-black/50 px-3.5 py-2 text-sm font-semibold text-white backdrop-blur-xl">
          {info.name}
        </span>
        <button
          type="button"
          onClick={() => {
            requestRematch();
            focusCanvas();
          }}
          disabled={iRequestedRematch}
          className={`inline-flex h-10 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold backdrop-blur-xl transition ${
            rematchReady.length > 0 && !iRequestedRematch
              ? 'border-primary bg-primary-solid text-white shadow-glow'
              : 'border-white/10 bg-black/50 text-white/90 hover:bg-white/10 disabled:opacity-70'
          }`}
          title="Mời mọi người chơi lại ván mới"
        >
          <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={STROKE} />
          {rematchLabel}
        </button>
      </div>

      {/* Top-center: incoming rematch invite banner */}
      <AnimatePresence>
        {rematchInviter && !iRequestedRematch && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="absolute top-16 left-1/2 z-10 flex -translate-x-1/2 items-center gap-3 rounded-full border border-primary/50 bg-zinc-900/90 py-1.5 pr-2 pl-4 text-xs text-white shadow-glow backdrop-blur-xl"
          >
            <span>
              <strong>{rematchInviter}</strong> mời chơi lại ({rematchReady.length}/{totalMembers})
            </span>
            <button
              type="button"
              onClick={() => {
                requestRematch();
                focusCanvas();
              }}
              className="rounded-full bg-primary-solid px-3 py-1 font-semibold text-white transition hover:brightness-110"
            >
              Chơi lại
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Top-right: disconnect pill + telemetry */}
      <div className={`absolute top-4 right-4 flex items-center gap-2 ${hud}`}>
        {disconnectedNames.length > 0 && (
          <span className="hidden items-center gap-1.5 rounded-full border border-net-bad/40 bg-net-bad/20 px-3 py-1.5 text-xs font-semibold text-red-200 backdrop-blur-xl sm:inline-flex">
            <WifiOff aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={STROKE} />
            {disconnectedNames.join(', ')} đã rời phòng
          </span>
        )}
        <TelemetryPill signal={signal} fps={fps} />
      </div>

      {/* Bottom: key hints + toggles */}
      <div className={`absolute inset-x-4 bottom-4 flex items-end justify-between gap-4 ${hud}`}>
        <div className="hidden rounded-2xl border border-white/10 bg-black/50 px-3 py-2 backdrop-blur-xl sm:block">
          <ControlsBar controls={meta.controls} />
        </div>
        <div className="ml-auto flex gap-2">
          {[
            {
              label: panelOpen ? 'Ẩn chat' : 'Mở chat',
              icon: MessageCircle,
              onClick: () => {
                togglePanel();
                focusCanvas();
              },
              badge: !panelOpen && unread > 0,
              pressed: panelOpen,
            },
            { label: muted ? 'Bật tiếng' : 'Tắt tiếng', icon: muted ? VolumeX : Volume2, onClick: toggleMute, badge: false, pressed: muted },
            ...(fullscreenSupported
              ? [
                  {
                    label: full ? 'Thoát toàn màn hình' : 'Toàn màn hình',
                    icon: full ? Minimize : Maximize,
                    onClick: () => {
                      toggleFullscreen();
                      focusCanvas();
                    },
                    badge: false,
                    pressed: full,
                  },
                ]
              : []),
          ].map(({ label, icon: Icon, onClick, badge, pressed }) => (
            <button
              key={label}
              type="button"
              onClick={onClick}
              aria-label={label}
              aria-pressed={pressed}
              title={label}
              className="relative flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-black/50 text-white/80 backdrop-blur-xl transition hover:bg-white/10 hover:text-white"
            >
              <Icon aria-hidden="true" className="h-4 w-4" strokeWidth={STROKE} />
              {badge && <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-net-bad" aria-hidden="true" />}
            </button>
          ))}
        </div>
      </div>

      <AnimatePresence>
        {showDisconnectModal && (
          <DisconnectModal
            key={disconnectedKey || 'dc'}
            disconnectedNames={disconnectedNames}
            onLeave={leaveRoom}
            onStay={() => {
              setDismissedDisconnectKey(disconnectedKey);
              focusCanvas();
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
