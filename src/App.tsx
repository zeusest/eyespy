import { useCallback, useEffect, useState } from 'react';
import { BookOpen, Camera, Images, ScanEye } from 'lucide-react';
import { CameraViewModal } from './components/CameraViewModal';
import { FieldGuideView } from './components/FieldGuideView';
import { GalleryView } from './components/GalleryView';
import { SafeImage } from './components/SafeImage';
import { SpecimenStudio } from './components/SpecimenStudio';
import { SavedSpecimen } from './types/pareidolia';
import { deleteSpecimen, getAllSpecimens, saveSpecimen } from './utils/galleryStorage';
import { fileToCompressedDataUrl } from './utils/imageProcessing';

type ActiveTab = 'studio' | 'gallery' | 'guide';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('studio');
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [incomingImageDataUrl, setIncomingImageDataUrl] = useState<string | null>(null);
  const [editingSpecimen, setEditingSpecimen] = useState<SavedSpecimen | null>(null);

  const [specimens, setSpecimens] = useState<SavedSpecimen[]>([]);
  const [isGalleryLoading, setIsGalleryLoading] = useState(true);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const items = await getAllSpecimens();
        if (!cancelled) {
          setSpecimens(items);
        }
      } catch {
        if (!cancelled) {
          showToast('Could not load saved specimens.');
        }
      } finally {
        if (!cancelled) {
          setIsGalleryLoading(false);
        }
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [showToast]);

  const handleSaveToGallery = useCallback(async (specimen: SavedSpecimen) => {
    await saveSpecimen(specimen);
    const updated = await getAllSpecimens();
    setSpecimens(updated);
  }, []);

  const handleDeleteSpecimen = useCallback(async (id: string) => {
    await deleteSpecimen(id);
    setSpecimens((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const handleCameraCapture = (dataUrl: string) => {
    setIsCameraOpen(false);
    setActiveTab('studio');
    setIncomingImageDataUrl(dataUrl);
  };

  const handleFallbackFile = async (file: File) => {
    setIsCameraOpen(false);
    try {
      const dataUrl = await fileToCompressedDataUrl(file, 2400);
      setActiveTab('studio');
      setIncomingImageDataUrl(dataUrl);
    } catch {
      showToast('Could not read the selected photo.');
    }
  };

  const handleEditInStudio = (specimen: SavedSpecimen) => {
    setEditingSpecimen(specimen);
    setActiveTab('studio');
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F6F4] text-[#141416] pb-16 md:pb-0">
      {/* Top Bar Contract: 3 clean zones separated by gap-8 */}
      <header className="sticky top-0 z-30 h-14 border-b border-zinc-200 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          {/* Zone 1: Brand Logo & Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('studio')}
            className="inline-flex items-center gap-2.5 font-display text-xl font-bold tracking-tight text-[#141416] whitespace-nowrap shrink-0 text-left focus-visible:outline-2 focus-visible:outline-rose-600 rounded-xl"
          >
            <SafeImage
              src="/assets/aistudio/20261205_161451_91a3a82b.jpg"
              alt="Eye Spy logo"
              title="Eye Spy"
              className="h-9 w-9 rounded-xl object-cover ring-1 ring-black/5 shrink-0"
            />
            <span>Eye Spy</span>
          </button>

          {/* Zone 2: Clean single-line text navigation links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-zinc-600">
            <button
              type="button"
              onClick={() => setActiveTab('studio')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'studio'
                  ? 'text-[#141416] underline decoration-rose-600 decoration-2 underline-offset-8'
                  : 'hover:text-[#141416]'
              }`}
            >
              Studio
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('gallery')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'gallery'
                  ? 'text-[#141416] underline decoration-rose-600 decoration-2 underline-offset-8'
                  : 'hover:text-[#141416]'
              }`}
            >
              Gallery ({specimens.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('guide')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'guide'
                  ? 'text-[#141416] underline decoration-rose-600 decoration-2 underline-offset-8'
                  : 'hover:text-[#141416]'
              }`}
            >
              Field Guide
            </button>
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setIsCameraOpen(true)}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#141416] px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Camera className="h-3.5 w-3.5" />
              Take Photo
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1">
        {activeTab === 'studio' && (
          <SpecimenStudio
            onOpenCamera={() => setIsCameraOpen(true)}
            incomingImageDataUrl={incomingImageDataUrl}
            onClearIncomingImage={() => setIncomingImageDataUrl(null)}
            editingSpecimen={editingSpecimen}
            onClearEditingSpecimen={() => setEditingSpecimen(null)}
            onSaveToGallery={handleSaveToGallery}
            onToast={showToast}
          />
        )}

        {activeTab === 'gallery' && (
          <GalleryView
            specimens={specimens}
            isLoading={isGalleryLoading}
            onDelete={handleDeleteSpecimen}
            onEditInStudio={handleEditInStudio}
            onStartScan={() => {
              setActiveTab('studio');
              setIsCameraOpen(true);
            }}
            onToast={showToast}
          />
        )}

        {activeTab === 'guide' && (
          <FieldGuideView
            onStartScan={() => {
              setActiveTab('studio');
              setIsCameraOpen(true);
            }}
          />
        )}
      </main>

      {/* Mobile Fixed Bottom Tab Bar (combined sticky height <= 15% of viewport) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-30 grid h-14 grid-cols-3 border-t border-zinc-200 bg-white/95 backdrop-blur-md pb-safe md:hidden"
      >
        <button
          type="button"
          onClick={() => setActiveTab('studio')}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
            activeTab === 'studio' ? 'text-rose-600' : 'text-zinc-500'
          }`}
        >
          <ScanEye className="h-5 w-5" />
          <span>Studio</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('gallery')}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
            activeTab === 'gallery' ? 'text-rose-600' : 'text-zinc-500'
          }`}
        >
          <Images className="h-5 w-5" />
          <span>Gallery ({specimens.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('guide')}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
            activeTab === 'guide' ? 'text-rose-600' : 'text-zinc-500'
          }`}
        >
          <BookOpen className="h-5 w-5" />
          <span>Guide</span>
        </button>
      </nav>

      {/* Camera Viewfinder Modal */}
      <CameraViewModal
        isOpen={isCameraOpen}
        onClose={() => setIsCameraOpen(false)}
        onCapture={handleCameraCapture}
        onFallbackFileSelect={(file) => void handleFallbackFile(file)}
      />

      {/* Toast Feedback */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-[#141416] px-4 py-2.5 text-xs font-medium text-white shadow-lg md:bottom-6"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}
