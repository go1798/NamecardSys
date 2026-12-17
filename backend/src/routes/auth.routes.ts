import { Router } from 'express';
import { z } from 'zod';
import {
  isAuthEnabled,
  issueAuthToken,
  verifyAuthToken,
  verifyPasscode,
} from '../middleware/auth.js';
import { asyncHandler, HttpError } from '../middleware/errorHandler.js';

export const authRouter = Router();

const loginSchema = z.object({
  passcode: z.string().min(1, '請輸入存取密碼'),
});

authRouter.get(
  '/status',
  asyncHandler(async (req, res) => {
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    const enabled = isAuthEnabled();
    res.json({
      auth_enabled: enabled,
      authenticated: !enabled || verifyAuthToken(token),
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
