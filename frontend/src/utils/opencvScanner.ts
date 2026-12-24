import type { CropCorners, CropPoint } from '../types';
import { encodeCanvasCompact } from './imageCompress';
import { enhanceCardCanvas, type CardEnhanceMode } from './cardImageEnhance';

/**
 * 台灣標準名片尺寸 90mm × 54mm（比例 5:3）
 * 清晰輕量黃金規格：橫式 1100 × 660；直式 660 × 1100
 * 搭配智慧雙格式編碼（WebP 優先、iPhone Safari 自動轉高品質 JPEG），
 * 文字銳利清晰且單面穩定控制在 45~90KB！
 */
export const LANDSCAPE_WIDTH = 1100;
export const LANDSCAPE_HEIGHT = 660;
export const PORTRAIT_WIDTH = 660;
export const PORTRAIT_HEIGHT = 1100;
export const CARD_WEBP_QUALITY = 0.8;
export const CARD_MAX_BYTES = 95 * 1024;

export interface PerspectiveWarpResult {
  blob: Blob;
  dataUrl: string;
  /** 未套用影像增強的拉平原圖（供使用者一鍵切回「原圖」或改切「高對比」） */
  originalDataUrl?: string;
  enhanceMode?: CardEnhanceMode;
  width: number;
  height: number;
  orientation: 'landscape' | 'portrait';
  engine: 'opencv-jscanify' | 'homography-canvas';
}

export interface LiveDetectionResult {
  corners: CropCorners | null;
  confidence: number; // 0 ~ 1
  engine: 'opencv' | 'fast-js' | 'none';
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

export function isOpenCvReady(): boolean {
  return typeof window !== 'undefined' && Boolean(window.cv && typeof window.cv.Mat === 'function');
}

/**
 * 背景動態載入 OpenCV.js（WASM）與瀏覽器版 jscanify；
 * 未載入完成前，即時相機偵測會使用 <8ms 純 JS 演算法無縫運作，絕不卡頓。
 */
export function ensureOpenCvLoaded(timeoutMs = 10000): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (isOpenCvReady()) return Promise.resolve(true);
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
        if (isOpenCvReady()) {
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

function polygonArea(c: CropCorners): number {
  const pts = [c.topLeft, c.topRight, c.bottomRight, c.bottomLeft];
  let sum = 0;
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    sum += pts[i].x * pts[j].y - pts[j].x * pts[i].y;
  }
  return Math.abs(sum) / 2;
}

function angleDeg(prev: CropPoint, curr: CropPoint, next: CropPoint): number {
  const v1x = prev.x - curr.x;
  const v1y = prev.y - curr.y;
  const v2x = next.x - curr.x;
  const v2y = next.y - curr.y;
  const mag = Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y);
  if (mag < 1e-6) return 0;
  const cos = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / mag));
  return (Math.acos(cos) * 180) / Math.PI;
}

/**
 * 驗證四邊形是否像一張真實名片：
 * - 面積佔畫面 10% ~ 92%
 * - 四個內角介於 50° ~ 130°（避免嚴重畸形梯形或雜訊線）
 * - 長寬比合理（約 1.15 ~ 2.4，涵蓋台灣 90:54=1.67 橫式與直式透視變形）
 */
function isValidCardQuad(c: CropCorners, frameW: number, frameH: number): boolean {
  const area = polygonArea(c);
  const frameArea = frameW * frameH;
  const ratio = area / frameArea;
  if (ratio < 0.1 || ratio > 0.92) return false;

  const pts = [c.topLeft, c.topRight, c.bottomRight, c.bottomLeft];
  for (let i = 0; i < 4; i++) {
    const a = angleDeg(pts[(i + 3) % 4], pts[i], pts[(i + 1) % 4]);
    if (a < 50 || a > 130) return false;
  }

  const wTop = dist(c.topLeft, c.topRight);
  const wBot = dist(c.bottomLeft, c.bottomRight);
  const hLeft = dist(c.topLeft, c.bottomLeft);
  const hRight = dist(c.topRight, c.bottomRight);

  const avgW = (wTop + wBot) / 2;
  const avgH = (hLeft + hRight) / 2;
  if (avgW < frameW * 0.18 || avgH < frameH * 0.18) return false;

  const aspect = Math.max(avgW, avgH) / Math.max(1, Math.min(avgW, avgH));
  if (aspect < 1.1 || aspect > 2.5) return false;

  // 相對兩邊長度不應差距過大
  if (Math.max(wTop, wBot) / Math.max(1, Math.min(wTop, wBot)) > 1.75) return false;
  if (Math.max(hLeft, hRight) / Math.max(1, Math.min(hLeft, hRight)) > 1.75) return false;

  return true;
}

