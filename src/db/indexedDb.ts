import {
  APP_VERSION,
  type AppSettings,
  type DataSnapshot,
  type EncryptedRecordEnvelope,
  type FullBackupPayload,
  type Lease,
  type LeaseTermsHistory,
  type MonthlyCharge,
  type Payment,
  type PhotoAsset,
  type PinLockoutState,
  type Property,
  type ProtectedAppMeta,
  type PublicAppSettings,
  type Tenant,
  type Unit,
  type UnitFieldDefinition,
  type UnitFieldValue,
} from '../types/ledger';
import {
  clearActiveEncryptionKey,
  clearPinLockoutState,
  computeNextLockoutState,
  decryptSensitiveRecord,
  EncryptionLockedError,
  EncryptionNotInitializedError,
  encryptSensitiveRecord,
  getRemainingCooldownSeconds,
  hasActiveEncryptionKey,
  loadPinLockoutState,
  parseEncryptionMetadata,
  parseStoredPinCredential,
  savePinLockoutState,
  verifyLockSecretCredential,
} from '../utils/security';
import {
  hasBackupCustomFieldsSection,
  migrateBackupPayloadToV4,
  type BackupRecordCounts,
} from '../utils/backupValidation';
import {
  HARD_PHOTO_OUTPUT_BYTES,
  PhotoProcessingError,
} from '../utils/photoCompression';
import { sortUnitFieldDefinitions } from '../utils/unitCustomFields';

export type { BackupRecordCounts } from '../utils/backupValidation';

export class StorageQuotaError extends Error {
  readonly usageBytes?: number;
  readonly quotaBytes?: number;

  constructor(
    message = 'Browser storage quota exceeded.',
    usageBytes?: number,
    quotaBytes?: number
  ) {
    super(message);
    this.name = 'StorageQuotaError';
    this.usageBytes = usageBytes;
    this.quotaBytes = quotaBytes;
  }
}

export type GlobalFieldDeleteAuthFailureReason =
  | 'pin_required'
  | 'wrong_secret'
  | 'locked_out'
  | 'malformed'
  | 'not_configured';

export class GlobalFieldDeleteAuthError extends Error {
  readonly reason: GlobalFieldDeleteAuthFailureReason;
  readonly remainingSeconds?: number;
  readonly lockoutState?: PinLockoutState;

  constructor(params: {
    reason: GlobalFieldDeleteAuthFailureReason;
    message: string;
    remainingSeconds?: number;
    lockoutState?: PinLockoutState;
  }) {
    super(params.message);
    this.name = 'GlobalFieldDeleteAuthError';
    this.reason = params.reason;
    this.remainingSeconds = params.remainingSeconds;
    this.lockoutState = params.lockoutState;
  }
}

export function isStorageQuotaError(err: unknown): boolean {
  if (!err) return false;
  if (err instanceof StorageQuotaError) return true;
  if (typeof err === 'object') {
    const obj = err as { name?: unknown; code?: unknown; message?: unknown };
    if (
      obj.name === 'QuotaExceededError' ||
      obj.name === 'NS_ERROR_DOM_QUOTA_REACHED'
    ) {
      return true;
    }
    if (obj.code === 22 || obj.code === 1014) {
      return true;
    }
    if (
      typeof obj.message === 'string' &&
      /quotaexceeded|storage\s*quota|quota\s*exceeded|exceeded\s+the\s+quota/i.test(
        obj.message
      )
    ) {
      return true;
    }
  }
  return false;
}

function normalizeDbError(err: unknown, fallbackMessage: string): Error {
  if (isStorageQuotaError(err)) {
    const msg =
      err instanceof Error && err.message
        ? err.message
        : 'Device storage quota exceeded.';
    return err instanceof StorageQuotaError ? err : new StorageQuotaError(msg);
  }
  if (err instanceof Error) return err;
  return new Error(fallbackMessage);
}

export async function getStorageQuotaEstimate(): Promise<{
  usageBytes: number;
  quotaBytes: number;
} | null> {
  try {
    if (
      typeof navigator !== 'undefined' &&
      navigator.storage &&
      typeof navigator.storage.estimate === 'function'
    ) {
      const est = await navigator.storage.estimate();
      if (
        typeof est.usage === 'number' &&
        typeof est.quota === 'number' &&
        Number.isFinite(est.usage) &&
        Number.isFinite(est.quota)
      ) {
        return { usageBytes: est.usage, quotaBytes: est.quota };
      }
    }
  } catch {
    // Ignore unsupported environments
  }
  return null;
}

const DB_NAME = 'amar-bari-db';
export const DB_VERSION = 4;

export const ENCRYPTED_STORES = [
  'properties',
  'units',
  'tenants',
  'leases',
  'termsHistory',
  'monthlyCharges',
  'payments',
  'photos',
  'unitFieldDefinitions',
  'unitFieldValues',
  'snapshots',
  'protectedMeta',
] as const;

export type EncryptedStoreName = (typeof ENCRYPTED_STORES)[number];
const ALL_STORES = [...ENCRYPTED_STORES, 'settings'] as const;
type InternalStoreName = (typeof ALL_STORES)[number];

export const DEFAULT_PUBLIC_SETTINGS: PublicAppSettings = {
  id: 'app_settings',
  language: 'en',
  banglaNumerals: false,
  themeMode: 'light',
  highContrast: false,
  autoLockMinutes: 5,
  pinHash: null,
  pinLockout: null,
  encryptionMeta: null,
  webauthnMeta: null,
};

export const DEFAULT_PROTECTED_META: ProtectedAppMeta = {
  id: 'protected_profile',
  setupCompleted: false,
  gridColumns: 3,
  activePropertyId: null,
  lastExportAt: null,
  lastDriveBackupAt: null,
  lastDailySnapshotDate: null,
  firstDataCreatedAt: null,
};

