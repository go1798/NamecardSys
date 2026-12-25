import { Router } from 'express';
import { z } from 'zod';
import {
  extractTokenFromRequest,
  getCachedActiveUser,
  getCachedAuthSnapshot,
  invalidateAuthUserCache,
  issueUserToken,
  isTokenVersionValid,
  parseUserToken,
  requireAdmin,
  requireAuth,
} from '../middleware/auth.js';
import { env } from '../config/env.js';
import { cardService } from '../services/card.service.js';
import { profileService } from '../services/profile.service.js';
import { geminiVisionService } from '../services/geminiVision.service.js';
import {
  assertSafeWebhookUrl,
  checkLoginLockout,
  clearLoginFailure,
  createRateLimiter,
  getClientIp,
  recordLoginFailure,
} from '../middleware/security.js';
import { asyncHandler, HttpError } from '../middleware/errorHandler.js';
import {
  consumeChallenge,
  createChallenge,
  verifyAssertionSignature,
  webAuthnService,
} from '../services/webauthn.service.js';
import { userService } from '../services/user.service.js';
import { auditService } from '../services/audit.service.js';
import { uuidParamSchema } from '../schemas/validation.js';

export const authRouter = Router();

const authRateLimit = createRateLimiter({
  keyPrefix: 'auth',
  windowMs: 15 * 60 * 1000,
  max: 25,
  message: '驗證嘗試過於頻繁，請 15 分鐘後再試',
});

const registerSchema = z.object({
  email: z.string().trim().email('請輸入有效的 Email 格式'),
  password: z.string().min(6, '密碼至少需要 6 個字元').max(128),
  display_name: z.string().trim().min(1, '請輸入顯示名稱').max(120),
  invite_code: z.string().trim().optional(),
});

const loginSchema = z.object({
  email: z.string().trim().email('請輸入有效的 Email'),
  password: z.string().min(1, '請輸入密碼'),
});

const changePasswordSchema = z.object({
  current_password: z.string().min(1, '請輸入目前密碼'),
  new_password: z.string().min(6, '新密碼至少需要 6 個字元').max(128),
});

