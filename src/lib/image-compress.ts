/**
 * Compresses a user-selected receipt image file down to the smallest legible
 * JPEG data URL (~8 KB–25 KB) suitable for proof-of-payment storage in Oracle CLOB
 * without needing external object storage.
 *
 * Uses `createImageBitmap` (or `FileReader` `data:` URL fallback) instead of
 * `URL.createObjectURL` so it stays compliant with strict `img-src 'self' data:` CSP.
 */
async function decodeImageSource(file: File): Promise<{
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup?: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fall back to FileReader data URL below
    }
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read the selected image file.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not decode the selected image file.'));
    el.src = dataUrl;
  });

  return { source: img, width: img.width, height: img.height };
}

export async function compressReceiptImage(file: File): Promise<{
  dataUrl: string;
  approxBytes: number;
}> {
  const decoded = await decodeImageSource(file);
  try {
    const MAX_DIM = 420;
    const scale = Math.min(1, MAX_DIM / Math.max(decoded.width, decoded.height));
    const width = Math.max(1, Math.round(decoded.width * scale));
    const height = Math.max(1, Math.round(decoded.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser canvas is unavailable for image compression.');
    }

    // White background so transparent PNGs compress cleanly to JPEG
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(decoded.source, 0, 0, width, height);

    // Try progressive low qualities to keep file minimal yet readable
    let dataUrl = canvas.toDataURL('image/jpeg', 0.38);
    if (dataUrl.length > 48_000) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.28);
    }
    if (dataUrl.length > 60_000) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.2);
    }

    const base64Part = dataUrl.split(',')[1] ?? '';
    const approxBytes = Math.round((base64Part.length * 3) / 4);
    return { dataUrl, approxBytes };
  } finally {
    decoded.cleanup?.();
  }
}