export const DEFAULT_SETTINGS: AppSettings = {
  ...DEFAULT_PUBLIC_SETTINGS,
  setupCompleted: DEFAULT_PROTECTED_META.setupCompleted,
  gridColumns: DEFAULT_PROTECTED_META.gridColumns,
  activePropertyId: DEFAULT_PROTECTED_META.activePropertyId,
  lastExportAt: DEFAULT_PROTECTED_META.lastExportAt,
  lastDriveBackupAt: DEFAULT_PROTECTED_META.lastDriveBackupAt,
  lastDailySnapshotDate: DEFAULT_PROTECTED_META.lastDailySnapshotDate,
  firstDataCreatedAt: DEFAULT_PROTECTED_META.firstDataCreatedAt,
};

let dbPromise: Promise<IDBDatabase> | null = null;

/**
 * Clears the cached IndexedDB connection handle (used cleanly in tests after
 * simulating an older DB version upgrade).
 */
export function resetCachedDbConnection(): void {
  dbPromise = null;
}

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const storeName of ALL_STORES) {
        if (!db.objectStoreNames.contains(storeName)) {
          db.createObjectStore(storeName, { keyPath: 'id' });
        }
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbPromise = null;
      reject(request.error);
    };
  });
  return dbPromise;
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage && navigator.storage.persist) {
      const already = await navigator.storage.persisted();
      if (already) return true;
      return await navigator.storage.persist();
    }
  } catch {
    // Ignore unsupported environments
  }
  return false;
}

function sanitizePublicSettings(raw: unknown): PublicAppSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_PUBLIC_SETTINGS };
  }
  const obj = raw as Record<string, unknown>;
  return {
    id: 'app_settings',
    language: obj.language === 'bn' ? 'bn' : 'en',
    banglaNumerals: Boolean(obj.banglaNumerals),
    themeMode:
      obj.themeMode === 'dark' || obj.themeMode === 'system'
        ? obj.themeMode
        : 'light',
    highContrast: Boolean(obj.highContrast),
    autoLockMinutes:
      typeof obj.autoLockMinutes === 'number' &&
      Number.isFinite(obj.autoLockMinutes)
        ? obj.autoLockMinutes
        : 5,
    pinHash: typeof obj.pinHash === 'string' ? obj.pinHash : null,
    pinLockout:
      obj.pinLockout && typeof obj.pinLockout === 'object'
        ? (obj.pinLockout as PublicAppSettings['pinLockout'])
        : null,
    encryptionMeta:
      obj.encryptionMeta && typeof obj.encryptionMeta === 'object'
        ? (obj.encryptionMeta as PublicAppSettings['encryptionMeta'])
        : null,
    webauthnMeta:
      obj.webauthnMeta && typeof obj.webauthnMeta === 'object'
        ? (obj.webauthnMeta as PublicAppSettings['webauthnMeta'])
        : null,
  };
}

export function isEncryptionConfigured(pub: PublicAppSettings): boolean {
  return (
    typeof pub.pinHash === 'string' &&
    parseStoredPinCredential(pub.pinHash).kind === 'v2' &&
    parseEncryptionMetadata(pub.encryptionMeta) !== null
  );
}

async function rawGetAll<T>(storeName: InternalStoreName): Promise<T[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve((req.result as T[]) || []);
    req.onerror = () => reject(req.error);
  });
}

async function rawCountStore(storeName: InternalStoreName): Promise<number> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).count();
    req.onsuccess = () => resolve(req.result || 0);
    req.onerror = () => reject(req.error);
  });
}

async function rawPutInStore<T>(
  storeName: InternalStoreName,
  item: T
): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    let reqError: unknown = null;
    try {
      const req = tx.objectStore(storeName).put(item) as unknown as
        | { onerror?: (() => void) | null; error?: unknown }
        | undefined;
      if (req && typeof req === 'object') {
        req.onerror = () => {
          reqError = req.error;
        };
      }
    } catch (syncErr) {
      reject(normalizeDbError(syncErr, 'IndexedDB write failed'));
      return;
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(
        normalizeDbError(tx.error || reqError, 'IndexedDB write failed')
      );
    tx.onabort = () =>
      reject(
        normalizeDbError(reqError || tx.error, 'IndexedDB write aborted')
      );
  });
}

export interface AtomicStoreOp {
  storeName: EncryptedStoreName;
  clear?: boolean;
  putEnvelopes?: EncryptedRecordEnvelope[];
  deleteIds?: string[];
}

async function executeAtomicTransaction(
  ops: AtomicStoreOp[],
  nextPublicSettings?: PublicAppSettings
): Promise<void> {
  const storeSet = new Set<InternalStoreName>();
  for (const op of ops) {
    storeSet.add(op.storeName);
  }
  if (nextPublicSettings) {
    storeSet.add('settings');
  }
  const storeNames = Array.from(storeSet);
  if (storeNames.length === 0) return;

  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeNames, 'readwrite');
    let reqError: unknown = null;
    const trackRequestError = (maybeReq: unknown) => {
      if (maybeReq && typeof maybeReq === 'object') {
        const req = maybeReq as {
          onerror?: (() => void) | null;
          error?: unknown;
        };
        req.onerror = () => {
          if (!reqError && req.error) {
            reqError = req.error;
          }
        };
      }
    };

    try {
      if (nextPublicSettings) {
        trackRequestError(
          tx.objectStore('settings').put(sanitizePublicSettings(nextPublicSettings))
        );
      }
      for (const op of ops) {
        const store = tx.objectStore(op.storeName);
        if (op.clear) {
          trackRequestError(store.clear());
        }
        if (op.deleteIds) {
          for (const id of op.deleteIds) {
            trackRequestError(store.delete(id));
          }
        }
        if (op.putEnvelopes) {
          for (const env of op.putEnvelopes) {
            trackRequestError(store.put(env));
          }
        }
      }
    } catch (syncErr) {
      reject(normalizeDbError(syncErr, 'Atomic IndexedDB transaction failed'));
      return;
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(
        normalizeDbError(
          reqError || tx.error,
          'Atomic IndexedDB transaction failed'
        )
      );
    tx.onabort = () =>
      reject(
        normalizeDbError(
          reqError || tx.error,
          'Atomic IndexedDB transaction aborted'
        )
      );
  });
}

