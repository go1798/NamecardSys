import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler, HttpError } from '../middleware/errorHandler.js';
import { uuidParamSchema } from '../schemas/validation.js';
import { apiKeyService } from '../services/apiKey.service.js';
import { auditService } from '../services/audit.service.js';

export const apiKeysRouter = Router();

const createKeySchema = z.object({
  name: z.string().trim().min(1, '請輸入金鑰名稱').max(80),
  include_gift_amounts: z.boolean().optional().default(false),
});

const updateKeySchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  include_gift_amounts: z.boolean().optional(),
});

apiKeysRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const keys = await apiKeyService.listKeys(req.authUser!.id);
    res.json({ items: keys });
  })
);

apiKeysRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const body = createKeySchema.parse(req.body);
    const created = await apiKeyService.createKey(
      req.authUser!.id,
      body.name,
      body.include_gift_amounts
    );
    void auditService.record({
      userId: req.authUser!.id,
      userEmail: req.authUser!.email,
      action: 'api_key_create',
      detail: {
        key_id: created.key.id,
        name: created.key.name,
        scope: created.key.scope,
        include_gift_amounts: created.key.include_gift_amounts,
      },
      req,
    });
    res.status(201).json(created);
  })
);

apiKeysRouter.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const { id } = uuidParamSchema.parse(req.params);
    const body = updateKeySchema.parse(req.body);
    const updated = await apiKeyService.updateKey(req.authUser!.id, id, body);
    void auditService.record({
      userId: req.authUser!.id,
      userEmail: req.authUser!.email,
      action: 'api_key_update',
      detail: { key_id: id, ...body },
      req,
    });
    res.json(updated);
  })
);

apiKeysRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const { id } = uuidParamSchema.parse(req.params);
    const revoked = await apiKeyService.revokeKey(req.authUser!.id, id);
    if (!revoked) {
      throw new HttpError(404, '找不到指定的有效金鑰');
    }
    void auditService.record({
      userId: req.authUser!.id,
      userEmail: req.authUser!.email,
      action: 'api_key_revoke',
      detail: { key_id: id },
      req,
    });
    res.json({ ok: true });
  })
);
