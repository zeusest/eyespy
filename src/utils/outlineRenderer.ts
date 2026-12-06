import {
  DetectedPattern,
  GeneratedVisualization,
  OUTLINE_COLOR_PALETTE,
  PATTERN_CATEGORY_LABELS,
  Point,
  RenderOptions,
  RenderViewMode,
} from '../types/pareidolia';

function toCanvasPoint(pt: Point, imgW: number, imgH: number, offsetX = 0, offsetY = 0): Point {
  return {
    x: offsetX + (Math.max(0, Math.min(1000, pt.x)) / 1000) * imgW,
    y: offsetY + (Math.max(0, Math.min(1000, pt.y)) / 1000) * imgH,
  };
}

function getContourPoints(pattern: DetectedPattern): Point[] {
  if (pattern.outerContour && pattern.outerContour.length > 0) {
    return pattern.outerContour;
  }
  return pattern.faceContour ?? [];
}

function traceSmoothCurve(
  ctx: CanvasRenderingContext2D,
  points: Point[],
  closed: boolean
): void {
  if (points.length === 0) return;
  if (points.length === 1) {
    ctx.moveTo(points[0].x, points[0].y);
    ctx.arc(points[0].x, points[0].y, 2, 0, Math.PI * 2);
    return;
  }
  if (points.length === 2) {
    ctx.moveTo(points[0].x, points[0].y);
    ctx.lineTo(points[1].x, points[1].y);
    return;
  }

  ctx.moveTo(points[0].x, points[0].y);

  if (closed) {
    const n = points.length;
    const startMidX = (points[n - 1].x + points[0].x) / 2;
    const startMidY = (points[n - 1].y + points[0].y) / 2;
    ctx.moveTo(startMidX, startMidY);
    for (let i = 0; i < n; i++) {
      const curr = points[i];
      const next = points[(i + 1) % n];
      const midX = (curr.x + next.x) / 2;
      const midY = (curr.y + next.y) / 2;
      ctx.quadraticCurveTo(curr.x, curr.y, midX, midY);
    }
    ctx.closePath();
  } else {
    for (let i = 1; i < points.length - 1; i++) {
      const midX = (points[i].x + points[i + 1].x) / 2;
      const midY = (points[i].y + points[i + 1].y) / 2;
      ctx.quadraticCurveTo(points[i].x, points[i].y, midX, midY);
    }
    const last = points[points.length - 1];
    ctx.lineTo(last.x, last.y);
  }
}

