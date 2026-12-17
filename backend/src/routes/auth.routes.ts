import { Router } from 'express';
import { z } from 'zod';
import {
  isAuthEnabled,
  issueAuthToken,
  requireAuth,
  verifyAuthToken,
  verifyPasscode,
} from '../middleware/auth.js';
import { asyncHandler, HttpError } from '../middleware/errorHandler.js';
import {
  consumeChallenge,
  createChallenge,
  verifyAssertionSignature,
  webAuthnService,
} from '../services/webauthn.service.js';
import { uuidParamSchema } from '../schemas/validation.js';

export const authRouter = Router();

const loginSchema = z.object({
  passcode: z.string().min(1, '請輸入存取密碼'),
});

const rpIdSchema = z.object({
  rp_id: z.string().trim().min(1).max(255),
});

const registerVerifySchema = z.object({
  rp_id: z.string().trim().min(1).max(255),
  challenge: z.string().min(10),
  credential_id: z.string().min(8),
  public_key_spki: z.string().min(16),
  algorithm: z.number().int().default(-7),
  device_label: z.string().trim().min(1).max(120).default('Apple 裝置 (Face ID / Touch ID)'),
});

const webAuthnLoginVerifySchema = z.object({
  rp_id: z.string().trim().min(1).max(255),
  challenge: z.string().min(10),
  credential_id: z.string().min(8),
  authenticator_data: z.string().min(10),
  client_data_json: z.string().min(10),
  signature: z.string().min(10),
});

authRouter.get(
  '/status',
  asyncHandler(async (req, res) => {
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    const rpId = typeof req.query.rp_id === 'string' ? req.query.rp_id.trim() : undefined;
    const enabled = isAuthEnabled();
    const creds = await webAuthnService.listCredentials(rpId).catch(() => []);
    res.json({
      auth_enabled: enabled,
      authenticated: !enabled || verifyAuthToken(token),
      webauthn_registered: creds.length > 0,
      webauthn_count: creds.length,
    });
  })
);

authRouter.post(
  '/login',
  asyncHandler(async (req, res) => {
    if (!isAuthEnabled()) {
      res.json({ ok: true, auth_enabled: false, token: '' });
      return;
    }
    const { passcode } = loginSchema.parse(req.body);
    if (!verifyPasscode(passcode)) {
      throw new HttpError(401, '存取密碼不正確，請重試');
    }
    res.json({
      ok: true,
      auth_enabled: true,
      token: issueAuthToken(),
    });
  })
);

// --- WebAuthn (Apple Face ID / Touch ID) 註冊（需已解鎖狀態） ---
authRouter.get(
  '/webauthn/credentials',
  requireAuth,
  asyncHandler(async (_req, res) => {
    const items = await webAuthnService.listCredentials();
    res.json({
      items: items.map((c) => ({
        id: c.id,
        device_label: c.device_label,
        rp_id: c.rp_id,
        last_used_at: c.last_used_at,
        created_at: c.created_at,
      })),
    });
  })
);

authRouter.delete(
  '/webauthn/credentials/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { id } = uuidParamSchema.parse(req.params);
    const deleted = await webAuthnService.deleteCredential(id);
    if (!deleted) throw new HttpError(404, '找不到指定的裝置憑證');
    res.status(204).send();
  })
);

authRouter.post(
  '/webauthn/register-options',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { rp_id } = rpIdSchema.parse(req.body);
    const challenge = createChallenge(rp_id, 'register');
    const existing = await webAuthnService.listCredentials(rp_id);
    res.json({
      challenge,
      rp_id,
      exclude_credential_ids: existing.map((c) => c.credential_id),
    });
  })
);

authRouter.post(
  '/webauthn/register-verify',
  requireAuth,
  asyncHandler(async (req, res) => {
    const payload = registerVerifySchema.parse(req.body);
    const valid = consumeChallenge(payload.challenge, payload.rp_id, 'register');
    if (!valid) {
      throw new HttpError(400, '生物辨識註冊階段已逾時，請重新點擊綁定');
    }
    const saved = await webAuthnService.saveCredential({
      credentialId: payload.credential_id,
      publicKeySpki: payload.public_key_spki,
      algorithm: payload.algorithm,
      rpId: payload.rp_id,
      deviceLabel: payload.device_label,
    });
    res.status(201).json({
      id: saved.id,
      device_label: saved.device_label,
      rp_id: saved.rp_id,
      created_at: saved.created_at,
    });
  })
);

// --- WebAuthn (Apple Face ID / Touch ID) 登入解鎖（免先登入） ---
authRouter.post(
  '/webauthn/login-options',
  asyncHandler(async (req, res) => {
    const { rp_id } = rpIdSchema.parse(req.body);
    const creds = await webAuthnService.listCredentials(rp_id);
    if (creds.length === 0) {
      throw new HttpError(404, '此網域尚未綁定 Face ID / Touch ID 裝置，請先使用密碼登入後於設定中啟用');
    }
    const challenge = createChallenge(rp_id, 'login');
    res.json({
      challenge,
      rp_id,
      allow_credential_ids: creds.map((c) => c.credential_id),
    });
  })
);

authRouter.post(
  '/webauthn/login-verify',
  asyncHandler(async (req, res) => {
    const payload = webAuthnLoginVerifySchema.parse(req.body);
    const challengeOk = consumeChallenge(payload.challenge, payload.rp_id, 'login');
    if (!challengeOk) {
      throw new HttpError(401, '生物辨識驗證已逾時，請再試一次');
    }

    const cred = await webAuthnService.findByCredentialId(payload.credential_id);
    if (!cred || cred.rp_id !== payload.rp_id) {
      throw new HttpError(401, '找不到對應的裝置生物辨識憑證');
    }

    const verification = verifyAssertionSignature({
      publicKeySpkiBase64: cred.public_key_spki,
      authenticatorDataBase64Url: payload.authenticator_data,
      clientDataJsonBase64Url: payload.client_data_json,
      signatureBase64Url: payload.signature,
      expectedChallenge: payload.challenge,
      expectedRpId: payload.rp_id,
    });

    if (!verification.ok) {
      throw new HttpError(401, verification.reason || 'Face ID / Touch ID 驗證失敗');
    }

    await webAuthnService.recordUsage(cred.credential_id, verification.signCount);

    res.json({
      ok: true,
      auth_enabled: isAuthEnabled(),
      token: issueAuthToken(),
    });
  })
);
