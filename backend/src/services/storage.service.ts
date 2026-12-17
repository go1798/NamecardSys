import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { env } from '../config/env.js';

export interface StoredImageResult {
  url: string;
  key: string;
  driver: 'r2' | 's3' | 'local' | 'base64';
}

const MIME_TO_EXT: Record<string, string> = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/png': 'png',
};

export class StorageService {
  private s3Client: S3Client | null = null;

  private getS3Client(): S3Client {
    if (!this.s3Client) {
      this.s3Client = new S3Client({
        region: env.S3_REGION || 'auto',
        endpoint: env.S3_ENDPOINT || undefined,
        credentials: {
          accessKeyId: env.S3_ACCESS_KEY_ID,
          secretAccessKey: env.S3_SECRET_ACCESS_KEY,
        },
        forcePathStyle: env.STORAGE_DRIVER === 'r2',
      });
    }
    return this.s3Client;
  }

  public async uploadImage(
    buffer: Buffer,
    mimeType: string,
    side: 'front' | 'back'
  ): Promise<StoredImageResult> {
    const ext = MIME_TO_EXT[mimeType] ?? 'webp';
    const datePrefix = new Date().toISOString().slice(0, 10);
    const filename = `${datePrefix}_${side}_${crypto.randomUUID()}.${ext}`;
    const key = `cards/${filename}`;

    if (env.STORAGE_DRIVER === 'base64') {
      return {
        url: `data:${mimeType};base64,${buffer.toString('base64')}`,
        key,
        driver: 'base64',
      };
    }

    if (
      (env.STORAGE_DRIVER === 'r2' || env.STORAGE_DRIVER === 's3') &&
      env.S3_BUCKET &&
      env.S3_ACCESS_KEY_ID &&
      env.S3_SECRET_ACCESS_KEY
    ) {
      const client = this.getS3Client();
      await client.send(
        new PutObjectCommand({
          Bucket: env.S3_BUCKET,
          Key: key,
          Body: buffer,
          ContentType: mimeType,
          CacheControl: 'public, max-age=31536000, immutable',
        })
      );

      const base = (env.S3_PUBLIC_BASE_URL || env.S3_ENDPOINT).replace(/\/+$/, '');
      const url = env.S3_PUBLIC_BASE_URL
        ? `${base}/${key}`
        : `${base}/${env.S3_BUCKET}/${key}`;

      return {
        url,
        key,
        driver: env.STORAGE_DRIVER,
      };
    }

    // 預設降級：儲存於本機 uploads 目錄並透過 Express 靜態路由提供
    const uploadDir = path.resolve(process.cwd(), env.LOCAL_UPLOAD_DIR, 'cards');
    await fs.mkdir(uploadDir, { recursive: true });
    const fullPath = path.join(uploadDir, filename);
    await fs.writeFile(fullPath, buffer);

    const base = env.PUBLIC_BASE_URL.replace(/\/+$/, '');
    return {
      url: `${base}/uploads/cards/${filename}`,
      key,
      driver: 'local',
    };
  }
}

export const storageService = new StorageService();
