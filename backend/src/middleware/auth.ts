import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';
import type { UserRole, UserSummary } from '../types/index.js';
import { userService } from '../services/user.service.js';
import { consumeDownloadTicket } from './security.js';

// 30 秒記憶體用戶快取：避免每次並發請求都重複跨區查詢 Neon users 表（每請求省 150~200ms）
const USER_CACHE_TTL_MS = 30 * 1000;
const authUserCache = new Map<string, { user: UserSummary; expiresAt: number }>();

export function invalidateAuthUserCache(userId?: string): void {
  if (userId) authUserCache.delete(userId);
  else authUserCache.clear();
}

export async function getCachedActiveUser(userId: string): Promise<UserSummary | null> {
  const now = Date.now();
  const hit = authUserCache.get(userId);
  if (hit && hit.expiresAt > now) {
    return hit.user;
  }
  const user = await userService.findById(userId);
  if (user) {
    if (authUserCache.size > 500) authUserCache.clear();
    authUserCache.set(userId, { user, expiresAt: now + USER_CACHE_TTL_MS });
  } else {
    authUserCache.delete(userId);
  }
  return user;
}

export interface AuthTokenPayload {
  userId: string;
  role: UserRole;
  exp: number;
  v: 3;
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

function getSigningSecret(): string {
  const seed =
    env.JWT_SECRET ||
    env.ACCESS_PASSCODE ||
    env.DATABASE_URL ||
    'namecardsys-local-fallback-secret';
  return crypto.createHash('sha256').update(`namecardsys-v3:${seed}`).digest('hex');
}

export function issueUserToken(userId: string, role: UserRole): string {
  const payloadObj: AuthTokenPayload = {
    userId,
    role,
    exp: Date.now() + TOKEN_TTL_MS,
    v: 3,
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
      decoded.exp > Date.now()
    ) {
      return decoded as AuthTokenPayload;
    }
    return null;
  } catch {
    return null;
  }
}

export function extractTokenFromRequest(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) return authHeader.slice(7).trim();
  // 相容舊版網址參數（新版前端下載全面改走一次性 60 秒 ?ticket=）
  if (typeof req.query.token === 'string' && req.query.token.trim()) return req.query.token.trim();
  return null;
}

/**
 * 多用戶存取驗證中介軟體：
 * 支援 Authorization Bearer Token 或 60 秒一次性下載憑證（?ticket=），確認帳號存在且未停用
 */
export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    let resolvedUserId: string | null = null;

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
      }
    }

    if (!resolvedUserId) {
      res.status(401).json({
        error: '請先登入帳號後再操作',
        auth_required: true,
      });
      return;
    }

    const user = await getCachedActiveUser(resolvedUserId);
    if (!user || !user.is_active) {
      res.status(401).json({
        error: '此帳號不存在或已被管理員停用',
        auth_required: true,
      });
      return;
    }

    req.authUser = {
      id: user.id,
      role: user.role,
      email: user.email,
      allowBatchExport: user.role === 'admin' ? true : user.allow_batch_export,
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
