import type { Writable } from 'node:stream';
import ExcelJS from 'exceljs';
import type { CardRecord, NoteType } from '../types/index.js';

const NOTE_TYPE_LABEL: Record<NoteType, string> = {
  meeting: '會面',
  call: '通話',
  negotiation: '洽談',
  followup: '待辦跟進',
  general: '一般備忘',
};

const ENTITY_TYPE_LABEL: Record<string, string> = {
  company: '公司',
  business: '商業／行號',
  organization: '非營利／機關組織',
  foreign: '外商',
  unknown: '未分類',
};

const SUMMARY_COLUMNS: Partial<ExcelJS.Column>[] = [
  { header: '重點', key: 'is_starred', width: 7 },
  { header: '待複核', key: 'needs_review', width: 8 },
  { header: '姓名', key: 'full_name', width: 14 },
  { header: '英文名', key: 'english_name', width: 18 },
  { header: '職稱', key: 'titles', width: 22 },
  { header: '部門', key: 'department', width: 16 },
  { header: '名片公司名稱', key: 'company_name', width: 28 },
  { header: '統一編號', key: 'tax_id', width: 12 },
  { header: '手機', key: 'mobile', width: 16 },
  { header: '市話／分機', key: 'office', width: 20 },
  { header: 'Email', key: 'emails', width: 28 },
  { header: '網址', key: 'website', width: 26 },
  { header: '地址', key: 'address', width: 34 },
  { header: '標籤', key: 'tags', width: 20 },
  { header: '產業分類', key: 'industry_category', width: 16 },
  { header: '認識場合', key: 'met_at', width: 24 },
  { header: '引薦人', key: 'referrer', width: 14 },
  { header: '商工登記全銜', key: 'official_name', width: 28 },
  { header: '組織型態', key: 'entity_type', width: 14 },
  { header: '登記狀態', key: 'registration_status', width: 14 },
  { header: '代表人', key: 'representative', width: 14 },
  { header: '資本總額 (NT$)', key: 'authorized_capital', width: 18, style: { numFmt: '#,##0' } },
  { header: '實收資本額 (NT$)', key: 'paid_in_capital', width: 18, style: { numFmt: '#,##0' } },
  { header: '核准設立日期', key: 'established_date', width: 14 },
  { header: '生日', key: 'birthday', width: 14 },
  { header: '個人喜好／禁忌', key: 'personal_preferences', width: 24 },
  { header: 'AI 信心分數', key: 'ai_confidence', width: 12 },
  { header: '建立時間', key: 'created_at', width: 20 },
];

const NOTES_COLUMNS: Partial<ExcelJS.Column>[] = [
  { header: '事件日期', key: 'event_date', width: 14 },
  { header: '聯絡人姓名', key: 'full_name', width: 14 },
  { header: '公司名稱', key: 'company_name', width: 28 },
  { header: '互動類型', key: 'note_type', width: 12 },
  { header: '紀錄內容', key: 'content', width: 52 },
  { header: '下次跟進日', key: 'next_followup_date', width: 14 },
  { header: '建立時間', key: 'created_at', width: 20 },
];

const GIFTS_COLUMNS: Partial<ExcelJS.Column>[] = [
  { header: '日期', key: 'gift_date', width: 14 },
  { header: '聯絡人姓名', key: 'full_name', width: 14 },
  { header: '公司名稱', key: 'company_name', width: 28 },
  { header: '往來方向', key: 'direction', width: 10 },
  { header: '節日／場合', key: 'occasion', width: 14 },
  { header: '禮品名稱', key: 'gift_name', width: 28 },
  { header: '數量', key: 'quantity', width: 8 },
  { header: '預估金額 (NT$)', key: 'estimated_value', width: 16, style: { numFmt: '#,##0' } },
  { header: '備註', key: 'notes', width: 34 },
];

function buildSummaryRowData(card: CardRecord) {
  const mobiles = card.phones
    .filter((p) => p.type === 'mobile')
    .map((p) => p.number)
    .join(', ');
  const offices = card.phones
    .filter((p) => p.type !== 'mobile')
    .map((p) => (p.ext ? `${p.number} #${p.ext}` : p.number))
    .join(', ');

  return {
    is_starred: card.is_starred ? '★' : '',
    needs_review: card.needs_review ? '是' : '',
    full_name: card.full_name ?? '',
    english_name: card.english_name ?? '',
    titles: card.titles.join(' / '),
    department: card.department ?? '',
    company_name: card.company_name ?? '',
    tax_id: card.company_tax_id ?? card.company?.tax_id ?? '',
    mobile: mobiles,
    office: offices,
    emails: card.emails.join(', '),
    website: card.website ?? '',
    address: card.address ?? '',
    tags: card.tags.map((t) => t.name).join(', '),
    industry_category: card.industry_category ?? '',
    met_at: card.met_at ?? '',
    referrer: card.referrer?.full_name ?? '',
    official_name: card.company?.official_name ?? '',
    entity_type: card.company ? (ENTITY_TYPE_LABEL[card.company.entity_type] ?? '') : '',
    registration_status: card.company?.registration_status ?? '',
    representative: card.company?.representative ?? '',
    authorized_capital: card.company?.authorized_capital ?? null,
    paid_in_capital: card.company?.paid_in_capital ?? null,
    established_date: card.company?.established_date ?? '',
    birthday: card.birthday
      ? card.birthday_year_known
        ? card.birthday
        : card.birthday.slice(5)
      : '',
    personal_preferences: card.personal_preferences ?? '',
    ai_confidence: card.ai_confidence !== null ? Math.round(card.ai_confidence * 100) + '%' : '',
    created_at: card.created_at.slice(0, 19).replace('T', ' '),
  };
}

