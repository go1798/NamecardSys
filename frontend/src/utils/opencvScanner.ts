import type { CropCorners, CropPoint } from '../types';

/**
 * 台灣標準名片尺寸 90mm × 54mm（比例 5:3）
 * 橫式：1600 × 960；直式：960 × 1600
 */
export const LANDSCAPE_WIDTH = 1600;
export const LANDSCAPE_HEIGHT = 960;
export const PORTRAIT_WIDTH = 960;
export const PORTRAIT_HEIGHT = 1600;

export interface PerspectiveWarpResult {
  blob: Blob;
  dataUrl: string;
  width: number;
  height: number;
  orientation: 'landscape' | 'portrait';
  engine: 'opencv-jscanify' | 'homography-canvas';
}

declare global {
  interface Window {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    cv?: any;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    jscanify?: new () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      findPaperContour: (img: any) => any;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      getCornerPoints: (contour: any) => {
        topLeftCorner?: CropPoint;
        topRightCorner?: CropPoint;
        bottomRightCorner?: CropPoint;
        bottomLeftCorner?: CropPoint;
      };
    };
  }
}

let openCvLoadPromise: Promise<boolean> | null = null;
let jscanifyScriptLoaded = false;

function loadScriptOnce(src: string, timeoutMs: number): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (!settled) {
        settled = true;
        resolve(ok);
      }
    };
    const timer = window.setTimeout(() => finish(false), timeoutMs);
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => {
      window.clearTimeout(timer);
      finish(true);
    };
    script.onerror = () => {
      window.clearTimeout(timer);
      finish(false);
    };
    document.head.appendChild(script);
  });
}

/**
 * 動態載入 OpenCV.js（WASM）與瀏覽器版 jscanify 供即時邊緣偵測與透視校正使用；
 * 若處於離線或逾時狀態，自動回傳 false 並平滑降級至純 Canvas 投影變換，絕不阻塞操作。
 */
export function ensureOpenCvLoaded(timeoutMs = 7000): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.cv && typeof window.cv.Mat === 'function') {
    return Promise.resolve(true);
  }
  if (openCvLoadPromise) return openCvLoadPromise;

  openCvLoadPromise = new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (ready: boolean) => {
      if (!settled) {
        settled = true;
        resolve(ready);
      }
    };

    const timer = window.setTimeout(() => finish(false), timeoutMs);

    // 同步載入純瀏覽器版 jscanify（不依賴 Node native canvas）
    if (!jscanifyScriptLoaded && !window.jscanify) {
      jscanifyScriptLoaded = true;
      void loadScriptOnce(
        'https://cdn.jsdelivr.net/gh/ColonelParrot/jscanify@master/src/jscanify.min.js',
        timeoutMs
      );
    }

    const script = document.createElement('script');
    script.src = 'https://docs.opencv.org/4.9.0/opencv.js';
    script.async = true;
    script.onload = () => {
      const checkReady = () => {
        if (window.cv && typeof window.cv.Mat === 'function') {
          window.clearTimeout(timer);
          finish(true);
        } else if (window.cv && 'onRuntimeInitialized' in window.cv) {
          window.cv.onRuntimeInitialized = () => {
            window.clearTimeout(timer);
            finish(true);
          };
        } else {
          window.setTimeout(checkReady, 120);
        }
      };
      checkReady();
    };
    script.onerror = () => {
      window.clearTimeout(timer);
      finish(false);
    };
    document.head.appendChild(script);
  });

  return openCvLoadPromise;
}

export function getDefaultCorners(width: number, height: number): CropCorners {
  const padX = Math.round(width * 0.08);
  const padY = Math.round(height * 0.08);
  return {
    topLeft: { x: padX, y: padY },
    topRight: { x: width - padX, y: padY },
    bottomRight: { x: width - padX, y: height - padY },
    bottomLeft: { x: padX, y: height - padY },
  };
}

