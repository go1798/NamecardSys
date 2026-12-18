import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler, HttpError } from '../middleware/errorHandler.js';
import { giftService } from '../services/gift.service.js';
import { giftVisionService } from '../services/giftVision.service.js';

export const giftsRouter = Router();

const listGiftsQuerySchema = z.object({
  year: z.string().regex(/^\d{4}$/).optional(),
  occasion: z.string().trim().max(64).optional(),
  direction: z.enum(['sent', 'received']).optional(),
});

const analyzePhotoSchema = z.object({
  photo_data_url: z.string().min(32, '請先提供禮品照片'),
});

/**
 * GET /api/gifts
 * 人財網年度／節慶收送禮總覽（依登入用戶隔離）
 */
giftsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const userId = req.authUser!.id;
    const filters = listGiftsQuerySchema.parse(req.query);
    const items = await giftService.listAllGifts(userId, filters);
    res.json({ items });
  })
);

/**
 * POST /api/gifts/analyze-photo
 * 接收禮品照片（拍照或相簿選取），呼叫 Gemini Vision + Google Search 聯網辨識品名與台灣參考市價
 */
giftsRouter.post(
  '/analyze-photo',
  asyncHandler(async (req, res) => {
    const { photo_data_url } = analyzePhotoSchema.parse(req.body);
    try {
      const result = await giftVisionService.analyzeGiftPhoto(photo_data_url);
      res.json(result);
    } catch (err) {
      throw new HttpError(
        502,
        err instanceof Error ? err.message : '禮品照片 AI 辨識查價失敗，請稍後再試'
      );
    }
  })
);
