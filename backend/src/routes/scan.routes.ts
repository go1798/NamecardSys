import { Router } from 'express';
import { asyncHandler, HttpError } from '../middleware/errorHandler.js';
import { cardImageUpload } from '../middleware/upload.js';
import { geminiVisionService } from '../services/geminiVision.service.js';
import { moeaGcisService } from '../services/moeaGcis.service.js';
import { storageService } from '../services/storage.service.js';
import { cardService } from '../services/card.service.js';
import { userService } from '../services/user.service.js';
import { moeaLookupBodySchema } from '../schemas/validation.js';

export const scanRouter = Router();

/**
 * POST /api/scan/analyze
 * 接收前端已透視校正的 WebP 正反面圖檔：
 * 1. 檢查並累計當月 AI 掃描配額（管理員無上限）
 * 2. 上傳至物件儲存（R2 / S3 / Local / Base64）
 * 3. 呼叫 Gemini Vision Structured Outputs 抽取結構化名片欄位（支援辨識語言偏好）
 * 4. 呼叫台灣經濟部商工登記雙軌查詢（統編精準 / 名稱加權模糊）
 * 5. 執行入庫前去重預檢（限該用戶自己的名片）
 */
scanRouter.post(
  '/analyze',
  cardImageUpload.fields([
    { name: 'front', maxCount: 1 },
    { name: 'back', maxCount: 1 },
  ]),
  asyncHandler(async (req, res) => {
    const userId = req.authUser!.id;
    const files = req.files as Record<string, Express.Multer.File[]> | undefined;
    const frontFile = files?.front?.[0];
    const backFile = files?.back?.[0];

    if (!frontFile) {
      throw new HttpError(400, '請至少上傳名片正面圖檔（欄位名稱：front）');
    }

    // 1. 平行處理圖檔上傳與配額預檢（省下 1 輪循序等待；管理員無上限直接跳過 DB 配額查詢）
    const [frontStored, backStored, quotaError] = await Promise.all([
      storageService.uploadImage(frontFile.buffer, frontFile.mimetype, 'front'),
      backFile
        ? storageService.uploadImage(backFile.buffer, backFile.mimetype, 'back')
        : Promise.resolve(null),
      req.authUser!.role !== 'admin'
        ? userService
            .assertAiScanQuotaAvailable(userId)
            .then(() => null)
            .catch((err) => (err instanceof Error ? err : new Error('本月 AI 掃描配額已用完')))
        : Promise.resolve(null),
    ]);

    // 2. AI 結構化視覺辨識
    if (!geminiVisionService.isConfigured()) {
      throw new HttpError(
        503,
        '後端尚未設定 GEMINI_API_KEY，無法進行 AI 辨識。請設定環境變數或手動填寫欄位。',
        {
          front_image_url: frontStored.url,
          back_image_url: backStored?.url ?? null,
        }
      );
    }

    if (quotaError) {
      throw new HttpError(429, quotaError.message, {
        front_image_url: frontStored.url,
        back_image_url: backStored?.url ?? null,
      });
    }

    const langHint = typeof req.body?.lang === 'string' ? req.body.lang : undefined;

    const extracted = await geminiVisionService.extractNamecard(
      { buffer: frontFile.buffer, mimeType: frontFile.mimetype },
      backFile ? { buffer: backFile.buffer, mimeType: backFile.mimetype } : null,
      langHint
    );

    // AI 辨識成功後背景非同步累計當月掃描次數（不卡住回傳速度，失敗或 503 不誤扣次數）
    void userService.recordAiScanUsage(userId).catch((err) => {
      console.warn('[Scan] Failed to record AI scan usage:', err instanceof Error ? err.message : err);
    });

    // 3. 若前端指定 defer_moea=true（兩階段快速辨識），略過同步等待經濟部 API，先秒回名片欄位再由前端背景補查商工！
    const deferMoea = req.body?.defer_moea === 'true' || req.body?.defer_moea === true;

    const [moea, duplicates] = await Promise.all([
      deferMoea
        ? Promise.resolve({
            match_status: 'unmatched' as const,
            selected: null,
            candidates: [],
          })
        : moeaGcisService.enrich({
            taxId: extracted.company_tax_id,
            companyName: extracted.company_name,
            address: extracted.address,
            fullName: extracted.full_name,
          }),
      cardService.findDuplicates({
        userId,
        fullName: extracted.full_name,
        companyName: extracted.company_name,
        phones: extracted.phones,
        emails: extracted.emails,
      }),
    ]);

    res.json({
      front_image_url: frontStored.url,
      back_image_url: backStored?.url ?? null,
      extracted,
      moea,
      moea_deferred: deferMoea,
      duplicates,
    });
  })
);

/**
 * POST /api/scan/moea-lookup
 * 獨立呼叫台灣經濟部商工雙軌查詢（供手動修改統編或公司名稱後即時重查）
 */
scanRouter.post(
  '/moea-lookup',
  asyncHandler(async (req, res) => {
    const body = moeaLookupBodySchema.parse(req.body);
    const result = await moeaGcisService.enrich({
      taxId: body.tax_id,
      companyName: body.company_name,
      address: body.address,
      fullName: body.full_name,
    });
    res.json(result);
  })
);