const updateMeSchema = z.object({
  display_name: z.string().trim().min(1).max(120).optional(),
  webhook_url: z
    .string()
    .trim()
    .url('Webhook 須為有效的 http(s) 網址')
    .nullable()
    .optional()
    .or(z.literal('').transform(() => null)),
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

const adminUpdateUserSchema = z.object({
  is_active: z.boolean().optional(),
  allow_batch_export: z.boolean().optional(),
  monthly_scan_quota: z.coerce.number().int().min(0).max(999999).optional(),
  role: z.enum(['admin', 'member']).optional(),
});

const inviteCodeUpdateSchema = z.object({
  invite_code: z.string().trim().min(3, '邀請碼至少 3 個字元').max(64),
});

const securitySettingsUpdateSchema = z.object({
  anti_copy_enabled: z.boolean().optional(),
  watermark_enabled: z.boolean().optional(),
});

/**
 * GET /api/auth/bootstrap
 * 單一極速啟動端點：將原本 health → auth/status → cards + tags + profiles（3 輪 6 支請求）
 * 合併為 1 次跨海往返，並由伺服器平行查詢資料庫後搭配 Gzip 一次回傳！
 */
authRouter.get(
  '/bootstrap',
  asyncHandler(async (req, res) => {
    const startedAt = Date.now();
    const token = extractTokenFromRequest(req);
    const parsed = parseUserToken(token);
    const rpId = typeof req.query.rp_id === 'string' ? req.query.rp_id.trim() : undefined;

    // 1. 平行取得已快取用戶（含 token_version）、資安設定與 WebAuthn 輕量計數
    const [credCount, authSnap, securitySettings] = await Promise.all([
      webAuthnService.countCredentials(rpId).catch(() => 0),
      parsed ? getCachedAuthSnapshot(parsed.userId).catch(() => null) : Promise.resolve(null),
      userService.getSecuritySettings().catch(() => ({
        anti_copy_enabled: false,
        watermark_enabled: false,
      })),
    ]);

    const activeUser =
      authSnap &&
      authSnap.user.is_active &&
      parsed &&
      isTokenVersionValid(parsed, authSnap.tokenVersion)
        ? authSnap.user
        : null;

    if (!activeUser) {
      const hasAnyUser = await userService.hasAnyUser().catch(() => true);
      res.json({
        ok: true,
        latencyMs: Date.now() - startedAt,
        ai_configured: geminiVisionService.isConfigured(),
        gemini_model: env.GEMINI_MODEL,
        storage_driver: env.STORAGE_DRIVER,
        auth_enabled: true,
        needs_initial_setup: !hasAnyUser,
        authenticated: false,
        user: null,
        security_settings: securitySettings,
        webauthn_registered: credCount > 0,
        webauthn_count: credCount,
        cards: [],
        tags: [],
        profiles: [],
      });
      return;
    }

    const [cardsRes, tags, profiles] = await Promise.all([
      cardService.listCards(activeUser.id, { limit: 200, offset: 0 }),
      cardService.listTags(activeUser.id),
      profileService.listProfiles(activeUser.id),
    ]);

    res.json({
      ok: true,
      latencyMs: Date.now() - startedAt,
      ai_configured: geminiVisionService.isConfigured(),
      gemini_model: env.GEMINI_MODEL,
      storage_driver: env.STORAGE_DRIVER,
      auth_enabled: true,
      needs_initial_setup: false,
      authenticated: true,
      user: activeUser,
      security_settings: securitySettings,
      webauthn_registered: credCount > 0,
      webauthn_count: credCount,
      cards: cardsRes.items,
      tags,
      profiles,
    });
  })
);

authRouter.get(
  '/status',
  asyncHandler(async (req, res) => {
    const token = extractTokenFromRequest(req);
    const parsed = parseUserToken(token);
    const rpId = typeof req.query.rp_id === 'string' ? req.query.rp_id.trim() : undefined;

    const [hasAnyUser, credCount, authSnap, securitySettings] = await Promise.all([
      parsed ? Promise.resolve(true) : userService.hasAnyUser().catch(() => true),
      webAuthnService.countCredentials(rpId).catch(() => 0),
      parsed ? getCachedAuthSnapshot(parsed.userId).catch(() => null) : Promise.resolve(null),
      userService.getSecuritySettings().catch(() => ({
        anti_copy_enabled: false,
        watermark_enabled: false,
      })),
    ]);

    const activeUser =
      authSnap &&
      authSnap.user.is_active &&
      parsed &&
      isTokenVersionValid(parsed, authSnap.tokenVersion)
        ? authSnap.user
        : null;

    res.json({
      auth_enabled: true,
      needs_initial_setup: !activeUser && !hasAnyUser,
      authenticated: Boolean(activeUser),
      user: activeUser,
      security_settings: securitySettings,
      webauthn_registered: credCount > 0,
      webauthn_count: credCount,
    });
  })
);

authRouter.post(
  '/register',
  authRateLimit,
  asyncHandler(async (req, res) => {
    const payload = registerSchema.parse(req.body);
    try {
      const user = await userService.registerUser({
        email: payload.email,
        password: payload.password,
        displayName: payload.display_name,
        inviteCode: payload.invite_code,
      });
      void auditService.record({
        userId: user.id,
        userEmail: user.email,
        action: 'register',
        detail: { role: user.role },
        req,
      });
      res.status(201).json({
        ok: true,
        token: issueUserToken(user.id, user.role),
        user,
      });
    } catch (err) {
      throw new HttpError(400, err instanceof Error ? err.message : '註冊失敗');
    }
  })
);

authRouter.post(
  '/login',
  authRateLimit,
  asyncHandler(async (req, res) => {
    const { email, password } = loginSchema.parse(req.body);
    const clientIp = getClientIp(req);

    const lock = checkLoginLockout(email, clientIp);
    if (lock.locked) {
      throw new HttpError(
        429,
        `連續登入失敗次數過多，帳號暫時鎖定 ${lock.retryAfterMinutes} 分鐘，請稍後再試`
      );
    }

    const authResult = await userService.authenticate(email, password);
    if (!authResult) {
      const failState = recordLoginFailure(email, clientIp);
      void auditService.record({
        userEmail: email.toLowerCase(),
        action: 'login_failed',
        detail: { locked: failState.locked },
        req,
      });
      throw new HttpError(
        401,
        failState.locked
          ? '密碼錯誤次數過多，已暫時鎖定 15 分鐘'
          : `Email 或密碼不正確（剩餘 ${failState.remaining} 次機會）`
      );
    }

    const { user, tokenVersion } = authResult;
    clearLoginFailure(email, clientIp);
    void auditService.record({
      userId: user.id,
      userEmail: user.email,
      action: 'login_success',
      detail: { method: 'password' },
      req,
    });
    res.json({
      ok: true,
      token: issueUserToken(user.id, user.role, tokenVersion),
      user,
    });
  })
);

authRouter.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const [user, securitySettings] = await Promise.all([
      getCachedActiveUser(req.authUser!.id),
      userService.getSecuritySettings(),
    ]);
    if (!user) throw new HttpError(404, '找不到用戶資料');
    res.json({ user, security_settings: securitySettings });
  })
);

