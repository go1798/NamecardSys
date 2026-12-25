import path from 'node:path';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import { pool } from './db/pool.js';
import { applySchema } from './db/migrate.js';
import { errorHandler } from './middleware/errorHandler.js';
import { requireAuth } from './middleware/auth.js';
import { requireAssistantReadOnly } from './middleware/assistantAuth.js';
import { createRateLimiter } from './middleware/security.js';
import { healthRouter } from './routes/health.routes.js';
import { authRouter } from './routes/auth.routes.js';
import { scanRouter } from './routes/scan.routes.js';
import { cardsRouter } from './routes/cards.routes.js';
import { tagsRouter } from './routes/tags.routes.js';
import { exportRouter } from './routes/export.routes.js';
import { profilesRouter, publicProfilesRouter } from './routes/profiles.routes.js';
import { giftsRouter } from './routes/gifts.routes.js';
import { voiceRouter } from './routes/voice.routes.js';
import { apiKeysRouter } from './routes/apiKeys.routes.js';
import { assistantRouter } from './routes/assistant.routes.js';
import { pushRouter } from './routes/push.routes.js';

export function createApp(): express.Express {
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'none'"],
          frameAncestors: ["'none'"],
        },
      },
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      frameguard: { action: 'deny' },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      hsts: env.NODE_ENV === 'production' ? { maxAge: 31536000, includeSubDomains: true } : false,
    })
  );

  // 全站 API 禁止搜尋引擎索引與瀏覽器敏感功能權限外洩
  app.use('/api', (_req, res, next) => {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
    next();
  });

  const allowedOrigins = env.CORS_ORIGIN.split(',')
    .map((o) => o.trim().replace(/\/$/, ''))
    .filter(Boolean);
  app.use(
    cors({
      origin: (origin, callback) => {
        // 允許無 Origin（如原生 App、健康檢查、同源請求）與本機開發環境
        if (!origin) {
          callback(null, true);
          return;
        }
        const normalized = origin.replace(/\/$/, '');
        if (
          allowedOrigins.includes('*') ||
          allowedOrigins.includes(normalized) ||
          /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(normalized)
        ) {
          callback(null, true);
          return;
        }
        callback(new Error(`CORS 拒絕未授權來源：${origin}`));
      },
      credentials: true,
    })
  );

  // 路由級 Body Size 分流：僅對完整帳號還原與批次 VCF 匯入開放 50mb，其餘一般 API 限制 5mb 防止記憶體尖峰
  const largeJsonParser = express.json({ limit: '50mb' });
  app.use('/api/export/json-restore', largeJsonParser);
  app.use('/api/cards/import-vcf', largeJsonParser);
  app.use('/api/gifts/analyze-photo', express.json({ limit: '12mb' }));

  // Render 前端已有 Cloudflare 自動邊緣壓縮，停用主執行緒同步 Gzip 以釋放免費版 CPU 並避免寫入卡頓
  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true, limit: '5mb' }));

  // 本機儲存圖片靜態路由
  const uploadDir = path.resolve(process.cwd(), env.LOCAL_UPLOAD_DIR);
  app.use('/uploads', express.static(uploadDir));

  // 公開免登入路由（健康檢查、登入驗證、公開數位名片分享頁）
  app.use('/api/health', healthRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/public/profiles', publicProfilesRouter);

  // 私人資料 API 路由（驗證身分＋速率限制防爬蟲）
  const apiRateLimit = createRateLimiter({
    keyPrefix: 'api',
    windowMs: 60 * 1000,
    max: 120,
    message: '請求過於頻繁，請稍候片刻再試',
  });
  const aiRateLimit = createRateLimiter({
    keyPrefix: 'ai',
    windowMs: 60 * 1000,
    max: 20,
    message: 'AI 辨識請求頻率已達每分鐘上限，請稍候再試',
  });

  const assistantRateLimit = createRateLimiter({
    keyPrefix: 'assistant',
    windowMs: 60 * 1000,
    max: 30,
    message: 'AI 助理查詢頻率已達每分鐘上限（30 次），請稍候再試',
  });

  app.use('/api/scan', requireAuth, aiRateLimit, scanRouter);
  app.use('/api/cards', requireAuth, apiRateLimit, cardsRouter);
  app.use('/api/tags', requireAuth, apiRateLimit, tagsRouter);
  app.use('/api/export', requireAuth, apiRateLimit, exportRouter);
  app.use('/api/my-profiles', requireAuth, apiRateLimit, profilesRouter);
  app.use('/api/gifts', requireAuth, apiRateLimit, giftsRouter);
  app.use('/api/voice', requireAuth, aiRateLimit, voiceRouter);
  app.use('/api/api-keys', requireAuth, apiRateLimit, apiKeysRouter);
  app.use('/api/assistant', requireAssistantReadOnly, assistantRateLimit, assistantRouter);
  app.use('/api/push', apiRateLimit, pushRouter);

  app.use((_req, res) => {
    res.status(404).json({ error: '找不到指定的 API 路徑' });
  });

  app.use(errorHandler);
  return app;
}

const app = createApp();

if (env.NODE_ENV !== 'test') {
  const startServer = async () => {
    // 先開始監聽，讓 Render health check (/api/health) 立即通過；
    // migration 改背景執行，避免資料庫連線卡住時伺服器永遠不 listen 導致部署逾時。
    const server = app.listen(env.PORT, () => {
      console.log(`[NamecardSys] API server listening on http://localhost:${env.PORT}`);
      console.log(`[NamecardSys] Storage driver: ${env.STORAGE_DRIVER}`);
    });

    const shutdown = async () => {
      console.log('[NamecardSys] Shutting down gracefully...');
      server.close(async () => {
        await pool.end();
        process.exit(0);
      });
    };

    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);

    if (env.AUTO_MIGRATE) {
      console.log('[NamecardSys] AUTO_MIGRATE starting in background...');
      applySchema()
        .then(() => console.log('[NamecardSys] AUTO_MIGRATE completed.'))
        .catch((err) => {
          console.error('[NamecardSys] AUTO_MIGRATE failed (server keeps running):', err);
        });
    }
  };

  void startServer();
}