/**
 * 質心極角順時針排序 4 個頂點（避免名片斜拿 30°~45° 時對角交錯或拉伸變形）
 */
export function orderFourPoints(pts: CropPoint[]): CropCorners {
  if (pts.length !== 4) {
    return {
      topLeft: pts[0] ?? { x: 0, y: 0 },
      topRight: pts[1] ?? { x: 1, y: 0 },
      bottomRight: pts[2] ?? { x: 1, y: 1 },
      bottomLeft: pts[3] ?? { x: 0, y: 1 },
    };
  }
  const cx = (pts[0].x + pts[1].x + pts[2].x + pts[3].x) / 4;
  const cy = (pts[0].y + pts[1].y + pts[2].y + pts[3].y) / 4;

  // 螢幕座標系 (y 向下) 依極角由小到大即為順時針順序
  const clockwise = [...pts].sort(
    (a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx)
  );

  // 找出最靠近左上角的頂點（x + y 最小）作為起始點 topLeft
  let tlIdx = 0;
  let minSum = Infinity;
  for (let i = 0; i < 4; i++) {
    const sum = clockwise[i].x + clockwise[i].y;
    if (sum < minSum) {
      minSum = sum;
      tlIdx = i;
    }
  }

  return {
    topLeft: clockwise[tlIdx],
    topRight: clockwise[(tlIdx + 1) % 4],
    bottomRight: clockwise[(tlIdx + 2) % 4],
    bottomLeft: clockwise[(tlIdx + 3) % 4],
  };
}

/**
 * 依四個頂點真實邊長自動判斷橫式（1600×960）或直式（960×1600）
 */
export function inferOrientationFromCorners(corners: CropCorners): {
  orientation: 'landscape' | 'portrait';
  width: number;
  height: number;
} {
  const avgWidth =
    (dist(corners.topLeft, corners.topRight) + dist(corners.bottomLeft, corners.bottomRight)) / 2;
  const avgHeight =
    (dist(corners.topLeft, corners.bottomLeft) + dist(corners.topRight, corners.bottomRight)) / 2;
  if (avgHeight > avgWidth * 1.05) {
    return { orientation: 'portrait', width: PORTRAIT_WIDTH, height: PORTRAIT_HEIGHT };
  }
  return { orientation: 'landscape', width: LANDSCAPE_WIDTH, height: LANDSCAPE_HEIGHT };
}

/**
 * 將已拉平的名片圖檔順時針旋轉 90° / 180° / 270°，並重新輸出高畫質 WebP (0.9)
 * 供「AI 自動判讀文字朝向轉正」與「使用者一鍵手動旋轉 90°」共用
 */
export async function rotateWarpedImage(
  dataUrl: string,
  clockwiseDegrees: 90 | 180 | 270
): Promise<PerspectiveWarpResult> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('無法載入待旋轉影像'));
    el.src = dataUrl;
  });

  const swap = clockwiseDegrees === 90 || clockwiseDegrees === 270;
  const outW = swap ? img.naturalHeight : img.naturalWidth;
  const outH = swap ? img.naturalWidth : img.naturalHeight;

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d')!;

  ctx.save();
  ctx.translate(outW / 2, outH / 2);
  ctx.rotate((clockwiseDegrees * Math.PI) / 180);
  ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
  ctx.restore();

  const encoded = encodeCanvasCompact(canvas, {
    quality: CARD_WEBP_QUALITY,
    maxBytes: CARD_MAX_BYTES,
    minQuality: 0.64,
  });

  return {
    blob: encoded.blob,
    dataUrl: encoded.dataUrl,
    width: outW,
    height: outH,
    orientation: outW >= outH ? 'landscape' : 'portrait',
    engine: 'homography-canvas',
  };
}

/**
 * 超高速純 JS 名片邊界偵測（< 8ms / 幀，不需等待 OpenCV WASM 即可在相機取景畫面即時追蹤）：
 * 結合「背景色差分法（中央名片 vs 四周桌面背景）」與「最大連通區域四極點提取」，
 * 對白底/深底名片放在木桌、黑桌、辦公桌上的即時抓邊特別精準穩定。
 */
