import {
  type FullBackupPayload,
  type Lease,
  type LeaseTermsHistory,
  type MonthlyCharge,
  type Payment,
  type PhotoAsset,
  type Property,
  type Tenant,
  type Unit,
  type UnitFieldDefinition,
  type UnitFieldValue,
} from '../types/ledger';
import {
  normalizeCustomFieldName,
  UNIT_FIELD_NAME_MAX_LENGTH,
  UNIT_FIELD_VALUE_MAX_LENGTH,
} from './unitCustomFields';

export interface BackupRecordCounts {
  properties: number;
  units: number;
  tenants: number;
  leases: number;
  termsHistory: number;
  monthlyCharges: number;
  payments: number;
  photos: number;
}

export const BACKUP_LIMITS = {
  MAX_BACKUP_FILE_BYTES: 25 * 1024 * 1024, // 25 MB
  MAX_SINGLE_PHOTO_BYTES: 2 * 1024 * 1024, // 2 MB
  MAX_PROPERTIES: 200,
  MAX_UNITS: 5_000,
  MAX_TENANTS: 10_000,
  MAX_LEASES: 15_000,
  MAX_TERMS_HISTORY: 50_000,
  MAX_MONTHLY_CHARGES: 50_000,
  MAX_PAYMENTS: 100_000,
  MAX_PHOTOS: 5_000,
  MAX_UNIT_FIELD_DEFINITIONS: 2_000,
  MAX_UNIT_FIELD_VALUES: 50_000,
  MAX_TOTAL_RECORDS: 200_000,
  MAX_MONETARY_AMOUNT: 100_000_000,
  MIN_OPENING_BALANCE: -100_000_000,
  MAX_RECEIPT_PHOTOS_PER_PAYMENT: 20,
} as const;

export const MIN_SUPPORTED_BACKUP_VERSION = 1;
export const MAX_SUPPORTED_BACKUP_VERSION = 4;

export type BackupValidationErrorCode =
  | 'file_too_large'
  | 'invalid_json'
  | 'invalid_format'
  | 'unsupported_version'
  | 'missing_required_section'
  | 'too_many_records'
  | 'duplicate_id'
  | 'invalid_record'
  | 'invalid_date'
  | 'invalid_amount'
  | 'invalid_reference'
  | 'invalid_photo'
  | 'photo_too_large';

export class BackupValidationError extends Error {
  readonly code: BackupValidationErrorCode;
  readonly store?: string;
  readonly recordId?: string;
  readonly field?: string;

  constructor(params: {
    code: BackupValidationErrorCode;
    message: string;
    store?: string;
    recordId?: string;
    field?: string;
  }) {
    super(params.message);
    this.name = 'BackupValidationError';
    this.code = params.code;
    this.store = params.store;
    this.recordId = params.recordId;
    this.field = params.field;
  }
}

const YEAR_MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;
const ISO_DATE_RE = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const PHOTO_DATA_URL_RE =
  /^data:image\/(jpeg|jpg|png|webp|gif);base64,([A-Za-z0-9+/=]+)$/i;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function assertNoForbiddenKeys(
  obj: Record<string, unknown>,
  store?: string
): void {
  for (const key of Object.keys(obj)) {
    if (FORBIDDEN_KEYS.has(key)) {
      throw new BackupValidationError({
        code: 'invalid_format',
        store,
        field: key,
        message: `Backup contains forbidden key "${key}".`,
      });
    }
  }
}

function readRequiredId(
  obj: Record<string, unknown>,
  field: string,
  store: string,
  recordId?: string
): string {
  const val = obj[field];
  if (typeof val !== 'string' || val.trim().length === 0 || val.length > 160) {
    throw new BackupValidationError({
      code: 'invalid_record',
      store,
      recordId,
      field,
      message: `Invalid or missing identifier "${field}" in ${store}.`,
    });
  }
  return val.trim();
}

function readOptionalId(
  obj: Record<string, unknown>,
  field: string,
  store: string,
  recordId: string
): string | undefined {
  const val = obj[field];
  if (val === undefined || val === null || val === '') return undefined;
  if (typeof val !== 'string' || val.trim().length === 0 || val.length > 160) {
    throw new BackupValidationError({
      code: 'invalid_record',
      store,
      recordId,
      field,
      message: `Invalid reference identifier "${field}" in ${store} (${recordId}).`,
    });
  }
  return val.trim();
}

function readRequiredText(
  obj: Record<string, unknown>,
  field: string,
  store: string,
  recordId: string,
  maxLength = 250
): string {
  const val = obj[field];
  if (typeof val !== 'string' || val.trim().length === 0 || val.length > maxLength) {
    throw new BackupValidationError({
      code: 'invalid_record',
      store,
      recordId,
      field,
      message: `Missing or invalid text field "${field}" in ${store} (${recordId}).`,
    });
  }
  return val.trim();
}

function readStringField(
  obj: Record<string, unknown>,
  field: string,
  store: string,
  recordId: string,
  maxLength = 500
): string {
  const val = obj[field];
  if (typeof val !== 'string' || val.length > maxLength) {
    throw new BackupValidationError({
      code: 'invalid_record',
      store,
      recordId,
      field,
      message: `Invalid string field "${field}" in ${store} (${recordId}).`,
    });
  }
  return val;
}

function readOptionalStringField(
  obj: Record<string, unknown>,
  field: string,
  store: string,
  recordId: string,
  maxLength = 1000
): string | undefined {
  const val = obj[field];
  if (val === undefined || val === null) return undefined;
  if (typeof val !== 'string' || val.length > maxLength) {
    throw new BackupValidationError({
      code: 'invalid_record',
      store,
      recordId,
      field,
      message: `Invalid optional string "${field}" in ${store} (${recordId}).`,
    });
  }
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function isValidYearMonth(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = YEAR_MONTH_RE.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  return year >= 1970 && year <= 2100;
}

export function isValidCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = ISO_DATE_RE.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1970 || year > 2100) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

export function isValidTimestamp(value: unknown): value is string {
  if (typeof value !== 'string' || value.trim().length === 0) return false;
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return false;
  const year = new Date(ms).getUTCFullYear();
  return year >= 1970 && year <= 2100;
}

