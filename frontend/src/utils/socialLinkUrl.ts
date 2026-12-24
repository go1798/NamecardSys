import { normalizeWebsiteUrl } from './format';

export interface ResolvedSocialAction {
  platform: string;
  label: string;
  displayValue: string;
  href: string | null;
  /** WeChat 不支援網頁直加個人帳號，點擊時改為「複製 ID ＋ 嘗試喚起 weixin://」 */
  copyAndLaunchWechat?: boolean;
}

const PLATFORM_LABELS: Record<string, string> = {
  line: 'LINE',
  wechat: 'WeChat',
  whatsapp: 'WhatsApp',
  telegram: 'Telegram',
  instagram: 'Instagram',
  facebook: 'Facebook',
  linkedin: 'LinkedIn',
  threads: 'Threads',
  youtube: 'YouTube',
  tiktok: 'TikTok',
  zoom: 'Zoom',
  google_meet: 'Google Meet',
  teams: 'Teams',
  calendly: 'Calendly',
  website: '網站',
  custom: '連結',
};

function stripLeadingAt(val: string): string {
  return val.trim().replace(/^@+/, '');
}

function isAlreadyUrl(val: string): boolean {
  return /^https?:\/\//i.test(val) || /^[a-z0-9-]+\.[a-z]{2,}(\/|$)/i.test(val);
}

/**
 * 將使用者輸入的社群 ID、@handle、手機號碼或網址，智慧轉為可直接點擊呼叫的 App / 網頁連結。
 */
export function resolveSocialLinkUrl(
  platform: string,
  rawValue: string,
  customLabel?: string | null
): ResolvedSocialAction {
  const key = platform.trim().toLowerCase();
  const val = rawValue.trim();
  const label = customLabel?.trim() || PLATFORM_LABELS[key] || platform;

  if (!val) {
    return { platform: key, label, displayValue: '', href: null };
  }

  // 若使用者已直接貼上完整網址（含各平台縮網址），直接標準化為 https:// 開啟
  if (isAlreadyUrl(val)) {
    return {
      platform: key,
      label,
      displayValue: val,
      href: normalizeWebsiteUrl(val),
    };
  }

  switch (key) {
    case 'line': {
      // 官方帳號以 @ 開頭 → line.me/R/ti/p/@id；個人 ID → line.me/ti/p/~id
      const href = val.startsWith('@')
        ? `https://line.me/R/ti/p/${encodeURIComponent(val)}`
        : `https://line.me/ti/p/~${encodeURIComponent(val.replace(/^~/, ''))}`;
      return { platform: key, label, displayValue: val, href };
    }

    case 'whatsapp': {
      let digits = val.replace(/\D/g, '');
      // 台灣 09xx 手機號自動補 886 國碼
      if (digits.startsWith('09') && digits.length === 10) {
        digits = `886${digits.slice(1)}`;
      }
      return {
        platform: key,
        label,
        displayValue: val,
        href: digits ? `https://wa.me/${digits}` : null,
      };
    }

    case 'wechat': {
      return {
        platform: key,
        label,
        displayValue: val,
        href: 'weixin://',
        copyAndLaunchWechat: true,
      };
    }

    case 'telegram': {
      const handle = stripLeadingAt(val);
      return {
        platform: key,
        label,
        displayValue: val,
        href: handle ? `https://t.me/${encodeURIComponent(handle)}` : null,
      };
    }

    case 'instagram': {
      const handle = stripLeadingAt(val);
      return {
        platform: key,
        label,
        displayValue: val,
        href: handle ? `https://www.instagram.com/${encodeURIComponent(handle)}` : null,
      };
    }

    case 'facebook': {
      const handle = stripLeadingAt(val);
      return {
        platform: key,
        label,
        displayValue: val,
        href: handle ? `https://www.facebook.com/${encodeURIComponent(handle)}` : null,
      };
    }

    case 'threads': {
      const handle = stripLeadingAt(val);
      return {
        platform: key,
        label,
        displayValue: val,
        href: handle ? `https://www.threads.net/@${encodeURIComponent(handle)}` : null,
      };
    }

    case 'linkedin': {
      const handle = stripLeadingAt(val).replace(/^in\//i, '');
      return {
        platform: key,
        label,
        displayValue: val,
        href: handle ? `https://www.linkedin.com/in/${encodeURIComponent(handle)}` : null,
      };
    }

    case 'youtube': {
      const clean = val.startsWith('@') ? val : `@${val}`;
      return {
        platform: key,
        label,
        displayValue: val,
        href: `https://www.youtube.com/${encodeURIComponent(clean)}`,
      };
    }

    case 'tiktok': {
      const handle = stripLeadingAt(val);
      return {
        platform: key,
        label,
        displayValue: val,
        href: handle ? `https://www.tiktok.com/@${encodeURIComponent(handle)}` : null,
      };
    }

    case 'zoom': {
      const digits = val.replace(/\D/g, '');
      return {
        platform: key,
        label,
        displayValue: val,
        href: digits.length >= 9 ? `https://zoom.us/j/${digits}` : normalizeWebsiteUrl(val),
      };
    }

    case 'google_meet': {
      return {
        platform: key,
        label,
        displayValue: val,
        href: `https://meet.google.com/${encodeURIComponent(val)}`,
      };
    }

    case 'calendly': {
      const handle = stripLeadingAt(val);
      return {
        platform: key,
        label,
        displayValue: val,
        href: `https://calendly.com/${encodeURIComponent(handle)}`,
      };
    }

    case 'teams': {
      if (val.includes('@')) {
        return {
          platform: key,
          label,
          displayValue: val,
          href: `https://teams.microsoft.com/l/chat/0/0?users=${encodeURIComponent(val)}`,
        };
      }
      return {
        platform: key,
        label,
        displayValue: val,
        href: normalizeWebsiteUrl(val),
      };
    }

    default: {
      return {
        platform: key,
        label,
        displayValue: val,
        href: normalizeWebsiteUrl(val),
      };
    }
  }
}

/**
 * 合併 Profile 的 social_links 與 extra_links（去除同平台同值的重複項），回傳統一的可點擊行動清單。
 */
export function collectProfileSocialActions(profile: {
  social_links?: {
    line?: string | null;
    wechat?: string | null;
    whatsapp?: string | null;
    linkedin?: string | null;
    facebook?: string | null;
    instagram?: string | null;
  };
  extra_links?: Array<{ platform: string; label?: string | null; value: string }>;
}): ResolvedSocialAction[] {
  const result: ResolvedSocialAction[] = [];
  const seen = new Set<string>();

  const pushItem = (platform: string, value: string | null | undefined, label?: string | null) => {
    const clean = value?.trim();
    if (!clean) return;
    const dedupeKey = `${platform.toLowerCase()}::${clean.toLowerCase()}`;
    if (seen.has(dedupeKey)) return;
    seen.add(dedupeKey);
    result.push(resolveSocialLinkUrl(platform, clean, label));
  };

  for (const item of profile.extra_links ?? []) {
    pushItem(item.platform, item.value, item.label);
  }

  const sl = profile.social_links;
  if (sl) {
    pushItem('line', sl.line);
    pushItem('wechat', sl.wechat);
    pushItem('whatsapp', sl.whatsapp);
    pushItem('instagram', sl.instagram);
    pushItem('facebook', sl.facebook);
    pushItem('linkedin', sl.linkedin);
  }

  return result;
}
