import { ArrowLeft, ExternalLink, Loader2, Maximize, Minimize } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import type { GameInfo } from '../api/protocol';

const STROKE = 1.75;

/**
 * The embedded client runs on its own origin (enforced server-side), so the sandbox may grant
 * allow-same-origin to that origin without exposing the hub's storage or token.
 */
const SANDBOX = 'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox';
const ALLOW = 'fullscreen; autoplay; clipboard-read; clipboard-write; gamepad';

/**
 * A credentialless iframe (Chromium) loads without COEP/CORP headers, so a game that embeds
 * third-party frames (e.g. Google Street View) still runs under the hub's cross-origin isolation.
 * It gets fresh, ephemeral cookies and storage for each hub page load.
 */
const CREDENTIALLESS_SUPPORTED =
  typeof HTMLIFrameElement !== 'undefined' && 'credentialless' in HTMLIFrameElement.prototype;
// React sets this as the DOM property when it exists, so the value must be truthy (an empty string is not).
const CREDENTIALLESS_ATTRS: Readonly<Record<string, string>> = { credentialless: 'true' };

function useFullscreen(target: React.RefObject<HTMLElement | null>): [boolean, () => void] {
  const [full, setFull] = useState(false);
  useEffect(() => {
    const onChange = () => setFull(document.fullscreenElement !== null);
    document.addEventListener('fullscreenchange', onChange);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    };
  }, []);
  const toggle = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else void target.current?.requestFullscreen().catch(() => {});
  };
  return [full, toggle];
}

/**
 * Asks the hub for the game's launch URL (a one-time sign-on link when the game supports it).
 * Falls back to the plain play URL, so the game still opens with its own login.
 */
function useLaunchUrl(game: GameInfo): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setUrl(null);
    api
      .launchGame(game.id)
      .catch(() => game.playUrl)
      .then((next) => {
        if (live) setUrl(next);
      });
    return () => {
      live = false;
    };
  }, [game.id, game.playUrl]);
  return url;
}

/** Full-window player for `kind: 'web'` games: a toolbar plus the game's own web client in an iframe. */
export function WebGameFrame({ game, onClose }: { game: GameInfo; onClose: () => void }) {
  const shell = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState(false);
  const [full, toggleFull] = useFullscreen(shell);
  const src = useLaunchUrl(game);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // Esc belongs to the game while the iframe has focus; this only fires when the hub toolbar does.
      if (event.key === 'Escape' && !document.fullscreenElement) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!game.playUrl) return null;
  const embeddable = !game.credentialless || CREDENTIALLESS_SUPPORTED;

  return (
    <div ref={shell} className="fixed inset-0 z-50 flex flex-col bg-black">
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-white/10 bg-surface px-2 sm:px-3">
        <button type="button" onClick={onClose} className="btn-ghost px-3 py-1.5 text-sm">
          <ArrowLeft aria-hidden="true" className="h-4 w-4" strokeWidth={STROKE} /> Về sảnh
        </button>
        <h1 className="min-w-0 flex-1 truncate text-sm font-bold text-heading">{game.name}</h1>
        <a
          href={game.playUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="icon-btn h-9 w-9"
          aria-label="Mở trong tab mới"
          title="Mở trong tab mới"
        >
          <ExternalLink aria-hidden="true" className="h-4 w-4" strokeWidth={STROKE} />
        </a>
        <button
          type="button"
          onClick={toggleFull}
          className="icon-btn h-9 w-9"
          aria-label={full ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
          title={full ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
        >
          {full ? (
            <Minimize aria-hidden="true" className="h-4 w-4" strokeWidth={STROKE} />
          ) : (
            <Maximize aria-hidden="true" className="h-4 w-4" strokeWidth={STROKE} />
          )}
        </button>
      </header>
      <div className="relative min-h-0 flex-1">
        {!embeddable && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-6 text-center text-white/80">
            <p className="max-w-md text-sm">
              Trình duyệt này không nhúng được {game.name} trong trang. Hãy mở game trong tab mới (hoặc dùng Chrome/Edge).
            </p>
            <a href={src ?? game.playUrl} target="_blank" rel="noopener noreferrer" className="btn-primary">
              <ExternalLink aria-hidden="true" className="h-4 w-4" strokeWidth={STROKE} /> Mở trong tab mới
            </a>
          </div>
        )}
        {embeddable && (!loaded || !src) && (
          <div className="absolute inset-0 flex items-center justify-center text-white/70">
            <Loader2 aria-label="Đang tải" className="h-6 w-6 animate-spin" />
          </div>
        )}
        {embeddable && src && (
          <iframe
            {...(game.credentialless ? CREDENTIALLESS_ATTRS : {})}
            src={src}
            title={game.name}
            sandbox={SANDBOX}
            allow={ALLOW}
            referrerPolicy="no-referrer"
            onLoad={() => setLoaded(true)}
            className="h-full w-full border-0"
          />
        )}
      </div>
    </div>
  );
}
