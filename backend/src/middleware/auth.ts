import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';
import type { UserRole, UserSummary } from '../types/index.js';
import { userService } from '../services/user.service.js';
import { consumeDownloadTicket } from './security.js';

// 30 秒記憶體用戶與 Token 版本快取：避免每次並發請求都重複跨區查詢 Neon users 表（每請求省 150~200ms）
const USER_CACHE_TTL_MS = 30 * 1000;
const authSnapshotCache = new Map<
  string,
  { user: UserSummary; tokenVersion: number; expiresAt: number }
>();

export function invalidateAuthUserCache(userId?: string): void {
  if (userId) authSnapshotCache.delete(userId);
  else authSnapshotCache.clear();
}

export async function getCachedAuthSnapshot(
  userId: string
): Promise<{ user: UserSummary; tokenVersion: number } | null> {
  const now = Date.now();
  const hit = authSnapshotCache.get(userId);
  if (hit && hit.expiresAt > now) {
    return { user: hit.user, tokenVersion: hit.tokenVersion };
  }
  const snap = await userService.findAuthSnapshotById(userId);
  if (snap) {
    if (authSnapshotCache.size > 500) authSnapshotCache.clear();
    authSnapshotCache.set(userId, { ...snap, expiresAt: now + USER_CACHE_TTL_MS });
  } else {
    authSnapshotCache.delete(userId);
  }
  return snap;
}

export async function getCachedActiveUser(userId: string): Promise<UserSummary | null> {
  const snap = await getCachedAuthSnapshot(userId);
  return snap?.user ?? null;
}

export interface AuthTokenPayload {
  userId: string;
  role: UserRole;
  exp: number;
  v: 3;
  tv?: number;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: {
        id: string;
        role: UserRole;
        email: string;
        allowBatchExport: boolean;
      };
    }
  }
}

const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 天有效

let warnedWeakSecret = false;

function getSigningSecret(): string {
  if (env.NODE_ENV === 'production' && !env.JWT_SECRET && !warnedWeakSecret) {
    warnedWeakSecret = true;
    console.warn(
      '[Security] 正式環境尚未設定獨立 JWT_SECRET，強烈建議於 Render Environment 補上 32 字元以上隨機金鑰！'
    );
  }
  const seed = env.JWT_SECRET || env.DATABASE_URL || 'namecardsys-local-fallback-secret';
  return crypto.createHash('sha256').update(`namecardsys-v3:${seed}`).digest('hex');
}

export function issueUserToken(userId: string, role: UserRole, tokenVersion = 1): string {
  const payloadObj: AuthTokenPayload = {
    userId,
    role,
    exp: Date.now() + TOKEN_TTL_MS,
    v: 3,
    tv: tokenVersion,
  };
  const payload = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function parseUserToken(token: string | undefined | null): AuthTokenPayload | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;

  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const decoded = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf-8')
    ) as Partial<AuthTokenPayload>;
    if (
      decoded.v === 3 &&
      typeof decoded.userId === 'string' &&
      (decoded.role === 'admin' || decoded.role === 'member') &&
      typeof decoded.exp === 'number' &&
      decoded.exp > Date.now() &&
      (decoded.tv === undefined || (typeof decoded.tv === 'number' && decoded.tv >= 1))
    ) {
      return decoded as AuthTokenPayload;
    }
    return null;
  } catch {
    return null;
  }
}

export function isTokenVersionValid(parsed: AuthTokenPayload, currentVersion: number): boolean {
  const tokenVer = parsed.tv ?? 1;
  return tokenVer === currentVersion;
}

/**
 * 僅接受 Authorization Bearer 標頭，全面拔除高風險網址列 ?token= 傳參
 * （下載一律改走 60 秒一次性 ?ticket= 憑證）
 */
export function extractTokenFromRequest(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) return authHeader.slice(7).trim();
  return null;
}

/**
 * 多用戶存取驗證中介軟體：
 * 支援 Authorization Bearer Token（含 token_version 即時撤銷檢核）或 60 秒一次性下載憑證（?ticket=）
 */
export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    let resolvedUserId: string | null = null;
    let parsedBearer: AuthTokenPayload | null = null;

    // 1. 優先檢驗一次性短效下載憑證（?ticket=）
    const rawTicket = typeof req.query.ticket === 'string' ? req.query.ticket.trim() : '';
    if (rawTicket) {
      const ticketData = consumeDownloadTicket(rawTicket);
      if (ticketData) {
        resolvedUserId = ticketData.userId;
      }
    }

    // 2. 標準 Bearer Token 驗證
    if (!resolvedUserId) {
      const token = extractTokenFromRequest(req);
      const parsed = parseUserToken(token);
      if (parsed) {
        resolvedUserId = parsed.userId;
        parsedBearer = parsed;
      }
    }

    if (!resolvedUserId) {
      res.status(401).json({
        error: '請先登入帳號後再操作',
        auth_required: true,
      });
      return;
    }

    const snap = await getCachedAuthSnapshot(resolvedUserId);
    if (!snap || !snap.user.is_active) {
      res.status(401).json({
        error: '此帳號不存在或已被管理員停用',
        auth_required: true,
      });
      return;
    }

    if (parsedBearer && !isTokenVersionValid(parsedBearer, snap.tokenVersion)) {
      res.status(401).json({
        error: '登入憑證已變更或從其他裝置登出，請重新登入',
        auth_required: true,
      });
      return;
    }

    req.authUser = {
      id: snap.user.id,
      role: snap.user.role,
      email: snap.user.email,
      allowBatchExport: snap.user.role === 'admin' ? true : snap.user.allow_batch_export,
    };
    next();
  } catch (err) {
    next(err);
  }
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (req.authUser?.role !== 'admin') {
    res.status(403).json({ error: '此操作僅限系統管理員使用' });
    return;
  }
  next();
}
