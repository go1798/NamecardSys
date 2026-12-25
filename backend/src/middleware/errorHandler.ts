import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { ZodError } from 'zod';
import { env } from '../config/env.js';

export class HttpError extends Error {
  public readonly statusCode: number;
  public readonly details?: unknown;

  constructor(statusCode: number, message: string, details?: unknown) {
    super(message);
    this.statusCode = statusCode;
    this.details = details;
  }
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (res.headersSent) {
    console.error('[Stream Error After Headers Sent]', err);
    if (!res.writableEnded) {
      res.end();
    }
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: '輸入資料驗證失敗',
      details: err.issues.map((i) => ({
        path: i.path.join('.'),
        message: i.message,
      })),
    });
    return;
  }

  if (err instanceof multer.MulterError) {
    res.status(400).json({
      error: err.code === 'LIMIT_FILE_SIZE' ? '圖檔大小超過 15MB 上限' : `檔案上傳錯誤：${err.message}`,
    });
    return;
  }

  if (err instanceof HttpError) {
    res.status(err.statusCode).json({
      error: err.message,
      ...(err.details ? { details: err.details } : {}),
    });
    return;
  }

  // PostgreSQL 常見錯誤代碼處理
  if (err && typeof err === 'object' && 'code' in err) {
    const pgCode = String((err as { code?: unknown }).code);
    if (pgCode === '23505') {
      res.status(409).json({ error: '資料已存在（唯一鍵衝突）' });
      return;
    }
    if (pgCode === '23503') {
      res.status(400).json({ error: '關聯資料不存在（外鍵驗證失敗）' });
      return;
    }
    if (pgCode === '22P02') {
      res.status(400).json({ error: '輸入格式不正確' });
      return;
    }
    if (pgCode === '57014') {
      res.status(504).json({ error: '資料庫查詢逾時，請縮小篩選範圍後再試' });
      return;
    }
  }

  console.error('[Unhandled Error]', err instanceof Error ? err.message : 'Unknown error');
  res.status(500).json({
    error:
      env.NODE_ENV === 'production'
        ? '伺服器發生未預期錯誤，請稍後再試'
        : err instanceof Error
          ? err.message
          : '伺服器內部錯誤',
  });
}

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>
) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}
