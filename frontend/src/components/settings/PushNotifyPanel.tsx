import { useEffect, useState } from 'react';
import { BellOff, BellRing, Check, Copy, Loader2, Send, VolumeX } from 'lucide-react';
import { apiClient, type PushPreferences } from '../../services/api';
import {
  getCurrentPushSubscription,
  isWebPushSupported,
  subscribeBrowserPush,
  unsubscribeBrowserPush,
} from '../../utils/webPushClient';

interface PushNotifyPanelProps {
  isDemoMode: boolean;
  onToast: (msg: string) => void;
}

function MiniToggle({
  checked,
  disabled,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-45 cursor-pointer ${
        checked ? 'bg-sky-500' : 'bg-slate-300 dark:bg-zinc-700'
      }`}
    >
      <span
        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-5' : 'translate-x-0.5'
        }`}
      />
    </button>
  );
}

export function PushNotifyPanel({ isDemoMode, onToast }: PushNotifyPanelProps) {
  const supported = isWebPushSupported();
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [savingPref, setSavingPref] = useState(false);
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [subscribedCount, setSubscribedCount] = useState(0);
  const [thisDeviceActive, setThisDeviceActive] = useState(false);
  const [cronSecret, setCronSecret] = useState<string | null>(null);
  const [copiedCron, setCopiedCron] = useState(false);
  const [prefs, setPrefs] = useState<PushPreferences>({
    notify_birthdays: true,
    notify_followups: true,
    notify_silent: false,
  });

  useEffect(() => {
    if (isDemoMode) return;
    setLoading(true);
    Promise.all([apiClient.getPushPublicKey(), getCurrentPushSubscription()])
      .then(([res, sub]) => {
        setPublicKey(res.public_key);
        setSubscribedCount(res.subscribed_count);
        setCronSecret(res.cron_secret ?? null);
        if (res.preferences) {
          setPrefs(res.preferences);
        }
        setThisDeviceActive(Boolean(sub));
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [isDemoMode]);

  const handleTogglePref = async (key: keyof PushPreferences, value: boolean) => {
    const prev = prefs;
    const next = { ...prefs, [key]: value };
    setPrefs(next);
    if (isDemoMode) {
      onToast('已更新推播偏好（試用模式）');
      return;
    }
    setSavingPref(true);
    try {
      const updated = await apiClient.updatePushPreferences({ [key]: value });
      setPrefs(updated.preferences);
      onToast('已更新推播細項設定');
    } catch (err) {
      setPrefs(prev);
      onToast(err instanceof Error ? err.message : '更新推播偏好失敗');
    } finally {
      setSavingPref(false);
    }
  };

  const handleEnable = async () => {
    if (isDemoMode) {
      onToast('請先連線雲端後端');
      return;
    }
    setBusy(true);
    try {
      const key = publicKey || (await apiClient.getPushPublicKey()).public_key;
      setPublicKey(key);
      const sub = await subscribeBrowserPush(key);
      const saved = await apiClient.subscribePush(sub);
      setSubscribedCount(saved.subscribed_count);
      setThisDeviceActive(true);
      onToast('已開啟此裝置推播通知');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '開啟推播失敗');
    } finally {
      setBusy(false);
    }
  };

  const handleDisable = async () => {
    setBusy(true);
    try {
      const endpoint = await unsubscribeBrowserPush();
      const res = await apiClient.unsubscribePush(endpoint);
      setSubscribedCount(res.subscribed_count);
      setThisDeviceActive(false);
      onToast('已關閉此裝置推播通知');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '關閉推播失敗');
    } finally {
      setBusy(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    try {
      const res = await apiClient.sendTestPush();
      onToast(res.sent > 0 ? '已發送測試推播，請查看裝置通知' : '發送失敗，請重新開啟推播');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '測試推播失敗');
    } finally {
      setTesting(false);
    }
  };

  const apiBase =
    ((import.meta.env.VITE_API_BASE_URL as string | undefined) || '/api').replace(/\/+$/, '');
  const cronUrl = cronSecret ? `${apiBase}/push/send-daily?secret=${cronSecret}` : null;

  return (
    <div className="rounded-2xl border border-indigo-500/25 bg-indigo-500/10 p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-sm font-bold text-indigo-700 dark:text-indigo-300">
          <BellRing className="h-4 w-4" />
          手機／桌面鎖屏推播通知
        </p>
        <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-300">
          {subscribedCount > 0 ? `已訂閱 ${subscribedCount} 台` : '未啟用'}
        </span>
      </div>

      <p className="text-xs text-slate-600 dark:text-zinc-300">
        主動推送當日壽星與待跟進提醒；iPhone 請先「加入主畫面」後開啟。
      </p>

      {loading ? (
        <div className="flex items-center gap-1.5 text-xs text-slate-500">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          檢查推播狀態...
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {!thisDeviceActive ? (
            <button
              type="button"
              disabled={busy || !supported || isDemoMode}
              onClick={() => void handleEnable()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-45 cursor-pointer"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <BellRing className="h-4 w-4" />}
              {supported ? '開啟此裝置推播' : '請先加入主畫面開啟'}
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={testing}
                onClick={() => void handleTest()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
              >
                {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                發送測試推播
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDisable()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-white/10 dark:text-zinc-200 cursor-pointer"
              >
                <BellOff className="h-4 w-4" />
                關閉此裝置
              </button>
            </>
          )}
        </div>
      )}

      {/* 推播細項開關（壽星 / 跟進 / 靜音） */}
      <div className="overflow-hidden rounded-xl border border-indigo-500/20 bg-white/90 divide-y divide-slate-100 dark:border-white/10 dark:bg-[#111114] dark:divide-white/5">
        <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
          <div>
            <p className="text-xs font-semibold text-slate-900 dark:text-white">壽星提醒推播</p>
            <p className="text-[10px] text-slate-400">當日壽星自動發送提醒通知</p>
          </div>
          <MiniToggle
            checked={prefs.notify_birthdays}
            disabled={savingPref}
            onChange={(v) => void handleTogglePref('notify_birthdays', v)}
          />
        </div>

        <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
          <div>
            <p className="text-xs font-semibold text-slate-900 dark:text-white">跟進排程推播</p>
            <p className="text-[10px] text-slate-400">待辦互動排程到期自動提醒</p>
          </div>
          <MiniToggle
            checked={prefs.notify_followups}
            disabled={savingPref}
            onChange={(v) => void handleTogglePref('notify_followups', v)}
          />
        </div>

        <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
          <div className="flex items-center gap-2">
            <VolumeX className="h-3.5 w-3.5 text-slate-400 shrink-0" />
            <div>
              <p className="text-xs font-semibold text-slate-900 dark:text-white">
                靜音推播（無提示音）
              </p>
              <p className="text-[10px] text-slate-400">僅顯示通知橫幅，不發出提示音</p>
            </div>
          </div>
          <MiniToggle
            checked={prefs.notify_silent}
            disabled={savingPref}
            onChange={(v) => void handleTogglePref('notify_silent', v)}
          />
        </div>
      </div>

      {cronUrl && (
        <div className="rounded-xl border border-indigo-500/20 bg-white/80 p-3 space-y-1.5 dark:bg-[#111114]">
          <p className="text-[11px] font-bold text-slate-700 dark:text-zinc-200">
            每日定時推播觸發網址（貼至 cron-job.org 每天 09:00 執行）
          </p>
          <div className="flex items-center gap-2">
            <code className="flex-1 truncate rounded-lg bg-slate-100 px-2 py-1 font-mono text-[10px] text-slate-700 dark:bg-white/10 dark:text-zinc-300">
              {cronUrl}
            </code>
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(cronUrl);
                  setCopiedCron(true);
                  onToast('已複製每日推播排程網址');
                  setTimeout(() => setCopiedCron(false), 2000);
                } catch {
                  onToast('請手動複製');
                }
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-bold text-white cursor-pointer"
            >
              {copiedCron ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              複製
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
