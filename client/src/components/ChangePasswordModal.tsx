import { KeyRound, Loader2, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { api } from '../api/client';
import { errorMessage } from '../lib/guards';
import { useToastStore } from '../stores/toastStore';

export function ChangePasswordModal({ onClose }: { onClose: () => void }) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pushToast = useToastStore((s) => s.push);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirm) {
      setError('Mật khẩu xác nhận không khớp');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await api.changePassword(currentPassword, newPassword);
      pushToast('Đổi mật khẩu thành công');
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <form
        onSubmit={(e) => void onSubmit(e)}
        className="w-full max-w-sm space-y-4 rounded-2xl border border-line bg-surface p-6 shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-display text-lg font-bold text-heading">
            <KeyRound className="h-5 w-5 text-primary-ink" />
            Đổi mật khẩu
          </div>
          <button type="button" onClick={onClose} className="icon-btn h-8 w-8" aria-label="Đóng">
            <X className="h-4 w-4" />
          </button>
        </div>

        <label className="block space-y-1 text-sm">
          <span className="text-body">Mật khẩu hiện tại</span>
          <input
            type="password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            required
            className="w-full rounded-lg border border-line-strong bg-elevated px-3 py-2 text-heading outline-none focus:border-primary"
          />
        </label>

        <label className="block space-y-1 text-sm">
          <span className="text-body">Mật khẩu mới (tối thiểu 6 ký tự)</span>
          <input
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            required
            minLength={6}
            className="w-full rounded-lg border border-line-strong bg-elevated px-3 py-2 text-heading outline-none focus:border-primary"
          />
        </label>

        <label className="block space-y-1 text-sm">
          <span className="text-body">Nhập lại mật khẩu mới</span>
          <input
            type="password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            required
            minLength={6}
            className="w-full rounded-lg border border-line-strong bg-elevated px-3 py-2 text-heading outline-none focus:border-primary"
          />
        </label>

        {error && <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-400">{error}</p>}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="btn-ghost">
            Hủy
          </button>
          <button type="submit" disabled={submitting} className="btn-primary">
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Lưu mật khẩu
          </button>
        </div>
      </form>
    </div>
  );
}
