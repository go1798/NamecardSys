import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler, HttpError } from '../middleware/errorHandler.js';
import { issueDownloadTicket } from '../middleware/security.js';
import { listCardsQuerySchema, uuidParamSchema } from '../schemas/validation.js';
import { cardService } from '../services/card.service.js';
import { auditService } from '../services/audit.service.js';
import { cardsToVCardBatch, cardToVCard } from '../services/vcard.service.js';
import { streamExcelBackup } from '../services/excel.service.js';
import {
  restoreFullAccountJsonBackup,
  streamCsvExport,
  streamFullAccountJsonBackup,
  writeStreamChunk,
  type CsvExportFormat,
} from '../services/syncExport.service.js';

export const exportRouter = Router();

function ensureBatchExportAllowed(req: Express.Request): void {
  if (!req.authUser?.allowBatchExport) {
    throw new HttpError(403, '您的帳號目前未開放批次匯出權限，請聯繫系統管理員開通');
  }
}

/**
 * POST /api/export/ticket
 * 核發 60 秒一次性下載憑證（取代網址列暴露長期 Token）
 */
exportRouter.post(
  '/ticket',
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        scope: z.enum(['single', 'batch']).default('batch'),
      })
      .parse(req.body ?? {});

    if (body.scope === 'batch') {
      ensureBatchExportAllowed(req);
    }

    const ticket = issueDownloadTicket(req.authUser!.id, req.authUser!.role);
    res.json({ ticket, expires_in_seconds: 60 });
  })
);

/**
 * GET /api/export/vcf
 * 批次串流匯出篩選後的名片為 vCard 3.0 (.vcf)，支援 unsynced_only=true 增量匯出（Keyset 分頁無 200 筆上限）
 */
exportRouter.get(
  '/vcf',
  asyncHandler(async (req, res) => {
    ensureBatchExportAllowed(req);
    const userId = req.authUser!.id;
    const filters = listCardsQuerySchema.parse({ ...req.query, limit: 200, offset: 0 });
    const dateStamp = new Date().toISOString().slice(0, 10);
    const suffix = filters.unsynced_only ? '-new' : '';

    res.setHeader('Content-Type', 'text/vcard; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="ncs-cards${suffix}-${dateStamp}.vcf"`
    );

    let totalCards = 0;
    for await (const batch of cardService.iterateCardsKeyset(userId, filters, {
      batchSize: 200,
      includeImages: false,
      includeNotes: false,
      includeGifts: false,
      includeIdentities: false,
    })) {
      if (batch.length === 0) continue;
      await writeStreamChunk(res, cardsToVCardBatch(batch));
      totalCards += batch.length;
    }
    res.end();

    void auditService.record({
      userId,
      userEmail: req.authUser!.email,
      action: 'export_vcf',
      detail: { count: totalCards, unsynced_only: Boolean(filters.unsynced_only) },
      req,
    });
  })
);

/**
 * POST /api/export/mark-phone-synced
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
 * 串流匯出多工作表 Excel 備份檔（WorkbookWriter + Keyset 分頁，無 200 筆上限且不佔滿 RAM）
 */
exportRouter.get(
  '/xlsx',
  asyncHandler(async (req, res) => {
    ensureBatchExportAllowed(req);
    const userId = req.authUser!.id;
    const filters = listCardsQuerySchema.parse({ ...req.query, limit: 200, offset: 0 });
    const dateStamp = new Date().toISOString().slice(0, 10);

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="ncs-backup-${dateStamp}.xlsx"`
    );

    const batches = cardService.iterateCardsKeyset(userId, filters, {
      batchSize: 200,
      includeImages: false,
      includeIdentities: false,
    });
    const { totalCards } = await streamExcelBackup(batches, res);

    void auditService.record({
      userId,
      userEmail: req.authUser!.email,
      action: 'export_xlsx',
      detail: { count: totalCards },
      req,
    });
  })
);

/**
 * GET /api/export/csv?format=google|outlook|crm
 */
exportRouter.get(
  '/csv',
  asyncHandler(async (req, res) => {
    ensureBatchExportAllowed(req);
    const userId = req.authUser!.id;
    const formatParsed = z
      .enum(['google', 'outlook', 'crm'])
      .default('google')
      .parse(req.query.format);
    const filters = listCardsQuerySchema.parse({ ...req.query, limit: 200, offset: 0 });
    const dateStamp = new Date().toISOString().slice(0, 10);

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="ncs-${formatParsed}-${dateStamp}.csv"`
    );

    const batches = cardService.iterateCardsKeyset(userId, filters, {
      batchSize: 200,
      includeImages: false,
      includeNotes: false,
      includeGifts: false,
      includeIdentities: false,
    });
    const { totalCards } = await streamCsvExport(formatParsed as CsvExportFormat, batches, res);
    res.end();

    void auditService.record({
      userId,
      userEmail: req.authUser!.email,
      action: `export_csv_${formatParsed}`,
      detail: { count: totalCards },
      req,
    });
  })
);

/**
 * GET /api/export/json-backup
 */
exportRouter.get(
  '/json-backup',
  asyncHandler(async (req, res) => {
    ensureBatchExportAllowed(req);
    const userId = req.authUser!.id;
    const dateStamp = new Date().toISOString().slice(0, 10);

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="ncs-full-backup-${dateStamp}.json"`
    );

    const { cardsCount } = await streamFullAccountJsonBackup(userId, res);
    res.end();

    void auditService.record({
      userId,
      userEmail: req.authUser!.email,
      action: 'export_json_backup',
      detail: { cards: cardsCount },
      req,
    });
  })
);

/**
 * POST /api/export/json-restore
 */
exportRouter.post(
  '/json-restore',
  asyncHandler(async (req, res) => {
    const userId = req.authUser!.id;
    const result = await restoreFullAccountJsonBackup(userId, req.body);
    void auditService.record({
      userId,
      userEmail: req.authUser!.email,
      action: 'restore_json_backup',
      detail: result as unknown as Record<string, unknown>,
      req,
    });
    res.status(201).json({ ok: true, ...result });
  })
);
