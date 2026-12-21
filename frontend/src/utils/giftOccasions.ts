import { useCallback, useEffect, useState } from 'react';

export const DEFAULT_GIFT_OCCASIONS = [
  '春節',
  '端午',
  '中秋',
  '生日',
  '開幕／升遷',
  '拜訪伴手禮',
  '婚喪喜慶',
  '其他',
];

const STORAGE_KEY = 'ncs_gift_occasions_v1';
const SYNC_EVENT = 'ncs:gift-occasions-changed';

export function readGiftOccasions(): string[] {
  if (typeof window === 'undefined') return [...DEFAULT_GIFT_OCCASIONS];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [...DEFAULT_GIFT_OCCASIONS];
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      const cleaned = parsed
        .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
        .map((v) => v.trim());
      if (cleaned.length > 0) return Array.from(new Set(cleaned));
    }
  } catch {
    // ignore
  }
  return [...DEFAULT_GIFT_OCCASIONS];
}

function saveGiftOccasions(next: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event(SYNC_EVENT));
  } catch {
    // ignore
  }
}

/**
 * 禮尚往來「場合」共用自訂 Hook：
 * 支援自由新增／刪除場合，並於名片詳情頁與人財網之間即時同步。
 */
export function useGiftOccasions() {
  const [occasions, setOccasions] = useState<string[]>(() => readGiftOccasions());

  useEffect(() => {
    const onSync = () => setOccasions(readGiftOccasions());
    window.addEventListener(SYNC_EVENT, onSync);
    window.addEventListener('storage', onSync);
    return () => {
      window.removeEventListener(SYNC_EVENT, onSync);
      window.removeEventListener('storage', onSync);
    };
  }, []);

  const addOccasion = useCallback((rawName: string): { ok: boolean; name?: string } => {
    const name = rawName.trim().slice(0, 32);
    if (!name) return { ok: false };
    const current = readGiftOccasions();
    if (current.includes(name)) return { ok: true, name };
    const next = [...current, name];
    setOccasions(next);
    saveGiftOccasions(next);
    return { ok: true, name };
  }, []);

  const removeOccasion = useCallback((name: string): boolean => {
    const current = readGiftOccasions();
    if (current.length <= 1) return false; // 至少保留 1 個場合防呆
    const next = current.filter((o) => o !== name);
    if (next.length === 0) return false;
    setOccasions(next);
    saveGiftOccasions(next);
    return true;
  }, []);

  return {
    occasions,
    addOccasion,
    removeOccasion,
  };
}
