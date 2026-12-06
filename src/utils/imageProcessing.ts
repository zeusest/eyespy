import { SampleSpecimen } from '../types/pareidolia';

export const SAMPLE_SPECIMENS: SampleSpecimen[] = [
  {
    id: 'sample-coffee',
    title: 'Morning Cappuccino',
    subject: 'Espresso foam & crema',
    imageUrl: '/src/assets/images/sample_coffee_face_1796513149707.jpg',
  },
  {
    id: 'sample-car',
    title: 'Street Vintage Sedan',
    subject: 'Headlights & chrome grille',
    imageUrl: '/src/assets/images/sample_car_grille_1796513149759.jpg',
  },
  {
    id: 'sample-tree',
    title: 'Ancient Woodland Oak',
    subject: 'Weathered bark & moss',
    imageUrl: '/src/assets/images/sample_tree_knot_1796513149856.jpg',
  },
];

export async function fileToCompressedDataUrl(file: File, maxDimension = 1600): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    return await imageUrlToCompressedDataUrl(objectUrl, maxDimension);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function imageUrlToCompressedDataUrl(url: string, maxDimension = 1600): Promise<string> {
  const img = await loadHtmlImage(url);
  const { width, height } = fitDimensions(img.naturalWidth || img.width, img.naturalHeight || img.height, maxDimension);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize image canvas.');
  }

  ctx.drawImage(img, 0, 0, width, height);
  return canvas.toDataURL('image/jpeg', 0.9);
}

export function captureVideoFrameToDataUrl(video: HTMLVideoElement, maxDimension = 1600): string {
  const rawW = video.videoWidth || 1280;
  const rawH = video.videoHeight || 960;
  const { width, height } = fitDimensions(rawW, rawH, maxDimension);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not capture camera frame.');
  }

  ctx.drawImage(video, 0, 0, width, height);
  return canvas.toDataURL('image/jpeg', 0.92);
}

export function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image file.'));
    img.src = src;
  });
}

function fitDimensions(w: number, h: number, maxDim: number): { width: number; height: number } {
  if (w <= maxDim && h <= maxDim) {
    return { width: Math.max(1, w), height: Math.max(1, h) };
  }
  const scale = maxDim / Math.max(w, h);
  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale)),
  };
}

export async function dataUrlToFile(dataUrl: string, filename: string): Promise<File> {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  return new File([blob], filename, { type: blob.type || 'image/png' });
}
