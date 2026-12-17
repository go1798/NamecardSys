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

/**
 * 產生 NamecardSys 多工作表 Excel 備份檔（.xlsx）：
 * - Sheet 1: 名片與商工總表（凍結標題列、資本額設定 #,##0 千分位格式）
 * - Sheet 2: 互動跟進紀錄（凍結標題列）
 */
export async function generateExcelBackup(cards: CardRecord[]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'NamecardSys';
  workbook.created = new Date();

  // =========================================================================
  // Worksheet 1: 名片與商工總表
  // =========================================================================
  const summarySheet = workbook.addWorksheet('名片與商工總表', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  summarySheet.columns = [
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
    { header: '資本總額 (NT$)', key: 'authorized_capital', width: 18 },
    { header: '實收資本額 (NT$)', key: 'paid_in_capital', width: 18 },
    { header: '核准設立日期', key: 'established_date', width: 14 },
    { header: '生日', key: 'birthday', width: 14 },
    { header: '個人喜好／禁忌', key: 'personal_preferences', width: 24 },
    { header: 'AI 信心分數', key: 'ai_confidence', width: 12 },
    { header: '建立時間', key: 'created_at', width: 20 },
  ];

  // 標題列樣式
  const headerRow1 = summarySheet.getRow(1);
  headerRow1.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
  headerRow1.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF1E293B' },
  };
  headerRow1.alignment = { vertical: 'middle', horizontal: 'center' };
  headerRow1.height = 24;

  for (const card of cards) {
    const mobiles = card.phones
      .filter((p) => p.type === 'mobile')
      .map((p) => p.number)
      .join(', ');
    const offices = card.phones
      .filter((p) => p.type !== 'mobile')
      .map((p) => (p.ext ? `${p.number} #${p.ext}` : p.number))
      .join(', ');

    summarySheet.addRow({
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
    });
  }

  // 資本額欄位設定 #,##0 千分位格式
  summarySheet.getColumn('authorized_capital').numFmt = '#,##0';
  summarySheet.getColumn('paid_in_capital').numFmt = '#,##0';
  summarySheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: summarySheet.columns.length },
  };

  // =========================================================================
  // Worksheet 2: 互動跟進紀錄
  // =========================================================================
  const notesSheet = workbook.addWorksheet('互動跟進紀錄', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  notesSheet.columns = [
    { header: '事件日期', key: 'event_date', width: 14 },
    { header: '聯絡人姓名', key: 'full_name', width: 14 },
    { header: '公司名稱', key: 'company_name', width: 28 },
    { header: '互動類型', key: 'note_type', width: 12 },
    { header: '紀錄內容', key: 'content', width: 52 },
    { header: '下次跟進日', key: 'next_followup_date', width: 14 },
    { header: '建立時間', key: 'created_at', width: 20 },
  ];

  const headerRow2 = notesSheet.getRow(1);
  headerRow2.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
  headerRow2.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0F766E' },
  };
  headerRow2.alignment = { vertical: 'middle', horizontal: 'center' };
  headerRow2.height = 24;

  const allNotes = cards
    .flatMap((card) =>
      card.notes.map((note) => ({
        event_date: note.event_date,
        full_name: card.full_name || card.english_name || '未命名',
        company_name: card.company_name || card.company?.official_name || '',
        note_type: NOTE_TYPE_LABEL[note.note_type] ?? note.note_type,
        content: note.content,
        next_followup_date: note.next_followup_date ?? '',
        created_at: note.created_at.slice(0, 19).replace('T', ' '),
      }))
    )
    .sort((a, b) => b.event_date.localeCompare(a.event_date));

  for (const noteRow of allNotes) {
    notesSheet.addRow(noteRow);
  }

  notesSheet.getColumn('content').alignment = { wrapText: true, vertical: 'top' };
  notesSheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: notesSheet.columns.length },
  };

  // =========================================================================
  // Worksheet 3: 收送禮往來紀錄
  // =========================================================================
  const giftsSheet = workbook.addWorksheet('收送禮往來紀錄', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  giftsSheet.columns = [
    { header: '日期', key: 'gift_date', width: 14 },
    { header: '聯絡人姓名', key: 'full_name', width: 14 },
    { header: '公司名稱', key: 'company_name', width: 28 },
    { header: '往來方向', key: 'direction', width: 10 },
    { header: '節日／場合', key: 'occasion', width: 14 },
    { header: '禮品名稱', key: 'gift_name', width: 28 },
    { header: '數量', key: 'quantity', width: 8 },
    { header: '預估金額 (NT$)', key: 'estimated_value', width: 16 },
    { header: '備註', key: 'notes', width: 34 },
  ];

  const headerRow3 = giftsSheet.getRow(1);
  headerRow3.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
  headerRow3.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF9F1239' },
  };
  headerRow3.alignment = { vertical: 'middle', horizontal: 'center' };
  headerRow3.height = 24;

  const allGifts = cards
    .flatMap((card) =>
      (card.gifts ?? []).map((gift) => ({
        gift_date: gift.gift_date,
        full_name: card.full_name || card.english_name || '未命名',
        company_name: card.company_name || card.company?.official_name || '',
        direction: gift.direction === 'sent' ? '送出' : '收到',
        occasion: gift.occasion,
        gift_name: gift.gift_name,
        quantity: gift.quantity,
        estimated_value: gift.estimated_value,
        notes: gift.notes ?? '',
      }))
    )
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
