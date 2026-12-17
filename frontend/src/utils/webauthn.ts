import { apiClient } from '../services/api';
import type { UserSummary } from '../types';

function bufferToBase64Url(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function bufferToBase64(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function base64UrlToUint8Array(str: string): Uint8Array {
  const pad = '='.repeat((4 - (str.length % 4)) % 4);
  const b64 = (str + pad).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(b64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export function detectAppleDeviceLabel(): string {
  if (typeof navigator === 'undefined') return '生物辨識裝置';
  const ua = navigator.userAgent;
  if (/iPhone/i.test(ua)) return 'iPhone (Face ID / Touch ID)';
  if (/iPad/i.test(ua)) return 'iPad (Face ID / Touch ID)';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'Mac (Touch ID)';
  if (/Android/i.test(ua)) return 'Android 生物辨識';
  return '本機生物辨識裝置';
}

export async function isPlatformBiometricAvailable(): Promise<boolean> {
  if (
    typeof window === 'undefined' ||
    !window.PublicKeyCredential ||
    typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !== 'function'
  ) {
    return false;
  }
  try {
    return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

/**
 * 綁定目前裝置的 Apple Face ID / Touch ID（WebAuthn Platform Passkey）
 */
export async function registerBiometricPasskey(user?: {
  id: string;
  email: string;
  display_name: string;
}): Promise<{
  id: string;
  device_label: string;
}> {
  const available = await isPlatformBiometricAvailable();
  if (!available) {
    throw new Error('此裝置或瀏覽器不支援 Apple Face ID / Touch ID 生物辨識（請使用 Safari 或 HTTPS 網址）');
  }

  const rpId = window.location.hostname;
  const opts = await apiClient.getWebAuthnRegisterOptions(rpId);
  const userIdBytes = new TextEncoder().encode(user?.id || 'namecardsys-owner');

  const credential = (await navigator.credentials.create({
    publicKey: {
      challenge: base64UrlToUint8Array(opts.challenge) as BufferSource,
      rp: {
        name: 'NamecardSys 雲端名片夾',
        id: opts.rp_id,
      },
      user: {
        id: userIdBytes as BufferSource,
        name: user?.email || 'owner@namecardsys',
        displayName: user?.display_name || 'NamecardSys 用戶',
      },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 }, // ES256 (Apple Secure Enclave 首選)
        { type: 'public-key', alg: -257 }, // RS256 備援
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
        residentKey: 'preferred',
      },
      excludeCredentials: opts.exclude_credential_ids.map((id) => ({
        type: 'public-key' as const,
        id: base64UrlToUint8Array(id) as BufferSource,
      })),
      timeout: 60_000,
      attestation: 'none',
    },
  })) as PublicKeyCredential | null;

  if (!credential) {
    throw new Error('已取消生物辨識綁定');
  }

  const response = credential.response as AuthenticatorAttestationResponse;
  if (typeof response.getPublicKey !== 'function') {
    throw new Error('瀏覽器版本較舊，不支援 getPublicKey()，請更新至 iOS 15 / Safari 15 以上');
  }

  const spki = response.getPublicKey();
  if (!spki) {
    throw new Error('無法讀取裝置公鑰，請再試一次');
  }

  const alg =
    typeof response.getPublicKeyAlgorithm === 'function' ? response.getPublicKeyAlgorithm() : -7;

  return apiClient.verifyWebAuthnRegister({
    rp_id: opts.rp_id,
    challenge: opts.challenge,
    credential_id: bufferToBase64Url(credential.rawId),
    public_key_spki: bufferToBase64(spki),
    algorithm: alg,
    device_label: detectAppleDeviceLabel(),
  });
}

/**
 * 呼叫 Apple Face ID / Touch ID 驗證並取得 30 天登入 Token
 */
export async function unlockWithBiometric(): Promise<UserSummary> {
  const rpId = window.location.hostname;
  const opts = await apiClient.getWebAuthnLoginOptions(rpId);

  const assertion = (await navigator.credentials.get({
    publicKey: {
      challenge: base64UrlToUint8Array(opts.challenge) as BufferSource,
      rpId: opts.rp_id,
      allowCredentials: opts.allow_credential_ids.map((id) => ({
        type: 'public-key' as const,
        id: base64UrlToUint8Array(id) as BufferSource,
        transports: ['internal'],
      })),
      userVerification: 'required',
      timeout: 60_000,
    },
  })) as PublicKeyCredential | null;

  if (!assertion) {
    throw new Error('已取消 Face ID / Touch ID 驗證');
  }

  const response = assertion.response as AuthenticatorAssertionResponse;

  const res = await apiClient.verifyWebAuthnLogin({
    rp_id: opts.rp_id,
    challenge: opts.challenge,
    credential_id: bufferToBase64Url(assertion.rawId),
    authenticator_data: bufferToBase64Url(response.authenticatorData),
    client_data_json: bufferToBase64Url(response.clientDataJSON),
    signature: bufferToBase64Url(response.signature),
  });
  return res.user;
}
