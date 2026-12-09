import type {
  EncryptedBackupEnvelope,
  EncryptedRecordEnvelope,
  EncryptionMetadata,
  FullBackupPayload,
  LockSecretKind,
  PinLockoutState,
  WebAuthnUnlockMetadata,
} from '../types/ledger';
import {
  BackupValidationError,
  validateBackupPayload,
} from './backupValidation';

export const PIN_CREDENTIAL_VERSION = 'v2';
export const PIN_KDF_ALGORITHM = 'pbkdf2-sha256';
export const PBKDF2_ITERATIONS = 310_000;
export const MIN_PBKDF2_ITERATIONS = 100_000;
export const MAX_PBKDF2_ITERATIONS = 5_000_000;
export const PIN_SALT_BYTES = 16;
export const PIN_HASH_BYTES = 32;

export const ENCRYPTION_META_VERSION = 1;
export const RECORD_ENVELOPE_VERSION = 1;
export const BACKUP_ENVELOPE_VERSION = 1;
export const AES_GCM_IV_BYTES = 12; // 96-bit IV per encryption operation

export const LOCKOUT_TRIGGER_ATTEMPTS = 5;
export const MAX_LOCKOUT_DURATION_MS = 15 * 60 * 1000;
export const LOCKOUT_STORAGE_KEY = 'amar_bari_pin_lockout_v1';

const DEK_WRAP_AAD = new TextEncoder().encode('amar-bari:dek-wrap:v1');
const BACKUP_AAD = new TextEncoder().encode('amar-bari:backup:v1');

// Best-effort in-memory key handle (cleared on lock/logout; never persisted)
let activeDek: CryptoKey | null = null;

export class EncryptionNotInitializedError extends Error {
  constructor(message = 'PIN and device encryption must be configured first.') {
    super(message);
    this.name = 'EncryptionNotInitializedError';
  }
}

export class EncryptionLockedError extends Error {
  constructor(message = 'Application is locked. Unlock to access protected data.') {
    super(message);
    this.name = 'EncryptionLockedError';
  }
}

export class MalformedEncryptedRecordError extends Error {
  constructor(message = 'Encrypted record failed validation or authentication.') {
    super(message);
    this.name = 'MalformedEncryptedRecordError';
  }
}

export class BackupCryptoError extends Error {
  readonly reason: 'invalid_format' | 'wrong_password' | 'crypto_unavailable';
  constructor(
    reason: 'invalid_format' | 'wrong_password' | 'crypto_unavailable',
    message: string
  ) {
    super(message);
    this.name = 'BackupCryptoError';
    this.reason = reason;
  }
}

export type ParsedPinCredential =
  | {
      kind: 'v2';
      algorithm: typeof PIN_KDF_ALGORITHM;
      iterations: number;
      salt: Uint8Array;
      hash: Uint8Array;
    }
  | { kind: 'invalid' };

export interface PinVerificationResult {
  valid: boolean;
  malformed: boolean;
}

export const EMPTY_LOCKOUT_STATE: PinLockoutState = {
  failedAttempts: 0,
  lockedUntilMs: null,
  lastFailedAtMs: null,
};

export const PASSPHRASE_MIN_LENGTH = 10;
export const BACKUP_PASSWORD_MIN_LENGTH = 10;

export function isValidPin4(secret: unknown): secret is string {
  return typeof secret === 'string' && /^\d{4}$/.test(secret);
}

export function isValidPassphrase(secret: unknown): secret is string {
  return (
    typeof secret === 'string' &&
    secret.length >= PASSPHRASE_MIN_LENGTH &&
    secret.length <= 128 &&
    secret.trim().length > 0
  );
}

function isVerifiablePassphraseInput(secret: unknown): secret is string {
  return (
    typeof secret === 'string' &&
    secret.length >= 1 &&
    secret.length <= 128 &&
    secret.trim().length > 0
  );
}

export function isValidLockSecret(
  secret: unknown,
  kind: LockSecretKind
): secret is string {
  return kind === 'pin4' ? isValidPin4(secret) : isValidPassphrase(secret);
}

export function isValidPin(pin: unknown): pin is string {
  return isValidPin4(pin);
}

