import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { loadHtmlImage } from '../utils/imageProcessing';

export type FrameAspectPreset = 'original' | '4:3' | '1:1' | '3:4';

interface ImageFramingViewProps {
  rawImageDataUrl: string;
  onCancel: () => void;
  onConfirmCrop: (croppedDataUrl: string, rawDataUrl: string) => void;
}

const MIN_ZOOM = 0.6;
const MAX_ZOOM = 5.0;

function getAspectRatioValue(preset: FrameAspectPreset, imgW: number, imgH: number): number {
  if (preset === '4:3') return 4 / 3;
  if (preset === '1:1') return 1;
  if (preset === '3:4') return 3 / 4;
  const natural = imgW / Math.max(1, imgH);
  return Math.max(0.55, Math.min(1.85, natural));
}

export const ImageFramingView: React.FC<ImageFramingViewProps> = ({
  rawImageDataUrl,
  onCancel,
  onConfirmCrop,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [loadedImg, setLoadedImg] = useState<HTMLImageElement | null>(null);
  const [aspectPreset, setAspectPreset] = useState<FrameAspectPreset>('original');
  const [zoom, setZoom] = useState<number>(1.0);
  // Pan offset normalized relative to frame dimensions (-1..1 range roughly)
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [boxSize, setBoxSize] = useState<{ w: number; h: number }>({ w: 640, h: 480 });
  const [isExporting, setIsExporting] = useState(false);

  // Pointer / pinch tracking
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef<{ dist: number; zoom: number } | null>(null);
  const dragLastRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadHtmlImage(rawImageDataUrl)
      .then((img) => {
        if (!cancelled) {
          setLoadedImg(img);
          setZoom(1.0);
          setPan({ x: 0, y: 0 });
        }
      })
      .catch(() => {
        // Fallback handled by empty image state
      });
    return () => {
      cancelled = true;
    };
  }, [rawImageDataUrl]);

  // Keep canvas container size measured cleanly
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setBoxSize({ w: Math.round(rect.width), h: Math.round(rect.height) });
      }
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, [aspectPreset, loadedImg]);

  const clampZoom = (val: number) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number(val.toFixed(2))));

  const clampPan = useCallback(
    (nextX: number, nextY: number, currentZoom: number, img: HTMLImageElement, frameW: number, frameH: number) => {
      const imgW = img.naturalWidth || img.width;
      const imgH = img.naturalHeight || img.height;
      const baseScale = Math.min(frameW / imgW, frameH / imgH);
      const drawnW = imgW * baseScale * currentZoom;
      const drawnH = imgH * baseScale * currentZoom;

      // Allow panning up to half the image/frame extent so user can position edge details into center
      const maxOffsetX = Math.max(frameW * 0.35, Math.abs(drawnW - frameW) / 2 + frameW * 0.15);
      const maxOffsetY = Math.max(frameH * 0.35, Math.abs(drawnH - frameH) / 2 + frameH * 0.15);

      return {
        x: Math.max(-maxOffsetX, Math.min(maxOffsetX, nextX)),
        y: Math.max(-maxOffsetY, Math.min(maxOffsetY, nextY)),
      };
    },
    []
  );

  // Draw live framing preview
  useEffect(() => {
    const canvas = canvasRef.current;
    const img = loadedImg;
    if (!canvas || !img) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const frameW = boxSize.w;
    const frameH = boxSize.h;
    canvas.width = Math.max(1, Math.round(frameW * dpr));
    canvas.height = Math.max(1, Math.round(frameH * dpr));

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.fillStyle = '#141416';
    ctx.fillRect(0, 0, frameW, frameH);

    const imgW = img.naturalWidth || img.width;
    const imgH = img.naturalHeight || img.height;
    const baseScale = Math.min(frameW / imgW, frameH / imgH);
    const drawW = imgW * baseScale * zoom;
    const drawH = imgH * baseScale * zoom;

    const drawX = (frameW - drawW) / 2 + pan.x;
    const drawY = (frameH - drawH) / 2 + pan.y;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, drawX, drawY, drawW, drawH);
    ctx.restore();
  }, [loadedImg, boxSize, zoom, pan]);

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!loadedImg) return;
    const delta = -e.deltaY * 0.0015;
    const nextZoom = clampZoom(zoom * (1 + delta));
    setZoom(nextZoom);
    setPan((prev) => clampPan(prev.x, prev.y, nextZoom, loadedImg, boxSize.w, boxSize.h));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 1) {
      dragLastRef.current = { x: e.clientX, y: e.clientY };
      pinchStartRef.current = null;
    } else if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      pinchStartRef.current = { dist: Math.max(1, dist), zoom };
      dragLastRef.current = null;
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!loadedImg || !activePointersRef.current.has(e.pointerId)) return;
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 2 && pinchStartRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const ratio = dist / pinchStartRef.current.dist;
      const nextZoom = clampZoom(pinchStartRef.current.zoom * ratio);
      setZoom(nextZoom);
      setPan((prev) => clampPan(prev.x, prev.y, nextZoom, loadedImg, boxSize.w, boxSize.h));
    } else if (activePointersRef.current.size === 1 && dragLastRef.current) {
      const dx = e.clientX - dragLastRef.current.x;
      const dy = e.clientY - dragLastRef.current.y;
      dragLastRef.current = { x: e.clientX, y: e.clientY };
      setPan((prev) => clampPan(prev.x + dx, prev.y + dy, zoom, loadedImg, boxSize.w, boxSize.h));
    }
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size === 1) {
      const remaining = Array.from(activePointersRef.current.values())[0];
      dragLastRef.current = { x: remaining.x, y: remaining.y };
      pinchStartRef.current = null;
    } else if (activePointersRef.current.size === 0) {
      dragLastRef.current = null;
      pinchStartRef.current = null;
    }
  };

  const handleReset = () => {
    setZoom(1.0);
    setPan({ x: 0, y: 0 });
  };

  const handleZoomStep = (factor: number) => {
    if (!loadedImg) return;
    const nextZoom = clampZoom(zoom + factor);
    setZoom(nextZoom);
    setPan((prev) => clampPan(prev.x, prev.y, nextZoom, loadedImg, boxSize.w, boxSize.h));
  };

  const handleConfirm = async () => {
    if (!loadedImg) return;
    setIsExporting(true);
    try {
      const frameW = boxSize.w;
      const frameH = boxSize.h;
      const maxExportEdge = 1280;
      const exportScale =
        frameW >= frameH ? maxExportEdge / frameW : maxExportEdge / frameH;
      const outW = Math.max(1, Math.round(frameW * exportScale));
      const outH = Math.max(1, Math.round(frameH * exportScale));

      const outCanvas = document.createElement('canvas');
      outCanvas.width = outW;
      outCanvas.height = outH;
      const ctx = outCanvas.getContext('2d');
      if (!ctx) {
        throw new Error('Could not export framed image.');
      }

      ctx.fillStyle = '#141416';
      ctx.fillRect(0, 0, outW, outH);

      const imgW = loadedImg.naturalWidth || loadedImg.width;
      const imgH = loadedImg.naturalHeight || loadedImg.height;
      const baseScale = Math.min(frameW / imgW, frameH / imgH);
      const drawW = imgW * baseScale * zoom * exportScale;
      const drawH = imgH * baseScale * zoom * exportScale;
      const drawX = (outW - drawW) / 2 + pan.x * exportScale;
      const drawY = (outH - drawH) / 2 + pan.y * exportScale;

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(loadedImg, drawX, drawY, drawW, drawH);

      const croppedDataUrl = outCanvas.toDataURL('image/jpeg', 0.88);
      onConfirmCrop(croppedDataUrl, rawImageDataUrl);
    } finally {
      setIsExporting(false);
    }
  };

  const aspectValue = loadedImg
    ? getAspectRatioValue(aspectPreset, loadedImg.naturalWidth || loadedImg.width, loadedImg.naturalHeight || loadedImg.height)
    : 4 / 3;

  return (
    <section className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#141416] sm:text-3xl">
            Frame Your Subject
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-zinc-600">
            Zoom in or out and drag to center the object, cloud, or surface you want Eye Spy to analyze.
          </p>
        </div>

        <button
          type="button"
          onClick={onCancel}
          className="inline-flex min-h-[44px] items-center rounded-xl border border-zinc-300 bg-white px-4 py-2 text-xs font-semibold text-[#141416] hover:bg-zinc-100 transition-colors whitespace-nowrap"
        >
          Cancel
        </button>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Interactive Framing Stage */}
        <div className="lg:col-span-8 flex flex-col items-center justify-center rounded-3xl border border-zinc-200 bg-zinc-900 p-4 sm:p-6">
          <div
            ref={containerRef}
            onWheel={handleWheel}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUpOrCancel}
            onPointerCancel={handlePointerUpOrCancel}
            style={{ aspectRatio: String(aspectValue) }}
            className="relative w-full max-h-[64vh] overflow-hidden rounded-2xl border border-white/25 bg-[#141416] touch-none select-none cursor-grab active:cursor-grabbing"
          >
            <canvas ref={canvasRef} className="h-full w-full block" />

            {/* Subtle rule-of-thirds and corner framing guides */}
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="pointer-events-none absolute inset-0 h-full w-full"
              aria-hidden="true"
            >
              <line x1="33.33" y1="0" x2="33.33" y2="100" stroke="rgba(255,255,255,0.16)" strokeWidth="0.3" />
              <line x1="66.66" y1="0" x2="66.66" y2="100" stroke="rgba(255,255,255,0.16)" strokeWidth="0.3" />
              <line x1="0" y1="33.33" x2="100" y2="33.33" stroke="rgba(255,255,255,0.16)" strokeWidth="0.3" />
              <line x1="0" y1="66.66" x2="100" y2="66.66" stroke="rgba(255,255,255,0.16)" strokeWidth="0.3" />
            </svg>
          </div>

          <p className="mt-3 text-xs text-zinc-400 text-center">
            Pinch, scroll, or use the slider to zoom · Drag to reposition
          </p>
        </div>

        {/* Framing Controls Rail */}
        <aside className="lg:col-span-4 space-y-5">
          <div className="rounded-2xl border border-zinc-200 bg-white p-5 space-y-5">
            <div>
              <div className="flex items-center justify-between text-xs mb-2">
                <label htmlFor="frame-zoom-slider" className="font-semibold text-zinc-700">
                  Zoom Level
                </label>
                <span className="font-mono tabular-nums font-medium text-[#141416]">
                  {zoom.toFixed(1)}×
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleZoomStep(-0.25)}
                  disabled={zoom <= MIN_ZOOM}
                  aria-label="Zoom out"
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-[#141416] hover:bg-zinc-100 disabled:opacity-35"
                >
                  <ZoomOut className="h-4 w-4" />
                </button>

                <input
                  id="frame-zoom-slider"
                  type="range"
                  min={MIN_ZOOM}
                  max={MAX_ZOOM}
                  step={0.05}
                  value={zoom}
                  onChange={(e) => {
                    if (!loadedImg) return;
                    const nextZoom = clampZoom(Number(e.target.value));
                    setZoom(nextZoom);
                    setPan((prev) => clampPan(prev.x, prev.y, nextZoom, loadedImg, boxSize.w, boxSize.h));
                  }}
                  className="flex-1 accent-rose-600 cursor-pointer"
                />

                <button
                  type="button"
                  onClick={() => handleZoomStep(0.25)}
                  disabled={zoom >= MAX_ZOOM}
                  aria-label="Zoom in"
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-[#141416] hover:bg-zinc-100 disabled:opacity-35"
                >
                  <ZoomIn className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div>
              <span className="block text-xs font-semibold text-zinc-700 mb-2">
                Frame Aspect
              </span>
              <div className="grid grid-cols-4 gap-1 rounded-xl bg-zinc-100 p-1">
                {(
                  [
                    { key: 'original', label: 'Orig' },
                    { key: '4:3', label: '4:3' },
                    { key: '1:1', label: '1:1' },
                    { key: '3:4', label: '3:4' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      setAspectPreset(item.key);
                      setPan({ x: 0, y: 0 });
                    }}
                    className={`min-h-[40px] rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                      aspectPreset === item.key
                        ? 'bg-white text-[#141416] shadow-xs'
                        : 'text-zinc-600 hover:text-[#141416]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={handleReset}
              className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl border border-zinc-200 bg-white px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Framing
            </button>
          </div>

          <button
            type="button"
            onClick={() => void handleConfirm()}
            disabled={!loadedImg || isExporting}
            className="flex w-full min-h-[52px] items-center justify-center gap-2 rounded-xl bg-rose-600 px-5 py-3.5 text-sm font-semibold text-white hover:bg-rose-700 transition-colors disabled:opacity-45 whitespace-nowrap"
          >
            <Check className="h-4 w-4" />
            {isExporting ? 'Preparing Frame...' : 'Scan Framed Area'}
          </button>
        </aside>
      </div>
    </section>
  );
};