function dist(a: CropPoint, b: CropPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * 依四個頂點邊長自動判斷橫式（1600×960）或直式（960×1600）
 */
export function inferOrientationFromCorners(corners: CropCorners): {
  orientation: 'landscape' | 'portrait';
  width: number;
  height: number;
} {
  const avgWidth = (dist(corners.topLeft, corners.topRight) + dist(corners.bottomLeft, corners.bottomRight)) / 2;
  const avgHeight = (dist(corners.topLeft, corners.bottomLeft) + dist(corners.topRight, corners.bottomRight)) / 2;
  if (avgHeight > avgWidth * 1.08) {
    return { orientation: 'portrait', width: PORTRAIT_WIDTH, height: PORTRAIT_HEIGHT };
  }
  return { orientation: 'landscape', width: LANDSCAPE_WIDTH, height: LANDSCAPE_HEIGHT };
}

function orderFourPoints(pts: CropPoint[]): CropCorners {
  const bySum = [...pts].sort((a, b) => a.x + a.y - (b.x + b.y));
  const byDiff = [...pts].sort((a, b) => a.y - a.x - (b.y - b.x));
  return {
    topLeft: bySum[0],
    bottomRight: bySum[bySum.length - 1],
    topRight: byDiff[0],
    bottomLeft: byDiff[byDiff.length - 1],
  };
}

/**
 * 使用 OpenCV.js + jscanify（或原生 OpenCV 最大四邊形輪廓偵測）自動定位名片四頂點
 */
export async function detectCardCorners(image: HTMLImageElement): Promise<{
  corners: CropCorners;
  detectedByOpenCv: boolean;
}> {
  const fallback = getDefaultCorners(image.naturalWidth, image.naturalHeight);
  const cvReady = await ensureOpenCvLoaded(4500);
  if (!cvReady || !window.cv) {
    return { corners: fallback, detectedByOpenCv: false };
  }

  try {
    // 縮放到最長邊 1000px 加速邊緣偵測
    const maxDim = 1000;
    const scale = Math.min(1, maxDim / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.naturalWidth * scale);
    canvas.height = Math.round(image.naturalHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return { corners: fallback, detectedByOpenCv: false };
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);

    const imgMat = window.cv.imread(canvas);
    const inv = 1 / scale;
    let detected: CropCorners | null = null;

    // 優先使用已載入的瀏覽器版 jscanify
    if (window.jscanify) {
      const scanner = new window.jscanify();
      const contour = scanner.findPaperContour(imgMat);
      if (contour) {
        const pts = scanner.getCornerPoints(contour);
        contour.delete();
        if (
          pts?.topLeftCorner &&
          pts?.topRightCorner &&
          pts?.bottomRightCorner &&
          pts?.bottomLeftCorner
        ) {
          detected = {
            topLeft: {
              x: Math.round(pts.topLeftCorner.x * inv),
              y: Math.round(pts.topLeftCorner.y * inv),
            },
            topRight: {
              x: Math.round(pts.topRightCorner.x * inv),
              y: Math.round(pts.topRightCorner.y * inv),
            },
            bottomRight: {
              x: Math.round(pts.bottomRightCorner.x * inv),
              y: Math.round(pts.bottomRightCorner.y * inv),
            },
            bottomLeft: {
              x: Math.round(pts.bottomLeftCorner.x * inv),
              y: Math.round(pts.bottomLeftCorner.y * inv),
            },
          };
        }
      }
    }

    // 內建 OpenCV.js 最大四邊形輪廓偵測（Canny + findContours + approxPolyDP）
    if (!detected) {
      const gray = new window.cv.Mat();
      const blurred = new window.cv.Mat();
      const edged = new window.cv.Mat();
      const contours = new window.cv.MatVector();
      const hierarchy = new window.cv.Mat();

      window.cv.cvtColor(imgMat, gray, window.cv.COLOR_RGBA2GRAY);
      window.cv.GaussianBlur(gray, blurred, new window.cv.Size(5, 5), 0);
      window.cv.Canny(blurred, edged, 50, 150);
      window.cv.findContours(
        edged,
        contours,
        hierarchy,
        window.cv.RETR_EXTERNAL,
        window.cv.CHAIN_APPROX_SIMPLE
      );

      let maxArea = 0;
      let bestPts: CropPoint[] | null = null;
      for (let i = 0; i < contours.size(); i++) {
        const cnt = contours.get(i);
        const area = window.cv.contourArea(cnt);
        if (area <= maxArea) {
          cnt.delete();
          continue;
        }
        const peri = window.cv.arcLength(cnt, true);
        const approx = new window.cv.Mat();
        window.cv.approxPolyDP(cnt, approx, 0.02 * peri, true);
        if (approx.rows === 4) {
          maxArea = area;
          bestPts = [
            { x: Math.round(approx.data32S[0] * inv), y: Math.round(approx.data32S[1] * inv) },
            { x: Math.round(approx.data32S[2] * inv), y: Math.round(approx.data32S[3] * inv) },
            { x: Math.round(approx.data32S[4] * inv), y: Math.round(approx.data32S[5] * inv) },
            { x: Math.round(approx.data32S[6] * inv), y: Math.round(approx.data32S[7] * inv) },
          ];
        }
        approx.delete();
        cnt.delete();
      }

      gray.delete();
      blurred.delete();
      edged.delete();
      contours.delete();
      hierarchy.delete();

      if (bestPts) {
        detected = orderFourPoints(bestPts);
      }
    }

    imgMat.delete();

    if (detected) {
      // 驗證面積至少佔原圖 8% 避免誤偵測小雜訊
      const w = dist(detected.topLeft, detected.topRight);
      const h = dist(detected.topLeft, detected.bottomLeft);
      const areaRatio = (w * h) / (image.naturalWidth * image.naturalHeight);
      if (areaRatio >= 0.08 && areaRatio <= 0.99) {
        return { corners: detected, detectedByOpenCv: true };
      }
    }
  } catch (err) {
    console.warn('[OpenCV/jscanify] Contour detection fallback:', err);
  }

  return { corners: fallback, detectedByOpenCv: false };
}

/**
 * 求解 3×3 投影單應矩陣（目標影像座標 -> 來源原圖座標），用於純 Canvas 離線透視拉平
 */
function computeHomography(
  src: [CropPoint, CropPoint, CropPoint, CropPoint],
  dst: [CropPoint, CropPoint, CropPoint, CropPoint]
): number[] {
  const A: number[][] = [];
  const b: number[] = [];

  for (let i = 0; i < 4; i++) {
    const sx = src[i].x;
    const sy = src[i].y;
    const dx = dst[i].x;
    const dy = dst[i].y;
    A.push([sx, sy, 1, 0, 0, 0, -dx * sx, -dx * sy]);
    b.push(dx);
    A.push([0, 0, 0, sx, sy, 1, -dy * sx, -dy * sy]);
    b.push(dy);
  }

  // Gaussian elimination with partial pivoting
  const n = 8;
  const aug = A.map((row, idx) => [...row, b[idx]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(aug[r][col]) > Math.abs(aug[pivot][col])) {
        pivot = r;
      }
    }
    [aug[col], aug[pivot]] = [aug[pivot], aug[col]];

    const div = aug[col][col] || 1e-12;
    for (let j = col; j <= n; j++) aug[col][j] /= div;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = aug[r][col];
      for (let j = col; j <= n; j++) {
        aug[r][j] -= factor * aug[col][j];
      }
    }
  }

  return [
    aug[0][n],
    aug[1][n],
    aug[2][n],
    aug[3][n],
    aug[4][n],
    aug[5][n],
    aug[6][n],
    aug[7][n],
    1,
  ];
}

