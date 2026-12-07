import type { PhotoAsset } from '../types/ledger';

const MAX_LONG_EDGE_PX = 1000;
const JPEG_QUALITY = 0.62;

export async function compressImageFile(file: File): Promise<PhotoAsset> {
  const imageUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read image'));
      el.src = imageUrl;
    });

    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    const longest = Math.max(width, height);
    const scale = longest > MAX_LONG_EDGE_PX ? MAX_LONG_EDGE_PX / longest : 1;

    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas unavailable');
    }
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
    const approxBytes = Math.round((dataUrl.length * 3) / 4);

    return {
      id: `photo_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      dataUrl,
      sizeBytes: approxBytes,
      createdAt: new Date().toISOString(),
    };
  } finally {
    URL.revokeObjectURL(imageUrl);
  }
}

export function formatKb(bytes: number): string {
  const kb = Math.max(1, Math.round(bytes / 1024));
  return `${kb} KB`;
}
