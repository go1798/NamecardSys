import { Router } from 'express';
import { checkDbHealth } from '../db/pool.js';
import { geminiVisionService } from '../services/geminiVision.service.js';
import { isAuthEnabled } from '../middleware/auth.js';
import { env } from '../config/env.js';
import { asyncHandler } from '../middleware/errorHandler.js';

export const healthRouter = Router();

healthRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const db = await checkDbHealth();
    res.status(db.ok ? 200 : 503).json({
      status: db.ok ? 'ok' : 'degraded',
      service: 'NamecardSys API',
      timestamp: new Date().toISOString(),
      database: db,
      ai_configured: geminiVisionService.isConfigured(),
      gemini_model: env.GEMINI_MODEL,
      storage_driver: env.STORAGE_DRIVER,
      auth_enabled: isAuthEnabled(),
    });
  })
);
