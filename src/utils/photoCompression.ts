import type { PhotoAsset } from '../types/ledger';

export const MAX_SOURCE_PHOTO_BYTES = 15 * 1024 * 1024; // 15 MB source limit
export const MAX_SOURCE_DIMENSION_PX = 12_000;
export const MAX_SOURCE_PIXELS = 40_000_000; // ~160 MB uncompressed RGBA cap
export const MAX_LONG_EDGE_PX = 1000;
export const JPEG_QUALITY = 0.62;
export const MAX_COMPRESSED_PHOTO_BYTES = 512 * 1024; // 512 KB target ceiling
export const HARD_PHOTO_OUTPUT_BYTES = 2 * 1024 * 1024; // Matches BACKUP_LIMITS.MAX_SINGLE_PHOTO_BYTES
export const IMAGE_DECODE_TIMEOUT_MS = 15_000;

export const ALLOWED_PHOTO_ACCEPT =
  'image/jpeg,image/png,image/webp,image/gif,image/bmp,image/heic,image/heif,image/avif';

export type SupportedImageFormat =
  | 'image/jpeg'
  | 'image/png'
  | 'image/webp'
  | 'image/gif'
  | 'image/bmp'
  | 'image/avif'
  | 'image/heic';

export type PhotoErrorCode =
  | 'empty_file'
  | 'file_too_large'
  | 'unsupported_type'
  | 'corrupted_image'
  | 'dimensions_too_large'
  | 'output_too_large'
  | 'compression_failed';

export class PhotoProcessingError extends Error {
  readonly code: PhotoErrorCode;

  constructor(code: PhotoErrorCode, message: string) {
    super(message);
    this.name = 'PhotoProcessingError';
    this.code = code;
  }
}

function readAscii(bytes: Uint8Array, start: number, len: number): string {
  if (start < 0 || start + len > bytes.length) return '';
  let out = '';
  for (let i = 0; i < len; i++) {
    out += String.fromCharCode(bytes[start + i]);
  }
  return out;
}

function readUint16BE(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset] << 8) | bytes[offset + 1]) >>> 0;
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0
  );
}

function readUint16LE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] | (bytes[offset + 1] << 8)) >>> 0;
}

function readUint32LE(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  );
}

function readInt32LE(bytes: Uint8Array, offset: number): number {
  return (
    bytes[offset] |
    (bytes[offset + 1] << 8) |
    (bytes[offset + 2] << 16) |
    (bytes[offset + 3] << 24)
  );
}

const ISOBMFF_IMAGE_BRANDS = new Set([
  'avif',
  'avis',
  'heic',
  'heix',
  'hevc',
  'hevx',
  'mif1',
  'msf1',
]);

/**
 * Identifies raster image type strictly from binary magic bytes rather than filename
 * extensions or mutable browser MIME strings. Rejects SVG, HTML, XML, PDF, ZIP, and scripts.
 */
export function detectImageFormatFromBytes(
  bytes: Uint8Array
): SupportedImageFormat | null {
  if (!bytes || bytes.length < 2) return null;

  // JPEG: FF D8 FF
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }

  // GIF: GIF87a / GIF89a
  if (bytes.length >= 6) {
    const gifSig = readAscii(bytes, 0, 6);
    if (gifSig === 'GIF87a' || gifSig === 'GIF89a') {
      return 'image/gif';
    }
  }

  // WebP: RIFF....WEBP
  if (
    bytes.length >= 12 &&
    readAscii(bytes, 0, 4) === 'RIFF' &&
    readAscii(bytes, 8, 4) === 'WEBP'
  ) {
    return 'image/webp';
  }

  // BMP: BM
  if (bytes[0] === 0x42 && bytes[1] === 0x4d && bytes.length >= 14) {
    return 'image/bmp';
  }

  // AVIF / HEIC / HEIF via ISO Base Media File Format `ftyp` box
  if (bytes.length >= 12 && readAscii(bytes, 4, 4) === 'ftyp') {
    const boxSize = Math.min(bytes.length, readUint32BE(bytes, 0) || 16);
    const majorBrand = readAscii(bytes, 8, 4);
    if (majorBrand === 'avif' || majorBrand === 'avis') {
      return 'image/avif';
    }
    if (ISOBMFF_IMAGE_BRANDS.has(majorBrand)) {
      return 'image/heic';
    }
    // Check compatible brands starting at byte 16
    for (let offset = 16; offset + 4 <= boxSize; offset += 4) {
      const brand = readAscii(bytes, offset, 4);
      if (brand === 'avif' || brand === 'avis') {
        return 'image/avif';
      }
      if (ISOBMFF_IMAGE_BRANDS.has(brand)) {
        return 'image/heic';
      }
    }
  }

  return null;
}

