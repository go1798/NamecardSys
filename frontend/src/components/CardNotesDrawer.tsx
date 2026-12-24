import { useState } from 'react';
import {
  Calendar,
  ChevronLeft,
  Clock,
  FileText,
  Loader2,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { CardRecord, NoteType } from '../types';

interface CardNotesDrawerProps {
  card: CardRecord;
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
  onClose: () => void;
}

const NOTE_TYPE_OPTIONS: { value: NoteType; label: string }[] = [
  { value: 'general', label: '普通備註' },
  { value: 'meeting', label: '會面洽談' },
  { value: 'call', label: '電話聯繫' },
  { value: 'negotiation', label: '商務合作' },
  { value: 'followup', label: '待跟進提醒' },
];

const NOTE_TYPE_LABEL: Record<NoteType, string> = {
  general: '普通備註',
  meeting: '會面洽談',
  call: '電話聯繫',
  negotiation: '商務合作',
  followup: '待跟進提醒',
};

export function CardNotesDrawer({
  card,
  onAddNote,
  onDeleteNote,
  onClose,
}: CardNotesDrawerProps) {
  const today = new Date().toISOString().slice(0, 10);
  const [composerOpen, setComposerOpen] = useState(false);
  const [noteType, setNoteType] = useState<NoteType>('general');
  const [content, setContent] = useState('');
  const [eventDate, setEventDate] = useState(today);
  const [nextFollowupDate, setNextFollowupDate] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const createdTimeLabel = card.created_at
    ? card.created_at.replace('T', ' ').slice(0, 16)
    : today;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim() || submitting) return;
    setSubmitting(true);
    try {
      await onAddNote(card.id, {
        note_type: noteType,
        content: content.trim(),
        event_date: eventDate || today,
        next_followup_date: nextFollowupDate || null,
      });
      setContent('');
      setNextFollowupDate('');
      setComposerOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-[#f5f5f7] shadow-2xl sm:h-[82vh] sm:rounded-3xl dark:border-white/10 dark:bg-[#111114]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 頂部導覽列（對齊參考圖 5） */}
        <div className="flex items-center justify-between border-b border-slate-200/80 bg-white px-4 py-3.5 dark:border-white/10 dark:bg-[#18181b]">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 rounded-full p-1.5 text-slate-600 hover:bg-slate-100 dark:text-zinc-300 dark:hover:bg-white/10 cursor-pointer"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <div className="text-center">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">備註與互動</h3>
            <p className="text-[11px] text-slate-400">
              {card.full_name || card.english_name || '聯絡人'} · 共 {card.notes.length} 筆
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 備註清單（自動來源紀錄 + 名片主備註 + 時間軸） */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-2.5">
          {/* 系統建檔來源紀錄 */}
          <div className="rounded-2xl border border-slate-200/70 bg-white px-4 py-3 dark:border-white/10 dark:bg-[#18181b]">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-slate-700 dark:text-zinc-200">名片保存</span>
              <span className="font-mono text-[11px] text-slate-400">{createdTimeLabel}</span>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
              來源：{card.met_at ? `認識於「${card.met_at}」` : card.front_image_url ? '掃描名片建檔' : '手動建立名片'}
            </p>
          </div>

          {/* 靜態主備註（若有填寫） */}
          {card.memo && (
            <div className="rounded-2xl border border-indigo-500/20 bg-indigo-500/5 px-4 py-3 dark:bg-indigo-500/10">
              <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-700 dark:text-indigo-300">
                <FileText className="h-3.5 w-3.5" />
                置頂備註
              </div>
              <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800 dark:text-zinc-100">
                {card.memo}
              </p>
            </div>
          )}

          {/* 互動備註紀錄清單 */}
          {card.notes.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300/80 py-10 text-center text-xs text-slate-400 dark:border-white/10 dark:text-zinc-500">
              尚未新增任何互動備註，點擊下方「＋ 新增備註」即可記錄會面重點或下次跟進日期
            </div>
          ) : (
            card.notes.map((note) => (
              <div
                key={note.id}
                className="rounded-2xl border border-slate-200/70 bg-white px-4 py-3.5 dark:border-white/10 dark:bg-[#18181b]"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-bold text-slate-900 dark:text-white">
                      {NOTE_TYPE_LABEL[note.note_type] || '普通備註'}
                    </span>
                    <span className="font-mono text-[11px] text-slate-400">{note.event_date}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm('確定要刪除這筆備註嗎？')) {
                        void onDeleteNote(card.id, note.id);
                      }
                    }}
                    title="刪除備註"
                    className="rounded-lg p-1 text-slate-400 hover:bg-rose-500/10 hover:text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-slate-800 dark:text-zinc-100">
                  {note.content}
                </p>

                {note.next_followup_date && (
                  <div className="mt-2 inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                    <Clock className="h-3 w-3" />
                    下次跟進：{note.next_followup_date}
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        {/* 底部固定操作區：新增表單或全寬藍色「＋ 新增備註」膠囊鈕 */}
        <div className="border-t border-slate-200/80 bg-white p-4 dark:border-white/10 dark:bg-[#18181b]">
          {composerOpen ? (
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {NOTE_TYPE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setNoteType(opt.value)}
                    className={`rounded-full px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                      noteType === opt.value
                        ? 'bg-sky-500 text-white'
                        : 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-zinc-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <textarea
                rows={3}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="輸入備註、會面摘要、偏好或合作重點..."
                autoFocus
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-white/10 dark:bg-[#111114] dark:text-white"
              />

              <div className="grid grid-cols-2 gap-2">
                <label className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3 w-3" />
                    紀錄日期
                  </span>
                  <input
                    type="date"
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 dark:border-white/10 dark:bg-[#111114] dark:text-white"
                  />
                </label>
                <label className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    下次跟進提醒（選填）
                  </span>
                  <input
                    type="date"
                    value={nextFollowupDate}
                    onChange={(e) => setNextFollowupDate(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 dark:border-white/10 dark:bg-[#111114] dark:text-white"
                  />
                </label>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setComposerOpen(false)}
                  className="flex-1 rounded-full border border-slate-200 py-2.5 text-xs font-bold text-slate-600 dark:border-white/10 dark:text-zinc-300 cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={submitting || !content.trim()}
                  className="flex-[2] inline-flex items-center justify-center gap-1.5 rounded-full bg-sky-500 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-sky-600 disabled:opacity-45 cursor-pointer"
                >
                  {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  儲存備註
                </button>
              </div>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setComposerOpen(true)}
              className="flex w-full items-center justify-center gap-1.5 rounded-full bg-sky-500 py-3 text-sm font-bold text-white shadow-md shadow-sky-500/25 hover:bg-sky-600 transition cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              新增備註
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
