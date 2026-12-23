export interface SearchContactItem {
  id: string;
  name: string;
  en?: string;
  nick?: string;
  company?: string;
  title?: string;
  phone?: string;
  email?: string;
  tax_id?: string;
  tags?: string[];
  extra_cards?: number;
  starred?: boolean;
}

export interface SearchContactsResponse {
  total: number;
  shown: number;
  items: SearchContactItem[];
}

export interface ContactDetailResponse {
  id: string;
  name: string;
  en?: string;
  nick?: string;
  titles?: string[];
  dept?: string;
  company?: string;
  tax_id?: string;
  phones?: string[];
  emails?: string[];
  social?: Record<string, string>;
  website?: string;
  address?: string;
  met_at?: string;
  industry?: string;
  birthday?: string;
  prefs?: string;
  memo?: string;
  referrer?: string;
  starred?: boolean;
  tags?: string[];
  identities?: Array<{
    company?: string;
    tax_id?: string;
    titles?: string[];
    dept?: string;
    phones?: string[];
    emails?: string[];
    historical?: boolean;
  }>;
  company_gov?: {
    name?: string;
    tax_id?: string;
    status?: string;
    rep?: string;
    capital?: string;
    est?: string;
    items?: string[];
  };
  recent_notes?: Array<{
    date?: string;
    type?: string;
    text?: string;
    followup?: string;
  }>;
  recent_gifts?: Array<{
    date?: string;
    dir?: string;
    occasion?: string;
    item?: string;
    qty?: number;
    value_ntd?: number;
    notes?: string;
  }>;
}

export interface RemindersResponse {
  window_days?: number;
  birthdays?: Array<{
    id: string;
    name: string;
    company?: string;
    mmdd: string;
    in_days: number;
    prefs?: string;
    last_gift?: string;
  }>;
  followups?: Array<{
    card_id: string;
    name: string;
    company?: string;
    due?: string;
    type?: string;
    text?: string;
  }>;
}

export interface GiftsResponse {
  total: number;
  shown: number;
  amounts_included: boolean;
  items: Array<{
    card_id: string;
    name: string;
    company?: string;
    date?: string;
    dir?: string;
    occasion?: string;
    item?: string;
    qty?: number;
    value_ntd?: number;
    notes?: string;
  }>;
}

const NOTE_TYPE_ZH: Record<string, string> = {
  meeting: '會面',
  call: '通話',
  negotiation: '洽談',
  followup: '跟進',
  memo: '備忘',
};

/**
 * 將搜尋結果轉成極精簡純文字（比原始 JSON 省約 50%~60% Token）
 */
export function formatSearchContactsText(data: SearchContactsResponse): string {
  if (!data.items || data.items.length === 0) {
    return '查無符合的名片。';
  }
  const lines: string[] = [
    data.total > data.shown
      ? `共 ${data.total} 筆（顯示前 ${data.shown} 筆，可縮小關鍵字或調高 limit）：`
      : `共 ${data.total} 筆：`,
  ];

  data.items.forEach((c, idx) => {
    const parts: string[] = [];
    const nameLabel = [
      c.starred ? '★' : '',
      c.name,
      c.en ? `(${c.en})` : '',
      c.nick ? `/${c.nick}` : '',
    ]
      .filter(Boolean)
      .join('');
    parts.push(nameLabel);

    const org = [c.company, c.title].filter(Boolean).join('·');
    if (org) parts.push(org);
    if (c.phone) parts.push(c.phone);
    if (c.email) parts.push(c.email);
    if (c.tax_id) parts.push(`統編:${c.tax_id}`);
    if (c.tags?.length) parts.push(`#${c.tags.join(' #')}`);
    if (c.extra_cards) parts.push(`+${c.extra_cards}身份`);
    parts.push(`id:${c.id}`);
    lines.push(`${idx + 1}. ${parts.join(' | ')}`);
  });

  return lines.join('\n');
}

