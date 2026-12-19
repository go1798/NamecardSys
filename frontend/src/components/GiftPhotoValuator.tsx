import { useRef, useState } from 'react';
import {
  Camera,
  ExternalLink,
  Globe,
  Image as ImageIcon,
  Loader2,
  Sparkles,
  X,
} from 'lucide-react';
import type { GiftPhotoAnalysisResult } from '../types';
import { apiClient } from '../services/api';
import { compressImageFileToWebP } from '../utils/imageCompress';

interface GiftPhotoValuatorProps {
  photoUrl: string | null;
  isDemoMode?: boolean;
  onPhotoChange: (dataUrl: string | null) => void;
  onAnalysisApplied: (result: GiftPhotoAnalysisResult) => void;
}

function estimateDataUrlKb(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  const base64Len = commaIdx >= 0 ? dataUrl.length - commaIdx - 1 : dataUrl.length;
  return Math.max(1, Math.round((base64Len * 0.75) / 1024));
}

export function GiftPhotoValuator({
  photoUrl,
  isDemoMode = false,
  onPhotoChange,
  onAnalysisApplied,
}: GiftPhotoValuatorProps) {
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const albumInputRef = useRef<HTMLInputElement | null>(null);

  // 雙規格省空間策略（支援 WebP / iPhone Safari 自動高品質 JPEG）：
  // 1. aiSourceUrl（900px / 0.80）僅暫存於瀏覽器記憶體，專供 AI 辨識包裝細節與型號，不寫入資料庫
  // 2. photoUrl（600px / 0.76，單張約 25~45KB）寫入資料庫永久保存，清晰又不佔雲端空間
  const [aiSourceUrl, setAiSourceUrl] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<GiftPhotoAnalysisResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleFilePicked = async (file: File | undefined) => {
    if (!file) return;
    setAnalysis(null);
    setError(null);
    try {
      const [compactStored, highResForAi] = await Promise.all([
        compressImageFileToWebP(file, 600, 0.76, 48 * 1024),
        compressImageFileToWebP(file, 900, 0.8, 140 * 1024),
      ]);
      setAiSourceUrl(highResForAi);
      onPhotoChange(compactStored);
    } catch {
      setError('圖片讀取失敗，請重新選擇照片');
    } finally {
      if (cameraInputRef.current) cameraInputRef.current.value = '';
      if (albumInputRef.current) albumInputRef.current.value = '';
    }
  };

  const handleManualAnalyze = async () => {
    const targetPhoto = aiSourceUrl || photoUrl;
    if (!targetPhoto) return;
    setAnalyzing(true);
    setError(null);
    try {
      if (isDemoMode) {
        await new Promise((r) => setTimeout(r, 600));
        const demoRes: GiftPhotoAnalysisResult = {
          gift_name: '微熱山丘 鳳梨酥 10入裝禮盒（試用範例）',
          brand: '微熱山丘',
          estimated_value: 500,
          price_range: 'NT$ 480 ~ 520',
          price_source: '試用模式模擬查價（連線雲端將即時呼叫 Gemini 聯網查價）',
          suggested_occasion: '中秋',
          google_shopping_query: '微熱山丘 鳳梨酥 10入',
          used_web_search: false,
          sources: [],
        };
        setAnalysis(demoRes);
        onAnalysisApplied(demoRes);
        return;
      }

      const result = await apiClient.analyzeGiftPhoto(targetPhoto);
      setAnalysis(result);
      onAnalysisApplied(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI 查價失敗，請稍後再試或手動填寫');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleClearPhoto = () => {
    onPhotoChange(null);
    setAiSourceUrl(null);
    setAnalysis(null);
    setError(null);
  };

  const storedKb = photoUrl ? estimateDataUrlKb(photoUrl) : 0;

  return (
    <div className="space-y-2">
      {/* 雙按鈕：拍照 / 從相簿選取 */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => cameraInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/10 dark:text-zinc-200 cursor-pointer"
        >
          <Camera className="h-3.5 w-3.5 text-rose-500" />
          拍禮盒照
        </button>

        <button
          type="button"
          onClick={() => albumInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/10 dark:text-zinc-200 cursor-pointer"
        >
          <ImageIcon className="h-3.5 w-3.5 text-indigo-500" />
          從相簿選取
        </button>

        {/* 有照片後出現「手動點擊 AI 辨識查價」鈕 */}
        {photoUrl && (
          <button
            type="button"
            disabled={analyzing}
            onClick={() => void handleManualAnalyze()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#3B82F6] via-[#6366F1] to-[#A855F7] px-3.5 py-2 text-xs font-bold text-white shadow-sm shadow-indigo-500/30 hover:brightness-110 disabled:opacity-50 cursor-pointer"
          >
            {analyzing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            {analyzing ? 'AI 辨識查價中...' : 'AI 辨識品名與查價'}
          </button>
        )}

        {/* 相機專用 input（帶 capture） */}
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => void handleFilePicked(e.target.files?.[0])}
        />

        {/* 相簿／檔案專用 input（不帶 capture，iPhone 直接開啟相簿選取） */}
        <input
          ref={albumInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => void handleFilePicked(e.target.files?.[0])}
        />
      </div>

      {/* 照片預覽＋AI 估價結果卡片 */}
      {photoUrl && (
        <div className="flex flex-wrap items-start gap-3 rounded-xl border border-slate-200/80 bg-white p-2.5 dark:border-white/10 dark:bg-[#111114]">
          <div className="relative shrink-0">
            <img
              src={photoUrl}
              alt="禮品預覽"
              className="h-20 w-20 rounded-xl object-cover border border-slate-200 dark:border-white/15"
            />
            <button
              type="button"
              onClick={handleClearPhoto}
              aria-label="移除照片"
              className="absolute -right-1.5 -top-1.5 rounded-full bg-black/80 p-0.5 text-white cursor-pointer"
            >
              <X className="h-3 w-3" />
            </button>
            <span className="mt-1 block text-center font-mono text-[10px] text-emerald-600 dark:text-emerald-400">
              {storedKb} KB WebP
            </span>
          </div>

          <div className="min-w-0 flex-1 space-y-1.5 text-xs">
            {!analysis && !error && !analyzing && (
              <p className="text-[11px] leading-relaxed text-slate-500 dark:text-zinc-400">
                已自動壓縮為極輕量 WebP（約 {storedKb} KB）入庫！點上方「<strong>✨ AI 辨識品名與查價</strong>」將以高清原圖辨識並搜尋台灣市價。
              </p>
            )}

            {analyzing && (
              <p className="flex items-center gap-1.5 font-semibold text-indigo-600 dark:text-indigo-300">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                正在辨識禮盒品牌規格並搜尋台灣最新售價...
              </p>
            )}

            {error && <p className="font-semibold text-rose-500">{error}</p>}

            {analysis && (
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      analysis.used_web_search
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                        : 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300'
                    }`}
                  >
                    {analysis.used_web_search ? (
                      <>
                        <Globe className="h-3 w-3" />
                        Google 聯網查價
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-3 w-3" />
                        AI 行情估算
                      </>
                    )}
                  </span>
                  {analysis.price_range && (
                    <span className="font-mono font-bold text-amber-600 dark:text-amber-400">
                      {analysis.price_range}
                    </span>
                  )}
                </div>

                <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                  已自動填入表單（可隨時修改）· {analysis.price_source}
                </p>

                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <a
                    href={`https://www.google.com/search?tbm=shop&q=${encodeURIComponent(
                      analysis.google_shopping_query
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-full border border-sky-500/30 bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-sky-600 hover:bg-sky-500/20 dark:text-sky-300"
                  >
                    <ExternalLink className="h-3 w-3" />
                    Google 購物比價
                  </a>

                  {analysis.sources.slice(0, 2).map((src, idx) => (
                    <a
                      key={idx}
                      href={src.url}
                      target="_blank"
                      rel="noreferrer"
                      className="max-w-[140px] truncate text-[10px] text-slate-400 underline hover:text-indigo-500"
                    >
                      {src.title}
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