function drawStyledPath(
  ctx: CanvasRenderingContext2D,
  points: Point[],
  closed: boolean,
  baseStrokeWidth: number,
  colorStroke: string,
  colorGlow: string,
  style: RenderOptions['style'],
  isOuterContour = false
): void {
  if (points.length < 2) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.beginPath();
  traceSmoothCurve(ctx, points, closed);
  ctx.strokeStyle = colorGlow;
  ctx.lineWidth = baseStrokeWidth + (isOuterContour ? 4.5 : 3);
  ctx.stroke();

  if (style === 'sketch') {
    ctx.beginPath();
    traceSmoothCurve(ctx, points, closed);
    ctx.strokeStyle = colorStroke;
    ctx.lineWidth = baseStrokeWidth;
    ctx.stroke();

    const jittered = points.map((p, idx) => ({
      x: p.x + Math.sin(idx * 2.1) * (baseStrokeWidth * 0.42),
      y: p.y + Math.cos(idx * 1.7) * (baseStrokeWidth * 0.42),
    }));
    ctx.beginPath();
    traceSmoothCurve(ctx, jittered, closed);
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = Math.max(1.5, baseStrokeWidth * 0.55);
    ctx.stroke();
  } else if (style === 'blueprint') {
    ctx.beginPath();
    traceSmoothCurve(ctx, points, closed);
    ctx.strokeStyle = colorStroke;
    ctx.lineWidth = isOuterContour ? baseStrokeWidth * 0.85 : baseStrokeWidth * 0.95;
    if (isOuterContour) {
      ctx.setLineDash([baseStrokeWidth * 3, baseStrokeWidth * 1.8]);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  } else {
    ctx.beginPath();
    traceSmoothCurve(ctx, points, closed);
    ctx.strokeStyle = colorStroke;
    ctx.lineWidth = baseStrokeWidth;
    ctx.stroke();
  }

  ctx.restore();
}

function drawBlueprintBrackets(
  ctx: CanvasRenderingContext2D,
  pattern: DetectedPattern,
  imgW: number,
  imgH: number,
  offsetX: number,
  offsetY: number,
  strokeColor: string,
  glowColor: string,
  baseStroke: number
): void {
  const { xmin, ymin, xmax, ymax } = pattern.boundingBox;
  const x1 = offsetX + (xmin / 1000) * imgW;
  const y1 = offsetY + (ymin / 1000) * imgH;
  const x2 = offsetX + (xmax / 1000) * imgW;
  const y2 = offsetY + (ymax / 1000) * imgH;
  const bracketLen = Math.max(14, Math.min(x2 - x1, y2 - y1) * 0.16);

  const corners: Array<[Point, Point, Point]> = [
    [{ x: x1, y: y1 + bracketLen }, { x: x1, y: y1 }, { x: x1 + bracketLen, y: y1 }],
    [{ x: x2 - bracketLen, y: y1 }, { x: x2, y: y1 }, { x: x2, y: y1 + bracketLen }],
    [{ x: x2, y: y2 - bracketLen }, { x: x2, y: y2 }, { x: x2 - bracketLen, y: y2 }],
    [{ x: x1 + bracketLen, y: y2 }, { x: x1, y: y2 }, { x: x1, y: y2 - bracketLen }],
  ];

  ctx.save();
  ctx.lineCap = 'square';
  ctx.lineJoin = 'miter';
  for (const [a, b, c] of corners) {
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.strokeStyle = glowColor;
    ctx.lineWidth = baseStroke + 2.5;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = Math.max(1.8, baseStroke * 0.72);
    ctx.stroke();
  }
  ctx.restore();
}

function drawCardFooter(
  ctx: CanvasRenderingContext2D,
  headline: string,
  subline: string,
  padSide: number,
  padTop: number,
  imgH: number,
  totalW: number,
  footerH: number
): void {
  const titleSize = Math.max(18, Math.round(footerH * 0.28));
  const subSize = Math.max(12, Math.round(footerH * 0.16));
  const brandSize = Math.max(12, Math.round(footerH * 0.16));
  const textYCenter = padTop + imgH + footerH * 0.48;

  ctx.save();
  ctx.fillStyle = '#141416';
  ctx.font = `700 ${titleSize}px "Bricolage Grotesque", system-ui, sans-serif`;
  ctx.textBaseline = 'bottom';
  ctx.fillText(headline, padSide, textYCenter - 2);

  ctx.fillStyle = '#52525B';
  ctx.font = `500 ${subSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.textBaseline = 'top';
  ctx.fillText(subline, padSide, textYCenter + 6);

  ctx.font = `600 ${brandSize}px "JetBrains Mono", monospace`;
  ctx.fillStyle = '#71717A';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText('EYE SPY', totalW - padSide, textYCenter);
  ctx.restore();
}

export function renderPareidoliaCanvas(
  canvas: HTMLCanvasElement,
  image: HTMLImageElement,
  patterns: DetectedPattern[],
  options: RenderOptions,
  selectedPatternId?: string | null,
  sceneSubject?: string
): void {
  const imgW = image.naturalWidth || image.width;
  const imgH = image.naturalHeight || image.height;
  if (!imgW || !imgH) return;

  const visiblePatterns = patterns.filter((p) => p.visible);
  const palette = OUTLINE_COLOR_PALETTE[options.colorKey];

  const padSide = options.includeCardFrame ? Math.round(Math.min(imgW, imgH) * 0.045) : 0;
  const padTop = options.includeCardFrame ? padSide : 0;
  const footerH = options.includeCardFrame ? Math.max(96, Math.round(Math.min(imgW, imgH) * 0.17)) : 0;

  const totalW = imgW + padSide * 2;
  const totalH = imgH + padTop + footerH;

  canvas.width = totalW;
  canvas.height = totalH;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, totalW, totalH);

  if (options.includeCardFrame) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, totalW, totalH);
  }

  ctx.drawImage(image, padSide, padTop, imgW, imgH);

  if (options.spotlightDim > 0 && visiblePatterns.length > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(padSide, padTop, imgW, imgH);

    for (const pattern of visiblePatterns) {
      const rawContour = getContourPoints(pattern);
      if (rawContour.length >= 3) {
        const contourPts = rawContour.map((p) => toCanvasPoint(p, imgW, imgH, padSide, padTop));
        traceSmoothCurve(ctx, contourPts, true);
      }
    }
    ctx.fillStyle = `rgba(12, 12, 16, ${Math.min(0.75, options.spotlightDim / 100)})`;
    ctx.fill('evenodd');
    ctx.restore();
  }

  const baseScale = Math.max(2.2, (Math.min(imgW, imgH) / 260) * options.strokeWidthScale);

  visiblePatterns.forEach((pattern, idx) => {
    const isSelected = selectedPatternId === pattern.id;
    const hasSelection = Boolean(selectedPatternId && visiblePatterns.some((p) => p.id === selectedPatternId));
    const strokeScale = isSelected ? baseScale * 1.18 : baseScale;

    ctx.save();
    if (hasSelection && !isSelected) {
      ctx.globalAlpha = 0.34;
    }

    if (options.style === 'blueprint') {
      drawBlueprintBrackets(
        ctx,
        pattern,
        imgW,
        imgH,
        padSide,
        padTop,
        palette.stroke,
        palette.glow,
        strokeScale
      );
    }

    const rawContour = getContourPoints(pattern);
    if (rawContour.length >= 2) {
      const contourPts = rawContour.map((p) => toCanvasPoint(p, imgW, imgH, padSide, padTop));
      drawStyledPath(ctx, contourPts, true, strokeScale * 1.15, palette.stroke, palette.glow, options.style, true);
    }

    if (pattern.leftEye && pattern.leftEye.length >= 2) {
      const leftEyePts = pattern.leftEye.map((p) => toCanvasPoint(p, imgW, imgH, padSide, padTop));
      drawStyledPath(ctx, leftEyePts, leftEyePts.length >= 4, strokeScale * 0.9, palette.stroke, palette.glow, options.style);
    }

    if (pattern.rightEye && pattern.rightEye.length >= 2) {
      const rightEyePts = pattern.rightEye.map((p) => toCanvasPoint(p, imgW, imgH, padSide, padTop));
      drawStyledPath(ctx, rightEyePts, rightEyePts.length >= 4, strokeScale * 0.9, palette.stroke, palette.glow, options.style);
    }

    if (pattern.nose && pattern.nose.length >= 2) {
      const nosePts = pattern.nose.map((p) => toCanvasPoint(p, imgW, imgH, padSide, padTop));
      drawStyledPath(ctx, nosePts, false, strokeScale * 0.82, palette.stroke, palette.glow, options.style);
    }

    if (pattern.mouth && pattern.mouth.length >= 2) {
      const mouthPts = pattern.mouth.map((p) => toCanvasPoint(p, imgW, imgH, padSide, padTop));
      drawStyledPath(ctx, mouthPts, false, strokeScale * 0.95, palette.stroke, palette.glow, options.style);
    }

    if (pattern.brows) {
      for (const brow of pattern.brows) {
        if (brow.points.length >= 2) {
          const browPts = brow.points.map((p) => toCanvasPoint(p, imgW, imgH, padSide, padTop));
          drawStyledPath(ctx, browPts, false, strokeScale * 0.8, palette.stroke, palette.glow, options.style);
        }
      }
    }

    if (pattern.detailPaths) {
      for (const detail of pattern.detailPaths) {
        if (detail.points && detail.points.length >= 2) {
          const detailPts = detail.points.map((p) => toCanvasPoint(p, imgW, imgH, padSide, padTop));
          drawStyledPath(
            ctx,
            detailPts,
            Boolean(detail.closed && detailPts.length >= 3),
            strokeScale * 0.68,
            palette.stroke,
            palette.glow,
            options.style
          );
        }
      }
    }

    if (options.showLabels) {
      const categoryLabel = PATTERN_CATEGORY_LABELS[pattern.category || 'face'] || 'Pattern';
      const baseText = `${pattern.characterName} · ${categoryLabel}`;
      const labelText = visiblePatterns.length > 1 ? `${idx + 1}. ${baseText}` : baseText;
      const fontSize = Math.max(14, Math.round(Math.min(imgW, imgH) * 0.025));
      ctx.save();
      ctx.font = `600 ${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
      const textW = ctx.measureText(labelText).width;
      const boxPadX = Math.round(fontSize * 0.65);
      const boxH = Math.round(fontSize * 1.65);

      const rawX = padSide + (pattern.boundingBox.xmin / 1000) * imgW;
      const rawY = padTop + (pattern.boundingBox.ymin / 1000) * imgH - boxH - 8;
      const boxX = Math.max(padSide + 8, Math.min(padSide + imgW - textW - boxPadX * 2 - 8, rawX));
      const boxY = rawY < padTop + 8 ? padTop + (pattern.boundingBox.ymax / 1000) * imgH + 8 : rawY;
      const clampedY = Math.min(padTop + imgH - boxH - 8, boxY);

      ctx.fillStyle = 'rgba(20, 20, 22, 0.86)';
      roundRect(ctx, boxX, clampedY, textW + boxPadX * 2, boxH, Math.round(boxH * 0.28));
      ctx.fill();

      ctx.fillStyle = palette.stroke;
      ctx.fillRect(boxX + 6, clampedY + 6, 3, boxH - 12);

      ctx.fillStyle = '#FFFFFF';
      ctx.textBaseline = 'middle';
      ctx.fillText(labelText, boxX + boxPadX + 4, clampedY + boxH / 2);
      ctx.restore();
    }

    ctx.restore();
  });

  if (options.includeCardFrame) {
    const primary = visiblePatterns[0];
    const headline = primary
      ? visiblePatterns.length > 1
        ? `${primary.characterName} + ${visiblePatterns.length - 1} more`
        : primary.characterName
      : sceneSubject || 'Eye Spy Specimen';

    const categoryWord = primary ? PATTERN_CATEGORY_LABELS[primary.category || 'face'] : '';
    const subline = primary
      ? `${categoryWord} · ${primary.expression} · ${sceneSubject || 'Found object'}`
      : 'No pareidolia patterns toggled';

    drawCardFooter(ctx, headline, subline, padSide, padTop, imgH, totalW, footerH);
  }
}