/**
 * Reads strictly minimal non-sensitive UI/lock preferences (`PublicAppSettings`).
 * Safe to call while locked on cold boot.
 */
export async function loadPublicSettings(): Promise<PublicAppSettings> {
  const all = await rawGetAll<unknown>('settings');
  const existing = all.find(
    (s) => s && typeof s === 'object' && (s as { id?: string }).id === 'app_settings'
  );
  if (!existing) {
    const initial = { ...DEFAULT_PUBLIC_SETTINGS };
    await rawPutInStore('settings', initial);
    return initial;
  }
  return sanitizePublicSettings(existing);
}

/**
 * Persists strictly minimal non-sensitive preferences (`PublicAppSettings`).
 * Strips any unexpected fields so sensitive data cannot be written into `settings`.
 */
export async function savePublicSettings(
  next: PublicAppSettings
): Promise<void> {
  await rawPutInStore('settings', sanitizePublicSettings(next));
}

/**
 * Checks whether any protected stores already hold records while encryption metadata
 * is missing (e.g. incomplete dev DB). Counts only; reads zero sensitive values.
 */
export async function hasUnencryptedOrOrphanProtectedRecords(): Promise<boolean> {
  const pub = await loadPublicSettings();
  if (isEncryptionConfigured(pub)) {
    return false;
  }
  const counts = await Promise.all(
    ENCRYPTED_STORES.map((s) => rawCountStore(s))
  );
  return counts.some((c) => c > 0);
}

/**
 * Centralized fail-closed enforcement gate for all sensitive database operations.
 * Ensures PIN/passphrase setup AND encryption initialization succeeded AND the
 * runtime DEK is unlocked in memory before reading or writing any sensitive store.
 */
export async function assertDatabaseUnlocked(): Promise<PublicAppSettings> {
  const pub = await loadPublicSettings();
  if (!isEncryptionConfigured(pub)) {
    throw new EncryptionNotInitializedError(
      'PIN/passphrase and device encryption must be configured before storing or reading protected data.'
    );
  }
  if (!hasActiveEncryptionKey()) {
    throw new EncryptionLockedError(
      'Amar Bari is locked. Unlock with your PIN or passphrase first.'
    );
  }
  return pub;
}

export async function getAllFromStore<T extends { id: string }>(
  storeName: EncryptedStoreName
): Promise<T[]> {
  await assertDatabaseUnlocked();
  const rawRows = await rawGetAll<unknown>(storeName);
  return Promise.all(
    rawRows.map((row) => decryptSensitiveRecord<T>(storeName, row))
  );
}

function assertValidPhotoAssetForStorage(item: unknown): void {
  if (!item || typeof item !== 'object') {
    throw new PhotoProcessingError(
      'corrupted_image',
      'Photo asset record is invalid.'
    );
  }
  const ph = item as Partial<PhotoAsset>;
  if (typeof ph.id !== 'string' || ph.id.trim().length === 0) {
    throw new PhotoProcessingError(
      'corrupted_image',
      'Photo asset is missing an identifier.'
    );
  }
  if (
    typeof ph.dataUrl !== 'string' ||
    !/^data:image\/(jpeg|jpg|png|webp|gif);base64,/i.test(ph.dataUrl)
  ) {
    throw new PhotoProcessingError(
      'unsupported_type',
      'Photo asset must use a valid raster image data URL.'
    );
  }
  if (
    typeof ph.sizeBytes !== 'number' ||
    !Number.isFinite(ph.sizeBytes) ||
    ph.sizeBytes <= 0 ||
    ph.sizeBytes > HARD_PHOTO_OUTPUT_BYTES ||
    ph.dataUrl.length > Math.ceil(HARD_PHOTO_OUTPUT_BYTES * 1.45)
  ) {
    throw new PhotoProcessingError(
      'output_too_large',
      'Photo asset exceeds maximum allowed stored photo size (2 MB).'
    );
  }
}

export async function putInStore<T extends { id: string }>(
  storeName: EncryptedStoreName,
  item: T
): Promise<void> {
  await assertDatabaseUnlocked();
  if (storeName === 'photos') {
    assertValidPhotoAssetForStorage(item);
  }
  const envelope = await encryptSensitiveRecord(storeName, item);
  await rawPutInStore(storeName, envelope);
}

export async function putManyInStore<T extends { id: string }>(
  storeName: EncryptedStoreName,
  items: T[]
): Promise<void> {
  if (items.length === 0) return;
  await assertDatabaseUnlocked();
  const envelopes = await Promise.all(
    items.map((item) => encryptSensitiveRecord(storeName, item))
  );
  await executeAtomicTransaction([{ storeName, putEnvelopes: envelopes }]);
}

export async function deleteFromStore(
  storeName: EncryptedStoreName,
  id: string
): Promise<void> {
  await assertDatabaseUnlocked();
  if (storeName === 'unitFieldDefinitions') {
    const defs = await getAllFromStore<UnitFieldDefinition>(
      'unitFieldDefinitions'
    );
    const target = defs.find((d) => d.id === id);
    if (target?.scope === 'global') {
      throw new GlobalFieldDeleteAuthError({
        reason: 'pin_required',
        message:
          'Application PIN or passphrase verification is required to delete a global custom field.',
      });
    }
  }
  await executeAtomicTransaction([{ storeName, deleteIds: [id] }]);
}

export async function clearStore(storeName: EncryptedStoreName): Promise<void> {
  await assertDatabaseUnlocked();
  await executeAtomicTransaction([{ storeName, clear: true }]);
}

async function loadProtectedMeta(): Promise<ProtectedAppMeta> {
  await assertDatabaseUnlocked();
  const rows = await getAllFromStore<ProtectedAppMeta>('protectedMeta');
  const existing = rows.find((r) => r.id === 'protected_profile');
  if (!existing) {
    return { ...DEFAULT_PROTECTED_META };
  }
  return { ...DEFAULT_PROTECTED_META, ...existing, id: 'protected_profile' };
}

