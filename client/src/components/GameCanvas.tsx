import { Loader2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { PeerInfo } from '../api/protocol';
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

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let disposed = false;
    let frameId = 0;
    const input = new InputManager(canvas);
    const mesh = getPeerMesh();
    const indexByPeer = new Map(players.map((p, i) => [p.peerId, i]));
    const localIndex = indexByPeer.get(selfPeerId) ?? 0;

    const fail = (err: unknown) => {
      if (disposed) return;
      cancelAnimationFrame(frameId);
      mesh?.setPacketHandler(null);
      setError(errorMessage(err));
      setState('error');
    };

    setState('loading');
    setError(null);

    loadGame(manifestUrl, { canvas, send: (bytes) => mesh?.broadcast(bytes) })
      .then((game) => {
        if (disposed) return;
        game.init(localIndex, players.length, seed);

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
            const { x, y, buttons } = input.pointer;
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
    };
  }, [manifestUrl, players, selfPeerId, seed]);

  return (
    <div className="relative overflow-hidden rounded-xl border border-slate-800 bg-black">
      <canvas
        ref={canvasRef}
        tabIndex={0}
        className="block h-auto w-full outline-none [image-rendering:pixelated]"
      />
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
