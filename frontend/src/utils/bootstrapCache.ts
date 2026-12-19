import type { CardRecord, MyProfile, SecuritySettings, TagRecord, UserSummary } from '../types';

export interface CachedBootstrapSnapshot {
  user: UserSummary;
  securitySettings: SecuritySettings;
  cards: CardRecord[];
  tags: TagRecord[];
  profiles: MyProfile[];
  savedAt: string;
}

const LEGACY_LOCALSTORAGE_KEY = 'ncs_bootstrap_cache_v1';
const DB_NAME = 'ncs_local_cache_db';
const DB_VERSION = 1;
const STORE_NAME = 'snapshots';
const SNAPSHOT_KEY = 'bootstrap_full_v2';

/**
 * 清除舊版會把照片降級清空的 localStorage 快取，確保絕不再讀到無圖殘缺快照
 */
export function purgeLegacyBootstrapCache(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(LEGACY_LOCALSTORAGE_KEY);
  } catch {
    // ignore
  }
}

function openCacheDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/**
 * 從瀏覽器 IndexedDB 讀取「100% 含完整名片照片與禮品照片」的本機啟動快照
 */
export async function readFullBootstrapCache(): Promise<CachedBootstrapSnapshot | null> {
  purgeLegacyBootstrapCache();
  const db = await openCacheDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(SNAPSHOT_KEY);
      req.onsuccess = () => {
        const val = req.result as Partial<CachedBootstrapSnapshot> | undefined;
        if (val && val.user && Array.isArray(val.cards) && Array.isArray(val.tags)) {
          resolve(val as CachedBootstrapSnapshot);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
      tx.oncomplete = () => db.close();
      tx.onerror = () => db.close();
    } catch {
      db.close();
      resolve(null);
    }
  });
}

/**
 * 寫入「100% 完整照片」啟動快照至 IndexedDB（容量達數百 MB，永不刪除任何名片圖檔與禮品照片）
 */
export async function writeFullBootstrapCache(snapshot: CachedBootstrapSnapshot): Promise<void> {
  purgeLegacyBootstrapCache();
  const db = await openCacheDb();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(snapshot, SNAPSHOT_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

/**
 * 登出或清理空間時清除 IndexedDB 快取
 */
export async function clearFullBootstrapCache(): Promise<void> {
  purgeLegacyBootstrapCache();
  const db = await openCacheDb();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(SNAPSHOT_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}