function isJpegSofMarker(marker: number): boolean {
  return (
    (marker >= 0xc0 && marker <= 0xc3) ||
    (marker >= 0xc5 && marker <= 0xc7) ||
    (marker >= 0xc9 && marker <= 0xcb) ||
    (marker >= 0xcd && marker <= 0xcf)
  );
}

/**
 * Extracts pixel width/height from image binary headers before full pixel decoding
 * so decompression bombs (e.g. 25,000x25,000 PNG) are blocked before allocating memory.
 */
export function extractImageDimensionsFromBytes(
  bytes: Uint8Array,
  format: SupportedImageFormat
): { width: number; height: number } | null {
  if (format === 'image/png') {
    if (bytes.length < 24) return null;
    if (readAscii(bytes, 12, 4) !== 'IHDR') return null;
    return {
      width: readUint32BE(bytes, 16),
      height: readUint32BE(bytes, 20),
    };
  }

  if (format === 'image/gif') {
    if (bytes.length < 10) return null;
    return {
      width: readUint16LE(bytes, 6),
      height: readUint16LE(bytes, 8),
    };
  }

  if (format === 'image/bmp') {
    if (bytes.length < 26) return null;
    const dibSize = readUint32LE(bytes, 14);
    if (dibSize === 12) {
      return {
        width: readUint16LE(bytes, 18),
        height: readUint16LE(bytes, 20),
      };
    }
    if (dibSize >= 40) {
      return {
        width: readInt32LE(bytes, 18),
        height: Math.abs(readInt32LE(bytes, 22)),
      };
    }
    return null;
  }

  if (format === 'image/webp') {
    if (bytes.length < 30) return null;
    const chunk = readAscii(bytes, 12, 4);
    if (chunk === 'VP8X') {
      const width =
        1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16));
      const height =
        1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16));
      return { width, height };
    }
    if (chunk === 'VP8 ') {
      if ((bytes[20] & 0x01) !== 0) return null;
      if (bytes[23] !== 0x9d || bytes[24] !== 0x01 || bytes[25] !== 0x2a) {
        return null;
      }
      return {
        width: (bytes[26] | (bytes[27] << 8)) & 0x3fff,
        height: (bytes[28] | (bytes[29] << 8)) & 0x3fff,
      };
    }
    if (chunk === 'VP8L') {
      if (bytes[20] !== 0x2f) return null;
      const b0 = bytes[21];
      const b1 = bytes[22];
      const b2 = bytes[23];
      const b3 = bytes[24];
      const width = 1 + (b0 | ((b1 & 0x3f) << 8));
      const height =
        1 + (((b1 & 0xc0) >> 6) | (b2 << 2) | ((b3 & 0x0f) << 10));
      return { width, height };
    }
    return null;
  }

  if (format === 'image/jpeg') {
    let offset = 2; // Skip SOI FF D8
    while (offset + 1 < bytes.length) {
      if (bytes[offset] !== 0xff) {
        offset++;
        continue;
      }
      while (offset < bytes.length && bytes[offset] === 0xff) {
        offset++;
      }
      if (offset >= bytes.length) break;
      const marker = bytes[offset++];
      if (
        marker === 0x00 ||
        marker === 0x01 ||
        marker === 0xd8 ||
        (marker >= 0xd0 && marker <= 0xd7)
      ) {
        continue;
      }
      if (marker === 0xd9 || marker === 0xda) {
        // EOI or SOS reached without finding SOF in inspected slice
        break;
      }
      if (offset + 2 > bytes.length) break;
      const segLen = readUint16BE(bytes, offset);
      if (segLen < 2 || offset + segLen > bytes.length) {
        break;
      }
      if (isJpegSofMarker(marker)) {
        if (segLen < 7 || offset + 7 > bytes.length) return null;
        return {
          height: readUint16BE(bytes, offset + 3),
          width: readUint16BE(bytes, offset + 5),
        };
      }
      offset += segLen;
    }
    return null;
  }

  return null;
}