function getWebCrypto(): Crypto {
  const c = globalThis.crypto;
  if (!c || !c.subtle || typeof c.getRandomValues !== 'function') {
    throw new Error(
      'Secure Web Crypto API is unavailable in this browser context.'
    );
  }
  return c;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.byteLength; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(input: string): Uint8Array | null {
  if (!input || !/^[A-Za-z0-9_-]+$/.test(input)) {
    return null;
  }
  try {
    const padded = input
      .replace(/-/g, '+')
      .replace(/_/g, '/')
      .padEnd(Math.ceil(input.length / 4) * 4, '=');
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

export function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function derivePbkdf2Bits(
  secret: string,
  salt: Uint8Array,
  iterations: number
): Promise<Uint8Array> {
  const { subtle } = getWebCrypto();
  const keyMaterial = await subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derivedBits = await subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: new Uint8Array(salt).buffer,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    PIN_HASH_BYTES * 8
  );
  return new Uint8Array(derivedBits);
}

/**
 * Derives a Key Encryption Key (KEK) exclusively for wrapping/unwrapping the DEK.
 * Never granted `encrypt` or `decrypt` usages on application records.
 */
async function deriveWrappingKek(
  secret: string,
  kdfSalt: Uint8Array,
  iterations: number
): Promise<CryptoKey> {
  const { subtle } = getWebCrypto();
  const keyMaterial = await subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: new Uint8Array(kdfSalt).buffer,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['wrapKey', 'unwrapKey']
  );
}

export function parseStoredPinCredential(stored: unknown): ParsedPinCredential {
  if (typeof stored !== 'string') {
    return { kind: 'invalid' };
  }
  const trimmed = stored.trim();
  if (!trimmed.startsWith(`${PIN_CREDENTIAL_VERSION}$`)) {
    return { kind: 'invalid' };
  }
  const parts = trimmed.split('$');
  if (parts.length !== 5) {
    return { kind: 'invalid' };
  }
  const [version, algorithm, iterStr, saltStr, hashStr] = parts;
  if (version !== PIN_CREDENTIAL_VERSION || algorithm !== PIN_KDF_ALGORITHM) {
    return { kind: 'invalid' };
  }
  if (!/^\d+$/.test(iterStr)) {
    return { kind: 'invalid' };
  }
  const iterations = Number(iterStr);
  if (
    !Number.isSafeInteger(iterations) ||
    iterations < MIN_PBKDF2_ITERATIONS ||
    iterations > MAX_PBKDF2_ITERATIONS
  ) {
    return { kind: 'invalid' };
  }
  const salt = fromBase64Url(saltStr);
  const hash = fromBase64Url(hashStr);
  if (
    !salt ||
    !hash ||
    salt.byteLength !== PIN_SALT_BYTES ||
    hash.byteLength !== PIN_HASH_BYTES
  ) {
    return { kind: 'invalid' };
  }
  return {
    kind: 'v2',
    algorithm: PIN_KDF_ALGORITHM,
    iterations,
    salt,
    hash,
  };
}

export function parseEncryptionMetadata(
  meta: unknown
): {
  iterations: number;
  kdfSalt: Uint8Array;
  wrappedDek: Uint8Array;
  dekIv: Uint8Array;
  secretKind: LockSecretKind;
} | null {
  if (!meta || typeof meta !== 'object') return null;
  const obj = meta as Record<string, unknown>;
  if (
    obj.version !== ENCRYPTION_META_VERSION ||
    obj.cipher !== 'AES-256-GCM' ||
    obj.kdf !== 'PBKDF2-SHA256'
  ) {
    return null;
  }
  if (
    typeof obj.iterations !== 'number' ||
    !Number.isSafeInteger(obj.iterations) ||
    obj.iterations < MIN_PBKDF2_ITERATIONS ||
    obj.iterations > MAX_PBKDF2_ITERATIONS
  ) {
    return null;
  }
  if (obj.secretKind !== 'pin4' && obj.secretKind !== 'passphrase') {
    return null;
  }
  if (
    typeof obj.kdfSalt !== 'string' ||
    typeof obj.wrappedDek !== 'string' ||
    typeof obj.dekIv !== 'string'
  ) {
    return null;
  }
  const kdfSalt = fromBase64Url(obj.kdfSalt);
  const wrappedDek = fromBase64Url(obj.wrappedDek);
  const dekIv = fromBase64Url(obj.dekIv);
  if (
    !kdfSalt ||
    !wrappedDek ||
    !dekIv ||
    kdfSalt.byteLength !== PIN_SALT_BYTES ||
    dekIv.byteLength !== AES_GCM_IV_BYTES ||
    wrappedDek.byteLength < 32
  ) {
    return null;
  }
  return {
    iterations: obj.iterations,
    kdfSalt,
    wrappedDek,
    dekIv,
    secretKind: obj.secretKind,
  };
}

export async function hashLockSecret(
  secret: string,
  kind: LockSecretKind = 'pin4'
): Promise<string> {
  if (!isValidLockSecret(secret, kind)) {
    throw new Error(
      kind === 'pin4'
        ? 'PIN must be exactly 4 digits.'
        : `Passphrase must be ${PASSPHRASE_MIN_LENGTH} to 128 characters.`
    );
  }
  const cryptoApi = getWebCrypto();
  const salt = cryptoApi.getRandomValues(new Uint8Array(PIN_SALT_BYTES));
  const derived = await derivePbkdf2Bits(secret, salt, PBKDF2_ITERATIONS);
  return [
    PIN_CREDENTIAL_VERSION,
    PIN_KDF_ALGORITHM,
    String(PBKDF2_ITERATIONS),
    toBase64Url(salt),
    toBase64Url(derived),
  ].join('$');
}

export async function verifyLockSecretCredential(
  secret: string,
  storedCredential: unknown,
  kind: LockSecretKind = 'pin4'
): Promise<PinVerificationResult> {
  const parsed = parseStoredPinCredential(storedCredential);
  if (parsed.kind === 'invalid') {
    return { valid: false, malformed: true };
  }
  const validFormat =
    kind === 'pin4' ? isValidPin4(secret) : isVerifiablePassphraseInput(secret);
  if (!validFormat) {
    return { valid: false, malformed: false };
  }
  const derived = await derivePbkdf2Bits(secret, parsed.salt, parsed.iterations);
  const valid = constantTimeEqual(derived, parsed.hash);
  return { valid, malformed: false };
}

export function hasActiveEncryptionKey(): boolean {
  return activeDek !== null;
}

/**
 * Clears the in-memory Data Encryption Key reference when locking or logging out.
 * Note: In JavaScript/Web Crypto this is best-effort reference clearing and does not
 * guarantee physical RAM zeroization by the browser engine.
 */
export function clearActiveEncryptionKey(): void {
  activeDek = null;
}

/**
 * Generates a fresh 256-bit AES-GCM DEK using Web Crypto's CSPRNG, wraps it with a
 * KEK derived from the user's PIN/passphrase (using an independent 16-byte salt),
 * and holds a non-extractable runtime DEK handle in JS closure memory.
 */
export async function initializeEncryptionWithSecret(
  secret: string,
  kind: LockSecretKind
): Promise<{
  pinHash: string;
  encryptionMeta: EncryptionMetadata;
}> {
  if (!isValidLockSecret(secret, kind)) {
    throw new Error(
      kind === 'pin4'
        ? 'PIN must be exactly 4 digits.'
        : `Passphrase must be ${PASSPHRASE_MIN_LENGTH} to 128 characters.`
    );
  }
  const cryptoApi = getWebCrypto();
  const kdfSalt = cryptoApi.getRandomValues(new Uint8Array(PIN_SALT_BYTES));
  const dekIv = cryptoApi.getRandomValues(new Uint8Array(AES_GCM_IV_BYTES));

  const rawDek = await cryptoApi.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );

  const kek = await deriveWrappingKek(secret, kdfSalt, PBKDF2_ITERATIONS);
  const wrappedBuf = await cryptoApi.subtle.wrapKey('raw', rawDek, kek, {
    name: 'AES-GCM',
    iv: new Uint8Array(dekIv).buffer,
    additionalData: new Uint8Array(DEK_WRAP_AAD).buffer,
  });

  // Re-unwrap as non-extractable for runtime use so JS cannot export raw DEK bytes
  const runtimeDek = await cryptoApi.subtle.unwrapKey(
    'raw',
    wrappedBuf,
    kek,
    {
      name: 'AES-GCM',
      iv: new Uint8Array(dekIv).buffer,
      additionalData: new Uint8Array(DEK_WRAP_AAD).buffer,
    },
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );

  const pinHash = await hashLockSecret(secret, kind);
  activeDek = runtimeDek;

  return {
    pinHash,
    encryptionMeta: {
      version: ENCRYPTION_META_VERSION,
      cipher: 'AES-256-GCM',
      kdf: 'PBKDF2-SHA256',
      iterations: PBKDF2_ITERATIONS,
      kdfSalt: toBase64Url(kdfSalt),
      wrappedDek: toBase64Url(new Uint8Array(wrappedBuf)),
      dekIv: toBase64Url(dekIv),
      secretKind: kind,
    },
  };
}

/**
 * Verifies the entered PIN/passphrase and unwraps the persistent DEK into memory.
 */
export async function unlockEncryptionWithSecret(
  secret: string,
  storedPinHash: unknown,
  encryptionMeta: unknown
): Promise<{
  valid: boolean;
  malformed: boolean;
}> {
  const parsedMeta = parseEncryptionMetadata(encryptionMeta);
  const parsedPin = parseStoredPinCredential(storedPinHash);
  if (!parsedMeta || parsedPin.kind === 'invalid') {
    return { valid: false, malformed: true };
  }

  const secretCheck = await verifyLockSecretCredential(
    secret,
    storedPinHash,
    parsedMeta.secretKind
  );
  if (!secretCheck.valid) {
    return { valid: false, malformed: secretCheck.malformed };
  }

  try {
    const cryptoApi = getWebCrypto();
    const kek = await deriveWrappingKek(
      secret,
      parsedMeta.kdfSalt,
      parsedMeta.iterations
    );
    const runtimeDek = await cryptoApi.subtle.unwrapKey(
      'raw',
      new Uint8Array(parsedMeta.wrappedDek).buffer,
      kek,
      {
        name: 'AES-GCM',
        iv: new Uint8Array(parsedMeta.dekIv).buffer,
        additionalData: new Uint8Array(DEK_WRAP_AAD).buffer,
      },
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
    activeDek = runtimeDek;
    return { valid: true, malformed: false };
  } catch {
    activeDek = null;
    return { valid: false, malformed: true };
  }
}

/**
 * Re-wraps the existing DEK with a new PIN/passphrase without re-encrypting records.
 * Verifies the user's current secret before re-wrapping.
 */
export async function rewrapDekWithNewSecret(params: {
  currentSecret: string;
  newSecret: string;
  newKind: LockSecretKind;
  storedPinHash: unknown;
  currentMeta: unknown;
}): Promise<{
  pinHash: string;
  encryptionMeta: EncryptionMetadata;
}> {
  const parsedMeta = parseEncryptionMetadata(params.currentMeta);
  if (!parsedMeta) {
    throw new MalformedEncryptedRecordError(
      'Current encryption metadata is invalid.'
    );
  }
  const check = await verifyLockSecretCredential(
    params.currentSecret,
    params.storedPinHash,
    parsedMeta.secretKind
  );
  if (!check.valid) {
    throw new Error('Current PIN or passphrase is incorrect.');
  }
  if (!isValidLockSecret(params.newSecret, params.newKind)) {
    throw new Error(
      params.newKind === 'pin4'
        ? 'New PIN must be exactly 4 digits.'
        : `New passphrase must be ${PASSPHRASE_MIN_LENGTH} to 128 characters.`
    );
  }

  const cryptoApi = getWebCrypto();
  const currentKek = await deriveWrappingKek(
    params.currentSecret,
    parsedMeta.kdfSalt,
    parsedMeta.iterations
  );
  // Temporarily unwrap extractable strictly inside this function to re-wrap under new KEK
  const tempExtractableDek = await cryptoApi.subtle.unwrapKey(
    'raw',
    new Uint8Array(parsedMeta.wrappedDek).buffer,
    currentKek,
    {
      name: 'AES-GCM',
      iv: new Uint8Array(parsedMeta.dekIv).buffer,
      additionalData: new Uint8Array(DEK_WRAP_AAD).buffer,
    },
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );

  const newKdfSalt = cryptoApi.getRandomValues(new Uint8Array(PIN_SALT_BYTES));
  const newDekIv = cryptoApi.getRandomValues(new Uint8Array(AES_GCM_IV_BYTES));
  const newKek = await deriveWrappingKek(
    params.newSecret,
    newKdfSalt,
    PBKDF2_ITERATIONS
  );
  const newWrappedBuf = await cryptoApi.subtle.wrapKey(
    'raw',
    tempExtractableDek,
    newKek,
    {
      name: 'AES-GCM',
      iv: new Uint8Array(newDekIv).buffer,
      additionalData: new Uint8Array(DEK_WRAP_AAD).buffer,
    }
  );
  const runtimeDek = await cryptoApi.subtle.unwrapKey(
    'raw',
    newWrappedBuf,
    newKek,
    {
      name: 'AES-GCM',
      iv: new Uint8Array(newDekIv).buffer,
      additionalData: new Uint8Array(DEK_WRAP_AAD).buffer,
    },
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );

  const newPinHash = await hashLockSecret(params.newSecret, params.newKind);
  activeDek = runtimeDek;

  return {
    pinHash: newPinHash,
    encryptionMeta: {
      version: ENCRYPTION_META_VERSION,
      cipher: 'AES-256-GCM',
      kdf: 'PBKDF2-SHA256',
      iterations: PBKDF2_ITERATIONS,
      kdfSalt: toBase64Url(newKdfSalt),
      wrappedDek: toBase64Url(new Uint8Array(newWrappedBuf)),
      dekIv: toBase64Url(newDekIv),
      secretKind: params.newKind,
    },
  };
}

function buildRecordAad(storeName: string, recordId: string): Uint8Array {
  return new TextEncoder().encode(`amar-bari:enc:v1:${storeName}:${recordId}`);
}

export function isEncryptedRecordEnvelope(
  raw: unknown
): raw is EncryptedRecordEnvelope {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  return (
    typeof obj.id === 'string' &&
    obj.id.length > 0 &&
    obj.encVersion === RECORD_ENVELOPE_VERSION &&
    obj.alg === 'AES-256-GCM' &&
    typeof obj.iv === 'string' &&
    typeof obj.ciphertext === 'string'
  );
}

/**
 * Encrypts a sensitive record using AES-256-GCM with a fresh random 96-bit IV
 * and AAD bound to the object store name and record ID.
 * MUST be called OUTSIDE any IndexedDB transaction.
 */
export async function encryptSensitiveRecord<T extends { id: string }>(
  storeName: string,
  record: T
): Promise<EncryptedRecordEnvelope> {
  if (!activeDek) {
    throw new EncryptionLockedError();
  }
  if (!record || typeof record.id !== 'string' || !record.id.trim()) {
    throw new MalformedEncryptedRecordError('Record must contain a valid string id.');
  }
  const cryptoApi = getWebCrypto();
  const iv = cryptoApi.getRandomValues(new Uint8Array(AES_GCM_IV_BYTES));
  const plaintext = new TextEncoder().encode(JSON.stringify(record));
  const aad = buildRecordAad(storeName, record.id);

  const cipherBuf = await cryptoApi.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: new Uint8Array(iv).buffer,
      additionalData: new Uint8Array(aad).buffer,
    },
    activeDek,
    plaintext
  );

  return {
    id: record.id,
    encVersion: RECORD_ENVELOPE_VERSION,
    alg: 'AES-256-GCM',
    iv: toBase64Url(iv),
    ciphertext: toBase64Url(new Uint8Array(cipherBuf)),
  };
}

