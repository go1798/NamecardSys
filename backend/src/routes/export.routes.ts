import { Router } from 'express';
import { asyncHandler, HttpError } from '../middleware/errorHandler.js';
import { listCardsQuerySchema, uuidParamSchema } from '../schemas/validation.js';
import { cardService } from '../services/card.service.js';
import { cardsToVCardBatch, cardToVCard } from '../services/vcard.service.js';
import { generateExcelBackup } from '../services/excel.service.js';

export const exportRouter = Router();

/**
 * GET /api/export/vcf
 * 批次匯出篩選後的名片為 vCard 3.0 (.vcf)
 */
exportRouter.get(
  '/vcf',
  asyncHandler(async (req, res) => {
    const filters = listCardsQuerySchema.parse({ ...req.query, limit: 200, offset: 0 });
    const { items } = await cardService.listCards(filters);
    const content = cardsToVCardBatch(items);
    const dateStamp = new Date().toISOString().slice(0, 10);

    res.setHeader('Content-Type', 'text/vcard; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="namecards-${dateStamp}.vcf"`
    );
    res.send(content);
  })
);

/**
 * GET /api/export/vcf/:id
 * 單筆匯出名片為 vCard 3.0 (.vcf)
 */
exportRouter.get(
  '/vcf/:id',
  asyncHandler(async (req, res) => {
    const { id } = uuidParamSchema.parse(req.params);
    const card = await cardService.getCardById(id);
    if (!card) {
      throw new HttpError(404, '找不到指定的名片');
    }
    const content = cardToVCard(card) + '\r\n';
    const safeName = encodeURIComponent(card.full_name || card.english_name || card.id);

    res.setHeader('Content-Type', 'text/vcard; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="contact.vcf"; filename*=UTF-8''${safeName}.vcf`
    );
    res.send(content);
  })
);

/**
 * GET /api/export/xlsx
 * 匯出多工作表 Excel 備份檔（名片與商工總表 + 互動跟進紀錄）
 */
exportRouter.get(
  '/xlsx',
  asyncHandler(async (req, res) => {
    const filters = listCardsQuerySchema.parse({ ...req.query, limit: 200, offset: 0 });
    const { items } = await cardService.listCards(filters);
    const buffer = await generateExcelBackup(items);
    const dateStamp = new Date().toISOString().slice(0, 10);

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="namecards-backup-${dateStamp}.xlsx"`
    );
    res.send(buffer);
  })
);
