import React, { useEffect, useState } from 'react';
import { Camera, Download, Pencil, Share2, Trash2, X } from 'lucide-react';
import { SavedSpecimen } from '../types/pareidolia';
import { downloadDataUrl, shareSpecimenImage } from '../utils/shareSpecimen';
import { SafeImage } from './SafeImage';

interface GalleryViewProps {
  specimens: SavedSpecimen[];
  isLoading: boolean;
  onDelete: (id: string) => Promise<void>;
  onEditInStudio: (specimen: SavedSpecimen) => void;
  onStartScan: () => void;
  onToast: (message: string) => void;
}

export const GalleryView: React.FC<GalleryViewProps> = ({
  specimens,
  isLoading,
  onDelete,
  onEditInStudio,
  onStartScan,
  onToast,
}) => {
  const [activeSpecimen, setActiveSpecimen] = useState<SavedSpecimen | null>(null);

  useEffect(() => {
    if (!activeSpecimen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveSpecimen(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeSpecimen]);

  const handleShare = async (specimen: SavedSpecimen) => {
    const outcome = await shareSpecimenImage(
      specimen.renderedDataUrl,
      specimen.title,
      specimen.caption
    );
    onToast(outcome.message);
  };

  const handleDownload = (specimen: SavedSpecimen) => {
    downloadDataUrl(specimen.renderedDataUrl, specimen.title);
    onToast('Saved image to your device.');
  };

  const handleDelete = async (id: string) => {
    await onDelete(id);
    if (activeSpecimen?.id === id) {
      setActiveSpecimen(null);
    }
    onToast('Removed specimen from gallery.');
  };

  const formatDate = (ts: number): string => {
    return new Date(ts).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  };

  if (isLoading) {
    return (
      <section className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <p className="text-sm text-zinc-500">Loading saved specimens...</p>
      </section>
    );
  }

  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-zinc-200 pb-6">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#141416] sm:text-4xl">
            Specimen Gallery
          </h1>
          <p className="mt-1.5 text-sm text-zinc-600">
            Saved pareidolia discoveries ready to download or share with friends ·{' '}
            <span className="tabular-nums font-medium text-[#141416]">
              {specimens.length} {specimens.length === 1 ? 'card' : 'cards'}
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={onStartScan}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#141416] px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800 transition-colors whitespace-nowrap"
        >
          <Camera className="h-4 w-4" />
          Capture New Find
        </button>
      </div>

      {specimens.length === 0 ? (
        <div className="rounded-3xl border border-zinc-200 bg-white px-6 py-16 text-center max-w-2xl mx-auto">
          <h2 className="font-display text-xl font-semibold text-[#141416]">
            No saved specimens yet
          </h2>
          <p className="mt-2 text-sm text-zinc-600 max-w-md mx-auto leading-relaxed">
            Take a photo with your camera or upload an everyday picture in the Studio to spot hidden faces, animals, and objects and save your favorite outlines here.
          </p>
          <button
            type="button"
            onClick={onStartScan}
            className="mt-6 inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-rose-600 px-6 py-3 text-sm font-semibold text-white hover:bg-rose-700 transition-colors"
          >
            <Camera className="h-4 w-4" />
            Open Studio
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {specimens.map((specimen) => {
            const list = specimen.patterns || specimen.faces || [];
            const visibleCount = list.filter((p) => p.visible).length;
            return (
              <article
                key={specimen.id}
                className="group flex flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white transition-colors hover:border-zinc-400"
              >
                <button
                  type="button"
                  onClick={() => setActiveSpecimen(specimen)}
                  className="relative aspect-[4/3] w-full overflow-hidden bg-zinc-900 text-left focus-visible:outline-2 focus-visible:outline-rose-600"
                >
                  <SafeImage
                    src={specimen.renderedDataUrl}
                    alt={specimen.title}
                    title={specimen.title}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                  />
                </button>

                <div className="flex flex-1 flex-col justify-between p-4">
                  <div>
                    <h2 className="font-display text-lg font-semibold text-[#141416] truncate">
                      {specimen.title}
                    </h2>
                    <p className="mt-1 text-xs text-zinc-500">
                      {specimen.sceneSubject} ·{' '}
                      <span className="tabular-nums">
                        {visibleCount} {visibleCount === 1 ? 'pattern' : 'patterns'}
                      </span>{' '}
                      · {formatDate(specimen.createdAt)}
                    </p>
                    <p className="mt-2.5 text-xs text-zinc-700 line-clamp-2 leading-relaxed">
                      {specimen.caption}
                    </p>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-zinc-100 pt-3">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleShare(specimen)}
                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-rose-600 hover:bg-rose-50 transition-colors whitespace-nowrap"
                        aria-label={`Share ${specimen.title}`}
                      >
                        <Share2 className="h-4 w-4" />
                        Share
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDownload(specimen)}
                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-zinc-600 hover:bg-zinc-100 transition-colors"
                        aria-label={`Download ${specimen.title}`}
                        title="Save image to device"
                      >
                        <Download className="h-4 w-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => onEditInStudio(specimen)}
                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-zinc-600 hover:bg-zinc-100 transition-colors"
                        aria-label={`Open ${specimen.title} in studio`}
                        title="Open in Studio"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleDelete(specimen.id)}
                      className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-zinc-400 hover:bg-zinc-100 hover:text-rose-600 transition-colors"
                      aria-label={`Delete ${specimen.title}`}
                      title="Delete specimen"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Fullscreen Lightbox Viewer */}
      {activeSpecimen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 sm:p-8"
          role="dialog"
          aria-modal="true"
          aria-label={activeSpecimen.title}
          onClick={() => setActiveSpecimen(null)}
        >
          <div
            className="relative flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl bg-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4 border-b border-zinc-200 px-5 py-3.5">
              <div className="min-w-0">
                <h3 className="font-display text-base sm:text-lg font-semibold text-[#141416] truncate">
                  {activeSpecimen.title}
                </h3>
                <p className="text-xs text-zinc-500 truncate">
                  {activeSpecimen.sceneSubject} · {formatDate(activeSpecimen.createdAt)}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setActiveSpecimen(null)}
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-zinc-600 hover:bg-zinc-100"
                aria-label="Close lightbox"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-auto bg-[#141416] p-4 flex items-center justify-center">
              <SafeImage
                src={activeSpecimen.renderedDataUrl}
                alt={activeSpecimen.title}
                title={activeSpecimen.title}
                className="max-h-[62vh] w-auto max-w-full rounded-lg object-contain"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 px-5 py-4 bg-white">
              <p className="text-xs sm:text-sm text-zinc-700 max-w-lg">
                {activeSpecimen.caption}
              </p>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const target = activeSpecimen;
                    setActiveSpecimen(null);
                    onEditInStudio(target);
                  }}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-zinc-300 px-4 py-2 text-xs font-semibold text-[#141416] hover:bg-zinc-100 whitespace-nowrap"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Open in Studio
                </button>

                <button
                  type="button"
                  onClick={() => handleDownload(activeSpecimen)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-zinc-300 px-4 py-2 text-xs font-semibold text-[#141416] hover:bg-zinc-100 whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" />
                  Save Image
                </button>

                <button
                  type="button"
                  onClick={() => void handleShare(activeSpecimen)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 whitespace-nowrap"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  Share
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