/**
 * Decrypts and authenticates an IndexedDB record envelope using AES-256-GCM + AAD.
 * MUST be called OUTSIDE any IndexedDB transaction.
 */
export async function decryptSensitiveRecord<T extends { id: string }>(
  storeName: string,
  raw: unknown
): Promise<T> {
  if (!activeDek) {
    throw new EncryptionLockedError();
  }
  if (!isEncryptedRecordEnvelope(raw)) {
    throw new MalformedEncryptedRecordError(
      `Record in store "${storeName}" is not a valid encrypted envelope.`
    );
  }
  const iv = fromBase64Url(raw.iv);
  const ciphertext = fromBase64Url(raw.ciphertext);
  if (!iv || iv.byteLength !== AES_GCM_IV_BYTES || !ciphertext || ciphertext.byteLength < 16) {
    throw new MalformedEncryptedRecordError(
      `Encrypted record "${raw.id}" in "${storeName}" has invalid IV or ciphertext.`
    );
  }

  try {
    const cryptoApi = getWebCrypto();
    const aad = buildRecordAad(storeName, raw.id);
    const plainBuf = await cryptoApi.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: new Uint8Array(iv).buffer,
        additionalData: new Uint8Array(aad).buffer,
      },
      activeDek,
      new Uint8Array(ciphertext).buffer
    );
    const parsed = JSON.parse(new TextDecoder().decode(plainBuf)) as T;
    if (!parsed || typeof parsed !== 'object' || parsed.id !== raw.id) {
      throw new MalformedEncryptedRecordError(
        `Decrypted record id mismatch in store "${storeName}".`
      );
    }
    return parsed;
  } catch (err) {
    if (err instanceof MalformedEncryptedRecordError) {
      throw err;
    }
    throw new MalformedEncryptedRecordError(
      `AES-GCM authentication failed for "${raw.id}" in "${storeName}".`
    );
  }
}

/**
 * Generates an unambiguous 24-character high-entropy Recovery Key (120 bits).
 */
