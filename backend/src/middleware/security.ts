import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import type { NextFunction, Request, Response } from 'express';
import type { UserRole } from '../types/index.js';

export function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

// =============================================================================
// 1. 記憶體滑動視窗 API 速率限制器（防暴力破解、防爬蟲與防刷 AI 配額）
// =============================================================================
interface RateBucket {
  count: number;
  resetAt: number;
}

const rateBuckets = new Map<string, RateBucket>();

function pruneExpiredBuckets(now: number) {
  if (rateBuckets.size < 2000) return;
  for (const [k, v] of rateBuckets.entries()) {
    if (v.resetAt <= now) rateBuckets.delete(k);
  }
}

export function createRateLimiter(options: {
  keyPrefix: string;
  windowMs: number;
  max: number;
  message?: string;
}) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    pruneExpiredBuckets(now);

    const identity = req.authUser?.id || getClientIp(req);
    const key = `${options.keyPrefix}:${identity}`;
    const existing = rateBuckets.get(key);

    if (!existing || existing.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + options.windowMs });
      res.setHeader('RateLimit-Limit', String(options.max));
      res.setHeader('RateLimit-Remaining', String(Math.max(0, options.max - 1)));
      next();
      return;
    }

    if (existing.count >= options.max) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('RateLimit-Limit', String(options.max));
      res.setHeader('RateLimit-Remaining', '0');
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: options.message || `操作過於頻繁，請於 ${retryAfterSec} 秒後再試`,
        retry_after_seconds: retryAfterSec,
      });
      return;
    }

    existing.count += 1;
    res.setHeader('RateLimit-Limit', String(options.max));
    res.setHeader('RateLimit-Remaining', String(Math.max(0, options.max - existing.count)));
    next();
  };
}

// =============================================================================
// 2. 登入連續失敗雙維度鎖定（Email 5 次 / 單一 IP 15 次自動鎖定 15 分鐘防撞庫）
// =============================================================================
const MAX_LOGIN_FAILURES = 5;
const MAX_IP_LOGIN_FAILURES = 15;
const LOGIN_LOCK_MS = 15 * 60 * 1000;

interface LoginFailureState {
  failures: number;
  lockedUntil: number | null;
}

const loginFailures = new Map<string, LoginFailureState>();
const ipLoginFailures = new Map<string, LoginFailureState>();

function checkBucketLock(
  map: Map<string, LoginFailureState>,
  key: string
): { locked: boolean; retryAfterMinutes: number } {
  const state = map.get(key);
  if (!state || !state.lockedUntil) return { locked: false, retryAfterMinutes: 0 };
  const now = Date.now();
  if (state.lockedUntil <= now) {
    map.delete(key);
    return { locked: false, retryAfterMinutes: 0 };
  }
  return {
    locked: true,
    retryAfterMinutes: Math.max(1, Math.ceil((state.lockedUntil - now) / 60_000)),
  };
}

export function checkLoginLockout(
  email: string,
  ip?: string
): { locked: boolean; retryAfterMinutes: number } {
  const emailCheck = checkBucketLock(loginFailures, email.trim().toLowerCase());
  if (emailCheck.locked) return emailCheck;
  if (ip && ip !== 'unknown') {
    const ipCheck = checkBucketLock(ipLoginFailures, ip);
    if (ipCheck.locked) return ipCheck;
  }
  return { locked: false, retryAfterMinutes: 0 };
}

