import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Camera,
  Check,
  Crop,
  Download,
  Eye,
  EyeOff,
  ImagePlus,
  Paintbrush,
  RotateCcw,
  Share2,
  Upload,
} from 'lucide-react';
import {
  DetectedPattern,
  GeneratedVisualization,
  PATTERN_CATEGORY_LABELS,
  PareidoliaDetectionResult,
  PatternCategory,
  PatternHint,
  RenderOptions,
  RenderViewMode,
  SavedSpecimen,
} from '../types/pareidolia';
import {
  SAMPLE_SPECIMENS,
  fileToCompressedDataUrl,
  imageUrlToCompressedDataUrl,
  loadHtmlImage,
} from '../utils/imageProcessing';
import {
  exportRenderedDataUrl,
  renderPareidoliaCanvas,
  renderVisualizationCanvas,
} from '../utils/outlineRenderer';
import { downloadDataUrl, shareSpecimenImage } from '../utils/shareSpecimen';
import { ImageFramingView } from './ImageFramingView';
import { SafeImage } from './SafeImage';

interface SpecimenStudioProps {
  onOpenCamera: () => void;
  incomingImageDataUrl: string | null;
  onClearIncomingImage: () => void;
  editingSpecimen: SavedSpecimen | null;
  onClearEditingSpecimen: () => void;
  onSaveToGallery: (specimen: SavedSpecimen) => Promise<void>;
  onToast: (message: string) => void;
}

const DEFAULT_RENDER_OPTIONS: RenderOptions = {
  style: 'sketch',
  colorKey: 'vermilion',
  spotlightDim: 22,
  strokeWidthScale: 1.0,
  includeCardFrame: true,
  showLabels: false,
};

function normalizeCategory(raw: string | undefined): PatternCategory {
  if (raw === 'animal' || raw === 'object' || raw === 'figure' || raw === 'face') {
    return raw;
  }
  return 'object';
}

async function postJsonWithRetry<T>(url: string, body: unknown): Promise<T> {
  const maxAttempts = 3;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const response = await fetch(url, {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
    });

    const rawBody = await response.text();
    const trimmed = rawBody.trim();
    const looksLikeHtml = trimmed.startsWith('<!') || trimmed.startsWith('<html');

    // Retry transient Nginx warmup HTML (HTTP 200/502/503/504) or upstream Gemini 429/502/503/504 responses
    const isTransientProxyHtml =
      looksLikeHtml && (response.status === 200 || response.status === 502 || response.status === 503 || response.status === 504);
    const isTransientServerStatus =
      response.status === 429 || response.status === 502 || response.status === 503 || response.status === 504;

    if ((isTransientProxyHtml || isTransientServerStatus) && attempt < maxAttempts) {
      await new Promise((resolve) => window.setTimeout(resolve, attempt * 1200));
      continue;
    }

    let payload: T & { error?: string };
    try {
      payload = JSON.parse(rawBody) as T & { error?: string };
    } catch {
      const contentType = response.headers.get('content-type') || 'unknown';
      const titleMatch = /<title>([^<]+)<\/title>/i.exec(rawBody);
      const htmlTitle = titleMatch?.[1]?.trim();
      const detail = htmlTitle ? ` ("${htmlTitle}")` : '';
      throw new Error(
        response.ok
          ? `Server returned ${contentType}${detail} instead of JSON. Please refresh or retry in a moment.`
          : `Request failed (HTTP ${response.status}, ${contentType}${detail}). Please try again.`
      );
    }

    if (!response.ok) {
      throw new Error(payload.error || `Request failed (HTTP ${response.status}).`);
    }

    return payload;
  }

  throw new Error('Detection service is warming up. Please try again.');
}

