import { useEffect, useState } from 'react';
import { Plus, X } from 'lucide-react';
import type { SocialLinks } from '../types';

export type SocialPlatformKey =
  | 'line'
  | 'wechat'
  | 'whatsapp'
  | 'linkedin'
  | 'facebook'
  | 'instagram';

export interface SocialPlatformMeta {
  key: SocialPlatformKey;
  label: string;
  placeholder: string;
  badgeCls: string;
}

export const SOCIAL_PLATFORMS: SocialPlatformMeta[] = [
  {
    key: 'line',
    label: 'LINE',
    placeholder: 'LINE ID 或官方帳號（例：@company）',
    badgeCls: 'bg-[#06C755]/15 text-[#059642] dark:text-[#4ade80]',
  },
  {
    key: 'wechat',
    label: 'WeChat',
    placeholder: '微信號（WeChat ID）',
    badgeCls: 'bg-[#07C160]/15 text-[#069449] dark:text-[#34d399]',
  },
  {
    key: 'whatsapp',
    label: 'WhatsApp',
    placeholder: '手機號碼或 wa.me 連結',
    badgeCls: 'bg-[#25D366]/15 text-[#15803d] dark:text-[#4ade80]',
  },
  {
    key: 'linkedin',
    label: 'LinkedIn',
    placeholder: 'LinkedIn 個人檔案連結或帳號',
    badgeCls: 'bg-[#0A66C2]/15 text-[#0A66C2] dark:text-[#60a5fa]',
  },
  {
    key: 'facebook',
    label: 'Facebook',
    placeholder: 'Facebook 粉專／個人連結或帳號',
    badgeCls: 'bg-[#1877F2]/15 text-[#1877F2] dark:text-[#60a5fa]',
  },
  {
    key: 'instagram',
    label: 'Instagram',
    placeholder: 'Instagram 帳號（例：@username）',
    badgeCls: 'bg-[#E1306C]/15 text-[#db2777] dark:text-[#f472b6]',
  },
];

/**
 * 各社群軟體代表圖示（向量 SVG，免外部依賴、深淺色皆清晰辨識）
 */
export function SocialBrandIcon({
  platform,
  className = 'h-4 w-4 shrink-0',
}: {
  platform: SocialPlatformKey;
  className?: string;
}) {
  switch (platform) {
    case 'line':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <rect width="24" height="24" rx="6" fill="#06C755" />
          <path
            d="M19.2 11.2c0-3.2-3.2-5.8-7.2-5.8s-7.2 2.6-7.2 5.8c0 2.9 2.5 5.3 6 5.7.2.1.5.2.6.5.1.2 0 .6 0 .8l-.1.7c0 .2-.2.8.7.4.9-.4 4.8-2.8 6.5-4.8 1.2-1.2 1.7-2.2 1.7-3.3Z"
            fill="#ffffff"
          />
          <text
            x="12"
            y="13.1"
            textAnchor="middle"
            fontSize="4.6"
            fontWeight="900"
            fontFamily="system-ui, sans-serif"
            fill="#06C755"
          >
            LINE
          </text>
        </svg>
      );
    case 'wechat':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <rect width="24" height="24" rx="6" fill="#07C160" />
          <ellipse cx="9.6" cy="10.2" rx="5.1" ry="4.1" fill="#ffffff" />
          <polygon points="6.8,13.5 5.6,15.4 8.4,14.1" fill="#ffffff" />
          <circle cx="8" cy="9.6" r="0.7" fill="#07C160" />
          <circle cx="11.2" cy="9.6" r="0.7" fill="#07C160" />
          <ellipse cx="15" cy="14.2" rx="4.2" ry="3.4" fill="#eafff3" stroke="#07C160" strokeWidth="0.6" />
          <polygon points="17.2,16.8 18.4,18.4 16,17.4" fill="#eafff3" />
          <circle cx="13.8" cy="13.8" r="0.6" fill="#07C160" />
          <circle cx="16.2" cy="13.8" r="0.6" fill="#07C160" />
        </svg>
      );
    case 'whatsapp':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <rect width="24" height="24" rx="6" fill="#25D366" />
          <path
            d="M12 5.2a6.6 6.6 0 0 0-5.7 9.9l-.8 3.2 3.3-.8A6.6 6.6 0 1 0 12 5.2Zm3.8 9.3c-.2.5-.9.9-1.5 1-.4.1-.9.1-1.5-.1-.4-.1-.9-.3-1.5-.6-2.5-1.1-4.1-3.6-4.2-3.8-.1-.2-1-1.3-1-2.5 0-1.2.6-1.8.8-2 .2-.2.5-.3.7-.3h.5c.2 0 .4 0 .5.4l.7 1.7c.1.2.1.4 0 .6l-.4.5c-.1.1-.2.3-.1.5.2.3.7 1.2 1.5 1.9 1 .9 1.9 1.2 2.2 1.3.2.1.4.1.5-.1l.6-.7c.2-.2.3-.2.5-.1l1.6.8c.2.1.4.2.4.3.1.2.1.8-.1 1.3Z"
            fill="#ffffff"
          />
        </svg>
      );
    case 'linkedin':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <rect width="24" height="24" rx="6" fill="#0A66C2" />
          <circle cx="7.5" cy="7.6" r="1.5" fill="#ffffff" />
          <rect x="6.2" y="10.3" width="2.6" height="7.7" rx="0.5" fill="#ffffff" />
          <path
            d="M10.8 10.3h2.5v1.1h.1c.4-.7 1.3-1.4 2.6-1.4 2.5 0 3.2 1.5 3.2 3.7V18h-2.6v-3.8c0-1.1-.2-2-1.5-2s-1.7.9-1.7 1.9V18h-2.6v-7.7Z"
            fill="#ffffff"
          />
        </svg>
      );
    case 'facebook':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <rect width="24" height="24" rx="6" fill="#1877F2" />
          <path
            d="M13.6 19v-6.1h2.1l.3-2.4h-2.4V9c0-.7.2-1.2 1.2-1.2h1.3V5.6c-.2 0-1-.1-1.9-.1-1.9 0-3.1 1.1-3.1 3.2v1.8H9v2.4h2.1V19h2.5Z"
            fill="#ffffff"
          />
        </svg>
      );
    case 'instagram':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <defs>
            <linearGradient id="ig-brand-grad" x1="0%" y1="100%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#F58529" />
              <stop offset="50%" stopColor="#DD2A7B" />
              <stop offset="100%" stopColor="#8134AF" />
            </linearGradient>
          </defs>
          <rect width="24" height="24" rx="6" fill="url(#ig-brand-grad)" />
          <rect
            x="5.5"
            y="5.5"
            width="13"
            height="13"
            rx="4"
            fill="none"
            stroke="#ffffff"
            strokeWidth="1.7"
          />
          <circle cx="12" cy="12" r="3.1" fill="none" stroke="#ffffff" strokeWidth="1.7" />
          <circle cx="15.8" cy="8.2" r="1" fill="#ffffff" />
        </svg>
      );
  }
}