function splitAppSettings(full: AppSettings): {
  publicPart: PublicAppSettings;
  protectedPart: ProtectedAppMeta;
} {
  const publicPart = sanitizePublicSettings(full);
  const protectedPart: ProtectedAppMeta = {
    id: 'protected_profile',
    setupCompleted: Boolean(full.setupCompleted),
    gridColumns:
      full.gridColumns === 2 || full.gridColumns === 3 || full.gridColumns === 4
        ? full.gridColumns
        : 3,
    activePropertyId: full.activePropertyId ?? null,
    lastExportAt: full.lastExportAt ?? null,
    lastDriveBackupAt: full.lastDriveBackupAt ?? null,
    lastDailySnapshotDate: full.lastDailySnapshotDate ?? null,
    firstDataCreatedAt: full.firstDataCreatedAt ?? null,
  };
  return { publicPart, protectedPart };
}

export async function loadSettings(): Promise<AppSettings> {
  const pub = await assertDatabaseUnlocked();
  const prot = await loadProtectedMeta();
  return {
    ...pub,
    setupCompleted: prot.setupCompleted,
    gridColumns: prot.gridColumns,
    activePropertyId: prot.activePropertyId,
    lastExportAt: prot.lastExportAt,
    lastDriveBackupAt: prot.lastDriveBackupAt,
    lastDailySnapshotDate: prot.lastDailySnapshotDate,
    firstDataCreatedAt: prot.firstDataCreatedAt,
  };
}

export async function saveSettings(next: AppSettings): Promise<void> {
  await assertDatabaseUnlocked();
  const { publicPart, protectedPart } = splitAppSettings(next);
  const metaEnvelope = await encryptSensitiveRecord(
    'protectedMeta',
    protectedPart
  );
  await executeAtomicTransaction(
    [{ storeName: 'protectedMeta', putEnvelopes: [metaEnvelope] }],
    publicPart
  );
}

/**
 * Commits initial PIN/passphrase encryption setup atomically alongside the initial
 * encrypted `protectedMeta` profile record. Requires active DEK in memory.
 */
export async function commitInitialEncryptionSetup(
  publicSettingsWithCrypto: PublicAppSettings
): Promise<void> {
  if (!isEncryptionConfigured(publicSettingsWithCrypto) || !hasActiveEncryptionKey()) {
    throw new EncryptionNotInitializedError(
      'Encryption key material must be initialized before persisting setup.'
    );
  }
  const metaEnvelope = await encryptSensitiveRecord(
    'protectedMeta',
    DEFAULT_PROTECTED_META
  );
  await executeAtomicTransaction(
    [{ storeName: 'protectedMeta', putEnvelopes: [metaEnvelope] }],
    publicSettingsWithCrypto
  );
}

export interface AllAppData {
  properties: Property[];
  units: Unit[];
  tenants: Tenant[];
  leases: Lease[];
  termsHistory: LeaseTermsHistory[];
  monthlyCharges: MonthlyCharge[];
  payments: Payment[];
  photos: PhotoAsset[];
  unitFieldDefinitions: UnitFieldDefinition[];
  unitFieldValues: UnitFieldValue[];
  snapshots: DataSnapshot[];
  settings: AppSettings;
}

export async function loadAllAppData(): Promise<AllAppData> {
  await assertDatabaseUnlocked();
  const [
    properties,
    units,
    tenants,
    leases,
    termsHistory,
    monthlyCharges,
    payments,
    photos,
    unitFieldDefinitions,
    unitFieldValues,
    snapshots,
    settings,
  ] = await Promise.all([
    getAllFromStore<Property>('properties'),
    getAllFromStore<Unit>('units'),
    getAllFromStore<Tenant>('tenants'),
    getAllFromStore<Lease>('leases'),
    getAllFromStore<LeaseTermsHistory>('termsHistory'),
    getAllFromStore<MonthlyCharge>('monthlyCharges'),
    getAllFromStore<Payment>('payments'),
    getAllFromStore<PhotoAsset>('photos'),
    getAllFromStore<UnitFieldDefinition>('unitFieldDefinitions'),
    getAllFromStore<UnitFieldValue>('unitFieldValues'),
    getAllFromStore<DataSnapshot>('snapshots'),
    loadSettings(),
  ]);

  return {
    properties,
    units: units.sort((a, b) => a.sortOrder - b.sortOrder),
    tenants,
    leases,
    termsHistory,
    monthlyCharges,
    payments,
    photos,
    unitFieldDefinitions: sortUnitFieldDefinitions(unitFieldDefinitions),
    unitFieldValues,
    snapshots: snapshots.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    settings,
  };
}

export async function completeBuildingSetupAtomic(params: {
  property: Property;
  units: Unit[];
  nextSettings: AppSettings;
}): Promise<void> {
  await assertDatabaseUnlocked();
  const { publicPart, protectedPart } = splitAppSettings(params.nextSettings);

  // Encrypt all records BEFORE opening IndexedDB transaction
  const [propEnv, unitEnvs, metaEnv] = await Promise.all([
    encryptSensitiveRecord('properties', params.property),
    Promise.all(
      params.units.map((u) => encryptSensitiveRecord('units', u))
    ),
    encryptSensitiveRecord('protectedMeta', protectedPart),
  ]);

  await executeAtomicTransaction(
    [
      { storeName: 'properties', putEnvelopes: [propEnv] },
      { storeName: 'units', putEnvelopes: unitEnvs },
      { storeName: 'protectedMeta', putEnvelopes: [metaEnv] },
    ],
    publicPart
  );
}

