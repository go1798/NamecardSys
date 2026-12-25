import type { PhoneEntry, SocialLinks } from '../types/index.js';

export function chunkArray<T>(items: T[], chunkSize: number): T[][] {
  const safeSize = Math.max(1, Math.floor(chunkSize));
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += safeSize) {
    chunks.push(items.slice(i, i + safeSize));
  }
  return chunks;
}

export function toIsoString(val: Date | string | null | undefined): string {
  if (!val) return new Date().toISOString();
  return val instanceof Date ? val.toISOString() : String(val);
}

export function toDateOnlyString(val: Date | string | null | undefined): string | null {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return String(val).slice(0, 10);
}

export function toNullableNumber(val: string | number | null | undefined): number | null {
  if (val === null || val === undefined) return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

export function normalizePhoneDigits(phone: string): string {
  return phone.replace(/\D/g, '');
}

export function mergePhonesUnique(a: PhoneEntry[] = [], b: PhoneEntry[] = []): PhoneEntry[] {
  const seen = new Set<string>();
  const result: PhoneEntry[] = [];
  for (const entry of [...a, ...b]) {
    const num = entry.number?.trim();
    if (!num) continue;
    const digits = normalizePhoneDigits(num);
    const ext = entry.ext?.trim() ?? '';
    const key = `${digits || num.toLowerCase()}#${ext}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({
      type: entry.type || 'other',
      number: num,
      ext: ext || null,
      ...(entry.label ? { label: entry.label } : {}),
    });
  }
  return result;
}

export function mergeStringsUnique(a: string[] = [], b: string[] = []): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of [...a, ...b]) {
    const trimmed = item?.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

export function mergeSocialLinks(
  primary?: SocialLinks | null,
  secondary?: SocialLinks | null
): SocialLinks {
  const pick = (k: keyof SocialLinks): string | null => {
    const pVal = primary?.[k]?.trim();
    if (pVal) return pVal;
    const sVal = secondary?.[k]?.trim();
    if (sVal) return sVal;
    return null;
  };
  return {
    line: pick('line'),
    linkedin: pick('linkedin'),
    wechat: pick('wechat'),
    facebook: pick('facebook'),
    instagram: pick('instagram'),
    whatsapp: pick('whatsapp'),
  };
}

export function mergeMultilineText(primary?: string | null, secondary?: string | null): string | null {
  const p = primary?.trim() || '';
  const s = secondary?.trim() || '';
  if (!p) return s || null;
  if (!s) return p;
  if (p.includes(s)) return p;
  return `${p}\n---\n${s}`;
}