function readYearMonth(
  obj: Record<string, unknown>,
  field: string,
  store: string,
  recordId: string
): string {
  const val = obj[field];
  if (!isValidYearMonth(val)) {
    throw new BackupValidationError({
      code: 'invalid_date',
      store,
      recordId,
      field,
      message: `Invalid month "${field}" (expected YYYY-MM) in ${store} (${recordId}).`,
    });
  }
  return val;
}

function readCalendarDate(
  obj: Record<string, unknown>,
  field: string,
  store: string,
  recordId: string
): string {
  const val = obj[field];
  if (!isValidCalendarDate(val)) {
    throw new BackupValidationError({
      code: 'invalid_date',
      store,
      recordId,
      field,
      message: `Invalid calendar date "${field}" (expected YYYY-MM-DD) in ${store} (${recordId}).`,
    });
  }
  return val;
}

function readOptionalCalendarDate(
  obj: Record<string, unknown>,
  field: string,
  store: string,
  recordId: string
): string | undefined {
  const val = obj[field];
  if (val === undefined || val === null || val === '') return undefined;
  if (!isValidCalendarDate(val)) {
    throw new BackupValidationError({
      code: 'invalid_date',
      store,
      recordId,
      field,
      message: `Invalid optional date "${field}" in ${store} (${recordId}).`,
    });
  }
  return val;
}

function readTimestamp(
  obj: Record<string, unknown>,
  field: string,
  store: string,
  recordId?: string
): string {
  const val = obj[field];
  if (!isValidTimestamp(val)) {
    throw new BackupValidationError({
      code: 'invalid_date',
      store,
      recordId,
      field,
      message: `Invalid timestamp "${field}" in ${store}${recordId ? ` (${recordId})` : ''}.`,
    });
  }
  return val;
}

function readFiniteAmount(
  obj: Record<string, unknown>,
  field: string,
  store: string,
  recordId: string,
  minValue: number,
  maxValue = BACKUP_LIMITS.MAX_MONETARY_AMOUNT
): number {
  const val = obj[field];
  if (
    typeof val !== 'number' ||
    !Number.isSafeInteger(val) ||
    val < minValue ||
    val > maxValue
  ) {
    throw new BackupValidationError({
      code: 'invalid_amount',
      store,
      recordId,
      field,
      message: `Invalid monetary value "${field}" in ${store} (${recordId}).`,
    });
  }
  return val;
}

function readOptionalNonNegativeAmount(
  obj: Record<string, unknown>,
  field: string,
  store: string,
  recordId: string
): number | undefined {
  const val = obj[field];
  if (val === undefined || val === null) return undefined;
  return readFiniteAmount(obj, field, store, recordId, 0);
}

function readRequiredArray(
  root: Record<string, unknown>,
  storeName: string,
  maxItems: number
): unknown[] {
  const arr = root[storeName];
  if (!Array.isArray(arr)) {
    throw new BackupValidationError({
      code: 'missing_required_section',
      store: storeName,
      message: `Backup is missing required "${storeName}" list.`,
    });
  }
  if (arr.length > maxItems) {
    throw new BackupValidationError({
      code: 'too_many_records',
      store: storeName,
      message: `"${storeName}" exceeds maximum allowed limit (${maxItems}).`,
    });
  }
  return arr;
}

function estimateBase64Bytes(base64Body: string): number {
  const len = base64Body.length;
  let padding = 0;
  if (base64Body.endsWith('==')) padding = 2;
  else if (base64Body.endsWith('=')) padding = 1;
  return Math.max(0, Math.floor((len * 3) / 4) - padding);
}

export function validateBackupFileSize(byteLength: number): void {
  if (
    typeof byteLength !== 'number' ||
    !Number.isFinite(byteLength) ||
    byteLength < 0
  ) {
    throw new BackupValidationError({
      code: 'invalid_format',
      message: 'Invalid backup file size.',
    });
  }
  if (byteLength > BACKUP_LIMITS.MAX_BACKUP_FILE_BYTES) {
    throw new BackupValidationError({
      code: 'file_too_large',
      message: `Backup file exceeds maximum allowed size (${Math.round(
        BACKUP_LIMITS.MAX_BACKUP_FILE_BYTES / (1024 * 1024)
      )} MB).`,
    });
  }
}

export function parseAndValidateBackupJson(rawText: string): FullBackupPayload {
  if (typeof rawText !== 'string') {
    throw new BackupValidationError({
      code: 'invalid_json',
      message: 'Backup content is not readable text.',
    });
  }
  const byteSize = new TextEncoder().encode(rawText).byteLength;
  validateBackupFileSize(byteSize);

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new BackupValidationError({
      code: 'invalid_json',
      message: 'Backup file is not valid JSON.',
    });
  }
  return validateBackupPayload(parsed);
}

