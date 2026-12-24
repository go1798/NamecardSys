import type { PhoneEntry } from '../types/index.js';
import type { CreateCardInput } from '../schemas/validation.js';
import { sanitizeTaxId } from './geminiVision.service.js';

function decodeQuotedPrintable(input: string): string {
  const cleaned = input.replace(/=\r?\n/g, '');
  const bytes: number[] = [];
  for (let i = 0; i < cleaned.length; i++) {
    if (cleaned[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(cleaned.slice(i + 1, i + 3))) {
      bytes.push(parseInt(cleaned.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      bytes.push(cleaned.charCodeAt(i));
    }
  }
  return Buffer.from(bytes).toString('utf-8');
}

function unescapeVCard(val: string): string {
  return val
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\')
    .trim();
}

function parseBirthday(raw: string): { birthday: string | null; yearKnown: boolean } {
  const s = raw.trim();
  // --MM-DD or --MMDD (RFC 6350 yearless birthday)
  const noYear = s.match(/^--(\d{2})-?(\d{2})$/);
  if (noYear) {
    return { birthday: `2000-${noYear[1]}-${noYear[2]}`, yearKnown: false };
  }
  // YYYY-MM-DD or YYYYMMDD
  const full = s.match(/^(\d{4})-?(\d{2})-?(\d{2})/);
  if (full) {
    return { birthday: `${full[1]}-${full[2]}-${full[3]}`, yearKnown: true };
  }
  return { birthday: null, yearKnown: true };
}

/**
 * 解析標準 vCard 2.1 / 3.0 / 4.0（.vcf）批次檔案，回傳可直接入庫的 CreateCardInput 陣列
 * 支援 CamCard / 名片全能王、蒙恬名片王、iPhone / Android / macOS 通訊錄匯出格式
 */
export function parseVcfToCards(vcfContent: string): CreateCardInput[] {
  // Unfold RFC folded lines (\r\n + space/tab)
  const unfolded = vcfContent
    .replace(/=\r?\n/g, '=\n')
    .replace(/\r\n[ \t]/g, '')
    .replace(/\n[ \t]/g, '');

  const blocks = unfolded.match(/BEGIN:VCARD[\s\S]*?END:VCARD/gi) ?? [];
  const results: CreateCardInput[] = [];

  for (const block of blocks) {
    const lines = block.split(/\r?\n/).filter(Boolean);

    let fullName: string | null = null;
    let englishName: string | null = null;
    let companyName: string | null = null;
    let department: string | null = null;
    let taxId: string | null = null;
    const titles: string[] = [];
    const phones: PhoneEntry[] = [];
    const emails: string[] = [];
    let website: string | null = null;
    let address: string | null = null;
    let metAt: string | null = null;
    let birthday: string | null = null;
    let birthdayYearKnown = true;
    const noteLines: string[] = [];
    const social = {
      line: null as string | null,
      linkedin: null as string | null,
      wechat: null as string | null,
      facebook: null as string | null,
      instagram: null as string | null,
      whatsapp: null as string | null,
    };

    for (const line of lines) {
      const colonIdx = line.indexOf(':');
      if (colonIdx === -1) continue;

      const left = line.slice(0, colonIdx);
      let rawVal = line.slice(colonIdx + 1);
      const upperLeft = left.toUpperCase();

      if (upperLeft.includes('QUOTED-PRINTABLE')) {
        rawVal = decodeQuotedPrintable(rawVal);
      }

      const propName = upperLeft.split(';')[0].replace(/^ITEM\d+\./, '');

      if (propName === 'FN') {
        const val = unescapeVCard(rawVal);
        if (val) fullName = val;
      } else if (propName === 'N' && !fullName) {
        const parts = rawVal.split(';').map(unescapeVCard).filter(Boolean);
        if (parts.length > 0) {
          fullName = /^[\u4e00-\u9fff]/.test(parts[0]) ? parts.join('') : parts.reverse().join(' ');
        }
      } else if (propName === 'NICKNAME') {
        const val = unescapeVCard(rawVal);
        if (val) englishName = val;
      } else if (propName === 'ORG') {
        const parts = rawVal.split(';').map(unescapeVCard).filter(Boolean);
        if (parts[0]) companyName = parts[0];
        if (parts[1]) department = parts[1];
      } else if (propName === 'TITLE') {
        const val = unescapeVCard(rawVal);
        if (val) {
          for (const t of val.split(/[/,，]/).map((s) => s.trim()).filter(Boolean)) {
            if (!titles.includes(t)) titles.push(t);
          }
        }
      } else if (propName === 'TEL') {
        const cleanNum = unescapeVCard(rawVal);
        if (!cleanNum) continue;
        const [numPart, extPart] = cleanNum.split(/[,;#]/);
        let type: PhoneEntry['type'] = 'other';
        if (upperLeft.includes('FAX')) type = 'fax';
        else if (upperLeft.includes('CELL') || /^(\+?886-?)?0?9\d{2}/.test(numPart.replace(/\s/g, ''))) {
          type = 'mobile';
        } else if (upperLeft.includes('WORK')) {
          type = 'office';
        }
        phones.push({
          type,
          number: numPart.trim(),
          ext: extPart?.trim() || null,
        });
      } else if (propName === 'EMAIL') {
        const em = unescapeVCard(rawVal);
        if (em && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em) && !emails.includes(em)) {
          emails.push(em);
        }
      } else if (propName === 'URL') {
        const url = unescapeVCard(rawVal);
        if (url && !website) website = url;
      } else if (propName === 'ADR') {
        const parts = rawVal.split(';').map(unescapeVCard).filter(Boolean);
        if (parts.length > 0 && !address) {
          address = parts.join(' ');
        }
      } else if (propName === 'BDAY') {
        const parsed = parseBirthday(rawVal);
        if (parsed.birthday) {
          birthday = parsed.birthday;
          birthdayYearKnown = parsed.yearKnown;
        }
      } else if (propName === 'NOTE') {
        const note = unescapeVCard(rawVal);
        if (note) {
          noteLines.push(note);
          const taxMatch = note.match(/(?:統一編號|統編|Tax\s*ID)[：:\s]*([0-9]{8})/i);
          if (taxMatch && !taxId) taxId = sanitizeTaxId(taxMatch[1]);
          const metMatch = note.match(/認識場合[：:\s]*([^\n]+)/);
          if (metMatch && !metAt) metAt = metMatch[1].trim();
          const lineMatch = note.match(/LINE[：:\s]*([^\s\n]+)/i);
          if (lineMatch && !social.line) social.line = lineMatch[1].trim();
        }
      }
    }

    if (!fullName && !companyName && phones.length === 0 && emails.length === 0) {
      continue;
    }

    results.push({
      full_name: fullName,
      english_name: englishName,
      nickname: null,
      titles,
      department,
      company_name: companyName,
      company_sort_name: null,
      company_tax_id: taxId,
      phones,
      emails,
      social_links: social,
      website,
      address,
      front_image_url: null,
      back_image_url: null,
      crop_corners: null,
      met_at: metAt,
      industry_category: null,
      referrer_id: null,
      candidate_companies: [],
      selected_company: null,
      raw_ocr_text: noteLines.length > 0 ? noteLines.join('\n') : null,
      ai_confidence: null,
      is_starred: false,
      needs_review: false,
      birthday,
      birthday_year_known: birthdayYearKnown,
      personal_preferences: null,
      memo: null,
      tag_ids: [],
      skip_moea_lookup: true, // 批次匯入數百張時略過即時外部 API 以避免逾時
    });
  }

  return results;
}
