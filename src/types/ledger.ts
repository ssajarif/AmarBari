export const APP_VERSION = '1.4.0';

export type Language = 'en' | 'bn';

export type ThemeMode = 'light' | 'dark' | 'system';

export type PaymentStatus = 'paid' | 'partly_paid' | 'unpaid';

export type GridColumns = number;

export interface Property {
  id: string;
  name: string;
  address: string;
  createdAt: string;
}

export interface Unit {
  id: string;
  propertyId: string;
  name: string;
  sortOrder: number;
  isHidden: boolean;
}

export type UnitFieldScope = 'global' | 'unit';

export interface UnitFieldDefinition {
  id: string;
  scope: UnitFieldScope;
  unitId?: string;
  name: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface UnitFieldValue {
  id: string;
  unitId: string;
  fieldId: string;
  value: string;
  updatedAt: string;
}

export interface Tenant {
  id: string;
  name: string;
  nidNumber: string;
  phone: string;
  permanentAddress: string;
  photoId?: string;
}

export interface Lease {
  id: string;
  unitId: string;
  tenantId: string;
  startDate: string; // YYYY-MM-DD (required)
  endDate?: string; // YYYY-MM-DD (optional)
  trackingStartMonth: string; // YYYY-MM (default current month when added)
  openingBalance: number; // whole integer Taka: > 0 means previous dues, < 0 means advance credit
  depositAmount: number;
  depositDate?: string;
  depositStatus: 'held' | 'returned' | 'partial_deducted';
  depositReturnedAmount?: number;
  depositReturnDate?: string;
  depositNote?: string;
  status: 'active' | 'closed';
  closedAt?: string;
}

export interface TermsBreakdown {
  rent: number;
  water: number;
  electricity: number;
  gas: number;
  cleaner: number;
  others: number;
}

export interface LeaseTermsHistory extends TermsBreakdown {
  id: string;
  leaseId: string;
  effectiveFromMonth: string; // YYYY-MM
}

export interface MonthlyCharge extends TermsBreakdown {
  id: string;
  leaseId: string;
  month: string; // YYYY-MM
  adjustmentNote?: string;
}

export interface Payment {
  id: string;
  leaseId: string;
  unitId: string;
  propertyId: string;
  month: string; // YYYY-MM
  amount: number; // whole integer Taka
  date: string; // YYYY-MM-DD
  note?: string;
  receiptPhotoIds?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface PhotoAsset {
  id: string;
  dataUrl: string;
  sizeBytes: number;
  createdAt: string;
}

export type LockSecretKind = 'pin4' | 'passphrase';

export interface PinLockoutState {
  failedAttempts: number;
  lockedUntilMs: number | null;
  lastFailedAtMs: number | null;
}

export interface EncryptionMetadata {
  version: 1;
  cipher: 'AES-256-GCM';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  kdfSalt: string; // Independent 16-byte random salt (distinct from pinHash salt)
  wrappedDek: string; // AES-256-GCM wrapped 256-bit random DEK
  dekIv: string; // 96-bit random IV used to wrap DEK
  secretKind: LockSecretKind;
}

export interface EncryptedRecordEnvelope {
  id: string;
  encVersion: 1;
  alg: 'AES-256-GCM';
  iv: string; // Fresh 96-bit random IV per write
  ciphertext: string; // Base64URL AES-GCM ciphertext + auth tag
}

export interface EncryptedBackupEnvelope {
  format: 'amar-bari-encrypted-backup';
  backupEncVersion: 1;
  cipher: 'AES-256-GCM';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  salt: string;
  iv: string;
  exportedAt: string;
  payloadVersion?: number;
  includesPhotos?: boolean;
  ciphertext: string;
}

export interface WebAuthnUnlockMetadata {
  version: 1;
  credentialId: string; // Base64URL raw credential ID
  rpId: string; // Relying Party ID (hostname at registration)
  publicKeySpki: string | null; // Base64URL SPKI from getPublicKey() for local Web Crypto verification
  publicKeyAlg: number | null; // COSE algorithm (-7 ES256, -257 RS256, -8 Ed25519)
  prfSalt: string; // Base64URL 32-byte random salt for WebAuthn PRF key derivation
  wrappedDek: string; // AES-256-GCM wrapped 256-bit DEK using HKDF(PRF output)
  dekIv: string; // 96-bit random IV
  signCount: number; // Monotonic signature counter when non-zero
  registeredAt: string; // ISO timestamp
}

/**
 * Strictly minimal non-sensitive metadata stored in plaintext IndexedDB `settings`
 * so the lock screen / onboarding UI can render in the user's language/theme and
 * enforce brute-force lockout & KEK-unwrapping before any protected data is read.
 * No tenant IDs, property IDs, property names, timestamps, or financial data live here.
 */
export interface PublicAppSettings {
  id: 'app_settings';
  language: Language;
  banglaNumerals: boolean;
  themeMode: ThemeMode;
  highContrast: boolean;
  autoLockMinutes: number; // 0 = immediate when backgrounded, 1, 5, 15, -1 = never
  pinHash: string | null;
  pinLockout: PinLockoutState | null;
  encryptionMeta: EncryptionMetadata | null;
  webauthnMeta?: WebAuthnUnlockMetadata | null;
}

/**
 * Protected preferences encrypted inside the `protectedMeta` object store.
 */
export interface ProtectedAppMeta {
  id: 'protected_profile';
  setupCompleted: boolean;
  gridColumns: GridColumns;
  activePropertyId: string | null;
  lastExportAt: string | null;
  lastDriveBackupAt: string | null;
  lastDailySnapshotDate: string | null; // YYYY-MM-DD
  firstDataCreatedAt: string | null;
}

/**
 * Runtime unlocked application settings (merged in JS memory only after unlock).
 */
export type AppSettings = PublicAppSettings & Omit<ProtectedAppMeta, 'id'>;

export interface FullBackupPayload {
  version: number;
  databaseSchemaVersion?: number;
  appVersion?: string;
  exportedAt: string;
  includesPhotos?: boolean;
  properties: Property[];
  units: Unit[];
  tenants: Tenant[];
  leases: Lease[];
  termsHistory: LeaseTermsHistory[];
  monthlyCharges: MonthlyCharge[];
  payments: Payment[];
  photos?: PhotoAsset[];
  unitFieldDefinitions?: UnitFieldDefinition[];
  unitFieldValues?: UnitFieldValue[];
  settings: Partial<
    Pick<
      AppSettings,
      | 'language'
      | 'banglaNumerals'
      | 'themeMode'
      | 'highContrast'
      | 'gridColumns'
      | 'activePropertyId'
      | 'setupCompleted'
    >
  >;
}

export interface DataSnapshot {
  id: string;
  kind: 'daily' | 'pre_action';
  label: string;
  dateKey: string; // YYYY-MM-DD
  createdAt: string;
  payload: FullBackupPayload;
}

export interface MonthlyUnitLedger {
  unit: Unit;
  lease: Lease;
  tenant: Tenant;
  month: string;
  terms: TermsBreakdown;
  isAdjustedThisMonth: boolean;
  adjustmentNote?: string;
  grossCharge: number;
  carryIn: number; // > 0 previous dues, < 0 advance credit
  totalPayable: number; // grossCharge + carryIn (if < 0, effective due is 0 and extra stays as credit)
  effectiveDue: number; // max(0, totalPayable)
  paidThisMonth: number;
  remainingDue: number; // max(0, totalPayable - paidThisMonth)
  advanceEnding: number; // max(0, paidThisMonth - totalPayable)
  endingBalance: number; // totalPayable - paidThisMonth
  status: PaymentStatus;
  payments: Payment[];
}

export interface DashboardSummary {
  month: string;
  totalDue: number;
  totalPaid: number;
  totalPending: number;
  totalPreviousDues: number;
  ytdCollected: number;
  occupiedCount: number;
  vacantCount: number;
  paidCount: number;
  partlyPaidCount: number;
  unpaidCount: number;
  unpaidLedgers: MonthlyUnitLedger[];
}
