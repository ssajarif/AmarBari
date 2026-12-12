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
  setInjectedTxFailure,
} from './helpers/browserShims';

ensureBrowserStorageShims();

import {
  commitInitialEncryptionSetup,
  completeBuildingSetupAtomic,
  DEFAULT_PUBLIC_SETTINGS,
  inspectBackupPayload,
  loadAllAppData,
  loadPublicSettings,
  putInStore,
  restoreFromBackupPayload,
} from '../src/db/indexedDb';
import {
  formatBackupCountsSummary,
  formatBackupValidationError,
} from '../src/i18n/translations';
import {
  downloadDriveBackup,
  DriveApiError,
} from '../src/services/googleDriveBackup';
import type {
  FullBackupPayload,
  Lease,
  LeaseTermsHistory,
  MonthlyCharge,
  Payment,
  PhotoAsset,
  Property,
  Tenant,
  Unit,
} from '../src/types/ledger';
import {
  BACKUP_LIMITS,
  BackupValidationError,
  parseAndValidateBackupJson,
  validateBackupFileSize,
  validateBackupPayload,
} from '../src/utils/backupValidation';
import {
  clearActiveEncryptionKey,
  clearPinLockoutState,
  decryptBackupPayload,
  encryptBackupPayload,
  initializeEncryptionWithSecret,
} from '../src/utils/security';

const originalFetch = globalThis.fetch;

const SAMPLE_JPEG_BASE64 = 'AQIDBAUGBwgJCgsMDQ4PEA==';
const SAMPLE_PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAA';

function buildValidFullBackup(
  overrides: Partial<FullBackupPayload> = {}
): FullBackupPayload {
  const properties: Property[] = [
    {
      id: 'prop_main',
      name: 'Shapla Bhaban',
      address: 'House 14, Road 6, Dhanmondi, Dhaka',
      createdAt: '2026-01-01T00:00:00.000Z',
    },
  ];
  const units: Unit[] = [
    {
      id: 'unit_a1',
      propertyId: 'prop_main',
      name: 'A1',
      sortOrder: 0,
      isHidden: false,
    },
  ];
  const photos: PhotoAsset[] = [
    {
      id: 'ph_tenant_1',
      dataUrl: `data:image/jpeg;base64,${SAMPLE_JPEG_BASE64}`,
      sizeBytes: 1024,
      createdAt: '2026-01-02T00:00:00.000Z',
    },
    {
      id: 'ph_receipt_1',
      dataUrl: `data:image/png;base64,${SAMPLE_PNG_BASE64}`,
      sizeBytes: 512,
      createdAt: '2026-12-05T09:00:00.000Z',
    },
  ];
  const tenants: Tenant[] = [
    {
      id: 'tenant_a1',
      name: 'Mahmudul Hasan',
      nidNumber: '1990555666777',
      phone: '01711001122',
      permanentAddress: 'Rajshahi',
      photoId: 'ph_tenant_1',
    },
  ];
  const leases: Lease[] = [
    {
      id: 'lease_a1',
      unitId: 'unit_a1',
      tenantId: 'tenant_a1',
      startDate: '2026-01-01',
      trackingStartMonth: '2026-01',
      openingBalance: 0,
      depositAmount: 30000,
      depositDate: '2026-01-01',
      depositStatus: 'held',
      status: 'active',
    },
  ];
  const termsHistory: LeaseTermsHistory[] = [
    {
      id: 'terms_a1',
      leaseId: 'lease_a1',
      effectiveFromMonth: '2026-01',
      rent: 20000,
      water: 500,
      electricity: 0,
      gas: 1080,
      cleaner: 300,
      others: 0,
    },
  ];
  const monthlyCharges: MonthlyCharge[] = [
    {
      id: 'chg_a1_dec',
      leaseId: 'lease_a1',
      month: '2026-12',
      rent: 20000,
      water: 500,
      electricity: 1450,
      gas: 1080,
      cleaner: 300,
      others: 0,
      adjustmentNote: 'December meter reading',
    },
  ];
  const payments: Payment[] = [
    {
      id: 'pay_a1_dec',
      leaseId: 'lease_a1',
      unitId: 'unit_a1',
      propertyId: 'prop_main',
      month: '2026-12',
      amount: 23330,
      date: '2026-12-05',
      note: 'bKash',
      receiptPhotoIds: ['ph_receipt_1'],
      createdAt: '2026-12-05T09:05:00.000Z',
      updatedAt: '2026-12-05T09:05:00.000Z',
    },
  ];

  return {
    version: 3,
    exportedAt: '2026-12-08T10:00:00.000Z',
    includesPhotos: true,
    properties,
    units,
    tenants,
    leases,
    termsHistory,
    monthlyCharges,
    payments,
    photos,
    settings: {
      language: 'en',
      banglaNumerals: false,
      themeMode: 'light',
      highContrast: false,
      gridColumns: 3,
      activePropertyId: 'prop_main',
      setupCompleted: true,
    },
    ...overrides,
  };
}