export function generateBackupRecoveryKey(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const cryptoApi = getWebCrypto();
  const bytes = cryptoApi.getRandomValues(new Uint8Array(24));
  let raw = '';
  for (let i = 0; i < 24; i++) {
    raw += alphabet[bytes[i] % alphabet.length];
  }
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}-${raw.slice(12, 16)}-${raw.slice(16, 20)}-${raw.slice(20, 24)}`;
}

export function isEncryptedBackupEnvelope(
  raw: unknown
): raw is EncryptedBackupEnvelope {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  return (
    obj.format === 'amar-bari-encrypted-backup' &&
    obj.backupEncVersion === BACKUP_ENVELOPE_VERSION
  );
}

async function deriveBackupAesKey(
  password: string,
  salt: Uint8Array,
  iterations: number,
  usage: 'encrypt' | 'decrypt'
): Promise<CryptoKey> {
  const { subtle } = getWebCrypto();
  const normalized = password.trim();
  const keyMaterial = await subtle.importKey(
    'raw',
    new TextEncoder().encode(normalized),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: new Uint8Array(salt).buffer,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    [usage]
  );
}

export async function encryptBackupPayload(
  payload: FullBackupPayload,
  backupSecret: string,
  options?: { allowVerifiedAppPin?: boolean }
): Promise<EncryptedBackupEnvelope> {
  const minLength = options?.allowVerifiedAppPin
    ? 4
    : BACKUP_PASSWORD_MIN_LENGTH;
  if (
    typeof backupSecret !== 'string' ||
    backupSecret.trim().length < minLength
  ) {
    throw new BackupCryptoError(
      'invalid_format',
      `Backup password or recovery key must be at least ${minLength} characters.`
    );
  }
  let cryptoApi: Crypto;
  try {
    cryptoApi = getWebCrypto();
  } catch {
    throw new BackupCryptoError(
      'crypto_unavailable',
      'Web Crypto API is unavailable.'
    );
  }
  const salt = cryptoApi.getRandomValues(new Uint8Array(PIN_SALT_BYTES));
  const iv = cryptoApi.getRandomValues(new Uint8Array(AES_GCM_IV_BYTES));
  const key = await deriveBackupAesKey(
    backupSecret,
    salt,
    PBKDF2_ITERATIONS,
    'encrypt'
  );
  const plaintext = new TextEncoder().encode(JSON.stringify(payload));
  const cipherBuf = await cryptoApi.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: new Uint8Array(iv).buffer,
      additionalData: new Uint8Array(BACKUP_AAD).buffer,
    },
    key,
    plaintext
  );
  const includesPhotos =
    typeof payload.includesPhotos === 'boolean'
      ? payload.includesPhotos
      : Array.isArray(payload.photos);
  return {
    format: 'amar-bari-encrypted-backup',
    backupEncVersion: BACKUP_ENVELOPE_VERSION,
    cipher: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    salt: toBase64Url(salt),
    iv: toBase64Url(iv),
    exportedAt: payload.exportedAt,
    payloadVersion: typeof payload.version === 'number' ? payload.version : 2,
    includesPhotos,
    ciphertext: toBase64Url(new Uint8Array(cipherBuf)),
  };
}

/**
 * Verifies the user's current app PIN or passphrase against `storedPinHash`
 * before encrypting a portable backup with that same secret, preventing typos
 * while still enforcing the 10-character minimum on separate backup passwords.
 */
export async function encryptBackupPayloadWithAppSecret(params: {
  payload: FullBackupPayload;
  appSecret: string;
  storedPinHash: unknown;
  secretKind?: LockSecretKind;
}): Promise<EncryptedBackupEnvelope> {
  const check = await verifyLockSecretCredential(
    params.appSecret,
    params.storedPinHash,
    params.secretKind
  );
  if (!check.valid) {
    throw new BackupCryptoError(
      'wrong_password',
      'Current PIN or passphrase is incorrect.'
    );
  }
  return encryptBackupPayload(params.payload, params.appSecret, {
    allowVerifiedAppPin: true,
  });
}

export async function decryptBackupPayload(
  envelope: unknown,
  backupSecret: string
): Promise<FullBackupPayload> {
  if (!isEncryptedBackupEnvelope(envelope)) {
    throw new BackupCryptoError(
      'invalid_format',
      'File is not a valid encrypted Amar Bari backup.'
    );
  }
  const obj = envelope as unknown as Record<string, unknown>;
  if (
    obj.cipher !== 'AES-256-GCM' ||
    obj.kdf !== 'PBKDF2-SHA256' ||
    typeof obj.iterations !== 'number' ||
    !Number.isSafeInteger(obj.iterations) ||
    obj.iterations < MIN_PBKDF2_ITERATIONS ||
    obj.iterations > MAX_PBKDF2_ITERATIONS ||
    typeof obj.salt !== 'string' ||
    typeof obj.iv !== 'string' ||
    typeof obj.ciphertext !== 'string'
  ) {
    throw new BackupCryptoError(
      'invalid_format',
      'Encrypted backup header is malformed.'
    );
  }

  const salt = fromBase64Url(obj.salt);
  const iv = fromBase64Url(obj.iv);
  const ciphertext = fromBase64Url(obj.ciphertext);
  if (
    !salt ||
    salt.byteLength !== PIN_SALT_BYTES ||
    !iv ||
    iv.byteLength !== AES_GCM_IV_BYTES ||
    !ciphertext ||
    ciphertext.byteLength < 16
  ) {
    throw new BackupCryptoError(
      'invalid_format',
      'Encrypted backup payload is corrupted.'
    );
  }

  if (typeof backupSecret !== 'string' || !backupSecret.trim()) {
    throw new BackupCryptoError(
      'wrong_password',
      'Please enter your backup password or recovery key.'
    );
  }

  let cryptoApi: Crypto;
  try {
    cryptoApi = getWebCrypto();
  } catch {
    throw new BackupCryptoError(
      'crypto_unavailable',
      'Web Crypto API is unavailable.'
    );
  }

  try {
    const key = await deriveBackupAesKey(
      backupSecret,
      salt,
      obj.iterations,
      'decrypt'
    );
    const plainBuf = await cryptoApi.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: new Uint8Array(iv).buffer,
        additionalData: new Uint8Array(BACKUP_AAD).buffer,
      },
      key,
      new Uint8Array(ciphertext).buffer
    );
    const parsed = JSON.parse(new TextDecoder().decode(plainBuf)) as unknown;
    return validateBackupPayload(parsed);
  } catch (err) {
    if (err instanceof BackupCryptoError) throw err;
    if (err instanceof BackupValidationError) throw err;
    if (err instanceof SyntaxError) {
      throw new BackupValidationError({
        code: 'invalid_json',
        message: 'Decrypted backup does not contain valid JSON.',
      });
    }
    throw new BackupCryptoError(
      'wrong_password',
      'Wrong backup password or recovery key, or the backup file was tampered with.'
    );
  }
}

export function getDelayMsForFailedAttempts(failedAttempts: number): number {
  if (failedAttempts <= 1) return 0;
  if (failedAttempts === 2) return 2_000;
  if (failedAttempts === 3) return 5_000;
  if (failedAttempts === 4) return 15_000;
  if (failedAttempts === 5) return 60_000;
  if (failedAttempts === 6) return 300_000;
  return MAX_LOCKOUT_DURATION_MS;
}

export function computeNextLockoutState(
  prev: PinLockoutState,
  nowMs = Date.now()
): PinLockoutState {
  const safePrevCount =
    Number.isFinite(prev.failedAttempts) && prev.failedAttempts > 0
      ? Math.floor(prev.failedAttempts)
      : 0;
  const nextAttempts = safePrevCount + 1;
  const delayMs = getDelayMsForFailedAttempts(nextAttempts);
  return {
    failedAttempts: nextAttempts,
    lockedUntilMs: delayMs > 0 ? nowMs + delayMs : null,
    lastFailedAtMs: nowMs,
  };
}

export function sanitizePinLockoutState(
  raw: unknown,
  nowMs = Date.now()
): PinLockoutState {
  if (!raw || typeof raw !== 'object') {
    return { ...EMPTY_LOCKOUT_STATE };
  }
  const obj = raw as Record<string, unknown>;
  const failedAttempts =
    typeof obj.failedAttempts === 'number' &&
    Number.isFinite(obj.failedAttempts) &&
    obj.failedAttempts >= 0
      ? Math.min(1000, Math.floor(obj.failedAttempts))
      : 0;

  let lockedUntilMs: number | null = null;
  if (
    typeof obj.lockedUntilMs === 'number' &&
    Number.isFinite(obj.lockedUntilMs) &&
    obj.lockedUntilMs > nowMs
  ) {
    lockedUntilMs = Math.min(obj.lockedUntilMs, nowMs + MAX_LOCKOUT_DURATION_MS);
  }

  const lastFailedAtMs =
    typeof obj.lastFailedAtMs === 'number' &&
    Number.isFinite(obj.lastFailedAtMs) &&
    obj.lastFailedAtMs > 0 &&
    obj.lastFailedAtMs <= nowMs + 60_000
      ? obj.lastFailedAtMs
      : null;

  return {
    failedAttempts,
    lockedUntilMs,
    lastFailedAtMs,
  };
}

export function mergePinLockoutStates(
  a: unknown,
  b: unknown,
  nowMs = Date.now()
): PinLockoutState {
  const sa = sanitizePinLockoutState(a, nowMs);
  const sb = sanitizePinLockoutState(b, nowMs);
  const failedAttempts = Math.max(sa.failedAttempts, sb.failedAttempts);
  const maxLocked = Math.max(sa.lockedUntilMs ?? 0, sb.lockedUntilMs ?? 0);
  const maxLastFailed = Math.max(
    sa.lastFailedAtMs ?? 0,
    sb.lastFailedAtMs ?? 0
  );
  return {
    failedAttempts,
    lockedUntilMs: maxLocked > nowMs ? maxLocked : null,
    lastFailedAtMs: maxLastFailed > 0 ? maxLastFailed : null,
  };
}

export function loadPinLockoutState(
  dbState?: PinLockoutState | null,
  nowMs = Date.now()
): PinLockoutState {
  let localState: unknown = null;
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(LOCKOUT_STORAGE_KEY);
      if (raw) {
        localState = JSON.parse(raw);
      }
    }
  } catch {
    localState = null;
  }
  return mergePinLockoutStates(localState, dbState ?? null, nowMs);
}

export function savePinLockoutState(state: PinLockoutState): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LOCKOUT_STORAGE_KEY, JSON.stringify(state));
    }
  } catch {
    // Ignore storage quota/availability errors
  }
}

export function clearPinLockoutState(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(LOCKOUT_STORAGE_KEY);
    }
  } catch {
    // Ignore storage availability errors
  }
}

export function getRemainingCooldownSeconds(
  state: PinLockoutState,
  nowMs = Date.now()
): number {
  if (!state.lockedUntilMs || state.lockedUntilMs <= nowMs) {
    return 0;
  }
  return Math.ceil((state.lockedUntilMs - nowMs) / 1000);
}

// ============================================================================
// WebAuthn PRF Local Key-Wrapping & Client-Side Assertion Verification
// ============================================================================
// IMPORTANT THREAT-MODEL BOUNDARY:
// Amar Bari is a static client-only web app (GitHub Pages). WebAuthn is used
// here with the WebAuthn Level 3 `prf` extension + `userVerification: 'required'`
// to derive an ephemeral hardware/OS-bound wrapping key that unwraps `activeDek`
// without storing any plaintext DEK on disk. However, client-only verification
// of assertions is NOT independently verified by a trusted Relying Party server.

export const WEBAUTHN_META_VERSION = 1;
export const WEBAUTHN_PRF_SALT_BYTES = 32;
export const WEBAUTHN_CHALLENGE_BYTES = 32;
export const WEBAUTHN_CHALLENGE_TTL_MS = 120_000;

const WEBAUTHN_DEK_WRAP_AAD = new TextEncoder().encode(
  'amar-bari:webauthn-dek-wrap:v1'
);
const WEBAUTHN_HKDF_INFO = new TextEncoder().encode(
  'amar-bari:webauthn-prf-kek:v1'
);

interface PrfExtensionClientInputs {
  prf?: {
    eval?: {
      first: BufferSource;
    };
  };
}

interface PrfExtensionClientOutputs {
  prf?: {
    enabled?: boolean;
    results?: {
      first?: ArrayBuffer;
    };
  };
}

export type WebAuthnFailureReason =
  | 'cancelled'
  | 'unsupported'
  | 'prf_unavailable'
  | 'invalid_state'
  | 'malformed'
  | 'verification_failed';

export class WebAuthnUnlockError extends Error {
  readonly reason: WebAuthnFailureReason;
  constructor(reason: WebAuthnFailureReason, message: string) {
    super(message);
    this.name = 'WebAuthnUnlockError';
    this.reason = reason;
  }
}

export interface WebAuthnCapabilities {
  supported: boolean;
  secureContext: boolean;
  platformAuthenticatorAvailable: boolean;
}

export interface WebAuthnUnlockResult {
  valid: boolean;
  reason?: WebAuthnFailureReason;
  nextSignCount?: number;
  signatureVerifiedLocally: boolean;
}

// Ephemeral single-use challenge held only in JS memory (never persisted)
let pendingWebAuthnChallenge: {
  kind: 'create' | 'get';
  bytes: Uint8Array;
  expiresAtMs: number;
} | null = null;

export function issueWebAuthnChallenge(
  kind: 'create' | 'get',
  nowMs = Date.now()
): Uint8Array {
  const cryptoApi = getWebCrypto();
  const bytes = cryptoApi.getRandomValues(
    new Uint8Array(WEBAUTHN_CHALLENGE_BYTES)
  );
  pendingWebAuthnChallenge = {
    kind,
    bytes,
    expiresAtMs: nowMs + WEBAUTHN_CHALLENGE_TTL_MS,
  };
  return new Uint8Array(bytes);
}

export function consumeWebAuthnChallenge(
  kind: 'create' | 'get',
  nowMs = Date.now()
): Uint8Array | null {
  const current = pendingWebAuthnChallenge;
  pendingWebAuthnChallenge = null;
  if (!current || current.kind !== kind || nowMs > current.expiresAtMs) {
    return null;
  }
  return current.bytes;
}

export function clearPendingWebAuthnChallenge(): void {
  pendingWebAuthnChallenge = null;
}

function toArrayBuffer(view: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(view.byteLength);
  copy.set(view);
  return copy.buffer;
}

function getRuntimeLocation(): { origin: string; hostname: string } {
  const loc = (globalThis as { location?: { origin?: string; hostname?: string } })
    .location;
  if (!loc || !loc.origin || !loc.hostname) {
    throw new WebAuthnUnlockError(
      'unsupported',
      'Browser origin information is unavailable.'
    );
  }
  return { origin: loc.origin, hostname: loc.hostname };
}

function getRuntimeCredentials(): CredentialsContainer {
  const nav = (globalThis as { navigator?: { credentials?: CredentialsContainer } })
    .navigator;
  if (
    !nav ||
    !nav.credentials ||
    typeof nav.credentials.create !== 'function' ||
    typeof nav.credentials.get !== 'function'
  ) {
    throw new WebAuthnUnlockError(
      'unsupported',
      'WebAuthn API is not available in this browser.'
    );
  }
  return nav.credentials;
}

export async function checkWebAuthnCapabilities(): Promise<WebAuthnCapabilities> {
  const isSecure =
    typeof globalThis !== 'undefined' &&
    Boolean((globalThis as { isSecureContext?: boolean }).isSecureContext);
  const pkc = (globalThis as { PublicKeyCredential?: typeof PublicKeyCredential })
    .PublicKeyCredential;
  const nav = (globalThis as { navigator?: { credentials?: CredentialsContainer } })
    .navigator;
  const hasApi =
    Boolean(pkc) &&
    Boolean(nav?.credentials) &&
    typeof nav?.credentials?.create === 'function' &&
    typeof nav?.credentials?.get === 'function';

  if (!isSecure || !hasApi || !pkc) {
    return {
      supported: false,
      secureContext: isSecure,
      platformAuthenticatorAvailable: false,
    };
  }

  let platformAvailable = false;
  try {
    if (typeof pkc.isUserVerifyingPlatformAuthenticatorAvailable === 'function') {
      platformAvailable =
        await pkc.isUserVerifyingPlatformAuthenticatorAvailable();
    }
  } catch {
    platformAvailable = false;
  }

  return {
    supported: true,
    secureContext: isSecure,
    platformAuthenticatorAvailable: platformAvailable,
  };
}

export function parseWebAuthnMetadata(meta: unknown): {
  credentialId: Uint8Array;
  rpId: string;
  publicKeySpki: Uint8Array | null;
  publicKeyAlg: number | null;
  prfSalt: Uint8Array;
  wrappedDek: Uint8Array;
  dekIv: Uint8Array;
  signCount: number;
  registeredAt: string;
} | null {
  if (!meta || typeof meta !== 'object') return null;
  const obj = meta as Record<string, unknown>;
  if (obj.version !== WEBAUTHN_META_VERSION) return null;
  if (
    typeof obj.credentialId !== 'string' ||
    typeof obj.rpId !== 'string' ||
    !obj.rpId ||
    obj.rpId.length > 255 ||
    typeof obj.prfSalt !== 'string' ||
    typeof obj.wrappedDek !== 'string' ||
    typeof obj.dekIv !== 'string' ||
    typeof obj.registeredAt !== 'string'
  ) {
    return null;
  }
  if (
    typeof obj.signCount !== 'number' ||
    !Number.isSafeInteger(obj.signCount) ||
    obj.signCount < 0
  ) {
    return null;
  }

  const credentialId = fromBase64Url(obj.credentialId);
  const prfSalt = fromBase64Url(obj.prfSalt);
  const wrappedDek = fromBase64Url(obj.wrappedDek);
  const dekIv = fromBase64Url(obj.dekIv);

  if (
    !credentialId ||
    credentialId.byteLength < 16 ||
    !prfSalt ||
    prfSalt.byteLength !== WEBAUTHN_PRF_SALT_BYTES ||
    !wrappedDek ||
    wrappedDek.byteLength < 32 ||
    !dekIv ||
    dekIv.byteLength !== AES_GCM_IV_BYTES
  ) {
    return null;
  }

  let publicKeySpki: Uint8Array | null = null;
  let publicKeyAlg: number | null = null;
  if (obj.publicKeySpki !== null && obj.publicKeySpki !== undefined) {
    if (
      typeof obj.publicKeySpki !== 'string' ||
      typeof obj.publicKeyAlg !== 'number' ||
      !Number.isSafeInteger(obj.publicKeyAlg)
    ) {
      return null;
    }
    publicKeySpki = fromBase64Url(obj.publicKeySpki);
    if (!publicKeySpki || publicKeySpki.byteLength < 24) {
      return null;
    }
    publicKeyAlg = obj.publicKeyAlg;
  }

  return {
    credentialId,
    rpId: obj.rpId,
    publicKeySpki,
    publicKeyAlg,
    prfSalt,
    wrappedDek,
    dekIv,
    signCount: obj.signCount,
    registeredAt: obj.registeredAt,
  };
}

export async function validateWebAuthnClientData(params: {
  clientDataJson: BufferSource;
  expectedType: 'webauthn.create' | 'webauthn.get';
  expectedChallenge: Uint8Array;
  expectedOrigin: string;
}): Promise<Uint8Array> {
  const bytes =
    params.clientDataJson instanceof Uint8Array
      ? params.clientDataJson
      : new Uint8Array(
          params.clientDataJson instanceof ArrayBuffer
            ? params.clientDataJson
            : params.clientDataJson.buffer.slice(
                params.clientDataJson.byteOffset,
                params.clientDataJson.byteOffset + params.clientDataJson.byteLength
              )
        );
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(new TextDecoder().decode(bytes)) as Record<
      string,
      unknown
    >;
  } catch {
    throw new WebAuthnUnlockError(
      'verification_failed',
      'Malformed WebAuthn clientDataJSON.'
    );
  }

  if (parsed.type !== params.expectedType) {
    throw new WebAuthnUnlockError(
      'verification_failed',
      'Unexpected WebAuthn ceremony type.'
    );
  }
  if (typeof parsed.challenge !== 'string') {
    throw new WebAuthnUnlockError(
      'verification_failed',
      'Missing WebAuthn challenge.'
    );
  }
  const returnedChallenge = fromBase64Url(parsed.challenge);
  if (
    !returnedChallenge ||
    !constantTimeEqual(returnedChallenge, params.expectedChallenge)
  ) {
    throw new WebAuthnUnlockError(
      'verification_failed',
      'WebAuthn challenge verification failed.'
    );
  }
  if (
    parsed.origin !== params.expectedOrigin ||
    (parsed.crossOrigin !== undefined && parsed.crossOrigin !== false)
  ) {
    throw new WebAuthnUnlockError(
      'verification_failed',
      'WebAuthn origin mismatch.'
    );
  }

  const { subtle } = getWebCrypto();
  const hashBuf = await subtle.digest('SHA-256', toArrayBuffer(bytes));
  return new Uint8Array(hashBuf);
}

export async function parseAndVerifyAuthenticatorData(params: {
  authData: BufferSource;
  expectedRpId: string;
  requireUv?: boolean;
}): Promise<{
  rpIdHash: Uint8Array;
  flags: number;
  up: boolean;
  uv: boolean;
  signCount: number;
}> {
  const bytes =
    params.authData instanceof Uint8Array
      ? params.authData
      : new Uint8Array(
          params.authData instanceof ArrayBuffer
            ? params.authData
            : params.authData.buffer.slice(
                params.authData.byteOffset,
                params.authData.byteOffset + params.authData.byteLength
              )
        );
  if (bytes.byteLength < 37) {
    throw new WebAuthnUnlockError(
      'verification_failed',
      'Truncated WebAuthn authenticatorData.'
    );
  }

  const rpIdHash = bytes.subarray(0, 32);
  const { subtle } = getWebCrypto();
  const expectedRpIdHashBuf = await subtle.digest(
    'SHA-256',
    toArrayBuffer(new TextEncoder().encode(params.expectedRpId))
  );
  const expectedRpIdHash = new Uint8Array(expectedRpIdHashBuf);
  if (!constantTimeEqual(rpIdHash, expectedRpIdHash)) {
    throw new WebAuthnUnlockError(
      'verification_failed',
      'WebAuthn rpIdHash mismatch.'
    );
  }

  const flags = bytes[32];
  const up = (flags & 0x01) !== 0;
  const uv = (flags & 0x04) !== 0;

  if (!up) {
    throw new WebAuthnUnlockError(
      'verification_failed',
      'User Presence (UP) flag was not set by authenticator.'
    );
  }
  if (params.requireUv !== false && !uv) {
    throw new WebAuthnUnlockError(
      'verification_failed',
      'User Verification (UV) flag was not set by authenticator.'
    );
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const signCount = view.getUint32(33, false);

  return {
    rpIdHash: new Uint8Array(rpIdHash),
    flags,
    up,
    uv,
    signCount,
  };
}

/**
 * Converts an ASN.1 DER ECDSA signature (as returned by WebAuthn authenticators)
 * into fixed-width IEEE P1363 `(r || s)` format required by Web Crypto ECDSA.
 */
export function derEcdsaToP1363(
  der: Uint8Array,
  coordinateSize = 32
): Uint8Array | null {
  if (der.length < 8 || der[0] !== 0x30) return null;
  let offset = 1;
  let seqLen = der[offset++];
  if (seqLen & 0x80) {
    const numLenBytes = seqLen & 0x7f;
    if (numLenBytes !== 1 || offset >= der.length) return null;
    seqLen = der[offset++];
  }
  if (offset + seqLen !== der.length) return null;

  const readInt = (): Uint8Array | null => {
    if (offset + 2 > der.length || der[offset] !== 0x02) return null;
    offset++;
    const len = der[offset++];
    if (len === 0 || offset + len > der.length) return null;
    const raw = der.subarray(offset, offset + len);
    offset += len;
    // Strip optional single leading sign-extension zero byte
    let trimmed = raw;
    while (trimmed.length > coordinateSize && trimmed[0] === 0x00) {
      trimmed = trimmed.subarray(1);
    }
    if (trimmed.length > coordinateSize) return null;
    const out = new Uint8Array(coordinateSize);
    out.set(trimmed, coordinateSize - trimmed.length);
    return out;
  };

  const r = readInt();
  const s = readInt();
  if (!r || !s || offset !== der.length) return null;

  const p1363 = new Uint8Array(coordinateSize * 2);
  p1363.set(r, 0);
  p1363.set(s, coordinateSize);
  return p1363;
}

async function importSpkiPublicKey(
  spki: Uint8Array,
  coseAlg: number
): Promise<{ key: CryptoKey; alg: number } | null> {
  const { subtle } = getWebCrypto();
  try {
    if (coseAlg === -7) {
      const key = await subtle.importKey(
        'spki',
        toArrayBuffer(spki),
        { name: 'ECDSA', namedCurve: 'P-256' },
        false,
        ['verify']
      );
      return { key, alg: -7 };
    }
    if (coseAlg === -257) {
      const key = await subtle.importKey(
        'spki',
        toArrayBuffer(spki),
        { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
        false,
        ['verify']
      );
      return { key, alg: -257 };
    }
    if (coseAlg === -8) {
      const key = await subtle.importKey(
        'spki',
        toArrayBuffer(spki),
        { name: 'Ed25519' },
        false,
        ['verify']
      );
      return { key, alg: -8 };
    }
  } catch {
    return null;
  }
  return null;
}

export async function verifyWebAuthnAssertionSignature(params: {
  publicKeySpki: Uint8Array;
  publicKeyAlg: number;
  authData: Uint8Array;
  clientDataHash: Uint8Array;
  signature: Uint8Array;
}): Promise<boolean> {
  const imported = await importSpkiPublicKey(
    params.publicKeySpki,
    params.publicKeyAlg
  );
  if (!imported) {
    return false;
  }

  const signedPayload = new Uint8Array(
    params.authData.byteLength + params.clientDataHash.byteLength
  );
  signedPayload.set(params.authData, 0);
  signedPayload.set(params.clientDataHash, params.authData.byteLength);

  const { subtle } = getWebCrypto();
  try {
    if (imported.alg === -7) {
      const p1363Sig = derEcdsaToP1363(params.signature, 32);
      if (!p1363Sig) return false;
      return await subtle.verify(
        { name: 'ECDSA', hash: 'SHA-256' },
        imported.key,
        toArrayBuffer(p1363Sig),
        toArrayBuffer(signedPayload)
      );
    }
    if (imported.alg === -257) {
      return await subtle.verify(
        'RSASSA-PKCS1-v1_5',
        imported.key,
        toArrayBuffer(params.signature),
        toArrayBuffer(signedPayload)
      );
    }
    if (imported.alg === -8) {
      return await subtle.verify(
        'Ed25519',
        imported.key,
        toArrayBuffer(params.signature),
        toArrayBuffer(signedPayload)
      );
    }
  } catch {
    return false;
  }
  return false;
}

async function derivePrfWrappingKek(
  prfOutput: Uint8Array,
  prfSalt: Uint8Array
): Promise<CryptoKey> {
  if (prfOutput.byteLength < 32) {
    throw new WebAuthnUnlockError(
      'prf_unavailable',
      'Authenticator returned insufficient PRF key material.'
    );
  }
  const { subtle } = getWebCrypto();
  const prfBuffer = toArrayBuffer(prfOutput);
  const prfView = new Uint8Array(prfBuffer);
  try {
    const baseKey = await subtle.importKey('raw', prfBuffer, 'HKDF', false, [
      'deriveKey',
    ]);
    return await subtle.deriveKey(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: toArrayBuffer(prfSalt),
        info: toArrayBuffer(WEBAUTHN_HKDF_INFO),
      },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['wrapKey', 'unwrapKey']
    );
  } finally {
    prfView.fill(0);
  }
}

export async function wrapDekWithPrfOutput(params: {
  extractableDek: CryptoKey;
  prfOutput: Uint8Array;
  prfSalt: Uint8Array;
}): Promise<{ wrappedDek: Uint8Array; dekIv: Uint8Array }> {
  const cryptoApi = getWebCrypto();
  const dekIv = cryptoApi.getRandomValues(new Uint8Array(AES_GCM_IV_BYTES));
  const bioKek = await derivePrfWrappingKek(params.prfOutput, params.prfSalt);
  const wrappedBuf = await cryptoApi.subtle.wrapKey(
    'raw',
    params.extractableDek,
    bioKek,
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(dekIv),
      additionalData: toArrayBuffer(WEBAUTHN_DEK_WRAP_AAD),
    }
  );
  return {
    wrappedDek: new Uint8Array(wrappedBuf),
    dekIv,
  };
}

export async function unwrapDekWithPrfOutput(params: {
  wrappedDek: Uint8Array;
  dekIv: Uint8Array;
  prfOutput: Uint8Array;
  prfSalt: Uint8Array;
}): Promise<CryptoKey> {
  const cryptoApi = getWebCrypto();
  const bioKek = await derivePrfWrappingKek(params.prfOutput, params.prfSalt);
  return cryptoApi.subtle.unwrapKey(
    'raw',
    toArrayBuffer(params.wrappedDek),
    bioKek,
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(params.dekIv),
      additionalData: toArrayBuffer(WEBAUTHN_DEK_WRAP_AAD),
    },
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export function classifyWebAuthnError(err: unknown): WebAuthnFailureReason {
  if (err instanceof WebAuthnUnlockError) {
    return err.reason;
  }
  if (err && typeof err === 'object' && 'name' in err) {
    const name = String((err as { name?: unknown }).name);
    if (name === 'NotAllowedError' || name === 'AbortError') {
      return 'cancelled';
    }
    if (name === 'InvalidStateError') {
      return 'invalid_state';
    }
    if (
      name === 'NotSupportedError' ||
      name === 'SecurityError' ||
      name === 'ConstraintError' ||
      name === 'NotReadableError'
    ) {
      return 'unsupported';
    }
  }
  return 'verification_failed';
}

async function verifyAndExtractAssertion(params: {
  credential: PublicKeyCredential;
  expectedCredId: Uint8Array;
  expectedChallenge: Uint8Array;
  expectedOrigin: string;
  expectedRpId: string;
  storedSignCount: number;
  publicKeySpki: Uint8Array | null;
  publicKeyAlg: number | null;
}): Promise<{
  nextSignCount: number;
  prfOutput: Uint8Array;
  signatureVerifiedLocally: boolean;
}> {
  if (params.credential.type !== 'public-key') {
    throw new WebAuthnUnlockError(
      'verification_failed',
      'Unexpected credential type.'
    );
  }
  const returnedId = new Uint8Array(params.credential.rawId);
  if (!constantTimeEqual(returnedId, params.expectedCredId)) {
    throw new WebAuthnUnlockError(
      'verification_failed',
      'Returned credential ID does not match the registered credential.'
    );
  }

  const response = params.credential.response as AuthenticatorAssertionResponse;
  if (
    !response ||
    !response.clientDataJSON ||
    !response.authenticatorData ||
    !response.signature
  ) {
    throw new WebAuthnUnlockError(
      'malformed',
      'Incomplete AuthenticatorAssertionResponse.'
    );
  }

  const clientDataHash = await validateWebAuthnClientData({
    clientDataJson: response.clientDataJSON,
    expectedType: 'webauthn.get',
    expectedChallenge: params.expectedChallenge,
    expectedOrigin: params.expectedOrigin,
  });

  const authDataBytes = new Uint8Array(response.authenticatorData);
  const parsedAuthData = await parseAndVerifyAuthenticatorData({
    authData: authDataBytes,
    expectedRpId: params.expectedRpId,
    requireUv: true,
  });

  if (
    params.storedSignCount > 0 &&
    parsedAuthData.signCount > 0 &&
    parsedAuthData.signCount <= params.storedSignCount
  ) {
    throw new WebAuthnUnlockError(
      'verification_failed',
      'WebAuthn signature counter did not advance.'
    );
  }

  let signatureVerifiedLocally = false;
  if (params.publicKeySpki && params.publicKeyAlg !== null) {
    const okSig = await verifyWebAuthnAssertionSignature({
      publicKeySpki: params.publicKeySpki,
      publicKeyAlg: params.publicKeyAlg,
      authData: authDataBytes,
      clientDataHash,
      signature: new Uint8Array(response.signature),
    });
    if (!okSig) {
      throw new WebAuthnUnlockError(
        'verification_failed',
        'WebAuthn cryptographic signature verification failed.'
      );
    }
    signatureVerifiedLocally = true;
  }

  const extResults =
    typeof params.credential.getClientExtensionResults === 'function'
      ? (params.credential.getClientExtensionResults() as PrfExtensionClientOutputs)
      : undefined;
  const prfFirst = extResults?.prf?.results?.first;
  if (!prfFirst || prfFirst.byteLength < 32) {
    throw new WebAuthnUnlockError(
      'prf_unavailable',
      'Authenticator did not return WebAuthn PRF output to unwrap local encryption key.'
    );
  }

  return {
    nextSignCount: Math.max(params.storedSignCount, parsedAuthData.signCount),
    prfOutput: new Uint8Array(prfFirst),
    signatureVerifiedLocally,
  };
}

/**
 * Registers a WebAuthn passkey/biometric credential with `userVerification: 'required'`
 * and the `prf` extension, then wraps the user's DEK with HKDF(PRF output) so the DEK
 * is never persisted in plaintext. Requires verifying the current PIN/passphrase first.
 */
export async function registerWebAuthnUnlock(params: {
  currentSecret: string;
  storedPinHash: unknown;
  currentMeta: unknown;
}): Promise<WebAuthnUnlockMetadata> {
  const caps = await checkWebAuthnCapabilities();
  if (!caps.supported) {
    throw new WebAuthnUnlockError(
      'unsupported',
      'WebAuthn is unavailable in this browser or context.'
    );
  }
  const parsedMeta = parseEncryptionMetadata(params.currentMeta);
  if (!parsedMeta) {
    throw new EncryptionNotInitializedError(
      'Device encryption must be initialized first.'
    );
  }
  const secretCheck = await verifyLockSecretCredential(
    params.currentSecret,
    params.storedPinHash,
    parsedMeta.secretKind
  );
  if (!secretCheck.valid) {
    throw new Error('Current PIN or passphrase is incorrect.');
  }

  const cryptoApi = getWebCrypto();
  const { origin, hostname } = getRuntimeLocation();
  const credentials = getRuntimeCredentials();

  // Unwrap DEK strictly inside this scope using verified user secret
  const currentKek = await deriveWrappingKek(
    params.currentSecret,
    parsedMeta.kdfSalt,
    parsedMeta.iterations
  );
  const extractableDek = await cryptoApi.subtle.unwrapKey(
    'raw',
    toArrayBuffer(parsedMeta.wrappedDek),
    currentKek,
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(parsedMeta.dekIv),
      additionalData: toArrayBuffer(DEK_WRAP_AAD),
    },
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );

  const prfSalt = cryptoApi.getRandomValues(
    new Uint8Array(WEBAUTHN_PRF_SALT_BYTES)
  );
  const userId = cryptoApi.getRandomValues(new Uint8Array(16));
  const createChallenge = issueWebAuthnChallenge('create');

  let createdCred: Credential | null = null;
  try {
    const publicKeyOptions: PublicKeyCredentialCreationOptions & {
      extensions?: AuthenticationExtensionsClientInputs & PrfExtensionClientInputs;
    } = {
      challenge: toArrayBuffer(createChallenge),
      rp: { name: 'Amar Bari', id: hostname },
      user: {
        id: toArrayBuffer(userId),
        name: 'amar-bari-owner',
        displayName: 'Amar Bari Owner',
      },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
        { type: 'public-key', alg: -8 },
      ],
      authenticatorSelection: {
        userVerification: 'required',
        residentKey: 'preferred',
      },
      timeout: 60_000,
      attestation: 'none',
      extensions: {
        prf: {
          eval: {
            first: toArrayBuffer(prfSalt),
          },
        },
      } as AuthenticationExtensionsClientInputs,
    };

    createdCred = await credentials.create({ publicKey: publicKeyOptions });
  } catch (err) {
    consumeWebAuthnChallenge('create');
    throw new WebAuthnUnlockError(
      classifyWebAuthnError(err),
      err instanceof Error ? err.message : 'WebAuthn registration failed.'
    );
  }

  const expectedCreateChallenge = consumeWebAuthnChallenge('create');
  if (
    !createdCred ||
    !(createdCred as PublicKeyCredential).rawId ||
    (createdCred as PublicKeyCredential).type !== 'public-key' ||
    !expectedCreateChallenge
  ) {
    throw new WebAuthnUnlockError(
      'verification_failed',
      'WebAuthn registration did not return a valid public-key credential.'
    );
  }

  const pkCred = createdCred as PublicKeyCredential;
  const attResp = pkCred.response as AuthenticatorAttestationResponse;
  if (!attResp || !attResp.clientDataJSON) {
    throw new WebAuthnUnlockError(
      'malformed',
      'WebAuthn attestation response missing clientDataJSON.'
    );
  }

  await validateWebAuthnClientData({
    clientDataJson: attResp.clientDataJSON,
    expectedType: 'webauthn.create',
    expectedChallenge: expectedCreateChallenge,
    expectedOrigin: origin,
  });

  if (typeof attResp.getAuthenticatorData === 'function') {
    const regAuthData = attResp.getAuthenticatorData();
    if (regAuthData) {
      await parseAndVerifyAuthenticatorData({
        authData: regAuthData,
        expectedRpId: hostname,
        requireUv: true,
      });
    }
  }

  const extResults =
    typeof pkCred.getClientExtensionResults === 'function'
      ? (pkCred.getClientExtensionResults() as PrfExtensionClientOutputs)
      : undefined;
  if (!extResults?.prf?.enabled) {
    throw new WebAuthnUnlockError(
      'prf_unavailable',
      'This browser or authenticator does not support the WebAuthn PRF extension needed to protect encryption keys.'
    );
  }

  let publicKeySpkiBytes: Uint8Array | null = null;
  let publicKeyAlg: number | null = null;
  if (
    typeof attResp.getPublicKey === 'function' &&
    typeof attResp.getPublicKeyAlgorithm === 'function'
  ) {
    const rawSpki = attResp.getPublicKey();
    const rawAlg = attResp.getPublicKeyAlgorithm();
    if (rawSpki) {
      const spkiBytes = new Uint8Array(rawSpki);
      const imported = await importSpkiPublicKey(spkiBytes, rawAlg);
      if (imported) {
        publicKeySpkiBytes = spkiBytes;
        publicKeyAlg = imported.alg;
      }
    }
  }

  const credIdBytes = new Uint8Array(pkCred.rawId);
  let signCount = 0;
  let prfOutput: Uint8Array | null = extResults.prf.results?.first
    ? new Uint8Array(extResults.prf.results.first)
    : null;

  // Per WebAuthn Level 3, many authenticators return prf.enabled=true on create()
  // and evaluate prf.results.first during get(). Run one verification get() if needed.
  if (!prfOutput || prfOutput.byteLength < 32) {
    const getChallenge = issueWebAuthnChallenge('get');
    let assertionCred: Credential | null = null;
    try {
      const getOptions: PublicKeyCredentialRequestOptions & {
        extensions?: AuthenticationExtensionsClientInputs & PrfExtensionClientInputs;
      } = {
        challenge: toArrayBuffer(getChallenge),
        rpId: hostname,
        allowCredentials: [
          {
            id: toArrayBuffer(credIdBytes),
            type: 'public-key',
          },
        ],
        userVerification: 'required',
        timeout: 60_000,
        extensions: {
          prf: {
            eval: {
              first: toArrayBuffer(prfSalt),
            },
          },
        } as AuthenticationExtensionsClientInputs,
      };
      assertionCred = await credentials.get({ publicKey: getOptions });
    } catch (err) {
      consumeWebAuthnChallenge('get');
      throw new WebAuthnUnlockError(
        classifyWebAuthnError(err),
        err instanceof Error
          ? err.message
          : 'WebAuthn PRF confirmation failed.'
      );
    }

    const expectedGetChallenge = consumeWebAuthnChallenge('get');
    if (!assertionCred || !expectedGetChallenge) {
      throw new WebAuthnUnlockError(
        'verification_failed',
        'Failed to confirm WebAuthn credential.'
      );
    }
    const verified = await verifyAndExtractAssertion({
      credential: assertionCred as PublicKeyCredential,
      expectedCredId: credIdBytes,
      expectedChallenge: expectedGetChallenge,
      expectedOrigin: origin,
      expectedRpId: hostname,
      storedSignCount: 0,
      publicKeySpki: publicKeySpkiBytes,
      publicKeyAlg,
    });
    signCount = verified.nextSignCount;
    prfOutput = verified.prfOutput;
  }

  let wrappedDekResult: { wrappedDek: Uint8Array; dekIv: Uint8Array };
  try {
    wrappedDekResult = await wrapDekWithPrfOutput({
      extractableDek,
      prfOutput,
      prfSalt,
    });
  } finally {
    prfOutput.fill(0);
  }
  const { wrappedDek, dekIv } = wrappedDekResult;

  return {
    version: WEBAUTHN_META_VERSION,
    credentialId: toBase64Url(credIdBytes),
    rpId: hostname,
    publicKeySpki: publicKeySpkiBytes ? toBase64Url(publicKeySpkiBytes) : null,
    publicKeyAlg,
    prfSalt: toBase64Url(prfSalt),
    wrappedDek: toBase64Url(wrappedDek),
    dekIv: toBase64Url(dekIv),
    signCount,
    registeredAt: new Date().toISOString(),
  };
}

/**
 * Unlocks `activeDek` via WebAuthn `userVerification: 'required'`, validating
 * the single-use challenge, origin, rpIdHash, UV/UP flags, credential ID,
 * local cryptographic signature (when SPKI is stored), and AES-GCM unwrapping
 * of the DEK using the hardware-derived PRF secret.
 */
export async function unlockEncryptionWithWebAuthn(
  webauthnMeta: unknown
): Promise<WebAuthnUnlockResult> {
  const parsed = parseWebAuthnMetadata(webauthnMeta);
  if (!parsed) {
    return {
      valid: false,
      reason: 'malformed',
      signatureVerifiedLocally: false,
    };
  }

  const caps = await checkWebAuthnCapabilities();
  if (!caps.supported) {
    return {
      valid: false,
      reason: 'unsupported',
      signatureVerifiedLocally: false,
    };
  }

  const { origin, hostname } = getRuntimeLocation();
  if (parsed.rpId !== hostname) {
    return {
      valid: false,
      reason: 'verification_failed',
      signatureVerifiedLocally: false,
    };
  }

  const credentials = getRuntimeCredentials();
  const challenge = issueWebAuthnChallenge('get');

  let assertionCred: Credential | null = null;
  try {
    const requestOptions: PublicKeyCredentialRequestOptions & {
      extensions?: AuthenticationExtensionsClientInputs & PrfExtensionClientInputs;
    } = {
      challenge: toArrayBuffer(challenge),
      rpId: parsed.rpId,
      allowCredentials: [
        {
          id: toArrayBuffer(parsed.credentialId),
          type: 'public-key',
        },
      ],
      userVerification: 'required',
      timeout: 60_000,
      extensions: {
        prf: {
          eval: {
            first: toArrayBuffer(parsed.prfSalt),
          },
        },
      } as AuthenticationExtensionsClientInputs,
    };
    assertionCred = await credentials.get({ publicKey: requestOptions });
  } catch (err) {
    consumeWebAuthnChallenge('get');
    return {
      valid: false,
      reason: classifyWebAuthnError(err),
      signatureVerifiedLocally: false,
    };
  }

  const expectedChallenge = consumeWebAuthnChallenge('get');
  if (!assertionCred || !expectedChallenge) {
    return {
      valid: false,
      reason: 'verification_failed',
      signatureVerifiedLocally: false,
    };
  }

  let verifiedPrfOutput: Uint8Array | null = null;
  try {
    const verified = await verifyAndExtractAssertion({
      credential: assertionCred as PublicKeyCredential,
      expectedCredId: parsed.credentialId,
      expectedChallenge,
      expectedOrigin: origin,
      expectedRpId: parsed.rpId,
      storedSignCount: parsed.signCount,
      publicKeySpki: parsed.publicKeySpki,
      publicKeyAlg: parsed.publicKeyAlg,
    });
    verifiedPrfOutput = verified.prfOutput;

    const runtimeDek = await unwrapDekWithPrfOutput({
      wrappedDek: parsed.wrappedDek,
      dekIv: parsed.dekIv,
      prfOutput: verified.prfOutput,
      prfSalt: parsed.prfSalt,
    });

    activeDek = runtimeDek;
    return {
      valid: true,
      nextSignCount: verified.nextSignCount,
      signatureVerifiedLocally: verified.signatureVerifiedLocally,
    };
  } catch (err) {
    activeDek = null;
    return {
      valid: false,
      reason: classifyWebAuthnError(err),
      signatureVerifiedLocally: false,
    };
  } finally {
    verifiedPrfOutput?.fill(0);
  }
}
