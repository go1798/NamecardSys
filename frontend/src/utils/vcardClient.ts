import type { CardRecord, PhoneEntry } from '../types';
import { formatCapitalInWan } from './format';

function escapeVCard(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r\n/g, '\\n')
    .replace(/\r/g, '\\n')
    .replace(/\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function phoneTypeToVCard(type: PhoneEntry['type']): string {
  if (type === 'mobile') return 'CELL,VOICE';
  if (type === 'office') return 'WORK,VOICE';
  if (type === 'fax') return 'WORK,FAX';
  return 'VOICE';
}

export function buildVCard30(card: CardRecord): string {
  const lines: string[] = ['BEGIN:VCARD', 'VERSION:3.0'];
  const displayName = card.full_name || card.english_name || card.company_name || '未命名聯絡人';
  lines.push(`FN;CHARSET=UTF-8:${escapeVCard(displayName)}`);

  if (card.full_name && /^[\u4e00-\u9fff]{2,4}$/.test(card.full_name.trim())) {
    const trimmed = card.full_name.trim();
    lines.push(`N;CHARSET=UTF-8:${escapeVCard(trimmed.slice(0, 1))};${escapeVCard(trimmed.slice(1))};;;`);
  } else {
    lines.push(`N;CHARSET=UTF-8:${escapeVCard(displayName)};;;;`);
  }

  if (card.english_name) {
    lines.push(`NICKNAME;CHARSET=UTF-8:${escapeVCard(card.english_name)}`);
  }

  const org = card.company?.official_name || card.company_name;
  if (org || card.department) {
    lines.push(
      `ORG;CHARSET=UTF-8:${org ? escapeVCard(org) : ''};${card.department ? escapeVCard(card.department) : ''}`
    );
  }

  if (card.titles.length > 0) {
    lines.push(`TITLE;CHARSET=UTF-8:${escapeVCard(card.titles.join(' / '))}`);
  }

  for (const phone of card.phones) {
    const num = phone.ext ? `${phone.number},${phone.ext}` : phone.number;
    lines.push(`TEL;TYPE=${phoneTypeToVCard(phone.type)}:${num}`);
  }

  for (const email of card.emails) {
    lines.push(`EMAIL;TYPE=INTERNET,WORK:${escapeVCard(email)}`);
  }

  if (card.website) {
    const url = /^https?:\/\//i.test(card.website) ? card.website : `https://${card.website}`;
    lines.push(`URL:${url}`);
  }

  const addr = card.address || card.company?.registered_address;
  if (addr) {
    lines.push(`ADR;TYPE=WORK;CHARSET=UTF-8:;;${escapeVCard(addr)};;;;`);
  }

  if (card.tags.length > 0) {
    lines.push(`CATEGORIES;CHARSET=UTF-8:${card.tags.map((t) => escapeVCard(t.name)).join(',')}`);
  }

  const noteLines: string[] = [];
  const taxId = card.company_tax_id || card.company?.tax_id;
  if (taxId) noteLines.push(`統一編號：${taxId}`);
  if (card.company?.representative) noteLines.push(`代表人：${card.company.representative}`);
  const capital = card.company?.paid_in_capital ?? card.company?.authorized_capital;
  if (capital) noteLines.push(`資本額：NT$ ${formatCapitalInWan(capital)}`);
  if (card.company?.established_date) noteLines.push(`核准設立日：${card.company.established_date}`);
  if (card.met_at) noteLines.push(`認識場合：${card.met_at}`);
  if (card.tags.length > 0) noteLines.push(`標籤：${card.tags.map((t) => `#${t.name}`).join(' ')}`);

  if (noteLines.length > 0) {
    lines.push(`NOTE;CHARSET=UTF-8:${escapeVCard(noteLines.join('\n'))}`);
  }

  lines.push('END:VCARD');
  return lines.join('\r\n');
}

export function downloadVCardFile(cards: CardRecord[], filename: string): void {
  const content = cards.map(buildVCard30).join('\r\n') + '\r\n';
  const blob = new Blob([content], { type: 'text/vcard;charset=utf-8' });
  triggerBlobDownload(blob, filename);
}

/**
 * 離線範例模式專用的 Excel 相容 CSV 降級匯出（含 UTF-8 BOM）
 */
export function downloadOfflineCsvFallback(cards: CardRecord[], filename: string): void {
  const headers = [
    '姓名',
    '英文名',
    '職稱',
    '公司名稱',
    '統一編號',
    '手機',
    '市話',
    'Email',
    '地址',
    '代表人',
    '實收資本額(NT$)',
    '核准設立日',
    '認識場合',
    '標籤',
  ];

  const escapeCsv = (val: string | number | null | undefined): string => {
    const s = String(val ?? '');
    if (/[",\n\r]/.test(s)) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };

  const rows = cards.map((c) => [
    c.full_name,
    c.english_name,
    c.titles.join(' / '),
    c.company_name,
    c.company_tax_id || c.company?.tax_id || '',
    c.phones
      .filter((p) => p.type === 'mobile')
      .map((p) => p.number)
      .join(' / '),
    c.phones
      .filter((p) => p.type !== 'mobile')
      .map((p) => (p.ext ? `${p.number} #${p.ext}` : p.number))
      .join(' / '),
    c.emails.join(' / '),
    c.address,
    c.company?.representative,
    c.company?.paid_in_capital ?? c.company?.authorized_capital ?? '',
    c.company?.established_date,
    c.met_at,
    c.tags.map((t) => t.name).join(', '),
  ]);

  const csv = '\uFEFF' + [headers, ...rows].map((row) => row.map(escapeCsv).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  triggerBlobDownload(blob, filename);
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
