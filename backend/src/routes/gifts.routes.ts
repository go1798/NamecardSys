import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../middleware/errorHandler.js';
import { giftService } from '../services/gift.service.js';

export const giftsRouter = Router();

const listGiftsQuerySchema = z.object({
  year: z.string().regex(/^\d{4}$/).optional(),
  occasion: z.string().trim().max(64).optional(),
  direction: z.enum(['sent', 'received']).optional(),
});

/**
 * GET /api/gifts
 * 工具箱年度／節慶收送禮總覽
 */
giftsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const filters = listGiftsQuerySchema.parse(req.query);
    const items = await giftService.listAllGifts(filters);
    res.json({ items });
  })
);
