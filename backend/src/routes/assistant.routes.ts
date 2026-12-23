import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler, HttpError } from '../middleware/errorHandler.js';
import { uuidParamSchema } from '../schemas/validation.js';
import { assistantService } from '../services/assistant.service.js';
import { auditService } from '../services/audit.service.js';

export const assistantRouter = Router();

const searchQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  tag: z.string().trim().max(80).optional(),
  starred: z
    .enum(['true', 'false', '1', '0'])
    .optional()
    .transform((v) => v === 'true' || v === '1'),
  limit: z.coerce.number().int().min(1).max(15).optional().default(5),
});

const remindersQuerySchema = z.object({
  type: z.enum(['all', 'birthdays', 'followups']).optional().default('all'),
  days: z.coerce.number().int().min(1).max(60).optional().default(14),
});

const giftsQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  year: z.string().regex(/^\d{4}$/).optional(),
  direction: z.enum(['sent', 'received']).optional(),
  occasion: z.string().trim().max(60).optional(),
  limit: z.coerce.number().int().min(1).max(25).optional().default(10),
});

assistantRouter.get(
  '/search',
  asyncHandler(async (req, res) => {
    const auth = req.assistantAuth!;
    const params = searchQuerySchema.parse(req.query);
    const result = await assistantService.searchContacts(auth.userId, params);

    void auditService.record({
      userId: auth.userId,
      userEmail: auth.userEmail,
      action: 'assistant_search',
      detail: { key_name: auth.keyName, q: params.q || null, tag: params.tag || null, shown: result.shown },
      req,
    });

    res.json(result);
  })
);

assistantRouter.get(
  '/cards/:id',
  asyncHandler(async (req, res) => {
    const auth = req.assistantAuth!;
    const { id } = uuidParamSchema.parse(req.params);
    const detail = await assistantService.getContactDetail(
      auth.userId,
      id,
      auth.includeGiftAmounts
    );
    if (!detail) {
      throw new HttpError(404, '找不到指定的名片');
    }

    void auditService.record({
      userId: auth.userId,
      userEmail: auth.userEmail,
      action: 'assistant_get_contact',
      detail: { key_name: auth.keyName, card_id: id },
      req,
    });

    res.json(detail);
  })
);

assistantRouter.get(
  '/reminders',
  asyncHandler(async (req, res) => {
    const auth = req.assistantAuth!;
    const params = remindersQuerySchema.parse(req.query);
    const result = await assistantService.listReminders(auth.userId, params);

    void auditService.record({
      userId: auth.userId,
      userEmail: auth.userEmail,
      action: 'assistant_reminders',
      detail: { key_name: auth.keyName, type: params.type, days: params.days },
      req,
    });

    res.json(result);
  })
);

assistantRouter.get(
  '/gifts',
  asyncHandler(async (req, res) => {
    const auth = req.assistantAuth!;
    const params = giftsQuerySchema.parse(req.query);
    const result = await assistantService.searchGifts(
      auth.userId,
      auth.includeGiftAmounts,
      params
    );

    void auditService.record({
      userId: auth.userId,
      userEmail: auth.userEmail,
      action: 'assistant_gifts',
      detail: { key_name: auth.keyName, q: params.q || null, year: params.year || null, shown: result.shown },
      req,
    });

    res.json(result);
  })
);
