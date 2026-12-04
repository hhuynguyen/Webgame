import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Gamepad2, KeyRound, LogOut, MessageCircle, Moon, RotateCw, Search, Shield, Sun } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useAuthStore } from '../stores/authStore';
import { useRoomStore, type ConnectionStatus } from '../stores/roomStore';
import { socialBadge, useSocialStore } from '../stores/socialStore';
import { useThemeStore } from '../stores/themeStore';
import { AdminModal } from './AdminModal';
import { ChangePasswordModal } from './ChangePasswordModal';
import { Avatar } from './ui/Avatar';

const STROKE = 1.75;
/** Server room ids: 8 lowercase hex chars (crypto.randomBytes(4)). */
const ROOM_CODE_LENGTH = 8;
const ROOM_CODE_RE = /^[0-9a-f]{8}$/;

const CONNECTION: Record<ConnectionStatus, { text: string; dot: string }> = {
  online: { text: 'Online', dot: 'bg-net-good' },
  connecting: { text: 'Đang kết nối', dot: 'bg-net-mid animate-pulse' },
  disconnected: { text: 'Offline', dot: 'bg-net-bad' },
};

const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

function ThemeToggle() {
  const theme = useThemeStore((s) => s.theme);
  const toggle = useThemeStore((s) => s.toggle);
  const dark = theme === 'dark';
  return (
    <button
      type="button"
      onClick={toggle}
      className="icon-btn overflow-hidden"
      aria-label={dark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
      title={dark ? 'Giao diện sáng' : 'Giao diện tối'}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={theme}
          initial={{ rotate: -90, opacity: 0, scale: 0.6 }}
          animate={{ rotate: 0, opacity: 1, scale: 1 }}
          exit={{ rotate: 90, opacity: 0, scale: 0.6 }}
          transition={{ duration: 0.25, ease: 'easeOut' }}
          className="flex"
        >
          {dark ? <Moon className="h-5 w-5" strokeWidth={STROKE} /> : <Sun className="h-5 w-5" strokeWidth={STROKE} />}
        </motion.span>
      </AnimatePresence>
    </button>
  );
}

function QuickJoin({ disabled }: { disabled: boolean }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const joinRoom = useRoomStore((s) => s.joinRoom);
  const [code, setCode] = useState('');
  const valid = ROOM_CODE_RE.test(code);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!valid || disabled) return;
    joinRoom(code);
    setCode('');
    inputRef.current?.blur();
  };

  return (
    <form onSubmit={submit} className="relative hidden w-full max-w-xs md:block" role="search">
      <label htmlFor="quick-join" className="sr-only">
        Mã phòng
      </label>
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted"
        strokeWidth={STROKE}
      />
      <input
        id="quick-join"
        ref={inputRef}
        value={code}
        onChange={(e) => setCode(e.target.value.toLowerCase().replace(/[^0-9a-f]/g, '').slice(0, ROOM_CODE_LENGTH))}
        placeholder="Nhập mã phòng…"
        autoComplete="off"
        spellCheck={false}
        disabled={disabled}
        className="field w-full pr-20 pl-10 font-mono tracking-wider placeholder:font-sans placeholder:tracking-normal disabled:opacity-50"
      />
      {valid ? (
        <button
          type="submit"
          className="absolute top-1/2 right-1.5 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-primary-solid text-white"
          aria-label="Vào phòng"
        >
          <ArrowRight className="h-4 w-4" strokeWidth={STROKE} />
        </button>
      ) : (
        <kbd className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 rounded-md border border-line-strong px-1.5 font-mono text-[11px] text-muted">
          {IS_MAC ? '⌘K' : 'Ctrl K'}
        </kbd>
      )}
    </form>
  );
}

