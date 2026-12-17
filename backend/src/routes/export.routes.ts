import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler, HttpError } from '../middleware/errorHandler.js';
import { listCardsQuerySchema, uuidParamSchema } from '../schemas/validation.js';
import { cardService } from '../services/card.service.js';
import { cardsToVCardBatch, cardToVCard } from '../services/vcard.service.js';
import { generateExcelBackup } from '../services/excel.service.js';
import {
  buildFullAccountJsonBackup,
  generateCsvByFormat,
  restoreFullAccountJsonBackup,
  type CsvExportFormat,
} from '../services/syncExport.service.js';

export const exportRouter = Router();

/**
 * GET /api/export/vcf
 * 批次匯出篩選後的名片為 vCard 3.0 (.vcf)，支援 unsynced_only=true 增量匯出
 */
exportRouter.get(
  '/vcf',
  asyncHandler(async (req, res) => {
    const userId = req.authUser!.id;
    const filters = listCardsQuerySchema.parse({ ...req.query, limit: 200, offset: 0 });
    const { items } = await cardService.listCards(userId, filters);
    const content = cardsToVCardBatch(items);
    const dateStamp = new Date().toISOString().slice(0, 10);
    const suffix = filters.unsynced_only ? '-new' : '';

    res.setHeader('Content-Type', 'text/vcard; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="namecards${suffix}-${dateStamp}.vcf"`
    );
    res.send(content);
  })
);

/**
 * POST /api/export/mark-phone-synced
 * 將已匯出至手機通訊錄的名片標記為 synced_to_phone_at = NOW()
 */
exportRouter.post(
  '/mark-phone-synced',
  asyncHandler(async (req, res) => {
    const userId = req.authUser!.id;
    const body = z
      .object({
        card_ids: z.array(z.string().uuid()).optional(),
      })
      .parse(req.body ?? {});
    const updated = await cardService.markCardsSyncedToPhone(userId, body.card_ids);
    res.json({ ok: true, updated });
  })
);

/**
 * GET /api/export/vcf/:id
 * 單筆匯出名片為 vCard 3.0 (.vcf)
 */
exportRouter.get(
  '/vcf/:id',
  asyncHandler(async (req, res) => {
    const userId = req.authUser!.id;
    const { id } = uuidParamSchema.parse(req.params);
    const card = await cardService.getCardById(userId, id);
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
 * 匯出多工作表 Excel 備份檔（名片與商工總表 + 互動跟進紀錄 + 收送禮紀錄）
 */
exportRouter.get(
  '/xlsx',
  asyncHandler(async (req, res) => {
    const userId = req.authUser!.id;
    const filters = listCardsQuerySchema.parse({ ...req.query, limit: 200, offset: 0 });
    const { items } = await cardService.listCards(userId, filters);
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

/**
 * GET /api/export/csv?format=google|outlook|crm
 * 針對 Google 通訊錄 / Outlook / Salesforce & HubSpot CRM 客製欄位之 UTF-8 BOM CSV
 */
exportRouter.get(
  '/csv',
  asyncHandler(async (req, res) => {
    const userId = req.authUser!.id;
    const formatParsed = z
      .enum(['google', 'outlook', 'crm'])
      .default('google')
      .parse(req.query.format);
    const filters = listCardsQuerySchema.parse({ ...req.query, limit: 200, offset: 0 });
    const { items } = await cardService.listCards(userId, filters);
    const csv = generateCsvByFormat(formatParsed as CsvExportFormat, items);
    const dateStamp = new Date().toISOString().slice(0, 10);

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="namecards-${formatParsed}-${dateStamp}.csv"`
    );
    res.send(csv);
  })
);

/**
 * GET /api/export/json-backup
 * 匯出當前用戶完整帳號 JSON 備份（名片、圖片、備忘、收送禮、標籤、個人數位名片）
 */
exportRouter.get(
  '/json-backup',
  asyncHandler(async (req, res) => {
    const userId = req.authUser!.id;
    const backup = await buildFullAccountJsonBackup(userId);
    const dateStamp = new Date().toISOString().slice(0, 10);

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="namecardsys-full-backup-${dateStamp}.json"`
    );
    res.send(JSON.stringify(backup, null, 2));
  })
);

/**
 * POST /api/export/json-restore
 * 匯入並還原帳號完整 JSON 備份至當前登入帳號
 */
exportRouter.post(
  '/json-restore',
  asyncHandler(async (req, res) => {
    const userId = req.authUser!.id;
    const result = await restoreFullAccountJsonBackup(userId, req.body);
    res.status(201).json({ ok: true, ...result });
  })
);