export function recordLoginFailure(
  email: string,
  ip?: string
): { locked: boolean; remaining: number } {
  const key = email.trim().toLowerCase();
  const cur = loginFailures.get(key) ?? { failures: 0, lockedUntil: null };
  cur.failures += 1;
  if (cur.failures >= MAX_LOGIN_FAILURES) {
    cur.lockedUntil = Date.now() + LOGIN_LOCK_MS;
    loginFailures.set(key, cur);
    return { locked: true, remaining: 0 };
  }
  loginFailures.set(key, cur);

  if (ip && ip !== 'unknown') {
    if (ipLoginFailures.size > 2000) ipLoginFailures.clear();
    const ipCur = ipLoginFailures.get(ip) ?? { failures: 0, lockedUntil: null };
    ipCur.failures += 1;
    if (ipCur.failures >= MAX_IP_LOGIN_FAILURES) {
      ipCur.lockedUntil = Date.now() + LOGIN_LOCK_MS;
      ipLoginFailures.set(ip, ipCur);
      return { locked: true, remaining: 0 };
    }
    ipLoginFailures.set(ip, ipCur);
  }

  return { locked: false, remaining: MAX_LOGIN_FAILURES - cur.failures };
}

export function clearLoginFailure(email: string, ip?: string): void {
  loginFailures.delete(email.trim().toLowerCase());
  if (ip && ip !== 'unknown') {
    ipLoginFailures.delete(ip);
  }
}

// =============================================================================
// 3. 一次性 60 秒短效下載憑證（徹底取代網址列 ?token= 長期憑證外洩風險）
// =============================================================================
const TICKET_TTL_MS = 60 * 1000;

interface DownloadTicketEntry {
  userId: string;
  role: UserRole;
  expiresAt: number;
}

const downloadTickets = new Map<string, DownloadTicketEntry>();

export function issueDownloadTicket(userId: string, role: UserRole): string {
  const now = Date.now();
  for (const [k, v] of downloadTickets.entries()) {
    if (v.expiresAt <= now) downloadTickets.delete(k);
  }
  const ticket = crypto.randomBytes(24).toString('base64url');
  downloadTickets.set(ticket, {
    userId,
    role,
    expiresAt: now + TICKET_TTL_MS,
  });
  return ticket;
}

export function consumeDownloadTicket(
  ticket: string | undefined | null
): { userId: string; role: UserRole } | null {
  if (!ticket) return null;
  const entry = downloadTickets.get(ticket);
  if (!entry) return null;
  downloadTickets.delete(ticket); // 用完即毀（One-Time Use）
  if (entry.expiresAt <= Date.now()) return null;
  return { userId: entry.userId, role: entry.role };
}

// =============================================================================
// 4. SSRF 防護：嚴格檢核外部 Webhook URL（禁私網 / 回環 / 雲端 Metadata）
// =============================================================================
function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true; // AWS / GCP / Render Metadata link-local
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a >= 224) return true; // Multicast & Reserved
  return false;
}

function isPrivateOrReservedIp(ip: string): boolean {
  const clean = ip.replace(/^::ffff:/i, '');
  const version = net.isIP(clean);
  if (version === 4) return isPrivateOrReservedIpv4(clean);
  if (version === 6) {
    const lower = clean.toLowerCase();
    return (
      lower === '::' ||
      lower === '::1' ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('fe80') ||
      lower.startsWith('ff')
    );
  }
  return true;
}

export async function assertSafeWebhookUrl(
  rawUrl: string,
  options: { skipDnsLookup?: boolean } = {}
): Promise<string> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Webhook 網址格式無效');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('基於資安規範，Webhook 僅允許使用加密的 https:// 網址');
  }

  if (parsed.username || parsed.password) {
    throw new Error('Webhook 網址不得內含帳號密碼');
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    throw new Error('基於防 SSRF 資安規範，禁止設定本機或內網 Webhook 位址');
  }

  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error('基於防 SSRF 資安規範，禁止指向私有或保留 IP 位址');
    }
    return parsed.toString();
  }

  if (!options.skipDnsLookup) {
    let records: Array<{ address: string }>;
    try {
      records = await dns.lookup(host, { all: true });
    } catch {
      throw new Error('無法解析 Webhook 網域，請確認網址正確且可公開連線');
    }
    if (records.length === 0 || records.some((r) => isPrivateOrReservedIp(r.address))) {
      throw new Error('Webhook 目標網域解析至內部網路位址，已基於資安原則攔截');
    }
  }

  return parsed.toString();
}
