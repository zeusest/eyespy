export interface Point {
  x: number;
  y: number;
}

export interface BoundingBox {
  ymin: number;
  xmin: number;
  ymax: number;
  xmax: number;
}

export interface BrowCurve {
  points: Point[];
}

export interface DetailPath {
  label: string;
  closed: boolean;
  points: Point[];
}

export type PatternCategory = 'face' | 'animal' | 'object' | 'figure';

export interface DetectedPattern {
  id: string;
  category: PatternCategory;
  characterName: string;
  expression: string;
  objectParts: string;
  caption: string;
  boundingBox: BoundingBox;
  outerContour: Point[];
  /** Legacy alias if reading older saved specimens */
  faceContour?: Point[];
  leftEye: Point[];
  rightEye: Point[];
  nose: Point[];
  mouth: Point[];
  brows?: BrowCurve[];
  detailPaths?: DetailPath[];
  visible: boolean;
}

export interface PatternHint {
  category?: PatternCategory;
  objectParts?: string;
  boundingBox?: BoundingBox;
  outerContour?: Point[];
  detailPaths?: DetailPath[];
}

export interface PareidoliaDetectionResult {
  sceneSubject: string;
  patterns: DetectedPattern[];
}

export interface IllustrationLayer {
  label: string;
  closed: boolean;
  fillColor: string;
  fillOpacity: number;
  strokeColor: string;
  strokeWidth: number;
  points: Point[];
}

export interface GeneratedVisualization {
  userPrompt: string;
  title: string;
  caption: string;
  backdropColor: string;
  layers: IllustrationLayer[];
}

export type RenderViewMode = 'art-on-photo' | 'art-card' | 'outline';

export type OutlineStyle = 'sketch' | 'vector' | 'blueprint';

export type OutlineColorKey = 'vermilion' | 'cobalt' | 'chalk' | 'sunburst' | 'lime';

export interface RenderOptions {
  style: OutlineStyle;
  colorKey: OutlineColorKey;
  spotlightDim: number; // 0 to 65 (%)
  strokeWidthScale: number; // 0.75 to 1.5
  includeCardFrame: boolean;
  showLabels: boolean;
}

export interface SavedSpecimen {
  id: string;
  createdAt: number;
  sceneSubject: string;
  title: string;
  caption: string;
  sourceDataUrl: string;
  renderedDataUrl: string;
  patterns?: DetectedPattern[];
  /** Legacy property for previously saved specimens */
  faces?: DetectedPattern[];
  visualization?: GeneratedVisualization;
  viewMode?: RenderViewMode;
  renderOptions: RenderOptions;
}

export interface SampleSpecimen {
  id: string;
  title: string;
  subject: string;
  imageUrl: string;
}

export const PATTERN_CATEGORY_LABELS: Record<PatternCategory, string> = {
  face: 'Face',
  animal: 'Animal',
  object: 'Object',
  figure: 'Figure',
};

export const OUTLINE_COLOR_PALETTE: Record<
  OutlineColorKey,
  { label: string; stroke: string; glow: string; textOnBg: string }
> = {
  vermilion: {
    label: 'Vermilion',
    stroke: '#F43F5E',
    glow: 'rgba(20, 20, 22, 0.55)',
    textOnBg: '#FFFFFF',
  },
  cobalt: {
    label: 'Cobalt',
    stroke: '#3B82F6',
    glow: 'rgba(20, 20, 22, 0.55)',
    textOnBg: '#FFFFFF',
  },
  chalk: {
    label: 'Chalk White',
    stroke: '#FFFFFF',
    glow: 'rgba(15, 15, 18, 0.72)',
    textOnBg: '#141416',
  },
  sunburst: {
    label: 'Sunburst',
    stroke: '#FACC15',
    glow: 'rgba(20, 20, 22, 0.65)',
    textOnBg: '#141416',
  },
  lime: {
    label: 'Signal Lime',
    stroke: '#A3E635',
    glow: 'rgba(20, 20, 22, 0.65)',
    textOnBg: '#141416',
  },
};
