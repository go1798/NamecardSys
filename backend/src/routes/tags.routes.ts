import { Router } from 'express';
import { asyncHandler, HttpError } from '../middleware/errorHandler.js';
import { createTagSchema, uuidParamSchema } from '../schemas/validation.js';
import { cardService } from '../services/card.service.js';

export const tagsRouter = Router();

tagsRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const tags = await cardService.listTags();
    res.json({ items: tags });
  })
);

tagsRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const payload = createTagSchema.parse(req.body);
    const tag = await cardService.createTag(payload);
    res.status(201).json(tag);
  })
);

tagsRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const { id } = uuidParamSchema.parse(req.params);
    const deleted = await cardService.deleteTag(id);
    if (!deleted) {
      throw new HttpError(404, '找不到指定的標籤');
    }
    res.status(204).send();
  })
);