function warpWithPureCanvas(
  image: HTMLImageElement,
  corners: CropCorners,
  outW: number,
  outH: number
): HTMLCanvasElement {
  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = image.naturalWidth;
  srcCanvas.height = image.naturalHeight;
  const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true })!;
  srcCtx.drawImage(image, 0, 0);
  const srcData = srcCtx.getImageData(0, 0, srcCanvas.width, srcCanvas.height);

  const dstCanvas = document.createElement('canvas');
  dstCanvas.width = outW;
  dstCanvas.height = outH;
  const dstCtx = dstCanvas.getContext('2d')!;
  const dstImageData = dstCtx.createImageData(outW, outH);

  // 計算反向映射 H: 目標矩形 -> 原圖四邊形
  const H = computeHomography(
    [
      { x: 0, y: 0 },
      { x: outW - 1, y: 0 },
      { x: outW - 1, y: outH - 1 },
      { x: 0, y: outH - 1 },
    ],
    [corners.topLeft, corners.topRight, corners.bottomRight, corners.bottomLeft]
  );

  const sw = srcCanvas.width;
  const sh = srcCanvas.height;
  const srcBuf = srcData.data;
  const dstBuf = dstImageData.data;

  for (let y = 0; y < outH; y++) {
    for (let x = 0; x < outW; x++) {
      const denom = H[6] * x + H[7] * y + H[8];
      const sx = (H[0] * x + H[1] * y + H[2]) / denom;
      const sy = (H[3] * x + H[4] * y + H[5]) / denom;

      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const dstIdx = (y * outW + x) * 4;

      if (x0 >= 0 && x0 < sw - 1 && y0 >= 0 && y0 < sh - 1) {
        const fx = sx - x0;
        const fy = sy - y0;
        const w00 = (1 - fx) * (1 - fy);
        const w10 = fx * (1 - fy);
        const w01 = (1 - fx) * fy;
        const w11 = fx * fy;

        const i00 = (y0 * sw + x0) * 4;
        const i10 = i00 + 4;
        const i01 = i00 + sw * 4;
        const i11 = i01 + 4;

        dstBuf[dstIdx] = srcBuf[i00] * w00 + srcBuf[i10] * w10 + srcBuf[i01] * w01 + srcBuf[i11] * w11;
        dstBuf[dstIdx + 1] =
          srcBuf[i00 + 1] * w00 + srcBuf[i10 + 1] * w10 + srcBuf[i01 + 1] * w01 + srcBuf[i11 + 1] * w11;
        dstBuf[dstIdx + 2] =
          srcBuf[i00 + 2] * w00 + srcBuf[i10 + 2] * w10 + srcBuf[i01 + 2] * w01 + srcBuf[i11 + 2] * w11;
        dstBuf[dstIdx + 3] = 255;
      } else {
        dstBuf[dstIdx] = 248;
        dstBuf[dstIdx + 1] = 250;
        dstBuf[dstIdx + 2] = 252;
        dstBuf[dstIdx + 3] = 255;
      }
    }
  }

  dstCtx.putImageData(dstImageData, 0, 0);
  return dstCanvas;
}