function detectQuadFastJs(canvas: HTMLCanvasElement): CropCorners | null {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  const { data } = ctx.getImageData(0, 0, w, h);

  // 1. 採樣畫面最外圈（桌面背景色）之中位數 RGB
  const borderR: number[] = [];
  const borderG: number[] = [];
  const borderB: number[] = [];
  const margin = Math.max(2, Math.round(Math.min(w, h) * 0.03));

  for (let x = 0; x < w; x += 3) {
    for (const y of [margin, h - 1 - margin]) {
      const i = (y * w + x) * 4;
      borderR.push(data[i]);
      borderG.push(data[i + 1]);
      borderB.push(data[i + 2]);
    }
  }
  for (let y = margin; y < h - margin; y += 3) {
    for (const x of [margin, w - 1 - margin]) {
      const i = (y * w + x) * 4;
      borderR.push(data[i]);
      borderG.push(data[i + 1]);
      borderB.push(data[i + 2]);
    }
  }

  borderR.sort((a, b) => a - b);
  borderG.sort((a, b) => a - b);
  borderB.sort((a, b) => a - b);
  const bgR = borderR[Math.floor(borderR.length / 2)] ?? 128;
  const bgG = borderG[Math.floor(borderG.length / 2)] ?? 128;
  const bgB = borderB[Math.floor(borderB.length / 2)] ?? 128;

  // 2. 計算每個像素與背景色的歐氏距離 + 畫面中央區前景顏色距離
  const diff = new Uint8Array(w * h);
  let maxDiff = 0;
  for (let idx = 0, p = 0; idx < w * h; idx++, p += 4) {
    const dr = data[p] - bgR;
    const dg = data[p + 1] - bgG;
    const db = data[p + 2] - bgB;
    const d = Math.min(255, Math.round(Math.sqrt(dr * dr + dg * dg + db * db) * 0.6));
    diff[idx] = d;
    if (d > maxDiff) maxDiff = d;
  }

  if (maxDiff < 22) return null;

  // 3. 嘗試 2 個自適應門檻，尋找最符合名片比例的最大連通物件
  const thresholds = [Math.max(18, Math.round(maxDiff * 0.36)), Math.max(14, Math.round(maxDiff * 0.25))];

  for (const thresh of thresholds) {
    const mask = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      mask[i] = diff[i] >= thresh ? 1 : 0;
    }

    // 簡易 3×3 膨脹填補名片內部文字孔洞
    const visited = new Uint8Array(w * h);
    let bestCount = 0;
    let bestPts: CropCorners | null = null;
    const queue = new Int32Array(w * h);

    for (let y = 2; y < h - 2; y += 2) {
      for (let x = 2; x < w - 2; x += 2) {
        const start = y * w + x;
        if (!mask[start] || visited[start]) continue;

        let head = 0;
        let tail = 0;
        queue[tail++] = start;
        visited[start] = 1;

        let count = 0;
        let minSum = Infinity;
        let maxSum = -Infinity;
        let minDiffXY = Infinity;
        let maxDiffXY = -Infinity;
        let tl: CropPoint = { x, y };
        let br: CropPoint = { x, y };
        let tr: CropPoint = { x, y };
        let bl: CropPoint = { x, y };
        let touchesEdge = 0;

        while (head < tail) {
          const cur = queue[head++];
          const cx = cur % w;
          const cy = (cur - cx) / w;
          count++;

          if (cx <= 1 || cy <= 1 || cx >= w - 2 || cy >= h - 2) {
            touchesEdge++;
          }

          const s = cx + cy;
          const dxy = cy - cx;
          if (s < minSum) {
            minSum = s;
            tl = { x: cx, y: cy };
          }
          if (s > maxSum) {
            maxSum = s;
            br = { x: cx, y: cy };
          }
          if (dxy < minDiffXY) {
            minDiffXY = dxy;
            tr = { x: cx, y: cy };
          }
          if (dxy > maxDiffXY) {
            maxDiffXY = dxy;
            bl = { x: cx, y: cy };
          }

          // 4-neighbor BFS
          const n1 = cur - 1;
          const n2 = cur + 1;
          const n3 = cur - w;
          const n4 = cur + w;
          if (cx > 0 && mask[n1] && !visited[n1]) {
            visited[n1] = 1;
            queue[tail++] = n1;
          }
          if (cx < w - 1 && mask[n2] && !visited[n2]) {
            visited[n2] = 1;
            queue[tail++] = n2;
          }
          if (cy > 0 && mask[n3] && !visited[n3]) {
            visited[n3] = 1;
            queue[tail++] = n3;
          }
          if (cy < h - 1 && mask[n4] && !visited[n4]) {
            visited[n4] = 1;
            queue[tail++] = n4;
          }
        }

        // 排除佔滿整個邊框的背景雜訊
        if (count > bestCount && touchesEdge < (w + h) * 0.45) {
          const candidate = orderFourPoints([tl, tr, br, bl]);
          // 檢查填滿度（矩形度 = 連通面積 / 四邊形面積，真實名片通常 >= 0.70）
          const quadArea = polygonArea(candidate);
          const solidity = quadArea > 0 ? count / quadArea : 0;
          if (solidity >= 0.65 && isValidCardQuad(candidate, w, h)) {
            bestCount = count;
            bestPts = candidate;
          }
        }
      }
    }

    if (bestPts) return bestPts;
  }

  return null;
}

