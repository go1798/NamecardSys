import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  CreditCard,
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
  const hasPaperCard = Boolean(profile?.card_front_image_url);
  const [shareFormat, setShareFormat] = useState<'digital' | 'paper'>('digital');
  const [qrMode, setQrMode] = useState<'vcard' | 'link'>('vcard');
  const [copied, setCopied] = useState(false);
  const [exportingPng, setExportingPng] = useState(false);
  const [sharingPaper, setSharingPaper] = useState(false);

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
      onToast('已下載高質感數位名片圖卡 (PNG)，可直接傳到 LINE！');
    } finally {
      setExportingPng(false);
    }
  };

  const handleSharePaperImage = async (side: 'front' | 'back') => {
    const src = side === 'front' ? profile.card_front_image_url : profile.card_back_image_url;
    if (!src) return;
    setSharingPaper(true);
    try {
      const res = await fetch(src);
      const rawBlob = await res.blob();
      // 轉為相容性最高的 PNG / JPEG 供 LINE 與 iOS 原生分享
      const ext = rawBlob.type.includes('webp') ? 'webp' : 'png';
      const filename = `${profile.full_name}-${profile.identity_label}-${side === 'front' ? '正面' : '背面'}.${ext}`;
      const file = new File([rawBlob], filename, { type: rawBlob.type || 'image/webp' });

      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({
            title: `${profile.full_name} 的紙本名片`,
            files: [file],
          });
          return;
        } catch {
          // fallback to download
        }
      }

      triggerBlobDownload(rawBlob, filename);
      onToast('已下載原紙本名片圖檔，可直接傳給對方！');
    } finally {
      setSharingPaper(false);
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
              {initialMode === 'qr' ? '面對面掃碼交換名片' : '選擇要傳送的名片方式'}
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

        {/* 頂層選擇：傳送「數位名片」 vs 傳送「原紙本名片圖」 */}
        {hasPaperCard && initialMode === 'share' && (
          <div className="mb-4 grid grid-cols-2 gap-1.5 rounded-2xl bg-indigo-500/10 p-1 border border-indigo-500/20">
            <button
              type="button"
              onClick={() => setShareFormat('digital')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition cursor-pointer ${
                shareFormat === 'digital'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-indigo-700 dark:text-indigo-300'
              }`}
            >
              <QrCode className="h-3.5 w-3.5" />
              傳送數位名片
            </button>
            <button
              type="button"
              onClick={() => setShareFormat('paper')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition cursor-pointer ${
                shareFormat === 'paper'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-indigo-700 dark:text-indigo-300'
              }`}
            >
              <CreditCard className="h-3.5 w-3.5" />
              傳送原紙本名片
            </button>
          </div>
        )}

        {shareFormat === 'paper' && profile.card_front_image_url ? (
          <div className="space-y-3">
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-zinc-950 p-2 dark:border-white/10">
              <img
                src={profile.card_front_image_url}
                alt="個人原紙本名片正面"
                className="mx-auto max-h-52 w-full rounded-xl object-contain"
              />
            </div>

            <button
              type="button"
              disabled={sharingPaper}
              onClick={() => void handleSharePaperImage('front')}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#3B82F6] via-[#6366F1] to-[#A855F7] py-3 text-xs font-bold text-white shadow-md hover:brightness-110 disabled:opacity-50 cursor-pointer"
            >
              {sharingPaper ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Share2 className="h-4 w-4" />
              )}
              傳送原紙本名片正面（LINE / AirDrop）
            </button>

            {profile.card_back_image_url && (
              <button
                type="button"
                disabled={sharingPaper}
                onClick={() => void handleSharePaperImage('back')}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 py-2.5 text-xs font-bold text-slate-800 hover:bg-slate-100 dark:border-white/10 dark:bg-white/10 dark:text-white cursor-pointer"
              >
                <ImageIcon className="h-4 w-4 text-indigo-500" />
                傳送原紙本名片背面
              </button>
            )}
          </div>
        ) : (
          <>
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

            <div className="flex flex-col items-center rounded-2xl bg-white p-4 shadow-inner border border-slate-100">
              {qrResult.dataUrl ? (
                <img
                  src={qrResult.dataUrl}
                  alt="數位名片 QR Code"
                  className="h-48 w-48 object-contain"
                />
              ) : (
                <div className="flex h-48 w-48 flex-col items-center justify-center text-center text-xs text-rose-500 px-3">
                  <QrCode className="h-8 w-8 mb-2 opacity-40" />
                  {qrResult.error}
                </div>
              )}
              <p className="mt-2 text-center text-[11px] font-medium text-slate-500">
                {qrMode === 'vcard'
                  ? '對方用手機原生相機一掃，免網路直接跳出「加入聯絡人」'
                  : '對方掃碼開啟公開名片頁（同時支援切換看您的紙本原圖）'}
              </p>
            </div>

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
                傳送數位圖卡 PNG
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
          </>
        )}
      </div>
    </div>
  );
}
