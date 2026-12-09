import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from 'bun:test';
import {
  ensureBrowserStorageShims,
  rawTables,
  resetBrowserStorageShims,
  setInjectedTxFailure,
} from './helpers/browserShims';

ensureBrowserStorageShims();

import {
  buildBackupPayload,
  commitInitialEncryptionSetup,
  completeBuildingSetupAtomic,
  DEFAULT_PUBLIC_SETTINGS,
  getAllFromStore,
  isStorageQuotaError,
  loadAllAppData,
  putInStore,
  restoreFromBackupPayload,
  StorageQuotaError,
} from '../src/db/indexedDb';
import {
  formatBackupValidationError,
  formatPhotoError,
} from '../src/i18n/translations';
import type { FullBackupPayload, PhotoAsset } from '../src/types/ledger';
import {
  BACKUP_LIMITS,
  BackupValidationError,
  validateBackupPayload,
} from '../src/utils/backupValidation';
import {
  calculateScaledDimensions,
  compressImageFile,
  detectImageFormatFromBytes,
  extractImageDimensionsFromBytes,
  HARD_PHOTO_OUTPUT_BYTES,
  MAX_COMPRESSED_PHOTO_BYTES,
  MAX_SOURCE_DIMENSION_PX,
  MAX_SOURCE_PHOTO_BYTES,
  PhotoProcessingError,
  validateSourcePhotoBytes,
} from '../src/utils/photoCompression';
import {
  clearActiveEncryptionKey,
  clearPinLockoutState,
  decryptBackupPayload,
  encryptBackupPayload,
  initializeEncryptionWithSecret,
  isEncryptedRecordEnvelope,
} from '../src/utils/security';

function makePngHeader(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(32);
  // PNG signature
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  // IHDR length = 13
  bytes.set([0x00, 0x00, 0x00, 0x0d], 8);
  // IHDR chunk name
  bytes.set([0x49, 0x48, 0x44, 0x52], 12);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width, false);
  view.setUint32(20, height, false);
  bytes[24] = 8; // bit depth
  bytes[25] = 2; // RGB
  return bytes;
}

function makeJpegHeader(width: number, height: number): Uint8Array {
  return new Uint8Array([
    0xff, 0xd8, // SOI
    0xff, 0xe0, 0x00, 0x10, // APP0 length 16
    0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
    0xff, 0xc0, 0x00, 0x11, // SOF0 length 17
    0x08, // precision
    (height >> 8) & 0xff,
    height & 0xff,
    (width >> 8) & 0xff,
    width & 0xff,
    0x03,
    0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01,
    0xff, 0xd9, // EOI
  ]);
}

function makeWebpVp8xHeader(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(32);
  bytes.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
  bytes.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
  bytes.set([0x56, 0x50, 0x38, 0x58], 12); // VP8X
  const wMinus1 = width - 1;
  const hMinus1 = height - 1;
  bytes[24] = wMinus1 & 0xff;
  bytes[25] = (wMinus1 >> 8) & 0xff;
  bytes[26] = (wMinus1 >> 16) & 0xff;
  bytes[27] = hMinus1 & 0xff;
  bytes[28] = (hMinus1 >> 8) & 0xff;
  bytes[29] = (hMinus1 >> 16) & 0xff;
  return bytes;
}

function makeGifHeader(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(16);
  bytes.set([0x47, 0x49, 0x46, 0x38, 0x39, 0x61], 0); // GIF89a
  bytes[6] = width & 0xff;
  bytes[7] = (width >> 8) & 0xff;
  bytes[8] = height & 0xff;
  bytes[9] = (height >> 8) & 0xff;
  return bytes;
}

