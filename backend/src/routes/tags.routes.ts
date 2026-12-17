import { Router } from 'express';
import { asyncHandler, HttpError } from '../middleware/errorHandler.js';
import { createTagSchema, uuidParamSchema } from '../schemas/validation.js';
import { cardService } from '../services/card.service.js';

export const tagsRouter = Router();

tagsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const userId = req.authUser!.id;
    const tags = await cardService.listTags(userId);
    res.json({ items: tags });
  })
);

tagsRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const userId = req.authUser!.id;
    const payload = createTagSchema.parse(req.body);
    const tag = await cardService.createTag(userId, payload);
    res.status(201).json(tag);
  })
);

tagsRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const userId = req.authUser!.id;
    const { id } = uuidParamSchema.parse(req.params);
    const deleted = await cardService.deleteTag(userId, id);
    if (!deleted) {
      throw new HttpError(404, '找不到指定的標籤');
    }
    res.status(204).send();
  })
);
