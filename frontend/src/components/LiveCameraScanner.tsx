import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Flashlight,
  FlashlightOff,
  Image as ImageIcon,
  Loader2,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import type { CropCorners, CropPoint } from '../types';
import {
  detectCardInVideoFrame,
  ensureOpenCvLoaded,
  warpCardToWebP,
  type PerspectiveWarpResult,
} from '../utils/opencvScanner';

export interface LiveCapturePayload {
  /** 若有偵測到名片四邊形，已即時透視拉平的 WebP 成品 */
  warped: PerspectiveWarpResult | null;
  corners: CropCorners | null;
  /** 原始高解析擷取畫面，供使用者選擇「微調四頂點」或未偵測到邊界時進入手動裁切 */
  rawDataUrl: string;
}

interface LiveCameraScannerProps {
  sideLabel: string;
  onCapture: (payload: LiveCapturePayload) => void;
  onFallbackUpload: () => void;
  onClose: () => void;
}

const STABILITY_FRAMES_NEEDED = 9; // 約 0.75 ~ 0.9 秒穩定即自動抓拍
const STABILITY_MAX_DRIFT_RATIO = 0.025; // 四頂點平均移動小於畫面寬度 2.5%

function lerpPoint(prev: CropPoint, next: CropPoint, alpha: number): CropPoint {
  return {
    x: prev.x + (next.x - prev.x) * alpha,
    y: prev.y + (next.y - prev.y) * alpha,
  };
}

function smoothCorners(prev: CropCorners, next: CropCorners, alpha = 0.35): CropCorners {
  return {
    topLeft: lerpPoint(prev.topLeft, next.topLeft, alpha),
    topRight: lerpPoint(prev.topRight, next.topRight, alpha),
    bottomRight: lerpPoint(prev.bottomRight, next.bottomRight, alpha),
    bottomLeft: lerpPoint(prev.bottomLeft, next.bottomLeft, alpha),
  };
}

function cornerDrift(a: CropCorners, b: CropCorners): number {
  const d1 = Math.hypot(a.topLeft.x - b.topLeft.x, a.topLeft.y - b.topLeft.y);
  const d2 = Math.hypot(a.topRight.x - b.topRight.x, a.topRight.y - b.topRight.y);
  const d3 = Math.hypot(a.bottomRight.x - b.bottomRight.x, a.bottomRight.y - b.bottomRight.y);
  const d4 = Math.hypot(a.bottomLeft.x - b.bottomLeft.x, a.bottomLeft.y - b.bottomLeft.y);
  return (d1 + d2 + d3 + d4) / 4;
}

