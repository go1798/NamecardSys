import crypto from 'node:crypto';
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
      next();
      return;
    }

    if (existing.count >= options.max) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error:
          options.message ||
          `操作過於頻繁，請於 ${retryAfterSec} 秒後再試`,
        retry_after_seconds: retryAfterSec,
      });
      return;
    }

    existing.count += 1;
    next();
  };
}

// =============================================================================
// 2. 登入連續失敗鎖定機制（連續錯誤 5 次自動鎖定 15 分鐘）
// =============================================================================
const MAX_LOGIN_FAILURES = 5;
const LOGIN_LOCK_MS = 15 * 60 * 1000;

interface LoginFailureState {
  failures: number;
  lockedUntil: number | null;
}

const loginFailures = new Map<string, LoginFailureState>();

export function checkLoginLockout(email: string): { locked: boolean; retryAfterMinutes: number } {
  const key = email.trim().toLowerCase();
  const state = loginFailures.get(key);
  if (!state || !state.lockedUntil) return { locked: false, retryAfterMinutes: 0 };
  const now = Date.now();
  if (state.lockedUntil <= now) {
    loginFailures.delete(key);
    return { locked: false, retryAfterMinutes: 0 };
  }
  return {
    locked: true,
    retryAfterMinutes: Math.max(1, Math.ceil((state.lockedUntil - now) / 60_000)),
  };
}

export function recordLoginFailure(email: string): { locked: boolean; remaining: number } {
  const key = email.trim().toLowerCase();
  const cur = loginFailures.get(key) ?? { failures: 0, lockedUntil: null };
  cur.failures += 1;
  if (cur.failures >= MAX_LOGIN_FAILURES) {
    cur.lockedUntil = Date.now() + LOGIN_LOCK_MS;
    loginFailures.set(key, cur);
    return { locked: true, remaining: 0 };
  }
  loginFailures.set(key, cur);
  return { locked: false, remaining: MAX_LOGIN_FAILURES - cur.failures };
}

export function clearLoginFailure(email: string): void {
  loginFailures.delete(email.trim().toLowerCase());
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