/**
 * 執行四頂點透視拉平，並輸出台灣標準名片比例（1600×960 或 960×1600）之 WebP (quality: 0.9)
 */
export async function warpCardToWebP(
  image: HTMLImageElement,
  corners: CropCorners,
  forcedOrientation?: 'auto' | 'landscape' | 'portrait'
): Promise<PerspectiveWarpResult> {
  const inferred = inferOrientationFromCorners(corners);
  const orientation =
    forcedOrientation && forcedOrientation !== 'auto' ? forcedOrientation : inferred.orientation;
  const outW = orientation === 'landscape' ? LANDSCAPE_WIDTH : PORTRAIT_WIDTH;
  const outH = orientation === 'landscape' ? LANDSCAPE_HEIGHT : PORTRAIT_HEIGHT;

  let outputCanvas: HTMLCanvasElement;
  let engine: PerspectiveWarpResult['engine'] = 'homography-canvas';

  // 若 OpenCV.js 已就緒，優先使用 OpenCV getPerspectiveTransform + warpPerspective
  if (window.cv && typeof window.cv.getPerspectiveTransform === 'function') {
    try {
      const srcCanvas = document.createElement('canvas');
      srcCanvas.width = image.naturalWidth;
      srcCanvas.height = image.naturalHeight;
      srcCanvas.getContext('2d')!.drawImage(image, 0, 0);

      const srcMat = window.cv.imread(srcCanvas);
      const dstMat = new window.cv.Mat();
      const srcCoords = window.cv.matFromArray(4, 1, window.cv.CV_32FC2, [
        corners.topLeft.x,
        corners.topLeft.y,
        corners.topRight.x,
        corners.topRight.y,
        corners.bottomRight.x,
        corners.bottomRight.y,
        corners.bottomLeft.x,
        corners.bottomLeft.y,
      ]);
      const dstCoords = window.cv.matFromArray(4, 1, window.cv.CV_32FC2, [
        0,
        0,
        outW,
        0,
        outW,
        outH,
        0,
        outH,
      ]);

      const M = window.cv.getPerspectiveTransform(srcCoords, dstCoords);
      window.cv.warpPerspective(
        srcMat,
        dstMat,
        M,
        new window.cv.Size(outW, outH),
        window.cv.INTER_CUBIC,
        window.cv.BORDER_REPLICATE
      );

      outputCanvas = document.createElement('canvas');
      outputCanvas.width = outW;
      outputCanvas.height = outH;
      window.cv.imshow(outputCanvas, dstMat);

      srcMat.delete();
      dstMat.delete();
      srcCoords.delete();
      dstCoords.delete();
      M.delete();
      engine = 'opencv-jscanify';
    } catch (err) {
      console.warn('[OpenCV warpPerspective] Falling back to pure canvas:', err);
      outputCanvas = warpWithPureCanvas(image, corners, outW, outH);
    }
  } else {
    outputCanvas = warpWithPureCanvas(image, corners, outW, outH);
  }

  const blob = await new Promise<Blob>((resolve, reject) => {
    outputCanvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error('無法輸出 WebP 影像'));
      },
      'image/webp',
      0.9
    );
  });

  const dataUrl = outputCanvas.toDataURL('image/webp', 0.9);
  return {
    blob,
    dataUrl,
    width: outW,
    height: outH,
    orientation,
    engine,
  };
}
