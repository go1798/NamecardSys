import { Router } from 'express';
import { asyncHandler, HttpError } from '../middleware/errorHandler.js';
import { assertSafeWebhookUrl } from '../middleware/security.js';
import {
  addIdentityBodySchema,
  batchAddTagsSchema,
  createCardSchema,
  createGiftSchema,
  createNoteSchema,
  importVcfBodySchema,
  listCardsQuerySchema,
  mergeCardsSchema,
  selectCompanySchema,
  updateCardSchema,
  updateGiftSchema,
  uuidParamSchema,
} from '../schemas/validation.js';
import { cardService } from '../services/card.service.js';
import { giftService } from '../services/gift.service.js';
import { userService } from '../services/user.service.js';
import { parseVcfToCards } from '../services/vcfImport.service.js';
import { cardImageUpload } from '../middleware/upload.js';
import { storageService } from '../services/storage.service.js';
import { geminiVisionService } from '../services/geminiVision.service.js';

export const cardsRouter = Router();

/**
 * GET /api/cards
 * 多維度 pg_trgm 模糊搜尋與條件篩選（嚴格依登入用戶隔離）
 */
cardsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const userId = req.authUser!.id;
    const queryParams = listCardsQuerySchema.parse(req.query);
    const result = await cardService.listCards(userId, queryParams);
    res.json(result);
  })
);

/**
 * GET /api/cards/:id
 */
cardsRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const userId = req.authUser!.id;
    const { id } = uuidParamSchema.parse(req.params);
    const card = await cardService.getCardById(userId, id);
    if (!card) {
      throw new HttpError(404, '找不到指定的名片');
    }
    res.json(card);
  })
);

cardsRouter.post(
  '/batch-tags',
  asyncHandler(async (req, res) => {
    const userId = req.authUser!.id;
    const { card_ids, tag_ids } = batchAddTagsSchema.parse(req.body);
    const result = await cardService.addTagsToCardsBatch(userId, card_ids, tag_ids);
    res.json({ ok: true, ...result });
  })
);

cardsRouter.post(
  '/merge',
  asyncHandler(async (req, res) => {
    const userId = req.authUser!.id;
    const { primary_card_id, secondary_card_ids } = mergeCardsSchema.parse(req.body);
    const merged = await cardService.mergeCardsIntoPrimary(
      userId,
      primary_card_id,
      secondary_card_ids
    );
    if (!merged) {
      throw new HttpError(404, '找不到指定的主名片或待合併名片');
    }
    res.json(merged);
  })
);

cardsRouter.post(
  '/import-vcf',
  asyncHandler(async (req, res) => {
    const userId = req.authUser!.id;
    const { vcf_content, tag_ids } = importVcfBodySchema.parse(req.body);
    const parsedCards = parseVcfToCards(vcf_content);
    if (parsedCards.length === 0) {
      throw new HttpError(400, '無法從檔案中解析出有效名片，請確認為標準 vCard (.vcf) 格式');
    }
    const result = await cardService.importCardsBatch(userId, parsedCards, tag_ids);
    res.status(201).json({
      total_parsed: parsedCards.length,
      ...result,
    });
  })
);

/**
 * POST /api/cards
 * 交易安全建立名片與商工公司主檔，回傳新名片與去重警示；若用戶有設定 CRM Webhook 則非同步推送
 */
cardsRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const userId = req.authUser!.id;
    const payload = createCardSchema.parse(req.body);
    const result = await cardService.createCard(userId, payload);

    // 非同步觸發用戶自訂 CRM Webhook（Make / Zapier / n8n / HubSpot，送出前再防 DNS Rebinding SSRF）
    void userService
      .findById(userId)
      .then(async (user) => {
        if (!user?.webhook_url) return;
        const safeUrl = await assertSafeWebhookUrl(user.webhook_url);
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        return fetch(safeUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'User-Agent': 'NamecardSys-Webhook/3.0' },
          body: JSON.stringify({
            event: 'card.created',
            timestamp: new Date().toISOString(),
            user_email: user.email,
            card: result.card,
          }),
          signal: controller.signal,
        })
          .catch((err) => {
            console.warn('[Webhook] Delivery failed:', err instanceof Error ? err.message : err);
          })
          .finally(() => clearTimeout(timer));
      })
      .catch(() => undefined);

    res.status(201).json(result);
  })
);

/**
 * POST /api/cards/:id/image
 * 建檔後更換／補拍名片正面或背面圖檔（自動上傳 Cloudflare R2 / S3 / Base64，可選重跑 AI 辨識）
 */
