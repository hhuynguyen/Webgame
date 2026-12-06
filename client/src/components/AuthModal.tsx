import { Loader2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useAuthStore } from '../stores/authStore';

type Mode = 'login' | 'register' | 'reset';

export function AuthModal() {
  const [mode, setMode] = useState<Mode>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [resetCode, setResetCode] = useState('');
  const status = useAuthStore((s) => s.status);
  const error = useAuthStore((s) => s.error);
  const login = useAuthStore((s) => s.login);
  const register = useAuthStore((s) => s.register);
  const resetPassword = useAuthStore((s) => s.resetPassword);
  const clearError = useAuthStore((s) => s.clearError);

  const submitting = status === 'submitting';

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (mode === 'reset') {
      void resetPassword(username.trim(), resetCode.trim(), password);
      return;
    }
    void (mode === 'login' ? login : register)(username.trim(), password);
  };

  const switchMode = (next: Mode) => {
    setMode(next);
    clearError();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur">
      <form
        onSubmit={onSubmit}
        className="w-full max-w-sm space-y-4 rounded-2xl border border-line bg-surface p-6 shadow-2xl"
      >
        <div className="flex items-center gap-3">
          <img
            src="/partybox-logo.jpg"
            alt="PartyBox"
            className="h-11 w-11 rounded-xl object-cover shadow-glow ring-1 ring-white/10"
          />
          <span className="font-display text-xl font-extrabold tracking-tight">
            <span className="text-cyan-600 dark:text-[#00e5ff]">Party</span>
            <span className="text-purple-600 dark:text-[#b23bff]">Box</span>
          </span>
        </div>

        <div className="grid grid-cols-2 gap-1 rounded-lg bg-elevated p-1 text-sm">
          {(['login', 'register'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => switchMode(m)}
              className={`rounded-md py-1.5 transition ${
                mode === m ? 'bg-surface font-medium text-heading shadow-sm' : 'text-body hover:text-heading'
              }`}
            >
              {m === 'login' ? 'Đăng nhập' : 'Đăng ký'}
            </button>
          ))}
        </div>

        <label className="block space-y-1 text-sm">
          <span className="text-body">Tên tài khoản</span>
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
            required
            minLength={3}
            maxLength={20}
            pattern="[A-Za-z0-9_]+"
            className="w-full rounded-lg border border-line-strong bg-elevated px-3 py-2 text-heading outline-none focus:border-primary"
          />
        </label>

        {mode === 'reset' && (
          <label className="block space-y-1 text-sm">
            <span className="text-body">Mã Reset (lấy từ Admin)</span>
            <input
              value={resetCode}
              onChange={(e) => setResetCode(e.target.value.toUpperCase())}
              placeholder="RST-XXXXXX"
              required
              className="w-full rounded-lg border border-line-strong bg-elevated px-3 py-2 font-mono text-heading uppercase outline-none focus:border-primary"
            />
          </label>
        )}

        <label className="block space-y-1 text-sm">
          <span className="text-body">{mode === 'reset' ? 'Mật khẩu mới' : 'Mật khẩu'}</span>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            required
            minLength={6}
            className="w-full rounded-lg border border-line-strong bg-elevated px-3 py-2 text-heading outline-none focus:border-primary"
          />
        </label>

        {error && <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-400">{error}</p>}

        <button
          type="submit"
          disabled={submitting}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-primary-solid py-2 font-medium text-white transition hover:brightness-110 disabled:opacity-60"
        >
          {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
          {mode === 'login' ? 'Đăng nhập' : mode === 'register' ? 'Tạo tài khoản' : 'Đặt lại mật khẩu'}
        </button>

        <div className="text-center text-xs">
          {mode !== 'reset' ? (
            <button
              type="button"
              onClick={() => switchMode('reset')}
              className="text-primary-ink hover:underline"
            >
              Quên mật khẩu? Dùng mã reset từ Admin
            </button>
          ) : (
            <button
              type="button"
              onClick={() => switchMode('login')}
              className="text-body hover:text-heading hover:underline"
            >
              Quay lại đăng nhập
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