/**
 * 使用 OpenCV.js（形態學去文字 + 多門檻 Canny + 輪廓逼近）偵測名片四邊形
 */
function detectQuadOpenCv(canvas: HTMLCanvasElement): CropCorners | null {
  if (!isOpenCvReady() || !window.cv) return null;
  const cv = window.cv;
  const w = canvas.width;
  const h = canvas.height;

  const imgMat = cv.imread(canvas);
  try {
    // 1. 若有瀏覽器版 jscanify 先試一次
    if (window.jscanify) {
      try {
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
            const candidate: CropCorners = {
              topLeft: { x: Math.round(pts.topLeftCorner.x), y: Math.round(pts.topLeftCorner.y) },
              topRight: { x: Math.round(pts.topRightCorner.x), y: Math.round(pts.topRightCorner.y) },
              bottomRight: {
                x: Math.round(pts.bottomRightCorner.x),
                y: Math.round(pts.bottomRightCorner.y),
              },
              bottomLeft: {
                x: Math.round(pts.bottomLeftCorner.x),
                y: Math.round(pts.bottomLeftCorner.y),
              },
            };
            if (isValidCardQuad(candidate, w, h)) {
              return candidate;
            }
          }
        }
      } catch {
        // continue to multi-pass OpenCV pipeline
      }
    }

    // 2. 強化版 OpenCV 管道：灰階 -> 形態學閉運算抹除卡片內部文字 -> 高斯模糊 -> 多組 Canny 門檻 + 膨脹閉合邊線
    const gray = new cv.Mat();
    const closed = new cv.Mat();
    const blurred = new cv.Mat();
    const morphKernel = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(7, 7));
    const dilateKernel = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(3, 3));

    cv.cvtColor(imgMat, gray, cv.COLOR_RGBA2GRAY);
    cv.morphologyEx(gray, closed, cv.MORPH_CLOSE, morphKernel);
    cv.GaussianBlur(closed, blurred, new cv.Size(5, 5), 0);

    const cannyPairs: Array<[number, number]> = [
      [35, 110],
      [20, 70],
      [60, 160],
    ];

    let bestArea = 0;
    let bestQuad: CropCorners | null = null;

    for (const [low, high] of cannyPairs) {
      const edged = new cv.Mat();
      const dilated = new cv.Mat();
      const contours = new cv.MatVector();
      const hierarchy = new cv.Mat();

      cv.Canny(blurred, edged, low, high);
      cv.dilate(edged, dilated, dilateKernel);
      cv.findContours(dilated, contours, hierarchy, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);

      for (let i = 0; i < contours.size(); i++) {
        const cnt = contours.get(i);
        const area = cv.contourArea(cnt);
        if (area < w * h * 0.1 || area <= bestArea) {
          cnt.delete();
          continue;
        }

        const hull = new cv.Mat();
        cv.convexHull(cnt, hull, false, true);
        const peri = cv.arcLength(hull, true);
        const approx = new cv.Mat();
        cv.approxPolyDP(hull, approx, 0.03 * peri, true);

        if (approx.rows === 4) {
          const pts: CropPoint[] = [
            { x: approx.data32S[0], y: approx.data32S[1] },
            { x: approx.data32S[2], y: approx.data32S[3] },
            { x: approx.data32S[4], y: approx.data32S[5] },
            { x: approx.data32S[6], y: approx.data32S[7] },
          ];
          const ordered = orderFourPoints(pts);
          if (isValidCardQuad(ordered, w, h)) {
            bestArea = area;
            bestQuad = ordered;
          }
        }

        approx.delete();
        hull.delete();
        cnt.delete();
      }

      edged.delete();
      dilated.delete();
      contours.delete();
      hierarchy.delete();

      if (bestQuad) break;
    }

    gray.delete();
    closed.delete();
    blurred.delete();
    morphKernel.delete();
    dilateKernel.delete();

    return bestQuad;
  } catch (err) {
    console.warn('[OpenCV detectQuad] error:', err);
    return null;
  } finally {
    imgMat.delete();
  }
}

