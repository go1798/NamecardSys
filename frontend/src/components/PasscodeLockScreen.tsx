import { useEffect, useState } from 'react';
import {
  Crown,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  ScanFace,
  ShieldCheck,
  Ticket,
  User,
  UserPlus,
} from 'lucide-react';
import { apiClient } from '../services/api';
import { isPlatformBiometricAvailable, unlockWithBiometric } from '../utils/webauthn';
import { LegalDocsModal, type LegalDocType } from './LegalDocsModal';
import type { UserSummary } from '../types';

interface PasscodeLockScreenProps {
  needsInitialSetup: boolean;
  webauthnRegistered: boolean;
  onAuthenticated: (user: UserSummary) => void;
}

export function PasscodeLockScreen({
  needsInitialSetup,
  webauthnRegistered,
  onAuthenticated,
}: PasscodeLockScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>(needsInitialSetup ? 'register' : 'login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [biometricLoading, setBiometricLoading] = useState(false);
  const [biometricSupported, setBiometricSupported] = useState(false);
  const [legalDoc, setLegalDoc] = useState<LegalDocType | null>(null);

  useEffect(() => {
    if (needsInitialSetup) setMode('register');
  }, [needsInitialSetup]);

  useEffect(() => {
    void isPlatformBiometricAvailable().then((ok) => {
      setBiometricSupported(ok);
    });
  }, []);

  const handleBiometricUnlock = async () => {
    setBiometricLoading(true);
    setError(null);
    try {
      const user = await unlockWithBiometric();
      onAuthenticated(user);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Face ID / Touch ID 驗證未完成，請改用帳號密碼登入'
      );
    } finally {
      setBiometricLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError('請輸入 Email 與密碼');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'register' || needsInitialSetup) {
        if (!displayName.trim()) {
          setError('請填寫您的顯示名稱');
          setSubmitting(false);
          return;
        }
        if (password.length < 6) {
          setError('密碼長度至少需要 6 個字元');
          setSubmitting(false);
          return;
        }
        if (!needsInitialSetup && !inviteCode.trim()) {
          setError('請輸入管理員提供的邀請碼');
          setSubmitting(false);
          return;
        }
        const res = await apiClient.register({
          email: trimmedEmail,
          password,
          display_name: displayName.trim(),
          invite_code: needsInitialSetup ? undefined : inviteCode.trim(),
        });
        onAuthenticated(res.user);
      } else {
        const res = await apiClient.login(trimmedEmail, password);
        onAuthenticated(res.user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '驗證失敗，請檢查輸入內容');
    } finally {
      setSubmitting(false);
    }
  };

  const canUseFaceId = !needsInitialSetup && mode === 'login' && webauthnRegistered && biometricSupported;

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f5f5f7] px-4 py-8 dark:bg-[#0b0b0d]">
      <div className="w-full max-w-sm rounded-3xl border border-slate-200/80 bg-white p-7 shadow-2xl dark:border-white/10 dark:bg-[#18181b]">
        {/* Header Icon */}
        <div className="text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-tr from-[#3B82F6] via-[#6366F1] to-[#A855F7] text-white shadow-lg shadow-indigo-500/30">
            {needsInitialSetup ? (
              <Crown className="h-8 w-8" />
            ) : canUseFaceId ? (
              <ScanFace className="h-8 w-8" />
            ) : (
              <Lock className="h-7 w-7" />
            )}
          </div>

          <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">NCS鑫雲人脈系統</h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
            {needsInitialSetup
              ? '首次系統初始化：建立第一位管理員帳號'
              : '鑫動力整合行銷 · 專屬雲端人脈管理平台'}
          </p>
        </div>

        {/* 首次建立管理員提示 */}
        {needsInitialSetup ? (
          <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-left text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
            <p className="font-bold">👑 系統初始化</p>
            <p className="mt-0.5 leading-relaxed opacity-90">
              您建立的第一個帳號將自動成為管理員，並完整繼承資料庫中既有的所有名片、數位名片與標籤紀錄。
            </p>
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-2 rounded-2xl bg-slate-100 p-1 dark:bg-white/5">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`rounded-xl py-2 text-xs font-bold transition cursor-pointer ${
                mode === 'login'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-[#27272a] dark:text-white'
                  : 'text-slate-500 dark:text-zinc-400'
              }`}
            >
              會員登入
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`rounded-xl py-2 text-xs font-bold transition cursor-pointer ${
                mode === 'register'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-[#27272a] dark:text-white'
                  : 'text-slate-500 dark:text-zinc-400'
              }`}
            >
              邀請碼註冊
            </button>
          </div>
        )}

        {/* Face ID / Touch ID 主按鈕 */}
        {canUseFaceId && (
          <div className="mt-4">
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
              {biometricLoading ? '驗證 Face ID 中...' : '使用 Face ID / Touch ID 一鍵登入'}
            </button>

            <div className="mt-4 flex items-center gap-2 text-[11px] text-slate-400 dark:text-zinc-500">
              <span className="h-px flex-1 bg-slate-200 dark:bg-white/10" />
              <span>或以 Email 密碼登入</span>
              <span className="h-px flex-1 bg-slate-200 dark:bg-white/10" />
            </div>
          </div>
        )}

        {/* 登入 / 註冊表單 */}
        <form onSubmit={handleSubmit} className="mt-4 space-y-3 text-left">
          {(mode === 'register' || needsInitialSetup) && (
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-500 dark:text-zinc-400">
                顯示名稱
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="例：林劍鑫 Mike"
                  required
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-3.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-[#111114] dark:text-white"
                />
              </div>
            </div>
          )}

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-500 dark:text-zinc-400">
              電子信箱
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
                required
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-3.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-[#111114] dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-500 dark:text-zinc-400">
              密碼
            </label>
            <div className="relative">
              <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="請輸入密碼"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                required
                minLength={6}
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-3.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-[#111114] dark:text-white"
              />
            </div>
          </div>

          {!needsInitialSetup && mode === 'register' && (
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-500 dark:text-zinc-400">
                邀請碼
              </label>
              <div className="relative">
                <Ticket className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-amber-500" />
                <input
                  type="text"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  placeholder="請向系統管理員索取邀請碼"
                  required
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-3.5 text-sm font-mono uppercase tracking-wider text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-[#111114] dark:text-white"
                />
              </div>
            </div>
          )}

          {error && (
            <p className="rounded-xl bg-rose-50 px-3 py-2 text-center text-xs font-semibold text-rose-600 dark:bg-rose-500/10 dark:text-rose-400">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="mt-1 flex w-full items-center justify-center gap-2 rounded-2xl bg-slate-900 py-3 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-40 dark:bg-white dark:text-slate-950 cursor-pointer"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : needsInitialSetup || mode === 'register' ? (
              <UserPlus className="h-4 w-4" />
            ) : (
              <ShieldCheck className="h-4 w-4" />
            )}
            {needsInitialSetup
              ? '建立管理員帳號並進入'
              : mode === 'register'
                ? '使用邀請碼註冊'
                : '登入名片夾'}
          </button>
        </form>

        {!needsInitialSetup && mode === 'login' && !webauthnRegistered && (
          <p className="mt-4 text-center text-[11px] text-slate-400 dark:text-zinc-500">
            💡 登入後可至「設定 → 應用加鎖與隱私」綁定個人專屬 Apple Face ID / Touch ID
          </p>
        )}

        {/* 台灣法規告知與條款查閱入口 */}
        <div className="mt-5 border-t border-slate-100 pt-3.5 text-center text-[11px] text-slate-400 dark:border-white/10 dark:text-zinc-500">
          <p>
            登入或註冊即代表您同意本系統之
            <button
              type="button"
              onClick={() => setLegalDoc('terms')}
              className="mx-0.5 font-semibold text-indigo-600 hover:underline dark:text-indigo-400 cursor-pointer"
            >
              《服務條款》
            </button>
            與
            <button
              type="button"
              onClick={() => setLegalDoc('privacy')}
              className="mx-0.5 font-semibold text-indigo-600 hover:underline dark:text-indigo-400 cursor-pointer"
            >
              《隱私權條款》
            </button>
          </p>
          <p className="mt-1 text-[10px]">© {new Date().getFullYear()} 鑫動力整合行銷 版權所有</p>
        </div>
      </div>

      <LegalDocsModal
        docType={legalDoc}
        onSwitchDoc={setLegalDoc}
        onClose={() => setLegalDoc(null)}
      />
    </div>
  );
}
