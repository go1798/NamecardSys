import { useEffect, useState } from 'react';
import {
  Building2,
  Check,
  Download,
  ExternalLink,
  FlipHorizontal2,
  Globe,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Share2,
} from 'lucide-react';
import type { MyProfile } from '../types';
import { apiClient } from '../services/api';
import { DEMO_PROFILES } from '../data/mockData';
import { downloadProfileVcf, getProfileHeaderBackground } from '../utils/profileCardExport';
import { getGoogleMapsUrl, normalizeWebsiteUrl } from '../utils/format';
import { collectProfileSocialActions } from '../utils/socialLinkUrl';

interface PublicProfileViewProps {
  slug: string;
}

export function PublicProfileView({ slug }: PublicProfileViewProps) {
  const [profile, setProfile] = useState<MyProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showPaper, setShowPaper] = useState(false);
  const [wechatCopied, setWechatCopied] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    apiClient
      .getPublicProfile(slug)
      .then((p) => {
        if (!cancelled) setProfile(p);
      })
      .catch(() => {
        if (cancelled) return;
        const demo = DEMO_PROFILES.find((p) => p.slug === slug);
        if (demo) {
          setProfile(demo);
        } else {
          setError('找不到這張公開數位名片，或擁有者已關閉公開檢視。');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [slug]);

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#0b0b0d] text-zinc-300">
        <Loader2 className="h-7 w-7 animate-spin text-indigo-400 mb-2" />
        <p className="text-xs">載入數位名片中...</p>
      </div>
    );
  }

  if (!profile || error) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#0b0b0d] px-6 text-center text-zinc-300">
        <p className="text-base font-bold text-white">{error || '名片不存在'}</p>
        <a
          href={`${window.location.origin}${window.location.pathname}`}
          className="mt-4 rounded-full bg-indigo-600 px-5 py-2 text-xs font-semibold text-white"
        >
          返回 NCS鑫雲人脈系統
        </a>
      </div>
    );
  }

  const headerBg = getProfileHeaderBackground(profile);

  return (
    <div className="min-h-screen bg-[#0b0b0d] px-4 py-8 text-white">
      <div className="mx-auto max-w-md overflow-hidden rounded-3xl border border-white/10 bg-[#18181b] shadow-2xl">
        {/* 卡頭背景（支援自訂背景圖 / 自訂純色 / 漸層斜紋） */}
        <div className="relative h-36" style={headerBg.style}>
          {!headerBg.isCustomImage && !profile.custom_bg_color && (
            <div
              className="absolute inset-0 opacity-20"
              style={{
                backgroundImage:
                  'repeating-linear-gradient(-45deg, transparent, transparent 22px, rgba(255,255,255,0.4) 22px, rgba(255,255,255,0.4) 44px)',
              }}
            />
          )}
          <span className="absolute right-4 top-4 rounded-full bg-black/35 px-3 py-1 text-[11px] font-semibold backdrop-blur">
            {profile.identity_label}
          </span>
        </div>

        {/* 頭像與基本資訊 */}
        <div className="relative px-6 pb-6 text-center">
          {profile.show_company_logo !== false && profile.company_logo_url && (
            <div className="absolute right-5 top-4 flex h-12 w-12 items-center justify-center overflow-hidden rounded-xl border border-white/15 bg-white p-1 shadow-md">
              <img
                src={profile.company_logo_url}
                alt="公司 Logo"
                className="h-full w-full object-contain"
              />
            </div>
          )}

          {profile.show_avatar !== false ? (
            <div className="mx-auto -mt-14 mb-3 flex h-28 w-28 items-center justify-center overflow-hidden rounded-full border-4 border-[#18181b] bg-zinc-800 shadow-lg">
              {profile.avatar_url ? (
                <img
                  src={profile.avatar_url}
                  alt={profile.full_name}
                  className="h-full w-full object-cover"
                />
              ) : (
                <span className="text-3xl font-extrabold text-white">
                  {profile.full_name.slice(0, 1)}
                </span>
              )}
            </div>
          ) : (
            <div className="pt-5" />
          )}

          <h1 className="text-2xl font-extrabold tracking-tight">{profile.full_name}</h1>
          {profile.english_name && (
            <p className="mt-0.5 text-sm text-zinc-400">{profile.english_name}</p>
          )}
          {profile.title && (
            <p className="mt-1.5 text-sm font-semibold text-indigo-400">{profile.title}</p>
          )}
          {profile.company_name && (
            <p className="mt-1 flex items-center justify-center gap-1.5 text-sm text-zinc-300">
              <Building2 className="h-4 w-4 text-zinc-500" />
              {profile.company_name}
            </p>
          )}
          {profile.company_tax_id && (
            <p className="mt-0.5 font-mono text-xs text-zinc-500">
              統一編號：{profile.company_tax_id}
            </p>
          )}
          {profile.bio && (
            <p className="mt-3 rounded-2xl bg-white/5 px-4 py-3 text-xs leading-relaxed text-zinc-300">
              {profile.bio}
            </p>
          )}

          {/* 若擁有者有保留紙本原圖，讓客戶也能一鍵檢視原紙本名片 */}
          {profile.card_front_image_url && (
            <div className="mt-4">
              <button
                type="button"
                onClick={() => setShowPaper((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3.5 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-white/10 cursor-pointer"
              >
                <FlipHorizontal2 className="h-3.5 w-3.5 text-indigo-400" />
                {showPaper ? '隱藏原紙本名片' : '檢視原紙本名片'}
              </button>
              {showPaper && (
                <img
                  src={profile.card_front_image_url}
                  alt="紙本名片原圖"
                  className="mt-3 w-full rounded-xl border border-white/10 bg-black object-contain"
                />
              )}
            </div>
          )}

          {/* 一鍵存入手機通訊錄 */}
          <button
            type="button"
            onClick={() => downloadProfileVcf(profile)}
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#3B82F6] via-[#6366F1] to-[#A855F7] py-3.5 text-sm font-bold text-white shadow-lg shadow-indigo-600/30 hover:brightness-110 active:scale-[0.99] transition cursor-pointer"
          >
            <Download className="h-4 w-4" />
            一鍵加入手機通訊錄 (.vcf)
          </button>

          {/* 聯絡方式清單 */}
          <div className="mt-5 space-y-2.5 text-left">
            {profile.phones.map((p, idx) => (
              <a
                key={idx}
                href={`tel:${p.number.replace(/[^+\d]/g, '')}${p.ext ? `,${p.ext}` : ''}`}
                className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-zinc-100 hover:bg-white/10"
              >
                <Phone className="h-4 w-4 shrink-0 text-emerald-400" />
                <span className="font-mono">
                  {p.number}
                  {p.ext ? ` #${p.ext}` : ''}
                </span>
              </a>
            ))}

            {profile.emails.map((em, idx) => (
              <a
                key={idx}
                href={`mailto:${em}`}
                className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-zinc-100 hover:bg-white/10 truncate"
              >
                <Mail className="h-4 w-4 shrink-0 text-indigo-400" />
                <span className="truncate">{em}</span>
              </a>
            ))}

            {collectProfileSocialActions(profile).map((action, idx) =>
              action.copyAndLaunchWechat ? (
                <button
                  key={`soc-${idx}`}
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(action.displayValue);
                      setWechatCopied(action.displayValue);
                      window.setTimeout(() => setWechatCopied(null), 2400);
                    } catch {
                      // ignore
                    }
                    window.location.href = 'weixin://';
                  }}
                  className="flex w-full items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-left text-sm text-emerald-300 hover:bg-white/10 cursor-pointer"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Share2 className="h-4 w-4 shrink-0" />
                    <span className="font-semibold text-zinc-200">{action.label}</span>
                  </span>
                  <span className="flex items-center gap-1.5 truncate text-xs">
                    {wechatCopied === action.displayValue ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                        已複製並開啟微信
                      </>
                    ) : (
                      <>
                        <span className="truncate">{action.displayValue}</span>
                        <ExternalLink className="h-3.5 w-3.5 shrink-0 opacity-70" />
                      </>
                    )}
                  </span>
                </button>
              ) : action.href ? (
                <a
                  key={`soc-${idx}`}
                  href={action.href}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-indigo-300 hover:bg-white/10"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Share2 className="h-4 w-4 shrink-0" />
                    <span className="font-semibold text-zinc-200">{action.label}</span>
                  </span>
                  <span className="flex items-center gap-1.5 truncate text-xs">
                    <span className="truncate">{action.displayValue}</span>
                    <ExternalLink className="h-3.5 w-3.5 shrink-0 opacity-70" />
                  </span>
                </a>
              ) : null
            )}

            {profile.address && (
              <a
                href={getGoogleMapsUrl(profile.address)}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-zinc-200 hover:bg-white/10"
              >
                <MapPin className="h-4 w-4 shrink-0 text-sky-400" />
                <span>{profile.address}</span>
              </a>
            )}

            {profile.website && (
              <a
                href={normalizeWebsiteUrl(profile.website)}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-indigo-300 hover:bg-white/10 truncate"
              >
                <Globe className="h-4 w-4 shrink-0" />
                <span className="truncate">{profile.website}</span>
              </a>
            )}
          </div>

          <p className="mt-6 text-[11px] text-zinc-500">Powered by NCS鑫雲人脈系統 · 鑫動力整合行銷</p>
        </div>
      </div>
    </div>
  );
}
