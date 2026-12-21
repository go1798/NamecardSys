import { Router } from 'express';
import { asyncHandler, HttpError } from '../middleware/errorHandler.js';
import {
  createCardSchema,
  createGiftSchema,
  createNoteSchema,
  importVcfBodySchema,
  listCardsQuerySchema,
  selectCompanySchema,
  updateCardSchema,
  updateGiftSchema,
  uuidParamSchema,
} from '../schemas/validation.js';
import { cardService } from '../services/card.service.js';
import { giftService } from '../services/gift.service.js';
import { userService } from '../services/user.service.js';
import { parseVcfToCards } from '../services/vcfImport.service.js';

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

    // 非同步觸發用戶自訂 CRM Webhook（Make / Zapier / n8n / HubSpot）
    void userService
      .findById(userId)
      .then((user) => {
        if (!user?.webhook_url) return;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        return fetch(user.webhook_url, {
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
 * POST /api/cards/:id/notes
 */
cardsRouter.post(
  '/:id/notes',
  asyncHandler(async (req, res) => {
    const userId = req.authUser!.id;
    const { id } = uuidParamSchema.parse(req.params);
    const card = await cardService.getCardById(userId, id);
    if (!card) {
      throw new HttpError(404, '找不到指定的名片');
    }
    const payload = createNoteSchema.parse(req.body);
    const note = await cardService.addNote(id, payload);
    res.status(201).json(note);
  })
);

/**
 * DELETE /api/cards/:id/notes/:noteId
 */
cardsRouter.delete(
  '/:id/notes/:noteId',
  asyncHandler(async (req, res) => {
    const userId = req.authUser!.id;
    const { id } = uuidParamSchema.parse({ id: req.params.id });
    const { id: noteId } = uuidParamSchema.parse({ id: req.params.noteId });
    const card = await cardService.getCardById(userId, id);
    if (!card) {
      throw new HttpError(404, '找不到指定的名片');
    }
    const deleted = await cardService.deleteNote(id, noteId);
    if (!deleted) {
      throw new HttpError(404, '找不到指定的互動紀錄');
    }
    res.status(204).send();
  })
);

/**
 * POST /api/cards/:id/gifts
 */
cardsRouter.post(
  '/:id/gifts',
  asyncHandler(async (req, res) => {
    const userId = req.authUser!.id;
    const { id } = uuidParamSchema.parse(req.params);
    const card = await cardService.getCardById(userId, id);
    if (!card) {
      throw new HttpError(404, '找不到指定的名片');
    }
    const payload = createGiftSchema.parse(req.body);
    const gift = await giftService.addGift(id, payload);
    res.status(201).json(gift);
  })
);

/**
 * PATCH /api/cards/:id/gifts/:giftId
 */
cardsRouter.patch(
  '/:id/gifts/:giftId',
  asyncHandler(async (req, res) => {
    const userId = req.authUser!.id;
    const { id } = uuidParamSchema.parse({ id: req.params.id });
    const { id: giftId } = uuidParamSchema.parse({ id: req.params.giftId });
    const card = await cardService.getCardById(userId, id);
    if (!card) {
      throw new HttpError(404, '找不到指定的名片');
    }
    const payload = updateGiftSchema.parse(req.body);
    const updated = await giftService.updateGift(id, giftId, payload);
    if (!updated) {
      throw new HttpError(404, '找不到指定的收送禮紀錄');
    }
    res.json(updated);
  })
);

/**
 * DELETE /api/cards/:id/gifts/:giftId
 */
cardsRouter.delete(
  '/:id/gifts/:giftId',
  asyncHandler(async (req, res) => {
    const userId = req.authUser!.id;
    const { id } = uuidParamSchema.parse({ id: req.params.id });
    const { id: giftId } = uuidParamSchema.parse({ id: req.params.giftId });
    const card = await cardService.getCardById(userId, id);
    if (!card) {
      throw new HttpError(404, '找不到指定的名片');
    }
    const deleted = await giftService.deleteGift(id, giftId);
    if (!deleted) {
      throw new HttpError(404, '找不到指定的收送禮紀錄');
    }
    res.status(204).send();
  })
);