async function seedExistingDeviceData(): Promise<void> {
  const { pinHash, encryptionMeta } = await initializeEncryptionWithSecret(
    '4829',
    'pin4'
  );
  await commitInitialEncryptionSetup({
    ...DEFAULT_PUBLIC_SETTINGS,
    pinHash,
    encryptionMeta,
  });

  const existingProp: Property = {
    id: 'existing_prop',
    name: 'Existing Home',
    address: 'Mirpur, Dhaka',
    createdAt: '2025-05-01T00:00:00.000Z',
  };
  const existingUnit: Unit = {
    id: 'existing_unit',
    propertyId: 'existing_prop',
    name: 'E1',
    sortOrder: 0,
    isHidden: false,
  };
  const settings = await loadAllAppData().then((d) => d.settings);
  await completeBuildingSetupAtomic({
    property: existingProp,
    units: [existingUnit],
    nextSettings: {
      ...settings,
      setupCompleted: true,
      activePropertyId: existingProp.id,
    },
  });
  await putInStore('tenants', {
    id: 'existing_tenant',
    name: 'Original Tenant',
    nidNumber: '1980111222333',
    phone: '01811112222',
    permanentAddress: 'Comilla',
    photoId: 'existing_photo',
  });
  await putInStore('leases', {
    id: 'existing_lease',
    unitId: 'existing_unit',
    tenantId: 'existing_tenant',
    startDate: '2025-05-01',
    trackingStartMonth: '2025-05',
    openingBalance: 0,
    depositAmount: 15000,
    depositStatus: 'held',
    status: 'active',
  });
  await putInStore('photos', {
    id: 'existing_photo',
    dataUrl: `data:image/jpeg;base64,${SAMPLE_JPEG_BASE64}`,
    sizeBytes: 900,
    createdAt: '2025-05-01T00:00:00.000Z',
  });
  await putInStore('payments', {
    id: 'existing_pay',
    leaseId: 'existing_lease',
    unitId: 'existing_unit',
    propertyId: 'existing_prop',
    month: '2026-11',
    amount: 15000,
    date: '2026-11-05',
    createdAt: '2026-11-05T08:00:00.000Z',
    updatedAt: '2026-11-05T08:00:00.000Z',
  });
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
  setInjectedTxFailure(null);
  globalThis.fetch = originalFetch;
});