authRouter.patch(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const payload = updateMeSchema.parse(req.body);
    if (payload.webhook_url) {
      try {
        payload.webhook_url = await assertSafeWebhookUrl(payload.webhook_url);
      } catch (err) {
        throw new HttpError(400, err instanceof Error ? err.message : 'Webhook 網址不安全');
      }
    }
    const updated = await userService.updateProfileSettings(req.authUser!.id, payload);
    invalidateAuthUserCache(req.authUser!.id);
    res.json({ user: updated });
  })
);

authRouter.post(
  '/change-password',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { current_password, new_password } = changePasswordSchema.parse(req.body);
    try {
      const nextTokenVersion = await userService.changePassword(
        req.authUser!.id,
        current_password,
        new_password
      );
      invalidateAuthUserCache(req.authUser!.id);
      void auditService.record({
        userId: req.authUser!.id,
        userEmail: req.authUser!.email,
        action: 'change_password',
        req,
      });
      // 回傳最新 token_version 的憑證供當前裝置無縫續用，所有其他舊裝置立即失效
      res.json({
        ok: true,
        token: issueUserToken(req.authUser!.id, req.authUser!.role, nextTokenVersion),
      });
    } catch (err) {
      throw new HttpError(400, err instanceof Error ? err.message : '修改密碼失敗');
    }
  })
);

/**
 * POST /api/auth/logout-all
 * 防盜帳一鍵踢除所有已登入裝置（遞增 token_version，讓所有舊 Token 瞬間失效）
 */
authRouter.post(
  '/logout-all',
  requireAuth,
  asyncHandler(async (req, res) => {
    const keepCurrent = Boolean(req.body?.keep_current);
    const nextVersion = await userService.bumpTokenVersion(req.authUser!.id);
    invalidateAuthUserCache(req.authUser!.id);
    void auditService.record({
      userId: req.authUser!.id,
      userEmail: req.authUser!.email,
      action: 'logout_all_devices',
      detail: { keep_current: keepCurrent },
      req,
    });
    res.json({
      ok: true,
      ...(keepCurrent
        ? { token: issueUserToken(req.authUser!.id, req.authUser!.role, nextVersion) }
        : {}),
    });
  })
);

const securityAlertRateLimit = createRateLimiter({
  keyPrefix: 'sec_alert',
  windowMs: 60 * 1000,
  max: 10,
});

const securityAlertSchema = z.object({
  event: z.enum(['watermark_tampered', 'clone_domain_blocked', 'devtools_copy_blocked']),
  detail: z.record(z.unknown()).optional(),
});

/**
 * POST /api/auth/security-alert
 * 接收前端防竄改浮水印／防盜站守衛異常告警，寫入不可竄改稽核日誌
 */
authRouter.post(
  '/security-alert',
  requireAuth,
  securityAlertRateLimit,
  asyncHandler(async (req, res) => {
    const parsed = securityAlertSchema.parse(req.body);
    void auditService.record({
      userId: req.authUser!.id,
      userEmail: req.authUser!.email,
      action: `security_${parsed.event}`,
      detail: parsed.detail,
      req,
    });
    res.status(202).json({ ok: true });
  })
);

// --- 管理員專屬路由（邀請碼管理、用戶管理、資安防護設定與稽核日誌） ---
authRouter.get(
  '/admin/overview',
  requireAuth,
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const [users, inviteCode, securitySettings] = await Promise.all([
      userService.listAllUsers(),
      userService.getInviteCode(),
      userService.getSecuritySettings(),
    ]);
    res.json({ users, invite_code: inviteCode, security_settings: securitySettings });
  })
);

