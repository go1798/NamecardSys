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

/**
 * 清洗 S3 / Cloudflare R2 Endpoint：
 * - 自動去除前後空白與結尾斜線
 * - 若使用者誤將 Cloudflare Bucket 頁面的完整 S3 API 網址（結尾含 `/<bucket>`）貼進 S3_ENDPOINT，
 *   自動剝除結尾 `/<bucket>`，避免 forcePathStyle 拼出雙重路徑導致 Access Denied
 */
export function normalizeS3Endpoint(rawEndpoint: string, rawBucket: string): string {
  let cleaned = rawEndpoint.trim().replace(/\/+$/, '');
  const bucket = rawBucket.trim();
  if (!cleaned || !bucket) return cleaned;

  const suffix = `/${bucket}`;
  if (cleaned.toLowerCase().endsWith(suffix.toLowerCase())) {
    cleaned = cleaned.slice(0, cleaned.length - suffix.length).replace(/\/+$/, '');
  }
  return cleaned;
}

export function buildPublicObjectUrl(
  rawPublicBaseUrl: string,
  normalizedEndpoint: string,
  rawBucket: string,
  key: string
): string {
  const publicBase = rawPublicBaseUrl.trim().replace(/\/+$/, '');
  const bucket = rawBucket.trim();
  if (publicBase) {
    return `${publicBase}/${key}`;
  }
  return `${normalizedEndpoint}/${bucket}/${key}`;
}

export class StorageService {
  private s3Client: S3Client | null = null;

  private getS3Client(): S3Client {
    if (!this.s3Client) {
      const bucket = env.S3_BUCKET.trim();
      const endpoint = normalizeS3Endpoint(env.S3_ENDPOINT, bucket);
      this.s3Client = new S3Client({
        region: env.S3_REGION.trim() || 'auto',
        endpoint: endpoint || undefined,
        credentials: {
          accessKeyId: env.S3_ACCESS_KEY_ID.trim(),
          secretAccessKey: env.S3_SECRET_ACCESS_KEY.trim(),
        },
        forcePathStyle: env.STORAGE_DRIVER === 'r2',
        // AWS SDK v3.729+ 預設會送出 x-amz-checksum-crc32，Cloudflare R2 官方建議設為 WHEN_REQUIRED
        requestChecksumCalculation: 'WHEN_REQUIRED',
        responseChecksumValidation: 'WHEN_REQUIRED',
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

    const bucket = env.S3_BUCKET.trim();
    const accessKeyId = env.S3_ACCESS_KEY_ID.trim();
    const secretAccessKey = env.S3_SECRET_ACCESS_KEY.trim();

    if (
      (env.STORAGE_DRIVER === 'r2' || env.STORAGE_DRIVER === 's3') &&
      bucket &&
      accessKeyId &&
      secretAccessKey
    ) {
      const endpoint = normalizeS3Endpoint(env.S3_ENDPOINT, bucket);
      try {
        const client = this.getS3Client();
        await client.send(
          new PutObjectCommand({
            Bucket: bucket,
            Key: key,
            Body: buffer,
            ContentType: mimeType,
            CacheControl: 'public, max-age=31536000, immutable',
          })
        );

        const url = buildPublicObjectUrl(env.S3_PUBLIC_BASE_URL, endpoint, bucket, key);

        return {
          url,
          key,
          driver: env.STORAGE_DRIVER,
        };
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        console.warn(
          `[Storage] ${env.STORAGE_DRIVER.toUpperCase()} 上傳失敗（bucket=${bucket}, endpoint=${endpoint}）：${reason}。已自動降級為 base64 保底，不中斷名片辨識。`
        );
        return {
          url: `data:${mimeType};base64,${buffer.toString('base64')}`,
          key,
          driver: 'base64',
        };
      }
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