export async function loadSampleBuildingAtomic(params: {
  property: Property;
  units: Unit[];
  tenants: Tenant[];
  leases: Lease[];
  termsHistory: LeaseTermsHistory[];
  payments: Payment[];
  nextSettings: AppSettings;
}): Promise<void> {
  await assertDatabaseUnlocked();
  const { publicPart, protectedPart } = splitAppSettings(params.nextSettings);

  const [
    propEnv,
    unitEnvs,
    tenantEnvs,
    leaseEnvs,
    termsEnvs,
    paymentEnvs,
    metaEnv,
  ] = await Promise.all([
    encryptSensitiveRecord('properties', params.property),
    Promise.all(params.units.map((u) => encryptSensitiveRecord('units', u))),
    Promise.all(params.tenants.map((t) => encryptSensitiveRecord('tenants', t))),
    Promise.all(params.leases.map((l) => encryptSensitiveRecord('leases', l))),
    Promise.all(
      params.termsHistory.map((th) => encryptSensitiveRecord('termsHistory', th))
    ),
    Promise.all(
      params.payments.map((p) => encryptSensitiveRecord('payments', p))
    ),
    encryptSensitiveRecord('protectedMeta', protectedPart),
  ]);

  await executeAtomicTransaction(
    [
      { storeName: 'properties', clear: true, putEnvelopes: [propEnv] },
      { storeName: 'units', clear: true, putEnvelopes: unitEnvs },
      { storeName: 'tenants', clear: true, putEnvelopes: tenantEnvs },
      { storeName: 'leases', clear: true, putEnvelopes: leaseEnvs },
      { storeName: 'termsHistory', clear: true, putEnvelopes: termsEnvs },
      { storeName: 'monthlyCharges', clear: true },
      { storeName: 'payments', clear: true, putEnvelopes: paymentEnvs },
      { storeName: 'photos', clear: true },
      { storeName: 'unitFieldDefinitions', clear: true },
      { storeName: 'unitFieldValues', clear: true },
      { storeName: 'protectedMeta', putEnvelopes: [metaEnv] },
    ],
    publicPart
  );
}

export async function deletePropertyCascadeAtomic(params: {
  propertyId: string;
  unitIds: string[];
  leaseIds: string[];
  termsHistoryIds: string[];
  monthlyChargeIds: string[];
  paymentIds: string[];
  orphanTenantIds: string[];
  unitFieldDefinitionIds?: string[];
  unitFieldValueIds?: string[];
  nextSettings: AppSettings;
}): Promise<void> {
  await assertDatabaseUnlocked();

  const [units, defs, values] = await Promise.all([
    getAllFromStore<Unit>('units'),
    getAllFromStore<UnitFieldDefinition>('unitFieldDefinitions'),
    getAllFromStore<UnitFieldValue>('unitFieldValues'),
  ]);
  const unitById = new Map(units.map((u) => [u.id, u]));
  const defById = new Map(defs.map((d) => [d.id, d]));
  const valueById = new Map(values.map((v) => [v.id, v]));

  for (const unitId of params.unitIds) {
    const unit = unitById.get(unitId);
    if (!unit || unit.propertyId !== params.propertyId) {
      throw new Error(
        `Unit "${unitId}" does not belong to property "${params.propertyId}".`
      );
    }
  }

  const propertyUnitIds = new Set(
    units.filter((u) => u.propertyId === params.propertyId).map((u) => u.id)
  );

  const requestedDefIds = Array.from(
    new Set(params.unitFieldDefinitionIds || [])
  );
  for (const defId of requestedDefIds) {
    const def = defById.get(defId);
    if (def?.scope === 'global') {
      throw new GlobalFieldDeleteAuthError({
        reason: 'pin_required',
        message:
          'Global custom-field definitions cannot be deleted during property deletion.',
      });
    }
    if (
      !def ||
      def.scope !== 'unit' ||
      typeof def.unitId !== 'string' ||
      !propertyUnitIds.has(def.unitId)
    ) {
      throw new Error(
        `Custom-field definition "${defId}" does not belong to a unit in property "${params.propertyId}".`
      );
    }
  }

  const requestedValIds = Array.from(new Set(params.unitFieldValueIds || []));
  for (const valId of requestedValIds) {
    const val = valueById.get(valId);
    if (!val || !propertyUnitIds.has(val.unitId)) {
      throw new Error(
        `Custom-field value "${valId}" does not belong to a unit in property "${params.propertyId}".`
      );
    }
  }

  const { publicPart, protectedPart } = splitAppSettings(params.nextSettings);
  const metaEnv = await encryptSensitiveRecord('protectedMeta', protectedPart);

  await executeAtomicTransaction(
    [
      { storeName: 'properties', deleteIds: [params.propertyId] },
      { storeName: 'units', deleteIds: params.unitIds },
      { storeName: 'leases', deleteIds: params.leaseIds },
      { storeName: 'termsHistory', deleteIds: params.termsHistoryIds },
      { storeName: 'monthlyCharges', deleteIds: params.monthlyChargeIds },
      { storeName: 'payments', deleteIds: params.paymentIds },
      { storeName: 'tenants', deleteIds: params.orphanTenantIds },
      {
        storeName: 'unitFieldDefinitions',
        deleteIds: requestedDefIds,
      },
      {
        storeName: 'unitFieldValues',
        deleteIds: requestedValIds,
      },
      { storeName: 'protectedMeta', putEnvelopes: [metaEnv] },
    ],
    publicPart
  );
}

export async function deleteUnitCascadeAtomic(params: {
  unitId: string;
  unitFieldDefinitionIds: string[];
  unitFieldValueIds: string[];
}): Promise<void> {
  await assertDatabaseUnlocked();

  const [defs, values] = await Promise.all([
    getAllFromStore<UnitFieldDefinition>('unitFieldDefinitions'),
    getAllFromStore<UnitFieldValue>('unitFieldValues'),
  ]);
  const defById = new Map(defs.map((d) => [d.id, d]));
  const valueById = new Map(values.map((v) => [v.id, v]));

  const requestedDefIds = Array.from(new Set(params.unitFieldDefinitionIds));
  for (const defId of requestedDefIds) {
    const def = defById.get(defId);
    if (def?.scope === 'global') {
      throw new GlobalFieldDeleteAuthError({
        reason: 'pin_required',
        message:
          'Global custom-field definitions cannot be deleted during unit deletion.',
      });
    }
    if (!def || def.scope !== 'unit' || def.unitId !== params.unitId) {
      throw new Error(
        `Custom-field definition "${defId}" does not belong to unit "${params.unitId}".`
      );
    }
  }

  const requestedValIds = Array.from(new Set(params.unitFieldValueIds));
  for (const valId of requestedValIds) {
    const val = valueById.get(valId);
    if (!val || val.unitId !== params.unitId) {
      throw new Error(
        `Custom-field value "${valId}" does not belong to unit "${params.unitId}".`
      );
    }
  }

  await executeAtomicTransaction([
    { storeName: 'units', deleteIds: [params.unitId] },
    {
      storeName: 'unitFieldDefinitions',
      deleteIds: requestedDefIds,
    },
    { storeName: 'unitFieldValues', deleteIds: requestedValIds },
  ]);
}