async function seedUnlockedDatabase() {
  const { pinHash, encryptionMeta } = await initializeEncryptionWithSecret(
    '2468',
    'pin4'
  );
  await commitInitialEncryptionSetup({
    ...DEFAULT_PUBLIC_SETTINGS,
    pinHash,
    encryptionMeta,
  });
  const initialSettings = (await loadAllAppData()).settings;
  await completeBuildingSetupAtomic({
    property: {
      id: 'prop_main',
      name: 'Bakul Villa',
      address: 'Uttara, Dhaka',
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    units: [
      {
        id: 'unit_1',
        propertyId: 'prop_main',
        name: '1A',
        sortOrder: 0,
        isHidden: false,
      },
    ],
    nextSettings: {
      ...initialSettings,
      setupCompleted: true,
      activePropertyId: 'prop_main',
    },
  });
}

describe('Amar Bari Photo Upload, Compression, Quota & Storage Security Suite', () => {
  beforeAll(() => {
    ensureBrowserStorageShims();
  });

  beforeEach(() => {
    resetBrowserStorageShims();
    clearActiveEncryptionKey();
    clearPinLockoutState();
  });

  afterEach(() => {
    setInjectedTxFailure(null);
  });

  test('1. Validates image types via binary magic bytes rather than filename or MIME string', () => {
    expect(detectImageFormatFromBytes(makeJpegHeader(800, 600))).toBe('image/jpeg');
    expect(detectImageFormatFromBytes(makePngHeader(800, 600))).toBe('image/png');
    expect(detectImageFormatFromBytes(makeWebpVp8xHeader(800, 600))).toBe(
      'image/webp'
    );
    expect(detectImageFormatFromBytes(makeGifHeader(320, 240))).toBe('image/gif');

    // BM signature + 14+ bytes
    const bmp = new Uint8Array(26);
    bmp[0] = 0x42;
    bmp[1] = 0x4d;
    bmp[14] = 40;
    bmp[18] = 100;
    bmp[22] = 100;
    expect(detectImageFormatFromBytes(bmp)).toBe('image/bmp');

    // AVIF / HEIC ftyp box
    const heic = new Uint8Array([
      0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63,
      0x00, 0x00, 0x00, 0x00,
    ]);
    expect(detectImageFormatFromBytes(heic)).toBe('image/heic');

    // Reject SVG, HTML, PDF, plain text even if renamed .jpg or declared image/jpeg
    const svgBytes = new TextEncoder().encode(
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'
    );
    const htmlBytes = new TextEncoder().encode('<!doctype html><script>x</script>');
    const pdfBytes = new TextEncoder().encode('%PDF-1.7\n...');
    expect(detectImageFormatFromBytes(svgBytes)).toBeNull();
    expect(detectImageFormatFromBytes(htmlBytes)).toBeNull();
    expect(detectImageFormatFromBytes(pdfBytes)).toBeNull();

    expect(() =>
      validateSourcePhotoBytes(svgBytes, 'image/jpeg', svgBytes.byteLength)
    ).toThrow(PhotoProcessingError);

    try {
      validateSourcePhotoBytes(svgBytes, 'image/jpeg', svgBytes.byteLength);
      expect.unreachable('Expected spoofed JPEG SVG payload to fail');
    } catch (err) {
      expect((err as PhotoProcessingError).code).toBe('unsupported_type');
    }

    // Also reject valid raster bytes if explicitly declared image/svg+xml
    const realJpg = makeJpegHeader(640, 480);
    try {
      validateSourcePhotoBytes(realJpg, 'image/svg+xml', realJpg.byteLength);
      expect.unreachable('Expected image/svg+xml MIME to fail');
    } catch (err) {
      expect((err as PhotoProcessingError).code).toBe('unsupported_type');
    }
  });

  test('2. Rejects empty files and oversized source files (> 15 MB) before decoding', async () => {
    const emptyFile = new Blob([], { type: 'image/jpeg' });
    await expect(compressImageFile(emptyFile)).rejects.toMatchObject({
      name: 'PhotoProcessingError',
      code: 'empty_file',
    });

    // Synthetic large Blob sized > MAX_SOURCE_PHOTO_BYTES
    const oversizedBlob = new Blob([
      makeJpegHeader(1000, 1000),
      new Uint8Array(MAX_SOURCE_PHOTO_BYTES + 1024),
    ]);
    await expect(compressImageFile(oversizedBlob)).rejects.toMatchObject({
      name: 'PhotoProcessingError',
      code: 'file_too_large',
    });
  });

  test('3. Blocks decompression bombs and zero-dimension headers prior to browser decode', async () => {
    // 25,000 x 25,000 PNG (> MAX_SOURCE_DIMENSION_PX and > MAX_SOURCE_PIXELS)
    const pngBomb = makePngHeader(25_000, 25_000);
    expect(extractImageDimensionsFromBytes(pngBomb, 'image/png')).toEqual({
      width: 25_000,
      height: 25_000,
    });

    let decodeCalled = false;
    await expect(
      compressImageFile(new Blob([pngBomb]), {
        decodeImage: async () => {
          decodeCalled = true;
          throw new Error('Should never reach decoder');
        },
      })
    ).rejects.toMatchObject({
      name: 'PhotoProcessingError',
      code: 'dimensions_too_large',
    });
    expect(decodeCalled).toBe(false);

    // 10,000 x 6,000 JPEG (within single axis 12k, exceeds 40M pixel memory limit)
    const jpegPixelBomb = makeJpegHeader(10_000, 6_000);
    await expect(
      compressImageFile(new Blob([jpegPixelBomb]), {
        decodeImage: async () => {
          decodeCalled = true;
          throw new Error('Should never reach decoder');
        },
      })
    ).rejects.toMatchObject({
      name: 'PhotoProcessingError',
      code: 'dimensions_too_large',
    });
    expect(decodeCalled).toBe(false);

    // 0 x 500 WebP rejected as corrupted before decode
    const zeroDimWebp = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x10, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
      0x56, 0x50, 0x38, 0x20, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x9d,
      0x01, 0x2a, 0x00, 0x00, 0xf4, 0x01,
    ]);
    await expect(
      compressImageFile(new Blob([zeroDimWebp]))
    ).rejects.toMatchObject({
      name: 'PhotoProcessingError',
      code: 'corrupted_image',
    });

    // Edge boundary check: MAX_SOURCE_DIMENSION_PX + 1 fails
    expect(() =>
      calculateScaledDimensions(MAX_SOURCE_DIMENSION_PX + 1, 100)
    ).toThrow(PhotoProcessingError);
  });

  test('4. Compresses valid photos preserving aspect ratio, adapts quality if > 512 KB, and caps oversized output', async () => {
    const validPng = makePngHeader(3000, 1500);
    const smallJpegB64 = Buffer.from(makeJpegHeader(1000, 500)).toString(
      'base64'
    );
    const largePayloadB64 = 'A'.repeat(900_000); // ~675 KB decoded (> 512 KB)

    let disposed = false;
    const recordedCalls: Array<{ w: number; h: number; q: number }> = [];

    // Case A: First quality (0.62) fits comfortably under 512 KB
    const normalAsset = await compressImageFile(new Blob([validPng]), {
      decodeImage: async () => ({
        width: 3000,
        height: 1500,
        renderToJpegDataUrl: (w, h, q) => {
          recordedCalls.push({ w, h, q });
          return `data:image/jpeg;base64,${smallJpegB64}`;
        },
        dispose: () => {
          disposed = true;
        },
      }),
    });

    expect(disposed).toBe(true);
    expect(recordedCalls).toEqual([{ w: 1000, h: 500, q: 0.62 }]);
    expect(normalAsset.dataUrl).toBe(`data:image/jpeg;base64,${smallJpegB64}`);
    expect(normalAsset.sizeBytes).toBeGreaterThan(0);

    // Case B: Initial output > 512 KB triggers quality step-down until compact
    const adaptiveQualities: number[] = [];
    const adaptiveAsset = await compressImageFile(new Blob([validPng]), {
      decodeImage: async () => ({
        width: 2000,
        height: 2000,
        renderToJpegDataUrl: (_w, _h, q) => {
          adaptiveQualities.push(q);
          return q <= 0.5
            ? `data:image/jpeg;base64,${smallJpegB64}`
            : `data:image/jpeg;base64,${largePayloadB64}`;
        },
        dispose: () => {},
      }),
    });
    expect(adaptiveQualities).toEqual([0.62, 0.5]);
    expect(adaptiveAsset.sizeBytes).toBeLessThanOrEqual(
      MAX_COMPRESSED_PHOTO_BYTES
    );

    // Case C: Output still > HARD_PHOTO_OUTPUT_BYTES (2 MB) after all fallbacks is rejected
    const hugeOutB64 = 'A'.repeat(3_000_000); // ~2.25 MB
    await expect(
      compressImageFile(new Blob([validPng]), {
        decodeImage: async () => ({
          width: 1200,
          height: 1200,
          renderToJpegDataUrl: () => `data:image/jpeg;base64,${hugeOutB64}`,
          dispose: () => {},
        }),
      })
    ).rejects.toMatchObject({
      name: 'PhotoProcessingError',
      code: 'output_too_large',
    });
  });

  test('5. Handles corrupted image decode failure without modifying or corrupting existing stored records', async () => {
    await seedUnlockedDatabase();

    const existingPhoto: PhotoAsset = {
      id: 'photo_existing_1',
      dataUrl: `data:image/jpeg;base64,${Buffer.from(
        makeJpegHeader(600, 400)
      ).toString('base64')}`,
      sizeBytes: 2048,
      createdAt: '2026-12-01T00:00:00.000Z',
    };
    await putInStore('photos', existingPhoto);

    let disposeCalled = false;
    const corruptedJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0x00, 0xde, 0xad]);
    await expect(
      compressImageFile(new Blob([corruptedJpeg]), {
        decodeImage: async () => {
          throw new PhotoProcessingError(
            'corrupted_image',
            'Corrupted JPEG bitstream'
          );
        },
      })
    ).rejects.toMatchObject({ code: 'corrupted_image' });

    // Also test failure during rasterization calls dispose() cleanly
    await expect(
      compressImageFile(new Blob([makePngHeader(400, 400)]), {
        decodeImage: async () => ({
          width: 400,
          height: 400,
          renderToJpegDataUrl: () => {
            throw new Error('Canvas failed');
          },
          dispose: () => {
            disposeCalled = true;
          },
        }),
      })
    ).rejects.toBeInstanceOf(PhotoProcessingError);
    expect(disposeCalled).toBe(true);

    // Existing photo in encrypted DB remains completely intact
    const storedPhotos = await getAllFromStore<PhotoAsset>('photos');
    expect(storedPhotos.length).toBe(1);
    expect(storedPhotos[0]).toEqual(existingPhoto);
  });

  test('6. Enforces encrypted photo storage, rejects invalid/SVG PhotoAssets, and translates QuotaExceededError clearly', async () => {
    await seedUnlockedDatabase();

    // Reject SVG dataUrl even if passed directly to putInStore
    await expect(
      putInStore('photos', {
        id: 'bad_svg',
        dataUrl: 'data:image/svg+xml;base64,PHN2Zy8+',
        sizeBytes: 120,
        createdAt: '2026-12-01T00:00:00.000Z',
      } as PhotoAsset)
    ).rejects.toMatchObject({
      name: 'PhotoProcessingError',
      code: 'unsupported_type',
    });

    // Reject > 2 MB PhotoAsset before encryption
    await expect(
      putInStore('photos', {
        id: 'huge_photo',
        dataUrl: `data:image/jpeg;base64,${'A'.repeat(3_000_000)}`,
        sizeBytes: HARD_PHOTO_OUTPUT_BYTES + 100,
        createdAt: '2026-12-01T00:00:00.000Z',
      })
    ).rejects.toMatchObject({
      name: 'PhotoProcessingError',
      code: 'output_too_large',
    });

    // Save valid compressed photo & verify encrypted envelope in IndexedDB
    const validPhoto: PhotoAsset = {
      id: 'photo_valid_enc',
      dataUrl: `data:image/jpeg;base64,${Buffer.from(
        makeJpegHeader(800, 600)
      ).toString('base64')}`,
      sizeBytes: 18_432,
      createdAt: '2026-12-02T00:00:00.000Z',
    };
    await putInStore('photos', validPhoto);

    const rawRow = rawTables.get('photos')?.get('photo_valid_enc');
    expect(isEncryptedRecordEnvelope(rawRow)).toBe(true);
    expect(JSON.stringify(rawRow)).not.toContain('data:image/jpeg');

    // Inject DOM QuotaExceededError during single photo put
    const quotaErr = new Error('The quota has been exceeded.');
    quotaErr.name = 'QuotaExceededError';
    setInjectedTxFailure((store) => (store === 'photos' ? quotaErr : null));

    try {
      await putInStore('photos', {
        ...validPhoto,
        id: 'photo_quota_fail',
      });
      expect.unreachable('Expected StorageQuotaError');
    } catch (err) {
      expect(err).toBeInstanceOf(StorageQuotaError);
      expect(isStorageQuotaError(err)).toBe(true);
      expect(formatPhotoError(err, 'en')).toContain('storage is full');
      expect(formatPhotoError(err, 'bn')).toContain('স্টোরেজ পূর্ণ');
    }

    setInjectedTxFailure(null);

    // Existing valid photo still intact and unaffected
    const afterQuotaFail = await getAllFromStore<PhotoAsset>('photos');
    expect(afterQuotaFail.length).toBe(1);
    expect(afterQuotaFail[0]?.id).toBe('photo_valid_enc');
  });

  test('7. Backup & restore preserve encrypted photo data, reject 0-byte/oversized photo backups, and survive quota failure atomically', async () => {
    await seedUnlockedDatabase();

    const validPhoto: PhotoAsset = {
      id: 'ph_backup_1',
      dataUrl: `data:image/jpeg;base64,${Buffer.from(
        makeJpegHeader(900, 600)
      ).toString('base64')}`,
      sizeBytes: 24_000,
      createdAt: '2026-12-03T00:00:00.000Z',
    };
    await putInStore('photos', validPhoto);
    await putInStore('tenants', {
      id: 'ten_1',
      name: 'Nusrat Jahan',
      nidNumber: '1992123456789',
      phone: '01700001122',
      permanentAddress: 'Sylhet',
      photoId: 'ph_backup_1',
    });

    const payload = await buildBackupPayload({ includePhotos: true });
    expect(payload.includesPhotos).toBe(true);
    expect(payload.photos).toEqual([validPhoto]);

    // Round-trip through AES-256-GCM encrypted backup envelope
    const encrypted = await encryptBackupPayload(payload, 'BackupStrong#2026');
    expect(JSON.stringify(encrypted)).not.toContain('ph_backup_1');
    const decrypted = await decryptBackupPayload(encrypted, 'BackupStrong#2026');
    expect(decrypted.photos).toEqual([validPhoto]);

    // Reject empty 0-byte photo payload in backup validation
    try {
      validateBackupPayload({
        ...payload,
        photos: [
          {
            ...validPhoto,
            dataUrl: 'data:image/jpeg;base64,==',
          },
        ],
      });
      expect.unreachable('Expected empty photo payload to fail');
    } catch (err) {
      expect(err).toBeInstanceOf(BackupValidationError);
      expect((err as BackupValidationError).code).toBe('invalid_photo');
    }

    // Reject cumulative photo bytes > MAX_BACKUP_FILE_BYTES (even if each single photo <= 2 MB)
    const nearLimitB64 = 'A'.repeat(2_000_000); // ~1.5 MB each
    const manyPhotos: PhotoAsset[] = Array.from({ length: 18 }, (_, i) => ({
      id: `ph_big_${i}`,
      dataUrl: `data:image/jpeg;base64,${nearLimitB64}`,
      sizeBytes: 1_500_000,
      createdAt: '2026-12-03T00:00:00.000Z',
    }));
    expect(BACKUP_LIMITS.MAX_BACKUP_FILE_BYTES).toBe(25 * 1024 * 1024);
    try {
      validateBackupPayload({
        ...payload,
        photos: manyPhotos,
      });
      expect.unreachable('Expected combined photo bytes > 25 MB to fail');
    } catch (err) {
      expect(err).toBeInstanceOf(BackupValidationError);
      expect((err as BackupValidationError).code).toBe('file_too_large');
    }

    // Simulate QuotaExceededError during restore: prior DB state MUST remain intact
    const quotaErr = new Error('QuotaExceededError');
    quotaErr.name = 'NS_ERROR_DOM_QUOTA_REACHED';
    setInjectedTxFailure((store) => (store === 'photos' ? quotaErr : null));

    const modifiedBackup: FullBackupPayload = {
      ...decrypted,
      properties: [
        {
          ...decrypted.properties[0],
          name: 'Replaced Building Name',
        },
      ],
    };

    try {
      await restoreFromBackupPayload(modifiedBackup, true);
      expect.unreachable('Expected StorageQuotaError during restore');
    } catch (err) {
      expect(err).toBeInstanceOf(StorageQuotaError);
      expect(formatBackupValidationError(err, 'en', 'restoreFailedError')).toContain(
        'Device storage is full'
      );
    }

    setInjectedTxFailure(null);
    const preserved = await loadAllAppData();
    expect(preserved.properties[0]?.name).toBe('Bakul Villa');
    expect(preserved.photos[0]?.id).toBe('ph_backup_1');
  });
});
