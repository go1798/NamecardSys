import { useCallback, useEffect, useState } from 'react';
import { clearFullBootstrapCache } from '../utils/bootstrapCache';

export type FontSizeOption = 'normal' | 'large' | 'xlarge';
export type OcrLanguageOption = 'auto' | 'zh-TW' | 'en' | 'ja';
export type SortOrderOption = 'date' | 'name' | 'company';
export type DisplayOrderOption = 'zh_first' | 'en_first' | 'company_first';
export type LockPolicyOption = '30d' | 'session';

export interface UserPreferences {
  autoSaveToContacts: boolean;
  fontSize: FontSizeOption;
  ocrLanguage: OcrLanguageOption;
  promptGroupOnSave: boolean;
  autoDownloadCardImage: boolean;
  sortOrder: SortOrderOption;
  displayOrder: DisplayOrderOption;
  lockPolicy: LockPolicyOption;
  aiCloudConsent: boolean;
}

const PREFS_STORAGE_KEY = 'namecard_prefs_v1';

const DEFAULT_PREFERENCES: UserPreferences = {
  autoSaveToContacts: false,
  fontSize: 'normal',
  ocrLanguage: 'auto',
  promptGroupOnSave: false,
  autoDownloadCardImage: false,
  sortOrder: 'date',
  displayOrder: 'zh_first',
  lockPolicy: '30d',
  aiCloudConsent: true,
};

function readStoredPreferences(): UserPreferences {
  if (typeof window === 'undefined') return DEFAULT_PREFERENCES;
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    return {
      ...DEFAULT_PREFERENCES,
      ...parsed,
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function getStoredLockPolicy(): LockPolicyOption {
  return readStoredPreferences().lockPolicy;
}

export function estimateLocalStorageBytes(): number {
  if (typeof window === 'undefined') return 0;
  let total = 0;
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (!k) continue;
      const v = window.localStorage.getItem(k) || '';
      total += (k.length + v.length) * 2;
    }
  } catch {
    // ignore
  }
  return total;
}

export function formatStorageBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function clearLocalAppCache(): number {
  if (typeof window === 'undefined') return 0;
  const keepKeys = new Set([
    'namecard_auth_token',
    'namecard_theme_mode',
    'namecard_privacy_mode',
    PREFS_STORAGE_KEY,
  ]);
  const toDelete: string[] = [];
  for (let i = 0; i < window.localStorage.length; i++) {
    const k = window.localStorage.key(i);
    if (k && !keepKeys.has(k)) {
      toDelete.push(k);
    }
  }
  for (const k of toDelete) {
    window.localStorage.removeItem(k);
  }
  void clearFullBootstrapCache();
  // 同步清除瀏覽器 Cache Storage（PWA 舊暫存，不影響雲端資料庫）
  if ('caches' in window) {
    void window.caches.keys().then((names) => {
      for (const name of names) void window.caches.delete(name);
    });
  }
  return toDelete.length;
}

export function usePreferences() {
  const [preferences, setPreferences] = useState<UserPreferences>(() => readStoredPreferences());

  useEffect(() => {
    try {
      window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(preferences));
    } catch {
      // ignore storage quota errors
    }

    // 動態套用全站字體縮放比例
    const root = document.documentElement;
    if (preferences.fontSize === 'large') {
      root.style.fontSize = '17.5px';
    } else if (preferences.fontSize === 'xlarge') {
      root.style.fontSize = '19px';
    } else {
      root.style.fontSize = '16px';
    }
  }, [preferences]);

  const updatePreference = useCallback(
    <K extends keyof UserPreferences>(key: K, value: UserPreferences[K]) => {
      setPreferences((prev) => ({ ...prev, [key]: value }));
    },
    []
  );

  return {
    preferences,
    updatePreference,
  };
}