interface SocialLinksEditorProps {
  value: SocialLinks;
  onChange: (next: SocialLinks) => void;
}

/**
 * 單欄選擇式社群聯絡編輯器：
 * 將 6 種社群整合於同一欄，只呈現已加入的欄位，點選下方帶代表圖示的平台膠囊即可新增。
 */
export function SocialLinksEditor({ value, onChange }: SocialLinksEditorProps) {
  const [visibleKeys, setVisibleKeys] = useState<SocialPlatformKey[]>(() =>
    SOCIAL_PLATFORMS.filter((p) => Boolean(value[p.key])).map((p) => p.key)
  );

  // 若外部 AI 辨識／重設表單填入新值，自動展開對應列
  useEffect(() => {
    const filled = SOCIAL_PLATFORMS.filter((p) => Boolean(value[p.key])).map((p) => p.key);
    if (filled.length === 0) return;
    setVisibleKeys((prev) => {
      const merged = [...prev];
      let changed = false;
      for (const k of filled) {
        if (!merged.includes(k)) {
          merged.push(k);
          changed = true;
        }
      }
      return changed ? merged : prev;
    });
  }, [value]);

  const availableToAdd = SOCIAL_PLATFORMS.filter((p) => !visibleKeys.includes(p.key));

  const handleAddPlatform = (key: SocialPlatformKey) => {
    if (!visibleKeys.includes(key)) {
      setVisibleKeys((prev) => [...prev, key]);
    }
  };

  const handleRemovePlatform = (key: SocialPlatformKey) => {
    setVisibleKeys((prev) => prev.filter((k) => k !== key));
    onChange({
      ...value,
      [key]: null,
    });
  };

  const handleValueChange = (key: SocialPlatformKey, text: string) => {
    onChange({
      ...value,
      [key]: text.trim() ? text : null,
    });
  };

  return (
    <div className="sm:col-span-2 space-y-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-white/10 dark:bg-white/[0.03]">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-slate-600 dark:text-zinc-300">
          社群與即時通訊聯絡
        </span>
        <span className="text-[11px] text-slate-400 dark:text-zinc-500">
          點選下方軟體新增欄位
        </span>
      </div>

      {/* 已加入的社群列（單欄清晰排列） */}
      {visibleKeys.length > 0 && (
        <div className="space-y-2">
          {visibleKeys.map((key) => {
            const meta = SOCIAL_PLATFORMS.find((p) => p.key === key)!;
            return (
              <div key={key} className="flex items-center gap-2">
                <div className="flex w-26 shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 dark:border-white/10 dark:bg-[#111114] dark:text-zinc-200">
                  <SocialBrandIcon platform={key} className="h-4 w-4 shrink-0" />
                  <span className="truncate">{meta.label}</span>
                </div>
                <input
                  value={value[key] ?? ''}
                  onChange={(e) => handleValueChange(key, e.target.value)}
                  placeholder={meta.placeholder}
                  className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-[#111114] dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => handleRemovePlatform(key)}
                  title={`移除 ${meta.label}`}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-500 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* 平台選擇新增列（每種選項前皆附代表軟體圖示） */}
      {availableToAdd.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          {availableToAdd.map((meta) => (
            <button
              key={meta.key}
              type="button"
              onClick={() => handleAddPlatform(meta.key)}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-indigo-400 hover:bg-indigo-50/60 dark:border-white/10 dark:bg-[#111114] dark:text-zinc-200 dark:hover:border-indigo-400/60 dark:hover:bg-white/10 transition cursor-pointer"
            >
              <SocialBrandIcon platform={meta.key} className="h-4 w-4 shrink-0" />
              <span>{meta.label}</span>
              <Plus className="h-3 w-3 text-slate-400" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
