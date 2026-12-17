import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  QrCode,
  Share2,
  X,
} from 'lucide-react';
import type { MyProfile } from '../types';
import {
  buildProfileVCard,
  downloadProfileVcf,
  generateProfileCardPngBlob,
  getPublicProfileUrl,
} from '../utils/profileCardExport';
import { renderQrToDataUrl } from '../utils/qrCode';
import { triggerBlobDownload } from '../utils/vcardClient';

interface ProfileShareSheetProps {
  profile: MyProfile | null;
  initialMode: 'qr' | 'share';
  onClose: () => void;
  onToast: (msg: string) => void;
}

export function ProfileShareSheet({
  profile,
  initialMode,
  onClose,
  onToast,
}: ProfileShareSheetProps) {
  const [qrMode, setQrMode] = useState<'vcard' | 'link'>('vcard');
  const [copied, setCopied] = useState(false);
  const [exportingPng, setExportingPng] = useState(false);

  const publicUrl = profile ? getPublicProfileUrl(profile.slug) : '';

  const qrResult = useMemo(() => {
    if (!profile) return { dataUrl: null as string | null, error: null as string | null };
    try {
      const payload =
        qrMode === 'vcard' ? buildProfileVCard(profile, true) : getPublicProfileUrl(profile.slug);
      return { dataUrl: renderQrToDataUrl(payload, 360), error: null };
    } catch (err) {
      return {
        dataUrl: null,
        error: err instanceof Error ? err.message : '無法產生 QR Code',
      };
    }
  }, [profile, qrMode]);

  if (!profile) return null;

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopied(true);
      onToast('已複製數位名片公開連結');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      onToast('請手動長按網址複製');
    }
  };

  const handleNativeShareLink = async () => {
    const text = `${profile.full_name}${profile.title ? ` · ${profile.title}` : ''}${
      profile.company_name ? `\n${profile.company_name}` : ''
    }`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: `${profile.full_name} 的數位名片`,
          text,
          url: publicUrl,
        });
        return;
      } catch {
        // user cancelled
      }
    }
    await handleCopyLink();
  };

  const handleSharePngCard = async () => {
    setExportingPng(true);
    try {
      const blob = await generateProfileCardPngBlob(profile);
      const filename = `${profile.full_name}-${profile.identity_label}.png`;
      const file = new File([blob], filename, { type: 'image/png' });

      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({
            title: `${profile.full_name} 的數位名片`,
            files: [file],
          });
          return;
        } catch {
          // fallback to download
        }
      }

      triggerBlobDownload(blob, filename);
      onToast('已下載高質感名片圖卡 (PNG)，可直接傳到 LINE！');
    } finally {
      setExportingPng(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-t-3xl border border-slate-200 bg-white p-5 pb-8 shadow-2xl sm:rounded-3xl sm:pb-5 dark:border-white/10 dark:bg-[#1c1c1e]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {initialMode === 'qr' ? '面對面掃碼交換名片' : '發送與分享數位名片'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              {profile.identity_label} · {profile.full_name}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* QR 雙模式切換 */}
        <div className="mb-4 grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-100 p-1 dark:bg-white/5">
          <button
            type="button"
            onClick={() => setQrMode('vcard')}
            className={`rounded-xl py-2 text-xs font-semibold transition cursor-pointer ${
              qrMode === 'vcard'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-[#2c2c30] dark:text-white'
                : 'text-slate-500 dark:text-zinc-400'
            }`}
          >
            離線直存通訊錄 QR
          </button>
          <button
            type="button"
            onClick={() => setQrMode('link')}
            className={`rounded-xl py-2 text-xs font-semibold transition cursor-pointer ${
              qrMode === 'link'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-[#2c2c30] dark:text-white'
                : 'text-slate-500 dark:text-zinc-400'
            }`}
          >
            公開數位名片網頁 QR
          </button>
        </div>

        {/* QR Code 展示區 */}
        <div className="flex flex-col items-center rounded-2xl bg-white p-4 shadow-inner border border-slate-100">
          {qrResult.dataUrl ? (
            <img
              src={qrResult.dataUrl}
              alt="數位名片 QR Code"
              className="h-52 w-52 object-contain"
            />
          ) : (
            <div className="flex h-52 w-52 flex-col items-center justify-center text-center text-xs text-rose-500 px-3">
              <QrCode className="h-8 w-8 mb-2 opacity-40" />
              {qrResult.error}
            </div>
          )}
          <p className="mt-2 text-center text-[11px] font-medium text-slate-500">
            {qrMode === 'vcard'
              ? '對方用手機原生相機一掃，免網路直接跳出「加入聯絡人」'
              : '對方掃碼開啟您的公開數位名片網頁，可看頭像與一鍵撥號'}
          </p>
        </div>

        {/* 遠端分享按鈕群（LINE / AirDrop / 圖卡 / .vcf） */}
        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => void handleNativeShareLink()}
            className="flex items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-r from-[#3B82F6] via-[#6366F1] to-[#A855F7] py-3 text-xs font-bold text-white shadow-md shadow-indigo-500/25 hover:brightness-110 cursor-pointer"
          >
            <Share2 className="h-4 w-4" />
            LINE / 分享連結
          </button>

          <button
            type="button"
            disabled={exportingPng}
            onClick={() => void handleSharePngCard()}
            className="flex items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-slate-50 py-3 text-xs font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-50 dark:border-white/10 dark:bg-white/10 dark:text-white dark:hover:bg-white/15 cursor-pointer"
          >
            {exportingPng ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ImageIcon className="h-4 w-4 text-purple-500" />
            )}
            傳送精美圖卡 PNG
          </button>

          <button
            type="button"
            onClick={() => {
              downloadProfileVcf(profile);
              onToast('已下載個人 .vcf 電子名片檔');
            }}
            className="flex items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:bg-white/5 dark:text-zinc-200 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 text-indigo-500" />
            下載 .vcf 檔案
          </button>

          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className="flex items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:bg-white/5 dark:text-zinc-200 cursor-pointer"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-emerald-500" />
            ) : (
              <Copy className="h-3.5 w-3.5 text-slate-400" />
            )}
            {copied ? '已複製網址' : '複製名片網址'}
          </button>
        </div>

        <a
          href={publicUrl}
          target="_blank"
          rel="noreferrer"
          className="mt-3 flex items-center justify-center gap-1 text-[11px] font-medium text-indigo-500 hover:underline"
        >
          預覽對方看到的公開名片頁
          <ExternalLink className="h-3 w-3" />
        </a>
      </div>
    </div>
  );
}
