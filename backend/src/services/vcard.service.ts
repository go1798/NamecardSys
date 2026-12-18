import type { CardRecord, PhoneEntry } from '../types/index.js';

/**
 * RFC 2426 (vCard 3.0) 特殊字元跳脫：反斜線、分號、逗號、換行
 */
export function escapeVCardValue(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r\n/g, '\\n')
    .replace(/\r/g, '\\n')
    .replace(/\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function formatCapitalWan(capital: number | null | undefined): string | null {
  if (!capital || capital <= 0) return null;
  const wan = capital / 10000;
  return `${wan.toLocaleString('zh-TW', { maximumFractionDigits: 1 })} 萬元`;
}

function mapPhoneVCardType(type: PhoneEntry['type']): string {
  switch (type) {
    case 'mobile':
      return 'CELL,VOICE';
    case 'office':
      return 'WORK,VOICE';
    case 'fax':
      return 'WORK,FAX';
    default:
      return 'VOICE';
  }
}

/**
 * 單筆名片轉 vCard 3.0 (.vcf) 字串（嚴格採用 \r\n 換行以相容 iPhone / Android / macOS 通訊錄）
 */
export function cardToVCard(card: CardRecord): string {
  const lines: string[] = ['BEGIN:VCARD', 'VERSION:3.0'];

  const displayName = card.full_name || card.english_name || card.company_name || '未命名聯絡人';
  lines.push(`FN;CHARSET=UTF-8:${escapeVCardValue(displayName)}`);

  // 姓名拆解：中文姓名（姓在前、名在後）或英文名
  if (card.full_name && /^[\u4e00-\u9fff]{2,4}$/.test(card.full_name.trim())) {
    const trimmed = card.full_name.trim();
    const family = trimmed.slice(0, 1);
    const given = trimmed.slice(1);
    lines.push(`N;CHARSET=UTF-8:${escapeVCardValue(family)};${escapeVCardValue(given)};;;`);
  } else {
    lines.push(`N;CHARSET=UTF-8:${escapeVCardValue(displayName)};;;;`);
  }

  const nickVal = card.nickname || card.english_name;
  if (nickVal) {
    lines.push(`NICKNAME;CHARSET=UTF-8:${escapeVCardValue(nickVal)}`);
  }

  const orgName = card.company?.official_name || card.company_name;
  if (orgName || card.department) {
    const orgParts = [
      orgName ? escapeVCardValue(orgName) : '',
      card.department ? escapeVCardValue(card.department) : '',
    ];
    lines.push(`ORG;CHARSET=UTF-8:${orgParts.join(';')}`);
  }

  if (card.titles.length > 0) {
    lines.push(`TITLE;CHARSET=UTF-8:${escapeVCardValue(card.titles.join(' / '))}`);
  }

  for (const phone of card.phones) {
    const telType = mapPhoneVCardType(phone.type);
    const telValue = phone.ext ? `${phone.number},${phone.ext}` : phone.number;
    lines.push(`TEL;TYPE=${telType}:${telValue}`);
  }

  for (const email of card.emails) {
    lines.push(`EMAIL;TYPE=INTERNET,WORK:${escapeVCardValue(email)}`);
  }

  if (card.website) {
    const normalizedUrl = /^https?:\/\//i.test(card.website)
      ? card.website
      : `https://${card.website}`;
    lines.push(`URL:${normalizedUrl}`);
  }

  const addr = card.address || card.company?.registered_address;
  if (addr) {
    lines.push(`ADR;TYPE=WORK;CHARSET=UTF-8:;;${escapeVCardValue(addr)};;;;`);
  }

  if (card.birthday) {
    if (card.birthday_year_known) {
      lines.push(`BDAY:${card.birthday}`);
    } else {
      lines.push(`BDAY:--${card.birthday.slice(5).replace('-', '')}`);
    }
  }

  if (card.tags.length > 0) {
    const cats = card.tags.map((t) => escapeVCardValue(t.name)).join(',');
    lines.push(`CATEGORIES;CHARSET=UTF-8:${cats}`);
  }

  // 整合商工情報、統編、代表人、資本額、認識場合與標籤寫入 NOTE 欄位
  const noteLines: string[] = [];
  const taxId = card.company_tax_id || card.company?.tax_id;
  if (taxId) noteLines.push(`統一編號：${taxId}`);
  if (card.company?.representative) noteLines.push(`代表人：${card.company.representative}`);
  const paidIn = formatCapitalWan(card.company?.paid_in_capital ?? card.company?.authorized_capital);
  if (paidIn) noteLines.push(`資本額：NT$ ${paidIn}`);
  if (card.company?.established_date) noteLines.push(`核准設立日：${card.company.established_date}`);
  if (card.company?.registration_status) {
    noteLines.push(`登記狀態：${card.company.registration_status}`);
  }
  if (card.met_at) noteLines.push(`認識場合：${card.met_at}`);
  if (card.referrer?.full_name) noteLines.push(`引薦人：${card.referrer.full_name}`);
  if (card.social_links?.line) noteLines.push(`LINE：${card.social_links.line}`);
  if (card.social_links?.linkedin) noteLines.push(`LinkedIn：${card.social_links.linkedin}`);
  if (card.social_links?.wechat) noteLines.push(`WeChat：${card.social_links.wechat}`);
  if (card.personal_preferences) {
    noteLines.push(`喜好與禁忌：${card.personal_preferences}`);
  }
  if (card.memo) {
    noteLines.push(`備註：${card.memo}`);
  }
  if (card.tags.length > 0) {
    noteLines.push(`標籤：${card.tags.map((t) => `#${t.name}`).join(' ')}`);
  }

  if (noteLines.length > 0) {
    lines.push(`NOTE;CHARSET=UTF-8:${escapeVCardValue(noteLines.join('\n'))}`);
  }

  lines.push(`REV:${new Date(card.updated_at).toISOString()}`);
  lines.push('END:VCARD');

  return lines.join('\r\n');
}

/**
 * 批次匯出多筆名片為單一 .vcf 檔案內容
 */
export function cardsToVCardBatch(cards: CardRecord[]): string {
  return cards.map(cardToVCard).join('\r\n') + '\r\n';
}
