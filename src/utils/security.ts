import type {
  EncryptedBackupEnvelope,
  EncryptedRecordEnvelope,
  EncryptionMetadata,
  FullBackupPayload,
  LockSecretKind,
  PinLockoutState,
} from '../types/ledger';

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
  backupSecret: string
): Promise<EncryptedBackupEnvelope> {
  if (
    typeof backupSecret !== 'string' ||
    backupSecret.trim().length < BACKUP_PASSWORD_MIN_LENGTH
  ) {
    throw new BackupCryptoError(
      'invalid_format',
      `Backup password or recovery key must be at least ${BACKUP_PASSWORD_MIN_LENGTH} characters.`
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
  return {
    format: 'amar-bari-encrypted-backup',
    backupEncVersion: BACKUP_ENVELOPE_VERSION,
    cipher: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    salt: toBase64Url(salt),
    iv: toBase64Url(iv),
    exportedAt: payload.exportedAt,
    ciphertext: toBase64Url(new Uint8Array(cipherBuf)),
  };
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
    const parsed = JSON.parse(
      new TextDecoder().decode(plainBuf)
    ) as FullBackupPayload;
    if (
      !parsed ||
      !Array.isArray(parsed.properties) ||
      !Array.isArray(parsed.units)
    ) {
      throw new BackupCryptoError(
        'invalid_format',
        'Decrypted backup does not contain valid Amar Bari records.'
      );
    }
    return parsed;
  } catch (err) {
    if (err instanceof BackupCryptoError) throw err;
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
