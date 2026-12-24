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

/**
 * 將個人數位名片渲染為高質感 1080×1380 PNG 圖卡，方便直接發送至 LINE 群組或 AirDrop
 */
export async function generateProfileCardPngBlob(profile: MyProfile): Promise<Blob> {
  const W = 1080;
  const H = 1380;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  const theme = PROFILE_THEMES[profile.theme_preset] ?? PROFILE_THEMES.violet;

  // 外框卡片背景
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, W, H);

  // 上方卡頭背景（支援自訂背景圖 / 自訂純色 / 預設漸層斜紋）
  const headerH = 440;
  const accentColor = profile.custom_bg_color || theme.from;
  if (profile.custom_bg_image_url) {
    await new Promise<void>((resolve) => {
      const bgImg = new Image();
      bgImg.crossOrigin = 'anonymous';
      bgImg.onload = () => {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, W, headerH);
        ctx.clip();
        const scale = Math.max(W / bgImg.width, headerH / bgImg.height);
        const dw = bgImg.width * scale;
        const dh = bgImg.height * scale;
        ctx.drawImage(bgImg, (W - dw) / 2, (headerH - dh) / 2, dw, dh);
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.fillRect(0, 0, W, headerH);
        ctx.restore();
        resolve();
      };
      bgImg.onerror = () => {
        ctx.fillStyle = accentColor;
        ctx.fillRect(0, 0, W, headerH);
        resolve();
      };
      bgImg.src = profile.custom_bg_image_url!;
    });
  } else if (profile.custom_bg_color) {
    ctx.fillStyle = profile.custom_bg_color;
    ctx.fillRect(0, 0, W, headerH);
  } else {
    const grad = ctx.createLinearGradient(0, 0, W, headerH);
    grad.addColorStop(0, theme.from);
    grad.addColorStop(1, theme.to);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, headerH);

    // 斜紋幾何裝飾
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, headerH);
    ctx.clip();
    ctx.fillStyle = theme.stripe;
    for (let x = -300; x < W + 400; x += 150) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 70, 0);
      ctx.lineTo(x - 120, headerH);
      ctx.lineTo(x - 190, headerH);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // 圓形大頭照（居中跨界）
  const avatarR = 138;
  const avatarCX = W / 2;
  const avatarCY = headerH;

  ctx.save();
  ctx.beginPath();
  ctx.arc(avatarCX, avatarCY, avatarR + 10, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();

  if (profile.avatar_url) {
    await new Promise<void>((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        ctx.save();
        ctx.beginPath();
        ctx.arc(avatarCX, avatarCY, avatarR, 0, Math.PI * 2);
        ctx.clip();
        const scale = Math.max((avatarR * 2) / img.width, (avatarR * 2) / img.height);
        const dw = img.width * scale;
        const dh = img.height * scale;
        ctx.drawImage(img, avatarCX - dw / 2, avatarCY - dh / 2, dw, dh);
        ctx.restore();
        resolve();
      };
      img.onerror = () => resolve();
      img.src = profile.avatar_url!;
    });
  } else {
    ctx.save();
    ctx.beginPath();
    ctx.arc(avatarCX, avatarCY, avatarR, 0, Math.PI * 2);
    ctx.fillStyle = theme.from;
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 96px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(profile.full_name.slice(0, 1) || '名', avatarCX, avatarCY + 6);
    ctx.restore();
  }

  // 姓名、職稱、公司
  ctx.textAlign = 'center';
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 68px system-ui, -apple-system, sans-serif';
  ctx.fillText(profile.full_name, W / 2, headerH + 230);

  let cursorY = headerH + 295;
  if (profile.english_name) {
    ctx.fillStyle = '#64748b';
    ctx.font = '500 34px system-ui, -apple-system, sans-serif';
    ctx.fillText(profile.english_name, W / 2, cursorY);
    cursorY += 56;
  }

  if (profile.title) {
    ctx.fillStyle = theme.from;
    ctx.font = '600 40px system-ui, -apple-system, sans-serif';
    ctx.fillText(profile.title, W / 2, cursorY);
    cursorY += 62;
  }

  if (profile.company_name) {
    ctx.fillStyle = '#334155';
    ctx.font = '600 38px system-ui, -apple-system, sans-serif';
    ctx.fillText(profile.company_name, W / 2, cursorY);
    cursorY += 56;
  }

  // 分隔線
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(120, cursorY + 18);
  ctx.lineTo(W - 120, cursorY + 18);
  ctx.stroke();

  // 聯絡資訊列表
  let infoY = cursorY + 84;
  ctx.textAlign = 'left';
  ctx.font = '500 32px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#1e293b';

  const infoLines: string[] = [];
  for (const p of profile.phones.slice(0, 2)) {
    infoLines.push(`📞  ${p.number}${p.ext ? ` #${p.ext}` : ''}`);
  }
  if (profile.emails[0]) infoLines.push(`✉️  ${profile.emails[0]}`);
  if (profile.social_links?.line) infoLines.push(`💬  LINE: ${profile.social_links.line}`);
  if (profile.company_tax_id) infoLines.push(`🏢  統一編號：${profile.company_tax_id}`);
  if (profile.address) infoLines.push(`📍  ${profile.address}`);
  if (profile.website) infoLines.push(`🌐  ${profile.website}`);

  for (const line of infoLines.slice(0, 6)) {
    ctx.fillText(line.slice(0, 44), 120, infoY);
    infoY += 58;
  }

  // 底部浮水印
  ctx.textAlign = 'center';
  ctx.fillStyle = '#94a3b8';
  ctx.font = '500 24px system-ui, -apple-system, sans-serif';
  ctx.fillText('NCS鑫雲人脈系統 · 數位名片', W / 2, H - 46);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('無法產出 PNG 圖卡'))),
      'image/png'
    );
  });
}
