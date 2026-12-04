import { Check, Copy, Database, KeyRound, Loader2, RefreshCw, Shield, Trash2, Users, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import type { AdminUserEntry, GameSaveMeta, ResetCodeResponse } from '../api/protocol';
import { errorMessage } from '../lib/guards';
import { useAuthStore } from '../stores/authStore';
import { useToastStore } from '../stores/toastStore';

type Tab = 'users' | 'saves';

export function AdminModal({ onClose }: { onClose: () => void }) {
  const currentUser = useAuthStore((s) => s.user);
  const pushToast = useToastStore((s) => s.push);
  const [tab, setTab] = useState<Tab>('users');
  const [users, setUsers] = useState<AdminUserEntry[]>([]);
  const [saves, setSaves] = useState<GameSaveMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [resetInfo, setResetInfo] = useState<ResetCodeResponse | null>(null);
  const [copied, setCopied] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [u, s] = await Promise.all([api.adminUsers(), api.adminSaves()]);
      setUsers(u);
      setSaves(s);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleResetCode = async (user: AdminUserEntry) => {
    try {
      const res = await api.adminCreateResetCode(user.id);
      setResetInfo(res);
      setCopied(false);
    } catch (err) {
      pushToast(errorMessage(err));
    }
  };

  const handleDeleteUser = async (user: AdminUserEntry) => {
    try {
      await api.adminDeleteUser(user.id);
      setUsers((prev) => prev.filter((u) => u.id !== user.id));
      pushToast(`Đã xóa tài khoản ${user.username}`);
    } catch (err) {
      pushToast(errorMessage(err));
    }
  };

  const handleDeleteSave = async (save: GameSaveMeta) => {
    try {
      await api.adminDeleteSave(save.id);
      setSaves((prev) => prev.filter((s) => s.id !== save.id));
      pushToast(`Đã xóa save "${save.slot}"`);
    } catch (err) {
      pushToast(errorMessage(err));
    }
  };

  const copyResetCode = async () => {
    if (!resetInfo) return;
    await navigator.clipboard.writeText(resetInfo.code).catch(() => {});
    setCopied(true);
    pushToast('Đã sao chép mã reset');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl">
        <div className="flex items-center justify-between border-b border-line px-6 py-4">
          <div className="flex items-center gap-2 font-display text-lg font-bold text-heading">
            <Shield className="h-5 w-5 text-primary-ink" />
            Admin Panel
          </div>
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => void loadAll()} className="icon-btn h-8 w-8" aria-label="Làm mới">
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button type="button" onClick={onClose} className="icon-btn h-8 w-8" aria-label="Đóng">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex gap-2 border-b border-line px-6 py-2.5 text-sm">
          <button
            type="button"
            onClick={() => setTab('users')}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-medium transition ${
              tab === 'users' ? 'bg-primary-solid text-white' : 'text-body hover:bg-elevated hover:text-heading'
            }`}
          >
            <Users className="h-4 w-4" /> Tài khoản ({users.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('saves')}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-medium transition ${
              tab === 'saves' ? 'bg-primary-solid text-white' : 'text-body hover:bg-elevated hover:text-heading'
            }`}
          >
            <Database className="h-4 w-4" /> Cloud Saves ({saves.length})
          </button>
        </div>

        {resetInfo && (
          <div className="mx-6 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/40 bg-primary/10 px-4 py-3 text-sm">
            <div>
              <div className="font-semibold text-heading">
                Mã reset cho <span className="text-primary-ink">{resetInfo.username}</span> (hiệu lực 15 phút):
              </div>
              <div className="mt-0.5 font-mono text-base font-bold tracking-wider text-heading">
                {resetInfo.code}
              </div>
            </div>
            <button type="button" onClick={() => void copyResetCode()} className="btn-ghost px-3 py-1.5 text-xs">
              {copied ? <Check className="h-3.5 w-3.5 text-net-good" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Đã chép' : 'Sao chép'}
            </button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-6">
          {loading ? (
            <div className="flex items-center justify-center py-12 text-muted">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
          ) : error ? (
            <p className="rounded-xl bg-red-500/10 p-4 text-sm text-red-400">{error}</p>
          ) : tab === 'users' ? (
            <div className="space-y-2">
              {users.map((u) => {
                const isSelf = currentUser?.id === u.id;
                return (
                  <div
                    key={u.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-elevated/60 px-4 py-3"
                  >
                    <div>
                      <div className="flex items-center gap-2 font-semibold text-heading">
                        {u.username}
                        {u.isAdmin && (
                          <span className="rounded-full bg-primary/20 px-2 py-0.5 text-[11px] font-semibold text-primary-ink">
                            Admin
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-muted">
                        ID #{u.id} · Tạo lúc {u.createdAt} · {u.saveCount} save
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleResetCode(u)}
                        className="btn-ghost px-3 py-1.5 text-xs"
                      >
                        <KeyRound className="h-3.5 w-3.5" /> Tạo mã Reset
                      </button>
                      <button
                        type="button"
                        disabled={isSelf}
                        onClick={() => void handleDeleteUser(u)}
                        className="icon-btn h-8 w-8 text-net-bad hover:bg-net-bad/15 disabled:opacity-30"
                        title={isSelf ? 'Không thể xóa chính mình' : 'Xóa tài khoản'}
                        aria-label={`Xóa ${u.username}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : saves.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted">Chưa có bản Cloud Save nào trên server.</p>
          ) : (
            <div className="space-y-2">
              {saves.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-line bg-elevated/60 px-4 py-3"
                >
                  <div>
                    <div className="flex items-center gap-2 font-semibold text-heading">
                      <span>{s.gameId}</span>
                      <span className="rounded-md bg-surface px-2 py-0.5 font-mono text-xs text-body">{s.slot}</span>
                      {s.shared && <span className="badge text-[11px]">Save chung</span>}
                    </div>
                    <div className="text-xs text-muted">
                      Bởi {s.username} · {(s.sizeBytes / 1024).toFixed(1)} KB ·{' '}
                      {new Date(s.updatedAt).toLocaleString('vi-VN')}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeleteSave(s)}
                    className="icon-btn h-8 w-8 text-net-bad hover:bg-net-bad/15"
                    aria-label="Xóa save"
                    title="Xóa save"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