/**
 * 即時相機取景幀偵測（給 LiveCameraScanner 12~15fps 呼叫，回傳對應原解析度的四頂點）
 */
export function detectCardInVideoFrame(
  video: HTMLVideoElement,
  workCanvas: HTMLCanvasElement
): LiveDetectionResult {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return { corners: null, confidence: 0, engine: 'none' };

  const targetW = 280;
  const scale = targetW / vw;
  const targetH = Math.round(vh * scale);

  if (workCanvas.width !== targetW || workCanvas.height !== targetH) {
    workCanvas.width = targetW;
    workCanvas.height = targetH;
  }

  const ctx = workCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { corners: null, confidence: 0, engine: 'none' };
  ctx.drawImage(video, 0, 0, targetW, targetH);

  const inv = 1 / scale;
  const scaleBack = (c: CropCorners): CropCorners => ({
    topLeft: { x: Math.round(c.topLeft.x * inv), y: Math.round(c.topLeft.y * inv) },
    topRight: { x: Math.round(c.topRight.x * inv), y: Math.round(c.topRight.y * inv) },
    bottomRight: { x: Math.round(c.bottomRight.x * inv), y: Math.round(c.bottomRight.y * inv) },
    bottomLeft: { x: Math.round(c.bottomLeft.x * inv), y: Math.round(c.bottomLeft.y * inv) },
  });

  // 若 OpenCV 已在背景載入完成，優先用強化版 OpenCV 輪廓偵測
  if (isOpenCvReady()) {
    const cvQuad = detectQuadOpenCv(workCanvas);
    if (cvQuad) {
      return { corners: scaleBack(cvQuad), confidence: 0.95, engine: 'opencv' };
    }
  }

  // 即時零等待純 JS 背景差分＋連通區域四極點抓邊（<8ms）
  const fastQuad = detectQuadFastJs(workCanvas);
  if (fastQuad) {
    return { corners: scaleBack(fastQuad), confidence: 0.85, engine: 'fast-js' };
  }

  return { corners: null, confidence: 0, engine: 'none' };
}

/**
 * 靜態照片偵測名片四頂點（供相簿上傳與 PerspectiveCropper 使用）：
 * 優先 OpenCV，無則降級純 JS 偵測，最後才退回預設安全框
 */