describe('Amar Bari Backup Validation & Atomic Restoration Suite', () => {
  test('1. Accepts valid v1, v2, and v3 backups, strips unexpected extra fields, and exposes record counts', () => {
    const validV3 = buildValidFullBackup();
    const rawWithExtra = {
      ...validV3,
      unexpectedRootProp: 'strip-me',
      properties: [{ ...validV3.properties[0], unknownProp: 123 }],
    };

    const sanitized = validateBackupPayload(rawWithExtra);
    expect(sanitized.version).toBe(3);
    expect(
      (sanitized as unknown as Record<string, unknown>).unexpectedRootProp
    ).toBeUndefined();
    expect(
      (sanitized.properties[0] as unknown as Record<string, unknown>)
        .unknownProp
    ).toBeUndefined();

    const meta = inspectBackupPayload(sanitized);
    expect(meta.counts).toEqual({
      properties: 1,
      units: 1,
      tenants: 1,
      leases: 1,
      termsHistory: 1,
      monthlyCharges: 1,
      payments: 1,
      photos: 2,
    });
    expect(formatBackupCountsSummary(meta.counts, 'en', false)).toContain(
      '1 buildings'
    );
    expect(formatBackupCountsSummary(meta.counts, 'bn', true)).toContain('১টি বাড়ি');

    // Legacy v1 without includesPhotos or photos field
    const legacyV1 = buildValidFullBackup({
      version: 1,
      includesPhotos: undefined,
      photos: undefined,
    });
    expect(validateBackupPayload(legacyV1).version).toBe(1);
  });

  test('2. Rejects malformed JSON, wrong root types, unsupported versions, and prototype-pollution keys', () => {
    expect(() => parseAndValidateBackupJson('{broken-json')).toThrow(
      BackupValidationError
    );
    try {
      parseAndValidateBackupJson('{broken-json');
    } catch (err) {
      expect((err as BackupValidationError).code).toBe('invalid_json');
      expect(formatBackupValidationError(err, 'en')).toContain('JSON');
      expect(formatBackupValidationError(err, 'bn')).toContain('JSON');
    }

    expect(() => validateBackupPayload([])).toThrow(BackupValidationError);

    // Unsupported versions
    for (const badVersion of [0, 5, 99, '3', 1.5]) {
      try {
        validateBackupPayload({ ...buildValidFullBackup(), version: badVersion });
        expect.unreachable(`Expected version ${String(badVersion)} to fail`);
      } catch (err) {
        expect(err).toBeInstanceOf(BackupValidationError);
        expect((err as BackupValidationError).code).toBe('unsupported_version');
      }
    }

    // Prototype pollution key via raw JSON
    const protoPayload = `{"__proto__":{"polluted":true},${JSON.stringify(
      buildValidFullBackup()
    ).slice(1)}`;
    try {
      parseAndValidateBackupJson(protoPayload);
      expect.unreachable('Expected forbidden __proto__ key rejection');
    } catch (err) {
      expect(err).toBeInstanceOf(BackupValidationError);
      expect((err as BackupValidationError).code).toBe('invalid_format');
    }
  });

  test('3. Rejects incomplete backups missing required sections or having empty properties', () => {
    const base = buildValidFullBackup();
    const requiredSections = [
      'properties',
      'units',
      'tenants',
      'leases',
      'termsHistory',
      'monthlyCharges',
      'payments',
    ] as const;

    for (const key of requiredSections) {
      const incomplete = { ...base } as Record<string, unknown>;
      delete incomplete[key];
      try {
        validateBackupPayload(incomplete);
        expect.unreachable(`Expected missing ${key} to fail`);
      } catch (err) {
        expect(err).toBeInstanceOf(BackupValidationError);
        expect((err as BackupValidationError).code).toBe(
          'missing_required_section'
        );
      }
    }

    // Empty properties array rejected
    try {
      validateBackupPayload({ ...base, properties: [], units: [] });
      expect.unreachable('Expected empty properties to fail');
    } catch (err) {
      expect((err as BackupValidationError).code).toBe(
        'missing_required_section'
      );
    }

    // includesPhotos: true without photos array
    try {
      validateBackupPayload({ ...base, includesPhotos: true, photos: undefined });
      expect.unreachable('Expected missing photos array to fail');
    } catch (err) {
      expect((err as BackupValidationError).code).toBe(
        'missing_required_section'
      );
    }

    // includesPhotos: false with non-empty photos array
    try {
      validateBackupPayload({ ...base, includesPhotos: false });
      expect.unreachable('Expected includesPhotos mismatch to fail');
    } catch (err) {
      expect((err as BackupValidationError).code).toBe('invalid_format');
    }
  });

  test('4. Rejects invalid dates, invalid monetary amounts, and malformed enum/numeric record fields', () => {
    const base = buildValidFullBackup();

    // Non-existent calendar date (Feb 30)
    try {
      validateBackupPayload({
        ...base,
        payments: [{ ...base.payments[0], date: '2026-02-30' }],
      });
      expect.unreachable('Expected Feb 30 to fail');
    } catch (err) {
      expect((err as BackupValidationError).code).toBe('invalid_date');
    }

    // Invalid YYYY-MM month
    try {
      validateBackupPayload({
        ...base,
        monthlyCharges: [{ ...base.monthlyCharges[0], month: '2026-13' }],
      });
      expect.unreachable('Expected month 13 to fail');
    } catch (err) {
      expect((err as BackupValidationError).code).toBe('invalid_date');
    }

    // Non-positive payment amount (0 or negative) or non-finite rent
    for (const badAmount of [0, -500, Number.NaN, 500_000_000]) {
      try {
        validateBackupPayload({
          ...base,
          payments: [{ ...base.payments[0], amount: badAmount }],
        });
        expect.unreachable(`Expected amount ${String(badAmount)} to fail`);
      } catch (err) {
        expect((err as BackupValidationError).code).toBe('invalid_amount');
      }
    }

    // Negative utility charge
    try {
      validateBackupPayload({
        ...base,
        termsHistory: [{ ...base.termsHistory[0], water: -10 }],
      });
      expect.unreachable('Expected negative water charge to fail');
    } catch (err) {
      expect((err as BackupValidationError).code).toBe('invalid_amount');
    }

    // Malformed lease status
    try {
      validateBackupPayload({
        ...base,
        leases: [
          {
            ...base.leases[0],
            status: 'unknown' as unknown as Lease['status'],
          },
        ],
      });
      expect.unreachable('Expected invalid lease status to fail');
    } catch (err) {
      expect((err as BackupValidationError).code).toBe('invalid_record');
    }
  });

  test('5. Detects duplicate IDs across every store', () => {
    const base = buildValidFullBackup();

    const dupCases: Array<Partial<FullBackupPayload>> = [
      { properties: [base.properties[0], base.properties[0]] },
      { units: [base.units[0], base.units[0]] },
      { tenants: [base.tenants[0], base.tenants[0]] },
      { leases: [base.leases[0], base.leases[0]] },
      { termsHistory: [base.termsHistory[0], base.termsHistory[0]] },
      { monthlyCharges: [base.monthlyCharges[0], base.monthlyCharges[0]] },
      { payments: [base.payments[0], base.payments[0]] },
      { photos: [base.photos![0], base.photos![0]] },
    ];

    for (const patch of dupCases) {
      try {
        validateBackupPayload({ ...base, ...patch });
        expect.unreachable('Expected duplicate ID failure');
      } catch (err) {
        expect(err).toBeInstanceOf(BackupValidationError);
        expect((err as BackupValidationError).code).toBe('duplicate_id');
      }
    }
  });

  test('6. Rejects dangling or mismatched cross-store record references', () => {
    const base = buildValidFullBackup();

    const refCases: Array<{ label: string; patch: Partial<FullBackupPayload> }> =
      [
        {
          label: 'Unit -> unknown Property',
          patch: {
            units: [{ ...base.units[0], propertyId: 'missing_prop' }],
          },
        },
        {
          label: 'Lease -> unknown Unit',
          patch: {
            leases: [{ ...base.leases[0], unitId: 'missing_unit' }],
          },
        },
        {
          label: 'Lease -> unknown Tenant',
          patch: {
            leases: [{ ...base.leases[0], tenantId: 'missing_tenant' }],
          },
        },
        {
          label: 'TermsHistory -> unknown Lease',
          patch: {
            termsHistory: [
              { ...base.termsHistory[0], leaseId: 'missing_lease' },
            ],
          },
        },
        {
          label: 'MonthlyCharge -> unknown Lease',
          patch: {
            monthlyCharges: [
              { ...base.monthlyCharges[0], leaseId: 'missing_lease' },
            ],
          },
        },
        {
          label: 'Payment -> unknown Lease',
          patch: {
            payments: [{ ...base.payments[0], leaseId: 'missing_lease' }],
          },
        },
        {
          label: 'Payment unitId mismatched with Lease.unitId',
          patch: {
            units: [
              base.units[0],
              {
                id: 'unit_b1',
                propertyId: 'prop_main',
                name: 'B1',
                sortOrder: 1,
                isHidden: false,
              },
            ],
            payments: [{ ...base.payments[0], unitId: 'unit_b1' }],
          },
        },
        {
          label: 'Payment propertyId mismatched with Unit.propertyId',
          patch: {
            properties: [
              base.properties[0],
              {
                id: 'prop_other',
                name: 'Other Home',
                address: 'Dhaka',
                createdAt: '2026-01-01T00:00:00.000Z',
              },
            ],
            payments: [{ ...base.payments[0], propertyId: 'prop_other' }],
          },
        },
        {
          label: 'Tenant photoId -> missing Photo when photos section present',
          patch: {
            tenants: [{ ...base.tenants[0], photoId: 'missing_photo' }],
          },
        },
        {
          label: 'Payment receiptPhotoIds -> missing Photo when photos section present',
          patch: {
            payments: [
              { ...base.payments[0], receiptPhotoIds: ['missing_receipt_ph'] },
            ],
          },
        },
      ];

    for (const c of refCases) {
      try {
        validateBackupPayload({ ...base, ...c.patch });
        expect.unreachable(`Expected reference error for: ${c.label}`);
      } catch (err) {
        expect(err).toBeInstanceOf(BackupValidationError);
        expect((err as BackupValidationError).code).toBe('invalid_reference');
      }
    }
  });

  test('7. Enforces photo dataUrl format allowlist, single-photo limit, file-size cap, and record count limits', () => {
    const base = buildValidFullBackup();

    // SVG data URL blocked (prevents XSS / non-raster images)
    try {
      validateBackupPayload({
        ...base,
        photos: [
          {
            ...base.photos![0],
            dataUrl: 'data:image/svg+xml;base64,PHN2Zy8+',
          },
        ],
      });
      expect.unreachable('Expected SVG photo to be rejected');
    } catch (err) {
      expect((err as BackupValidationError).code).toBe('invalid_photo');
    }

    // Oversized photo detected even if sizeBytes claims small value
    const hugeBase64 = 'A'.repeat(3_000_000); // ~2.25 MB decoded (> 2 MB)
    try {
      validateBackupPayload({
        ...base,
        photos: [
          {
            ...base.photos![0],
            dataUrl: `data:image/jpeg;base64,${hugeBase64}`,
            sizeBytes: 100,
          },
        ],
      });
      expect.unreachable('Expected oversized photo payload to be rejected');
    } catch (err) {
      expect((err as BackupValidationError).code).toBe('photo_too_large');
    }

    // File size > 25 MB rejected
    try {
      validateBackupFileSize(BACKUP_LIMITS.MAX_BACKUP_FILE_BYTES + 1);
      expect.unreachable('Expected oversized file to be rejected');
    } catch (err) {
      expect((err as BackupValidationError).code).toBe('file_too_large');
    }

    // Properties cap > MAX_PROPERTIES rejected
    const tooManyProps: Property[] = Array.from(
      { length: BACKUP_LIMITS.MAX_PROPERTIES + 1 },
      (_, i) => ({
        id: `p_${i}`,
        name: `Building ${i}`,
        address: 'Dhaka',
        createdAt: '2026-01-01T00:00:00.000Z',
      })
    );
    try {
      validateBackupPayload({
        ...base,
        properties: tooManyProps,
        units: [],
        tenants: [],
        leases: [],
        termsHistory: [],
        monthlyCharges: [],
        payments: [],
        photos: [],
      });
      expect.unreachable('Expected MAX_PROPERTIES error');
    } catch (err) {
      expect((err as BackupValidationError).code).toBe('too_many_records');
    }
  });

  test('8. Encrypted backup decryption and Google Drive downloads reject oversized or invalid payloads cleanly', async () => {
    const brokenInside = {
      ...buildValidFullBackup(),
      payments: [
        { ...buildValidFullBackup().payments[0], amount: -999 },
      ],
    };
    const envelope = await encryptBackupPayload(
      brokenInside,
      'StrongPass#2026'
    );
    await expect(
      decryptBackupPayload(envelope, 'StrongPass#2026')
    ).rejects.toMatchObject({
      name: 'BackupValidationError',
      code: 'invalid_amount',
    });

    // Oversized Drive response header rejected cleanly
    globalThis.fetch = (async () =>
      new Response('{}', {
        status: 200,
        headers: {
          'Content-Length': String(BACKUP_LIMITS.MAX_BACKUP_FILE_BYTES + 1024),
        },
      })) as unknown as typeof fetch;

    await expect(
      downloadDriveBackup('token-123', 'drv_oversized')
    ).rejects.toBeInstanceOf(DriveApiError);

    // Unencrypted Drive download with broken reference rejected cleanly
    const brokenRef = {
      ...buildValidFullBackup(),
      units: [
        { ...buildValidFullBackup().units[0], propertyId: 'no_such_prop' },
      ],
    };
    globalThis.fetch = (async () =>
      new Response(JSON.stringify(brokenRef), { status: 200 })) as typeof fetch;

    try {
      await downloadDriveBackup('token-123', 'drv_bad_ref');
      expect.unreachable('Expected invalid_payload DriveApiError');
    } catch (err) {
      expect(err).toBeInstanceOf(DriveApiError);
      expect((err as DriveApiError).category).toBe('invalid_payload');
      expect((err as DriveApiError).detail).toContain('property');
    }
  });

  test('9. Failed validation or mid-transaction failure preserves ALL existing device data atomically', async () => {
    await seedExistingDeviceData();

    // Case A: Invalid backup fails validation before touching IndexedDB
    const invalidPayload = {
      ...buildValidFullBackup(),
      payments: [
        { ...buildValidFullBackup().payments[0], unitId: 'nonexistent_unit' },
      ],
    };
    await expect(
      restoreFromBackupPayload(invalidPayload, true)
    ).rejects.toBeInstanceOf(BackupValidationError);

    let current = await loadAllAppData();
    expect(current.properties[0]?.id).toBe('existing_prop');
    expect(current.properties[0]?.name).toBe('Existing Home');
    expect(current.tenants[0]?.name).toBe('Original Tenant');
    expect(current.payments[0]?.amount).toBe(15000);
    expect(current.photos[0]?.id).toBe('existing_photo');

    // Case B: Valid backup fails mid-transaction on 'payments' store after 'properties' & 'units' ran
    const validIncoming = buildValidFullBackup();
    setInjectedTxFailure((storeName, op) =>
      storeName === 'payments' && op === 'put'
        ? new Error('Simulated IndexedDB quota exceeded during restore')
        : null
    );

    await expect(
      restoreFromBackupPayload(validIncoming, true)
    ).rejects.toThrow(/quota exceeded/i);

    setInjectedTxFailure(null);

    // Verify 100% rollback: every single store still holds the previous device state untouched
    current = await loadAllAppData();
    expect(current.properties.length).toBe(1);
    expect(current.properties[0]?.id).toBe('existing_prop');
    expect(current.properties[0]?.name).toBe('Existing Home');
    expect(current.units[0]?.id).toBe('existing_unit');
    expect(current.tenants[0]?.id).toBe('existing_tenant');
    expect(current.leases[0]?.id).toBe('existing_lease');
    expect(current.payments[0]?.id).toBe('existing_pay');
    expect(current.photos[0]?.id).toBe('existing_photo');
  });
});
