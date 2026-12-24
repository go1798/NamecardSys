import { encodeCanvasCompact } from './imageCompress';

export type CardEnhanceMode = 'auto' | 'original' | 'high_contrast';

export const CARD_ENHANCE_LABELS: Record<CardEnhanceMode, string> = {
  auto: '自動增強',
  original: '原圖',
  high_contrast: '高對比',
};

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

/**
 * 純前端高速名片影像增強（約 30~60ms 完成）：
 * 1. 安全白平衡（高光白點校正＋深色名片防漂白保護，消除餐廳黃光／藍光色偏）
 * 2. 溫和對比與去灰霧拉伸（依 2%~98% 亮度分佈壓黑文字、提亮底色）
 * 3. Unsharp Mask 3×3 銳化（專強化中文小字、統編與電話號碼邊緣）
 */
export function enhanceCardCanvas(
  sourceCanvas: HTMLCanvasElement,
  mode: CardEnhanceMode
): HTMLCanvasElement {
  if (mode === 'original') return sourceCanvas;

  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const ctx = outCanvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(sourceCanvas, 0, 0);

  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;
  const pixelCount = w * h;

  // Step 1: 統計亮度直方圖與高光色彩（取樣步距 2 加速，同時精準穩定）
  const lumaHist = new Uint32Array(256);
  let lumaSum = 0;
  let sampleCount = 0;

  for (let i = 0; i < data.length; i += 8) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const luma = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
    lumaHist[luma] += 1;
    lumaSum += luma;
    sampleCount += 1;
  }

  const avgLuma = sampleCount > 0 ? lumaSum / sampleCount : 128;
  const isDarkCard = avgLuma < 88; // 黑底／深藍底名片自動啟用防漂白保護

  // 找第 2%（暗部）與第 92%（紙面白點參考）及 98%（極亮部）
  const findPercentile = (pct: number): number => {
    const target = sampleCount * pct;
    let acc = 0;
    for (let v = 0; v < 256; v++) {
      acc += lumaHist[v];
      if (acc >= target) return v;
    }
    return 255;
  };

  const p02 = findPercentile(0.02);
  const p90 = findPercentile(0.9);
  const p98 = findPercentile(0.98);

  // 計算高光區（亮度 >= p90 且 <= 252）平均 RGB 作為白點參考，消除黃光／偏冷色偏
  let hiR = 0;
  let hiG = 0;
  let hiB = 0;
  let hiCount = 0;
  const hiFloor = Math.max(90, p90);

  for (let i = 0; i < data.length; i += 8) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;
    if (luma >= hiFloor && luma <= 252) {
      hiR += r;
      hiG += g;
      hiB += b;
      hiCount += 1;
    }
  }

  let gainR = 1;
  let gainG = 1;
  let gainB = 1;

  if (hiCount > 50) {
    const avgHiR = hiR / hiCount;
    const avgHiG = hiG / hiCount;
    const avgHiB = hiB / hiCount;
    const targetWhite =
      mode === 'high_contrast'
        ? isDarkCard
          ? Math.max(avgHiR, avgHiG, avgHiB, 210)
          : 248
        : isDarkCard
          ? (avgHiR + avgHiG + avgHiB) / 3
          : Math.min(244, Math.max(222, (avgHiR + avgHiG + avgHiB) / 3 * 1.06));

    // 深色名片套用較保守的白平衡混合比例，保留原有品牌底色
    const wbStrength = isDarkCard ? 0.35 : mode === 'high_contrast' ? 0.92 : 0.78;
    const rawGainR = targetWhite / Math.max(40, avgHiR);
    const rawGainG = targetWhite / Math.max(40, avgHiG);
    const rawGainB = targetWhite / Math.max(40, avgHiB);

    const clampGain = (g: number) => Math.max(0.78, Math.min(1.38, g));
    gainR = 1 + (clampGain(rawGainR) - 1) * wbStrength;
    gainG = 1 + (clampGain(rawGainG) - 1) * wbStrength;
    gainB = 1 + (clampGain(rawGainB) - 1) * wbStrength;
  }

  // Step 2: 白平衡 ＋ 溫和對比拉伸（壓黑字體、除灰霧）
  const blackFloor = isDarkCard
    ? Math.max(0, p02 * 0.45)
    : mode === 'high_contrast'
      ? Math.min(48, p02 + 8)
      : Math.min(34, p02 * 0.75);
  const whiteCeil = Math.max(blackFloor + 120, mode === 'high_contrast' ? Math.min(242, p98) : Math.max(235, p98));
  const contrastScale = 255 / (whiteCeil - blackFloor);
  const contrastBlend = isDarkCard ? 0.35 : mode === 'high_contrast' ? 0.9 : 0.58;

  const adjusted = new Uint8ClampedArray(data.length);
  for (let i = 0; i < data.length; i += 4) {
    const wr = data[i] * gainR;
    const wg = data[i + 1] * gainG;
    const wb = data[i + 2] * gainB;

    const cr = (wr - blackFloor) * contrastScale;
    const cg = (wg - blackFloor) * contrastScale;
    const cb = (wb - blackFloor) * contrastScale;

    adjusted[i] = clampByte(wr * (1 - contrastBlend) + cr * contrastBlend);
    adjusted[i + 1] = clampByte(wg * (1 - contrastBlend) + cg * contrastBlend);
    adjusted[i + 2] = clampByte(wb * (1 - contrastBlend) + cb * contrastBlend);
    adjusted[i + 3] = 255;
  }

  // Step 3: 輕量 Unsharp Mask 3×3 銳化（專強化細小文字與線條，忽略平緩底色避免噪點）
  const sharpAmount = mode === 'high_contrast' ? 0.65 : 0.42;
  const edgeThreshold = 6;

  // 複製邊界像素
  data.set(adjusted);

  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const idx = (row + x) * 4;
      const top = ((y - 1) * w + x) * 4;
      const bot = ((y + 1) * w + x) * 4;
      const left = idx - 4;
      const right = idx + 4;

      for (let c = 0; c < 3; c++) {
        const center = adjusted[idx + c];
        const avgNeighbor =
          (adjusted[top + c] + adjusted[bot + c] + adjusted[left + c] + adjusted[right + c]) * 0.25;
        const diff = center - avgNeighbor;
        if (Math.abs(diff) > edgeThreshold) {
          data[idx + c] = clampByte(center + diff * sharpAmount);
        }
      }
    }
  }

  // 安全防呆：極小圖不處理
  if (pixelCount > 0) {
    ctx.putImageData(imgData, 0, 0);
  }
  return outCanvas;
}

/**
 * 依據已拉平的原圖 dataUrl，1 秒切換套用「自動增強 / 原圖 / 高對比」並輸出精簡 WebP
 */
export async function applyCardEnhanceMode(
  rawWarpedDataUrl: string,
  mode: CardEnhanceMode
): Promise<{ blob: Blob; dataUrl: string; width: number; height: number }> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('無法載入名片影像'));
    el.src = rawWarpedDataUrl;
  });

  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth || img.width;
  canvas.height = img.naturalHeight || img.height;
  canvas.getContext('2d')!.drawImage(img, 0, 0);

  const enhanced = enhanceCardCanvas(canvas, mode);
  const encoded = encodeCanvasCompact(enhanced, {
    quality: 0.76,
    maxBytes: 115_000,
    minQuality: 0.62,
  });

  return {
    blob: encoded.blob,
    dataUrl: encoded.dataUrl,
    width: enhanced.width,
    height: enhanced.height,
  };
}
