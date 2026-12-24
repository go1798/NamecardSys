import { useCallback, useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

// 模組層全域暫存，避免使用者進到「設定」頁之前就錯過瀏覽器觸發的 beforeinstallprompt 事件
let cachedInstallPrompt: BeforeInstallPromptEvent | null = null;
const promptListeners = new Set<() => void>();

let globalListenerInitialized = false;

export function initPwaInstallListener(): void {
  if (typeof window === 'undefined' || globalListenerInitialized) return;
  globalListenerInitialized = true;

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    cachedInstallPrompt = e as BeforeInstallPromptEvent;
    promptListeners.forEach((fn) => fn());
  });

  window.addEventListener('appinstalled', () => {
    cachedInstallPrompt = null;
    promptListeners.forEach((fn) => fn());
  });
}

export function detectDevicePlatform() {
  if (typeof navigator === 'undefined' || typeof window === 'undefined') {
    return {
      isIos: false,
      isAndroid: false,
      isInAppBrowser: false,
      isStandalone: false,
    };
  }
  const ua = navigator.userAgent || '';
  const isIos =
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const isInAppBrowser = /Line\/|FBAN|FBAV|Instagram|MicroMessenger/i.test(ua);
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)')?.matches === true ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;

  return { isIos, isAndroid, isInAppBrowser, isStandalone };
}

export function usePwaInstall() {
  const [hasNativePrompt, setHasNativePrompt] = useState<boolean>(() => Boolean(cachedInstallPrompt));
  const [isInstalled, setIsInstalled] = useState<boolean>(() => detectDevicePlatform().isStandalone);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    initPwaInstallListener();
    const sync = () => {
      setHasNativePrompt(Boolean(cachedInstallPrompt));
      setIsInstalled(detectDevicePlatform().isStandalone);
    };
    promptListeners.add(sync);

    const onInstalled = () => {
      setIsInstalled(true);
      setHasNativePrompt(false);
    };
    window.addEventListener('appinstalled', onInstalled);
    sync();

    return () => {
      promptListeners.delete(sync);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const triggerNativeInstall = useCallback(async (): Promise<
    'accepted' | 'dismissed' | 'unavailable'
  > => {
    if (!cachedInstallPrompt) return 'unavailable';
    setInstalling(true);
    try {
      await cachedInstallPrompt.prompt();
      const choice = await cachedInstallPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        cachedInstallPrompt = null;
        setHasNativePrompt(false);
        setIsInstalled(true);
      }
      return choice.outcome;
    } catch {
      return 'unavailable';
    } finally {
      setInstalling(false);
    }
  }, []);

  const platform = detectDevicePlatform();

  return {
    hasNativePrompt,
    isInstalled,
    installing,
    isIos: platform.isIos,
    isAndroid: platform.isAndroid,
    isInAppBrowser: platform.isInAppBrowser,
    triggerNativeInstall,
  };
}
