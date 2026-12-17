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
  uuidParamSchema,
} from '../schemas/validation.js';
import { cardService } from '../services/card.service.js';
import { giftService } from '../services/gift.service.js';
import { parseVcfToCards } from '../services/vcfImport.service.js';

export const cardsRouter = Router();

/**
 * GET /api/cards
 * 多維度 pg_trgm 模糊搜尋與條件篩選
 */
cardsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const queryParams = listCardsQuerySchema.parse(req.query);
    const result = await cardService.listCards(queryParams);
    res.json(result);
  })
);

/**
 * GET /api/cards/:id
 */
cardsRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const { id } = uuidParamSchema.parse(req.params);
    const card = await cardService.getCardById(id);
    if (!card) {
      throw new HttpError(404, '找不到指定的名片');
    }
    res.json(card);
  })
);

cardsRouter.post(
  '/import-vcf',
  asyncHandler(async (req, res) => {
    const { vcf_content, tag_ids } = importVcfBodySchema.parse(req.body);
    const parsedCards = parseVcfToCards(vcf_content);
    if (parsedCards.length === 0) {
      throw new HttpError(400, '無法從檔案中解析出有效名片，請確認為標準 vCard (.vcf) 格式');
    }
    const result = await cardService.importCardsBatch(parsedCards, tag_ids);
    res.status(201).json({
      total_parsed: parsedCards.length,
      ...result,
    });
  })
);

/**
 * POST /api/cards
 * 交易安全建立名片與商工公司主檔，回傳新名片與去重警示
 */
cardsRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const payload = createCardSchema.parse(req.body);
    const result = await cardService.createCard(payload);
    res.status(201).json(result);
  })
);

/**
 * PATCH /api/cards/:id
 * 更新名片欄位、星號、待複核、引薦人或標籤關聯
 */
cardsRouter.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const { id } = uuidParamSchema.parse(req.params);
    const payload = updateCardSchema.parse(req.body);
    const updated = await cardService.updateCard(id, payload);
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
    const { id } = uuidParamSchema.parse(req.params);
    const deleted = await cardService.deleteCard(id);
    if (!deleted) {
      throw new HttpError(404, '找不到指定的名片');
    }
    res.status(204).send();
  })
);

/**
 * POST /api/cards/:id/select-company
 * 多筆同名行號／候選公司供前端人工切換確認
 */
cardsRouter.post(
  '/:id/select-company',
  asyncHandler(async (req, res) => {
    const { id } = uuidParamSchema.parse(req.params);
    const { candidate } = selectCompanySchema.parse(req.body);
    const updated = await cardService.selectCandidateCompany(id, candidate);
    if (!updated) {
      throw new HttpError(404, '找不到指定的名片');
    }
    res.json(updated);
  })
);

/**
 * POST /api/cards/:id/resync-company
 * 重新向經濟部商工 API 同步最新公司登記情報
 */
cardsRouter.post(
  '/:id/resync-company',
  asyncHandler(async (req, res) => {
    const { id } = uuidParamSchema.parse(req.params);
    const updated = await cardService.resyncCompany(id);
    if (!updated) {
      throw new HttpError(404, '找不到指定的名片');
    }
    res.json(updated);
  })
);

/**
 * POST /api/cards/:id/notes
 * 新增互動跟進紀錄
 */
cardsRouter.post(
  '/:id/notes',
  asyncHandler(async (req, res) => {
    const { id } = uuidParamSchema.parse(req.params);
    const card = await cardService.getCardById(id);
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
    const { id } = uuidParamSchema.parse({ id: req.params.id });
    const { id: noteId } = uuidParamSchema.parse({ id: req.params.noteId });
    const deleted = await cardService.deleteNote(id, noteId);
    if (!deleted) {
      throw new HttpError(404, '找不到指定的互動紀錄');
    }
    res.status(204).send();
  })
);

/**
 * POST /api/cards/:id/gifts
 * 新增收送禮紀錄（含禮品照片）
 */
cardsRouter.post(
  '/:id/gifts',
  asyncHandler(async (req, res) => {
    const { id } = uuidParamSchema.parse(req.params);
    const card = await cardService.getCardById(id);
    if (!card) {
      throw new HttpError(404, '找不到指定的名片');
    }
    const payload = createGiftSchema.parse(req.body);
    const gift = await giftService.addGift(id, payload);
    res.status(201).json(gift);
  })
);

/**
 * DELETE /api/cards/:id/gifts/:giftId
 */
cardsRouter.delete(
  '/:id/gifts/:giftId',
  asyncHandler(async (req, res) => {
    const { id } = uuidParamSchema.parse({ id: req.params.id });
    const { id: giftId } = uuidParamSchema.parse({ id: req.params.giftId });
    const deleted = await giftService.deleteGift(id, giftId);
    if (!deleted) {
      throw new HttpError(404, '找不到指定的收送禮紀錄');
    }
    res.status(204).send();
  })
);
