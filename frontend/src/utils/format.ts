import type { CompanyEntityType, CompanyMatchStatus, NoteType, PhoneType } from '../types';

/**
 * 資本額格式化為「萬元」（例：85000000 -> 8,500 萬元；500000 -> 50 萬元）
 */
export function formatCapitalInWan(capital: number | null | undefined): string {
  if (capital === null || capital === undefined || capital <= 0) return '未揭露';
  const wan = capital / 10000;
  if (wan >= 10000) {
    const yi = wan / 10000;
    return `${wan.toLocaleString('zh-TW', { maximumFractionDigits: 1 })} 萬元（約 ${yi.toFixed(2)} 億）`;
  }
  return `${wan.toLocaleString('zh-TW', { maximumFractionDigits: 1 })} 萬元`;
}

/**
 * 依核准設立日期（YYYY-MM-DD）自動計算成立年資
 */
export function computeCompanyAge(establishedDate: string | null | undefined): string | null {
  if (!establishedDate) return null;
  const parsed = new Date(establishedDate);
  if (Number.isNaN(parsed.getTime())) return null;

  const now = new Date();
  let years = now.getFullYear() - parsed.getFullYear();
  let months = now.getMonth() - parsed.getMonth();
  if (now.getDate() < parsed.getDate()) {
    months -= 1;
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }
  if (years < 0) return '新設立';
  if (years === 0) return `成立 ${Math.max(1, months)} 個月`;
  if (months === 0) return `成立 ${years} 年`;
  return `成立 ${years} 年 ${months} 個月`;
}

export const PHONE_TYPE_LABEL: Record<PhoneType, string> = {
  mobile: '手機',
  office: '公司',
  fax: '傳真',
  other: '其他',
};

export const NOTE_TYPE_META: Record<
  NoteType,
  { label: string; badgeClass: string }
> = {
  meeting: { label: '會面', badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  call: { label: '通話', badgeClass: 'bg-sky-50 text-sky-700 border-sky-200' },
  negotiation: { label: '洽談', badgeClass: 'bg-amber-50 text-amber-700 border-amber-200' },
  followup: { label: '待辦跟進', badgeClass: 'bg-rose-50 text-rose-700 border-rose-200' },
  general: { label: '一般備忘', badgeClass: 'bg-slate-100 text-slate-700 border-slate-200' },
};

export const ENTITY_TYPE_LABEL: Record<CompanyEntityType, string> = {
  company: '公司登記',
  business: '商業（行號）',
  organization: '非營利／公部門',
  foreign: '外商機構',
  unknown: '未分類',
};

export const MATCH_STATUS_META: Record<
  CompanyMatchStatus,
  { label: string; className: string }
> = {
  exact: { label: '統編精準核對', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  fuzzy_matched: { label: '商工智慧比對', className: 'bg-blue-50 text-blue-700 border-blue-200' },
  ambiguous: { label: '多筆同名待確認', className: 'bg-amber-50 text-amber-700 border-amber-200' },
  not_found: { label: '查無商工資料', className: 'bg-slate-100 text-slate-600 border-slate-200' },
  not_applicable: { label: '非商工登記對象', className: 'bg-purple-50 text-purple-700 border-purple-200' },
  unmatched: { label: '尚未比對', className: 'bg-slate-100 text-slate-500 border-slate-200' },
};

export function getGoogleMapsUrl(address: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
}

export function normalizeWebsiteUrl(website: string): string {
  return /^https?:\/\//i.test(website) ? website : `https://${website}`;
}
