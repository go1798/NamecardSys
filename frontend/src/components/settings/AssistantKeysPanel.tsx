import { useEffect, useState } from 'react';
import { Bot, Check, Copy, KeyRound, Loader2, Plus, Trash2 } from 'lucide-react';
import type { ApiKeySummary } from '../../types';
import { apiClient } from '../../services/api';

interface AssistantKeysPanelProps {
  isDemoMode: boolean;
  onToast: (msg: string) => void;
}

export function AssistantKeysPanel({ isDemoMode, onToast }: AssistantKeysPanelProps) {
  const [keys, setKeys] = useState<ApiKeySummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [newName, setNewName] = useState('Muse 助理');
  const [includeAmounts, setIncludeAmounts] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newlyCreatedKey, setNewlyCreatedKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (isDemoMode) return;
    setLoading(true);
    apiClient
      .listApiKeys()
      .then((res) => setKeys(res.items))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [isDemoMode]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoMode) {
      onToast('請先連線雲端後端');
      return;
    }
    const clean = newName.trim();
    if (!clean) return;
    setCreating(true);
    try {
      const res = await apiClient.createApiKey({
        name: clean,
        include_gift_amounts: includeAmounts,
      });
      setKeys((prev) => [res.key, ...prev]);
      setNewlyCreatedKey(res.plaintext_key);
      setCopied(false);
      setNewName('');
      onToast('已建立唯讀助理金鑰');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '建立失敗');
    } finally {
      setCreating(false);
    }
  };

  const handleCopyKey = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      onToast('已複製金鑰');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onToast('請手動複製金鑰');
    }
  };

  const handleToggleAmounts = async (item: ApiKeySummary) => {
    setBusyId(item.id);
    try {
      const updated = await apiClient.updateApiKey(item.id, {
        include_gift_amounts: !item.include_gift_amounts,
      });
      setKeys((prev) => prev.map((k) => (k.id === item.id ? updated : k)));
      onToast(updated.include_gift_amounts ? '已開放讀取禮品金額' : '已隱藏禮品金額');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '更新失敗');
    } finally {
      setBusyId(null);
    }
  };

  const handleRevoke = async (item: ApiKeySummary) => {
    if (!window.confirm(`確定要撤銷「${item.name}」的唯讀金鑰嗎？撤銷後立即失效。`)) return;
    setBusyId(item.id);
    try {
      await apiClient.revokeApiKey(item.id);
      setKeys((prev) => prev.filter((k) => k.id !== item.id));
      onToast('已撤銷金鑰');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '撤銷失敗');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/10 p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-sm font-bold text-emerald-700 dark:text-emerald-300">
          <Bot className="h-4 w-4" />
          已連線應用程式 · Connected Apps
        </p>
        <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
          {keys.length} 個已授權
        </span>
      </div>

      <p className="text-xs text-slate-600 dark:text-zinc-300">
        管理 Muse 等外部 AI 助理透過 MCP 唯讀查詢名片的授權金鑰，嚴禁寫入或刪除資料。
      </p>

      {newlyCreatedKey && (
        <div className="rounded-xl border border-amber-400/50 bg-amber-50 p-3 space-y-2 dark:bg-amber-500/15">
          <p className="text-[11px] font-bold text-amber-800 dark:text-amber-200">
            金鑰僅顯示這一次，請立即複製保存：
          </p>
          <div className="flex items-center gap-2">
            <code className="flex-1 truncate rounded-lg bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:bg-[#111114] dark:text-emerald-300">
              {newlyCreatedKey}
            </code>
            <button
              type="button"
              onClick={() => void handleCopyKey(newlyCreatedKey)}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-700 cursor-pointer"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? '已複製' : '複製'}
            </button>
          </div>
        </div>
      )}

      <form onSubmit={(e) => void handleCreate(e)} className="space-y-2">
        <div className="flex gap-2">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="金鑰名稱，例：Muse 助理"
            maxLength={80}
            className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-white/10 dark:bg-[#111114] dark:text-white"
          />
          <button
            type="submit"
            disabled={creating || !newName.trim() || isDemoMode}
            className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-45 cursor-pointer"
          >
            {creating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
            建立金鑰
          </button>
        </div>

        <label className="inline-flex items-center gap-2 text-[11px] text-slate-600 dark:text-zinc-300 cursor-pointer">
          <input
            type="checkbox"
            checked={includeAmounts}
            onChange={(e) => setIncludeAmounts(e.target.checked)}
            className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
          />
          允許讀取禮品金額
        </label>
      </form>

      {loading ? (
        <div className="flex items-center gap-1.5 text-xs text-slate-500">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          載入中...
        </div>
      ) : keys.length > 0 ? (
        <div className="space-y-1.5">
          {keys.map((item) => (
            <div
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/90 px-3 py-2 text-xs dark:bg-[#111114]"
            >
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-zinc-100">
                  <KeyRound className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                  <span className="truncate">{item.name}</span>
                  <code className="font-mono text-[10px] text-slate-400">{item.key_prefix}</code>
                </p>
                <p className="text-[10px] text-slate-400">
                  {item.last_used_at
                    ? `最近使用 ${item.last_used_at.slice(0, 10)}`
                    : `建立於 ${item.created_at.slice(0, 10)}`}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={busyId === item.id}
                  onClick={() => void handleToggleAmounts(item)}
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold cursor-pointer ${
                    item.include_gift_amounts
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'bg-slate-100 text-slate-500 dark:bg-white/10 dark:text-zinc-400'
                  }`}
                >
                  {item.include_gift_amounts ? '含金額' : '隱藏金額'}
                </button>
                <button
                  type="button"
                  disabled={busyId === item.id}
                  onClick={() => void handleRevoke(item)}
                  title="撤銷金鑰"
                  className="rounded p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
