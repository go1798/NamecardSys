import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, Loader2, RefreshCw, ScanLine, Tag, X } from 'lucide-react';
import type {
  CandidateCompany,
  CardFilters,
  CardGift,
  CardIdentityRecord,
  CardNote,
  CardRecord,
  MyProfile,
  NoteType,
  SecuritySettings,
  TagRecord,
  UserSummary,
} from './types';
import { DEMO_CARDS, DEMO_PROFILES, DEMO_TAGS } from './data/mockData';
import {
  apiClient,
  getStoredAuthToken,
  setStoredAuthToken,
  type AddIdentityPayload,
  type CreateCardPayload,
  type CreateGiftPayload,
  type HealthStatus,
  type ProfileUpsertPayload,
  type UpdateGiftPayload,
} from './services/api';
import { downloadOfflineCsvFallback, downloadVCardFile } from './utils/vcardClient';
import { exportBirthdaysIcs, getUpcomingBirthdays } from './utils/birthday';
import { useTheme } from './hooks/useTheme';
import { usePreferences } from './hooks/usePreferences';
import { FloatingDock, type AppTab } from './components/FloatingDock';
import { DesktopTopNav } from './components/DesktopTopNav';
import { CardFolderList } from './components/CardFolderList';
import { CardDetail } from './components/CardDetail';
import { HomeView } from './components/HomeView';
import { GroupFilterSheet } from './components/GroupFilterSheet';
import { NotificationSheet } from './components/NotificationSheet';
import { PasscodeLockScreen } from './components/PasscodeLockScreen';
import {
  SecurityWatermarkOverlay,
  useAntiCopyGuard,
  useSiteProtectionGuard,
} from './components/SecurityWatermarkOverlay';
import { checkAntiCloneHost } from './utils/antiCloneGuard';
import { WealthNetworkView } from './components/WealthNetworkView';
import { SettingsView } from './components/SettingsView';
import { ScanModal } from './components/ScanModal';
import { lazyWithRetry } from './utils/lazyWithRetry';
import {
  clearFullBootstrapCache,
  purgeLegacyBootstrapCache,
  readFullBootstrapCache,
  writeFullBootstrapCache,
} from './utils/bootstrapCache';

// 次要彈窗採用具換版自動重整保護的延遲載入（核心導覽列分頁與拍照已併入主包，確保零 404 黑屏）
const ProfileEditorModal = lazyWithRetry(() =>
  import('./components/ProfileEditorModal').then((m) => ({ default: m.ProfileEditorModal }))
);
const ProfileShareSheet = lazyWithRetry(() =>
  import('./components/ProfileShareSheet').then((m) => ({ default: m.ProfileShareSheet }))
);
const VoiceMemoModal = lazyWithRetry(() =>
  import('./components/VoiceMemoModal').then((m) => ({ default: m.VoiceMemoModal }))
);
const PublicProfileView = lazyWithRetry(() =>
  import('./components/PublicProfileView').then((m) => ({ default: m.PublicProfileView }))
);

function dismissBootSplash(): void {
  if (typeof document === 'undefined') return;
  const splash = document.getElementById('ncs-boot-splash');
  if (!splash || splash.dataset.dismissed === '1') return;
  splash.dataset.dismissed = '1';
  splash.classList.add('ncs-splash-out');
  window.setTimeout(() => {
    splash.remove();
  }, 320);
}

