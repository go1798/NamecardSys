import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Image as ImageIcon,
  Mail,
  MessageCircle,
  MessageSquare,
  Share2,
  X,
} from 'lucide-react';
import type { CardRecord } from '../types';
import { PHONE_TYPE_LABEL } from '../utils/format';

interface ContactShareSheetProps {
  card: CardRecord;
  frontImageUrl: string | null;
  companyName: string | null;
  titles: string[];
  phones: CardRecord['phones'];
  emails: string[];
  address: string | null;
  taxId: string | null;
  onExportSingleVcf: (card: CardRecord) => void;
  onClose: () => void;
}

export function ContactShareSheet({
  card,
  frontImageUrl,
  companyName,
  titles,
  phones,
  emails,
  address,
  taxId,
  onExportSingleVcf,
  onClose,
}: ContactShareSheetProps) {
  const [includeTaxId, setIncludeTaxId] = useState(true);
  const [includeAddress, setIncludeAddress] = useState(true);
  const [copiedText, setCopiedText] = useState(false);
  const [sharingImage, setSharingImage] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const displayName = card.full_name || card.english_name || '聯絡人';

  const shareText = useMemo(() => {
    const lines: string[] = [];
    const nameLine =
      card.full_name && card.english_name
        ? `${card.full_name} ${card.english_name}`
        : displayName;
    lines.push(`【名片轉介】${nameLine}`);
    if (companyName) lines.push(`公司：${companyName}`);
    if (titles.length > 0) lines.push(`職稱：${titles.join(' / ')}`);
    if (includeTaxId && taxId) lines.push(`統編：${taxId}`);
    for (const p of phones) {
      const label = p.label?.trim() || PHONE_TYPE_LABEL[p.type] || '電話';
      lines.push(`${label}：${p.number}${p.ext ? ` #${p.ext}` : ''}`);
    }
    for (const em of emails) {
      lines.push(`信箱：${em}`);
    }
    if (card.social_links?.line) lines.push(`LINE：${card.social_links.line}`);
    if (includeAddress && address) lines.push(`地址：${address}`);
    if (card.website) lines.push(`網站：${card.website}`);
    return lines.join('\n');
  }, [
    card.full_name,
    card.english_name,
    card.social_links?.line,
    card.website,
    displayName,
    companyName,
    titles,
    includeTaxId,
    taxId,
    phones,
    emails,
    includeAddress,
    address,
  ]);

  const showNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 2200);
  };

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      setCopiedText(true);
      showNotice('已複製聯絡資訊純文字');
      window.setTimeout(() => setCopiedText(false), 1800);
    } catch {
      showNotice('複製失敗，請改用系統分享');
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${displayName} 的名片資訊`,
          text: shareText,
        });
        return;
      } catch {
        // 使用者取消或系統不支援時自動退回複製
      }
    }
    await handleCopyText();
  };

  const handleShareWithImage = async () => {
    if (!frontImageUrl || sharingImage) return;
    setSharingImage(true);
    try {
      const resp = await fetch(frontImageUrl);
      const blob = await resp.blob();
      const ext = blob.type.includes('png') ? 'png' : blob.type.includes('webp') ? 'webp' : 'jpg';
      const file = new File([blob], `${displayName}-名片.${ext}`, {
        type: blob.type || 'image/jpeg',
      });
      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share({
          title: `${displayName} 的名片`,
          text: shareText,
          files: [file],
        });
        return;
      }
      // 不支援帶圖分享時直接下載原圖
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${displayName}-名片.${ext}`;
      a.click();
      URL.revokeObjectURL(url);
      showNotice('已下載名片原圖，可直接轉傳');
    } catch {
      showNotice('無法讀取名片原圖，請先複製文字分享');
    } finally {
      setSharingImage(false);
    }
  };

  const lineUrl = `https://line.me/R/msg/text/?${encodeURIComponent(shareText)}`;
  const smsUrl = `sms:?&body=${encodeURIComponent(shareText)}`;
  const mailUrl = `mailto:?subject=${encodeURIComponent(`轉介名片：${displayName}${companyName ? `（${companyName}）` : ''}`)}&body=${encodeURIComponent(shareText)}`;
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(shareText)}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-t-3xl border border-slate-200 bg-white pb-6 shadow-2xl sm:rounded-3xl dark:border-white/10 dark:bg-[#1c1c1e]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 頂部把手與標題 */}
        <div className="flex flex-col items-center pt-2.5 pb-3 px-5 border-b border-slate-100 dark:border-white/10">
          <div className="mb-2.5 h-1 w-10 rounded-full bg-slate-300 dark:bg-zinc-700 sm:hidden" />
          <div className="flex w-full items-center justify-between">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-400 dark:text-zinc-400">發送名片到</p>
              <h3 className="truncate text-sm font-bold text-slate-900 dark:text-white">
                {displayName}
                {companyName && (
                  <span className="ml-1.5 font-normal text-slate-500 dark:text-zinc-400">
                    · {companyName}
                  </span>
                )}
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="px-5 pt-4 space-y-4">
          {notice && (
            <div className="rounded-xl bg-emerald-500/15 px-3 py-2 text-center text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              {notice}
            </div>
          )}

          {/* 台灣商務快捷管道橫排圓圖（對應參考圖 6，在地化升級） */}
          <div className="grid grid-cols-5 gap-2 text-center">
            <a
              href={lineUrl}
              target="_blank"
              rel="noreferrer"
              className="flex flex-col items-center gap-1.5 group"
            >
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#06C755] text-white shadow-sm transition group-hover:scale-105">
                <MessageCircle className="h-5 w-5" />
              </span>
              <span className="text-[11px] font-medium text-slate-700 dark:text-zinc-300">LINE</span>
            </a>

            <button
              type="button"
              onClick={() => void handleNativeShare()}
              className="flex flex-col items-center gap-1.5 group cursor-pointer"
            >
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-sky-500 text-white shadow-sm transition group-hover:scale-105">
                <Share2 className="h-5 w-5" />
              </span>
              <span className="text-[11px] font-medium text-slate-700 dark:text-zinc-300">
                系統分享
              </span>
            </button>

            <a href={smsUrl} className="flex flex-col items-center gap-1.5 group">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500 text-white shadow-sm transition group-hover:scale-105">
                <MessageSquare className="h-5 w-5" />
              </span>
              <span className="text-[11px] font-medium text-slate-700 dark:text-zinc-300">簡訊</span>
            </a>

            <a href={mailUrl} className="flex flex-col items-center gap-1.5 group">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-indigo-500 text-white shadow-sm transition group-hover:scale-105">
                <Mail className="h-5 w-5" />
              </span>
              <span className="text-[11px] font-medium text-slate-700 dark:text-zinc-300">郵件</span>
            </a>

            <a
              href={whatsappUrl}
              target="_blank"
              rel="noreferrer"
              className="flex flex-col items-center gap-1.5 group"
            >
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#25D366] text-white shadow-sm transition group-hover:scale-105">
                <MessageCircle className="h-5 w-5" />
              </span>
              <span className="text-[11px] font-medium text-slate-700 dark:text-zinc-300">
                WhatsApp
              </span>
            </a>
          </div>

          {/* 內容微調選項（統編 / 地址） */}
          {(taxId || address) && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {taxId && (
                <button
                  type="button"
                  onClick={() => setIncludeTaxId((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                    includeTaxId
                      ? 'border-sky-500/40 bg-sky-500/12 text-sky-700 dark:text-sky-300'
                      : 'border-slate-200 text-slate-400 dark:border-white/10 dark:text-zinc-500'
                  }`}
                >
                  {includeTaxId && <Check className="h-3 w-3" />}
                  附帶統一編號
                </button>
              )}
              {address && (
                <button
                  type="button"
                  onClick={() => setIncludeAddress((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                    includeAddress
                      ? 'border-sky-500/40 bg-sky-500/12 text-sky-700 dark:text-sky-300'
                      : 'border-slate-200 text-slate-400 dark:border-white/10 dark:text-zinc-500'
                  }`}
                >
                  {includeAddress && <Check className="h-3 w-3" />}
                  附帶公司地址
                </button>
              )}
            </div>
          )}

          {/* 進階動作清單 */}
          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-slate-50 divide-y divide-slate-200/70 dark:border-white/10 dark:bg-white/[0.04] dark:divide-white/5">
            <button
              type="button"
              onClick={() => void handleCopyText()}
              className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-medium text-slate-800 hover:bg-slate-100/80 dark:text-zinc-100 dark:hover:bg-white/[0.06] cursor-pointer"
            >
              {copiedText ? (
                <Check className="h-4 w-4 text-emerald-500 shrink-0" />
              ) : (
                <Copy className="h-4 w-4 text-slate-400 shrink-0" />
              )}
              <span>{copiedText ? '已複製聯絡資訊' : '複製商務介紹純文字'}</span>
            </button>

            {frontImageUrl && (
              <button
                type="button"
                disabled={sharingImage}
                onClick={() => void handleShareWithImage()}
                className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-medium text-slate-800 hover:bg-slate-100/80 disabled:opacity-50 dark:text-zinc-100 dark:hover:bg-white/[0.06] cursor-pointer"
              >
                <ImageIcon className="h-4 w-4 text-sky-500 shrink-0" />
                <span>{sharingImage ? '準備名片原圖中...' : '連同名片原圖一起轉傳'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                onExportSingleVcf(card);
                showNotice('已匯出 .vcf 通訊錄檔');
              }}
              className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-medium text-slate-800 hover:bg-slate-100/80 dark:text-zinc-100 dark:hover:bg-white/[0.06] cursor-pointer"
            >
              <Download className="h-4 w-4 text-indigo-500 shrink-0" />
              <span>下載通訊錄檔（.vcf）</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-2xl bg-slate-100 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-200 dark:bg-white/10 dark:text-zinc-200 dark:hover:bg-white/15 cursor-pointer"
          >
            取消
          </button>
        </div>
      </div>
    </div>
  );
}
