import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler, HttpError } from '../middleware/errorHandler.js';
import { requireAuth } from '../middleware/auth.js';
import { webPushService } from '../services/webPush.service.js';

export const pushRouter = Router();

const subscribeSchema = z.object({
  endpoint: z.string().url().max(2048),
  keys: z.object({
    p256dh: z.string().min(10).max(512),
    auth: z.string().min(8).max(256),
  }),
});

pushRouter.get(
  '/public-key',
  requireAuth,
  asyncHandler(async (req, res) => {
    const [vapid, subscribedCount, preferences] = await Promise.all([
      webPushService.getOrInitVapidKeys(),
      webPushService.countUserSubscriptions(req.authUser!.id),
      webPushService.getUserPreferences(req.authUser!.id),
    ]);
    const cronSecret =
      req.authUser!.role === 'admin' ? await webPushService.getOrInitCronSecret() : undefined;
    res.json({
      public_key: vapid.publicKey,
      subscribed_count: subscribedCount,
      preferences,
      ...(cronSecret ? { cron_secret: cronSecret } : {}),
    });
  })
);

const preferencesSchema = z.object({
  notify_birthdays: z.boolean().optional(),
  notify_followups: z.boolean().optional(),
  notify_silent: z.boolean().optional(),
});

pushRouter.patch(
  '/preferences',
  requireAuth,
  asyncHandler(async (req, res) => {
    const patch = preferencesSchema.parse(req.body);
    const preferences = await webPushService.updateUserPreferences(req.authUser!.id, patch);
    res.json({ ok: true, preferences });
  })
);

pushRouter.post(
  '/subscribe',
  requireAuth,
  asyncHandler(async (req, res) => {
    const sub = subscribeSchema.parse(req.body);
    await webPushService.upsertSubscription(
      req.authUser!.id,
      sub,
      String(req.headers['user-agent'] || '')
    );
    const subscribedCount = await webPushService.countUserSubscriptions(req.authUser!.id);
    res.status(201).json({ ok: true, subscribed_count: subscribedCount });
  })
);

pushRouter.delete(
  '/subscribe',
  requireAuth,
  asyncHandler(async (req, res) => {
    const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint : undefined;
    await webPushService.removeSubscription(req.authUser!.id, endpoint);
    const subscribedCount = await webPushService.countUserSubscriptions(req.authUser!.id);
    res.json({ ok: true, subscribed_count: subscribedCount });
  })
);

pushRouter.post(
  '/test',
  requireAuth,
  asyncHandler(async (req, res) => {
    const result = await webPushService.sendToUser(req.authUser!.id, {
      title: 'NCS鑫雲人脈系統',
      body: '推播通知已啟用成功！壽星與待跟進提醒將準時送達。',
      url: './',
      tag: 'ncs-push-test',
    });
    if (result.total === 0) {
      throw new HttpError(400, '尚未訂閱任何裝置，請先開啟推播通知');
    }
    res.json({ ok: result.sent > 0, ...result });
  })
);

/**
 * POST /api/push/send-daily
 * 供 cron-job.org 每天早上定時觸發（需帶 Header `X-Cron-Secret` 或 `?secret=`）
 */
const handleSendDaily = asyncHandler(async (req, res) => {
  const provided =
    String(req.headers['x-cron-secret'] || '').trim() ||
    (typeof req.query.secret === 'string' ? req.query.secret.trim() : '');
  const expected = await webPushService.getOrInitCronSecret();
  if (!provided || provided !== expected) {
    throw new HttpError(401, '無效的排程驗證密鑰');
  }
  const summary = await webPushService.dispatchDailyReminders();
  res.json({ ok: true, ...summary });
});

pushRouter.post('/send-daily', handleSendDaily);
pushRouter.get('/send-daily', handleSendDaily);
