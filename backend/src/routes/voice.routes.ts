import { Router } from 'express';
import multer from 'multer';
import { asyncHandler, HttpError } from '../middleware/errorHandler.js';
import { voiceService } from '../services/voice.service.js';

export const voiceRouter = Router();

const audioUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 20 * 1024 * 1024, // 最長約 15~20 分鐘語音
    files: 1,
  },
});

/**
 * POST /api/voice/summarize
 * 接收手機／瀏覽器錄製的語音檔，呼叫 Gemini 進行繁體中文轉錄、商務摘要與跟進日期擷取
 */
voiceRouter.post(
  '/summarize',
  audioUpload.single('audio'),
  asyncHandler(async (req, res) => {
    const file = req.file;
    if (!file) {
      throw new HttpError(400, '請上傳錄音檔案（欄位名稱：audio）');
    }
    const contactContext =
      typeof req.body?.contact_context === 'string' ? req.body.contact_context : undefined;
    const result = await voiceService.summarizeAudio(
      file.buffer,
      file.mimetype || 'audio/webm',
      contactContext
    );
    res.json(result);
  })
);