export function Header() {
  const user = useAuthStore((s) => s.user);
  const token = useAuthStore((s) => s.token);
  const logout = useAuthStore((s) => s.logout);
  const connection = useRoomStore((s) => s.connection);
  const inRoom = useRoomStore((s) => s.room !== null);
  const connect = useRoomStore((s) => s.connect);
  const panelOpen = useSocialStore((s) => s.panelOpen);
  const togglePanel = useSocialStore((s) => s.togglePanel);
  const badge = useSocialStore((s) => socialBadge(s) + s.unreadGlobal + s.unreadRoom);
  const [adminOpen, setAdminOpen] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const status = CONNECTION[connection];

  return (
    <header className="sticky top-0 z-40 px-3 pt-3 sm:px-6">
      <div className="glass mx-auto flex max-w-[1600px] items-center gap-3 rounded-2xl px-3 py-2 shadow-card sm:px-4">
        <a href="/" className="flex shrink-0 items-center gap-2.5 rounded-xl pr-2" aria-label="Game Hub – trang chủ">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-cyan-500 text-white shadow-glow">
            <Gamepad2 aria-hidden="true" className="h-5 w-5" strokeWidth={STROKE} />
          </span>
          <span className="hidden bg-gradient-to-r from-violet-500 to-cyan-500 bg-clip-text font-display text-lg font-extrabold tracking-tight text-transparent sm:inline">
            GameHub
          </span>
        </a>

        {user && <QuickJoin disabled={connection !== 'online' || inRoom} />}

        <div className="ml-auto flex items-center gap-1 sm:gap-2">
          {user && (
            <span className="hidden items-center gap-2 rounded-full px-3 text-xs font-medium text-body lg:flex">
              <span className={`h-2 w-2 rounded-full ${status.dot}`} aria-hidden="true" />
              {status.text}
              {connection === 'disconnected' && token && (
                <button
                  type="button"
                  onClick={() => connect(token)}
                  className="ml-1 inline-flex items-center gap-1 text-primary-ink hover:underline"
                >
                  <RotateCw aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={STROKE} /> Thử lại
                </button>
              )}
            </span>
          )}

          <ThemeToggle />

          {user && (
            <>
              <button
                type="button"
                onClick={togglePanel}
                aria-pressed={panelOpen}
                aria-label={badge > 0 ? `Chat & bạn bè, ${badge} mới` : 'Chat & bạn bè'}
                className={`icon-btn relative ${panelOpen ? 'bg-elevated text-primary-ink' : ''}`}
              >
                <MessageCircle aria-hidden="true" className="h-5 w-5" strokeWidth={STROKE} />
                {badge > 0 && !panelOpen && (
                  <span className="absolute top-1 right-1 min-w-4 rounded-full bg-net-bad px-1 text-[10px] leading-4 font-bold text-white">
                    {badge > 99 ? '99+' : badge}
                  </span>
                )}
              </button>

              {user.isAdmin && (
                <button
                  type="button"
                  onClick={() => setAdminOpen(true)}
                  className="icon-btn text-primary-ink"
                  aria-label="Admin Panel"
                  title="Admin Panel"
                >
                  <Shield aria-hidden="true" className="h-5 w-5" strokeWidth={STROKE} />
                </button>
              )}

              <button
                type="button"
                onClick={() => setPwOpen(true)}
                className="icon-btn"
                aria-label="Đổi mật khẩu"
                title="Đổi mật khẩu"
              >
                <KeyRound aria-hidden="true" className="h-4 w-4" strokeWidth={STROKE} />
              </button>

              <div className="flex items-center gap-2 rounded-full border border-line py-1 pr-1 pl-1">
                <Avatar name={user.username} size="sm" />
                <span className="hidden max-w-32 truncate text-sm font-semibold text-heading sm:inline">
                  {user.username}
                </span>
                <button
                  type="button"
                  onClick={logout}
                  className="icon-btn h-8 w-8"
                  aria-label="Đăng xuất"
                  title="Đăng xuất"
                >
                  <LogOut aria-hidden="true" className="h-4 w-4" strokeWidth={STROKE} />
                </button>
              </div>
            </>
          )}
        </div>
      </div>
      {adminOpen && <AdminModal onClose={() => setAdminOpen(false)} />}
      {pwOpen && <ChangePasswordModal onClose={() => setPwOpen(false)} />}
    </header>
  );
}
