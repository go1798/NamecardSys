const DEFAULT_OFFICIAL_HOSTS = ['go1798.github.io'];
const OFFICIAL_URL = 'https://go1798.github.io/NamecardSys/';

function isLocalOrLanHost(host: string): boolean {
  const h = host.toLowerCase();
  if (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '::1' ||
    h === '[::1]' ||
    h.endsWith('.local')
  ) {
    return true;
  }
  if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
  if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
  return false;
}

function getAllowedHosts(): string[] {
  const extraRaw = (import.meta.env.VITE_ALLOWED_HOSTS as string | undefined) || '';
  const extra = extraRaw
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return [...DEFAULT_OFFICIAL_HOSTS, ...extra];
}

/**
 * 正式網域白名單與防 iframe 嵌框檢核（防鏡像盜站／反代釣魚；本機與區網開發環境自動豁免）
 */
export function checkAntiCloneHost(): {
  blocked: boolean;
  reason: 'clone_domain' | 'iframe_embed' | null;
  officialUrl: string;
} {
  if (typeof window === 'undefined') {
    return { blocked: false, reason: null, officialUrl: OFFICIAL_URL };
  }

  // 防未授權 iframe 嵌框（Clickjacking / 殼站盜連）
  if (import.meta.env.PROD && window.self !== window.top) {
    try {
      window.top!.location.href = window.self.location.href;
    } catch {
      return { blocked: true, reason: 'iframe_embed', officialUrl: OFFICIAL_URL };
    }
  }

  if (!import.meta.env.PROD) {
    return { blocked: false, reason: null, officialUrl: OFFICIAL_URL };
  }

  const host = window.location.hostname.toLowerCase();
  if (!host || isLocalOrLanHost(host)) {
    return { blocked: false, reason: null, officialUrl: OFFICIAL_URL };
  }

  const allowed = getAllowedHosts();
  const matched = allowed.some((a) => host === a || host.endsWith(`.${a}`));
  if (!matched) {
    return { blocked: true, reason: 'clone_domain', officialUrl: OFFICIAL_URL };
  }

  return { blocked: false, reason: null, officialUrl: OFFICIAL_URL };
}