function shiftHexColor(hex: string, delta: number): string | null {
  const match = /^#([0-9a-fA-F]{6})$/.exec(hex.trim());
  if (!match) return null;
  const raw = match[1];
  const r = Math.max(0, Math.min(255, parseInt(raw.slice(0, 2), 16) + delta));
  const g = Math.max(0, Math.min(255, parseInt(raw.slice(2, 4), 16) + delta));
  const b = Math.max(0, Math.min(255, parseInt(raw.slice(4, 6), 16) + delta));
  return `rgb(${r}, ${g}, ${b})`;
}

export function renderVisualizationCanvas(
  canvas: HTMLCanvasElement,
  image: HTMLImageElement,
  visualization: GeneratedVisualization,
  mode: Exclude<RenderViewMode, 'outline'>,
  options: RenderOptions,
  sceneSubject?: string
): void {
  const imgW = image.naturalWidth || image.width;
  const imgH = image.naturalHeight || image.height;
  if (!imgW || !imgH) return;

  const padSide = options.includeCardFrame ? Math.round(Math.min(imgW, imgH) * 0.045) : 0;
  const padTop = options.includeCardFrame ? padSide : 0;
  const footerH = options.includeCardFrame ? Math.max(96, Math.round(Math.min(imgW, imgH) * 0.17)) : 0;

  const totalW = imgW + padSide * 2;
  const totalH = imgH + padTop + footerH;

  canvas.width = totalW;
  canvas.height = totalH;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, totalW, totalH);

  if (options.includeCardFrame) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, totalW, totalH);
  }

  if (mode === 'art-on-photo') {
    ctx.drawImage(image, padSide, padTop, imgW, imgH);
    const subtleScrim = Math.max(0.14, Math.min(0.45, (options.spotlightDim || 20) / 100));
    ctx.fillStyle = `rgba(12, 12, 16, ${subtleScrim})`;
    ctx.fillRect(padSide, padTop, imgW, imgH);
  } else {
    // Standalone generated artwork card background
    const bg = /^#[0-9a-fA-F]{6}$/.test(visualization.backdropColor)
      ? visualization.backdropColor
      : '#F3EFE6';
    ctx.fillStyle = bg;
    ctx.fillRect(padSide, padTop, imgW, imgH);

    // Subtle soft studio spotlight gradient behind artwork
    const grad = ctx.createRadialGradient(
      padSide + imgW / 2,
      padTop + imgH * 0.45,
      Math.min(imgW, imgH) * 0.08,
      padSide + imgW / 2,
      padTop + imgH / 2,
      Math.max(imgW, imgH) * 0.72
    );
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.28)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0.16)');
    ctx.fillStyle = grad;
    ctx.fillRect(padSide, padTop, imgW, imgH);
  }

  const unitScale = Math.max(1, Math.min(imgW, imgH) / 520);

  visualization.layers.forEach((layer, layerIndex) => {
    if (!layer.points || layer.points.length < 2) return;

    const pts = layer.points.map((p) => toCanvasPoint(p, imgW, imgH, padSide, padTop));
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.beginPath();
    traceSmoothCurve(ctx, pts, Boolean(layer.closed && pts.length >= 3));

    const hasFill =
      layer.closed &&
      layer.fillColor &&
      layer.fillColor.toLowerCase() !== 'none' &&
      layer.fillOpacity > 0;

    if (hasFill) {
      const opacity =
        mode === 'art-card'
          ? Math.max(0.82, Math.min(1, layer.fillOpacity + 0.22))
          : Math.max(0.45, Math.min(0.96, layer.fillOpacity));
      ctx.globalAlpha = opacity;

      // Give primary silhouette shapes a soft lift shadow on the photo and sculpted directional shading
      if (mode === 'art-on-photo' && layerIndex < 4 && opacity >= 0.45) {
        ctx.shadowColor = 'rgba(10, 10, 14, 0.34)';
        ctx.shadowBlur = 12 * unitScale;
        ctx.shadowOffsetY = 4 * unitScale;
      }

      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const p of pts) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }

      const lighter = shiftHexColor(layer.fillColor, 18);
      const darker = shiftHexColor(layer.fillColor, -18);
      if (lighter && darker && maxX - minX > 24 && maxY - minY > 24) {
        const fillGrad = ctx.createLinearGradient(minX, minY, maxX, maxY);
        fillGrad.addColorStop(0, lighter);
        fillGrad.addColorStop(0.55, layer.fillColor);
        fillGrad.addColorStop(1, darker);
        ctx.fillStyle = fillGrad;
      } else {
        ctx.fillStyle = layer.fillColor;
      }
      ctx.fill();

      // Clear shadow before stroking
      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
    }

    const hasStroke =
      layer.strokeColor && layer.strokeColor.toLowerCase() !== 'none' && layer.strokeWidth > 0;

    if (hasStroke) {
      ctx.globalAlpha = 1;
      ctx.strokeStyle = layer.strokeColor;
      ctx.lineWidth = Math.max(1.4, layer.strokeWidth * unitScale);
      ctx.stroke();
    }

    ctx.restore();
  });

  if (options.includeCardFrame) {
    const headline = visualization.title || visualization.userPrompt;
    const subline = `Imagined from ${sceneSubject || 'photo'} · "${visualization.userPrompt}"`;
    drawCardFooter(ctx, headline, subline, padSide, padTop, imgH, totalW, footerH);
  }
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export async function exportRenderedDataUrl(
  image: HTMLImageElement,
  patterns: DetectedPattern[],
  options: RenderOptions,
  sceneSubject?: string,
  visualization?: GeneratedVisualization | null,
  viewMode: RenderViewMode = 'outline'
): Promise<string> {
  const offscreen = document.createElement('canvas');
  if (visualization && viewMode !== 'outline') {
    renderVisualizationCanvas(offscreen, image, visualization, viewMode, options, sceneSubject);
  } else {
    renderPareidoliaCanvas(offscreen, image, patterns, options, null, sceneSubject);
  }
  return offscreen.toDataURL('image/png');
}
