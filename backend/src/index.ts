import path from 'node:path';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import { pool } from './db/pool.js';
import { applySchema } from './db/migrate.js';
import { errorHandler } from './middleware/errorHandler.js';
import { requireAuth } from './middleware/auth.js';
import { healthRouter } from './routes/health.routes.js';
import { authRouter } from './routes/auth.routes.js';
import { scanRouter } from './routes/scan.routes.js';
import { cardsRouter } from './routes/cards.routes.js';
import { tagsRouter } from './routes/tags.routes.js';
import { exportRouter } from './routes/export.routes.js';
import { profilesRouter, publicProfilesRouter } from './routes/profiles.routes.js';
import { giftsRouter } from './routes/gifts.routes.js';
import { voiceRouter } from './routes/voice.routes.js';

export function createApp(): express.Express {
  const app = express();

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  const allowedOrigins = env.CORS_ORIGIN.split(',').map((o) => o.trim());
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
          callback(null, true);
        } else {
          callback(null, true); // 個人跨裝置 LAN/Tailscale 存取容錯
        }
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ extended: true, limit: '50mb' }));

  // 本機儲存圖片靜態路由
  const uploadDir = path.resolve(process.cwd(), env.LOCAL_UPLOAD_DIR);
  app.use('/uploads', express.static(uploadDir));

  // 公開免登入路由（健康檢查、登入驗證、公開數位名片分享頁）
  app.use('/api/health', healthRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/public/profiles', publicProfilesRouter);

  // 私人資料 API 路由（若設定 ACCESS_PASSCODE 則全面驗證 Bearer Token）
  app.use('/api/scan', requireAuth, scanRouter);
  app.use('/api/cards', requireAuth, cardsRouter);
  app.use('/api/tags', requireAuth, tagsRouter);
  app.use('/api/export', requireAuth, exportRouter);
  app.use('/api/my-profiles', requireAuth, profilesRouter);
  app.use('/api/gifts', requireAuth, giftsRouter);
  app.use('/api/voice', requireAuth, voiceRouter);

  app.use((_req, res) => {
    res.status(404).json({ error: '找不到指定的 API 路徑' });
  });

  app.use(errorHandler);
  return app;
}

const app = createApp();

if (env.NODE_ENV !== 'test') {
  const startServer = async () => {
    if (env.AUTO_MIGRATE) {
      try {
        await applySchema();
      } catch (err) {
        console.error('[NamecardSys] AUTO_MIGRATE failed (server will still start):', err);
      }
    }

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
  };

  void startServer();
}
