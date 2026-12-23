import type { NextFunction, Request, Response } from 'express';
import { apiKeyService, type AuthenticatedApiKey } from '../services/apiKey.service.js';

declare global {
  namespace Express {
    interface Request {
      assistantAuth?: AuthenticatedApiKey;
    }
  }
}

export function extractAssistantApiKey(req: Request): string | null {
  const xKey = req.headers['x-api-key'];
  if (typeof xKey === 'string' && xKey.trim()) {
    return xKey.trim();
  }
  const auth = req.headers.authorization;
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  return null;
}

/**
 * AI 助理專用唯讀 API Key 驗證中介層：
 * - 嚴格只接受 `ncs_ro_` 唯讀金鑰，絕不接受一般登入密碼或管理員 Token
 * - 嚴格鎖定 HTTP GET / HEAD，防止任何寫入或刪除操作
 * - 自動隔離至該金鑰所屬單一用戶（user_id）
 */
export async function requireAssistantReadOnly(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.status(403).json({ error: '此助理金鑰僅具備唯讀查詢權限' });
    return;
  }

  const rawKey = extractAssistantApiKey(req);
  if (!rawKey) {
    res.status(401).json({ error: '缺少唯讀助理金鑰（請於 Header 傳入 Authorization: Bearer ncs_ro_... 或 X-API-Key）' });
    return;
  }

  try {
    const auth = await apiKeyService.authenticateRawKey(rawKey);
    if (!auth) {
      res.status(401).json({ error: '助理金鑰無效、已撤銷或帳號已停用' });
      return;
    }

    req.assistantAuth = auth;
    // 供共用 rate limiter 以金鑰粒度限流
    req.authUser = {
      id: `apikey:${auth.keyId}`,
      role: 'member',
      email: auth.userEmail,
      allowBatchExport: false,
    };
    next();
  } catch (err) {
    next(err);
  }
}