export function formatContactDetailText(c: ContactDetailResponse): string {
  const lines: string[] = [];
  const head = [
    c.starred ? '★' : '',
    c.name,
    c.en ? ` (${c.en})` : '',
    c.nick ? ` [${c.nick}]` : '',
  ].join('');
  lines.push(`聯絡人: ${head}`);

  const orgParts = [
    c.company,
    c.dept,
    c.titles?.length ? c.titles.join('/') : '',
    c.tax_id ? `統編:${c.tax_id}` : '',
  ].filter(Boolean);
  if (orgParts.length) lines.push(`職稱公司: ${orgParts.join(' · ')}`);
  if (c.phones?.length) lines.push(`電話: ${c.phones.join(', ')}`);
  if (c.emails?.length) lines.push(`信箱: ${c.emails.join(', ')}`);

  if (c.social && Object.keys(c.social).length > 0) {
    const s = Object.entries(c.social)
      .map(([k, v]) => `${k}:${v}`)
      .join(', ');
    lines.push(`社群: ${s}`);
  }
  if (c.website) lines.push(`網站: ${c.website}`);
  if (c.address) lines.push(`地址: ${c.address}`);
  if (c.birthday) lines.push(`生日: ${c.birthday}`);
  if (c.met_at) lines.push(`認識場合: ${c.met_at}`);
  if (c.industry) lines.push(`產業: ${c.industry}`);
  if (c.referrer) lines.push(`引薦人: ${c.referrer}`);
  if (c.tags?.length) lines.push(`分組: ${c.tags.join(', ')}`);
  if (c.prefs) lines.push(`喜好: ${c.prefs}`);
  if (c.memo) lines.push(`備註: ${c.memo}`);

  if (c.identities?.length) {
    lines.push('其他名片身份:');
    for (const idn of c.identities) {
      const segs = [
        idn.historical ? '[歷史]' : '',
        idn.company,
        idn.dept,
        idn.titles?.join('/'),
        idn.tax_id ? `統編:${idn.tax_id}` : '',
        idn.phones?.join(','),
        idn.emails?.join(','),
      ].filter(Boolean);
      lines.push(`- ${segs.join(' | ')}`);
    }
  }

  if (c.company_gov) {
    const g = c.company_gov;
    const segs = [
      g.name,
      g.status,
      g.rep ? `代表人:${g.rep}` : '',
      g.capital ? `資本額:${g.capital}` : '',
      g.est ? `設立:${g.est}` : '',
    ].filter(Boolean);
    if (segs.length) lines.push(`商工情報: ${segs.join(' | ')}`);
    if (g.items?.length) lines.push(`營業項目(前3): ${g.items.join('、')}`);
  }

  if (c.recent_notes?.length) {
    lines.push('近期互動:');
    for (const n of c.recent_notes) {
      const t = (n.type && NOTE_TYPE_ZH[n.type]) || n.type || '備忘';
      const fu = n.followup ? ` (跟進:${n.followup})` : '';
      lines.push(`- ${n.date || ''} [${t}] ${n.text || ''}${fu}`);
    }
  }

  if (c.recent_gifts?.length) {
    lines.push('近期收送禮:');
    for (const g of c.recent_gifts) {
      const qty = g.qty ? `×${g.qty}` : '';
      const val = g.value_ntd !== undefined ? ` NT$${g.value_ntd.toLocaleString('en-US')}` : '';
      const note = g.notes ? ` (${g.notes})` : '';
      lines.push(`- ${g.date || ''} [${g.dir}/${g.occasion}] ${g.item}${qty}${val}${note}`);
    }
  }

  return lines.join('\n');
}

export function formatRemindersText(data: RemindersResponse): string {
  const sections: string[] = [];

  if (data.birthdays !== undefined) {
    if (data.birthdays.length === 0) {
      sections.push('壽星: 期間內無壽星');
    } else {
      const bLines = [`壽星 (${data.birthdays.length} 位):`];
      for (const b of data.birthdays) {
        const when =
          b.in_days === 0
            ? '今天'
            : b.in_days > 0
              ? `${b.in_days}天後`
              : `${Math.abs(b.in_days)}天前`;
        const segs = [
          `${b.name}${b.company ? ` (${b.company})` : ''}`,
          `${b.mmdd} ${when}`,
          b.prefs ? `喜好:${b.prefs}` : '',
          b.last_gift ? `上次送:${b.last_gift}` : '',
          `id:${b.id}`,
        ].filter(Boolean);
        bLines.push(`- ${segs.join(' | ')}`);
      }
      sections.push(bLines.join('\n'));
    }
  }

  if (data.followups !== undefined) {
    if (data.followups.length === 0) {
      sections.push('待跟進: 期間內無排程');
    } else {
      const fLines = [`待跟進 (${data.followups.length} 筆):`];
      for (const f of data.followups) {
        const t = (f.type && NOTE_TYPE_ZH[f.type]) || f.type || '';
        const segs = [
          f.due || '',
          `${f.name}${f.company ? ` (${f.company})` : ''}`,
          t ? `[${t}]` : '',
          f.text || '',
          `id:${f.card_id}`,
        ].filter(Boolean);
        fLines.push(`- ${segs.join(' | ')}`);
      }
      sections.push(fLines.join('\n'));
    }
  }

  return sections.join('\n\n') || '目前無提醒事項。';
}

export function formatGiftsText(data: GiftsResponse): string {
  if (!data.items || data.items.length === 0) {
    return '查無符合的收送禮紀錄。';
  }
  const lines: string[] = [
    data.total > data.shown
      ? `收送禮共 ${data.total} 筆（顯示前 ${data.shown} 筆）：`
      : `收送禮共 ${data.total} 筆：`,
  ];
  for (const g of data.items) {
    const qty = g.qty ? `×${g.qty}` : '';
    const val = g.value_ntd !== undefined ? ` NT$${g.value_ntd.toLocaleString('en-US')}` : '';
    const note = g.notes ? ` | ${g.notes}` : '';
    const who = `${g.name}${g.company ? `(${g.company})` : ''}`;
    lines.push(
      `- ${g.date || ''} [${g.dir}/${g.occasion}] ${who} · ${g.item}${qty}${val}${note} | card:${g.card_id}`
    );
  }
  return lines.join('\n');
}