function parsePublicProfileSlug(): string | null {
  if (typeof window === 'undefined') return null;
  const match = window.location.hash.match(/^#\/p\/([^/?#]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

function filterCardsLocally(cards: CardRecord[], filters: CardFilters): CardRecord[] {
  const q = filters.q.trim().toLowerCase();
  return cards.filter((c) => {
    if (filters.starred && !c.is_starred) return false;
    if (filters.needs_review && !c.needs_review) return false;
    if (filters.tag_id && !c.tags.some((t) => t.id === filters.tag_id)) return false;
    if (!q) return true;
    const haystack = [
      c.full_name,
      c.english_name,
      c.nickname,
      c.memo,
      c.company_name,
      c.company_tax_id,
      c.company?.official_name,
      c.company?.representative,
      c.company?.tax_id,
      c.met_at,
      c.raw_ocr_text,
      c.personal_preferences,
      ...c.titles,
      ...(c.identities ?? []).flatMap((idn) => [
        idn.company_name,
        idn.company_tax_id,
        idn.department,
        idn.company?.official_name,
        idn.company?.representative,
        idn.company?.tax_id,
        ...idn.titles,
      ]),
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

export function App() {
  const { preference: themePreference, setPreference: setThemePreference } = useTheme();
  const { preferences, updatePreference } = usePreferences();
  const [publicSlug, setPublicSlug] = useState<string | null>(() => parsePublicProfileSlug());

  useEffect(() => {
    const onHashChange = () => setPublicSlug(parsePublicProfileSlug());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const [initializing, setInitializing] = useState(true);
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [authRequired, setAuthRequired] = useState(false);
  const [needsInitialSetup, setNeedsInitialSetup] = useState(false);
  const [currentUser, setCurrentUser] = useState<UserSummary | null>(null);
  const [securitySettings, setSecuritySettings] = useState<SecuritySettings>({
    anti_copy_enabled: false,
    watermark_enabled: false,
  });
  const [webauthnRegistered, setWebauthnRegistered] = useState(false);
  const [health, setHealth] = useState<HealthStatus>({ ok: false });
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [cloudOfflineBanner, setCloudOfflineBanner] = useState(false);
  const [retryingCloud, setRetryingCloud] = useState(false);
  const [postSaveTagCard, setPostSaveTagCard] = useState<CardRecord | null>(null);

  // 進入程式預設停留畫面為「首頁」
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [cards, setCards] = useState<CardRecord[]>([]);
  const [allUnfilteredCards, setAllUnfilteredCards] = useState<CardRecord[]>([]);
  const [tags, setTags] = useState<TagRecord[]>([]);
  const [profiles, setProfiles] = useState<MyProfile[]>([]);
  const [filters, setFilters] = useState<CardFilters>({ q: '' });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const hasFullCacheRef = useRef(false);
  const cloudSyncedOnceRef = useRef(false);
  const [mobileShowDetail, setMobileShowDetail] = useState(false);
  const [openGiftFormHint, setOpenGiftFormHint] = useState(false);
  const [privacyMasked, setPrivacyMasked] = useState(false);

  const [groupSheetOpen, setGroupSheetOpen] = useState(false);
  const [notificationSheetOpen, setNotificationSheetOpen] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [scanInitialStep, setScanInitialStep] = useState<'upload' | 'camera'>('camera');
  const [profileEditorOpen, setProfileEditorOpen] = useState(false);
  const [editingProfile, setEditingProfile] = useState<MyProfile | null>(null);
  const [sharingProfile, setSharingProfile] = useState<{
    profile: MyProfile;
    mode: 'qr' | 'share';
  } | null>(null);
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const [voiceTargetCardId, setVoiceTargetCardId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!initializing || authRequired || Boolean(publicSlug)) {
      // 保留至少極短一幀讓品牌開屏動畫順暢收尾，避免瞬間閃爍
      const t = window.setTimeout(() => dismissBootSplash(), 180);
      return () => window.clearTimeout(t);
    }
  }, [initializing, authRequired, publicSlug]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2600);
  }, []);

  const connectAndLoad = useCallback(async (maxRetries = 2): Promise<boolean> => {
    // 單一極速啟動請求：遇 Render 喚醒或短暫網路波動自動重試（最多 2 次）
    let boot = null;
    for (let attempt = 1; attempt <= maxRetries; attempt += 1) {
      boot = await apiClient.bootstrap(window.location.hostname);
      if (boot && boot.ok) break;
      if (attempt < maxRetries) {
        await new Promise((r) => window.setTimeout(r, 2000));
      }
    }

    if (boot && boot.ok) {
      cloudSyncedOnceRef.current = true;
      setCloudOfflineBanner(false);
      setHealth({
        ok: true,
        ai_configured: boot.ai_configured,
        gemini_model: boot.gemini_model,
        storage_driver: boot.storage_driver,
        auth_enabled: boot.auth_enabled,
        multi_user: true,
        latencyMs: boot.latencyMs,
      });
      setNeedsInitialSetup(Boolean(boot.needs_initial_setup));
      setWebauthnRegistered(Boolean(boot.webauthn_registered));
      if (boot.security_settings) {
        setSecuritySettings(boot.security_settings);
      }

      if (boot.auth_enabled && !boot.authenticated) {
        hasFullCacheRef.current = false;
        void clearFullBootstrapCache();
        setCurrentUser(null);
        setIsDemoMode(false);
        setAuthRequired(true);
        return true;
      }

      const nowTime = new Date().toLocaleTimeString('zh-TW', {
        hour: '2-digit',
        minute: '2-digit',
      });
      setAuthRequired(false);
      setIsDemoMode(false);
      setCurrentUser(boot.user);
      setCards(boot.cards);
      setAllUnfilteredCards(boot.cards);
      setTags(boot.tags);
      setProfiles(boot.profiles);
      setLastSyncedAt(nowTime);
      setSelectedId((prev) =>
        prev && boot.cards.some((c) => c.id === prev) ? prev : (boot.cards[0]?.id ?? null)
      );

      if (boot.user) {
        hasFullCacheRef.current = true;
        void writeFullBootstrapCache({
          user: boot.user,
          securitySettings: boot.security_settings ?? {
            anti_copy_enabled: false,
            watermark_enabled: false,
          },
          cards: boot.cards,
          tags: boot.tags,
          profiles: boot.profiles,
          savedAt: nowTime,
        });
      }
      return true;
    }

    // 若本機 IndexedDB 已有「含完整照片」的快取快照，保留畫面並明確顯示重連提示條
    if (hasFullCacheRef.current) {
      setHealth({ ok: false });
      setCloudOfflineBanner(true);
      return false;
    }

    setHealth({ ok: false });
    setCloudOfflineBanner(false);
    setAuthRequired(false);
    setIsDemoMode(true);
    setCards(DEMO_CARDS);
    setAllUnfilteredCards(DEMO_CARDS);
    setTags(DEMO_TAGS);
    setProfiles(DEMO_PROFILES);
    setSelectedId((prev) =>
      prev && DEMO_CARDS.some((c) => c.id === prev) ? prev : (DEMO_CARDS[0]?.id ?? null)
    );
    return false;
  }, []);

  useEffect(() => {
    if (publicSlug) {
      setInitializing(false);
      return;
    }
    purgeLegacyBootstrapCache();
    let cancelled = false;

    // 1. 先從 IndexedDB 秒讀「含 100% 完整名片與禮品照片」的本機快取
    if (getStoredAuthToken()) {
      void readFullBootstrapCache().then((cached) => {
        if (cancelled || !cached || cloudSyncedOnceRef.current) return;
        hasFullCacheRef.current = true;
        setCurrentUser(cached.user);
        setSecuritySettings(cached.securitySettings);
        setCards(cached.cards);
        setAllUnfilteredCards(cached.cards);
        setTags(cached.tags);
        setProfiles(cached.profiles);
        setLastSyncedAt(cached.savedAt);
        setSelectedId((prev) => prev ?? (cached.cards[0]?.id ?? null));
        setHealth({ ok: true });
        setInitializing(false);
      });
    }

    // 2. 平行向雲端同步最新名片與照片（含自動重試）
    connectAndLoad(2).finally(() => {
      if (!cancelled) setInitializing(false);
    });
    return () => {
      cancelled = true;
    };
  }, [connectAndLoad, publicSlug]);

  // 每次新增／編輯名片、旋轉照片或新增禮品後，自動把最新完整資料與照片寫入 IndexedDB
  useEffect(() => {
    if (isDemoMode || !currentUser || !health.ok || !cloudSyncedOnceRef.current) return;
    const timer = window.setTimeout(() => {
      void writeFullBootstrapCache({
        user: currentUser,
        securitySettings,
        cards: allUnfilteredCards,
        tags,
        profiles,
        savedAt:
          lastSyncedAt ||
          new Date().toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit' }),
      });
    }, 450);
    return () => window.clearTimeout(timer);
  }, [isDemoMode, currentUser, health.ok, securitySettings, allUnfilteredCards, tags, profiles, lastSyncedAt]);

  // 0ms 本機即時過濾（搜尋打字、切星標、切標籤完全不需重新下載雲端 JSON！）
  const visibleCards = useMemo(
    () => filterCardsLocally(allUnfilteredCards, filters),
    [allUnfilteredCards, filters]
  );

  const selectedCard = useMemo(
    () => visibleCards.find((c) => c.id === selectedId) ?? visibleCards[0] ?? null,
    [visibleCards, selectedId]
  );

  const statsSource = isDemoMode ? cards : allUnfilteredCards;
  const starredCount = useMemo(
    () => statsSource.filter((c) => c.is_starred).length,
    [statsSource]
  );
  const reviewCount = useMemo(
    () => statsSource.filter((c) => c.needs_review).length,
    [statsSource]
  );
  const followupCount = useMemo(
    () =>
      statsSource.reduce(
        (acc, c) => acc + c.notes.filter((n) => Boolean(n.next_followup_date)).length,
        0
      ),
    [statsSource]
  );
  const birthdayCount = useMemo(
    () => getUpcomingBirthdays(statsSource, 14).length,
    [statsSource]
  );
  const alertCount = reviewCount + followupCount + birthdayCount;
  const defaultProfile = useMemo(
    () => profiles.find((p) => p.is_default) ?? profiles[0] ?? null,
    [profiles]
  );

  const isNonAdminMember = Boolean(currentUser && currentUser.role !== 'admin' && !isDemoMode);
  const enforceAntiCopy = isNonAdminMember && securitySettings.anti_copy_enabled;
  const enforceWatermark = isNonAdminMember && securitySettings.watermark_enabled;
  const antiCloneStatus = useMemo(() => checkAntiCloneHost(), []);
  useSiteProtectionGuard(Boolean(currentUser && !isDemoMode));
  useAntiCopyGuard(enforceAntiCopy);

  if (antiCloneStatus.blocked) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#0b0b0d] px-6 text-center text-white space-y-4">
        <p className="text-lg font-extrabold tracking-wide">偵測到非官方授權網域</p>
        <p className="max-w-sm text-xs leading-relaxed text-zinc-400">
          為保護您的帳號與名片個資安全，NCS鑫雲人脈系統已停用非官方鏡像或嵌框連線，請返回官方入口使用。
        </p>
        <a
          href={antiCloneStatus.officialUrl}
          className="rounded-full bg-indigo-600 px-6 py-2.5 text-sm font-bold text-white hover:bg-indigo-700"
        >
          前往官方系統
        </a>
      </div>
    );
  }

  // 公開數位名片連結（#/p/:slug）直接免登入展示
  if (publicSlug) {
    return (
      <Suspense
        fallback={
          <div className="flex min-h-screen items-center justify-center bg-[#0b0b0d] text-zinc-300">
            <Loader2 className="h-7 w-7 animate-spin text-indigo-400" />
          </div>
        }
      >
        <PublicProfileView slug={publicSlug} />
      </Suspense>
    );
  }

  if (authRequired) {
    return (
      <PasscodeLockScreen
        needsInitialSetup={needsInitialSetup}
        webauthnRegistered={webauthnRegistered}
        onAuthenticated={(user) => {
          setCurrentUser(user);
          setNeedsInitialSetup(false);
          setAuthRequired(false);
          setInitializing(true);
          connectAndLoad().finally(() => setInitializing(false));
        }}
      />
    );
  }

  const handleOpenQuickCamera = () => {
    setScanInitialStep('camera');
    setScanOpen(true);
  };

  const handleOpenAddModal = () => {
    setScanInitialStep('upload');
    setScanOpen(true);
  };

  const handleSelectCard = (id: string, openGift = false) => {
    setSelectedId(id);
    setOpenGiftFormHint(openGift);
    setActiveTab('cards');
    setMobileShowDetail(true);
  };

  const handleCreateTag = async (name: string, color: string) => {
    if (isDemoMode) {
      const created: TagRecord = { id: crypto.randomUUID(), name, color };
      setTags((prev) => [...prev, created]);
      showToast(`已新增標籤「${name}」`);
      return;
    }
    const created = await apiClient.createTag(name, color);
    setTags((prev) => [...prev, created]);
    showToast(`已新增標籤「${name}」`);
  };

  const handleDeleteTag = async (id: string) => {
    if (!isDemoMode) await apiClient.deleteTag(id);
    setTags((prev) => prev.filter((t) => t.id !== id));
    if (filters.tag_id === id) setFilters((f) => ({ ...f, tag_id: undefined }));
    showToast('已刪除標籤');
  };

  const syncCardPatchInState = (updated: CardRecord) => {
    setCards((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    setAllUnfilteredCards((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
  };

  const handleUpdateCard = async (
    id: string,
    patch: Partial<CardRecord> & { tag_ids?: string[] }
  ) => {
    const applyLocal = (list: CardRecord[]) =>
      list.map((c) => {
        if (c.id !== id) return c;
        const nextTags = patch.tag_ids
          ? tags.filter((t) => patch.tag_ids!.includes(t.id))
          : c.tags;
        const nextReferrer =
          patch.referrer_id !== undefined
            ? patch.referrer_id
              ? (() => {
                  const ref = list.find((r) => r.id === patch.referrer_id);
                  return ref
                    ? { id: ref.id, full_name: ref.full_name, company_name: ref.company_name }
                    : null;
                })()
              : null
            : c.referrer;
        return {
          ...c,
          ...patch,
          tags: nextTags,
          referrer: nextReferrer,
          updated_at: new Date().toISOString(),
        };
      });

    if (isDemoMode) {
      setCards(applyLocal);
      setAllUnfilteredCards(applyLocal);
      showToast('已更新名片資料');
      return;
    }

    // 樂觀更新（0ms 即時反映變更，若雲端儲存失敗則自動還原並清楚提示原因）
    const previousCard = allUnfilteredCards.find((c) => c.id === id) ?? null;
    setCards(applyLocal);
    setAllUnfilteredCards(applyLocal);

    try {
      const updated = await apiClient.updateCard(id, patch);
      syncCardPatchInState(updated);
      showToast('已更新名片資料');
    } catch (err) {
      if (previousCard) {
        syncCardPatchInState(previousCard);
      }
      const msg = err instanceof Error ? err.message : '儲存名片資料失敗，請重試';
      showToast(msg);
      throw err;
    }
  };

  const handleDeleteCard = async (id: string) => {
    if (!isDemoMode) await apiClient.deleteCard(id);
    setCards((prev) => {
      const next = prev.filter((c) => c.id !== id);
      setSelectedId((curr) => (curr === id ? (next[0]?.id ?? null) : curr));
      return next;
    });
    setAllUnfilteredCards((prev) => prev.filter((c) => c.id !== id));
    setMobileShowDetail(false);
    showToast('已刪除名片');
  };

  const handleDeleteBatch = async (ids: string[]) => {
    if (!isDemoMode) await Promise.all(ids.map((id) => apiClient.deleteCard(id)));
    const idSet = new Set(ids);
    setCards((prev) => {
      const next = prev.filter((c) => !idSet.has(c.id));
      setSelectedId((curr) => (curr && idSet.has(curr) ? (next[0]?.id ?? null) : curr));
      return next;
    });
    setAllUnfilteredCards((prev) => prev.filter((c) => !idSet.has(c.id)));
    showToast(`已批次刪除 ${ids.length} 張名片`);
  };

  const handleBatchAssignTags = async (cardIds: string[], tagIds: string[]) => {
    if (cardIds.length === 0 || tagIds.length === 0) return;
    if (!isDemoMode) {
      await apiClient.batchAddTags(cardIds, tagIds);
    }
    const cardSet = new Set(cardIds);
    const assignedTags = tags.filter((t) => tagIds.includes(t.id));
    const applyLocal = (list: CardRecord[]) =>
      list.map((c) => {
        if (!cardSet.has(c.id)) return c;
        const existingIds = new Set(c.tags.map((t) => t.id));
        const merged = [...c.tags];
        for (const t of assignedTags) {
          if (!existingIds.has(t.id)) {
            existingIds.add(t.id);
            merged.push(t);
          }
        }
        return { ...c, tags: merged };
      });
    setCards(applyLocal);
    setAllUnfilteredCards(applyLocal);
    showToast(`已將 ${cardIds.length} 張名片加入 ${assignedTags.length} 個分組`);
  };

  const handleAddIdentityToCard = async (
    targetCardId: string,
    payload: AddIdentityPayload
  ) => {
    if (isDemoMode) {
      const now = new Date().toISOString();
      const applyLocal = (list: CardRecord[]) =>
        list.map((c) => {
          if (c.id !== targetCardId) return c;
          const existingIdentities = c.identities ?? [];
          const newCompany = payload.selected_company
            ? {
                id: crypto.randomUUID(),
                tax_id: payload.selected_company.tax_id,
                official_name: payload.selected_company.official_name,
                entity_type: payload.selected_company.entity_type,
                registration_status: payload.selected_company.registration_status,
                representative: payload.selected_company.representative,
                authorized_capital: payload.selected_company.authorized_capital,
                paid_in_capital: payload.selected_company.paid_in_capital,
                established_date: payload.selected_company.established_date,
                registered_address: payload.selected_company.registered_address,
                business_items: payload.selected_company.business_items,
                match_status: payload.company_match_status ?? ('exact' as const),
                last_synced_at: now,
              }
            : null;
          if (payload.mode === 'replace_primary') {
            const archived: CardIdentityRecord | null = payload.keep_old_as_historical
              ? {
                  id: crypto.randomUUID(),
                  card_id: c.id,
                  company_id: c.company_id,
                  company_name: c.company_name,
                  company_tax_id: c.company_tax_id,
                  titles: c.titles,
                  department: c.department,
                  phones: c.phones,
                  emails: c.emails,
                  website: c.website,
                  address: c.address,
                  front_image_url: c.front_image_url,
                  back_image_url: c.back_image_url,
                  industry_category: c.industry_category,
                  candidate_companies: c.candidate_companies,
                  is_historical: true,
                  sort_order: existingIdentities.length,
                  created_at: now,
                  updated_at: now,
                  company: c.company ?? null,
                }
              : null;
            return {
              ...c,
              company_id: newCompany?.id ?? null,
              company: newCompany,
              company_name: payload.company_name,
              company_tax_id: payload.company_tax_id,
              titles: payload.titles,
              department: payload.department,
              website: payload.website,
              address: payload.address,
              front_image_url: payload.front_image_url ?? c.front_image_url,
              back_image_url: payload.back_image_url ?? c.back_image_url,
              identities: archived ? [...existingIdentities, archived] : existingIdentities,
              updated_at: now,
            };
          }
          const appended: CardIdentityRecord = {
            id: crypto.randomUUID(),
            card_id: c.id,
            company_id: newCompany?.id ?? null,
            company_name: payload.company_name,
            company_tax_id: payload.company_tax_id,
            titles: payload.titles,
            department: payload.department,
            phones: payload.phones,
            emails: payload.emails,
            website: payload.website,
            address: payload.address,
            front_image_url: payload.front_image_url,
            back_image_url: payload.back_image_url,
            industry_category: payload.industry_category,
            candidate_companies: payload.candidate_companies ?? [],
            is_historical: false,
            sort_order: existingIdentities.length,
            created_at: now,
            updated_at: now,
            company: newCompany,
          };
          return {
            ...c,
            identities: [appended, ...existingIdentities],
            updated_at: now,
          };
        });
      setCards(applyLocal);
      setAllUnfilteredCards(applyLocal);
      setSelectedId(targetCardId);
      setActiveTab('cards');
      showToast('已將新名片併入該聯絡人（試用模式）');
      return;
    }

    const updated = await apiClient.addCardIdentity(targetCardId, payload);
    syncCardPatchInState(updated);
    setSelectedId(updated.id);
    setActiveTab('cards');
    showToast(
      payload.mode === 'replace_primary'
        ? `已更新「${updated.full_name || '聯絡人'}」主名片並保留舊身份`
        : `已將新身份名片併入「${updated.full_name || '聯絡人'}」`
    );
  };

  const handleMergeCards = async (primaryCardId: string, secondaryCardIds: string[]) => {
    const cleanSecondaries = secondaryCardIds.filter((id) => id !== primaryCardId);
    if (cleanSecondaries.length === 0) return;

    if (isDemoMode) {
      const now = new Date().toISOString();
      const secSet = new Set(cleanSecondaries);
      const applyLocal = (list: CardRecord[]) => {
        const primary = list.find((c) => c.id === primaryCardId);
        const secs = list.filter((c) => secSet.has(c.id));
        if (!primary || secs.length === 0) return list;
        const addedIdentities: CardIdentityRecord[] = secs.flatMap((s, idx) => [
          {
            id: crypto.randomUUID(),
            card_id: primary.id,
            company_id: s.company_id,
            company_name: s.company_name,
            company_tax_id: s.company_tax_id,
            titles: s.titles,
            department: s.department,
            phones: s.phones,
            emails: s.emails,
            website: s.website,
            address: s.address,
            front_image_url: s.front_image_url,
            back_image_url: s.back_image_url,
            industry_category: s.industry_category,
            candidate_companies: s.candidate_companies,
            is_historical: false,
            sort_order: idx,
            created_at: now,
            updated_at: now,
            company: s.company ?? null,
          },
          ...(s.identities ?? []),
        ]);
        const mergedTagIds = new Set(primary.tags.map((t) => t.id));
        const mergedTags = [...primary.tags];
        for (const s of secs) {
          for (const t of s.tags) {
            if (!mergedTagIds.has(t.id)) {
              mergedTagIds.add(t.id);
              mergedTags.push(t);
            }
          }
        }
        const mergedCard: CardRecord = {
          ...primary,
          is_starred: primary.is_starred || secs.some((s) => s.is_starred),
          tags: mergedTags,
          notes: [...primary.notes, ...secs.flatMap((s) => s.notes)],
          gifts: [...(primary.gifts ?? []), ...secs.flatMap((s) => s.gifts ?? [])],
          identities: [...(primary.identities ?? []), ...addedIdentities],
          updated_at: now,
        };
        return list.filter((c) => !secSet.has(c.id)).map((c) => (c.id === primary.id ? mergedCard : c));
      };
      setCards(applyLocal);
      setAllUnfilteredCards(applyLocal);
      setSelectedId(primaryCardId);
      showToast(`已將 ${cleanSecondaries.length + 1} 張名片合併為同一人`);
      return;
    }

    const merged = await apiClient.mergeCards(primaryCardId, cleanSecondaries);
    const secSet = new Set(cleanSecondaries);
    const applyCloud = (list: CardRecord[]) =>
      list.filter((c) => !secSet.has(c.id)).map((c) => (c.id === merged.id ? merged : c));
    setCards(applyCloud);
    setAllUnfilteredCards(applyCloud);
    setSelectedId(merged.id);
    showToast(`已將 ${cleanSecondaries.length + 1} 張名片合併至「${merged.full_name || '聯絡人'}」`);
  };

  const handlePromoteIdentity = async (cardId: string, identityId: string) => {
    if (isDemoMode) {
      const now = new Date().toISOString();
      const applyLocal = (list: CardRecord[]) =>
        list.map((c) => {
          if (c.id !== cardId) return c;
          const target = (c.identities ?? []).find((idn) => idn.id === identityId);
          if (!target) return c;
          const demoted: CardIdentityRecord = {
            ...target,
            company_id: c.company_id,
            company_name: c.company_name,
            company_tax_id: c.company_tax_id,
            titles: c.titles,
            department: c.department,
            phones: c.phones,
            emails: c.emails,
            website: c.website,
            address: c.address,
            front_image_url: c.front_image_url,
            back_image_url: c.back_image_url,
            industry_category: c.industry_category,
            candidate_companies: c.candidate_companies,
            is_historical: false,
            company: c.company ?? null,
            updated_at: now,
          };
          return {
            ...c,
            company_id: target.company_id,
            company_name: target.company_name,
            company_tax_id: target.company_tax_id,
            titles: target.titles,
            department: target.department,
            phones: target.phones.length > 0 ? target.phones : c.phones,
            emails: target.emails.length > 0 ? target.emails : c.emails,
            website: target.website,
            address: target.address,
            front_image_url: target.front_image_url,
            back_image_url: target.back_image_url,
            industry_category: target.industry_category,
            candidate_companies: target.candidate_companies,
            company: target.company ?? null,
            identities: (c.identities ?? []).map((idn) => (idn.id === identityId ? demoted : idn)),
            updated_at: now,
          };
        });
      setCards(applyLocal);
      setAllUnfilteredCards(applyLocal);
      showToast('已將此名片切換為主身份');
      return;
    }

    const updated = await apiClient.promoteCardIdentity(cardId, identityId);
    syncCardPatchInState(updated);
    showToast('已將此名片設為主身份');
  };

  const handleSplitIdentity = async (cardId: string, identityId: string) => {
    if (isDemoMode) {
      const now = new Date().toISOString();
      const source = allUnfilteredCards.find((c) => c.id === cardId);
      const target = source?.identities?.find((idn) => idn.id === identityId);
      if (!source || !target) return;
      const newCard: CardRecord = {
        ...source,
        id: crypto.randomUUID(),
        company_id: target.company_id,
        company_name: target.company_name,
        company_tax_id: target.company_tax_id,
        titles: target.titles,
        department: target.department,
        phones: target.phones,
        emails: target.emails,
        website: target.website,
        address: target.address,
        front_image_url: target.front_image_url,
        back_image_url: target.back_image_url,
        industry_category: target.industry_category,
        candidate_companies: target.candidate_companies,
        company: target.company ?? null,
        tags: [],
        notes: [],
        gifts: [],
        identities: [],
        created_at: now,
        updated_at: now,
      };
      const applyLocal = (list: CardRecord[]) => [
        newCard,
        ...list.map((c) =>
          c.id === cardId
            ? { ...c, identities: (c.identities ?? []).filter((idn) => idn.id !== identityId) }
            : c
        ),
      ];
      setCards(applyLocal);
      setAllUnfilteredCards(applyLocal);
      showToast('已將此名片拆回獨立聯絡人');
      return;
    }

    const { primary_card, new_card } = await apiClient.splitCardIdentity(cardId, identityId);
    const applyCloud = (list: CardRecord[]) => [
      new_card,
      ...list.map((c) => (c.id === primary_card.id ? primary_card : c)),
    ];
    setCards(applyCloud);
    setAllUnfilteredCards(applyCloud);
    showToast(`已拆回獨立聯絡人「${new_card.full_name || new_card.company_name || '新名片'}」`);
  };

  const handleDeleteIdentity = async (cardId: string, identityId: string) => {
    if (isDemoMode) {
      const applyLocal = (list: CardRecord[]) =>
        list.map((c) =>
          c.id === cardId
            ? { ...c, identities: (c.identities ?? []).filter((idn) => idn.id !== identityId) }
            : c
        );
      setCards(applyLocal);
      setAllUnfilteredCards(applyLocal);
      showToast('已移除此附屬身份名片');
      return;
    }

    const updated = await apiClient.deleteCardIdentity(cardId, identityId);
    syncCardPatchInState(updated);
    showToast('已移除此附屬身份名片');
  };

  const handleSelectCandidate = async (cardId: string, candidate: CandidateCompany) => {
    if (isDemoMode) {
      const applyLocal = (list: CardRecord[]) =>
        list.map((c) =>
          c.id === cardId
            ? {
                ...c,
                company_tax_id: candidate.tax_id ?? c.company_tax_id,
                needs_review: false,
                company: {
                  id: c.company?.id ?? crypto.randomUUID(),
                  tax_id: candidate.tax_id,
                  official_name: candidate.official_name,
                  entity_type: candidate.entity_type,
                  registration_status: candidate.registration_status,
                  representative: candidate.representative,
                  authorized_capital: candidate.authorized_capital,
                  paid_in_capital: candidate.paid_in_capital,
                  established_date: candidate.established_date,
                  registered_address: candidate.registered_address,
                  business_items: candidate.business_items,
                  match_status: 'exact' as const,
                  last_synced_at: new Date().toISOString(),
                },
              }
            : c
        );
      setCards(applyLocal);
      setAllUnfilteredCards(applyLocal);
      showToast(`已切換商工主檔為「${candidate.official_name}」`);
      return;
    }
    const updated = await apiClient.selectCompany(cardId, candidate);
    syncCardPatchInState(updated);
    showToast(`已切換商工主檔為「${candidate.official_name}」`);
  };

  const handleResyncCompany = async (cardId: string) => {
    if (isDemoMode) {
      showToast('試用模式已完成商工資料模擬同步');
      return;
    }
    const updated = await apiClient.resyncCompany(cardId);
    syncCardPatchInState(updated);
    showToast('已重新同步經濟部商工情報');
  };

  const handleAddNote = async (
    cardId: string,
    payload: {
      note_type: NoteType;
      content: string;
      event_date: string;
      next_followup_date: string | null;
    }
  ) => {
    let created: CardNote;
    if (isDemoMode) {
      const now = new Date().toISOString();
      created = {
        id: crypto.randomUUID(),
        card_id: cardId,
        note_type: payload.note_type,
        content: payload.content,
        event_date: payload.event_date,
        next_followup_date: payload.next_followup_date,
        created_at: now,
        updated_at: now,
      };
    } else {
      created = await apiClient.addNote(cardId, payload);
    }
    const apply = (list: CardRecord[]) =>
      list.map((c) => (c.id === cardId ? { ...c, notes: [created, ...c.notes] } : c));
    setCards(apply);
    setAllUnfilteredCards(apply);
    showToast('已新增互動跟進紀錄');
  };

  const handleDeleteNote = async (cardId: string, noteId: string) => {
    if (!isDemoMode) await apiClient.deleteNote(cardId, noteId);
    const apply = (list: CardRecord[]) =>
      list.map((c) =>
        c.id === cardId ? { ...c, notes: c.notes.filter((n) => n.id !== noteId) } : c
      );
    setCards(apply);
    setAllUnfilteredCards(apply);
    showToast('已刪除互動紀錄');
  };

  const handleAddGift = async (cardId: string, payload: CreateGiftPayload) => {
    let created: CardGift;
    if (isDemoMode) {
      const now = new Date().toISOString();
      created = {
        id: crypto.randomUUID(),
        card_id: cardId,
        direction: payload.direction,
        occasion: payload.occasion,
        gift_name: payload.gift_name,
        quantity: payload.quantity ?? 1,
        estimated_value: payload.estimated_value ?? null,
        gift_date: payload.gift_date || now.slice(0, 10),
        photo_url: payload.photo_url ?? null,
        notes: payload.notes ?? null,
        created_at: now,
        updated_at: now,
      };
    } else {
      created = await apiClient.addGift(cardId, payload);
    }
    const apply = (list: CardRecord[]) =>
      list.map((c) => (c.id === cardId ? { ...c, gifts: [created, ...(c.gifts ?? [])] } : c));
    setCards(apply);
    setAllUnfilteredCards(apply);
    setOpenGiftFormHint(false);
    showToast('已新增收送禮紀錄');
  };

  const handleUpdateGift = async (
    cardId: string,
    giftId: string,
    payload: UpdateGiftPayload
  ) => {
    let updated: CardGift | null = null;
    if (isDemoMode) {
      const now = new Date().toISOString();
      const applyLocal = (list: CardRecord[]) =>
        list.map((c) =>
          c.id === cardId
            ? {
                ...c,
                gifts: (c.gifts ?? []).map((g) =>
                  g.id === giftId ? { ...g, ...payload, updated_at: now } : g
                ),
              }
            : c
        );
      setCards(applyLocal);
      setAllUnfilteredCards(applyLocal);
      showToast('已更新收送禮紀錄');
      return;
    }

    updated = await apiClient.updateGift(cardId, giftId, payload);
    const apply = (list: CardRecord[]) =>
      list.map((c) =>
        c.id === cardId
          ? {
              ...c,
              gifts: (c.gifts ?? []).map((g) => (g.id === giftId && updated ? updated : g)),
            }
          : c
      );
    setCards(apply);
    setAllUnfilteredCards(apply);
    showToast('已更新收送禮紀錄');
  };

  const handleDeleteGift = async (cardId: string, giftId: string) => {
    if (!isDemoMode) await apiClient.deleteGift(cardId, giftId);
    const apply = (list: CardRecord[]) =>
      list.map((c) =>
        c.id === cardId
          ? { ...c, gifts: (c.gifts ?? []).filter((g) => g.id !== giftId) }
          : c
      );
    setCards(apply);
    setAllUnfilteredCards(apply);
    showToast('已刪除收送禮紀錄');
  };

  const handleSaveProfile = async (id: string | null, payload: ProfileUpsertPayload) => {
    if (isDemoMode) {
      const now = new Date().toISOString();
      if (id) {
        setProfiles((prev) =>
          prev.map((p) => {
            if (p.id === id) return { ...p, ...payload, updated_at: now };
            return payload.is_default ? { ...p, is_default: false } : p;
          })
        );
      } else {
        const created: MyProfile = {
          id: crypto.randomUUID(),
          slug:
            payload.slug ||
            `card-${Math.random().toString(36).slice(2, 8)}`,
          identity_label: payload.identity_label,
          theme_preset: payload.theme_preset,
          custom_bg_color: payload.custom_bg_color ?? null,
          custom_bg_image_url: payload.custom_bg_image_url ?? null,
          avatar_url: payload.avatar_url ?? null,
          card_front_image_url: payload.card_front_image_url ?? null,
          card_back_image_url: payload.card_back_image_url ?? null,
          full_name: payload.full_name,
          english_name: payload.english_name ?? null,
          title: payload.title ?? null,
          company_name: payload.company_name ?? null,
          company_tax_id: payload.company_tax_id ?? null,
          phones: payload.phones,
          emails: payload.emails,
          website: payload.website ?? null,
          address: payload.address ?? null,
          social_links: payload.social_links,
          bio: payload.bio ?? null,
          is_default: Boolean(payload.is_default),
          is_public: payload.is_public ?? true,
          sort_order: profiles.length,
          created_at: now,
          updated_at: now,
        };
        setProfiles((prev) => [
          ...(payload.is_default ? prev.map((p) => ({ ...p, is_default: false })) : prev),
          created,
        ]);
      }
      showToast('已儲存個人數位名片');
      return;
    }

    if (id) {
      await apiClient.updateProfile(id, payload);
    } else {
      await apiClient.createProfile(payload);
    }
    const fresh = await apiClient.listProfiles();
    setProfiles(fresh.items);
    showToast('已儲存個人數位名片');
  };

  const handleDeleteProfile = async (id: string) => {
    if (!isDemoMode) await apiClient.deleteProfile(id);
    setProfiles((prev) => prev.filter((p) => p.id !== id));
    showToast('已刪除該身份名片');
  };

  const handleImportVcfFile = async (vcfContent: string) => {
    if (isDemoMode) {
      showToast('請先連線雲端後端即可執行 .vcf 批次匯入');
      return;
    }
    try {
      const res = await apiClient.importVcf(vcfContent);
      const fresh = await apiClient.listCards({ q: '' });
      setCards(fresh.items);
      setAllUnfilteredCards(fresh.items);
      showToast(`匯入完成！成功搬入 ${res.imported} 張名片（略過 ${res.skipped} 筆）`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '匯入 .vcf 失敗');
    }
  };

  const runPostSaveAutomations = (savedCard: CardRecord) => {
    // 1. 自動保存到通訊錄（下載單筆 .vcf）
    if (preferences.autoSaveToContacts) {
      if (isDemoMode) {
        downloadVCardFile([savedCard], `${savedCard.full_name || savedCard.english_name || 'contact'}.vcf`);
      } else {
        void apiClient
          .createDownloadTicket('single')
          .then((ticket) => {
            window.open(
              apiClient.getExportVcfUrl({ q: '' }, savedCard.id, { ticket }),
              '_blank',
              'noopener,noreferrer'
            );
          })
          .catch(() => undefined);
      }
    }
    // 2. 自動保存名片圖檔到相簿 / 本機下載
    if (preferences.autoDownloadCardImage && savedCard.front_image_url) {
      const a = document.createElement('a');
      a.href = savedCard.front_image_url;
      a.download = `${savedCard.full_name || savedCard.english_name || 'namecard'}.webp`;
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }
    // 3. 保存名片時彈出分組設置
    if (preferences.promptGroupOnSave && tags.length > 0) {
      setPostSaveTagCard(savedCard);
    }
  };

  const handleSaveNewCard = async (payload: CreateCardPayload) => {
    if (isDemoMode) {
      const now = new Date().toISOString();
      const newCard: CardRecord = {
        id: crypto.randomUUID(),
        company_id: payload.selected_company ? crypto.randomUUID() : null,
        referrer_id: payload.referrer_id ?? null,
        full_name: payload.full_name,
        english_name: payload.english_name,
        nickname: payload.nickname ?? null,
        titles: payload.titles,
        department: payload.department,
        company_name: payload.company_name,
        company_tax_id: payload.company_tax_id,
        phones: payload.phones,
        emails: payload.emails,
        social_links: payload.social_links,
        website: payload.website,
        address: payload.address,
        front_image_url: payload.front_image_url,
        back_image_url: payload.back_image_url,
        crop_corners: null,
        met_at: payload.met_at,
        industry_category: payload.industry_category,
        candidate_companies: payload.candidate_companies ?? [],
        raw_ocr_text: payload.raw_ocr_text ?? null,
        ai_confidence: payload.ai_confidence ?? null,
        is_starred: false,
        needs_review: payload.needs_review ?? false,
        birthday: payload.birthday ?? null,
        birthday_year_known: payload.birthday_year_known ?? true,
        personal_preferences: payload.personal_preferences ?? null,
        memo: payload.memo ?? null,
        created_at: now,
        updated_at: now,
        company: payload.selected_company
          ? {
              id: crypto.randomUUID(),
              tax_id: payload.selected_company.tax_id,
              official_name: payload.selected_company.official_name,
              entity_type: payload.selected_company.entity_type,
              registration_status: payload.selected_company.registration_status,
              representative: payload.selected_company.representative,
              authorized_capital: payload.selected_company.authorized_capital,
              paid_in_capital: payload.selected_company.paid_in_capital,
              established_date: payload.selected_company.established_date,
              registered_address: payload.selected_company.registered_address,
              business_items: payload.selected_company.business_items,
              match_status: payload.company_match_status ?? 'exact',
              last_synced_at: now,
            }
          : null,
        referrer: null,
        tags: tags.filter((t) => (payload.tag_ids ?? []).includes(t.id)),
        notes: [],
        gifts: [],
      };
      setCards((prev) => [newCard, ...prev]);
      setAllUnfilteredCards((prev) => [newCard, ...prev]);
      setSelectedId(newCard.id);
      setActiveTab('cards');
      showToast(`已建立「${newCard.full_name || '新名片'}」（試用模式本機暫存）`);
      runPostSaveAutomations(newCard);
      return newCard;
    }

    const { card, duplicates } = await apiClient.createCard(payload);
    setCards((prev) => [card, ...prev]);
    setAllUnfilteredCards((prev) => [card, ...prev]);
    setSelectedId(card.id);
    setActiveTab('cards');
    showToast(
      duplicates.length > 0
        ? `已建檔，偵測到 ${duplicates.length} 筆疑似重複已標記待複核`
        : `已成功建檔「${card.full_name || '新名片'}」`
    );
    runPostSaveAutomations(card);
    return card;
  };

  const handleReplaceCardImage = async (
    cardId: string,
    imageBlob: Blob,
    dataUrl: string,
    side: 'front' | 'back',
    reanalyze: boolean
  ) => {
    if (isDemoMode) {
      const patch = side === 'front' ? { front_image_url: dataUrl } : { back_image_url: dataUrl };
      await handleUpdateCard(cardId, patch);
      return null;
    }
    const res = await apiClient.replaceCardImage(cardId, imageBlob, side, reanalyze);
    setCards((prev) => prev.map((c) => (c.id === cardId ? res.card : c)));
    setAllUnfilteredCards((prev) => prev.map((c) => (c.id === cardId ? res.card : c)));
    showToast(side === 'front' ? '已更新名片正面圖檔' : '已更新名片背面圖檔');
    return res.extracted;
  };

  const handleExportBatchVcf = (customFilters?: CardFilters) => {
    const activeFilters = customFilters ?? filters;
    const dateStamp = new Date().toISOString().slice(0, 10);
    if (isDemoMode) {
      const target = customFilters ? filterCardsLocally(cards, customFilters) : visibleCards;
      downloadVCardFile(target, `ncs-demo-${dateStamp}.vcf`);
      showToast(`已匯出 ${target.length} 筆聯絡人為 vCard 3.0 (.vcf)`);
      return;
    }
    void apiClient
      .createDownloadTicket('batch')
      .then((ticket) => {
        window.location.href = apiClient.getExportVcfUrl(activeFilters, undefined, { ticket });
      })
      .catch((err) => {
        showToast(err instanceof Error ? err.message : '無法執行批次匯出');
      });
  };

  const handleExportSelectedVcf = (selectedCards: CardRecord[]) => {
    if (currentUser && currentUser.role !== 'admin' && currentUser.allow_batch_export === false) {
      showToast('您的帳號目前未開放批次匯出權限，請聯繫系統管理員');
      return;
    }
    const dateStamp = new Date().toISOString().slice(0, 10);
    downloadVCardFile(selectedCards, `ncs-selected-${dateStamp}.vcf`);
    showToast(`已匯出選取的 ${selectedCards.length} 筆聯絡人 (.vcf)`);
  };

  const handleExportSingleVcf = (card: CardRecord) => {
    if (isDemoMode) {
      downloadVCardFile([card], `${card.full_name || card.english_name || 'contact'}.vcf`);
      showToast(`已匯出「${card.full_name || '聯絡人'}」vCard 3.0`);
      return;
    }
    void apiClient
      .createDownloadTicket('single')
      .then((ticket) => {
        window.location.href = apiClient.getExportVcfUrl(filters, card.id, { ticket });
      })
      .catch((err) => {
        showToast(err instanceof Error ? err.message : '無法匯出聯絡人');
      });
  };

  const handleExportXlsx = (customFilters?: CardFilters) => {
    const activeFilters = customFilters ?? filters;
    const dateStamp = new Date().toISOString().slice(0, 10);
    if (isDemoMode) {
      const target = customFilters ? filterCardsLocally(cards, customFilters) : visibleCards;
      downloadOfflineCsvFallback(target, `ncs-demo-${dateStamp}.csv`);
      showToast('試用模式已匯出 Excel 相容 CSV 備份');
      return;
    }
    void apiClient
      .createDownloadTicket('batch')
      .then((ticket) => {
        window.location.href = apiClient.getExportXlsxUrl(activeFilters, ticket);
      })
      .catch((err) => {
        showToast(err instanceof Error ? err.message : '無法匯出 Excel');
      });
  };

  const handleRetryCloudConnection = async () => {
    const ok = await connectAndLoad();
    showToast(ok ? '已成功連線雲端 API 與 PostgreSQL！' : '尚未連線到雲端後端，維持範例試用模式');
    return ok;
  };

  if (initializing) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 bg-[#f5f5f7] text-slate-600 dark:bg-[#0b0b0d] dark:text-zinc-300">
        <Loader2 className="h-7 w-7 animate-spin text-indigo-500" />
        <p className="text-sm font-medium">正在載入 NCS鑫雲人脈系統...</p>
      </div>
    );
  }

  return (
    <div
      className={`ncs-protected-app flex h-dvh w-full flex-col overflow-hidden bg-[#f5f5f7] text-slate-900 dark:bg-[#0b0b0d] dark:text-[#f5f5f7] ${
        enforceAntiCopy ? 'select-none' : ''
      }`}
    >
      {/* 動態個人斜紋防竄改浮水印（MutationObserver 自癒＋異常上報稽核） */}
      <SecurityWatermarkOverlay
        enabled={enforceWatermark}
        label={currentUser?.email || ''}
        onTamperDetected={(detail) => {
          void apiClient.reportSecurityAlert('watermark_tampered', detail);
        }}
      />
      {/* 電腦／平板版頂部橫向導覽列（>= 768px 固定常駐顯示，手機版改顯示底部懸浮導覽列） */}
      <DesktopTopNav
        activeTab={activeTab}
        onTabChange={(tab) => {
          setActiveTab(tab);
          setMobileShowDetail(false);
        }}
        onQuickScan={handleOpenAddModal}
        onOpenNotifications={() => setNotificationSheetOpen(true)}
        alertCount={alertCount}
        currentUser={currentUser}
        defaultProfile={defaultProfile}
        isDemoMode={isDemoMode}
      />

      {/* 雲端暫時離線提示條（明確告知正使用本機快取並提供一鍵重連同步） */}
      {cloudOfflineBanner && (
        <div className="flex items-center justify-between gap-2 border-b border-amber-500/30 bg-amber-500/15 px-4 py-2 text-xs font-medium text-amber-900 dark:text-amber-200">
          <span>目前顯示本機快取資料，雲端連線暫時中斷</span>
          <button
            type="button"
            disabled={retryingCloud}
            onClick={() => {
              setRetryingCloud(true);
              void handleRetryCloudConnection().finally(() => setRetryingCloud(false));
            }}
            className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-amber-700 disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={`h-3 w-3 ${retryingCloud ? 'animate-spin' : ''}`} />
            {retryingCloud ? '同步中...' : '重新同步雲端'}
          </button>
        </div>
      )}

      {/* 分頁 1：首頁（我的多重身份數位名片 + 語音 AI 摘要 + 掃描） */}
      {activeTab === 'home' && (
        <div className="flex-1 overflow-y-auto">
          <HomeView
            cards={statsSource}
            tags={tags}
            profiles={profiles}
            alertCount={alertCount}
            onQuickSearch={(kw) => {
              setFilters({ q: kw });
              setMobileShowDetail(false);
              setActiveTab('cards');
            }}
            onOpenNotifications={() => setNotificationSheetOpen(true)}
            onEditProfile={(p) => {
              setEditingProfile(p);
              setProfileEditorOpen(true);
            }}
            onShareProfile={(profile, mode) => setSharingProfile({ profile, mode })}
            onGoToFolder={(preset) => {
              setFilters({
                q: '',
                starred: preset?.starred,
                needs_review: preset?.needs_review,
                tag_id: preset?.tag_id,
              });
              setMobileShowDetail(false);
              setActiveTab('cards');
            }}
            onSelectCard={(id) => handleSelectCard(id, false)}
          />
        </div>
      )}

      {/* 分頁 2：名片夾（手機單欄縮圖清單 / 桌面左右雙欄，鎖定內部獨立捲動不推擠頂部導覽列） */}
      {activeTab === 'cards' && (
        <div className="mx-auto grid w-full max-w-[1520px] flex-1 min-h-0 overflow-hidden grid-cols-1 grid-rows-[minmax(0,1fr)] lg:grid-cols-[410px_1fr]">
          <div
            className={`min-h-0 h-full overflow-hidden ${
              mobileShowDetail ? 'hidden lg:block' : 'block'
            }`}
          >
            <CardFolderList
              cards={visibleCards}
              allCardsCount={statsSource.length}
              tags={tags}
              filters={filters}
              selectedId={selectedCard?.id ?? null}
              sortOrder={preferences.sortOrder}
              displayOrder={preferences.displayOrder}
              isDemoMode={isDemoMode}
              alertCount={alertCount}
              birthdayCount={birthdayCount}
              reviewCount={reviewCount}
              followupCount={followupCount}
              onFiltersChange={setFilters}
              onSelectCard={(id) => handleSelectCard(id, false)}
              onOpenNotifications={() => setNotificationSheetOpen(true)}
              onOpenGroupSheet={() => setGroupSheetOpen(true)}
              onOpenAddModal={handleOpenAddModal}
              onOpenSettings={() => setActiveTab('settings')}
              onToggleStar={(card) =>
                void handleUpdateCard(card.id, { is_starred: !card.is_starred })
              }
              onExportSingleVcf={handleExportSingleVcf}
              onExportSelectedVcf={handleExportSelectedVcf}
              onDeleteCard={handleDeleteCard}
              onDeleteBatch={handleDeleteBatch}
              onMergeCards={handleMergeCards}
              onBatchAssignTags={handleBatchAssignTags}
              onCreateTag={handleCreateTag}
            />
          </div>

          <div
            className={`min-h-0 h-full overflow-hidden flex-col ${
              mobileShowDetail ? 'flex' : 'hidden lg:flex'
            }`}
          >
            {mobileShowDetail && (
              <div className="sticky top-0 z-20 flex items-center justify-between border-b border-slate-200/80 bg-[#f5f5f7]/90 px-4 py-3 backdrop-blur-xl lg:hidden dark:border-white/10 dark:bg-[#0b0b0d]/90">
                <button
                  type="button"
                  onClick={() => setMobileShowDetail(false)}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600 dark:text-indigo-400 cursor-pointer"
                >
                  <ArrowLeft className="h-4 w-4" />
                  名片夾
                </button>
                <span className="truncate max-w-[60%] text-sm font-bold text-slate-900 dark:text-white">
                  {selectedCard?.full_name || selectedCard?.english_name || '名片詳情'}
                </span>
                <span className="w-12" />
              </div>
            )}

            {selectedCard ? (
              <CardDetail
                card={selectedCard}
                allCards={statsSource}
                allTags={tags}
                privacyMasked={privacyMasked}
                isDemoMode={isDemoMode}
                openGiftFormHint={openGiftFormHint}
                onUpdateCard={handleUpdateCard}
                onDeleteCard={handleDeleteCard}
                onSelectCandidate={handleSelectCandidate}
                onResyncCompany={handleResyncCompany}
                onAddNote={handleAddNote}
                onDeleteNote={handleDeleteNote}
                onAddGift={handleAddGift}
                onUpdateGift={handleUpdateGift}
                onDeleteGift={handleDeleteGift}
                onOpenVoiceForCard={(cardId) => {
                  setVoiceTargetCardId(cardId);
                  setVoiceModalOpen(true);
                }}
                onExportSingleVcf={handleExportSingleVcf}
                onSelectReferrerCard={(id) => handleSelectCard(id, false)}
                onPromoteIdentity={handlePromoteIdentity}
                onSplitIdentity={handleSplitIdentity}
                onDeleteIdentity={handleDeleteIdentity}
                onReplaceCardImage={handleReplaceCardImage}
              />
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-slate-400 dark:text-zinc-500">
                <ScanLine className="h-12 w-12 mb-3 opacity-35" />
                <p className="text-base font-semibold text-slate-600 dark:text-zinc-300">
                  尚未選擇名片
                </p>
                <p className="mt-1 text-xs">
                  點選左側名片即可檢視完整資料、商工情報與收送禮紀錄，或點擊底部相機立即掃描。
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 分頁 3：人財網 */}
      {activeTab === 'wealth' && (
        <div className="flex-1 overflow-y-auto">
          <WealthNetworkView
            cards={statsSource}
            isDemoMode={isDemoMode}
            onAddGift={handleAddGift}
            onUpdateGift={handleUpdateGift}
            onSelectCard={handleSelectCard}
          />
        </div>
      )}

      {/* 分頁 4：設定 */}
      {activeTab === 'settings' && (
        <div className="flex-1 overflow-y-auto">
          <SettingsView
            currentUser={currentUser}
            onUserUpdated={setCurrentUser}
            defaultProfile={defaultProfile}
            cards={statsSource}
            tags={tags}
            themePreference={themePreference}
            onThemeChange={setThemePreference}
            preferences={preferences}
            onPreferenceChange={updatePreference}
            privacyMasked={privacyMasked}
            onPrivacyMaskChange={setPrivacyMasked}
            isDemoMode={isDemoMode}
            health={health}
            lastSyncedAt={lastSyncedAt}
            birthdayCount={birthdayCount}
            followupCount={followupCount}
            onRetryCloudConnection={handleRetryCloudConnection}
            onRefreshAll={async () => {
              await connectAndLoad();
            }}
            onEditDefaultProfile={() => {
              setEditingProfile(defaultProfile);
              setProfileEditorOpen(true);
            }}
            onQuickScan={handleOpenQuickCamera}
            onExportXlsx={handleExportXlsx}
            onExportVcf={handleExportBatchVcf}
            onExportBirthdaysIcs={() => {
              const cnt = exportBirthdaysIcs(statsSource);
              showToast(cnt > 0 ? `已匯出 ${cnt} 位壽星行事曆 (.ics)` : '尚無名片填寫生日');
            }}
            onImportVcfFile={handleImportVcfFile}
            onCreateTag={handleCreateTag}
            onDeleteTag={handleDeleteTag}
            onLockNow={() => {
              hasFullCacheRef.current = false;
              cloudSyncedOnceRef.current = false;
              void clearFullBootstrapCache();
              setStoredAuthToken('');
              setCurrentUser(null);
              setAuthRequired(true);
              void apiClient
                .checkAuthStatus(window.location.hostname)
                .then((s) => {
                  setWebauthnRegistered(Boolean(s.webauthn_registered));
                  setNeedsInitialSetup(Boolean(s.needs_initial_setup));
                })
                .catch(() => {});
            }}
            onToast={showToast}
          />
        </div>
      )}

      {/* 底部懸浮毛玻璃導覽列 */}
      {!(activeTab === 'cards' && mobileShowDetail) && (
        <FloatingDock
          activeTab={activeTab}
          onTabChange={(tab) => {
            setActiveTab(tab);
            setMobileShowDetail(false);
          }}
          onQuickScan={handleOpenQuickCamera}
          alertCount={alertCount}
        />
      )}

      {/* 各項彈出層與工作視窗 */}
      <GroupFilterSheet
        isOpen={groupSheetOpen}
        filters={filters}
        tags={tags}
        totalCount={statsSource.length}
        starredCount={starredCount}
        reviewCount={reviewCount}
        onSelect={setFilters}
        onCreateTag={handleCreateTag}
        onClose={() => setGroupSheetOpen(false)}
      />

      <NotificationSheet
        isOpen={notificationSheetOpen}
        cards={statsSource}
        onSelectCard={handleSelectCard}
        onClose={() => setNotificationSheetOpen(false)}
      />

      {scanOpen && (
        <ScanModal
          isOpen={scanOpen}
          initialStep={scanInitialStep}
          isDemoMode={isDemoMode}
          tags={tags}
          existingCards={statsSource}
          ocrLanguage={preferences.ocrLanguage}
          aiCloudConsent={preferences.aiCloudConsent}
          onClose={() => setScanOpen(false)}
          onSaveCard={handleSaveNewCard}
          onAddIdentityToCard={handleAddIdentityToCard}
        />
      )}

      {/* 建檔後快速分組彈窗（當「保存名片時彈出分組設置」開啟時觸發） */}
      {postSaveTagCard && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={() => setPostSaveTagCard(null)}
        >
          <div
            className="w-full max-w-sm rounded-t-3xl border border-slate-200 bg-white p-5 pb-8 shadow-2xl sm:rounded-3xl sm:pb-5 dark:border-white/10 dark:bg-[#1c1c1e]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <Tag className="h-4 w-4 text-indigo-500" />
                為「{postSaveTagCard.full_name || '新名片'}」設定分組標籤
              </h3>
              <button
                type="button"
                onClick={() => setPostSaveTagCard(null)}
                className="rounded-full p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-wrap gap-2 py-2">
              {tags.map((tag) => {
                const liveCard =
                  allUnfilteredCards.find((c) => c.id === postSaveTagCard.id) ?? postSaveTagCard;
                const active = liveCard.tags.some((t) => t.id === tag.id);
                return (
                  <button
                    key={tag.id}
                    type="button"
                    onClick={() => {
                      const nextIds = active
                        ? liveCard.tags.filter((t) => t.id !== tag.id).map((t) => t.id)
                        : [...liveCard.tags.map((t) => t.id), tag.id];
                      void handleUpdateCard(liveCard.id, { tag_ids: nextIds });
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                      active
                        ? 'border-indigo-500 bg-indigo-600 text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-zinc-200'
                    }`}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: active ? '#fff' : tag.color }}
                    />
                    {tag.name}
                    {active && <Check className="h-3 w-3" />}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setPostSaveTagCard(null)}
              className="mt-4 w-full rounded-2xl bg-slate-900 py-2.5 text-xs font-bold text-white dark:bg-white dark:text-slate-950 cursor-pointer"
            >
              完成分組設定
            </button>
          </div>
        </div>
      )}

      {profileEditorOpen && (
        <Suspense fallback={null}>
          <ProfileEditorModal
            isOpen={profileEditorOpen}
            isDemoMode={isDemoMode}
            profiles={profiles}
            initialProfile={editingProfile}
            onSave={handleSaveProfile}
            onDelete={handleDeleteProfile}
            onClose={() => setProfileEditorOpen(false)}
          />
        </Suspense>
      )}

      {sharingProfile && (
        <Suspense fallback={null}>
          <ProfileShareSheet
            profile={sharingProfile.profile}
            initialMode={sharingProfile.mode}
            onClose={() => setSharingProfile(null)}
            onToast={showToast}
          />
        </Suspense>
      )}

      {voiceModalOpen && (
        <Suspense fallback={null}>
          <VoiceMemoModal
            isOpen={voiceModalOpen}
            isDemoMode={isDemoMode}
            cards={statsSource}
            defaultCardId={voiceTargetCardId}
            onSaveNote={handleAddNote}
            onSaveGift={handleAddGift}
            onClose={() => setVoiceModalOpen(false)}
          />
        </Suspense>
      )}

      {/* Toast 提示訊息 */}
      {toast && (
        <div className="fixed top-5 left-1/2 z-[70] -translate-x-1/2 rounded-full border border-white/15 bg-slate-900/95 px-4 py-2 text-xs font-semibold text-white shadow-xl backdrop-blur dark:bg-white dark:text-slate-950">
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
