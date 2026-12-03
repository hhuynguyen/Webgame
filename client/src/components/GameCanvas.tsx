import { Loader2, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { PeerInfo } from '../api/protocol';
import { SoundBoard } from '../engine/audio';
import { InputManager } from '../engine/input-manager';
import { loadGame } from '../engine/wasm-loader';
import { errorMessage } from '../lib/guards';
import { getPeerMesh } from '../stores/roomStore';

interface GameCanvasProps {
  manifestUrl: string;
  players: PeerInfo[];
  selfPeerId: string;
  seed: number;
}

const MAX_FRAME_MS = 100; // clamp dt after tab switches

export function GameCanvas({ manifestUrl, players, selfPeerId, seed }: GameCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<'loading' | 'running' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);
  const soundRef = useRef<SoundBoard | null>(null);
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let disposed = false;
    let frameId = 0;
    const input = new InputManager(canvas);
    const sound = new SoundBoard();
    soundRef.current = sound;
    setMuted(sound.muted);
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

    setState('loading');
    setError(null);

    loadGame(manifestUrl, {
      canvas,
      send: (bytes) => mesh?.broadcast(bytes),
      playSound: (id, param) => sound.play(id, param),
      sendReliable: (toIndex, bytes) => {
        if (toIndex < 0) {
          mesh?.sendReliable(null, bytes);
          return;
        }
        const peer = players[toIndex];
        if (peer && peer.peerId !== selfPeerId) mesh?.sendReliable(peer.peerId, bytes);
      },
    })
      .then((game) => {
        if (disposed) return;
        game.init(localIndex, players.length, seed, players.map((p) => p.username));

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
        const frame = (now: number) => {
          const dt = Math.min(now - last, MAX_FRAME_MS);
          last = now;
          try {
            const { x, y, buttons } = input.readPointerFrame();
            game.setInput(input.mask);
            game.setPointer(x, y, buttons);
            game.update(dt);
            game.render();
          } catch (err) {
            fail(err); // Wasm trap: stop the loop instead of spamming errors
            return;
          }
          frameId = requestAnimationFrame(frame);
        };
        frameId = requestAnimationFrame(frame);
        setState('running');
        canvas.focus();
      })
      .catch(fail);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      input.detach();
      mesh?.setPacketHandler(null);
      mesh?.setMessageHandler(null);
      window.removeEventListener('keydown', unlockAudio);
      window.removeEventListener('pointerdown', unlockAudio);
      sound.dispose();
      soundRef.current = null;
    };
  }, [manifestUrl, players, selfPeerId, seed]);

  const toggleMute = () => {
    const sound = soundRef.current;
    if (!sound) return;
    sound.setMuted(!sound.muted);
    setMuted(sound.muted);
    canvasRef.current?.focus();
  };

  return (
    <div className="relative overflow-hidden rounded-xl border border-slate-800 bg-black">
      <canvas
        ref={canvasRef}
        tabIndex={0}
        className="block h-auto w-full outline-none"
      />
      {state === 'running' && (
        <button
          onClick={toggleMute}
          className="absolute right-2 bottom-2 rounded-lg bg-slate-900/70 p-1.5 text-slate-300 hover:text-white"
          title={muted ? 'Unmute' : 'Mute'}
        >
          {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
        </button>
      )}
      {state === 'loading' && (
        <div className="absolute inset-0 flex items-center justify-center gap-2 text-slate-300">
          <Loader2 className="h-5 w-5 animate-spin" /> Loading game…
        </div>
      )}
      {state === 'error' && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-950/90 p-6 text-center text-sm text-red-300">
          {error}
        </div>
      )}
    </div>
  );
}
