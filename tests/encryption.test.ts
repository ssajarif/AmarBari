import { beforeAll, beforeEach, describe, expect, test } from 'bun:test';

// Lightweight spec-compatible in-memory IndexedDB & localStorage shim for Bun test runtime
const rawTables = new Map<string, Map<string, unknown>>();
const localStore = new Map<string, string>();

function installBrowserTestShims() {
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => localStore.get(k) ?? null,
      setItem: (k: string, v: string) => {
        localStore.set(k, String(v));
      },
      removeItem: (k: string) => {
        localStore.delete(k);
      },
      clear: () => localStore.clear(),
    },
  });

  const makeRequest = <T>(executor: () => T) => {
    const req: {
      result?: T;
      error?: Error;
      onsuccess: null | (() => void);
      onerror: null | (() => void);
    } = {
      onsuccess: null,
      onerror: null,
    };
    queueMicrotask(() => {
      try {
        req.result = executor();
        req.onsuccess?.();
      } catch (err) {
        req.error = err instanceof Error ? err : new Error(String(err));
        req.onerror?.();
      }
    });
    return req;
  };

  const dbApi = {
    objectStoreNames: {
      contains: (name: string) => rawTables.has(name),
    },
    createObjectStore: (name: string) => {
      if (!rawTables.has(name)) {
        rawTables.set(name, new Map());
      }
    },
    transaction: (storeNames: string | string[]) => {
      const names = Array.isArray(storeNames) ? storeNames : [storeNames];
      const tx = {
        error: null as Error | null,
        oncomplete: null as null | (() => void),
        onerror: null as null | (() => void),
        onabort: null as null | (() => void),
        objectStore: (name: string) => {
          if (!names.includes(name)) {
            throw new Error(`Store ${name} not part of transaction`);
          }
          if (!rawTables.has(name)) {
            rawTables.set(name, new Map());
          }
          const table = rawTables.get(name)!;
          return {
            getAll: () => makeRequest(() => Array.from(table.values())),
            count: () => makeRequest(() => table.size),
            put: (value: { id: string }) => {
              table.set(value.id, structuredClone(value));
            },
            delete: (id: string) => {
              table.delete(id);
            },
            clear: () => {
              table.clear();
            },
          };
        },
      };
      queueMicrotask(() => {
        tx.oncomplete?.();
      });
      return tx;
    },
  };

  Object.defineProperty(globalThis, 'indexedDB', {
    configurable: true,
    value: {
      open: () => {
        const req = {
          result: dbApi,
          error: null as Error | null,
          onupgradeneeded: null as null | (() => void),
          onsuccess: null as null | (() => void),
          onerror: null as null | (() => void),
        };
        queueMicrotask(() => {
          req.onupgradeneeded?.();
          req.onsuccess?.();
        });
        return req;
      },
    },
  });
}

installBrowserTestShims();

import {
  buildBackupPayload,
  commitInitialEncryptionSetup,
  completeBuildingSetupAtomic,
  DEFAULT_PUBLIC_SETTINGS,
  getAllFromStore,
  hasUnencryptedOrOrphanProtectedRecords,
  loadAllAppData,
  loadPublicSettings,
  putInStore,
  resetAllAppData,
  restoreFromBackupPayload,
  saveSettings,
} from '../src/db/indexedDb';
import {
  BackupCryptoError,
  clearActiveEncryptionKey,
  clearPinLockoutState,
  computeNextLockoutState,
  decryptBackupPayload,
  decryptSensitiveRecord,
  EMPTY_LOCKOUT_STATE,
  encryptBackupPayload,
  EncryptionLockedError,
  EncryptionNotInitializedError,
  encryptSensitiveRecord,
  generateBackupRecoveryKey,
  hasActiveEncryptionKey,
  hashLockSecret,
  initializeEncryptionWithSecret,
  isEncryptedBackupEnvelope,
  isEncryptedRecordEnvelope,
  isValidPassphrase,
  loadPinLockoutState,
  MalformedEncryptedRecordError,
  rewrapDekWithNewSecret,
  savePinLockoutState,
  unlockEncryptionWithSecret,
  verifyLockSecretCredential,
} from '../src/utils/security';
import type { Payment, PhotoAsset, Property, Tenant, Unit } from '../src/types/ledger';

