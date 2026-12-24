export function isWebPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function bufferToBase64Url(buf: ArrayBuffer | null): string {
  if (!buf) return '';
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function getPushRegistration(): Promise<ServiceWorkerRegistration> {
  const baseUrl = (import.meta.env.BASE_URL as string | undefined) || './';
  const swPath = `${baseUrl.replace(/\/+$/, '')}/sw.js`;
  await navigator.serviceWorker.register(swPath, { scope: baseUrl });
  return navigator.serviceWorker.ready;
}

export async function getCurrentPushSubscription(): Promise<PushSubscription | null> {
  if (!isWebPushSupported()) return null;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) return null;
    return await reg.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export async function subscribeBrowserPush(vapidPublicKey: string): Promise<{
  endpoint: string;
  keys: { p256dh: string; auth: string };
}> {
  if (!isWebPushSupported()) {
    throw new Error('此瀏覽器尚未支援推播（iPhone 請先「加入主畫面」後由主畫面開啟）');
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error('未授予通知權限，請於系統設定允許通知');
  }

  const reg = await getPushRegistration();
  const existing = await reg.pushManager.getSubscription();
  const sub =
    existing ||
    (await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey) as BufferSource,
    }));

  const p256dh = bufferToBase64Url(sub.getKey('p256dh'));
  const auth = bufferToBase64Url(sub.getKey('auth'));
  if (!p256dh || !auth) {
    throw new Error('無法取得推播加密金鑰，請重新整理後再試');
  }

  return {
    endpoint: sub.endpoint,
    keys: { p256dh, auth },
  };
}

export async function unsubscribeBrowserPush(): Promise<string | undefined> {
  const sub = await getCurrentPushSubscription();
  if (!sub) return undefined;
  const endpoint = sub.endpoint;
  await sub.unsubscribe();
  return endpoint;
}
