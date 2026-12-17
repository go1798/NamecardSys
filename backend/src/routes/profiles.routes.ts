import { Router } from 'express';
import { asyncHandler, HttpError } from '../middleware/errorHandler.js';
import {
  createProfileSchema,
  updateProfileSchema,
  uuidParamSchema,
} from '../schemas/validation.js';
import { profileService, profileToVCard } from '../services/profile.service.js';

export const profilesRouter = Router();
export const publicProfilesRouter = Router();

// --- 私有管理路由（受密碼鎖保護） ---
profilesRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const items = await profileService.listProfiles();
    res.json({ items });
  })
);

profilesRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const payload = createProfileSchema.parse(req.body);
    const created = await profileService.createProfile(payload);
    res.status(201).json(created);
  })
);

profilesRouter.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const { id } = uuidParamSchema.parse(req.params);
    const payload = updateProfileSchema.parse(req.body);
    const updated = await profileService.updateProfile(id, payload);
    if (!updated) throw new HttpError(404, '找不到指定的個人數位名片');
    res.json(updated);
  })
);

profilesRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const { id } = uuidParamSchema.parse(req.params);
    const deleted = await profileService.deleteProfile(id);
    if (!deleted) throw new HttpError(404, '找不到指定的個人數位名片');
    res.status(204).send();
  })
);

// --- 公開唯讀路由（免密碼，供收到連結的客戶檢視與下載 .vcf） ---
publicProfilesRouter.get(
  '/:slug',
  asyncHandler(async (req, res) => {
    const slug = String(req.params.slug || '').trim();
    const profile = await profileService.getPublicProfileBySlug(slug);
    if (!profile) {
      throw new HttpError(404, '此數位名片不存在或未開放公開檢視');
    }
    res.json(profile);
  })
);

publicProfilesRouter.get(
  '/:slug/vcf',
  asyncHandler(async (req, res) => {
    const slug = String(req.params.slug || '').trim();
    const profile = await profileService.getPublicProfileBySlug(slug);
    if (!profile) {
      throw new HttpError(404, '此數位名片不存在或未開放公開檢視');
    }
    const vcf = profileToVCard(profile);
    const safeName = encodeURIComponent(profile.full_name || profile.slug);
    res.setHeader('Content-Type', 'text/vcard; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="card.vcf"; filename*=UTF-8''${safeName}.vcf`
    );
    res.send(vcf);
  })
);