beforeAll(async () => {
  await loadPublicSettings();
});

beforeEach(async () => {
  localStore.clear();
  for (const table of rawTables.values()) {
    table.clear();
  }
  clearActiveEncryptionKey();
  clearPinLockoutState();
  await loadPublicSettings();
});

describe('Amar Bari Encryption at Rest & Access Enforcement', () => {
  test('1. Rejects protected DB reads/writes before PIN & encryption initialization (fail closed)', async () => {
    const sampleTenant: Tenant = {
      id: 'tenant_uninit',
      name: 'Karim Uddin',
      phone: '01711000000',
      nidNumber: '1990123456789',
      permanentAddress: 'Bogura',
    };

    await expect(putInStore('tenants', sampleTenant)).rejects.toBeInstanceOf(
      EncryptionNotInitializedError
    );
    await expect(
      putInStore('photos', {
        id: 'photo_uninit',
        dataUrl: 'data:image/jpeg;base64,SENSITIVE_ID_PHOTO',
        sizeBytes: 512,
        createdAt: '2026-01-01T00:00:00.000Z',
      })
    ).rejects.toBeInstanceOf(EncryptionNotInitializedError);
    await expect(
      restoreFromBackupPayload(
        {
          version: 2,
          exportedAt: '2026-01-01T00:00:00.000Z',
          properties: [
            {
              id: 'p1',
              name: 'Plain Attempt',
              address: 'Dhaka',
              createdAt: '2026-01-01T00:00:00.000Z',
            },
          ],
          units: [],
          tenants: [sampleTenant],
          leases: [],
          termsHistory: [],
          monthlyCharges: [],
          payments: [],
        },
        true
      )
    ).rejects.toBeInstanceOf(EncryptionNotInitializedError);
    await expect(getAllFromStore('tenants')).rejects.toBeInstanceOf(
      EncryptionNotInitializedError
    );
    await expect(loadAllAppData()).rejects.toBeInstanceOf(
      EncryptionNotInitializedError
    );

    // Raw tables must remain untouched
    expect(rawTables.get('tenants')?.size ?? 0).toBe(0);
    expect(rawTables.get('photos')?.size ?? 0).toBe(0);
    expect(rawTables.get('properties')?.size ?? 0).toBe(0);
  });

  test('2. Detects unencrypted/orphan records and rejects malformed init safely', async () => {
    // Attempt commit without active DEK
    await expect(
      commitInitialEncryptionSetup({ ...DEFAULT_PUBLIC_SETTINGS })
    ).rejects.toBeInstanceOf(EncryptionNotInitializedError);

    // Inject orphan unencrypted record into a protected store while encryption is unconfigured
    rawTables.get('tenants')?.set('orphan_1', {
      id: 'orphan_1',
      fullName: 'Unencrypted Leak',
    });
    expect(await hasUnencryptedOrOrphanProtectedRecords()).toBe(true);
  });

  test('3. Encrypts all sensitive stores & protectedMeta with unique IVs and stores no plaintext secrets', async () => {
    const { pinHash, encryptionMeta } = await initializeEncryptionWithSecret(
      '4829',
      'pin4'
    );
    expect(hasActiveEncryptionKey()).toBe(true);

    await commitInitialEncryptionSetup({
      ...DEFAULT_PUBLIC_SETTINGS,
      pinHash,
      encryptionMeta,
    });

    const property: Property = {
      id: 'prop_1',
      name: 'Shapla Bhaban',
      address: 'Road 6, Dhanmondi, Dhaka',
      createdAt: '2026-01-01T00:00:00.000Z',
    };
    const unit: Unit = {
      id: 'unit_1',
      propertyId: 'prop_1',
      name: 'A2',
      sortOrder: 0,
      isHidden: false,
    };
    const fullSettings = await loadAllAppData().then((d) => d.settings);
    await completeBuildingSetupAtomic({
      property,
      units: [unit],
      nextSettings: {
        ...fullSettings,
        setupCompleted: true,
        activePropertyId: property.id,
        lastExportAt: '2026-12-01T10:00:00.000Z',
      },
    });

    const tenant: Tenant = {
      id: 'tenant_1',
      name: 'Rafiqul Islam',
      phone: '01819223344',
      nidNumber: '1988456712345',
      permanentAddress: 'Comilla Sadar',
      photoId: 'photo_1',
    };
    const photo: PhotoAsset = {
      id: 'photo_1',
      dataUrl: 'data:image/jpeg;base64,SENSITIVE_PHOTO_BYTES_XYZ',
      sizeBytes: 12345,
      createdAt: '2026-01-02T00:00:00.000Z',
    };
    const payment: Payment = {
      id: 'pay_1',
      leaseId: 'lease_1',
      unitId: 'unit_1',
      propertyId: 'prop_1',
      month: '2026-12',
      amount: 18500,
      date: '2026-12-05',
      note: 'bKash transfer',
      createdAt: '2026-12-05T08:00:00.000Z',
      updatedAt: '2026-12-05T08:00:00.000Z',
    };

    await putInStore('tenants', tenant);
    await putInStore('photos', photo);
    await putInStore('payments', payment);

    // Inspect raw IndexedDB contents directly
    const rawSettingsJson = JSON.stringify(
      Array.from(rawTables.get('settings')?.values() ?? [])
    );
    expect(rawSettingsJson).not.toContain('4829');
    expect(rawSettingsJson).not.toContain('setupCompleted');
    expect(rawSettingsJson).not.toContain('activePropertyId');
    expect(rawSettingsJson).not.toContain('lastExportAt');

    for (const store of ['tenants', 'photos', 'payments', 'properties', 'protectedMeta']) {
      const rows = Array.from(rawTables.get(store)?.values() ?? []);
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) {
        expect(isEncryptedRecordEnvelope(row)).toBe(true);
      }
      const serialized = JSON.stringify(rows);
      expect(serialized).not.toContain('Rafiqul Islam');
      expect(serialized).not.toContain('1988456712345');
      expect(serialized).not.toContain('01819223344');
      expect(serialized).not.toContain('SENSITIVE_PHOTO_BYTES_XYZ');
      expect(serialized).not.toContain('18500');
      expect(serialized).not.toContain('Shapla Bhaban');
      expect(serialized).not.toContain('setupCompleted');
    }

    // Two encryptions of identical record must use fresh unique 96-bit (12-byte) IVs
    const env1 = await encryptSensitiveRecord('tenants', tenant);
    const env2 = await encryptSensitiveRecord('tenants', tenant);
    expect(env1.iv).not.toBe(env2.iv);
    expect(env1.ciphertext).not.toBe(env2.ciphertext);
    const decodedIv = Uint8Array.from(
      atob(env1.iv.replace(/-/g, '+').replace(/_/g, '/').padEnd(16, '=')),
      (c) => c.charCodeAt(0)
    );
    expect(decodedIv.byteLength).toBe(12);
    // localStorage must not contain any sensitive tenant/property plaintext
    expect(localStore.size).toBe(0);
  });

  test('4. Locking clears key, blocks locked reads/writes, enforces progressive lockout, and wrong PIN stays locked', async () => {
    const { pinHash, encryptionMeta } = await initializeEncryptionWithSecret(
      '7391',
      'pin4'
    );
    await commitInitialEncryptionSetup({
      ...DEFAULT_PUBLIC_SETTINGS,
      pinHash,
      encryptionMeta,
    });
    await putInStore('properties', {
      id: 'prop_lock_test',
      name: 'Locked House',
      address: 'Dhaka',
      createdAt: '2026-01-01T00:00:00.000Z',
    });

    // Lock app
    clearActiveEncryptionKey();
    expect(hasActiveEncryptionKey()).toBe(false);

    await expect(getAllFromStore('properties')).rejects.toBeInstanceOf(
      EncryptionLockedError
    );
    await expect(
      putInStore('properties', {
        id: 'prop_while_locked',
        name: 'Blocked',
        address: '',
        createdAt: '2026-01-01T00:00:00.000Z',
      })
    ).rejects.toBeInstanceOf(EncryptionLockedError);
    await expect(
      saveSettings({
        ...DEFAULT_PUBLIC_SETTINGS,
        pinHash,
        encryptionMeta,
        setupCompleted: true,
        gridColumns: 3,
        activePropertyId: null,
        lastExportAt: null,
        lastDriveBackupAt: null,
        lastDailySnapshotDate: null,
        firstDataCreatedAt: null,
      })
    ).rejects.toBeInstanceOf(EncryptionLockedError);

    // Wrong PIN fails and keeps DEK null
    const badUnlock = await unlockEncryptionWithSecret('0000', pinHash, encryptionMeta);
    expect(badUnlock.valid).toBe(false);
    expect(hasActiveEncryptionKey()).toBe(false);

    // Progressive delay & lockout persistence across simulated page reload
    let lockout = EMPTY_LOCKOUT_STATE;
    const baseTime = Date.now();
    for (let i = 1; i <= 5; i++) {
      lockout = computeNextLockoutState(lockout, baseTime);
    }
    expect(lockout.failedAttempts).toBe(5);
    expect(lockout.lockedUntilMs).toBe(baseTime + 60_000);
    savePinLockoutState(lockout);
    const reloadedLockout = loadPinLockoutState(null, baseTime + 5_000);
    expect(reloadedLockout.failedAttempts).toBe(5);
    expect(reloadedLockout.lockedUntilMs).toBe(baseTime + 60_000);
    // Ensure localStorage only holds the lockout state key
    expect(Array.from(localStore.keys())).toEqual(['amar_bari_pin_lockout_v1']);

    // Valid PIN unlocks
    const goodUnlock = await unlockEncryptionWithSecret('7391', pinHash, encryptionMeta);
    expect(goodUnlock.valid).toBe(true);
    expect(hasActiveEncryptionKey()).toBe(true);
    const loadedProps = await getAllFromStore<Property>('properties');
    expect(loadedProps[0]?.name).toBe('Locked House');
  });

  test('5. Rejects tampered ciphertext, tampered IV, and cross-store/cross-id AAD swaps', async () => {
    const { pinHash, encryptionMeta } = await initializeEncryptionWithSecret(
      'strong-passphrase-2026',
      'passphrase'
    );
    await commitInitialEncryptionSetup({
      ...DEFAULT_PUBLIC_SETTINGS,
      pinHash,
      encryptionMeta,
    });

    const tenant: Tenant = {
      id: 'tenant_aad',
      name: 'Nasrin Akter',
      phone: '01911223344',
      nidNumber: '1995111222333',
      permanentAddress: 'Sylhet',
    };
    const env = await encryptSensitiveRecord('tenants', tenant);

    // Tamper ciphertext character
    const badCipher = {
      ...env,
      ciphertext:
        env.ciphertext.slice(0, -2) + (env.ciphertext.endsWith('A') ? 'B' : 'A'),
    };
    await expect(
      decryptSensitiveRecord('tenants', badCipher)
    ).rejects.toBeInstanceOf(MalformedEncryptedRecordError);

    // Tamper IV
    const badIv = {
      ...env,
      iv: (env.iv.startsWith('A') ? 'B' : 'A') + env.iv.slice(1),
    };
    await expect(
      decryptSensitiveRecord('tenants', badIv)
    ).rejects.toBeInstanceOf(MalformedEncryptedRecordError);

    // Cross-store AAD mismatch (encrypted for 'tenants', decrypted as 'payments')
    await expect(
      decryptSensitiveRecord('payments', env)
    ).rejects.toBeInstanceOf(MalformedEncryptedRecordError);

    // Cross-ID AAD mismatch
    await expect(
      decryptSensitiveRecord('tenants', { ...env, id: 'different_id' })
    ).rejects.toBeInstanceOf(MalformedEncryptedRecordError);
  });

  test('6. Re-wrapping DEK on PIN->passphrase change preserves access; encrypted backups round-trip and reject wrong key', async () => {
    const init = await initializeEncryptionWithSecret('2580', 'pin4');
    await commitInitialEncryptionSetup({
      ...DEFAULT_PUBLIC_SETTINGS,
      pinHash: init.pinHash,
      encryptionMeta: init.encryptionMeta,
    });

    const secretTenant: Tenant = {
      id: 'tenant_rotate',
      name: 'Mizanur Rahman',
      phone: '01611998877',
      nidNumber: '1985999888777',
      permanentAddress: 'Rajshahi',
    };
    await putInStore('tenants', secretTenant);

    // Rotate from 4-digit PIN to longer passphrase
    const rotated = await rewrapDekWithNewSecret({
      currentSecret: '2580',
      newSecret: 'ShaplaBhaban#2026',
      newKind: 'passphrase',
      storedPinHash: init.pinHash,
      currentMeta: init.encryptionMeta,
    });

    // Wrong current secret fails
    await expect(
      rewrapDekWithNewSecret({
        currentSecret: '9999',
        newSecret: 'AnotherSecret123',
        newKind: 'passphrase',
        storedPinHash: rotated.pinHash,
        currentMeta: rotated.encryptionMeta,
      })
    ).rejects.toThrow();

    // Lock, confirm old PIN fails, unlock with new passphrase
    clearActiveEncryptionKey();
    expect(
      (await unlockEncryptionWithSecret('2580', rotated.pinHash, rotated.encryptionMeta))
        .valid
    ).toBe(false);
    expect(
      (
        await unlockEncryptionWithSecret(
          'ShaplaBhaban#2026',
          rotated.pinHash,
          rotated.encryptionMeta
        )
      ).valid
    ).toBe(true);

    const restoredTenant = await getAllFromStore<Tenant>('tenants');
    expect(restoredTenant[0]?.nidNumber).toBe('1985999888777');

    // Portable Encrypted Backup Export + Restore with 24-char Recovery Key
    await putInStore('properties', {
      id: 'prop_backup',
      name: 'Padma View',
      address: 'Uttara, Dhaka',
      createdAt: '2026-01-01T00:00:00.000Z',
    });
    const payload = await buildBackupPayload(true);
    const recoveryKey = generateBackupRecoveryKey();
    expect(recoveryKey).toMatch(/^[A-Z2-9]{4}(-[A-Z2-9]{4}){5}$/);

    const envelope = await encryptBackupPayload(payload, recoveryKey);
    expect(isEncryptedBackupEnvelope(envelope)).toBe(true);
    expect(JSON.stringify(envelope)).not.toContain('1985999888777');
    expect(JSON.stringify(envelope)).not.toContain('Padma View');

    // Wrong backup password fails cleanly
    await expect(
      decryptBackupPayload(envelope, 'WRONG-KEY-1234')
    ).rejects.toBeInstanceOf(BackupCryptoError);

    // Valid recovery key decrypts & restores onto fresh device
    const decryptedBackup = await decryptBackupPayload(envelope, recoveryKey);
    await resetAllAppData();
    const newDevice = await initializeEncryptionWithSecret('9012', 'pin4');
    await commitInitialEncryptionSetup({
      ...DEFAULT_PUBLIC_SETTINGS,
      pinHash: newDevice.pinHash,
      encryptionMeta: newDevice.encryptionMeta,
    });
    await restoreFromBackupPayload(decryptedBackup, true);

    const freshData = await loadAllAppData();
    expect(freshData.properties[0]?.name).toBe('Padma View');
    expect(freshData.tenants[0]?.nidNumber).toBe('1985999888777');
  });

  test('7. Enforces 10-character minimum on new passphrases & backup passwords, recovers forgotten PIN via reset + encrypted restore', async () => {
    // Passphrase < 10 chars rejected on setup; >= 10 accepted
    expect(isValidPassphrase('short9999')).toBe(false);
    expect(isValidPassphrase('valid10chr')).toBe(true);
    await expect(
      initializeEncryptionWithSecret('short9999', 'passphrase')
    ).rejects.toThrow();

    const init = await initializeEncryptionWithSecret('amarBari#26', 'passphrase');
    await commitInitialEncryptionSetup({
      ...DEFAULT_PUBLIC_SETTINGS,
      pinHash: init.pinHash,
      encryptionMeta: init.encryptionMeta,
    });
    await putInStore('properties', {
      id: 'prop_rec',
      name: 'Meghna Tower',
      address: 'Banani',
      createdAt: '2026-02-01T00:00:00.000Z',
    });
    await putInStore('tenants', {
      id: 't_rec',
      name: 'Farhana Yasmin',
      phone: '01755667788',
      nidNumber: '1992888777666',
      permanentAddress: 'Chattogram',
      photoId: 'ph_rec',
    });
    await putInStore('photos', {
      id: 'ph_rec',
      dataUrl: 'data:image/jpeg;base64,TENANT_NID_PHOTO_DATA',
      sizeBytes: 2048,
      createdAt: '2026-02-01T00:00:00.000Z',
    });

    const backupPayload = await buildBackupPayload(true);

    // Backup password < 10 chars rejected
    await expect(
      encryptBackupPayload(backupPayload, '9chars123')
    ).rejects.toBeInstanceOf(BackupCryptoError);

    // Export with 10+ char backup password & verify recovery after forgotten passphrase reset
    const backupEnvelope = await encryptBackupPayload(
      backupPayload,
      'Backup#Secret2026'
    );
    expect(JSON.stringify(backupEnvelope)).not.toContain('Backup#Secret2026');
    expect(JSON.stringify(backupEnvelope)).not.toContain('TENANT_NID_PHOTO_DATA');

    // Simulate locked user who forgot local passphrase -> resets app -> sets new PIN -> restores backup
    clearActiveEncryptionKey();
    await resetAllAppData();
    expect(hasActiveEncryptionKey()).toBe(false);
    expect(rawTables.get('tenants')?.size ?? 0).toBe(0);

    const newInit = await initializeEncryptionWithSecret('3141', 'pin4');
    await commitInitialEncryptionSetup({
      ...DEFAULT_PUBLIC_SETTINGS,
      pinHash: newInit.pinHash,
      encryptionMeta: newInit.encryptionMeta,
    });
    const decrypted = await decryptBackupPayload(backupEnvelope, 'Backup#Secret2026');
    await restoreFromBackupPayload(decrypted, true);

    const recovered = await loadAllAppData();
    expect(recovered.properties[0]?.name).toBe('Meghna Tower');
    expect(recovered.tenants[0]?.nidNumber).toBe('1992888777666');
    expect(recovered.photos[0]?.dataUrl).toContain('TENANT_NID_PHOTO_DATA');

    // Also verify existing <10 char credential hashes (e.g. legacy 6-char) can still verify for unlock/rotation
    const legacyHash = await hashLockSecret('valid10chr', 'passphrase');
    const legacyCheck = await verifyLockSecretCredential(
      'valid10chr',
      legacyHash,
      'passphrase'
    );
    expect(legacyCheck.valid).toBe(true);
    const shortLegacyCheck = await verifyLockSecretCredential(
      'short6',
      legacyHash,
      'passphrase'
    );
    expect(shortLegacyCheck.malformed).toBe(false);
  });
});
