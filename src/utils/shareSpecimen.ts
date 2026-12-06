import { dataUrlToFile } from './imageProcessing';

function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'specimen'
  );
}

export function downloadDataUrl(dataUrl: string, title: string): void {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = `eye-spy-${slugify(title)}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export interface ShareOutcome {
  method: 'native-share' | 'clipboard' | 'download-fallback';
  message: string;
}

export async function shareSpecimenImage(
  dataUrl: string,
  title: string,
  caption: string
): Promise<ShareOutcome> {
  const filename = `eye-spy-${slugify(title)}.png`;
  const shareText = caption ? `${title} — ${caption} (Spotted with Eye Spy)` : `${title} — Spotted with Eye Spy`;

  try {
    const file = await dataUrlToFile(dataUrl, filename);

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      const canShareFiles =
        typeof navigator.canShare === 'function' ? navigator.canShare({ files: [file] }) : false;

      if (canShareFiles) {
        await navigator.share({
          title: `Eye Spy: ${title}`,
          text: shareText,
          files: [file],
        });
        return {
          method: 'native-share',
          message: 'Shared with friends.',
        };
      }
    }

    if (
      typeof navigator !== 'undefined' &&
      navigator.clipboard &&
      typeof navigator.clipboard.write === 'function' &&
      typeof ClipboardItem !== 'undefined'
    ) {
      const res = await fetch(dataUrl);
      const blob = await res.blob();
      await navigator.clipboard.write([
        new ClipboardItem({
          [blob.type || 'image/png']: blob,
        }),
      ]);
      return {
        method: 'clipboard',
        message: 'Image copied to clipboard — paste in any chat to share.',
      };
    }
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return {
        method: 'native-share',
        message: 'Share cancelled.',
      };
    }
  }

  downloadDataUrl(dataUrl, title);
  return {
    method: 'download-fallback',
    message: 'Image downloaded to your device so you can send it to friends.',
  };
}
