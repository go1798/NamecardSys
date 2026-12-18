import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Crown,
  Download,
  FileSearch,
  Loader2,
  RefreshCw,
  Save,
  Shield,
  ShieldAlert,
  Ticket,
  Users,
} from 'lucide-react';
import type { AuditLogRecord, SecuritySettings, UserSummary } from '../../types';
import { apiClient } from '../../services/api';

interface AdminUsersSubPageProps {
  currentUser: UserSummary;
  onToast: (msg: string) => void;
}

const AUDIT_ACTION_LABEL: Record<string, string> = {
  login_success: '登入成功',
  login_failed: '登入失敗',
  register: '新成員註冊',
  change_password: '變更密碼',
  export_vcf: '批次匯出 VCF',
  export_xlsx: '批次匯出 Excel',
  export_csv_google: '匯出 Google CSV',
  export_csv_outlook: '匯出 Outlook CSV',
  export_csv_crm: '匯出 CRM CSV',
  export_json_backup: '下載完整 JSON 備份',
  restore_json_backup: '還原 JSON 備份',
  admin_update_user: '管理員調整成員權限',
  admin_update_invite_code: '更新系統邀請碼',
  admin_update_security: '更新資安防複製設定',
};

export function AdminUsersSubPage({ currentUser, onToast }: AdminUsersSubPageProps) {
  const [loading, setLoading] = useState(true);
  const [inviteCode, setInviteCode] = useState('');
  const [savingCode, setSavingCode] = useState(false);
  const [copied, setCopied] = useState(false);
  const [users, setUsers] = useState<UserSummary[]>([]);
  const [security, setSecurity] = useState<SecuritySettings>({
    anti_copy_enabled: false,
    watermark_enabled: false,
  });
  const [savingSec, setSavingSec] = useState(false);
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [showAudit, setShowAudit] = useState(false);
  const [loadingAudit, setLoadingAudit] = useState(false);

  const loadOverview = async () => {
    setLoading(true);
    try {
      const data = await apiClient.getAdminOverview();
      setInviteCode(data.invite_code);
      setUsers(data.users);
      if (data.security_settings) setSecurity(data.security_settings);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '無法讀取管理員總覽');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadOverview();
  }, []);

  const loadAuditLogs = async () => {
    setLoadingAudit(true);
    try {
      const res = await apiClient.getAdminAuditLogs(40);
      setAuditLogs(res.items);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '無法讀取資安稽核日誌');
    } finally {
      setLoadingAudit(false);
    }
  };

  const handleSaveInviteCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inviteCode.trim().length < 3) {
      onToast('邀請碼至少需要 3 個字元');
      return;
    }
    setSavingCode(true);
    try {
      const res = await apiClient.updateInviteCode(inviteCode.trim());
      setInviteCode(res.invite_code);
      onToast(`已更新系統邀請碼為「${res.invite_code}」`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '更新邀請碼失敗');
    } finally {
      setSavingCode(false);
    }
  };

  const handleToggleSecurity = async (key: keyof SecuritySettings) => {
    setSavingSec(true);
    try {
      const nextVal = !security[key];
      const res = await apiClient.updateSecuritySettings({ [key]: nextVal });
      setSecurity(res.security_settings);
      onToast(
        key === 'anti_copy_enabled'
          ? `一般成員防複製保護已${nextVal ? '開啟' : '關閉'}`
          : `一般成員動態個人浮水印已${nextVal ? '開啟' : '關閉'}`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : '更新資安設定失敗');
    } finally {
      setSavingSec(false);
    }
  };

  const handleCopyInviteInfo = async () => {
    const shareText = `邀請你加入 NCS鑫雲人脈系統！\n網址：${window.location.origin}${window.location.pathname}\n邀請碼：${inviteCode}`;
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      onToast('已複製網址與邀請碼，可直接貼給親友註冊！');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onToast(`邀請碼：${inviteCode}`);
    }
  };

  const handleToggleActive = async (target: UserSummary) => {
    setUpdatingUserId(target.id);
    try {
      const { user } = await apiClient.adminUpdateUser(target.id, { is_active: !target.is_active });
      setUsers((prev) => prev.map((u) => (u.id === target.id ? { ...u, ...user } : u)));
      onToast(`${target.display_name} 已${user.is_active ? '重新啟用' : '停用'}`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '更新帳號狀態失敗');
    } finally {
      setUpdatingUserId(null);
    }
  };

  const handleToggleBatchExport = async (target: UserSummary) => {
    setUpdatingUserId(target.id);
    try {
      const next = target.allow_batch_export === false;
      const { user } = await apiClient.adminUpdateUser(target.id, { allow_batch_export: next });
      setUsers((prev) => prev.map((u) => (u.id === target.id ? { ...u, ...user } : u)));
      onToast(`${target.display_name} 已${next ? '開放' : '禁止'}批次匯出`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '更新匯出權限失敗');
    } finally {
      setUpdatingUserId(null);
    }
  };

  const handleChangeQuota = async (target: UserSummary, quota: number) => {
    setUpdatingUserId(target.id);
    try {
      const { user } = await apiClient.adminUpdateUser(target.id, { monthly_scan_quota: quota });
      setUsers((prev) => prev.map((u) => (u.id === target.id ? { ...u, ...user } : u)));
      onToast(`已將 ${target.display_name} 的每月 AI 掃描配額調整為 ${quota} 次`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '更新配額失敗');
    } finally {
      setUpdatingUserId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12 text-slate-400">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* 1. 邀請碼設定卡 */}
      <section className="rounded-2xl border border-amber-200 bg-white p-4 space-y-3 dark:border-amber-500/30 dark:bg-[#18181b]">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <Ticket className="h-4 w-4 text-amber-500" />
            新成員註冊邀請碼
          </h3>
          <button
            type="button"
            onClick={() => void handleCopyInviteInfo()}
            className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-3 py-1 text-xs font-bold text-amber-700 hover:bg-amber-500/25 dark:text-amber-300 cursor-pointer"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? '已複製邀請訊息' : '複製邀請訊息'}
          </button>
        </div>

        <form onSubmit={handleSaveInviteCode} className="flex gap-2">
          <input
            type="text"
            value={inviteCode}
            onChange={(e) => setInviteCode(e.target.value)}
            placeholder="輸入邀請碼"
            className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm font-bold tracking-wider text-slate-900 focus:border-amber-500 focus:outline-none dark:border-white/10 dark:bg-[#111114] dark:text-white"
          />
          <button
            type="submit"
            disabled={savingCode}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-white hover:bg-amber-600 disabled:opacity-50 cursor-pointer"
          >
            {savingCode ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            儲存邀請碼
          </button>
        </form>
      </section>

      {/* 2. 企業資安與防複製總開關 */}
      <section className="rounded-2xl border border-indigo-200/80 bg-white p-4 space-y-3 dark:border-indigo-500/30 dark:bg-[#18181b]">
        <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <Shield className="h-4 w-4 text-indigo-500" />
          企業資安與防複製防護
        </h3>

        <div className="divide-y divide-slate-100 dark:divide-white/5 text-xs">
          <div className="flex items-center justify-between gap-3 py-2.5">
            <div>
              <p className="font-bold text-slate-800 dark:text-zinc-100">一般成員防複製保護</p>
              <p className="text-[11px] text-slate-400">
                禁止非管理員帳號反白選取、右鍵存圖與 Ctrl/Cmd+C 複製快捷鍵
              </p>
            </div>
            <button
              type="button"
              disabled={savingSec}
              onClick={() => void handleToggleSecurity('anti_copy_enabled')}
              className={`rounded-full px-3 py-1 text-[11px] font-bold shrink-0 cursor-pointer ${
                security.anti_copy_enabled
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-200 text-slate-600 dark:bg-white/10 dark:text-zinc-300'
              }`}
            >
              {security.anti_copy_enabled ? '已開啟' : '已關閉'}
            </button>
          </div>

          <div className="flex items-center justify-between gap-3 pt-2.5">
            <div>
              <p className="font-bold text-slate-800 dark:text-zinc-100">動態個人斜紋浮水印</p>
              <p className="text-[11px] text-slate-400">
                於一般成員畫面疊加帳號信箱與日期淡浮水印，防止翻拍截圖外流
              </p>
            </div>
            <button
              type="button"
              disabled={savingSec}
              onClick={() => void handleToggleSecurity('watermark_enabled')}
              className={`rounded-full px-3 py-1 text-[11px] font-bold shrink-0 cursor-pointer ${
                security.watermark_enabled
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-200 text-slate-600 dark:bg-white/10 dark:text-zinc-300'
              }`}
            >
              {security.watermark_enabled ? '已開啟' : '已關閉'}
            </button>
          </div>
        </div>
      </section>

      {/* 3. 用戶清單與個別權限控管 */}
      <section className="rounded-2xl border border-slate-200/80 bg-white overflow-hidden dark:border-white/10 dark:bg-[#18181b]">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-white/10">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <Users className="h-4 w-4 text-indigo-500" />
            已註冊用戶 ({users.length} 位)
          </h3>
          <button
            type="button"
            onClick={() => void loadOverview()}
            className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            重新整理
          </button>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-white/5">
          {users.map((u) => {
            const isSelf = u.id === currentUser.id;
            const busy = updatingUserId === u.id;
            const canBatchExport = u.role === 'admin' ? true : u.allow_batch_export !== false;
            return (
              <div key={u.id} className="p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                        {u.display_name}
                      </p>
                      {u.role === 'admin' ? (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-600 dark:text-amber-300">
                          <Crown className="h-3 w-3" />
                          管理員
                        </span>
                      ) : (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-white/10 dark:text-zinc-300">
                          成員
                        </span>
                      )}
                      {!u.is_active && (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-600">
                          <ShieldAlert className="h-3 w-3" />
                          已停用
                        </span>
                      )}
                    </div>
                    <p className="truncate text-xs text-slate-500 dark:text-zinc-400">{u.email}</p>
                  </div>

                  <div className="text-right text-[11px] text-slate-500 dark:text-zinc-400 shrink-0">
                    <p className="font-bold text-slate-800 dark:text-zinc-200">
                      {u.card_count ?? 0} 張名片
                    </p>
                    <p>
                      本月掃描：{u.ai_scan_count} / {u.role === 'admin' ? '∞' : u.monthly_scan_quota}
                    </p>
                  </div>
                </div>

                {!isSelf && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-1.5 text-xs">
                      <span className="text-slate-500 dark:text-zinc-400">月配額：</span>
                      {[50, 100, 300, 1000].map((q) => (
                        <button
                          key={q}
                          type="button"
                          disabled={busy}
                          onClick={() => void handleChangeQuota(u, q)}
                          className={`rounded-lg px-2 py-0.5 text-[11px] font-semibold cursor-pointer ${
                            u.monthly_scan_quota === q
                              ? 'bg-indigo-600 text-white'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-white/10 dark:text-zinc-300'
                          }`}
                        >
                          {q}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleToggleBatchExport(u)}
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                          canBatchExport
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        <Download className="h-3 w-3" />
                        {canBatchExport ? '可批次匯出' : '已禁批次匯出'}
                      </button>

                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleToggleActive(u)}
                        className={`rounded-full px-3 py-1 text-[11px] font-bold cursor-pointer ${
                          u.is_active
                            ? 'border border-rose-500/30 bg-rose-500/10 text-rose-500 hover:bg-rose-500/20'
                            : 'bg-emerald-600 text-white hover:bg-emerald-700'
                        }`}
                      >
                        {busy ? '處理中...' : u.is_active ? '停用' : '啟用'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 4. 資安稽核日誌 */}
      <section className="rounded-2xl border border-slate-200/80 bg-white overflow-hidden dark:border-white/10 dark:bg-[#18181b]">
        <button
          type="button"
          onClick={() => {
            const next = !showAudit;
            setShowAudit(next);
            if (next && auditLogs.length === 0) void loadAuditLogs();
          }}
          className="flex w-full items-center justify-between px-4 py-3.5 text-sm font-bold text-slate-900 dark:text-white cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <FileSearch className="h-4 w-4 text-teal-500" />
            最近資安稽核日誌
          </span>
          <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
            {showAudit ? '收合' : '展開查閱'}
          </span>
        </button>

        {showAudit && (
          <div className="border-t border-slate-100 px-4 py-3 dark:border-white/10">
            {loadingAudit ? (
              <div className="flex justify-center py-6">
                <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
              </div>
            ) : auditLogs.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-400">尚無稽核紀錄</p>
            ) : (
              <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto text-[11px] dark:divide-white/5">
                {auditLogs.map((log) => (
                  <div key={log.id} className="flex items-center justify-between gap-2 py-2">
                    <div className="min-w-0">
                      <span className="font-bold text-slate-800 dark:text-zinc-200">
                        {AUDIT_ACTION_LABEL[log.action] || log.action}
                      </span>
                      <span className="ml-1.5 text-slate-500 dark:text-zinc-400">
                        {log.user_email || '未知帳號'}
                      </span>
                    </div>
                    <div className="shrink-0 text-right font-mono text-[10px] text-slate-400">
                      <p>{new Date(log.created_at).toLocaleString('zh-TW', { hour12: false })}</p>
                      {log.ip_address && <p>{log.ip_address}</p>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
