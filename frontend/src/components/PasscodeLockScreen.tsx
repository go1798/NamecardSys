import { useEffect, useState } from 'react';
import { KeyRound, Loader2, Lock, ScanFace, ShieldCheck } from 'lucide-react';
import { apiClient } from '../services/api';
import { isPlatformBiometricAvailable, unlockWithBiometric } from '../utils/webauthn';

interface PasscodeLockScreenProps {
  webauthnRegistered: boolean;
  onUnlocked: () => void;
}

export function PasscodeLockScreen({
  webauthnRegistered,
  onUnlocked,
}: PasscodeLockScreenProps) {
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [biometricLoading, setBiometricLoading] = useState(false);
  const [biometricSupported, setBiometricSupported] = useState(false);
  const [showPasscodeInput, setShowPasscodeInput] = useState(!webauthnRegistered);

  useEffect(() => {
    void isPlatformBiometricAvailable().then((ok) => {
      setBiometricSupported(ok);
      if (!ok || !webauthnRegistered) {
        setShowPasscodeInput(true);
      }
    });
  }, [webauthnRegistered]);

  const handleBiometricUnlock = async () => {
    setBiometricLoading(true);
    setError(null);
    try {
      await unlockWithBiometric();
      onUnlocked();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Face ID / Touch ID 驗證未完成，請重試或改用密碼'
      );
      setShowPasscodeInput(true);
    } finally {
      setBiometricLoading(false);
    }
  };

  const handlePasscodeSubmit = async (e: React.FormEvent) => {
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

  const canUseFaceId = webauthnRegistered && biometricSupported;

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f5f5f7] px-4 dark:bg-[#0b0b0d]">
      <div className="w-full max-w-sm rounded-3xl border border-slate-200/80 bg-white p-7 text-center shadow-2xl dark:border-white/10 dark:bg-[#18181b]">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-tr from-[#3B82F6] via-[#6366F1] to-[#A855F7] text-white shadow-lg shadow-indigo-500/30">
          {canUseFaceId ? <ScanFace className="h-8 w-8" /> : <Lock className="h-7 w-7" />}
        </div>

        <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">NamecardSys</h1>
        <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
          {canUseFaceId
            ? '使用 Apple Face ID / Touch ID 快速解鎖您的人脈名片夾'
            : '已啟用個人存取保護，解鎖後將自動記住登入狀態 30 天'}
        </p>

        {/* Face ID / Touch ID 主按鈕 */}
        {canUseFaceId && (
          <div className="mt-5 space-y-2.5">
            <button
              type="button"
              disabled={biometricLoading}
              onClick={() => void handleBiometricUnlock()}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#3B82F6] via-[#6366F1] to-[#A855F7] py-3.5 text-sm font-bold text-white shadow-lg shadow-indigo-500/30 hover:brightness-110 active:scale-[0.99] transition disabled:opacity-50 cursor-pointer"
            >
              {biometricLoading ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <ScanFace className="h-5 w-5" />
              )}
              {biometricLoading ? '驗證 Face ID 中...' : '使用 Face ID / Touch ID 解鎖'}
            </button>

            {!showPasscodeInput && (
              <button
                type="button"
                onClick={() => setShowPasscodeInput(true)}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 hover:text-slate-600 dark:text-zinc-500 dark:hover:text-zinc-300 cursor-pointer"
              >
                <KeyRound className="h-3.5 w-3.5" />
                改用個人密碼輸入
              </button>
            )}
          </div>
        )}

        {/* 備援密碼輸入表單 */}
        {showPasscodeInput && (
          <form onSubmit={handlePasscodeSubmit} className="mt-5">
            {canUseFaceId && (
              <div className="mb-3 flex items-center gap-2 text-[11px] text-slate-400 dark:text-zinc-500">
                <span className="h-px flex-1 bg-slate-200 dark:bg-white/10" />
                <span>或輸入個人密碼</span>
                <span className="h-px flex-1 bg-slate-200 dark:bg-white/10" />
              </div>
            )}

            <input
              type="password"
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder="請輸入個人存取密碼"
              autoFocus={!canUseFaceId}
              className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-center text-sm tracking-widest text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-[#111114] dark:text-white"
            />

            <button
              type="submit"
              disabled={submitting || !passcode.trim()}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-slate-900 py-3 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-40 dark:bg-white dark:text-slate-950 cursor-pointer"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ShieldCheck className="h-4 w-4" />
              )}
              密碼解鎖
            </button>
          </form>
        )}

        {error && <p className="mt-3 text-xs font-semibold text-rose-500">{error}</p>}

        {!webauthnRegistered && (
          <p className="mt-4 text-[11px] text-slate-400 dark:text-zinc-500">
            💡 密碼登入後，可至「設定 → 隱私與存取密碼保護」一鍵綁定 iPhone Face ID / Mac Touch ID！
          </p>
        )}
      </div>
    </div>
  );
}