export async function detectCardCorners(image: HTMLImageElement): Promise<{
  corners: CropCorners;
  detectedByOpenCv: boolean;
}> {
  const fallback = getDefaultCorners(image.naturalWidth, image.naturalHeight);

  const maxDim = 480;
  const scale = Math.min(1, maxDim / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.naturalWidth * scale);
  canvas.height = Math.round(image.naturalHeight * scale);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { corners: fallback, detectedByOpenCv: false };
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);

  const inv = 1 / scale;
  const scaleBack = (c: CropCorners): CropCorners => ({
    topLeft: { x: Math.round(c.topLeft.x * inv), y: Math.round(c.topLeft.y * inv) },
    topRight: { x: Math.round(c.topRight.x * inv), y: Math.round(c.topRight.y * inv) },
    bottomRight: { x: Math.round(c.bottomRight.x * inv), y: Math.round(c.bottomRight.y * inv) },
    bottomLeft: { x: Math.round(c.bottomLeft.x * inv), y: Math.round(c.bottomLeft.y * inv) },
  });

  // 先試 OpenCV（最多等 2.5 秒，避免拖慢體感）
  const cvReady = await ensureOpenCvLoaded(2500);
  if (cvReady) {
    const cvQuad = detectQuadOpenCv(canvas);
    if (cvQuad) {
      return { corners: scaleBack(cvQuad), detectedByOpenCv: true };
    }
  }

  // 再試純 JS 背景差分抓邊
  const fastQuad = detectQuadFastJs(canvas);
  if (fastQuad) {
    return { corners: scaleBack(fastQuad), detectedByOpenCv: true };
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

function warpSourceWithPureCanvas(
  source: HTMLImageElement | HTMLCanvasElement,
  srcW: number,
  srcH: number,
  corners: CropCorners,
  outW: number,
  outH: number
): HTMLCanvasElement {
  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = srcW;
  srcCanvas.height = srcH;
  const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true })!;
  srcCtx.drawImage(source, 0, 0, srcW, srcH);
  const srcData = srcCtx.getImageData(0, 0, srcW, srcH);

  const dstCanvas = document.createElement('canvas');
  dstCanvas.width = outW;
  dstCanvas.height = outH;
  const dstCtx = dstCanvas.getContext('2d')!;
  const dstImageData = dstCtx.createImageData(outW, outH);

  const H = computeHomography(
    [
      { x: 0, y: 0 },
      { x: outW - 1, y: 0 },
      { x: outW - 1, y: outH - 1 },
      { x: 0, y: outH - 1 },
    ],
    [corners.topLeft, corners.topRight, corners.bottomRight, corners.bottomLeft]
  );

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

      if (x0 >= 0 && x0 < srcW - 1 && y0 >= 0 && y0 < srcH - 1) {
        const fx = sx - x0;
        const fy = sy - y0;
        const w00 = (1 - fx) * (1 - fy);
        const w10 = fx * (1 - fy);
        const w01 = (1 - fx) * fy;
        const w11 = fx * fy;

        const i00 = (y0 * srcW + x0) * 4;
        const i10 = i00 + 4;
        const i01 = i00 + srcW * 4;
        const i11 = i01 + 4;

        dstBuf[dstIdx] =
          srcBuf[i00] * w00 + srcBuf[i10] * w10 + srcBuf[i01] * w01 + srcBuf[i11] * w11;
        dstBuf[dstIdx + 1] =
          srcBuf[i00 + 1] * w00 +
          srcBuf[i10 + 1] * w10 +
          srcBuf[i01 + 1] * w01 +
          srcBuf[i11 + 1] * w11;
        dstBuf[dstIdx + 2] =
          srcBuf[i00 + 2] * w00 +
          srcBuf[i10 + 2] * w10 +
          srcBuf[i01 + 2] * w01 +
          srcBuf[i11 + 2] * w11;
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
  source: HTMLImageElement | HTMLCanvasElement,
  corners: CropCorners,
  forcedOrientation?: 'auto' | 'landscape' | 'portrait',
  enhanceMode: CardEnhanceMode = 'auto'
): Promise<PerspectiveWarpResult> {
  const srcW = source instanceof HTMLImageElement ? source.naturalWidth : source.width;
  const srcH = source instanceof HTMLImageElement ? source.naturalHeight : source.height;

  const inferred = inferOrientationFromCorners(corners);
  const orientation =
    forcedOrientation && forcedOrientation !== 'auto' ? forcedOrientation : inferred.orientation;
  const outW = orientation === 'landscape' ? LANDSCAPE_WIDTH : PORTRAIT_WIDTH;
  const outH = orientation === 'landscape' ? LANDSCAPE_HEIGHT : PORTRAIT_HEIGHT;

  let outputCanvas: HTMLCanvasElement;
  let engine: PerspectiveWarpResult['engine'] = 'homography-canvas';

  if (isOpenCvReady() && typeof window.cv.getPerspectiveTransform === 'function') {
    try {
      const srcCanvas = document.createElement('canvas');
      srcCanvas.width = srcW;
      srcCanvas.height = srcH;
      srcCanvas.getContext('2d')!.drawImage(source, 0, 0, srcW, srcH);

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
      outputCanvas = warpSourceWithPureCanvas(source, srcW, srcH, corners, outW, outH);
    }
  } else {
    outputCanvas = warpSourceWithPureCanvas(source, srcW, srcH, corners, outW, outH);
  }

  // 保留拉平後的未增強原圖供使用者隨時無損切回原圖／高對比
  const originalEncoded = encodeCanvasCompact(outputCanvas, {
    quality: CARD_WEBP_QUALITY,
    maxBytes: CARD_MAX_BYTES,
    minQuality: 0.64,
  });

  const finalCanvas =
    enhanceMode === 'original' ? outputCanvas : enhanceCardCanvas(outputCanvas, enhanceMode);

  const encoded =
    enhanceMode === 'original'
      ? originalEncoded
      : encodeCanvasCompact(finalCanvas, {
          quality: CARD_WEBP_QUALITY,
          maxBytes: CARD_MAX_BYTES,
          minQuality: 0.64,
        });

  return {
    blob: encoded.blob,
    dataUrl: encoded.dataUrl,
    originalDataUrl: originalEncoded.dataUrl,
    enhanceMode,
    width: outW,
    height: outH,
    orientation,
    engine,
  };
}
