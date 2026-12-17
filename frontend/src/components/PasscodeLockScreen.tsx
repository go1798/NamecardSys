import { useState } from 'react';
import { Loader2, Lock, ShieldCheck } from 'lucide-react';
import { apiClient } from '../services/api';

interface PasscodeLockScreenProps {
  onUnlocked: () => void;
}

export function PasscodeLockScreen({ onUnlocked }: PasscodeLockScreenProps) {
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passcode.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      await apiClient.login(passcode.trim());
      onUnlocked();
    } catch (err) {
      setError(err instanceof Error ? err.message : '存取密碼錯誤');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f5f5f7] px-4 dark:bg-[#0b0b0d]">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm rounded-3xl border border-slate-200/80 bg-white p-7 text-center shadow-2xl dark:border-white/10 dark:bg-[#18181b]"
      >
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-tr from-[#3B82F6] via-[#6366F1] to-[#A855F7] text-white shadow-lg shadow-indigo-500/30">
          <Lock className="h-7 w-7" />
        </div>

        <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">NamecardSys</h1>
        <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
          已啟用個人存取密碼保護，輸入後將自動記住登入狀態 30 天
        </p>

        <input
          type="password"
          value={passcode}
          onChange={(e) => setPasscode(e.target.value)}
          placeholder="請輸入個人存取密碼"
          autoFocus
          className="mt-5 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-center text-sm tracking-widest text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-[#111114] dark:text-white"
        />

        {error && <p className="mt-2 text-xs font-semibold text-rose-500">{error}</p>}

        <button
          type="submit"
          disabled={submitting || !passcode.trim()}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 py-3 text-sm font-bold text-white hover:bg-indigo-700 disabled:opacity-40 cursor-pointer"
        >
          {submitting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <ShieldCheck className="h-4 w-4" />
          )}
          解鎖名片夾
        </button>
      </form>
    </div>
  );
}