export function validateImageDimensions(width: number, height: number): void {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    throw new PhotoProcessingError(
      'corrupted_image',
      'Image has invalid or zero dimensions.'
    );
  }
  if (width > MAX_SOURCE_DIMENSION_PX || height > MAX_SOURCE_DIMENSION_PX) {
    throw new PhotoProcessingError(
      'dimensions_too_large',
      `Image dimensions (${width}x${height}) exceed maximum allowed ${MAX_SOURCE_DIMENSION_PX}px.`
    );
  }
  if (width * height > MAX_SOURCE_PIXELS) {
    throw new PhotoProcessingError(
      'dimensions_too_large',
      `Image pixel count (${width}x${height}) exceeds maximum safe memory limit (${MAX_SOURCE_PIXELS} pixels).`
    );
  }
}

export function validateSourcePhotoBytes(
  bytes: Uint8Array,
  declaredMimeType?: string,
  declaredByteSize?: number
): {
  format: SupportedImageFormat;
  headerDimensions: { width: number; height: number } | null;
} {
  const effectiveSize =
    typeof declaredByteSize === 'number' && Number.isFinite(declaredByteSize)
      ? declaredByteSize
      : bytes.byteLength;

  if (effectiveSize <= 0 || bytes.byteLength <= 0) {
    throw new PhotoProcessingError(
      'empty_file',
      'The selected file is empty.'
    );
  }
  if (effectiveSize > MAX_SOURCE_PHOTO_BYTES || bytes.byteLength > MAX_SOURCE_PHOTO_BYTES) {
    throw new PhotoProcessingError(
      'file_too_large',
      `Photo exceeds maximum source size of ${Math.round(
        MAX_SOURCE_PHOTO_BYTES / (1024 * 1024)
      )} MB.`
    );
  }

  const normalizedMime = (declaredMimeType || '').trim().toLowerCase();
  if (normalizedMime === 'image/svg+xml') {
    throw new PhotoProcessingError(
      'unsupported_type',
      'SVG files are not supported for security reasons. Please upload a raster photo.'
    );
  }
  if (normalizedMime && !normalizedMime.startsWith('image/')) {
    throw new PhotoProcessingError(
      'unsupported_type',
      `Unsupported file type "${normalizedMime}". Please choose a photo file.`
    );
  }

  const format = detectImageFormatFromBytes(bytes);
  if (!format) {
    throw new PhotoProcessingError(
      'unsupported_type',
      'File content is not a supported raster image (JPEG, PNG, WebP, GIF, BMP, HEIC, or AVIF).'
    );
  }

  const headerDimensions = extractImageDimensionsFromBytes(bytes, format);
  if (headerDimensions) {
    validateImageDimensions(headerDimensions.width, headerDimensions.height);
  }

  return { format, headerDimensions };
}

export function calculateScaledDimensions(
  width: number,
  height: number,
  maxLongEdge = MAX_LONG_EDGE_PX
): { width: number; height: number } {
  validateImageDimensions(width, height);
  const longest = Math.max(width, height);
  const scale = longest > maxLongEdge ? maxLongEdge / longest : 1;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return 0;
  const body = dataUrl.slice(commaIdx + 1);
  if (body.length === 0) return 0;
  let padding = 0;
  if (body.endsWith('==')) padding = 2;
  else if (body.endsWith('=')) padding = 1;
  return Math.max(0, Math.floor((body.length * 3) / 4) - padding);
}

export interface ImageRasterizerInput {
  file: Blob;
  format: SupportedImageFormat;
  targetWidth: number;
  targetHeight: number;
  quality: number;
}

export interface DecodedRasterInfo {
  width: number;
  height: number;
  renderToJpegDataUrl: (
    targetWidth: number,
    targetHeight: number,
    quality: number
  ) => string;
  dispose: () => void;
}

export interface CompressImageOptions {
  decodeTimeoutMs?: number;
  decodeImage?: (
    file: Blob,
    format: SupportedImageFormat
  ) => Promise<DecodedRasterInfo>;
}

async function defaultBrowserDecodeImage(
  file: Blob,
  decodeTimeoutMs: number
): Promise<DecodedRasterInfo> {
  if (
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function' ||
    typeof Image === 'undefined' ||
    typeof document === 'undefined'
  ) {
    throw new PhotoProcessingError(
      'compression_failed',
      'Image decoding APIs are unavailable in this environment.'
    );
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        el.onload = null;
        el.onerror = null;
        el.src = '';
        reject(
          new PhotoProcessingError(
            'corrupted_image',
            'Timed out while reading image file.'
          )
        );
      }, decodeTimeoutMs);

      el.onload = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(el);
      };
      el.onerror = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(
          new PhotoProcessingError(
            'corrupted_image',
            'Could not decode image data.'
          )
        );
      };
      el.src = objectUrl;
    });

    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    validateImageDimensions(width, height);

    return {
      width,
      height,
      renderToJpegDataUrl: (targetW, targetH, quality) => {
        const canvas = document.createElement('canvas');
        try {
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            throw new PhotoProcessingError(
              'compression_failed',
              '2D canvas context unavailable.'
            );
          }
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, targetW, targetH);
          ctx.drawImage(img, 0, 0, targetW, targetH);
          return canvas.toDataURL('image/jpeg', quality);
        } finally {
          // Immediately release backing bitmap memory
          canvas.width = 0;
          canvas.height = 0;
        }
      },
      dispose: () => {
        img.src = '';
        URL.revokeObjectURL(objectUrl);
      },
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