export function LiveCameraScanner({
  sideLabel,
  onCapture,
  onFallbackUpload,
  onClose,
}: LiveCameraScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayRef = useRef<HTMLCanvasElement | null>(null);
  const workCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const smoothedRef = useRef<CropCorners | null>(null);
  const lastStableAnchorRef = useRef<CropCorners | null>(null);
  const stableCountRef = useRef(0);
  const missedCountRef = useRef(0);
  const capturingRef = useRef(false);

  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [autoCapture, setAutoCapture] = useState(true);
  const [guideOrientation, setGuideOrientation] = useState<'auto' | 'landscape' | 'portrait'>('landscape');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [statusHint, setStatusHint] = useState('正在啟動相機...');
  const [lockProgress, setLockProgress] = useState(0); // 0..100
  const [isLocked, setIsLocked] = useState(false);
  const [shutterFlash, setShutterFlash] = useState(false);
  const [processingCapture, setProcessingCapture] = useState(false);

  const autoCaptureRef = useRef(autoCapture);
  autoCaptureRef.current = autoCapture;
  const guideOrientationRef = useRef(guideOrientation);
  guideOrientationRef.current = guideOrientation;

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  const performCapture = useCallback(
    async (detectedCorners: CropCorners | null) => {
      const video = videoRef.current;
      if (!video || capturingRef.current || !video.videoWidth || !video.videoHeight) return;
      capturingRef.current = true;
      setShutterFlash(true);
      setProcessingCapture(true);

      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate(35);
        } catch {
          // ignore on iOS
        }
      }

      try {
        // 擷取完整原始解析度影格（通常 1920×1080 或 1280×720）
        const fullCanvas = document.createElement('canvas');
        fullCanvas.width = video.videoWidth;
        fullCanvas.height = video.videoHeight;
        const ctx = fullCanvas.getContext('2d')!;
        ctx.drawImage(video, 0, 0, fullCanvas.width, fullCanvas.height);

        const rawDataUrl = fullCanvas.toDataURL('image/jpeg', 0.94);

        // 若有即時抓到名片邊界，直接同步拉平輸出台灣標準比例 WebP (0.9)
        let warped: PerspectiveWarpResult | null = null;
        if (detectedCorners) {
          warped = await warpCardToWebP(fullCanvas, detectedCorners, guideOrientationRef.current);
        }

        stopCamera();
        onCapture({
          warped,
          corners: detectedCorners,
          rawDataUrl,
        });
      } catch (err) {
        console.error('[LiveCameraScanner] Capture failed:', err);
        capturingRef.current = false;
        setProcessingCapture(false);
        setShutterFlash(false);
      }
    },
    [onCapture, stopCamera]
  );

  // 啟動後置高畫質相機 + 背景預熱 OpenCV.js
  useEffect(() => {
    let cancelled = false;
    void ensureOpenCvLoaded(10000);

    async function initCamera() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('此瀏覽器不支援即時相機取景，請使用下方「相簿／系統相機」上傳。');
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack && typeof videoTrack.getCapabilities === 'function') {
          const caps = videoTrack.getCapabilities() as MediaTrackCapabilities & { torch?: boolean };
          if (caps.torch) {
            setTorchSupported(true);
          }
        }

        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play();
          if (!cancelled) {
            setCameraReady(true);
            setStatusHint('請將名片平放桌面，系統將自動追蹤邊界');
          }
        }
      } catch (err) {
        if (!cancelled) {
          const msg =
            err instanceof Error && err.name === 'NotAllowedError'
              ? '未授予相機權限，請於瀏覽器設定允許相機，或改用系統相機／相簿上傳。'
              : '無法開啟即時相機（可能被其他程式佔用或無後置鏡頭），請改用相簿／檔案上傳。';
          setCameraError(msg);
        }
      }
    }

    void initCamera();

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [stopCamera]);

  // 即時邊界偵測與取景疊加繪製迴圈（~12fps，不阻塞 UI）
  useEffect(() => {
    if (!cameraReady) return;
    if (!workCanvasRef.current) {
      workCanvasRef.current = document.createElement('canvas');
    }

    let rafId = 0;
    let lastDetectTime = 0;

    const renderLoop = (now: number) => {
      rafId = window.requestAnimationFrame(renderLoop);
      if (capturingRef.current) return;

      const video = videoRef.current;
      const overlay = overlayRef.current;
      if (!video || !overlay || !video.videoWidth || !video.videoHeight) return;

      // 每 ~80ms 執行一次邊界偵測（約 12.5 fps）
      if (now - lastDetectTime >= 80) {
        lastDetectTime = now;
        const result = detectCardInVideoFrame(video, workCanvasRef.current!);

        if (result.corners) {
          missedCountRef.current = 0;
          const nextSmoothed = smoothedRef.current
            ? smoothCorners(smoothedRef.current, result.corners, 0.38)
            : result.corners;
          smoothedRef.current = nextSmoothed;
          setIsLocked(true);

          // 判斷是否維持穩定以觸發自動快門
          const maxDriftPx = video.videoWidth * STABILITY_MAX_DRIFT_RATIO;
          if (
            lastStableAnchorRef.current &&
            cornerDrift(lastStableAnchorRef.current, nextSmoothed) <= maxDriftPx
          ) {
            stableCountRef.current += 1;
          } else {
            lastStableAnchorRef.current = nextSmoothed;
            stableCountRef.current = 1;
          }

          const progress = Math.min(
            100,
            Math.round((stableCountRef.current / STABILITY_FRAMES_NEEDED) * 100)
          );
          setLockProgress(progress);

          if (autoCaptureRef.current) {
            setStatusHint(
              progress >= 80
                ? '鎖定成功，自動拍攝中...'
                : '已偵測名片邊界，請保持手部穩定...'
            );
            if (stableCountRef.current >= STABILITY_FRAMES_NEEDED) {
              void performCapture(nextSmoothed);
              return;
            }
          } else {
            setStatusHint('已自動鎖定名片邊界，點擊下方快門拍攝');
          }
        } else {
          missedCountRef.current += 1;
          if (missedCountRef.current >= 4) {
            smoothedRef.current = null;
            lastStableAnchorRef.current = null;
            stableCountRef.current = 0;
            setIsLocked(false);
            setLockProgress(0);
            setStatusHint('將名片置於畫面中央，與桌面保持對比色');
          }
        }
      }

      // 繪製與 <video class="object-cover"> 精準對齊的透明覆蓋層
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const displayW = overlay.clientWidth;
      const displayH = overlay.clientHeight;
      if (displayW === 0 || displayH === 0) return;

      if (overlay.width !== Math.round(displayW * dpr) || overlay.height !== Math.round(displayH * dpr)) {
        overlay.width = Math.round(displayW * dpr);
        overlay.height = Math.round(displayH * dpr);
      }

      const ctx = overlay.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, displayW, displayH);

      const vw = video.videoWidth;
      const vh = video.videoHeight;
      // 計算 object-cover 縮放比與偏移量
      const coverScale = Math.max(displayW / vw, displayH / vh);
      const offsetX = (displayW - vw * coverScale) / 2;
      const offsetY = (displayH - vh * coverScale) / 2;

      const mapPt = (pt: CropPoint): CropPoint => ({
        x: pt.x * coverScale + offsetX,
        y: pt.y * coverScale + offsetY,
      });

      const currentQuad = smoothedRef.current;

      if (currentQuad) {
        const tl = mapPt(currentQuad.topLeft);
        const tr = mapPt(currentQuad.topRight);
        const br = mapPt(currentQuad.bottomRight);
        const bl = mapPt(currentQuad.bottomLeft);

        // 外部半透明遮罩（突顯偵測到的名片）
        ctx.fillStyle = 'rgba(2, 6, 23, 0.42)';
        ctx.beginPath();
        ctx.rect(0, 0, displayW, displayH);
        ctx.moveTo(tl.x, tl.y);
        ctx.lineTo(bl.x, bl.y);
        ctx.lineTo(br.x, br.y);
        ctx.lineTo(tr.x, tr.y);
        ctx.closePath();
        ctx.fill('evenodd');

        // 亮綠色／翡翠色動態追蹤外框（類蒙恬名片王即時抓邊）
        const lockedColor = stableCountRef.current >= 4 ? '#10b981' : '#38bdf8';
        ctx.strokeStyle = lockedColor;
        ctx.lineWidth = 3.5;
        ctx.lineJoin = 'round';
        ctx.fillStyle =
          stableCountRef.current >= 4
            ? 'rgba(16, 185, 129, 0.16)'
            : 'rgba(56, 189, 248, 0.12)';

        ctx.beginPath();
        ctx.moveTo(tl.x, tl.y);
        ctx.lineTo(tr.x, tr.y);
        ctx.lineTo(br.x, br.y);
        ctx.lineTo(bl.x, bl.y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // 四個頂點高亮圓點
        for (const pt of [tl, tr, br, bl]) {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 7, 0, Math.PI * 2);
          ctx.fillStyle = '#ffffff';
          ctx.fill();
          ctx.lineWidth = 3;
          ctx.strokeStyle = lockedColor;
          ctx.stroke();
        }
      } else {
        // 未偵測到邊界時，依使用者選擇繪製橫式 90:54 或直式 54:90 標準參考引導框
        const isPortraitGuide = guideOrientationRef.current === 'portrait';
        const guideW = isPortraitGuide
          ? Math.min(displayW * 0.68, 300)
          : Math.min(displayW * 0.84, 420);
        const guideH = isPortraitGuide ? guideW * (90 / 54) : guideW * (54 / 90);
        const gx = (displayW - guideW) / 2;
        const gy = (displayH - guideH) / 2;
        const cornerLen = 24;

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([8, 6]);
        ctx.strokeRect(gx, gy, guideW, guideH);
        ctx.setLineDash([]);

        // 四角 L 型對準標記
        ctx.strokeStyle = '#818cf8';
        ctx.lineWidth = 4;
        ctx.beginPath();
        // TL
        ctx.moveTo(gx, gy + cornerLen);
        ctx.lineTo(gx, gy);
        ctx.lineTo(gx + cornerLen, gy);
        // TR
        ctx.moveTo(gx + guideW - cornerLen, gy);
        ctx.lineTo(gx + guideW, gy);
        ctx.lineTo(gx + guideW, gy + cornerLen);
        // BR
        ctx.moveTo(gx + guideW, gy + guideH - cornerLen);
        ctx.lineTo(gx + guideW, gy + guideH);
        ctx.lineTo(gx + guideW - cornerLen, gy + guideH);
        // BL
        ctx.moveTo(gx + cornerLen, gy + guideH);
        ctx.lineTo(gx, gy + guideH);
        ctx.lineTo(gx, gy + guideH - cornerLen);
        ctx.stroke();
      }

      ctx.restore();
    };

    rafId = window.requestAnimationFrame(renderLoop);
    return () => window.cancelAnimationFrame(rafId);
  }, [cameraReady, performCapture]);

  const handleToggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      const next = !torchOn;
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-black text-white select-none">
      {/* 頂部控制列 */}
      <div className="relative z-20 flex items-center justify-between bg-gradient-to-b from-black/80 to-transparent px-4 pt-4 pb-6">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold backdrop-blur">
            <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
            {sideLabel} · 即時偵測邊界
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {/* 橫式 / 直式 / 自動方向參考框切換 */}
          <button
            type="button"
            onClick={() =>
              setGuideOrientation((cur) =>
                cur === 'auto' ? 'landscape' : cur === 'landscape' ? 'portrait' : 'auto'
              )
            }
            className="rounded-full bg-white/15 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-white/25 backdrop-blur cursor-pointer"
            title="切換名片方向引導框"
          >
            {guideOrientation === 'auto'
              ? '方向:自動'
              : guideOrientation === 'landscape'
                ? '橫式 90:54'
                : '直式 54:90'}
          </button>

          {torchSupported && (
            <button
              type="button"
              onClick={handleToggleTorch}
              className={`rounded-full p-2 backdrop-blur cursor-pointer ${
                torchOn ? 'bg-amber-400 text-slate-950' : 'bg-white/15 text-white hover:bg-white/25'
              }`}
              title="切換補光燈"
            >
              {torchOn ? <Flashlight className="h-4 w-4" /> : <FlashlightOff className="h-4 w-4" />}
            </button>
          )}

          <button
            type="button"
            onClick={() => setAutoCapture((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold backdrop-blur cursor-pointer ${
              autoCapture
                ? 'bg-emerald-500/90 text-white'
                : 'bg-white/15 text-slate-200 hover:bg-white/25'
            }`}
          >
            <Zap className="h-3.5 w-3.5" />
            自動快門 {autoCapture ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="rounded-full bg-white/15 p-2 text-white hover:bg-white/25 backdrop-blur cursor-pointer"
            title="關閉相機"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* 取景視窗主體 */}
      <div className="relative flex-1 overflow-hidden">
        {cameraError ? (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center">
            <AlertCircle className="h-12 w-12 text-amber-400 mb-3" />
            <p className="text-sm font-semibold text-white max-w-sm">{cameraError}</p>
            <button
              type="button"
              onClick={() => {
                stopCamera();
                onFallbackUpload();
              }}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
            >
              <ImageIcon className="h-4 w-4" />
              改用相簿／系統相機選擇照片
            </button>
          </div>
        ) : (
          <>
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className="h-full w-full object-cover"
            />
            <canvas
              ref={overlayRef}
              className="pointer-events-none absolute inset-0 h-full w-full"
            />

            {/* 快門閃光特效 */}
            {shutterFlash && (
              <div className="pointer-events-none absolute inset-0 bg-white/80 transition-opacity duration-200" />
            )}

            {/* 處理中遮罩 */}
            {processingCapture && (
              <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-black/70 backdrop-blur-xs">
                <Loader2 className="h-8 w-8 animate-spin text-emerald-400 mb-2" />
                <p className="text-sm font-semibold">正在執行透視拉平並輸出高畫質 WebP...</p>
              </div>
            )}

            {/* 即時狀態提示膠囊 */}
            <div className="pointer-events-none absolute bottom-5 left-1/2 z-20 w-max max-w-[90vw] -translate-x-1/2">
              <div
                className={`flex flex-col items-center gap-1.5 rounded-2xl px-4 py-2 text-xs font-semibold backdrop-blur-md transition ${
                  isLocked
                    ? 'bg-emerald-600/85 text-white shadow-lg shadow-emerald-950/50'
                    : 'bg-slate-900/75 text-slate-100'
                }`}
              >
                <span>{statusHint}</span>
                {isLocked && autoCapture && lockProgress > 0 && (
                  <div className="h-1.5 w-44 overflow-hidden rounded-full bg-white/25">
                    <div
                      className="h-full rounded-full bg-white transition-all duration-100"
                      style={{ width: `${lockProgress}%` }}
                    />
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {/* 底部快門與相簿列 */}
      {!cameraError && (
        <div className="relative z-20 flex items-center justify-around bg-slate-950/95 px-6 pt-4 pb-7">
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onFallbackUpload();
            }}
            className="flex flex-col items-center gap-1 text-slate-300 hover:text-white cursor-pointer"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10">
              <ImageIcon className="h-5 w-5" />
            </span>
            <span className="text-[11px]">相簿／檔案</span>
          </button>

          {/* 大顆主快門按鈕 */}
          <button
            type="button"
            disabled={!cameraReady || processingCapture}
            onClick={() => void performCapture(smoothedRef.current)}
            className={`relative flex h-18 w-18 items-center justify-center rounded-full border-4 transition active:scale-95 cursor-pointer disabled:opacity-40 ${
              isLocked ? 'border-emerald-400' : 'border-white'
            }`}
            title="手動立即拍攝"
          >
            <span
              className={`h-14 w-14 rounded-full transition ${
                isLocked ? 'bg-emerald-400' : 'bg-white'
              }`}
            />
          </button>

          <div className="flex flex-col items-center gap-1 text-slate-400 w-14">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white/5">
              <Camera className="h-5 w-5 text-indigo-400" />
            </span>
            <span className="text-[11px]">{isLocked ? '已鎖定' : '搜尋中'}</span>
          </div>
        </div>
      )}
    </div>
  );
}
