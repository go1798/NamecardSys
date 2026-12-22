import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildPublicObjectUrl, normalizeS3Endpoint } from '../services/storage.service.js';

describe('Cloudflare R2 / S3 Storage Helpers', () => {
  it('normalizeS3Endpoint 自動去除空白、結尾斜線與誤貼的 /<bucket> 後綴', () => {
    assert.equal(
      normalizeS3Endpoint(
        '  https://abc123.r2.cloudflarestorage.com/namecard-sys-media/  ',
        'namecard-sys-media'
      ),
      'https://abc123.r2.cloudflarestorage.com'
    );
    assert.equal(
      normalizeS3Endpoint('https://abc123.r2.cloudflarestorage.com/', 'namecard-sys-media'),
      'https://abc123.r2.cloudflarestorage.com'
    );
    assert.equal(
      normalizeS3Endpoint('https://abc123.r2.cloudflarestorage.com', 'namecard-sys-media'),
      'https://abc123.r2.cloudflarestorage.com'
    );
  });

  it('buildPublicObjectUrl 正確組裝公開 r2.dev 與 endpoint 網址', () => {
    assert.equal(
      buildPublicObjectUrl(
        ' https://pub-demo123.r2.dev/ ',
        'https://abc123.r2.cloudflarestorage.com',
        'namecard-sys-media',
        'cards/2026-12-22_front_1.webp'
      ),
      'https://pub-demo123.r2.dev/cards/2026-12-22_front_1.webp'
    );
    assert.equal(
      buildPublicObjectUrl(
        '',
        'https://abc123.r2.cloudflarestorage.com',
        'namecard-sys-media',
        'cards/2026-12-22_front_1.webp'
      ),
      'https://abc123.r2.cloudflarestorage.com/namecard-sys-media/cards/2026-12-22_front_1.webp'
    );
  });
});
