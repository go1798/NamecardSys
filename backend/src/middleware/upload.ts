import multer from 'multer';
import { HttpError } from './errorHandler.js';

const ALLOWED_MIME_TYPES = new Set(['image/webp', 'image/jpeg', 'image/png']);

export const cardImageUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 15 * 1024 * 1024, // 單檔最大 15MB
    files: 2,
  },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new HttpError(400, `不支援的圖片格式 (${file.mimetype})，請上傳 WebP、JPEG 或 PNG`));
    }
  },
});