export const SpecimenStudio: React.FC<SpecimenStudioProps> = ({
  onOpenCamera,
  incomingImageDataUrl,
  onClearIncomingImage,
  editingSpecimen,
  onClearEditingSpecimen,
  onSaveToGallery,
  onToast,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [rawImageForFraming, setRawImageForFraming] = useState<string | null>(null);
  const [isFraming, setIsFraming] = useState(false);

  const [sourceDataUrl, setSourceDataUrl] = useState<string | null>(null);
  const [loadedImage, setLoadedImage] = useState<HTMLImageElement | null>(null);
  const [sceneSubject, setSceneSubject] = useState<string>('');
  const [patterns, setPatterns] = useState<DetectedPattern[]>([]);
  const [selectedPatternId, setSelectedPatternId] = useState<string | null>(null);
  const [renderOptions, setRenderOptions] = useState<RenderOptions>(DEFAULT_RENDER_OPTIONS);

  const [isScanning, setIsScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [showOriginalOnly, setShowOriginalOnly] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [savedSpecimenId, setSavedSpecimenId] = useState<string | null>(null);

  // User-prompted & auto-created illustration state
  const [userPrompt, setUserPrompt] = useState('');
  const [visualization, setVisualization] = useState<GeneratedVisualization | null>(null);
  const [visualizationsByPatternId, setVisualizationsByPatternId] = useState<
    Record<string, GeneratedVisualization>
  >({});
  const [viewMode, setViewMode] = useState<RenderViewMode>('art-on-photo');
  const [isGeneratingArt, setIsGeneratingArt] = useState(false);
  const [generatingTargetLabel, setGeneratingTargetLabel] = useState<string>('');
  const [artError, setArtError] = useState<string | null>(null);

  const scanSeqRef = useRef(0);
  const vizSeqRef = useRef(0);

  const buildPatternHint = (pattern?: DetectedPattern | null): PatternHint | undefined => {
    if (!pattern) return undefined;
    return {
      category: pattern.category,
      objectParts: pattern.objectParts,
      boundingBox: pattern.boundingBox,
      outerContour: pattern.outerContour,
      detailPaths: pattern.detailPaths,
    };
  };

  const generateIllustrationForTarget = useCallback(
    async (
      dataUrl: string,
      description: string,
      pattern: DetectedPattern | null,
      subjectHint: string,
      preferredMode: RenderViewMode = 'art-on-photo'
    ) => {
      const seq = ++vizSeqRef.current;
      setIsGeneratingArt(true);
      setGeneratingTargetLabel(pattern ? pattern.characterName : description);
      setArtError(null);
      setShowOriginalOnly(false);

      try {
        const payload = await postJsonWithRetry<Partial<GeneratedVisualization>>(
          '/api/visualize-pareidolia',
          {
            imageDataUrl: dataUrl,
            userDescription: description,
            patternHint: buildPatternHint(pattern),
          }
        );

        if (vizSeqRef.current !== seq) return;

        const nextViz: GeneratedVisualization = {
          userPrompt: payload.userPrompt || (pattern ? pattern.characterName : description),
          title: payload.title || (pattern ? pattern.characterName : description),
          caption:
            payload.caption ||
            pattern?.caption ||
            `Imagined as "${description}" from ${subjectHint || 'this photo'}.`,
          backdropColor: payload.backdropColor || '#F4EFE6',
          layers: payload.layers || [],
        };

        setVisualization(nextViz);
        if (pattern) {
          setVisualizationsByPatternId((prev) => ({
            ...prev,
            [pattern.id]: nextViz,
          }));
        }
        setViewMode(preferredMode === 'art-card' ? 'art-card' : 'art-on-photo');
        setSavedSpecimenId(null);
      } catch (err: unknown) {
        if (vizSeqRef.current !== seq) return;
        const message =
          err instanceof Error ? err.message : 'Something went wrong while generating your image.';
        setArtError(message);
      } finally {
        if (vizSeqRef.current === seq) {
          setIsGeneratingArt(false);
          setGeneratingTargetLabel('');
        }
      }
    },
    []
  );

  const analyzeImageDataUrl = useCallback(
    async (dataUrl: string) => {
      const scanSeq = ++scanSeqRef.current;
      vizSeqRef.current++;

      setSourceDataUrl(dataUrl);
      setScanError(null);
      setArtError(null);
      setIsScanning(true);
      setIsGeneratingArt(false);
      setGeneratingTargetLabel('');
      setPatterns([]);
      setSelectedPatternId(null);
      setSavedSpecimenId(null);
      setShowOriginalOnly(false);
      setVisualization(null);
      setVisualizationsByPatternId({});
      setViewMode('outline');

      try {
        const img = await loadHtmlImage(dataUrl);
        if (scanSeqRef.current !== scanSeq) return;
        setLoadedImage(img);

        const payload = await postJsonWithRetry<Partial<PareidoliaDetectionResult>>(
          '/api/detect-pareidolia',
          { imageDataUrl: dataUrl }
        );
        if (scanSeqRef.current !== scanSeq) return;

        const detectedPatterns: DetectedPattern[] = (payload.patterns || []).map((item, index) => ({
          ...item,
          id: item.id || `pattern-${Date.now()}-${index}`,
          category: normalizeCategory(item.category),
          outerContour: item.outerContour || item.faceContour || [],
          leftEye: item.leftEye || [],
          rightEye: item.rightEye || [],
          nose: item.nose || [],
          mouth: item.mouth || [],
          detailPaths: item.detailPaths || [],
          visible: true,
        }));

        const resolvedSubject = payload.sceneSubject || 'Everyday object';
        setSceneSubject(resolvedSubject);
        setPatterns(detectedPatterns);
        setIsScanning(false);

        if (detectedPatterns.length > 0) {
          const primary = detectedPatterns[0];
          setSelectedPatternId(primary.id);
          await generateIllustrationForTarget(
            dataUrl,
            `${primary.characterName} (${primary.expression})`,
            primary,
            resolvedSubject,
            'art-on-photo'
          );
        }
      } catch (err: unknown) {
        if (scanSeqRef.current !== scanSeq) return;
        const message =
          err instanceof Error ? err.message : 'Something went wrong while analyzing this photo.';
        setScanError(message);
        setIsScanning(false);
      }
    },
    [generateIllustrationForTarget]
  );

  // Handle incoming photo captured from CameraViewModal -> open Zoom & Frame editor first
  useEffect(() => {
    if (incomingImageDataUrl) {
      onClearIncomingImage();
      setRawImageForFraming(incomingImageDataUrl);
      setIsFraming(true);
    }
  }, [incomingImageDataUrl, onClearIncomingImage]);

  // Handle re-opening a saved specimen from GalleryView
  useEffect(() => {
    if (!editingSpecimen) return;
    let cancelled = false;

    async function loadSaved() {
      if (!editingSpecimen) return;
      try {
        const img = await loadHtmlImage(editingSpecimen.sourceDataUrl);
        if (cancelled) return;
        const savedPatterns = (editingSpecimen.patterns || editingSpecimen.faces || []).map((p) => ({
          ...p,
          category: normalizeCategory(p.category),
          outerContour: p.outerContour || p.faceContour || [],
        }));
        const firstId = savedPatterns[0]?.id ?? null;
        setRawImageForFraming(editingSpecimen.sourceDataUrl);
        setIsFraming(false);
        setSourceDataUrl(editingSpecimen.sourceDataUrl);
        setLoadedImage(img);
        setSceneSubject(editingSpecimen.sceneSubject);
        setPatterns(savedPatterns);
        setSelectedPatternId(firstId);
        setRenderOptions(editingSpecimen.renderOptions);
        setVisualization(editingSpecimen.visualization ?? null);
        setVisualizationsByPatternId(
          editingSpecimen.visualization && firstId
            ? { [firstId]: editingSpecimen.visualization }
            : {}
        );
        setViewMode(editingSpecimen.viewMode ?? (editingSpecimen.visualization ? 'art-on-photo' : 'outline'));
        setUserPrompt(editingSpecimen.visualization?.userPrompt ?? '');
        setSavedSpecimenId(editingSpecimen.id);
        setScanError(null);
        setArtError(null);
        setIsScanning(false);
        setIsGeneratingArt(false);
        setGeneratingTargetLabel('');
        setShowOriginalOnly(false);
      } catch {
        onToast('Could not load saved specimen into studio.');
      } finally {
        onClearEditingSpecimen();
      }
    }

    void loadSaved();
    return () => {
      cancelled = true;
    };
  }, [editingSpecimen, onClearEditingSpecimen, onToast]);

  // Draw live interactive canvas whenever image, patterns, visualization, or options change
  useEffect(() => {
    if (!canvasRef.current || !loadedImage) return;

    if (showOriginalOnly) {
      renderPareidoliaCanvas(
        canvasRef.current,
        loadedImage,
        [],
        { ...renderOptions, spotlightDim: 0, includeCardFrame: false, showLabels: false },
        null,
        sceneSubject
      );
      return;
    }

    if (visualization && viewMode !== 'outline') {
      renderVisualizationCanvas(
        canvasRef.current,
        loadedImage,
        visualization,
        viewMode,
        renderOptions,
        sceneSubject
      );
      return;
    }

    renderPareidoliaCanvas(
      canvasRef.current,
      loadedImage,
      patterns,
      renderOptions,
      selectedPatternId,
      sceneSubject
    );
  }, [
    loadedImage,
    patterns,
    renderOptions,
    selectedPatternId,
    sceneSubject,
    showOriginalOnly,
    visualization,
    viewMode,
  ]);

  const handleFilePicked = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      onToast('Please choose a JPEG, PNG, or WebP photo.');
      return;
    }
    try {
      const dataUrl = await fileToCompressedDataUrl(file, 2400);
      setRawImageForFraming(dataUrl);
      setIsFraming(true);
    } catch {
      onToast('Could not read that image file.');
    }
  };

  const handleSampleClick = async (imageUrl: string) => {
    try {
      const dataUrl = await imageUrlToCompressedDataUrl(imageUrl, 2000);
      setRawImageForFraming(dataUrl);
      setIsFraming(false);
      await analyzeImageDataUrl(dataUrl);
    } catch {
      onToast('Could not load sample specimen.');
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void handleFilePicked(file);
    }
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!canvasRef.current || !loadedImage || patterns.length === 0) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const clickX = ((e.clientX - rect.left) / rect.width) * 1000;
    const clickY = ((e.clientY - rect.top) / rect.height) * 1000;

    const hit = patterns.find(
      (p) =>
        p.visible &&
        clickX >= p.boundingBox.xmin - 30 &&
        clickX <= p.boundingBox.xmax + 30 &&
        clickY >= p.boundingBox.ymin - 30 &&
        clickY <= p.boundingBox.ymax + 30
    );

    if (hit) {
      setSelectedPatternId(hit.id);
    }
  };

  const togglePatternVisibility = (patternId: string) => {
    setPatterns((prev) =>
      prev.map((p) => (p.id === patternId ? { ...p, visible: !p.visible } : p))
    );
    setSavedSpecimenId(null);
  };

  const updatePatternName = (patternId: string, characterName: string) => {
    setPatterns((prev) =>
      prev.map((p) => (p.id === patternId ? { ...p, characterName } : p))
    );
    setSavedSpecimenId(null);
  };

  const handleSelectPattern = (pattern: DetectedPattern) => {
    setSelectedPatternId(pattern.id);
    setShowOriginalOnly(false);
    setArtError(null);

    const cached = visualizationsByPatternId[pattern.id];
    if (cached) {
      vizSeqRef.current++;
      setIsGeneratingArt(false);
      setGeneratingTargetLabel('');
      setVisualization(cached);
      if (viewMode === 'outline') {
        setViewMode('art-on-photo');
      }
      return;
    }

    if (sourceDataUrl) {
      void generateIllustrationForTarget(
        sourceDataUrl,
        `${pattern.characterName} (${pattern.expression})`,
        pattern,
        sceneSubject,
        viewMode === 'art-card' ? 'art-card' : 'art-on-photo'
      );
    }
  };

  const handleResetStudio = () => {
    scanSeqRef.current++;
    vizSeqRef.current++;
    setRawImageForFraming(null);
    setIsFraming(false);
    setSourceDataUrl(null);
    setLoadedImage(null);
    setPatterns([]);
    setSelectedPatternId(null);
    setSceneSubject('');
    setScanError(null);
    setArtError(null);
    setIsScanning(false);
    setIsGeneratingArt(false);
    setGeneratingTargetLabel('');
    setVisualization(null);
    setVisualizationsByPatternId({});
    setViewMode('art-on-photo');
    setUserPrompt('');
    setSavedSpecimenId(null);
  };

  const handleGenerateVisualization = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!sourceDataUrl) return;
    const trimmed = userPrompt.trim();
    if (trimmed.length < 2) {
      onToast('Type what you see in the photo first.');
      return;
    }

    const activePattern = patterns.find((p) => p.id === selectedPatternId) ?? null;
    await generateIllustrationForTarget(
      sourceDataUrl,
      trimmed,
      activePattern,
      sceneSubject,
      viewMode === 'art-card' ? 'art-card' : 'art-on-photo'
    );
  };

  const buildSpecimenExport = async (): Promise<{
    renderedDataUrl: string;
    title: string;
    caption: string;
  }> => {
    if (!loadedImage) {
      throw new Error('No image loaded.');
    }
    const visiblePatterns = patterns.filter((p) => p.visible);
    const primary = visiblePatterns[0];

    const usingArt = Boolean(visualization && viewMode !== 'outline');
    const title = usingArt
      ? visualization!.title
      : primary?.characterName || sceneSubject || 'Eye Spy Specimen';
    const caption = usingArt
      ? visualization!.caption
      : primary?.caption || `Spotted in ${sceneSubject || 'an everyday object'}`;

    const renderedDataUrl = await exportRenderedDataUrl(
      loadedImage,
      patterns,
      renderOptions,
      sceneSubject,
      visualization,
      viewMode
    );
    return { renderedDataUrl, title, caption };
  };

  const handleSaveToGallery = async () => {
    if (!sourceDataUrl || !loadedImage) return;
    setIsSaving(true);
    try {
      const { renderedDataUrl, title, caption } = await buildSpecimenExport();
      const id = savedSpecimenId || `spec-${Date.now()}`;
      const specimen: SavedSpecimen = {
        id,
        createdAt: Date.now(),
        sceneSubject: sceneSubject || 'Found object',
        title,
        caption,
        sourceDataUrl,
        renderedDataUrl,
        patterns,
        visualization: visualization ?? undefined,
        viewMode,
        renderOptions,
      };
      await onSaveToGallery(specimen);
      setSavedSpecimenId(id);
      onToast('Saved to your Eye Spy gallery.');
    } catch {
      onToast('Could not save specimen to gallery.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDownload = async () => {
    try {
      const { renderedDataUrl, title } = await buildSpecimenExport();
      downloadDataUrl(renderedDataUrl, title);
      onToast('Image downloaded to your device.');
    } catch {
      onToast('Could not export image.');
    }
  };

  const handleShare = async () => {
    try {
      const { renderedDataUrl, title, caption } = await buildSpecimenExport();
      const outcome = await shareSpecimenImage(renderedDataUrl, title, caption);
      onToast(outcome.message);
    } catch {
      onToast('Could not prepare image for sharing.');
    }
  };

  // FRAMING STATE (Zoom in/out & position before AI scan)
  if (isFraming && rawImageForFraming) {
    return (
      <ImageFramingView
        rawImageDataUrl={rawImageForFraming}
        onCancel={() => {
          setIsFraming(false);
          if (!sourceDataUrl) {
            setRawImageForFraming(null);
          }
        }}
        onConfirmCrop={(croppedDataUrl, rawDataUrl) => {
          setRawImageForFraming(rawDataUrl);
          setIsFraming(false);
          void analyzeImageDataUrl(croppedDataUrl);
        }}
      />
    );
  }

  // READY STATE (Landing / Capture Workspace)
  if (!sourceDataUrl) {
    return (
      <section className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-stretch">
          {/* Left column: Hero copy + Capture actions */}
          <div className="flex flex-col justify-between lg:col-span-6">
            <div>
              <p className="text-xs font-medium text-zinc-500 mb-3">
                Pareidolia Camera · Faces, Animals &amp; Objects
              </p>
              <h1 className="font-display text-4xl font-bold tracking-tight text-[#141416] sm:text-5xl text-balance leading-[1.08]">
                Spot hidden faces, animals &amp; shapes around you.
              </h1>
              <p className="mt-4 max-w-xl text-base text-zinc-600 leading-relaxed">
                Snap a photo of clouds, coffee foam, tree bark, puddles, shadows, or everyday
                objects. Eye Spy detects hidden faces, animals, and surprising shapes, traces their
                outlines, and turns them into shareable cards.
              </p>

              {/* Primary actions */}
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onOpenCamera}
                  className="inline-flex min-h-[48px] items-center justify-center gap-2.5 rounded-xl bg-[#141416] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-zinc-800 active:scale-[0.98] whitespace-nowrap"
                >
                  <Camera className="h-4 w-4" />
                  Take Photo
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex min-h-[48px] items-center justify-center gap-2.5 rounded-xl border border-zinc-300 bg-white px-6 py-3 text-sm font-semibold text-[#141416] transition-colors hover:bg-zinc-100 active:scale-[0.98] whitespace-nowrap"
                >
                  <Upload className="h-4 w-4" />
                  Upload Image
                </button>
              </div>
            </div>

            {/* Instant sample strip */}
            <div className="mt-10 pt-8 border-t border-zinc-200/80">
              <div className="flex items-baseline justify-between mb-4">
                <h2 className="text-sm font-semibold text-[#141416]">
                  Or test with a sample photo
                </h2>
                <span className="text-xs text-zinc-500">Click any specimen to scan</span>
              </div>

              <div className="grid grid-cols-3 gap-3 sm:gap-4">
                {SAMPLE_SPECIMENS.map((sample) => (
                  <button
                    key={sample.id}
                    type="button"
                    onClick={() => handleSampleClick(sample.imageUrl)}
                    className="group text-left rounded-2xl bg-white border border-zinc-200 overflow-hidden transition-all hover:border-zinc-400 focus-visible:outline-2 focus-visible:outline-rose-600"
                  >
                    <div className="aspect-[4/3] w-full overflow-hidden bg-zinc-100">
                      <SafeImage
                        src={sample.imageUrl}
                        alt={sample.title}
                        title={sample.title}
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    </div>
                    <div className="p-2.5 sm:p-3">
                      <p className="text-xs sm:text-sm font-semibold text-[#141416] truncate">
                        {sample.title}
                      </p>
                      <p className="mt-0.5 text-[11px] sm:text-xs text-zinc-500 truncate">
                        {sample.subject}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right column: Interactive drag-and-drop viewfinder surface */}
          <div className="lg:col-span-6">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`relative flex h-full min-h-[340px] flex-col justify-between overflow-hidden rounded-3xl border transition-colors ${
                isDragging ? 'border-rose-500 bg-rose-50/70' : 'border-zinc-200 bg-white'
              }`}
            >
              <div className="relative flex-1 overflow-hidden bg-zinc-900">
                <SafeImage
                  src={SAMPLE_SPECIMENS[0].imageUrl}
                  alt="Sample cappuccino pareidolia pattern"
                  title="Morning Cappuccino"
                  className="h-full w-full object-cover opacity-90"
                />
                <svg
                  viewBox="0 0 400 300"
                  className="pointer-events-none absolute inset-0 h-full w-full"
                  aria-hidden="true"
                >
                  <circle
                    cx="204"
                    cy="152"
                    r="72"
                    fill="none"
                    stroke="#F43F5E"
                    strokeWidth="2.5"
                    strokeDasharray="6 5"
                  />
                  <circle cx="176" cy="134" r="14" fill="none" stroke="#F43F5E" strokeWidth="2.5" />
                  <circle cx="228" cy="131" r="11" fill="none" stroke="#F43F5E" strokeWidth="2.5" />
                  <path
                    d="M 182 184 Q 204 162 225 186"
                    fill="none"
                    stroke="#F43F5E"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                </svg>

                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-6 text-white">
                  <p className="text-xs font-medium text-zinc-200">
                    Drag and drop any photo here
                  </p>
                  <p className="mt-1 font-display text-lg font-semibold">
                    Automatic face, animal &amp; shape tracing
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 px-6 py-4 bg-white border-t border-zinc-200">
                <span className="text-xs text-zinc-500 truncate">
                  Supports JPG, PNG, WebP · Camera or File Upload
                </span>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-semibold text-rose-600 hover:text-rose-700 whitespace-nowrap shrink-0"
                >
                  <ImagePlus className="h-4 w-4" />
                  Browse Files
                </button>
              </div>
            </div>
          </div>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleFilePicked(file);
            e.target.value = '';
          }}
          className="hidden"
        />
      </section>
    );
  }

  const visibleCount = patterns.filter((p) => p.visible).length;

  // ACTIVE STUDIO STATE
  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      {/* Studio utility bar */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={handleResetStudio}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#141416] hover:bg-zinc-100 transition-colors whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            New Photo
          </button>
          {(rawImageForFraming || sourceDataUrl) && (
            <button
              type="button"
              disabled={isScanning}
              onClick={() => {
                if (!rawImageForFraming && sourceDataUrl) {
                  setRawImageForFraming(sourceDataUrl);
                }
                setIsFraming(true);
              }}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#141416] hover:bg-zinc-100 transition-colors disabled:opacity-40 whitespace-nowrap"
            >
              <Crop className="h-3.5 w-3.5" />
              Zoom &amp; Reframe
            </button>
          )}
          <div className="min-w-0 text-xs text-zinc-600 truncate">
            {isScanning ? (
              <span>Tracing contours and finding pareidolia options...</span>
            ) : isGeneratingArt ? (
              <span>Creating image for &ldquo;{generatingTargetLabel || 'detected shape'}&rdquo;...</span>
            ) : (
              <span>
                {sceneSubject || 'Captured scene'} ·{' '}
                <span className="tabular-nums font-medium text-[#141416]">
                  {patterns.length} {patterns.length === 1 ? 'option' : 'options'} found
                </span>
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {visualization && (
            <div className="flex items-center gap-1 rounded-xl bg-zinc-200/80 p-1">
              {(
                [
                  { key: 'art-on-photo', label: 'Art on Photo' },
                  { key: 'art-card', label: 'Generated Art' },
                  { key: 'outline', label: 'Outline' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    setViewMode(tab.key);
                    setShowOriginalOnly(false);
                    setSavedSpecimenId(null);
                  }}
                  className={`min-h-[36px] rounded-lg px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    viewMode === tab.key && !showOriginalOnly
                      ? 'bg-white text-[#141416] shadow-xs'
                      : 'text-zinc-600 hover:text-[#141416]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowOriginalOnly((prev) => !prev)}
            disabled={isScanning || isGeneratingArt || (patterns.length === 0 && !visualization)}
            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-40 ${
              showOriginalOnly
                ? 'border-[#141416] bg-[#141416] text-white'
                : 'border-zinc-200 bg-white text-[#141416] hover:bg-zinc-100'
            }`}
          >
            {showOriginalOnly ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            {showOriginalOnly ? 'Showing Original' : 'Compare Original'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Main Canvas Viewport */}
        <div className="lg:col-span-8">
          <div className="relative overflow-hidden rounded-3xl border border-zinc-200 bg-[#141416] p-3 sm:p-5 flex items-center justify-center min-h-[320px]">
            <canvas
              ref={canvasRef}
              onClick={handleCanvasClick}
              className="max-h-[70vh] w-auto max-w-full rounded-xl cursor-pointer object-contain"
            />

            {(isScanning || isGeneratingArt) && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/55 backdrop-blur-xs text-white p-6 text-center">
                <div className="h-10 w-10 rounded-full border-2 border-white/25 border-t-rose-500 animate-spin mb-4" />
                <p className="font-display text-lg font-semibold">
                  {isGeneratingArt
                    ? `Creating image of "${generatingTargetLabel || userPrompt.trim()}"`
                    : 'Tracing contours & finding pareidolia options'}
                </p>
                <p className="mt-1 text-xs text-zinc-300 max-w-xs">
                  {isGeneratingArt
                    ? 'Painting shapes, shading, and details anchored directly to the detected contours.'
                    : 'Inspecting edges, cracks, shadows, and lines to uncover multiple possibilities.'}
                </p>
              </div>
            )}
          </div>

          {scanError && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">
              <span>{scanError}</span>
              <button
                type="button"
                onClick={() => sourceDataUrl && void analyzeImageDataUrl(sourceDataUrl)}
                className="min-h-[40px] rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
              >
                Retry Scan
              </button>
            </div>
          )}
        </div>

        {/* Studio Controls & Export Rail */}
        <aside className="space-y-5 lg:col-span-4">
          {/* User Prompted Image Generation Card */}
          <form
            onSubmit={(e) => void handleGenerateVisualization(e)}
            className="rounded-2xl border border-zinc-200 bg-white p-5 space-y-3"
          >
            <div>
              <label
                htmlFor="user-pareidolia-prompt"
                className="block font-display text-base font-semibold text-[#141416]"
              >
                What do you see?
              </label>
              <p className="mt-0.5 text-xs text-zinc-500">
                Describe what you spot and AI will generate an illustration directly from this photo.
              </p>
            </div>

            <textarea
              id="user-pareidolia-prompt"
              rows={2}
              value={userPrompt}
              onChange={(e) => setUserPrompt(e.target.value)}
              placeholder="e.g. a grumpy frog wearing a crown, a sleeping dragon, a wizard..."
              className="w-full rounded-xl border border-zinc-300 bg-zinc-50 px-3 py-2 text-sm text-[#141416] placeholder:text-zinc-400 focus:border-[#141416] focus:bg-white focus:outline-none resize-none"
            />

            {patterns.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                <span>Try:</span>
                {patterns.slice(0, 2).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setUserPrompt(p.characterName)}
                    className="font-medium text-rose-600 hover:text-rose-700 underline underline-offset-2"
                  >
                    {p.characterName}
                  </button>
                ))}
              </div>
            )}

            {artError && (
              <p className="text-xs text-rose-600 leading-relaxed">{artError}</p>
            )}

            <button
              type="submit"
              disabled={isGeneratingArt || isScanning || userPrompt.trim().length < 2}
              className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-rose-700 transition-colors disabled:opacity-45 whitespace-nowrap"
            >
              <Paintbrush className="h-3.5 w-3.5" />
              {isGeneratingArt
                ? 'Generating Image...'
                : visualization
                  ? 'Regenerate Image'
                  : 'Generate Image'}
            </button>
          </form>

          {/* Detected Options Panel */}
          <div className="rounded-2xl border border-zinc-200 bg-white p-5">
            <div className="flex items-center justify-between gap-2 mb-1">
              <h2 className="font-display text-base font-semibold text-[#141416]">
                Detected Options
              </h2>
              {!isScanning && (
                <button
                  type="button"
                  onClick={() => sourceDataUrl && void analyzeImageDataUrl(sourceDataUrl)}
                  className="text-xs font-semibold text-rose-600 hover:text-rose-700"
                >
                  Re-scan
                </button>
              )}
            </div>
            {!isScanning && patterns.length > 0 && (
              <p className="mb-3 text-xs text-zinc-500">
                Select any possibility below to illustrate it on your photo.
              </p>
            )}

            {isScanning ? (
              <p className="mt-2 text-sm text-zinc-500">
                Inspecting contours and lines for multiple possibilities...
              </p>
            ) : patterns.length === 0 ? (
              <div className="mt-2 space-y-3">
                <p className="text-sm text-zinc-600 leading-relaxed">
                  No strong pareidolia shapes were detected in this angle. Try moving closer, shifting the angle, or testing clouds, bark, puddles, or everyday objects.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={onOpenCamera}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#141416] px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    Take Another Photo
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-zinc-300 px-4 py-2 text-xs font-semibold text-[#141416] hover:bg-zinc-100"
                  >
                    Upload Another
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {patterns.map((pattern) => {
                  const isSelected = selectedPatternId === pattern.id;
                  const categoryLabel = PATTERN_CATEGORY_LABELS[pattern.category] || 'Shape';
                  const hasArt = Boolean(visualizationsByPatternId[pattern.id]);
                  return (
                    <div
                      key={pattern.id}
                      onClick={() => handleSelectPattern(pattern)}
                      className={`rounded-xl border p-3.5 transition-colors cursor-pointer ${
                        isSelected
                          ? 'border-[#141416] bg-zinc-50'
                          : 'border-zinc-200 bg-white hover:border-zinc-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <input
                          type="text"
                          value={pattern.characterName}
                          onChange={(e) => updatePatternName(pattern.id, e.target.value)}
                          onClick={(e) => e.stopPropagation()}
                          aria-label="Option name"
                          className="min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-1.5 py-0.5 text-sm font-semibold text-[#141416] focus:border-zinc-300 focus:bg-white focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            togglePatternVisibility(pattern.id);
                          }}
                          aria-label={pattern.visible ? 'Hide pattern outline' : 'Show pattern outline'}
                          className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-zinc-600 hover:bg-zinc-200/70"
                        >
                          {pattern.visible ? (
                            <Eye className="h-4 w-4" />
                          ) : (
                            <EyeOff className="h-4 w-4 text-zinc-400" />
                          )}
                        </button>
                      </div>

                      <p className="mt-1 px-1.5 text-xs text-zinc-500">
                        <span className="font-medium text-zinc-700">{categoryLabel}</span> ·{' '}
                        {pattern.expression} · {pattern.objectParts}
                        {hasArt ? ' · Illustrated' : ''}
                      </p>
                      {pattern.detailPaths && pattern.detailPaths.length > 0 && (
                        <p className="mt-1.5 px-1.5 text-[11px] text-zinc-500">
                          <span className="font-medium text-zinc-700">Traced contours:</span>{' '}
                          {pattern.detailPaths.map((d) => d.label).join(' · ')}
                        </p>
                      )}
                      <p className="mt-2 px-1.5 text-xs text-zinc-700 leading-relaxed">
                        &ldquo;{pattern.caption}&rdquo;
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Save & Share Actions */}
          <div className="rounded-2xl border border-zinc-200 bg-white p-5 space-y-2.5">
            <button
              type="button"
              onClick={handleSaveToGallery}
              disabled={isScanning || isGeneratingArt || isSaving || (visibleCount === 0 && !visualization)}
              className="flex w-full min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#141416] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-zinc-800 disabled:opacity-40 whitespace-nowrap"
            >
              {savedSpecimenId ? (
                <>
                  <Check className="h-4 w-4 text-emerald-400" />
                  Saved to App Gallery
                </>
              ) : (
                <>
                  <BookmarkPlus className="h-4 w-4" />
                  {isSaving ? 'Saving...' : 'Save to Gallery'}
                </>
              )}
            </button>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleDownload}
                disabled={isScanning || !loadedImage}
                className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-xs font-semibold text-[#141416] hover:bg-zinc-100 transition-colors disabled:opacity-40 whitespace-nowrap"
              >
                <Download className="h-4 w-4" />
                Save Image
              </button>

              <button
                type="button"
                onClick={handleShare}
                disabled={isScanning || !loadedImage}
                className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-3 py-2.5 text-xs font-semibold text-white hover:bg-rose-700 transition-colors disabled:opacity-40 whitespace-nowrap"
              >
                <Share2 className="h-4 w-4" />
                Share
              </button>
            </div>
          </div>
        </aside>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleFilePicked(file);
          e.target.value = '';
        }}
        className="hidden"
      />
    </section>
  );
};
