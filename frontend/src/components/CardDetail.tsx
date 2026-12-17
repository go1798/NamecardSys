import { useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Globe,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Share2,
  Sparkles,
  Star,
  Tag,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import type { CandidateCompany, CardRecord, NoteType, TagRecord } from '../types';
import { getGoogleMapsUrl, normalizeWebsiteUrl, PHONE_TYPE_LABEL } from '../utils/format';
import { MoeaCompanyCard } from './MoeaCompanyCard';
import { NotesTimeline } from './NotesTimeline';

interface CardDetailProps {
  card: CardRecord;
  allCards: CardRecord[];
  allTags: TagRecord[];
  onUpdateCard: (id: string, patch: Partial<CardRecord> & { tag_ids?: string[] }) => Promise<void>;
  onDeleteCard: (id: string) => Promise<void>;
  onSelectCandidate: (cardId: string, candidate: CandidateCompany) => Promise<void>;
  onResyncCompany: (cardId: string) => Promise<void>;
  onAddNote: (
    cardId: string,
    payload: {
      note_type: NoteType;
      content: string;
      event_date: string;
      next_followup_date: string | null;
    }
  ) => Promise<void>;
  onDeleteNote: (cardId: string, noteId: string) => Promise<void>;
  onExportSingleVcf: (card: CardRecord) => void;
  onSelectReferrerCard: (cardId: string) => void;
}

export function CardDetail({
  card,
  allCards,
  allTags,
  onUpdateCard,
  onDeleteCard,
  onSelectCandidate,
  onResyncCompany,
  onAddNote,
  onDeleteNote,
  onExportSingleVcf,
  onSelectReferrerCard,
}: CardDetailProps) {
  const [copiedTaxId, setCopiedTaxId] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editDraft, setEditDraft] = useState({
    full_name: card.full_name ?? '',
    english_name: card.english_name ?? '',
    titles: card.titles.join(', '),
    department: card.department ?? '',
    company_name: card.company_name ?? '',
    company_tax_id: card.company_tax_id ?? '',
    website: card.website ?? '',
    address: card.address ?? '',
    met_at: card.met_at ?? '',
    industry_category: card.industry_category ?? '',
    referrer_id: card.referrer_id ?? '',
  });

  const startEditing = () => {
    setEditDraft({
      full_name: card.full_name ?? '',
      english_name: card.english_name ?? '',
      titles: card.titles.join(', '),
      department: card.department ?? '',
      company_name: card.company_name ?? '',
      company_tax_id: card.company_tax_id ?? '',
      website: card.website ?? '',
      address: card.address ?? '',
      met_at: card.met_at ?? '',
      industry_category: card.industry_category ?? '',
      referrer_id: card.referrer_id ?? '',
    });
    setEditing(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedTaxId = editDraft.company_tax_id.replace(/\D/g, '');
    await onUpdateCard(card.id, {
      full_name: editDraft.full_name.trim() || null,
      english_name: editDraft.english_name.trim() || null,
      titles: editDraft.titles
        .split(/[,，/]/)
        .map((s) => s.trim())
        .filter(Boolean),
      department: editDraft.department.trim() || null,
      company_name: editDraft.company_name.trim() || null,
      company_tax_id: cleanedTaxId.length === 8 ? cleanedTaxId : null,
      website: editDraft.website.trim() || null,
      address: editDraft.address.trim() || null,
      met_at: editDraft.met_at.trim() || null,
      industry_category: editDraft.industry_category.trim() || null,
      referrer_id: editDraft.referrer_id || null,
    });
    setEditing(false);
  };

  const taxId = card.company_tax_id || card.company?.tax_id || null;

  const handleCopyTaxId = async () => {
    if (!taxId) return;
    try {
      await navigator.clipboard.writeText(taxId);
      setCopiedTaxId(true);
      setTimeout(() => setCopiedTaxId(false), 1800);
    } catch {
      // clipboard fallback ignored
    }
  };

  const handleToggleTag = async (tagId: string) => {
    const currentIds = card.tags.map((t) => t.id);
    const nextIds = currentIds.includes(tagId)
      ? currentIds.filter((id) => id !== tagId)
      : [...currentIds, tagId];
    await onUpdateCard(card.id, { tag_ids: nextIds });
  };

  const otherCards = allCards.filter((c) => c.id !== card.id);

  return (
    <main className="h-full overflow-y-auto bg-slate-50/70 p-4 sm:p-6">
      <div className="mx-auto max-w-4xl space-y-5">
        {/* 聯絡人基本資料卡 */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          {/* 頂部操作列 */}
          <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-2xl font-extrabold tracking-tight text-slate-900">
                  {card.full_name || card.english_name || '未命名聯絡人'}
                </h2>
                {card.english_name && card.full_name && (
                  <span className="text-base font-medium text-slate-400">
                    {card.english_name}
                  </span>
                )}
                {card.ai_confidence !== null && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      card.ai_confidence >= 0.75
                        ? 'bg-indigo-50 text-indigo-700'
                        : 'bg-rose-50 text-rose-700'
                    }`}
                  >
                    <Sparkles className="h-3 w-3" />
                    AI 信心 {Math.round(card.ai_confidence * 100)}%
                  </span>
                )}
              </div>

              {(card.titles.length > 0 || card.department) && (
                <p className="mt-1 text-sm font-semibold text-indigo-700">
                  {card.titles.join(' / ')}
                  {card.department ? ` · ${card.department}` : ''}
                </p>
              )}

              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-slate-600">
                <Building2 className="h-4 w-4 text-slate-400" />
                <span className="font-medium">
                  {card.company_name || card.company?.official_name || '未填寫公司名稱'}
                </span>
                {taxId && (
                  <button
                    type="button"
                    onClick={handleCopyTaxId}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                    title="點擊一鍵複製統一編號"
                  >
                    統編 {taxId}
                    {copiedTaxId ? (
                      <Check className="h-3 w-3 text-emerald-600" />
                    ) : (
                      <Copy className="h-3 w-3 text-slate-400" />
                    )}
                  </button>
                )}
              </div>
            </div>

            {/* 工具按鈕組 */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => onUpdateCard(card.id, { is_starred: !card.is_starred })}
                className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-medium cursor-pointer ${
                  card.is_starred
                    ? 'border-amber-300 bg-amber-50 text-amber-800'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Star
                  className={`h-3.5 w-3.5 ${
                    card.is_starred ? 'fill-amber-400 text-amber-500' : ''
                  }`}
                />
                {card.is_starred ? '已星標' : '星標'}
              </button>

              {card.needs_review && (
                <button
                  type="button"
                  onClick={() => onUpdateCard(card.id, { needs_review: false })}
                  className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  完成複核
                </button>
              )}

              <button
                type="button"
                onClick={() => onExportSingleVcf(card)}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5 text-indigo-600" />
                匯出 .vcf
              </button>

              <button
                type="button"
                onClick={editing ? () => setEditing(false) : startEditing}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                {editing ? <X className="h-3.5 w-3.5" /> : <Pencil className="h-3.5 w-3.5" />}
                {editing ? '取消' : '編輯'}
              </button>

              <button
                type="button"
                onClick={() => {
                  if (window.confirm(`確定要刪除「${card.full_name || '此張名片'}」嗎？`)) {
                    onDeleteCard(card.id);
                  }
                }}
                className="rounded-xl border border-slate-200 bg-white p-1.5 text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                title="刪除名片"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* 待複核警示 */}
          {card.needs_review && (
            <div className="mt-3 flex items-center gap-2 rounded-xl bg-rose-50 border border-rose-100 px-3.5 py-2 text-xs text-rose-800">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
              <span>
                此名片標記為<strong>待複核</strong>（AI 信心分數低於 75%、存在同名行號或疑似重複），確認無誤後可點擊右上方「完成複核」。
              </span>
            </div>
          )}

          {editing ? (
            <form onSubmit={handleSaveEdit} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block text-xs">
                <span className="font-medium text-slate-600">姓名</span>
                <input
                  value={editDraft.full_name}
                  onChange={(e) => setEditDraft({ ...editDraft, full_name: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </label>
              <label className="block text-xs">
                <span className="font-medium text-slate-600">英文名</span>
                <input
                  value={editDraft.english_name}
                  onChange={(e) => setEditDraft({ ...editDraft, english_name: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </label>
              <label className="block text-xs">
                <span className="font-medium text-slate-600">職稱（以逗號分隔）</span>
                <input
                  value={editDraft.titles}
                  onChange={(e) => setEditDraft({ ...editDraft, titles: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </label>
              <label className="block text-xs">
                <span className="font-medium text-slate-600">部門</span>
                <input
                  value={editDraft.department}
                  onChange={(e) => setEditDraft({ ...editDraft, department: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </label>
              <label className="block text-xs">
                <span className="font-medium text-slate-600">公司名稱</span>
                <input
                  value={editDraft.company_name}
                  onChange={(e) => setEditDraft({ ...editDraft, company_name: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </label>
              <label className="block text-xs">
                <span className="font-medium text-slate-600">統一編號（8 碼）</span>
                <input
                  value={editDraft.company_tax_id}
                  onChange={(e) => setEditDraft({ ...editDraft, company_tax_id: e.target.value })}
                  maxLength={8}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm focus:border-indigo-500 focus:outline-none"
                />
              </label>
              <label className="block text-xs sm:col-span-2">
                <span className="font-medium text-slate-600">地址</span>
                <input
                  value={editDraft.address}
                  onChange={(e) => setEditDraft({ ...editDraft, address: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </label>
              <label className="block text-xs">
                <span className="font-medium text-slate-600">網站</span>
                <input
                  value={editDraft.website}
                  onChange={(e) => setEditDraft({ ...editDraft, website: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </label>
              <label className="block text-xs">
                <span className="font-medium text-slate-600">認識場合</span>
                <input
                  value={editDraft.met_at}
                  onChange={(e) => setEditDraft({ ...editDraft, met_at: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </label>
              <label className="block text-xs">
                <span className="font-medium text-slate-600">產業分類</span>
                <input
                  value={editDraft.industry_category}
                  onChange={(e) =>
                    setEditDraft({ ...editDraft, industry_category: e.target.value })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </label>
              <label className="block text-xs">
                <span className="font-medium text-slate-600">引薦人（人脈關聯）</span>
                <select
                  value={editDraft.referrer_id}
                  onChange={(e) => setEditDraft({ ...editDraft, referrer_id: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                >
                  <option value="">無引薦人</option>
                  {otherCards.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.full_name || c.english_name}（{c.company_name || '無公司'}）
                    </option>
                  ))}
                </select>
              </label>
              <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
                >
                  儲存變更
                </button>
              </div>
            </form>
          ) : (
            <div className="mt-4 space-y-4">
              {/* 快捷聯絡方式（一鍵撥號 / 寄信 / Google Maps / 網站） */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {/* 電話 */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    聯絡電話
                  </div>
                  {card.phones.length === 0 ? (
                    <p className="text-xs text-slate-400">未登錄電話</p>
                  ) : (
                    card.phones.map((phone, i) => (
                      <a
                        key={i}
                        href={`tel:${phone.number.replace(/[^+\d]/g, '')}${phone.ext ? `,${phone.ext}` : ''}`}
                        className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-800 hover:border-indigo-300 hover:bg-indigo-50/50 transition"
                      >
                        <span className="flex items-center gap-2 font-mono font-medium">
                          <Phone className="h-3.5 w-3.5 text-indigo-600" />
                          {phone.number}
                          {phone.ext && <span className="text-xs text-slate-500">#{phone.ext}</span>}
                        </span>
                        <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 border border-slate-200">
                          {PHONE_TYPE_LABEL[phone.type]}
                        </span>
                      </a>
                    ))
                  )}
                </div>

                {/* Email & 網站 */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    電子郵件與網站
                  </div>
                  {card.emails.map((email, i) => (
                    <a
                      key={i}
                      href={`mailto:${email}`}
                      className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-800 hover:border-indigo-300 hover:bg-indigo-50/50 transition truncate"
                    >
                      <Mail className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
                      <span className="truncate">{email}</span>
                    </a>
                  ))}
                  {card.website && (
                    <a
                      href={normalizeWebsiteUrl(card.website)}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-indigo-700 hover:border-indigo-300 hover:bg-indigo-50/50 transition truncate"
                    >
                      <Globe className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{card.website}</span>
                    </a>
                  )}
                  {card.emails.length === 0 && !card.website && (
                    <p className="text-xs text-slate-400">未登錄 Email 或網站</p>
                  )}
                </div>
              </div>

              {/* 地址（一鍵開啟 Google Maps） */}
              {card.address && (
                <a
                  href={getGoogleMapsUrl(card.address)}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-700 hover:border-emerald-300 hover:bg-emerald-50/40 transition"
                >
                  <span className="flex items-center gap-2">
                    <MapPin className="h-4 w-4 shrink-0 text-emerald-600" />
                    {card.address}
                  </span>
                  <span className="shrink-0 text-xs font-semibold text-emerald-700">
                    開啟 Google Maps →
                  </span>
                </a>
              )}

              {/* 社群、認識場合、引薦人 */}
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 text-xs text-slate-600">
                {card.met_at && (
                  <span>
                    <strong className="text-slate-800">認識場合：</strong>
                    {card.met_at}
                  </span>
                )}
                {card.industry_category && (
                  <span>
                    <strong className="text-slate-800">產業：</strong>
                    {card.industry_category}
                  </span>
                )}
                {card.referrer && (
                  <button
                    type="button"
                    onClick={() => onSelectReferrerCard(card.referrer!.id)}
                    className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2 py-0.5 font-medium text-indigo-700 hover:bg-indigo-100 cursor-pointer"
                  >
                    <UserPlus className="h-3 w-3" />
                    引薦人：{card.referrer.full_name}
                  </button>
                )}
                {card.social_links?.line && (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700">
                    <Share2 className="h-3 w-3" />
                    LINE: {card.social_links.line}
                  </span>
                )}
                {card.social_links?.wechat && (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-green-50 px-2 py-0.5 font-medium text-green-700">
                    WeChat: {card.social_links.wechat}
                  </span>
                )}
                {card.social_links?.linkedin && (
                  <a
                    href={normalizeWebsiteUrl(card.social_links.linkedin)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg bg-sky-50 px-2 py-0.5 font-medium text-sky-700 hover:underline"
                  >
                    LinkedIn
                  </a>
                )}
              </div>

              {/* 標籤分群點選區 */}
              <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
                <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 mr-1">
                  <Tag className="h-3.5 w-3.5" />
                  標籤分群：
                </span>
                {allTags.map((tag) => {
                  const assigned = card.tags.some((t) => t.id === tag.id);
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      onClick={() => handleToggleTag(tag.id)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium transition cursor-pointer ${
                        assigned
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'
                      }`}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: tag.color }}
                      />
                      {tag.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* 台灣經濟部商工登記情報卡 */}
        <MoeaCompanyCard
          card={card}
          onSelectCandidate={(cand) => onSelectCandidate(card.id, cand)}
          onResync={() => onResyncCompany(card.id)}
        />

        {/* 互動跟進紀錄表單與時間軸 */}
        <NotesTimeline
          notes={card.notes}
          onAddNote={(payload) => onAddNote(card.id, payload)}
          onDeleteNote={(noteId) => onDeleteNote(card.id, noteId)}
        />
      </div>
    </main>
  );
}