function extractNoteRows(card: CardRecord) {
  return card.notes.map((note) => ({
    event_date: note.event_date,
    full_name: card.full_name || card.english_name || '未命名',
    company_name: card.company_name || card.company?.official_name || '',
    note_type: NOTE_TYPE_LABEL[note.note_type] ?? note.note_type,
    content: note.content,
    next_followup_date: note.next_followup_date ?? '',
    created_at: note.created_at.slice(0, 19).replace('T', ' '),
  }));
}

function extractGiftRows(card: CardRecord) {
  return (card.gifts ?? []).map((gift) => ({
    gift_date: gift.gift_date,
    full_name: card.full_name || card.english_name || '未命名',
    company_name: card.company_name || card.company?.official_name || '',
    direction: gift.direction === 'sent' ? '送出' : '收到',
    occasion: gift.occasion,
    gift_name: gift.gift_name,
    quantity: gift.quantity,
    estimated_value: gift.estimated_value,
    notes: gift.notes ?? '',
  }));
}

function styleHeaderRow(row: ExcelJS.Row, bgArgb: string): void {
  row.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
  row.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: bgArgb },
  };
  row.alignment = { vertical: 'middle', horizontal: 'center' };
  row.height = 24;
}

/**
 * 產生 NamecardSys 多工作表 Excel 備份檔（Buffer 版本，供單元測試與小量同步使用）
 */
export async function generateExcelBackup(cards: CardRecord[]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'NamecardSys';
  workbook.created = new Date();

  const summarySheet = workbook.addWorksheet('名片與商工總表', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  summarySheet.columns = SUMMARY_COLUMNS;
  styleHeaderRow(summarySheet.getRow(1), 'FF1E293B');

  for (const card of cards) {
    summarySheet.addRow(buildSummaryRowData(card));
  }

  summarySheet.getColumn('authorized_capital').numFmt = '#,##0';
  summarySheet.getColumn('paid_in_capital').numFmt = '#,##0';
  summarySheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: summarySheet.columns.length },
  };

  const notesSheet = workbook.addWorksheet('互動跟進紀錄', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  notesSheet.columns = NOTES_COLUMNS;
  styleHeaderRow(notesSheet.getRow(1), 'FF0F766E');

  const allNotes = cards
    .flatMap(extractNoteRows)
    .sort((a, b) => b.event_date.localeCompare(a.event_date));
  for (const noteRow of allNotes) {
    notesSheet.addRow(noteRow);
  }
  notesSheet.getColumn('content').alignment = { wrapText: true, vertical: 'top' };
  notesSheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: notesSheet.columns.length },
  };

  const giftsSheet = workbook.addWorksheet('收送禮往來紀錄', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  giftsSheet.columns = GIFTS_COLUMNS;
  styleHeaderRow(giftsSheet.getRow(1), 'FF9F1239');

  const allGifts = cards
    .flatMap(extractGiftRows)
    .sort((a, b) => b.gift_date.localeCompare(a.gift_date));
  for (const giftRow of allGifts) {
    giftsSheet.addRow(giftRow);
  }
  giftsSheet.getColumn('estimated_value').numFmt = '#,##0';
  giftsSheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: giftsSheet.columns.length },
  };

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

/**
 * 串流版 Excel 匯出（ExcelJS WorkbookWriter）：
 * 搭配 Keyset 分頁邊查邊寫出，不將完整活頁簿與 CardRecord[] 堆疊在記憶體中，消除千筆以上 OOM 風險
 */
export async function streamExcelBackup(
  batches: AsyncIterable<CardRecord[]>,
  writable: Writable
): Promise<{ totalCards: number }> {
  const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
    stream: writable,
    useSharedStrings: false,
    useStyles: true,
  });
  workbook.creator = 'NamecardSys';
  workbook.created = new Date();

  const summarySheet = workbook.addWorksheet('名片與商工總表', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  summarySheet.columns = SUMMARY_COLUMNS;
  const headerRow1 = summarySheet.getRow(1);
  styleHeaderRow(headerRow1, 'FF1E293B');
  headerRow1.commit();

  const allNotes: ReturnType<typeof extractNoteRows> = [];
  const allGifts: ReturnType<typeof extractGiftRows> = [];
  let totalCards = 0;

  for await (const batch of batches) {
    for (const card of batch) {
      totalCards += 1;
      const row = summarySheet.addRow(buildSummaryRowData(card));
      row.commit();
      if (card.notes.length > 0) allNotes.push(...extractNoteRows(card));
      if (card.gifts && card.gifts.length > 0) allGifts.push(...extractGiftRows(card));
    }
  }
  summarySheet.commit();

  const notesSheet = workbook.addWorksheet('互動跟進紀錄', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  notesSheet.columns = NOTES_COLUMNS;
  const headerRow2 = notesSheet.getRow(1);
  styleHeaderRow(headerRow2, 'FF0F766E');
  headerRow2.commit();

  allNotes.sort((a, b) => b.event_date.localeCompare(a.event_date));
  for (const noteRow of allNotes) {
    const row = notesSheet.addRow(noteRow);
    row.getCell('content').alignment = { wrapText: true, vertical: 'top' };
    row.commit();
  }
  notesSheet.commit();

  const giftsSheet = workbook.addWorksheet('收送禮往來紀錄', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  giftsSheet.columns = GIFTS_COLUMNS;
  const headerRow3 = giftsSheet.getRow(1);
  styleHeaderRow(headerRow3, 'FF9F1239');
  headerRow3.commit();

  allGifts.sort((a, b) => b.gift_date.localeCompare(a.gift_date));
  for (const giftRow of allGifts) {
    const row = giftsSheet.addRow(giftRow);
    row.commit();
  }
  giftsSheet.commit();

  await workbook.commit();
  return { totalCards };
}
