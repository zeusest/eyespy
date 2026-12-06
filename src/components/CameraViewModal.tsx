import React, { useEffect, useRef, useState } from 'react';
import { Camera, RefreshCw, Upload, X } from 'lucide-react';
import { captureVideoFrameToDataUrl } from '../utils/imageProcessing';

interface CameraViewModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCapture: (dataUrl: string) => void;
  onFallbackFileSelect: (file: File) => void;
}

export const CameraViewModal: React.FC<CameraViewModalProps> = ({
  isOpen,
  onClose,
  onCapture,
  onFallbackFileSelect,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    if (!isOpen) return;

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
      setIsReady(false);
      return;
    }

    let cancelled = false;

    async function startStream() {
      setCameraError(null);
      setIsReady(false);

      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError('Live browser camera is unavailable here. Use your device camera or upload a photo below.');
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1920 },
            height: { ideal: 1440 },
          },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
          setIsReady(true);
        }
      } catch {
        if (!cancelled) {
          setCameraError(
            'Camera permission was denied or no live camera was found. You can launch your phone camera directly or upload an image.'
          );
        }
      }
    }

    startStream();

    return () => {
      cancelled = true;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
    };
  }, [isOpen, facingMode]);

  if (!isOpen) return null;

  const handleSnap = () => {
    if (!videoRef.current || !isReady) return;
    const dataUrl = captureVideoFrameToDataUrl(videoRef.current);
    onCapture(dataUrl);
  };

  const handleNativeInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onFallbackFileSelect(file);
    }
    e.target.value = '';
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-0 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Camera viewfinder"
    >
      <div className="relative flex h-full w-full max-w-3xl flex-col overflow-hidden bg-[#111113] text-white sm:h-auto sm:max-h-[90vh] sm:rounded-3xl sm:border sm:border-white/10">
        {/* Top bar */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
          <div className="flex items-center gap-2">
            <Camera className="h-4 w-4 text-rose-400" />
            <span className="text-sm font-medium">Viewfinder</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-medium text-zinc-200 hover:bg-white/10 transition-colors whitespace-nowrap"
              aria-label="Switch camera"
            >
              <RefreshCw className="h-4 w-4" />
              <span className="hidden sm:inline">Flip Camera</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-zinc-200 hover:bg-white/10 transition-colors"
              aria-label="Close camera"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Video viewport */}
        <div className="relative flex-1 bg-black flex items-center justify-center min-h-[340px] sm:aspect-[4/3]">
          {cameraError ? (
            <div className="max-w-sm px-6 py-8 text-center">
              <p className="text-sm text-zinc-300 leading-relaxed mb-5">{cameraError}</p>
              <button
                type="button"
                onClick={() => nativeCameraInputRef.current?.click()}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-rose-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-rose-500 transition-colors"
              >
                <Upload className="h-4 w-4" />
                Open Device Camera / Files
              </button>
            </div>
          ) : (
            <>
              <video
                ref={videoRef}
                playsInline
                muted
                className={`h-full w-full object-cover ${facingMode === 'user' ? 'scale-x-[-1]' : ''}`}
              />
              {/* Optical reticle corners */}
              <div className="pointer-events-none absolute inset-6 sm:inset-10">
                <div className="absolute left-0 top-0 h-6 w-6 border-l-2 border-t-2 border-white/70" />
                <div className="absolute right-0 top-0 h-6 w-6 border-r-2 border-t-2 border-white/70" />
                <div className="absolute bottom-0 left-0 h-6 w-6 border-b-2 border-l-2 border-white/70" />
                <div className="absolute bottom-0 right-0 h-6 w-6 border-b-2 border-r-2 border-white/70" />
              </div>
              {!isReady && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/60 text-sm text-zinc-300">
                  Starting camera...
                </div>
              )}
            </>
          )}
        </div>

        {/* Bottom thumb zone controls */}
        <div className="flex items-center justify-between gap-4 px-6 py-5 bg-[#111113] border-t border-white/10 pb-safe">
          <button
            type="button"
            onClick={() => nativeCameraInputRef.current?.click()}
            className="min-h-[44px] px-3 py-2 text-xs font-medium text-zinc-300 hover:text-white transition-colors whitespace-nowrap"
          >
            Choose Photo
          </button>

          <button
            type="button"
            onClick={handleSnap}
            disabled={!isReady || Boolean(cameraError)}
            aria-label="Take photo"
            className="flex h-16 w-16 items-center justify-center rounded-full border-4 border-white/80 bg-white/10 transition-transform active:scale-95 disabled:opacity-35"
          >
            <span className="h-12 w-12 rounded-full bg-white" />
          </button>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-3 py-2 text-xs font-medium text-zinc-300 hover:text-white transition-colors whitespace-nowrap"
          >
            Cancel
          </button>
        </div>

        <input
          ref={nativeCameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleNativeInputChange}
          className="hidden"
        />
      </div>
    </div>
  );
};