export async function restoreUnitCascadeAtomic(params: {
  unit: Unit;
  unitFieldDefinitions: UnitFieldDefinition[];
  unitFieldValues: UnitFieldValue[];
}): Promise<void> {
  await assertDatabaseUnlocked();
  const [unitEnv, defEnvs, valEnvs] = await Promise.all([
    encryptSensitiveRecord('units', params.unit),
    Promise.all(
      params.unitFieldDefinitions.map((d) =>
        encryptSensitiveRecord('unitFieldDefinitions', d)
      )
    ),
    Promise.all(
      params.unitFieldValues.map((v) =>
        encryptSensitiveRecord('unitFieldValues', v)
      )
    ),
  ]);
  await executeAtomicTransaction([
    { storeName: 'units', putEnvelopes: [unitEnv] },
    { storeName: 'unitFieldDefinitions', putEnvelopes: defEnvs },
    { storeName: 'unitFieldValues', putEnvelopes: valEnvs },
  ]);
}

export async function deleteCustomFieldDefinitionAtomic(params: {
  definitionId: string;
  valueIds: string[];
  verificationSecret?: string;
}): Promise<void> {
  const pub = await assertDatabaseUnlocked();
  const [defs, allValues] = await Promise.all([
    getAllFromStore<UnitFieldDefinition>('unitFieldDefinitions'),
    getAllFromStore<UnitFieldValue>('unitFieldValues'),
  ]);
  const targetDef = defs.find((d) => d.id === params.definitionId);
  if (!targetDef) {
    return;
  }

  let nextPublicSettings: PublicAppSettings | undefined;

  if (targetDef.scope === 'global') {
    if (!pub.pinHash || !pub.encryptionMeta) {
      throw new GlobalFieldDeleteAuthError({
        reason: 'not_configured',
        message: 'Application PIN or passphrase is not configured.',
      });
    }

    const nowMs = Date.now();
    const currentLockout = loadPinLockoutState(pub.pinLockout, nowMs);
    const remainingCooldown = getRemainingCooldownSeconds(
      currentLockout,
      nowMs
    );
    if (remainingCooldown > 0) {
      savePinLockoutState(currentLockout);
      throw new GlobalFieldDeleteAuthError({
        reason: 'locked_out',
        remainingSeconds: remainingCooldown,
        lockoutState: currentLockout,
        message: `Too many wrong attempts. Wait ${remainingCooldown}s before trying again.`,
      });
    }

    const candidate = params.verificationSecret;
    if (typeof candidate !== 'string' || candidate.length === 0) {
      throw new GlobalFieldDeleteAuthError({
        reason: 'pin_required',
        lockoutState: currentLockout,
        message:
          'Application PIN or passphrase verification is required to delete a global custom field.',
      });
    }

    const check = await verifyLockSecretCredential(
      candidate,
      pub.pinHash,
      pub.encryptionMeta.secretKind
    );
    if (!check.valid) {
      if (check.malformed) {
        throw new GlobalFieldDeleteAuthError({
          reason: 'malformed',
          lockoutState: currentLockout,
          message: 'Saved lock credential is invalid and cannot be verified.',
        });
      }
      const failNow = Date.now();
      const latestLockout = loadPinLockoutState(pub.pinLockout, failNow);
      const nextLockout = computeNextLockoutState(latestLockout, failNow);
      savePinLockoutState(nextLockout);
      await savePublicSettings({ ...pub, pinLockout: nextLockout });
      const nextRemaining = getRemainingCooldownSeconds(nextLockout, failNow);
      throw new GlobalFieldDeleteAuthError({
        reason: nextRemaining > 0 ? 'locked_out' : 'wrong_secret',
        remainingSeconds: nextRemaining,
        lockoutState: nextLockout,
        message:
          nextRemaining > 0
            ? `Too many wrong attempts. Wait ${nextRemaining}s before trying again.`
            : 'Wrong PIN or passphrase.',
      });
    }

    clearPinLockoutState();
    if (pub.pinLockout) {
      nextPublicSettings = { ...pub, pinLockout: null };
    }
  }

  const verifiedValueIds = Array.from(
    new Set(
      allValues
        .filter((v) => v.fieldId === params.definitionId)
        .map((v) => v.id)
    )
  );

  await executeAtomicTransaction(
    [
      { storeName: 'unitFieldDefinitions', deleteIds: [params.definitionId] },
      { storeName: 'unitFieldValues', deleteIds: verifiedValueIds },
    ],
    nextPublicSettings
  );
}

export const CURRENT_BACKUP_VERSION = 4;

export interface BackupPayloadMetadata {
  version: number;
  databaseSchemaVersion?: number;
  appVersion?: string;
  exportedAt: string;
  includesPhotos: boolean;
  photoCount: number;
  hasCustomFieldsSection: boolean;
  customFieldCounts: {
    definitions: number;
    values: number;
  };
  estimatedBytes: number;
  counts: BackupRecordCounts;
}

