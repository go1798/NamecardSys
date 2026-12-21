import { useRef, useState } from 'react';
import {
  CalendarClock,
  ChevronDown,
  ChevronUp,
  MessageSquarePlus,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { CardNote, NoteType } from '../types';
import { NOTE_TYPE_META } from '../utils/format';

interface NotesTimelineProps {
  notes: CardNote[];
  onAddNote: (payload: {
    note_type: NoteType;
    content: string;
    event_date: string;
    next_followup_date: string | null;
  }) => Promise<void>;
  onDeleteNote: (noteId: string) => Promise<void>;
}

const NOTE_TYPES: NoteType[] = ['meeting', 'call', 'negotiation', 'followup', 'general'];

export function NotesTimeline({ notes, onAddNote, onDeleteNote }: NotesTimelineProps) {
  const today = new Date().toISOString().slice(0, 10);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  // 隱藏下拉式：預設收合（不顯示筆數），手機與電腦展開後採不同高度滑動捲動
  const [expanded, setExpanded] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [noteType, setNoteType] = useState<NoteType>('meeting');
  const [content, setContent] = useState('');
  const [eventDate, setEventDate] = useState(today);
  const [nextFollowupDate, setNextFollowupDate] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim()) return;
    setSubmitting(true);
    try {
      await onAddNote({
        note_type: noteType,
        content: content.trim(),
        event_date: eventDate || today,
        next_followup_date: nextFollowupDate || null,
      });
      setContent('');
      setNextFollowupDate('');
      setShowForm(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-white/10 dark:bg-[#18181b]">
      {/* 隱藏下拉式標題列（不顯示筆數） */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => setExpanded((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setExpanded((v) => !v);
          }
        }}
        className={`flex flex-wrap items-center justify-between gap-2 cursor-pointer select-none ${
          expanded ? 'pb-4 border-b border-slate-100 dark:border-white/10' : ''
        }`}
      >
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
            <MessageSquarePlus className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">互動紀錄</h3>
            <p className="text-[11px] text-slate-500 dark:text-zinc-400">
              {expanded ? '上下滑動瀏覽聯繫與跟進紀錄' : '點擊展開查看或記錄互動重點'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (expanded && showForm) {
                setShowForm(false);
              } else {
                setExpanded(true);
                setShowForm(true);
                window.setTimeout(() => textareaRef.current?.focus(), 60);
              }
            }}
            className="inline-flex items-center gap-1 rounded-full bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
          >
            {expanded && showForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            {expanded && showForm ? '收合' : '記一筆'}
          </button>

          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-100 text-slate-500 dark:bg-white/10 dark:text-zinc-300">
            {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </span>
        </div>
      </div>

      {expanded && (
        <>
          {/* 新增互動紀錄表單 */}
          {showForm && (
            <form
              onSubmit={handleSubmit}
              className="mt-4 space-y-3 rounded-xl border border-slate-100 bg-slate-50 p-3.5 dark:border-white/5 dark:bg-white/[0.04]"
            >
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex flex-wrap gap-1">
                  {NOTE_TYPES.map((type) => {
                    const meta = NOTE_TYPE_META[type];
                    const active = noteType === type;
                    return (
                      <button
                        key={type}
                        type="button"
                        onClick={() => setNoteType(type)}
                        className={`rounded-full border px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                          active
                            ? 'border-indigo-600 bg-indigo-600 text-white'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-zinc-300 dark:hover:bg-white/10'
                        }`}
                      >
                        {meta.label}
                      </button>
                    );
                  })}
                </div>

                <div className="ml-auto flex flex-wrap items-center gap-2 text-xs">
                  <label className="flex items-center gap-1 text-slate-500 dark:text-zinc-400">
                    <span>事件日</span>
                    <input
                      type="date"
                      value={eventDate}
                      onChange={(e) => setEventDate(e.target.value)}
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-[#111114] dark:text-zinc-200"
                    />
                  </label>
                  <label className="flex items-center gap-1 text-slate-500 dark:text-zinc-400">
                    <span>下次跟進</span>
                    <input
                      type="date"
                      value={nextFollowupDate}
                      onChange={(e) => setNextFollowupDate(e.target.value)}
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-[#111114] dark:text-zinc-200"
                    />
                  </label>
                </div>
              </div>

              <div className="flex gap-2">
                <textarea
                  ref={textareaRef}
                  rows={2}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="輸入這次互動的重點、合作意向或後續行動..."
                  className="flex-1 resize-none rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-[#111114] dark:text-white dark:placeholder:text-zinc-500"
                />
                <button
                  type="submit"
                  disabled={submitting || !content.trim()}
                  className="self-end rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-40 cursor-pointer"
                >
                  {submitting ? '儲存中...' : '新增'}
                </button>
              </div>
            </form>
          )}

          {/* 時間軸清單（手機緊湊滑動 max-h-72、電腦寬敞捲動 md:max-h-[440px]） */}
          <div className="mt-4">
            {notes.length === 0 ? (
              <p className="py-5 text-center text-xs text-slate-400 dark:text-zinc-500">
                尚無互動紀錄，點右上「記一筆」即可新增聯繫備忘。
              </p>
            ) : (
              <div className="max-h-72 md:max-h-[440px] overflow-y-auto overscroll-contain pr-1">
                <ol className="relative space-y-3.5 md:space-y-4 border-l-2 border-slate-200 pl-5 ml-2 dark:border-white/10">
                  {notes.map((note) => {
                    const meta = NOTE_TYPE_META[note.note_type];
                    return (
                      <li key={note.id} className="relative">
                        <span className="absolute -left-[27px] top-1.5 h-3 w-3 rounded-full border-2 border-white bg-indigo-500 dark:border-[#18181b]" />
                        <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3 dark:border-white/5 dark:bg-white/[0.04]">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}
                              >
                                {meta.label}
                              </span>
                              <span className="font-mono text-xs text-slate-500 dark:text-zinc-400">
                                {note.event_date}
                              </span>
                              {note.next_followup_date && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2 py-0.5 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                                  <CalendarClock className="h-3 w-3" />
                                  跟進：{note.next_followup_date}
                                </span>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={() => void onDeleteNote(note.id)}
                              className="rounded p-1 text-slate-400 hover:bg-rose-500/15 hover:text-rose-500 cursor-pointer"
                              title="刪除此筆紀錄"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-700 dark:text-zinc-200">
                            {note.content}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