const handleUpdateInviteCode = asyncHandler(async (req, res) => {
  const { invite_code } = inviteCodeUpdateSchema.parse(req.body);
  const saved = await userService.setInviteCode(invite_code);
  void auditService.record({
    userId: req.authUser!.id,
    userEmail: req.authUser!.email,
    action: 'admin_update_invite_code',
    req,
  });
  res.json({ ok: true, invite_code: saved });
});

authRouter.put('/admin/invite-code', requireAuth, requireAdmin, handleUpdateInviteCode);
authRouter.patch('/admin/invite-code', requireAuth, requireAdmin, handleUpdateInviteCode);

authRouter.put(
  '/admin/security-settings',
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const patch = securitySettingsUpdateSchema.parse(req.body);
    const saved = await userService.setSecuritySettings(patch);
    void auditService.record({
      userId: req.authUser!.id,
      userEmail: req.authUser!.email,
      action: 'admin_update_security',
      detail: saved as unknown as Record<string, unknown>,
      req,
    });
    res.json({ ok: true, security_settings: saved });
  })
);

authRouter.get(
  '/admin/audit-logs',
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const limit = Math.min(100, Math.max(10, Number(req.query.limit) || 40));
    const items = await auditService.listRecent(limit);
    res.json({ items });
  })
);

authRouter.patch(
  '/admin/users/:id',
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const { id } = uuidParamSchema.parse(req.params);
    if (id === req.authUser!.id && req.body?.is_active === false) {
      throw new HttpError(400, '無法停用自己的管理員帳號');
    }
    const payload = adminUpdateUserSchema.parse(req.body);
    const updated = await userService.adminUpdateUser(id, payload);
    if (!updated) throw new HttpError(404, '找不到該用戶');
    invalidateAuthUserCache(id);
    void auditService.record({
      userId: req.authUser!.id,
      userEmail: req.authUser!.email,
      action: 'admin_update_user',
      detail: { target_email: updated.email, patch: payload },
      req,
    });
    res.json({ user: updated });
  })
);

// --- WebAuthn (Apple Face ID / Touch ID) 註冊（綁定至目前登入用戶） ---
authRouter.get(
  '/webauthn/credentials',
  requireAuth,
  asyncHandler(async (req, res) => {
    const items = await webAuthnService.listCredentialSummaries(req.authUser!.id);
    res.json({ items });
  })
);

authRouter.delete(
  '/webauthn/credentials/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { id } = uuidParamSchema.parse(req.params);
    const deleted = await webAuthnService.deleteCredential(id, req.authUser!.id);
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
    const existing = await webAuthnService.listCredentials(rp_id, req.authUser!.id);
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
      userId: req.authUser!.id,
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

// --- WebAuthn (Apple Face ID / Touch ID) 登入解鎖（自動辨識對應的用戶帳號） ---
authRouter.post(
  '/webauthn/login-options',
  authRateLimit,
  asyncHandler(async (req, res) => {
    const { rp_id } = rpIdSchema.parse(req.body);
    const creds = await webAuthnService.listCredentials(rp_id);
    if (creds.length === 0) {
      throw new HttpError(404, '尚未綁定 Face ID / Touch ID 裝置，請先使用帳號密碼登入後於設定中綁定');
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
  authRateLimit,
  asyncHandler(async (req, res) => {
    const payload = webAuthnLoginVerifySchema.parse(req.body);
    const challengeOk = consumeChallenge(payload.challenge, payload.rp_id, 'login');
    if (!challengeOk) {
      throw new HttpError(401, '生物辨識驗證已逾時，請再試一次');
    }

    const cred = await webAuthnService.findByCredentialId(payload.credential_id);
    if (!cred || cred.rp_id !== payload.rp_id || !cred.user_id) {
      throw new HttpError(401, '找不到對應的裝置生物辨識憑證');
    }

    const snap = await userService.findAuthSnapshotById(cred.user_id);
    if (!snap || !snap.user.is_active) {
      throw new HttpError(401, '此生物辨識對應的帳號已停用');
    }
    const { user, tokenVersion } = snap;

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
    void auditService.record({
      userId: user.id,
      userEmail: user.email,
      action: 'login_success',
      detail: { method: 'webauthn', device: cred.device_label },
      req,
    });

    res.json({
      ok: true,
      token: issueUserToken(user.id, user.role, tokenVersion),
      user,
    });
  })
);
