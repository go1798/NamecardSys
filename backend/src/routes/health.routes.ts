import { Router } from 'express';
import { checkDbHealth } from '../db/pool.js';
import { geminiVisionService } from '../services/geminiVision.service.js';
import { env } from '../config/env.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { requireAuth } from '../middleware/auth.js';

export const healthRouter = Router();

/**
 * GET /api/health/ping
 * 極輕量喚醒端點（完全不查資料庫，不消耗 Neon 免費運算時數）
 * 供 cron-job.org / UptimeRobot 每 10 分鐘 Ping 保持 Render 常駐不休眠
 */
healthRouter.get('/ping', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    ok: true,
    service: 'NCS鑫雲人脈系統 API',
    ts: Date.now(),
  });
});

healthRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const db = await checkDbHealth();
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.status(db.ok ? 200 : 503).json({
      status: db.ok ? 'ok' : 'degraded',
      service: 'NCS鑫雲人脈系統 API',
      timestamp: new Date().toISOString(),
      auth_enabled: true,
      multi_user: true,
      ...(env.NODE_ENV !== 'production'
        ? {
            database: db,
            ai_configured: geminiVisionService.isConfigured(),
            gemini_model: env.GEMINI_MODEL,
            storage_driver: env.STORAGE_DRIVER,
          }
        : {}),
    });
  })
);

/**
 * POST /api/health/ai-test
 * 已登入使用者專用：即時檢測 Google Gemini 引擎連線、是否 503 塞車或 429 額度滿
 */
healthRouter.post(
  '/ai-test',
  requireAuth,
  asyncHandler(async (_req, res) => {
    const result = await geminiVisionService.probeConnectivity();
    res.json({
      ...result,
      tested_at: new Date().toISOString(),
    });
  })
);