export function inspectBackupPayload(
  payload: FullBackupPayload
): BackupPayloadMetadata {
  const version = typeof payload.version === 'number' ? payload.version : 2;
  const includesPhotos =
    typeof payload.includesPhotos === 'boolean'
      ? payload.includesPhotos
      : Array.isArray(payload.photos);
  const photoCount = Array.isArray(payload.photos) ? payload.photos.length : 0;
  const hasCustomFields = hasBackupCustomFieldsSection(payload);
  const defCount = Array.isArray(payload.unitFieldDefinitions)
    ? payload.unitFieldDefinitions.length
    : 0;
  const valCount = Array.isArray(payload.unitFieldValues)
    ? payload.unitFieldValues.length
    : 0;
  let estimatedBytes = 0;
  try {
    estimatedBytes = new TextEncoder().encode(JSON.stringify(payload)).byteLength;
  } catch {
    estimatedBytes = 0;
  }
  return {
    version,
    databaseSchemaVersion: payload.databaseSchemaVersion,
    appVersion: payload.appVersion,
    exportedAt: payload.exportedAt || '',
    includesPhotos,
    photoCount,
    hasCustomFieldsSection: hasCustomFields,
    customFieldCounts: {
      definitions: defCount,
      values: valCount,
    },
    estimatedBytes,
    counts: {
      properties: Array.isArray(payload.properties)
        ? payload.properties.length
        : 0,
      units: Array.isArray(payload.units) ? payload.units.length : 0,
      tenants: Array.isArray(payload.tenants) ? payload.tenants.length : 0,
      leases: Array.isArray(payload.leases) ? payload.leases.length : 0,
      termsHistory: Array.isArray(payload.termsHistory)
        ? payload.termsHistory.length
        : 0,
      monthlyCharges: Array.isArray(payload.monthlyCharges)
        ? payload.monthlyCharges.length
        : 0,
      payments: Array.isArray(payload.payments) ? payload.payments.length : 0,
      photos: photoCount,
    },
  };
}

export async function buildBackupPayload(
  options: boolean | { includePhotos: boolean }
): Promise<FullBackupPayload> {
  const includePhotos =
    typeof options === 'boolean' ? options : Boolean(options.includePhotos);
  const data = await loadAllAppData();
  return {
    version: CURRENT_BACKUP_VERSION,
    databaseSchemaVersion: DB_VERSION,
    appVersion: APP_VERSION,
    exportedAt: new Date().toISOString(),
    includesPhotos: includePhotos,
    properties: data.properties,
    units: data.units,
    tenants: data.tenants,
    leases: data.leases,
    termsHistory: data.termsHistory,
    monthlyCharges: data.monthlyCharges,
    payments: data.payments,
    ...(includePhotos ? { photos: data.photos } : {}),
    unitFieldDefinitions: data.unitFieldDefinitions,
    unitFieldValues: data.unitFieldValues,
    settings: {
      language: data.settings.language,
      banglaNumerals: data.settings.banglaNumerals,
      themeMode: data.settings.themeMode,
      highContrast: data.settings.highContrast,
      gridColumns: data.settings.gridColumns,
      activePropertyId: data.settings.activePropertyId,
      setupCompleted: data.settings.setupCompleted,
    },
  };
}

