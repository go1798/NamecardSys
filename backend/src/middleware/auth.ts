import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';

const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 天有效

export function isAuthEnabled(): boolean {
  return Boolean(env.ACCESS_PASSCODE && env.ACCESS_PASSCODE.trim().length > 0);
}

function getSigningSecret(): string {
  return crypto
    .createHash('sha256')
    .update(`namecardsys-v2:${env.ACCESS_PASSCODE.trim()}`)
    .digest('hex');
}

export function verifyPasscode(candidate: string): boolean {
  if (!isAuthEnabled()) return true;
  const expected = Buffer.from(env.ACCESS_PASSCODE.trim(), 'utf-8');
  const actual = Buffer.from(candidate.trim(), 'utf-8');
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export function issueAuthToken(): string {
  const exp = Date.now() + TOKEN_TTL_MS;
  const payload = Buffer.from(JSON.stringify({ exp, v: 2 })).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyAuthToken(token: string | undefined | null): boolean {
  if (!isAuthEnabled()) return true;
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;

  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return false;
  }

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as {
      exp?: number;
    };
    return typeof decoded.exp === 'number' && decoded.exp > Date.now();
  } catch {
    return false;
  }
}

/**
 * 個人存取密碼鎖中介軟體：
 * - 若未設定 ACCESS_PASSCODE 環境變數則直接放行
 * - 支援 Authorization: Bearer <token> 或 ?token=<token>（供檔案匯出下載用）
 */
export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (!isAuthEnabled()) {
    next();
    return;
  }

  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  const queryToken = typeof req.query.token === 'string' ? req.query.token : null;

  if (verifyAuthToken(bearerToken || queryToken)) {
    next();
    return;
  }

  res.status(401).json({
    error: '需要輸入個人存取密碼才能操作',
    auth_required: true,
  });
}
