import type { CSSProperties } from 'react';
import type { MyProfile, ProfileThemePreset } from '../types';
import { triggerBlobDownload } from './vcardClient';

export const PROFILE_THEMES: Record<
  ProfileThemePreset,
  {
    label: string;
    from: string;
    to: string;
    stripe: string;
    badge: string;
  }
> = {
  violet: {
    label: '尊爵紫',
    from: '#7C3AED',
    to: '#9333EA',
    stripe: 'rgba(255,255,255,0.12)',
    badge: 'bg-purple-500',
  },
  obsidian: {
    label: '極致黑金',
    from: '#18181B',
    to: '#27272A',
    stripe: 'rgba(250,204,21,0.12)',
    badge: 'bg-zinc-800',
  },
  ocean: {
    label: '商務深藍',
    from: '#1D4ED8',
    to: '#0284C7',
    stripe: 'rgba(255,255,255,0.12)',
    badge: 'bg-blue-600',
  },
  emerald: {
    label: '翡翠綠',
    from: '#059669',
    to: '#0D9488',
    stripe: 'rgba(255,255,255,0.12)',
    badge: 'bg-emerald-600',
  },
  gold: {
    label: '香檳金',
    from: '#B45309',
    to: '#D97706',
    stripe: 'rgba(255,255,255,0.14)',
    badge: 'bg-amber-600',
  },
  crimson: {
    label: '酒紅菁英',
    from: '#BE123C',
    to: '#9F1239',
    stripe: 'rgba(255,255,255,0.12)',
    badge: 'bg-rose-700',
  },
};

export const SOLID_COLOR_PRESETS = [
  { hex: '#1E293B', label: '深岩灰' },
  { hex: '#0F172A', label: '午夜藍' },
  { hex: '#1E3A8A', label: '皇家藍' },
  { hex: '#115E59', label: '深松綠' },
  { hex: '#4C1D95', label: '暮光紫' },
  { hex: '#881337', label: '勃根地' },
  { hex: '#78350F', label: '焦糖棕' },
  { hex: '#3F3F46', label: '石墨灰' },
] as const;

export function getProfileHeaderBackground(
  profile: Pick<MyProfile, 'theme_preset' | 'custom_bg_color' | 'custom_bg_image_url'>
): {
  style: CSSProperties;
  isCustomImage: boolean;
  accentColor: string;
} {
  const theme = PROFILE_THEMES[profile.theme_preset] ?? PROFILE_THEMES.violet;
  if (profile.custom_bg_image_url) {
    return {
      style: {
        backgroundImage: `linear-gradient(180deg, rgba(0,0,0,0.22), rgba(0,0,0,0.35)), url(${profile.custom_bg_image_url})`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      },
      isCustomImage: true,
      accentColor: profile.custom_bg_color || theme.from,
    };
  }
  if (profile.custom_bg_color) {
    return {
      style: { backgroundColor: profile.custom_bg_color },
      isCustomImage: false,
      accentColor: profile.custom_bg_color,
    };
  }
  return {
    style: { background: `linear-gradient(135deg, ${theme.from}, ${theme.to})` },
    isCustomImage: false,
    accentColor: theme.from,
  };
}

function escapeVCard(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

/**
 * 產生個人數位名片 vCard 3.0（供離線掃描直存通訊錄 QR 與 .vcf 分享檔使用）
 */
export function buildProfileVCard(profile: MyProfile, compactForQr = false): string {
  const lines = ['BEGIN:VCARD', 'VERSION:3.0'];
  lines.push(`FN:${escapeVCard(profile.full_name)}`);

  if (/^[\u4e00-\u9fff]{2,4}$/.test(profile.full_name.trim())) {
    const t = profile.full_name.trim();
    lines.push(`N:${escapeVCard(t.slice(0, 1))};${escapeVCard(t.slice(1))};;;`);
  } else {
    lines.push(`N:${escapeVCard(profile.full_name)};;;;`);
  }

  if (profile.company_name) {
    lines.push(`ORG:${escapeVCard(profile.company_name)}`);
  }
  if (profile.title) {
    lines.push(`TITLE:${escapeVCard(profile.title)}`);
  }
  for (const p of profile.phones.slice(0, compactForQr ? 2 : 5)) {
    const type = p.type === 'mobile' ? 'CELL' : 'WORK';
    lines.push(`TEL;TYPE=${type}:${p.ext ? `${p.number},${p.ext}` : p.number}`);
  }
  for (const em of profile.emails.slice(0, compactForQr ? 1 : 3)) {
    lines.push(`EMAIL:${escapeVCard(em)}`);
  }
  if (profile.website) {
    lines.push(`URL:${profile.website}`);
  }
  if (!compactForQr && profile.address) {
    lines.push(`ADR;TYPE=WORK:;;${escapeVCard(profile.address)};;;;`);
  }
  const notes: string[] = [];
  if (profile.social_links?.line) notes.push(`LINE: ${profile.social_links.line}`);
  if (profile.company_tax_id) notes.push(`統編: ${profile.company_tax_id}`);
  if (!compactForQr && profile.bio) notes.push(profile.bio);
  if (notes.length > 0) {
    lines.push(`NOTE:${escapeVCard(notes.join('\n'))}`);
  }
  lines.push('END:VCARD');
  return lines.join('\r\n');
}

export function downloadProfileVcf(profile: MyProfile): void {
  const vcf = buildProfileVCard(profile, false) + '\r\n';
  const blob = new Blob([vcf], { type: 'text/vcard;charset=utf-8' });
  triggerBlobDownload(blob, `${profile.full_name}-${profile.identity_label}.vcf`);
}

export function getPublicProfileUrl(slug: string): string {
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}#/p/${encodeURIComponent(slug)}`;
}
