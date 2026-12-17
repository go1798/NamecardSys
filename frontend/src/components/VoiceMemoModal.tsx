import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Gift,
  Loader2,
  Mic,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import type { CardRecord, NoteType, VoiceSummaryResult } from '../types';
import { apiClient, type CreateGiftPayload } from '../services/api';
import { NOTE_TYPE_META } from '../utils/format';

interface VoiceMemoModalProps {
  isOpen: boolean;
  isDemoMode: boolean;
  cards: CardRecord[];
  defaultCardId?: string | null;
  onSaveNote: (
    cardId: string,
    payload: {
      note_type: NoteType;
      content: string;
      event_date: string;
      next_followup_date: string | null;
    }
  ) => Promise<void>;
  onSaveGift?: (cardId: string, payload: CreateGiftPayload) => Promise<void>;
  onClose: () => void;
}

export function VoiceMemoModal({
  isOpen,
  isDemoMode,
  cards,
  defaultCardId,
  onSaveNote,
  onSaveGift,
  onClose,
}: VoiceMemoModalProps) {
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  const [selectedCardId, setSelectedCardId] = useState<string>(
    defaultCardId || cards[0]?.id || ''
  );
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [processing, setProcessing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<VoiceSummaryResult | null>(null);

  // 可微調結果
  const [summaryText, setSummaryText] = useState('');
  const [noteType, setNoteType] = useState<NoteType>('meeting');
  const [nextDate, setNextDate] = useState('');
  const [alsoSaveGift, setAlsoSaveGift] = useState(true);

  useEffect(() => {
    if (isOpen) {
      setSelectedCardId(defaultCardId || cards[0]?.id || '');
      setResult(null);
      setError(null);
      setSeconds(0);
    }
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (mediaRecorderRef.current?.state === 'recording') {
        mediaRecorderRef.current.stop();
      }
    };
  }, [isOpen, defaultCardId, cards]);

  if (!isOpen) return null;

  const startRecording = async () => {
    setError(null);
    setResult(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('此瀏覽器不支援錄音功能，請使用新版 Safari 或 Chrome。');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredTypes = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'];
      const mimeType = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || '';
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (timerRef.current) window.clearInterval(timerRef.current);
        setRecording(false);

        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        await handleProcessAudio(blob);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setSeconds(0);
      timerRef.current = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    } catch {
      setError('無法取得麥克風權限，請於瀏覽器設定中允許麥克風存取。');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current?.state === 'recording') {
      mediaRecorderRef.current.stop();
    }
  };

  const handleProcessAudio = async (blob: Blob) => {
    setProcessing(true);
    setError(null);

    if (isDemoMode) {
      await new Promise((r) => setTimeout(r, 700));
      const demoRes: VoiceSummaryResult = {
        transcript:
          '剛才跟客戶喝完咖啡，對 Q3 聯名專案很有興趣，請我下週三之前寄送報價單與樣品，另外今天收到對方致贈的一盒烏龍茶禮盒。',
        summary:
          '• 客戶對 Q3 聯名專案有高度興趣\n• 行動項目：下週三前寄送報價單與產品樣品\n• 互動紀錄：現場收到烏龍茶禮盒一盒',
        suggested_note_type: 'meeting',
        next_followup_date: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10),
        detected_gift: {
          direction: 'received',
          occasion: '拜訪伴手禮',
          gift_name: '烏龍茶禮盒',
          estimated_value: null,
        },
      };
      setResult(demoRes);
      setSummaryText(demoRes.summary);
      setNoteType(demoRes.suggested_note_type);
      setNextDate(demoRes.next_followup_date || '');
      setAlsoSaveGift(true);
      setProcessing(false);
      return;
    }

    try {
      const target = cards.find((c) => c.id === selectedCardId);
      const context = target
        ? `${target.full_name || ''} / ${target.company_name || ''}`.trim()
        : undefined;
      const res = await apiClient.summarizeVoice(blob, context);
      setResult(res);
      setSummaryText(res.summary);
      setNoteType(res.suggested_note_type);
      setNextDate(res.next_followup_date || '');
      setAlsoSaveGift(Boolean(res.detected_gift));
    } catch (err) {
      setError(err instanceof Error ? err.message : '語音轉文字失敗，請重試');
    } finally {
      setProcessing(false);
    }
  };

  const handleSave = async () => {
    if (!selectedCardId || !summaryText.trim()) return;
    setSaving(true);
    try {
      const today = new Date().toISOString().slice(0, 10);
      await onSaveNote(selectedCardId, {
        note_type: noteType,
        content: summaryText.trim(),
        event_date: today,
        next_followup_date: nextDate || null,
      });

      if (alsoSaveGift && result?.detected_gift && onSaveGift) {
        await onSaveGift(selectedCardId, {
          direction: result.detected_gift.direction,
          occasion: result.detected_gift.occasion || '其他',
          gift_name: result.detected_gift.gift_name,
          quantity: 1,
          estimated_value: result.detected_gift.estimated_value,
          gift_date: today,
          notes: '由語音 AI 摘要自動辨識建立',
        });
      }

      onClose();
    } finally {
      setSaving(false);
    }
  };

  const fmtTime = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(
    seconds % 60
  ).padStart(2, '0')}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-lg overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl sm:rounded-3xl dark:border-white/10 dark:bg-[#18181b] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-white/10">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-500/15 text-sky-500">
              <Mic className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                語音轉文字 · Gemini AI 摘要
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                口述拜訪重點，自動整理成互動跟進與收送禮紀錄
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* 歸檔對象選擇 */}
          <label className="block text-xs">
            <span className="font-semibold text-slate-500 dark:text-zinc-400">歸檔聯絡人</span>
            <select
              value={selectedCardId}
              onChange={(e) => setSelectedCardId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-[#111114] dark:text-white"
            >
              {cards.length === 0 ? (
                <option value="">尚無名片（請先建立名片）</option>
              ) : (
                cards.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_name || c.english_name || '未命名'}
                    {c.company_name ? ` · ${c.company_name}` : ''}
                  </option>
                ))
              )}
            </select>
          </label>

          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-600 dark:text-rose-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* 錄音操作區 */}
          {!result && (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200/80 bg-slate-50 py-8 dark:border-white/10 dark:bg-[#111114]">
              {processing ? (
                <>
                  <Loader2 className="h-10 w-10 animate-spin text-indigo-500 mb-3" />
                  <p className="text-sm font-semibold text-slate-800 dark:text-white">
                    Gemini AI 正在轉錄與整理商務摘要...
                  </p>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={recording ? stopRecording : () => void startRecording()}
                    className={`flex h-20 w-20 items-center justify-center rounded-full shadow-lg transition active:scale-95 cursor-pointer ${
                      recording
                        ? 'bg-rose-600 text-white animate-pulse shadow-rose-600/40'
                        : 'bg-gradient-to-tr from-[#3B82F6] via-[#6366F1] to-[#A855F7] text-white shadow-indigo-600/40'
                    }`}
                  >
                    {recording ? <Square className="h-7 w-7 fill-white" /> : <Mic className="h-8 w-8" />}
                  </button>
                  <p className="mt-3 font-mono text-lg font-bold text-slate-900 dark:text-white">
                    {recording ? fmtTime : '點擊開始錄音'}
                  </p>
                  <p className="mt-1 px-6 text-center text-xs text-slate-500 dark:text-zinc-400">
                    {recording
                      ? '錄音中… 講完請再次點擊停止，AI 將自動整理摘要與跟進日'
                      : '例：「剛才跟陳總談完 Q3 合作，下週五前要寄合約，今天還收到他送的鳳梨酥禮盒」'}
                  </p>
                </>
              )}
            </div>
          )}

          {/* AI 摘要結果預覽與編輯 */}
          {result && (
            <div className="space-y-3">
              <div className="rounded-xl border border-indigo-500/25 bg-indigo-500/10 p-3 text-xs">
                <p className="flex items-center gap-1 font-bold text-indigo-700 dark:text-indigo-300">
                  <Sparkles className="h-3.5 w-3.5" />
                  語音逐字稿
                </p>
                <p className="mt-1 leading-relaxed text-slate-700 dark:text-zinc-300">
                  {result.transcript}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                {(['meeting', 'call', 'negotiation', 'followup', 'general'] as NoteType[]).map(
                  (t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setNoteType(t)}
                      className={`rounded-full border px-2.5 py-1 font-medium cursor-pointer ${
                        noteType === t
                          ? 'border-indigo-600 bg-indigo-600 text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-zinc-300'
                      }`}
                    >
                      {NOTE_TYPE_META[t].label}
                    </button>
                  )
                )}
              </div>

              <label className="block text-xs">
                <span className="font-semibold text-slate-500 dark:text-zinc-400">
                  AI 互動摘要（可微調後儲存）
                </span>
                <textarea
                  rows={4}
                  value={summaryText}
                  onChange={(e) => setSummaryText(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-[#111114] dark:text-white"
                />
              </label>

              <label className="block text-xs">
                <span className="font-semibold text-slate-500 dark:text-zinc-400">
                  偵測到下次跟進日期
                </span>
                <input
                  type="date"
                  value={nextDate}
                  onChange={(e) => setNextDate(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-[#111114] dark:text-white"
                />
              </label>

              {result.detected_gift && (
                <label className="flex items-start gap-2.5 rounded-xl border border-rose-500/25 bg-rose-500/10 p-3 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={alsoSaveGift}
                    onChange={(e) => setAlsoSaveGift(e.target.checked)}
                    className="mt-0.5 rounded"
                  />
                  <div>
                    <p className="flex items-center gap-1 font-bold text-rose-700 dark:text-rose-300">
                      <Gift className="h-3.5 w-3.5" />
                      同步寫入收送禮紀錄
                    </p>
                    <p className="mt-0.5 text-slate-700 dark:text-zinc-300">
                      {result.detected_gift.direction === 'sent' ? '送出' : '收到'} ·{' '}
                      {result.detected_gift.occasion} · {result.detected_gift.gift_name}
                      {result.detected_gift.estimated_value
                        ? ` (NT$ ${result.detected_gift.estimated_value.toLocaleString()})`
                        : ''}
                    </p>
                  </div>
                </label>
              )}

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setResult(null)}
                  className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-600 dark:border-white/10 dark:text-zinc-300 cursor-pointer"
                >
                  重新錄音
                </button>
                <button
                  type="button"
                  disabled={!selectedCardId || !summaryText.trim() || saving}
                  onClick={() => void handleSave()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-40 cursor-pointer"
                >
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                  存入聯絡人時間軸
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