cardsRouter.post(
  '/:id/image',
  cardImageUpload.single('image'),
  asyncHandler(async (req, res) => {
    const userId = req.authUser!.id;
    const { id } = uuidParamSchema.parse(req.params);
    const file = req.file;
    if (!file) {
      throw new HttpError(400, '請選擇要上傳的名片圖片（欄位名稱：image）');
    }

    const side = req.body?.side === 'back' ? 'back' : 'front';
    const reanalyze = req.body?.reanalyze === 'true' || req.body?.reanalyze === true;

    const existing = await cardService.getCardById(userId, id);
    if (!existing) {
      throw new HttpError(404, '找不到指定的名片');
    }

    const stored = await storageService.uploadImage(file.buffer, file.mimetype, side);
    const patch =
      side === 'front' ? { front_image_url: stored.url } : { back_image_url: stored.url };

    const updated = await cardService.updateCard(userId, id, patch);
    if (!updated) {
      throw new HttpError(404, '找不到指定的名片');
    }

    let extracted = null;
    if (reanalyze && geminiVisionService.isConfigured()) {
      try {
        extracted = await geminiVisionService.extractNamecard({
          buffer: file.buffer,
          mimeType: file.mimetype,
        });
      } catch (err) {
        console.warn(
          '[Cards] Optional reanalyze after image replacement failed:',
          err instanceof Error ? err.message : err
        );
      }
    }

    res.json({
      card: updated,
      image_url: stored.url,
      side,
      extracted,
    });
  })
);

/**
 * PATCH /api/cards/:id
 */
cardsRouter.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const userId = req.authUser!.id;
    const { id } = uuidParamSchema.parse(req.params);
    const payload = updateCardSchema.parse(req.body);
    const updated = await cardService.updateCard(userId, id, payload);
    if (!updated) {
      throw new HttpError(404, '找不到指定的名片');
    }
    res.json(updated);
  })
);

/**
 * DELETE /api/cards/:id
 */
cardsRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const userId = req.authUser!.id;
    const { id } = uuidParamSchema.parse(req.params);
    const deleted = await cardService.deleteCard(userId, id);
    if (!deleted) {
      throw new HttpError(404, '找不到指定的名片');
    }
    res.status(204).send();
  })
);

/**
 * POST /api/cards/:id/select-company
 */
cardsRouter.post(
  '/:id/select-company',
  asyncHandler(async (req, res) => {
    const userId = req.authUser!.id;
    const { id } = uuidParamSchema.parse(req.params);
    const { candidate } = selectCompanySchema.parse(req.body);
    const updated = await cardService.selectCandidateCompany(userId, id, candidate);
    if (!updated) {
      throw new HttpError(404, '找不到指定的名片');
    }
    res.json(updated);
  })
);

/**
 * POST /api/cards/:id/resync-company
 */
cardsRouter.post(
  '/:id/resync-company',
  asyncHandler(async (req, res) => {
    const userId = req.authUser!.id;
    const { id } = uuidParamSchema.parse(req.params);
    const updated = await cardService.resyncCompany(userId, id);
    if (!updated) {
      throw new HttpError(404, '找不到指定的名片');
    }
    res.json(updated);
  })
);

/**
 * POST /api/cards/:id/identities
 * 掃描後併入既有聯絡人為附屬身份，或覆蓋為主身份並保留舊名片為歷史身份
 */
cardsRouter.post(
  '/:id/identities',
  asyncHandler(async (req, res) => {
    const userId = req.authUser!.id;
    const { id } = uuidParamSchema.parse(req.params);
    const payload = addIdentityBodySchema.parse(req.body);
    const updated = await cardService.addIdentityToCard(userId, id, payload);
    if (!updated) {
      throw new HttpError(404, '找不到指定的目標聯絡人');
    }
    res.status(201).json(updated);
  })
);

/**
 * POST /api/cards/:id/identities/:identityId/promote
 * 將附屬身份升為主身份（與原主身份互換）
 */
cardsRouter.post(
  '/:id/identities/:identityId/promote',
  asyncHandler(async (req, res) => {
    const userId = req.authUser!.id;
    const { id } = uuidParamSchema.parse({ id: req.params.id });
    const { id: identityId } = uuidParamSchema.parse({ id: req.params.identityId });
    const updated = await cardService.promoteIdentityToPrimary(userId, id, identityId);
    if (!updated) {
      throw new HttpError(404, '找不到指定的名片或附屬身份');
    }
    res.json(updated);
  })
);

/**
 * POST /api/cards/:id/identities/:identityId/split
 * 將附屬身份拆回獨立聯絡人
 */