export function validateBackupPayload(raw: unknown): FullBackupPayload {
  if (!isPlainObject(raw)) {
    throw new BackupValidationError({
      code: 'invalid_format',
      message: 'Backup root must be a JSON object.',
    });
  }
  assertNoForbiddenKeys(raw, 'backup');

  const version = raw.version;
  if (
    typeof version !== 'number' ||
    !Number.isSafeInteger(version) ||
    version < MIN_SUPPORTED_BACKUP_VERSION ||
    version > MAX_SUPPORTED_BACKUP_VERSION
  ) {
    throw new BackupValidationError({
      code: 'unsupported_version',
      field: 'version',
      message: `Unsupported backup version: ${String(version)}.`,
    });
  }

  const exportedAt = readTimestamp(raw, 'exportedAt', 'backup');

  let databaseSchemaVersion: number | undefined;
  if (raw.databaseSchemaVersion !== undefined) {
    if (
      typeof raw.databaseSchemaVersion !== 'number' ||
      !Number.isSafeInteger(raw.databaseSchemaVersion) ||
      raw.databaseSchemaVersion < 1 ||
      raw.databaseSchemaVersion > 100
    ) {
      throw new BackupValidationError({
        code: 'invalid_format',
        field: 'databaseSchemaVersion',
        message: 'Backup "databaseSchemaVersion" must be a positive integer.',
      });
    }
    databaseSchemaVersion = raw.databaseSchemaVersion;
  }

  let appVersion: string | undefined;
  if (raw.appVersion !== undefined) {
    if (
      typeof raw.appVersion !== 'string' ||
      raw.appVersion.trim().length === 0 ||
      raw.appVersion.length > 64
    ) {
      throw new BackupValidationError({
        code: 'invalid_format',
        field: 'appVersion',
        message: 'Backup "appVersion" must be a valid version string.',
      });
    }
    appVersion = raw.appVersion.trim();
  }

  let includesPhotos: boolean | undefined;
  if (raw.includesPhotos !== undefined) {
    if (typeof raw.includesPhotos !== 'boolean') {
      throw new BackupValidationError({
        code: 'invalid_format',
        field: 'includesPhotos',
        message: 'Backup "includesPhotos" flag must be a boolean.',
      });
    }
    includesPhotos = raw.includesPhotos;
  }

  const rawProps = readRequiredArray(
    raw,
    'properties',
    BACKUP_LIMITS.MAX_PROPERTIES
  );
  if (rawProps.length === 0) {
    throw new BackupValidationError({
      code: 'missing_required_section',
      store: 'properties',
      message: 'Backup must contain at least one property.',
    });
  }
  const rawUnits = readRequiredArray(raw, 'units', BACKUP_LIMITS.MAX_UNITS);
  const rawTenants = readRequiredArray(
    raw,
    'tenants',
    BACKUP_LIMITS.MAX_TENANTS
  );
  const rawLeases = readRequiredArray(raw, 'leases', BACKUP_LIMITS.MAX_LEASES);
  const rawTerms = readRequiredArray(
    raw,
    'termsHistory',
    BACKUP_LIMITS.MAX_TERMS_HISTORY
  );
  const rawCharges = readRequiredArray(
    raw,
    'monthlyCharges',
    BACKUP_LIMITS.MAX_MONTHLY_CHARGES
  );
  const rawPayments = readRequiredArray(
    raw,
    'payments',
    BACKUP_LIMITS.MAX_PAYMENTS
  );

  // Photos section validation
  let rawPhotos: unknown[] | undefined;
  if (includesPhotos === true) {
    rawPhotos = readRequiredArray(raw, 'photos', BACKUP_LIMITS.MAX_PHOTOS);
  } else if (includesPhotos === false) {
    if (raw.photos !== undefined) {
      if (!Array.isArray(raw.photos) || raw.photos.length > 0) {
        throw new BackupValidationError({
          code: 'invalid_format',
          store: 'photos',
          message: 'Backup marks includesPhotos=false but contains photo items.',
        });
      }
    }
  } else if (raw.photos !== undefined) {
    if (!Array.isArray(raw.photos)) {
      throw new BackupValidationError({
        code: 'invalid_format',
        store: 'photos',
        message: 'Backup "photos" section must be an array.',
      });
    }
    if (raw.photos.length > BACKUP_LIMITS.MAX_PHOTOS) {
      throw new BackupValidationError({
        code: 'too_many_records',
        store: 'photos',
        message: `"photos" exceeds maximum allowed limit (${BACKUP_LIMITS.MAX_PHOTOS}).`,
      });
    }
    rawPhotos = raw.photos;
  }

  // Optional custom-field sections (omitted in v1-v3 backups; explicitly present in v4+)
  let rawCustomDefs: unknown[] | undefined;
  if (raw.unitFieldDefinitions !== undefined) {
    if (!Array.isArray(raw.unitFieldDefinitions)) {
      throw new BackupValidationError({
        code: 'invalid_format',
        store: 'unitFieldDefinitions',
        message: 'Backup "unitFieldDefinitions" section must be an array.',
      });
    }
    if (
      raw.unitFieldDefinitions.length >
      BACKUP_LIMITS.MAX_UNIT_FIELD_DEFINITIONS
    ) {
      throw new BackupValidationError({
        code: 'too_many_records',
        store: 'unitFieldDefinitions',
        message: `"unitFieldDefinitions" exceeds maximum allowed limit (${BACKUP_LIMITS.MAX_UNIT_FIELD_DEFINITIONS}).`,
      });
    }
    rawCustomDefs = raw.unitFieldDefinitions;
  }

  let rawCustomValues: unknown[] | undefined;
  if (raw.unitFieldValues !== undefined) {
    if (!Array.isArray(raw.unitFieldValues)) {
      throw new BackupValidationError({
        code: 'invalid_format',
        store: 'unitFieldValues',
        message: 'Backup "unitFieldValues" section must be an array.',
      });
    }
    if (raw.unitFieldValues.length > BACKUP_LIMITS.MAX_UNIT_FIELD_VALUES) {
      throw new BackupValidationError({
        code: 'too_many_records',
        store: 'unitFieldValues',
        message: `"unitFieldValues" exceeds maximum allowed limit (${BACKUP_LIMITS.MAX_UNIT_FIELD_VALUES}).`,
      });
    }
    rawCustomValues = raw.unitFieldValues;
  }

  if (rawCustomDefs !== undefined && rawCustomValues === undefined) {
    throw new BackupValidationError({
      code: 'missing_required_section',
      store: 'unitFieldValues',
      message:
        'Backup has an incomplete custom-field section: "unitFieldDefinitions" is present without "unitFieldValues".',
    });
  }

  if (rawCustomValues !== undefined && rawCustomDefs === undefined) {
    throw new BackupValidationError({
      code: 'missing_required_section',
      store: 'unitFieldDefinitions',
      message:
        'Backup has an incomplete custom-field section: "unitFieldValues" is present without "unitFieldDefinitions".',
    });
  }

  const totalCount =
    rawProps.length +
    rawUnits.length +
    rawTenants.length +
    rawLeases.length +
    rawTerms.length +
    rawCharges.length +
    rawPayments.length +
    (rawPhotos?.length ?? 0) +
    (rawCustomDefs?.length ?? 0) +
    (rawCustomValues?.length ?? 0);
  if (totalCount > BACKUP_LIMITS.MAX_TOTAL_RECORDS) {
    throw new BackupValidationError({
      code: 'too_many_records',
      message: `Total backup records (${totalCount}) exceed maximum allowed limit (${BACKUP_LIMITS.MAX_TOTAL_RECORDS}).`,
    });
  }

  // 1. Validate Properties
  const properties: Property[] = [];
  const propertyIds = new Set<string>();
  for (const item of rawProps) {
    if (!isPlainObject(item)) {
      throw new BackupValidationError({
        code: 'invalid_record',
        store: 'properties',
        message: 'Property entry must be an object.',
      });
    }
    assertNoForbiddenKeys(item, 'properties');
    const id = readRequiredId(item, 'id', 'properties');
    if (propertyIds.has(id)) {
      throw new BackupValidationError({
        code: 'duplicate_id',
        store: 'properties',
        recordId: id,
        message: `Duplicate property ID "${id}".`,
      });
    }
    propertyIds.add(id);
    const name = readRequiredText(item, 'name', 'properties', id, 200);
    const address =
      item.address === undefined
        ? ''
        : readStringField(item, 'address', 'properties', id, 400);
    const createdAt = readTimestamp(item, 'createdAt', 'properties', id);
    properties.push({ id, name, address, createdAt });
  }

  // 2. Validate Units -> Property reference
  const units: Unit[] = [];
  const unitById = new Map<string, Unit>();
  for (const item of rawUnits) {
    if (!isPlainObject(item)) {
      throw new BackupValidationError({
        code: 'invalid_record',
        store: 'units',
        message: 'Unit entry must be an object.',
      });
    }
    assertNoForbiddenKeys(item, 'units');
    const id = readRequiredId(item, 'id', 'units');
    if (unitById.has(id)) {
      throw new BackupValidationError({
        code: 'duplicate_id',
        store: 'units',
        recordId: id,
        message: `Duplicate unit ID "${id}".`,
      });
    }
    const propertyId = readRequiredId(item, 'propertyId', 'units', id);
    if (!propertyIds.has(propertyId)) {
      throw new BackupValidationError({
        code: 'invalid_reference',
        store: 'units',
        recordId: id,
        field: 'propertyId',
        message: `Unit "${id}" references unknown property "${propertyId}".`,
      });
    }
    const name = readRequiredText(item, 'name', 'units', id, 120);
    const sortOrder = item.sortOrder;
    if (
      typeof sortOrder !== 'number' ||
      !Number.isSafeInteger(sortOrder) ||
      sortOrder < 0 ||
      sortOrder > 100_000
    ) {
      throw new BackupValidationError({
        code: 'invalid_record',
        store: 'units',
        recordId: id,
        field: 'sortOrder',
        message: `Unit "${id}" has invalid sortOrder.`,
      });
    }
    if (typeof item.isHidden !== 'boolean') {
      throw new BackupValidationError({
        code: 'invalid_record',
        store: 'units',
        recordId: id,
        field: 'isHidden',
        message: `Unit "${id}" has invalid isHidden flag.`,
      });
    }
    const cleanUnit: Unit = {
      id,
      propertyId,
      name,
      sortOrder,
      isHidden: item.isHidden,
    };
    unitById.set(id, cleanUnit);
    units.push(cleanUnit);
  }

  // 3. Validate Photos (before checking photo references from Tenants & Payments)
  let photos: PhotoAsset[] | undefined;
  const photoIds = new Set<string>();
  let totalPhotoBytes = 0;
  if (rawPhotos !== undefined) {
    photos = [];
    for (const item of rawPhotos) {
      if (!isPlainObject(item)) {
        throw new BackupValidationError({
          code: 'invalid_photo',
          store: 'photos',
          message: 'Photo entry must be an object.',
        });
      }
      assertNoForbiddenKeys(item, 'photos');
      const id = readRequiredId(item, 'id', 'photos');
      if (photoIds.has(id)) {
        throw new BackupValidationError({
          code: 'duplicate_id',
          store: 'photos',
          recordId: id,
          message: `Duplicate photo ID "${id}".`,
        });
      }
      photoIds.add(id);

      const dataUrl = item.dataUrl;
      if (typeof dataUrl !== 'string') {
        throw new BackupValidationError({
          code: 'invalid_photo',
          store: 'photos',
          recordId: id,
          field: 'dataUrl',
          message: `Photo "${id}" is missing image data.`,
        });
      }
      const match = PHOTO_DATA_URL_RE.exec(dataUrl);
      if (!match) {
        throw new BackupValidationError({
          code: 'invalid_photo',
          store: 'photos',
          recordId: id,
          field: 'dataUrl',
          message: `Photo "${id}" must be a valid raster image data URL (JPEG, PNG, WebP, or GIF).`,
        });
      }
      const actualBytes = estimateBase64Bytes(match[2]);
      if (actualBytes <= 0) {
        throw new BackupValidationError({
          code: 'invalid_photo',
          store: 'photos',
          recordId: id,
          field: 'dataUrl',
          message: `Photo "${id}" contains empty image data.`,
        });
      }
      if (actualBytes > BACKUP_LIMITS.MAX_SINGLE_PHOTO_BYTES) {
        throw new BackupValidationError({
          code: 'photo_too_large',
          store: 'photos',
          recordId: id,
          field: 'dataUrl',
          message: `Photo "${id}" exceeds maximum allowed photo size (${Math.round(
            BACKUP_LIMITS.MAX_SINGLE_PHOTO_BYTES / (1024 * 1024)
          )} MB).`,
        });
      }
      totalPhotoBytes += actualBytes;
      if (totalPhotoBytes > BACKUP_LIMITS.MAX_BACKUP_FILE_BYTES) {
        throw new BackupValidationError({
          code: 'file_too_large',
          store: 'photos',
          recordId: id,
          field: 'dataUrl',
          message: 'Combined photo data exceeds maximum allowed backup size.',
        });
      }
      const sizeBytes = item.sizeBytes;
      if (
        typeof sizeBytes !== 'number' ||
        !Number.isFinite(sizeBytes) ||
        sizeBytes <= 0
      ) {
        throw new BackupValidationError({
          code: 'invalid_photo',
          store: 'photos',
          recordId: id,
          field: 'sizeBytes',
          message: `Photo "${id}" has invalid sizeBytes.`,
        });
      }
      if (sizeBytes > BACKUP_LIMITS.MAX_SINGLE_PHOTO_BYTES) {
        throw new BackupValidationError({
          code: 'photo_too_large',
          store: 'photos',
          recordId: id,
          field: 'sizeBytes',
          message: `Photo "${id}" sizeBytes exceeds maximum allowed photo size.`,
        });
      }
      const createdAt = readTimestamp(item, 'createdAt', 'photos', id);
      photos.push({
        id,
        dataUrl,
        sizeBytes: Math.round(sizeBytes),
        createdAt,
      });
    }
  }

  const backupHasPhotosSection = photos !== undefined;

  // 4. Validate Tenants
  const tenants: Tenant[] = [];
  const tenantIds = new Set<string>();
  for (const item of rawTenants) {
    if (!isPlainObject(item)) {
      throw new BackupValidationError({
        code: 'invalid_record',
        store: 'tenants',
        message: 'Tenant entry must be an object.',
      });
    }
    assertNoForbiddenKeys(item, 'tenants');
    const id = readRequiredId(item, 'id', 'tenants');
    if (tenantIds.has(id)) {
      throw new BackupValidationError({
        code: 'duplicate_id',
        store: 'tenants',
        recordId: id,
        message: `Duplicate tenant ID "${id}".`,
      });
    }
    tenantIds.add(id);
    const name = readRequiredText(item, 'name', 'tenants', id, 200);
    const nidNumber =
      item.nidNumber === undefined
        ? ''
        : readStringField(item, 'nidNumber', 'tenants', id, 64);
    const phone =
      item.phone === undefined
        ? ''
        : readStringField(item, 'phone', 'tenants', id, 64);
    const permanentAddress =
      item.permanentAddress === undefined
        ? ''
        : readStringField(item, 'permanentAddress', 'tenants', id, 500);
    const photoId = readOptionalId(item, 'photoId', 'tenants', id);
    if (photoId && backupHasPhotosSection && !photoIds.has(photoId)) {
      throw new BackupValidationError({
        code: 'invalid_reference',
        store: 'tenants',
        recordId: id,
        field: 'photoId',
        message: `Tenant "${id}" references missing photo "${photoId}".`,
      });
    }
    tenants.push({
      id,
      name,
      nidNumber,
      phone,
      permanentAddress,
      ...(photoId ? { photoId } : {}),
    });
  }

  // 5. Validate Leases -> Unit & Tenant references
  const leases: Lease[] = [];
  const leaseById = new Map<string, Lease>();
  for (const item of rawLeases) {
    if (!isPlainObject(item)) {
      throw new BackupValidationError({
        code: 'invalid_record',
        store: 'leases',
        message: 'Lease entry must be an object.',
      });
    }
    assertNoForbiddenKeys(item, 'leases');
    const id = readRequiredId(item, 'id', 'leases');
    if (leaseById.has(id)) {
      throw new BackupValidationError({
        code: 'duplicate_id',
        store: 'leases',
        recordId: id,
        message: `Duplicate lease ID "${id}".`,
      });
    }
    const unitId = readRequiredId(item, 'unitId', 'leases', id);
    if (!unitById.has(unitId)) {
      throw new BackupValidationError({
        code: 'invalid_reference',
        store: 'leases',
        recordId: id,
        field: 'unitId',
        message: `Lease "${id}" references unknown unit "${unitId}".`,
      });
    }
    const tenantId = readRequiredId(item, 'tenantId', 'leases', id);
    if (!tenantIds.has(tenantId)) {
      throw new BackupValidationError({
        code: 'invalid_reference',
        store: 'leases',
        recordId: id,
        field: 'tenantId',
        message: `Lease "${id}" references unknown tenant "${tenantId}".`,
      });
    }

    const startDate = readCalendarDate(item, 'startDate', 'leases', id);
    const endDate = readOptionalCalendarDate(item, 'endDate', 'leases', id);
    const trackingStartMonth = readYearMonth(
      item,
      'trackingStartMonth',
      'leases',
      id
    );
    const openingBalance = readFiniteAmount(
      item,
      'openingBalance',
      'leases',
      id,
      BACKUP_LIMITS.MIN_OPENING_BALANCE
    );
    const depositAmount = readFiniteAmount(
      item,
      'depositAmount',
      'leases',
      id,
      0
    );
    const depositDate = readOptionalCalendarDate(
      item,
      'depositDate',
      'leases',
      id
    );
    const depositStatus = item.depositStatus;
    if (
      depositStatus !== 'held' &&
      depositStatus !== 'returned' &&
      depositStatus !== 'partial_deducted'
    ) {
      throw new BackupValidationError({
        code: 'invalid_record',
        store: 'leases',
        recordId: id,
        field: 'depositStatus',
        message: `Lease "${id}" has invalid depositStatus.`,
      });
    }
    const depositReturnedAmount = readOptionalNonNegativeAmount(
      item,
      'depositReturnedAmount',
      'leases',
      id
    );
    const depositReturnDate = readOptionalCalendarDate(
      item,
      'depositReturnDate',
      'leases',
      id
    );
    const depositNote = readOptionalStringField(
      item,
      'depositNote',
      'leases',
      id,
      500
    );
    const status = item.status;
    if (status !== 'active' && status !== 'closed') {
      throw new BackupValidationError({
        code: 'invalid_record',
        store: 'leases',
        recordId: id,
        field: 'status',
        message: `Lease "${id}" has invalid status.`,
      });
    }
    const closedAt =
      item.closedAt !== undefined &&
      item.closedAt !== null &&
      item.closedAt !== ''
        ? readTimestamp(item, 'closedAt', 'leases', id)
        : undefined;

    const cleanLease: Lease = {
      id,
      unitId,
      tenantId,
      startDate,
      ...(endDate ? { endDate } : {}),
      trackingStartMonth,
      openingBalance,
      depositAmount,
      ...(depositDate ? { depositDate } : {}),
      depositStatus,
      ...(depositReturnedAmount !== undefined ? { depositReturnedAmount } : {}),
      ...(depositReturnDate ? { depositReturnDate } : {}),
      ...(depositNote ? { depositNote } : {}),
      status,
      ...(closedAt ? { closedAt } : {}),
    };
    leaseById.set(id, cleanLease);
    leases.push(cleanLease);
  }

  // 6. Validate LeaseTermsHistory -> Lease reference
  const termsHistory: LeaseTermsHistory[] = [];
  const termsIds = new Set<string>();
  for (const item of rawTerms) {
    if (!isPlainObject(item)) {
      throw new BackupValidationError({
        code: 'invalid_record',
        store: 'termsHistory',
        message: 'Terms history entry must be an object.',
      });
    }
    assertNoForbiddenKeys(item, 'termsHistory');
    const id = readRequiredId(item, 'id', 'termsHistory');
    if (termsIds.has(id)) {
      throw new BackupValidationError({
        code: 'duplicate_id',
        store: 'termsHistory',
        recordId: id,
        message: `Duplicate termsHistory ID "${id}".`,
      });
    }
    termsIds.add(id);
    const leaseId = readRequiredId(item, 'leaseId', 'termsHistory', id);
    if (!leaseById.has(leaseId)) {
      throw new BackupValidationError({
        code: 'invalid_reference',
        store: 'termsHistory',
        recordId: id,
        field: 'leaseId',
        message: `Terms history "${id}" references unknown lease "${leaseId}".`,
      });
    }
    const effectiveFromMonth = readYearMonth(
      item,
      'effectiveFromMonth',
      'termsHistory',
      id
    );
    termsHistory.push({
      id,
      leaseId,
      effectiveFromMonth,
      rent: readFiniteAmount(item, 'rent', 'termsHistory', id, 0),
      water: readFiniteAmount(item, 'water', 'termsHistory', id, 0),
      electricity: readFiniteAmount(item, 'electricity', 'termsHistory', id, 0),
      gas: readFiniteAmount(item, 'gas', 'termsHistory', id, 0),
      cleaner: readFiniteAmount(item, 'cleaner', 'termsHistory', id, 0),
      others: readFiniteAmount(item, 'others', 'termsHistory', id, 0),
    });
  }

  // 7. Validate MonthlyCharges (adjusted bills / expenses) -> Lease reference
  const monthlyCharges: MonthlyCharge[] = [];
  const chargeIds = new Set<string>();
  for (const item of rawCharges) {
    if (!isPlainObject(item)) {
      throw new BackupValidationError({
        code: 'invalid_record',
        store: 'monthlyCharges',
        message: 'Monthly charge entry must be an object.',
      });
    }
    assertNoForbiddenKeys(item, 'monthlyCharges');
    const id = readRequiredId(item, 'id', 'monthlyCharges');
    if (chargeIds.has(id)) {
      throw new BackupValidationError({
        code: 'duplicate_id',
        store: 'monthlyCharges',
        recordId: id,
        message: `Duplicate monthlyCharge ID "${id}".`,
      });
    }
    chargeIds.add(id);
    const leaseId = readRequiredId(item, 'leaseId', 'monthlyCharges', id);
    if (!leaseById.has(leaseId)) {
      throw new BackupValidationError({
        code: 'invalid_reference',
        store: 'monthlyCharges',
        recordId: id,
        field: 'leaseId',
        message: `Monthly charge "${id}" references unknown lease "${leaseId}".`,
      });
    }
    const month = readYearMonth(item, 'month', 'monthlyCharges', id);
    const adjustmentNote = readOptionalStringField(
      item,
      'adjustmentNote',
      'monthlyCharges',
      id,
      500
    );
    monthlyCharges.push({
      id,
      leaseId,
      month,
      rent: readFiniteAmount(item, 'rent', 'monthlyCharges', id, 0),
      water: readFiniteAmount(item, 'water', 'monthlyCharges', id, 0),
      electricity: readFiniteAmount(
        item,
        'electricity',
        'monthlyCharges',
        id,
        0
      ),
      gas: readFiniteAmount(item, 'gas', 'monthlyCharges', id, 0),
      cleaner: readFiniteAmount(item, 'cleaner', 'monthlyCharges', id, 0),
      others: readFiniteAmount(item, 'others', 'monthlyCharges', id, 0),
      ...(adjustmentNote ? { adjustmentNote } : {}),
    });
  }

  // 8. Validate Payments -> Lease, Unit, Property & Photo references
  const payments: Payment[] = [];
  const paymentIds = new Set<string>();
  for (const item of rawPayments) {
    if (!isPlainObject(item)) {
      throw new BackupValidationError({
        code: 'invalid_record',
        store: 'payments',
        message: 'Payment entry must be an object.',
      });
    }
    assertNoForbiddenKeys(item, 'payments');
    const id = readRequiredId(item, 'id', 'payments');
    if (paymentIds.has(id)) {
      throw new BackupValidationError({
        code: 'duplicate_id',
        store: 'payments',
        recordId: id,
        message: `Duplicate payment ID "${id}".`,
      });
    }
    paymentIds.add(id);

    const leaseId = readRequiredId(item, 'leaseId', 'payments', id);
    const lease = leaseById.get(leaseId);
    if (!lease) {
      throw new BackupValidationError({
        code: 'invalid_reference',
        store: 'payments',
        recordId: id,
        field: 'leaseId',
        message: `Payment "${id}" references unknown lease "${leaseId}".`,
      });
    }

    const unitId = readRequiredId(item, 'unitId', 'payments', id);
    const unit = unitById.get(unitId);
    if (!unit) {
      throw new BackupValidationError({
        code: 'invalid_reference',
        store: 'payments',
        recordId: id,
        field: 'unitId',
        message: `Payment "${id}" references unknown unit "${unitId}".`,
      });
    }
    if (lease.unitId !== unitId) {
      throw new BackupValidationError({
        code: 'invalid_reference',
        store: 'payments',
        recordId: id,
        field: 'unitId',
        message: `Payment "${id}" unitId "${unitId}" does not match lease unitId "${lease.unitId}".`,
      });
    }

    const propertyId = readRequiredId(item, 'propertyId', 'payments', id);
    if (!propertyIds.has(propertyId)) {
      throw new BackupValidationError({
        code: 'invalid_reference',
        store: 'payments',
        recordId: id,
        field: 'propertyId',
        message: `Payment "${id}" references unknown property "${propertyId}".`,
      });
    }
    if (unit.propertyId !== propertyId) {
      throw new BackupValidationError({
        code: 'invalid_reference',
        store: 'payments',
        recordId: id,
        field: 'propertyId',
        message: `Payment "${id}" propertyId "${propertyId}" does not match unit propertyId "${unit.propertyId}".`,
      });
    }

    const month = readYearMonth(item, 'month', 'payments', id);
    const amount = readFiniteAmount(item, 'amount', 'payments', id, 1);
    const date = readCalendarDate(item, 'date', 'payments', id);
    const note = readOptionalStringField(item, 'note', 'payments', id, 500);
    const createdAt = readTimestamp(item, 'createdAt', 'payments', id);
    const updatedAt = readTimestamp(item, 'updatedAt', 'payments', id);

    let receiptPhotoIds: string[] | undefined;
    if (item.receiptPhotoIds !== undefined && item.receiptPhotoIds !== null) {
      if (!Array.isArray(item.receiptPhotoIds)) {
        throw new BackupValidationError({
          code: 'invalid_record',
          store: 'payments',
          recordId: id,
          field: 'receiptPhotoIds',
          message: `Payment "${id}" receiptPhotoIds must be an array.`,
        });
      }
      if (
        item.receiptPhotoIds.length >
        BACKUP_LIMITS.MAX_RECEIPT_PHOTOS_PER_PAYMENT
      ) {
        throw new BackupValidationError({
          code: 'too_many_records',
          store: 'payments',
          recordId: id,
          field: 'receiptPhotoIds',
          message: `Payment "${id}" exceeds maximum receipt photos per payment.`,
        });
      }
      receiptPhotoIds = [];
      for (const pid of item.receiptPhotoIds) {
        if (typeof pid !== 'string' || pid.trim().length === 0 || pid.length > 160) {
          throw new BackupValidationError({
            code: 'invalid_record',
            store: 'payments',
            recordId: id,
            field: 'receiptPhotoIds',
            message: `Payment "${id}" contains an invalid receipt photo ID.`,
          });
        }
        const trimmedPid = pid.trim();
        if (backupHasPhotosSection && !photoIds.has(trimmedPid)) {
          throw new BackupValidationError({
            code: 'invalid_reference',
            store: 'payments',
            recordId: id,
            field: 'receiptPhotoIds',
            message: `Payment "${id}" references missing photo "${trimmedPid}".`,
          });
        }
        receiptPhotoIds.push(trimmedPid);
      }
    }

    payments.push({
      id,
      leaseId,
      unitId,
      propertyId,
      month,
      amount,
      date,
      ...(note ? { note } : {}),
      ...(receiptPhotoIds && receiptPhotoIds.length > 0
        ? { receiptPhotoIds }
        : {}),
      createdAt,
      updatedAt,
    });
  }

  // 9. Validate Unit Custom Field Definitions & Values (when section is present)
  let unitFieldDefinitions: UnitFieldDefinition[] | undefined;
  let unitFieldValues: UnitFieldValue[] | undefined;

  if (rawCustomDefs !== undefined) {
    unitFieldDefinitions = [];
    const defById = new Map<string, UnitFieldDefinition>();
    const globalNames = new Set<string>();
    const unitNamesByUnitId = new Map<string, Set<string>>();

    for (const item of rawCustomDefs) {
      if (!isPlainObject(item)) {
        throw new BackupValidationError({
          code: 'invalid_record',
          store: 'unitFieldDefinitions',
          message: 'Custom field definition entry must be an object.',
        });
      }
      assertNoForbiddenKeys(item, 'unitFieldDefinitions');
      const id = readRequiredId(item, 'id', 'unitFieldDefinitions');
      if (defById.has(id)) {
        throw new BackupValidationError({
          code: 'duplicate_id',
          store: 'unitFieldDefinitions',
          recordId: id,
          message: `Duplicate custom field definition ID "${id}".`,
        });
      }

      const scope = item.scope;
      if (scope !== 'global' && scope !== 'unit') {
        throw new BackupValidationError({
          code: 'invalid_record',
          store: 'unitFieldDefinitions',
          recordId: id,
          field: 'scope',
          message: `Custom field "${id}" has invalid scope.`,
        });
      }

      let unitId: string | undefined;
      if (scope === 'unit') {
        unitId = readRequiredId(item, 'unitId', 'unitFieldDefinitions', id);
        if (!unitById.has(unitId)) {
          throw new BackupValidationError({
            code: 'invalid_reference',
            store: 'unitFieldDefinitions',
            recordId: id,
            field: 'unitId',
            message: `Custom field "${id}" references unknown unit "${unitId}".`,
          });
        }
      } else if (
        item.unitId !== undefined &&
        item.unitId !== null &&
        item.unitId !== ''
      ) {
        throw new BackupValidationError({
          code: 'invalid_record',
          store: 'unitFieldDefinitions',
          recordId: id,
          field: 'unitId',
          message: `Global custom field "${id}" must not specify a unitId.`,
        });
      }

      const name = readRequiredText(
        item,
        'name',
        'unitFieldDefinitions',
        id,
        UNIT_FIELD_NAME_MAX_LENGTH
      );
      const sortOrder = item.sortOrder;
      if (
        typeof sortOrder !== 'number' ||
        !Number.isSafeInteger(sortOrder) ||
        sortOrder < 0 ||
        sortOrder > 100_000
      ) {
        throw new BackupValidationError({
          code: 'invalid_record',
          store: 'unitFieldDefinitions',
          recordId: id,
          field: 'sortOrder',
          message: `Custom field "${id}" has invalid sortOrder.`,
        });
      }
      const createdAt = readTimestamp(
        item,
        'createdAt',
        'unitFieldDefinitions',
        id
      );
      const updatedAt = readTimestamp(
        item,
        'updatedAt',
        'unitFieldDefinitions',
        id
      );

      const normalizedName = normalizeCustomFieldName(name);
      if (scope === 'global') {
        if (globalNames.has(normalizedName)) {
          throw new BackupValidationError({
            code: 'invalid_record',
            store: 'unitFieldDefinitions',
            recordId: id,
            field: 'name',
            message: `Duplicate global custom field name "${name}".`,
          });
        }
        globalNames.add(normalizedName);
      } else if (unitId) {
        let seenForUnit = unitNamesByUnitId.get(unitId);
        if (!seenForUnit) {
          seenForUnit = new Set<string>();
          unitNamesByUnitId.set(unitId, seenForUnit);
        }
        if (seenForUnit.has(normalizedName)) {
          throw new BackupValidationError({
            code: 'invalid_record',
            store: 'unitFieldDefinitions',
            recordId: id,
            field: 'name',
            message: `Duplicate unit custom field name "${name}" on unit "${unitId}".`,
          });
        }
        seenForUnit.add(normalizedName);
      }

      const cleanDef: UnitFieldDefinition = {
        id,
        scope,
        ...(unitId ? { unitId } : {}),
        name,
        sortOrder,
        createdAt,
        updatedAt,
      };
      defById.set(id, cleanDef);
      unitFieldDefinitions.push(cleanDef);
    }

    // Second pass: ensure no unit-scoped definition duplicates an existing global field name
    for (const def of unitFieldDefinitions) {
      if (
        def.scope === 'unit' &&
        globalNames.has(normalizeCustomFieldName(def.name))
      ) {
        throw new BackupValidationError({
          code: 'invalid_record',
          store: 'unitFieldDefinitions',
          recordId: def.id,
          field: 'name',
          message: `Unit custom field "${def.name}" duplicates an existing global field.`,
        });
      }
    }

    if (rawCustomValues === undefined) {
      throw new BackupValidationError({
        code: 'missing_required_section',
        store: 'unitFieldValues',
        message:
          'Backup has an incomplete custom-field section: "unitFieldDefinitions" is present without "unitFieldValues".',
      });
    }

    unitFieldValues = [];
    const valueIds = new Set<string>();
    const unitFieldPairs = new Set<string>();
    for (const item of rawCustomValues) {
        if (!isPlainObject(item)) {
          throw new BackupValidationError({
            code: 'invalid_record',
            store: 'unitFieldValues',
            message: 'Custom field value entry must be an object.',
          });
        }
        assertNoForbiddenKeys(item, 'unitFieldValues');
        const id = readRequiredId(item, 'id', 'unitFieldValues');
        if (valueIds.has(id)) {
          throw new BackupValidationError({
            code: 'duplicate_id',
            store: 'unitFieldValues',
            recordId: id,
            message: `Duplicate custom field value ID "${id}".`,
          });
        }
        valueIds.add(id);

        const unitId = readRequiredId(item, 'unitId', 'unitFieldValues', id);
        if (!unitById.has(unitId)) {
          throw new BackupValidationError({
            code: 'invalid_reference',
            store: 'unitFieldValues',
            recordId: id,
            field: 'unitId',
            message: `Custom field value "${id}" references unknown unit "${unitId}".`,
          });
        }

        const fieldId = readRequiredId(item, 'fieldId', 'unitFieldValues', id);
        const def = defById.get(fieldId);
        if (!def) {
          throw new BackupValidationError({
            code: 'invalid_reference',
            store: 'unitFieldValues',
            recordId: id,
            field: 'fieldId',
            message: `Custom field value "${id}" references unknown field "${fieldId}".`,
          });
        }
        if (def.scope === 'unit' && def.unitId !== unitId) {
          throw new BackupValidationError({
            code: 'invalid_reference',
            store: 'unitFieldValues',
            recordId: id,
            field: 'unitId',
            message: `Custom field value "${id}" unitId "${unitId}" does not match unit-specific field "${fieldId}".`,
          });
        }

        const pairKey = `${unitId}__${fieldId}`;
        if (unitFieldPairs.has(pairKey)) {
          throw new BackupValidationError({
            code: 'duplicate_id',
            store: 'unitFieldValues',
            recordId: id,
            message: `Duplicate custom field value for unit "${unitId}" and field "${fieldId}".`,
          });
        }
        unitFieldPairs.add(pairKey);

        const value = readStringField(
          item,
          'value',
          'unitFieldValues',
          id,
          UNIT_FIELD_VALUE_MAX_LENGTH
        );
        const updatedAt = readTimestamp(
          item,
          'updatedAt',
          'unitFieldValues',
          id
        );

        unitFieldValues.push({
          id,
          unitId,
          fieldId,
          value,
          updatedAt,
        });
    }
  }

  // 10. Validate Settings (strict allowlist)
  const settings: FullBackupPayload['settings'] = {};
  if (raw.settings !== undefined) {
    if (!isPlainObject(raw.settings)) {
      throw new BackupValidationError({
        code: 'invalid_format',
        store: 'settings',
        message: 'Backup "settings" must be an object.',
      });
    }
    assertNoForbiddenKeys(raw.settings, 'settings');
    if (
      raw.settings.language === 'en' ||
      raw.settings.language === 'bn'
    ) {
      settings.language = raw.settings.language;
    }
    if (typeof raw.settings.banglaNumerals === 'boolean') {
      settings.banglaNumerals = raw.settings.banglaNumerals;
    }
    if (
      raw.settings.themeMode === 'light' ||
      raw.settings.themeMode === 'dark' ||
      raw.settings.themeMode === 'system'
    ) {
      settings.themeMode = raw.settings.themeMode;
    }
    if (typeof raw.settings.highContrast === 'boolean') {
      settings.highContrast = raw.settings.highContrast;
    }
    if (
      typeof raw.settings.gridColumns === 'number' &&
      (raw.settings.gridColumns === 2 ||
        raw.settings.gridColumns === 3 ||
        raw.settings.gridColumns === 4)
    ) {
      settings.gridColumns = raw.settings.gridColumns;
    }
    if (
      typeof raw.settings.activePropertyId === 'string' &&
      propertyIds.has(raw.settings.activePropertyId)
    ) {
      settings.activePropertyId = raw.settings.activePropertyId;
    } else if (raw.settings.activePropertyId === null) {
      settings.activePropertyId = null;
    }
    if (typeof raw.settings.setupCompleted === 'boolean') {
      settings.setupCompleted = raw.settings.setupCompleted;
    }
  }

  return {
    version,
    ...(databaseSchemaVersion !== undefined ? { databaseSchemaVersion } : {}),
    ...(appVersion !== undefined ? { appVersion } : {}),
    exportedAt,
    ...(includesPhotos !== undefined ? { includesPhotos } : {}),
    properties,
    units,
    tenants,
    leases,
    termsHistory,
    monthlyCharges,
    payments,
    ...(photos !== undefined ? { photos } : {}),
    ...(unitFieldDefinitions !== undefined ? { unitFieldDefinitions } : {}),
    ...(unitFieldValues !== undefined ? { unitFieldValues } : {}),
    settings,
  };
}

export function hasBackupCustomFieldsSection(
  payload: FullBackupPayload
): boolean {
  return (
    Array.isArray(payload.unitFieldDefinitions) &&
    Array.isArray(payload.unitFieldValues)
  );
}

export interface MigratedBackupResult {
  payload: FullBackupPayload;
  originalVersion: number;
  hasCustomFieldsSection: boolean;
}

/**
 * Normalizes any validated v1–v4 backup payload to the current v4 schema shape
 * without mutating historical provenance or custom-field presence.
 */
export function migrateBackupPayloadToV4(
  raw: unknown
): MigratedBackupResult {
  const validated = validateBackupPayload(raw);
  const originalVersion = validated.version;
  const hasCustomFieldsSection = hasBackupCustomFieldsSection(validated);

  const normalized: FullBackupPayload = {
    ...validated,
    version: MAX_SUPPORTED_BACKUP_VERSION,
    ...(hasCustomFieldsSection
      ? {
          unitFieldDefinitions: validated.unitFieldDefinitions,
          unitFieldValues: validated.unitFieldValues,
        }
      : {}),
  };

  return {
    payload: normalized,
    originalVersion,
    hasCustomFieldsSection,
  };
}
