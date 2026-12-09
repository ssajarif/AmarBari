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
  resetBrowserStorageShims,
} from './helpers/browserShims';

ensureBrowserStorageShims();

import {
  buildBackupPayload,
  commitInitialEncryptionSetup,
  completeBuildingSetupAtomic,
  createSnapshot,
  CURRENT_BACKUP_VERSION,
  DEFAULT_PUBLIC_SETTINGS,
  inspectBackupPayload,
  loadAllAppData,
  loadPublicSettings,
  putInStore,
  restoreFromBackupPayload,
} from '../src/db/indexedDb';
import {
  deleteDriveBackup,
  downloadDriveBackup,
  DriveApiError,
  DriveAuthExpiredError,
  listDriveBackups,
  uploadDriveBackup,
} from '../src/services/googleDriveBackup';
import type {
  FullBackupPayload,
  Lease,
  Payment,
  PhotoAsset,
  Property,
  Tenant,
  Unit,
} from '../src/types/ledger';
import {
  clearActiveEncryptionKey,
  clearPinLockoutState,
  decryptBackupPayload,
  encryptBackupPayload,
  initializeEncryptionWithSecret,
  isEncryptedBackupEnvelope,
} from '../src/utils/security';

const originalFetch = globalThis.fetch;

async function seedSampleEncryptedDevice(withSecondPhoto = false): Promise<void> {
  const { pinHash, encryptionMeta } = await initializeEncryptionWithSecret(
    '4829',
    'pin4'
  );
  await commitInitialEncryptionSetup({
    ...DEFAULT_PUBLIC_SETTINGS,
    pinHash,
    encryptionMeta,
  });

  const prop: Property = {
    id: 'prop_1',
    name: 'Padma Bhaban',
    address: 'Banani, Dhaka',
    createdAt: '2026-01-01T00:00:00.000Z',
  };
  const unit: Unit = {
    id: 'unit_1',
    propertyId: 'prop_1',
    name: 'A1',
    sortOrder: 0,
    isHidden: false,
  };
  const settings = await loadAllAppData().then((d) => d.settings);
  await completeBuildingSetupAtomic({
    property: prop,
    units: [unit],
    nextSettings: {
      ...settings,
      setupCompleted: true,
      activePropertyId: prop.id,
    },
  });

  const tenant: Tenant = {
    id: 'tenant_1',
    name: 'Kamrul Hasan',
    phone: '01711223344',
    nidNumber: '1991445566778',
    permanentAddress: 'Khulna',
    photoId: 'photo_tenant_1',
  };
  const lease: Lease = {
    id: 'lease_1',
    unitId: 'unit_1',
    tenantId: 'tenant_1',
    startDate: '2026-01-01',
    trackingStartMonth: '2026-01',
    openingBalance: 0,
    depositAmount: 22000,
    depositStatus: 'held',
    status: 'active',
  };
  const photo1: PhotoAsset = {
    id: 'photo_tenant_1',
    dataUrl: 'data:image/jpeg;base64,UFJJTUFSWV9URU5BTlRfUEhPVE9fREFUQQ==',
    sizeBytes: 4096,
    createdAt: '2026-01-05T00:00:00.000Z',
  };
  const payment: Payment = {
    id: 'pay_1',
    leaseId: 'lease_1',
    unitId: 'unit_1',
    propertyId: 'prop_1',
    month: '2026-12',
    amount: 22000,
    date: '2026-12-03',
    note: 'Cash',
    receiptPhotoIds: withSecondPhoto ? ['photo_receipt_1'] : [],
    createdAt: '2026-12-03T10:00:00.000Z',
    updatedAt: '2026-12-03T10:00:00.000Z',
  };

  await putInStore('tenants', tenant);
  await putInStore('leases', lease);
  await putInStore('photos', photo1);
  if (withSecondPhoto) {
    await putInStore('photos', {
      id: 'photo_receipt_1',
      dataUrl: 'data:image/jpeg;base64,UkVDRUlQVF9TTElQX1BIT1RPX0RBVEE=',
      sizeBytes: 2048,
      createdAt: '2026-12-03T10:05:00.000Z',
    } satisfies PhotoAsset);
  }
  await putInStore('payments', payment);
}

beforeAll(async () => {
  await loadPublicSettings();
});

