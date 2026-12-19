let cachedPreferredMime: 'image/webp' | 'image/jpeg' | null = null;

/**
 * 偵測瀏覽器 Canvas 是否真正支援 WebP 編碼：
 * iPhone Safari 呼叫 toDataURL('image/webp') 會靜默退回成 1MB+ 無壓縮 PNG，
 * 因此在此主動偵測，不支援 WebP 編碼的裝置改用高品質 JPEG，確保清晰且體積縮小 15~25 倍！
 */
export function getPreferredImageMime(): 'image/webp' | 'image/jpeg' {
  if (cachedPreferredMime) return cachedPreferredMime;
  if (typeof document === 'undefined') return 'image/jpeg';
  try {
    const probe = document.createElement('canvas');
    probe.width = 2;
    probe.height = 2;
    const out = probe.toDataURL('image/webp', 0.8);
    cachedPreferredMime = out.startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg';
  } catch {
    cachedPreferredMime = 'image/jpeg';
  }
  return cachedPreferredMime;
}

export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  const base64Len = commaIdx >= 0 ? dataUrl.length - commaIdx - 1 : dataUrl.length;
  return Math.round(base64Len * 0.75);
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(',');
  const mimeMatch = header.match(/data:([^;]+);base64/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const binary = atob(base64 || '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export interface CompactEncodeResult {
  dataUrl: string;
  blob: Blob;
  mimeType: 'image/webp' | 'image/jpeg';
  bytes: number;
}

/**
 * 將 Canvas 智慧壓縮為「高清晰、極小容量」的 WebP（或 iPhone Safari 自動切換 JPEG），
 * 若超過 maxBytes 上限會溫和微調品質至目標範圍，杜絕超大檔案。
 */
export function encodeCanvasCompact(
  canvas: HTMLCanvasElement,
  options?: {
    quality?: number;
    maxBytes?: number;
    minQuality?: number;
  }
): CompactEncodeResult {
  const mimeType = getPreferredImageMime();
  let q = options?.quality ?? 0.8;
  const minQ = options?.minQuality ?? 0.62;
  const maxBytes = options?.maxBytes ?? 0;

  let dataUrl = canvas.toDataURL(mimeType, q);
  let bytes = estimateDataUrlBytes(dataUrl);

  if (maxBytes > 0) {
    while (bytes > maxBytes && q > minQ) {
      q = Math.max(minQ, Math.round((q - 0.08) * 100) / 100);
      dataUrl = canvas.toDataURL(mimeType, q);
      bytes = estimateDataUrlBytes(dataUrl);
      if (q <= minQ) break;
    }
  }

  return {
    dataUrl,
    blob: dataUrlToBlob(dataUrl),
    mimeType,
    bytes,
  };
}

/**
 * 純前端圖片壓縮工具：將頭像、自訂背景或收送禮照片壓縮為輕量 WebP／JPEG Data URL，
 * 在所有裝置（含 iPhone Safari）皆兼顧高清晰度與極小容量。
 */
export function compressImageFileToWebP(
  file: File,
  maxDimension = 600,
  quality = 0.78,
  maxBytes?: number
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('讀取圖片失敗'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('解析圖片失敗'));
      img.onload = () => {
        const scale = Math.min(1, maxDimension / Math.max(img.naturalWidth, img.naturalHeight));
        const w = Math.max(1, Math.round(img.naturalWidth * scale));
        const h = Math.max(1, Math.round(img.naturalHeight * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('無法建立 Canvas'));
          return;
        }
        // JPEG 不支援透明底，先鋪白底避免透明圖轉黑底
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const encoded = encodeCanvasCompact(canvas, { quality, maxBytes });
        resolve(encoded.dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