cardsRouter.post(
  '/:id/identities/:identityId/split',
  asyncHandler(async (req, res) => {
    const userId = req.authUser!.id;
    const { id } = uuidParamSchema.parse({ id: req.params.id });
    const { id: identityId } = uuidParamSchema.parse({ id: req.params.identityId });
    const result = await cardService.splitIdentityToNewCard(userId, id, identityId);
    if (!result) {
      throw new HttpError(404, '找不到指定的名片或附屬身份');
    }
    res.status(201).json(result);
  })
);

/**
 * DELETE /api/cards/:id/identities/:identityId
 * 刪除單一附屬身份名片
 */
cardsRouter.delete(
  '/:id/identities/:identityId',
  asyncHandler(async (req, res) => {
    const userId = req.authUser!.id;
    const { id } = uuidParamSchema.parse({ id: req.params.id });
    const { id: identityId } = uuidParamSchema.parse({ id: req.params.identityId });
    const updated = await cardService.deleteIdentity(userId, id, identityId);
    if (!updated) {
      throw new HttpError(404, '找不到指定的名片或附屬身份');
    }
    res.json(updated);
  })
);

/**
 * POST /api/cards/:id/notes（單輪原子驗權寫入，省去前置 5 表 getCardById）
 */
cardsRouter.post(
  '/:id/notes',
  asyncHandler(async (req, res) => {
    const userId = req.authUser!.id;
    const { id } = uuidParamSchema.parse(req.params);
    const payload = createNoteSchema.parse(req.body);
    const note = await cardService.addNoteForUser(userId, id, payload);
    if (!note) {
      throw new HttpError(404, '找不到指定的名片');
    }
    res.status(201).json(note);
  })
);

/**
 * DELETE /api/cards/:id/notes/:noteId（單輪 CTE 原子驗權刪除）
 */
cardsRouter.delete(
  '/:id/notes/:noteId',
  asyncHandler(async (req, res) => {
    const userId = req.authUser!.id;
    const { id } = uuidParamSchema.parse({ id: req.params.id });
    const { id: noteId } = uuidParamSchema.parse({ id: req.params.noteId });
    const outcome = await cardService.deleteNoteForUser(userId, id, noteId);
    if (outcome === 'not_found_card') {
      throw new HttpError(404, '找不到指定的名片');
    }
    if (outcome === 'not_found_note') {
      throw new HttpError(404, '找不到指定的互動紀錄');
    }
    res.status(204).send();
  })
);

/**
 * POST /api/cards/:id/gifts（單輪原子驗權寫入）
 */
cardsRouter.post(
  '/:id/gifts',
  asyncHandler(async (req, res) => {
    const userId = req.authUser!.id;
    const { id } = uuidParamSchema.parse(req.params);
    const payload = createGiftSchema.parse(req.body);
    const gift = await giftService.addGiftForUser(userId, id, payload);
    if (!gift) {
      throw new HttpError(404, '找不到指定的名片');
    }
    res.status(201).json(gift);
  })
);

/**
 * PATCH /api/cards/:id/gifts/:giftId（單輪 CTE 原子驗權更新）
 */
cardsRouter.patch(
  '/:id/gifts/:giftId',
  asyncHandler(async (req, res) => {
    const userId = req.authUser!.id;
    const { id } = uuidParamSchema.parse({ id: req.params.id });
    const { id: giftId } = uuidParamSchema.parse({ id: req.params.giftId });
    const payload = updateGiftSchema.parse(req.body);
    const outcome = await giftService.updateGiftForUser(userId, id, giftId, payload);
    if (outcome.status === 'not_found_card') {
      throw new HttpError(404, '找不到指定的名片');
    }
    if (outcome.status === 'not_found_gift') {
      throw new HttpError(404, '找不到指定的收送禮紀錄');
    }
    res.json(outcome.gift);
  })
);

/**
 * DELETE /api/cards/:id/gifts/:giftId（單輪 CTE 原子驗權刪除）
 */
cardsRouter.delete(
  '/:id/gifts/:giftId',
  asyncHandler(async (req, res) => {
    const userId = req.authUser!.id;
    const { id } = uuidParamSchema.parse({ id: req.params.id });
    const { id: giftId } = uuidParamSchema.parse({ id: req.params.giftId });
    const outcome = await giftService.deleteGiftForUser(userId, id, giftId);
    if (outcome === 'not_found_card') {
      throw new HttpError(404, '找不到指定的名片');
    }
    if (outcome === 'not_found_gift') {
      throw new HttpError(404, '找不到指定的收送禮紀錄');
    }
    res.status(204).send();
  })
);