export async function compressImageFile(
  file: Blob,
  options?: CompressImageOptions
): Promise<PhotoAsset> {
  if (!file || typeof file.size !== 'number') {
    throw new PhotoProcessingError(
      'empty_file',
      'No readable image file was provided.'
    );
  }
  if (file.size <= 0) {
    throw new PhotoProcessingError(
      'empty_file',
      'The selected photo file is empty.'
    );
  }
  if (file.size > MAX_SOURCE_PHOTO_BYTES) {
    throw new PhotoProcessingError(
      'file_too_large',
      `Photo file (${formatKb(file.size)}) exceeds maximum allowed size of ${Math.round(
        MAX_SOURCE_PHOTO_BYTES / (1024 * 1024)
      )} MB.`
    );
  }

  // Inspect up to 512 KB of binary header BEFORE decoding pixels into memory
  const headerSliceSize = Math.min(file.size, 512 * 1024);
  const headerBuffer = await file.slice(0, headerSliceSize).arrayBuffer();
  const headerBytes = new Uint8Array(headerBuffer);
  const { format } = validateSourcePhotoBytes(
    headerBytes,
    file.type,
    file.size
  );

  const timeoutMs = options?.decodeTimeoutMs ?? IMAGE_DECODE_TIMEOUT_MS;
  const decoded = options?.decodeImage
    ? await options.decodeImage(file, format)
    : await defaultBrowserDecodeImage(file, timeoutMs);

  try {
    validateImageDimensions(decoded.width, decoded.height);

    const attempts: Array<{ maxEdge: number; quality: number }> = [
      { maxEdge: MAX_LONG_EDGE_PX, quality: JPEG_QUALITY },
      { maxEdge: MAX_LONG_EDGE_PX, quality: 0.5 },
      { maxEdge: MAX_LONG_EDGE_PX, quality: 0.4 },
      { maxEdge: 800, quality: 0.45 },
      { maxEdge: 640, quality: 0.4 },
    ];

    let chosenDataUrl = '';
    let chosenBytes = 0;

    for (const attempt of attempts) {
      const { width: targetW, height: targetH } = calculateScaledDimensions(
        decoded.width,
        decoded.height,
        attempt.maxEdge
      );
      const candidateUrl = decoded.renderToJpegDataUrl(
        targetW,
        targetH,
        attempt.quality
      );
      if (
        typeof candidateUrl !== 'string' ||
        !candidateUrl.startsWith('data:image/jpeg;base64,')
      ) {
        throw new PhotoProcessingError(
          'compression_failed',
          'Browser failed to encode compressed JPEG output.'
        );
      }
      const byteSize = estimateDataUrlBytes(candidateUrl);
      if (byteSize <= 0) {
        throw new PhotoProcessingError(
          'corrupted_image',
          'Encoded photo output is empty.'
        );
      }
      chosenDataUrl = candidateUrl;
      chosenBytes = byteSize;
      if (byteSize <= MAX_COMPRESSED_PHOTO_BYTES) {
        break;
      }
    }

    if (chosenBytes > HARD_PHOTO_OUTPUT_BYTES) {
      throw new PhotoProcessingError(
        'output_too_large',
        'Compressed photo still exceeds maximum storage limit.'
      );
    }

    return {
      id: `photo_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      dataUrl: chosenDataUrl,
      sizeBytes: chosenBytes,
      createdAt: new Date().toISOString(),
    };
  } catch (err) {
    if (err instanceof PhotoProcessingError) {
      throw err;
    }
    throw new PhotoProcessingError(
      'corrupted_image',
      err instanceof Error ? err.message : 'Could not process image.'
    );
  } finally {
    decoded.dispose();
  }
}

export function formatKb(bytes: number): string {
  const kb = Math.max(1, Math.round(bytes / 1024));
  return `${kb} KB`;
}
