import path from 'node:path';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import { pool } from './db/pool.js';
import { applySchema } from './db/migrate.js';
import { errorHandler } from './middleware/errorHandler.js';
import { healthRouter } from './routes/health.routes.js';
import { scanRouter } from './routes/scan.routes.js';
import { cardsRouter } from './routes/cards.routes.js';
import { tagsRouter } from './routes/tags.routes.js';
import { exportRouter } from './routes/export.routes.js';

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

  app.use(express.json({ limit: '20mb' }));
  app.use(express.urlencoded({ extended: true, limit: '20mb' }));

  // 本機儲存圖片靜態路由
  const uploadDir = path.resolve(process.cwd(), env.LOCAL_UPLOAD_DIR);
  app.use('/uploads', express.static(uploadDir));

  // API 路由掛載
  app.use('/api/health', healthRouter);
  app.use('/api/scan', scanRouter);
  app.use('/api/cards', cardsRouter);
  app.use('/api/tags', tagsRouter);
  app.use('/api/export', exportRouter);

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