beforeEach(async () => {
  resetBrowserStorageShims();
  clearActiveEncryptionKey();
  clearPinLockoutState();
  await loadPublicSettings();
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe('Amar Bari Backup & Google Drive Audit Suite', () => {
  test('1. Local backup WITH photos includes version, explicit photo status, encrypted header metadata, and restores photos', async () => {
    await seedSampleEncryptedDevice(true);

    const payload = await buildBackupPayload({ includePhotos: true });
    expect(payload.version).toBe(CURRENT_BACKUP_VERSION);
    expect(payload.includesPhotos).toBe(true);
    expect(payload.photos?.length).toBe(2);

    const meta = inspectBackupPayload(payload);
    expect(meta.version).toBe(CURRENT_BACKUP_VERSION);
    expect(meta.includesPhotos).toBe(true);
    expect(meta.photoCount).toBe(2);
    expect(meta.estimatedBytes).toBeGreaterThan(100);

    const envelope = await encryptBackupPayload(payload, 'BackupSecret#2026');
    expect(isEncryptedBackupEnvelope(envelope)).toBe(true);
    expect(envelope.payloadVersion).toBe(CURRENT_BACKUP_VERSION);
    expect(envelope.includesPhotos).toBe(true);
    expect(JSON.stringify(envelope)).not.toContain('UFJJTUFSWV9URU5BTlRfUEhPVE9fREFUQQ==');

    const decrypted = await decryptBackupPayload(envelope, 'BackupSecret#2026');
    expect(decrypted.includesPhotos).toBe(true);
    expect(decrypted.photos?.length).toBe(2);

    // Wipe photos and restore backup WITH photos
    await restoreFromBackupPayload(
      { ...decrypted, includesPhotos: false, photos: undefined },
      true,
      { clearExistingPhotosIfMissing: true }
    );
    expect((await loadAllAppData()).photos.length).toBe(0);

    await restoreFromBackupPayload(decrypted, true);
    const restored = await loadAllAppData();
    expect(restored.photos.length).toBe(2);
    expect(restored.tenants[0]?.nidNumber).toBe('1991445566778');
  });

  test('2. Local backup WITHOUT photos explicitly marks includesPhotos=false and snapshots record explicit status', async () => {
    await seedSampleEncryptedDevice(false);

    const payloadNoPhotos = await buildBackupPayload({ includePhotos: false });
    expect(payloadNoPhotos.version).toBe(CURRENT_BACKUP_VERSION);
    expect(payloadNoPhotos.includesPhotos).toBe(false);
    expect(payloadNoPhotos.photos).toBeUndefined();

    const meta = inspectBackupPayload(payloadNoPhotos);
    expect(meta.includesPhotos).toBe(false);
    expect(meta.photoCount).toBe(0);

    const envelope = await encryptBackupPayload(
      payloadNoPhotos,
      'BackupSecret#2026'
    );
    expect(envelope.payloadVersion).toBe(CURRENT_BACKUP_VERSION);
    expect(envelope.includesPhotos).toBe(false);

    // Automatic daily snapshot explicitly defaults to no-photos; explicit pre-action snapshot can include photos
    const dailySnap = await createSnapshot('daily', 'Daily automatic copy');
    expect(dailySnap?.payload.includesPhotos).toBe(false);
    expect(dailySnap?.payload.photos).toBeUndefined();

    const photoSnap = await createSnapshot('pre_action', 'Full snapshot', true);
    expect(photoSnap?.payload.includesPhotos).toBe(true);
    expect(photoSnap?.payload.photos?.length).toBe(1);
  });

  test('3. Restoring backup WITHOUT photos preserves existing device photos by default and only clears after explicit opt-in', async () => {
    await seedSampleEncryptedDevice(true);

    // Prepare a photo-less backup with updated building name
    const noPhotoBackup = await buildBackupPayload({ includePhotos: false });
    noPhotoBackup.properties[0] = {
      ...noPhotoBackup.properties[0],
      name: 'Padma Bhaban Updated',
    };

    // Default restore: existing 2 device photos MUST NOT be deleted
    await restoreFromBackupPayload(noPhotoBackup, true);
    const afterDefaultRestore = await loadAllAppData();
    expect(afterDefaultRestore.properties[0]?.name).toBe(
      'Padma Bhaban Updated'
    );
    expect(afterDefaultRestore.photos.length).toBe(2);
    expect(
      afterDefaultRestore.photos.some((p) => p.id === 'photo_receipt_1')
    ).toBe(true);

    // Explicit opt-in restore: existing device photos ARE cleared
    await restoreFromBackupPayload(noPhotoBackup, true, {
      clearExistingPhotosIfMissing: true,
    });
    const afterExplicitClear = await loadAllAppData();
    expect(afterExplicitClear.photos.length).toBe(0);
  });

  test('4. Preserves compatibility with legacy v2 backup files (both with and without photos property)', async () => {
    await seedSampleEncryptedDevice(true);

    // Legacy v2 backup without `includesPhotos` and without `photos` preserves existing device photos
    const legacyNoPhotos: FullBackupPayload = {
      version: 2,
      exportedAt: '2026-01-10T00:00:00.000Z',
      properties: [
        {
          id: 'prop_legacy',
          name: 'Legacy House',
          address: 'Dhaka',
          createdAt: '2025-12-01T00:00:00.000Z',
        },
      ],
      units: [
        {
          id: 'unit_legacy',
          propertyId: 'prop_legacy',
          name: 'L1',
          sortOrder: 0,
          isHidden: false,
        },
      ],
      tenants: [],
      leases: [],
      termsHistory: [],
      monthlyCharges: [],
      payments: [],
    };
    const legacyMeta = inspectBackupPayload(legacyNoPhotos);
    expect(legacyMeta.version).toBe(2);
    expect(legacyMeta.includesPhotos).toBe(false);

    await restoreFromBackupPayload(legacyNoPhotos, true);
    const afterLegacyNoPhotoRestore = await loadAllAppData();
    expect(afterLegacyNoPhotoRestore.properties[0]?.name).toBe('Legacy House');
    expect(afterLegacyNoPhotoRestore.photos.length).toBe(2);

    // Legacy v2 backup WITH `photos: [...]` (no `includesPhotos` flag) restores photos
    const legacyWithPhotos: FullBackupPayload = {
      ...legacyNoPhotos,
      photos: [
        {
          id: 'legacy_ph_1',
          dataUrl: 'data:image/jpeg;base64,TEVHQUxZX1BIT1RP',
          sizeBytes: 1200,
          createdAt: '2026-01-10T00:00:00.000Z',
        },
      ],
    };
    expect(inspectBackupPayload(legacyWithPhotos).includesPhotos).toBe(true);
    await restoreFromBackupPayload(legacyWithPhotos, true);
    const afterLegacyPhotoRestore = await loadAllAppData();
    expect(afterLegacyPhotoRestore.photos.length).toBe(1);
    expect(afterLegacyPhotoRestore.photos[0]?.id).toBe('legacy_ph_1');
  });

  test('5. Google Drive backup enforces client AES-256-GCM encryption, sends explicit photo metadata, and round-trips safely', async () => {
    await seedSampleEncryptedDevice(false);

    // Rejects any attempt to upload unencrypted FullBackupPayload
    const plainPayload = await buildBackupPayload({ includePhotos: true });
    await expect(
      uploadDriveBackup(
        'fake-token',
        plainPayload as unknown as Parameters<typeof uploadDriveBackup>[1]
      )
    ).rejects.toThrow(/encrypted/i);

    const uploadedRequests: Array<{ url: string; body: string }> = [];
    const envelopeWithPhotos = await encryptBackupPayload(
      plainPayload,
      'DriveSecret#2026'
    );
    const envelopeNoPhotos = await encryptBackupPayload(
      await buildBackupPayload({ includePhotos: false }),
      'DriveSecret#2026'
    );

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/upload/drive/v3/files')) {
        const body = String(init?.body || '');
        uploadedRequests.push({ url, body });
        const isNoPhotos = body.includes('-no-photos.json');
        return new Response(
          JSON.stringify({
            id: isNoPhotos ? 'drv_no_photos' : 'drv_with_photos',
            name: isNoPhotos
              ? 'amar-bari-encrypted-backup-2026-12-08-no-photos.json'
              : 'amar-bari-encrypted-backup-2026-12-08.json',
            modifiedTime: '2026-12-08T10:00:00.000Z',
            size: String(body.length),
            appProperties: {
              payloadVersion: String(CURRENT_BACKUP_VERSION),
              includesPhotos: isNoPhotos ? 'false' : 'true',
              encrypted: 'AES-256-GCM',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('spaces=appDataFolder')) {
        return new Response(
          JSON.stringify({
            files: [
              {
                id: 'drv_with_photos',
                name: 'amar-bari-encrypted-backup-2026-12-08.json',
                modifiedTime: '2026-12-08T10:00:00.000Z',
                size: '4096',
                appProperties: {
                  payloadVersion: '3',
                  includesPhotos: 'true',
                  encrypted: 'AES-256-GCM',
                },
              },
              {
                id: 'drv_no_photos',
                name: 'amar-bari-encrypted-backup-2026-12-08-no-photos.json',
                modifiedTime: '2026-12-08T09:00:00.000Z',
                size: '1024',
                appProperties: {
                  payloadVersion: '3',
                  includesPhotos: 'false',
                  encrypted: 'AES-256-GCM',
                },
              },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.includes('/files/drv_with_photos?alt=media')) {
        return new Response(JSON.stringify(envelopeWithPhotos), { status: 200 });
      }
      if (url.includes('/files/drv_no_photos?alt=media')) {
        return new Response(JSON.stringify(envelopeNoPhotos), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    }) as typeof fetch;

    const uploaded1 = await uploadDriveBackup('token-123', envelopeWithPhotos);
    const uploaded2 = await uploadDriveBackup('token-123', envelopeNoPhotos);
    expect(uploaded1.appProperties?.includesPhotos).toBe('true');
    expect(uploaded2.appProperties?.includesPhotos).toBe('false');

    // Verify multipart upload uses appDataFolder and contains ciphertext only (never plaintext NID or tenant name)
    expect(uploadedRequests[0]?.body).toContain('appDataFolder');
    expect(uploadedRequests[0]?.body).not.toContain('1991445566778');
    expect(uploadedRequests[0]?.body).not.toContain('UFJJTUFSWV9URU5BTlRfUEhPVE9fREFUQQ==');

    const listed = await listDriveBackups('token-123');
    expect(listed.length).toBe(2);
    expect(listed[0]?.appProperties?.includesPhotos).toBe('true');
    expect(listed[1]?.appProperties?.includesPhotos).toBe('false');

    const downloadedWithPhotos = await downloadDriveBackup(
      'token-123',
      'drv_with_photos'
    );
    expect(isEncryptedBackupEnvelope(downloadedWithPhotos)).toBe(true);
    const restoredWithPhotos = await decryptBackupPayload(
      downloadedWithPhotos,
      'DriveSecret#2026'
    );
    expect(restoredWithPhotos.photos?.length).toBe(1);

    const downloadedNoPhotos = await downloadDriveBackup(
      'token-123',
      'drv_no_photos'
    );
    expect(isEncryptedBackupEnvelope(downloadedNoPhotos)).toBe(true);
    const restoredNoPhotos = await decryptBackupPayload(
      downloadedNoPhotos,
      'DriveSecret#2026'
    );
    expect(restoredNoPhotos.includesPhotos).toBe(false);
    expect(restoredNoPhotos.photos).toBeUndefined();
  });

  test('6. Google Drive handles network failures, timeouts, auth expiry, and truncated/corrupted downloads safely', async () => {
    // 1. Network disconnect
    globalThis.fetch = (async () => {
      throw new TypeError('Failed to fetch');
    }) as unknown as typeof fetch;
    await expect(listDriveBackups('token-123')).rejects.toMatchObject({
      name: 'DriveApiError',
      category: 'network',
    });

    // 2. Request timeout (AbortError)
    globalThis.fetch = (async () => {
      const err = new Error('The operation was aborted');
      err.name = 'AbortError';
      throw err;
    }) as unknown as typeof fetch;
    await expect(downloadDriveBackup('token-123', 'id1')).rejects.toMatchObject({
      name: 'DriveApiError',
      category: 'timeout',
    });

    // 3. Truncated / corrupted JSON download
    globalThis.fetch = (async () =>
      new Response('{"format":"amar-bari-encrypted-backup",', {
        status: 200,
      })) as unknown as typeof fetch;
    await expect(downloadDriveBackup('token-123', 'id1')).rejects.toMatchObject({
      name: 'DriveApiError',
      category: 'invalid_payload',
    });

    // 4. Valid JSON but invalid backup structure
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ hello: 'world' }), {
        status: 200,
      })) as unknown as typeof fetch;
    try {
      await downloadDriveBackup('token-123', 'id1');
      expect.unreachable('Expected invalid_payload error');
    } catch (err) {
      expect(err).toBeInstanceOf(DriveApiError);
      expect((err as DriveApiError).category).toBe('invalid_payload');
    }

    // 5. Expired access token (HTTP 401) on delete
    globalThis.fetch = (async () =>
      new Response('Unauthorized', { status: 401 })) as unknown as typeof fetch;
    await expect(deleteDriveBackup('expired-token', 'id1')).rejects.toBeInstanceOf(
      DriveAuthExpiredError
    );
  });
});