export async function createSnapshot(
  kind: 'daily' | 'pre_action',
  label: string,
  includePhotos = false
): Promise<DataSnapshot | null> {
  const data = await loadAllAppData();
  if (data.properties.length === 0 && data.units.length === 0) {
    return null;
  }

  const now = new Date();
  const dateKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;

  if (kind === 'daily') {
    const alreadyToday = data.snapshots.some(
      (s) => s.kind === 'daily' && s.dateKey === dateKey
    );
    if (alreadyToday) return null;
  }

  // Daily and pre-action safety snapshots default to ledger/text records
  // to stay lightweight within browser IndexedDB quotas, recorded explicitly via includesPhotos.
  const payload = await buildBackupPayload({ includePhotos });
  const snapshot: DataSnapshot = {
    id: `snap_${kind}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    kind,
    label,
    dateKey,
    createdAt: now.toISOString(),
    payload,
  };

  const snapEnv = await encryptSensitiveRecord('snapshots', snapshot);

  const allSnapshots = [snapshot, ...data.snapshots].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );
  const dailies = allSnapshots.filter((s) => s.kind === 'daily');
  const preActions = allSnapshots.filter((s) => s.kind === 'pre_action');
  const toDeleteIds = [...dailies.slice(7), ...preActions.slice(10)].map(
    (old) => old.id
  );

  await executeAtomicTransaction([
    {
      storeName: 'snapshots',
      putEnvelopes: [snapEnv],
      deleteIds: toDeleteIds,
    },
  ]);

  return snapshot;
}

export interface RestoreBackupOptions {
  /**
   * When restoring a backup that does NOT include photos, existing device photos
   * are preserved by default. Set to `true` ONLY after explicit user confirmation.
   */
  clearExistingPhotosIfMissing?: boolean;
  /**
   * When restoring an older backup (v1–v3) that omits unit custom-field sections,
   * existing matching unit custom fields and values are preserved by default.
   * Set to `true` ONLY after explicit user confirmation.
   */
  clearExistingCustomFieldsIfMissing?: boolean;
}

export async function restoreFromBackupPayload(
  payload: FullBackupPayload,
  preserveSecuritySettings = true,
  options?: RestoreBackupOptions
): Promise<void> {
  // Enforce fail-closed lock/init check first so locked callers never leak validation hints
  const currentSettings = await loadSettings();

  // Strictly validate & migrate payload BEFORE touching any IndexedDB stores
  const { payload: validated, hasCustomFieldsSection } =
    migrateBackupPayloadToV4(payload);
  const firstPropId = validated.properties[0]?.id || null;

  const restoredSettings: AppSettings = {
    ...DEFAULT_SETTINGS,
    ...(preserveSecuritySettings
      ? {
          pinHash: currentSettings.pinHash,
          pinLockout: currentSettings.pinLockout,
          encryptionMeta: currentSettings.encryptionMeta,
          webauthnMeta: currentSettings.webauthnMeta ?? null,
          autoLockMinutes: currentSettings.autoLockMinutes,
          lastExportAt: currentSettings.lastExportAt,
          lastDriveBackupAt: currentSettings.lastDriveBackupAt,
        }
      : {
          pinHash: currentSettings.pinHash,
          pinLockout: currentSettings.pinLockout,
          encryptionMeta: currentSettings.encryptionMeta,
          webauthnMeta: currentSettings.webauthnMeta ?? null,
          autoLockMinutes: currentSettings.autoLockMinutes,
        }),
    language: validated.settings?.language || currentSettings.language,
    banglaNumerals:
      validated.settings?.banglaNumerals ?? currentSettings.banglaNumerals,
    themeMode: validated.settings?.themeMode || currentSettings.themeMode,
    highContrast: validated.settings?.highContrast ?? currentSettings.highContrast,
    gridColumns: validated.settings?.gridColumns || currentSettings.gridColumns,
    activePropertyId: validated.settings?.activePropertyId || firstPropId,
    setupCompleted: validated.properties.length > 0,
    firstDataCreatedAt:
      currentSettings.firstDataCreatedAt || new Date().toISOString(),
  };

  const { publicPart, protectedPart } = splitAppSettings(restoredSettings);
  const backupIncludesPhotos =
    typeof validated.includesPhotos === 'boolean'
      ? validated.includesPhotos
      : Array.isArray(validated.photos);

  // Determine resulting custom field definitions & values cleanly:
  // - v4 backups with custom-field sections replace both stores cleanly (including explicit []).
  // - Older v1–v3 backups preserve matching units' custom fields/values + global definitions
  //   unless the user explicitly opts in to clearing them.
  let targetCustomDefs: UnitFieldDefinition[] = [];
  let targetCustomVals: UnitFieldValue[] = [];
  if (hasCustomFieldsSection) {
    targetCustomDefs = validated.unitFieldDefinitions || [];
    targetCustomVals = validated.unitFieldValues || [];
  } else if (options?.clearExistingCustomFieldsIfMissing !== true) {
    const [existingDefs, existingVals] = await Promise.all([
      getAllFromStore<UnitFieldDefinition>('unitFieldDefinitions'),
      getAllFromStore<UnitFieldValue>('unitFieldValues'),
    ]);
    const restoredUnitIds = new Set(validated.units.map((u) => u.id));
    targetCustomDefs = existingDefs.filter(
      (def) =>
        def.scope === 'global' ||
        (def.scope === 'unit' &&
          typeof def.unitId === 'string' &&
          restoredUnitIds.has(def.unitId))
    );
    const keptDefIds = new Set(targetCustomDefs.map((d) => d.id));
    targetCustomVals = existingVals.filter(
      (val) => restoredUnitIds.has(val.unitId) && keptDefIds.has(val.fieldId)
    );
  }

  // Encrypt all validated collections OUTSIDE IndexedDB transaction first
  const [
    propEnvs,
    unitEnvs,
    tenantEnvs,
    leaseEnvs,
    termsEnvs,
    chargeEnvs,
    paymentEnvs,
    photoEnvs,
    customDefEnvs,
    customValEnvs,
    metaEnv,
  ] = await Promise.all([
    Promise.all(
      validated.properties.map((p) => encryptSensitiveRecord('properties', p))
    ),
    Promise.all(
      validated.units.map((u) => encryptSensitiveRecord('units', u))
    ),
    Promise.all(
      validated.tenants.map((t) => encryptSensitiveRecord('tenants', t))
    ),
    Promise.all(
      validated.leases.map((l) => encryptSensitiveRecord('leases', l))
    ),
    Promise.all(
      validated.termsHistory.map((th) =>
        encryptSensitiveRecord('termsHistory', th)
      )
    ),
    Promise.all(
      validated.monthlyCharges.map((mc) =>
        encryptSensitiveRecord('monthlyCharges', mc)
      )
    ),
    Promise.all(
      validated.payments.map((pay) => encryptSensitiveRecord('payments', pay))
    ),
    backupIncludesPhotos
      ? Promise.all(
          (validated.photos || []).map((ph) =>
            encryptSensitiveRecord('photos', ph)
          )
        )
      : Promise.resolve(null),
    Promise.all(
      targetCustomDefs.map((def) =>
        encryptSensitiveRecord('unitFieldDefinitions', def)
      )
    ),
    Promise.all(
      targetCustomVals.map((val) =>
        encryptSensitiveRecord('unitFieldValues', val)
      )
    ),
    encryptSensitiveRecord('protectedMeta', protectedPart),
  ]);

  const photoOps: AtomicStoreOp[] = backupIncludesPhotos
    ? [
        {
          storeName: 'photos',
          clear: true,
          putEnvelopes: photoEnvs || [],
        },
      ]
    : options?.clearExistingPhotosIfMissing === true
      ? [{ storeName: 'photos', clear: true }]
      : [];

  const ops: AtomicStoreOp[] = [
    { storeName: 'properties', clear: true, putEnvelopes: propEnvs },
    { storeName: 'units', clear: true, putEnvelopes: unitEnvs },
    { storeName: 'tenants', clear: true, putEnvelopes: tenantEnvs },
    { storeName: 'leases', clear: true, putEnvelopes: leaseEnvs },
    { storeName: 'termsHistory', clear: true, putEnvelopes: termsEnvs },
    { storeName: 'monthlyCharges', clear: true, putEnvelopes: chargeEnvs },
    { storeName: 'payments', clear: true, putEnvelopes: paymentEnvs },
    {
      storeName: 'unitFieldDefinitions',
      clear: true,
      putEnvelopes: customDefEnvs,
    },
    { storeName: 'unitFieldValues', clear: true, putEnvelopes: customValEnvs },
    ...photoOps,
    { storeName: 'protectedMeta', putEnvelopes: [metaEnv] },
  ];

  await executeAtomicTransaction(ops, publicPart);
}

export async function resetAllAppData(): Promise<void> {
  clearActiveEncryptionKey();
  clearPinLockoutState();
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(ALL_STORES, 'readwrite');
    for (const storeName of ALL_STORES) {
      tx.objectStore(storeName).clear();
    }
    tx.objectStore('settings').put({ ...DEFAULT_PUBLIC_SETTINGS });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Reset aborted'));
  });
}
