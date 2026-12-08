import type { PinLockoutState } from '../types/ledger';

export const PIN_CREDENTIAL_VERSION = 'v2';
export const PIN_KDF_ALGORITHM = 'pbkdf2-sha256';
export const PBKDF2_ITERATIONS = 310_000;
export const MIN_PBKDF2_ITERATIONS = 100_000;
export const MAX_PBKDF2_ITERATIONS = 5_000_000;
export const PIN_SALT_BYTES = 16;
export const PIN_HASH_BYTES = 32;

export const LOCKOUT_TRIGGER_ATTEMPTS = 5;
export const MAX_LOCKOUT_DURATION_MS = 15 * 60 * 1000;
export const LOCKOUT_STORAGE_KEY = 'amar_bari_pin_lockout_v1';

export type ParsedPinCredential =
  | {
      kind: 'v2';
      algorithm: typeof PIN_KDF_ALGORITHM;
      iterations: number;
      salt: Uint8Array;
      hash: Uint8Array;
    }
  | { kind: 'legacy-sha256'; hashBytes: Uint8Array }
  | { kind: 'legacy-fnv'; fnvHash: string }
  | { kind: 'invalid' };

export interface PinVerificationResult {
  valid: boolean;
  upgradedCredential: string | null;
  malformed: boolean;
}

export const EMPTY_LOCKOUT_STATE: PinLockoutState = {
  failedAttempts: 0,
  lockedUntilMs: null,
  lastFailedAtMs: null,
};

export function isValidPin(pin: unknown): pin is string {
  return typeof pin === 'string' && /^\d{4}$/.test(pin);
}

function getSubtleCrypto(): SubtleCrypto {
  const c = globalThis.crypto;
  if (!c || !c.subtle || typeof c.getRandomValues !== 'function') {
    throw new Error(
      'Secure Web Crypto API is unavailable in this browser context.'
    );
  }
  return c.subtle;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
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

function hexToBytes(hex: string): Uint8Array | null {
  if (!/^[0-9a-f]{64}$/i.test(hex)) return null;
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function derivePbkdf2Sha256(
  pin: string,
  salt: Uint8Array,
  iterations: number
): Promise<Uint8Array> {
  const subtle = getSubtleCrypto();
  const keyMaterial = await subtle.importKey(
    'raw',
    new TextEncoder().encode(pin),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const saltBuffer = new Uint8Array(salt).buffer;
  const derivedBits = await subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBuffer,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    PIN_HASH_BYTES * 8
  );
  return new Uint8Array(derivedBits);
}

async function computeLegacySha256Bytes(pin: string): Promise<Uint8Array | null> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return null;
  const salted = `amar-bari-v1:${pin}`;
  const buf = await subtle.digest('SHA-256', new TextEncoder().encode(salted));
  return new Uint8Array(buf);
}

function computeLegacyFnvHash(pin: string): string {
  const salted = `amar-bari-v1:${pin}`;
  let h = 2166136261;
  for (let i = 0; i < salted.length; i++) {
    h ^= salted.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fnv_${(h >>> 0).toString(16)}`;
}

export function parseStoredPinCredential(stored: unknown): ParsedPinCredential {
  if (typeof stored !== 'string') {
    return { kind: 'invalid' };
  }
  const trimmed = stored.trim();
  if (!trimmed) {
    return { kind: 'invalid' };
  }

  // Versioned PBKDF2 format: v2$pbkdf2-sha256$<iterations>$<saltB64Url>$<hashB64Url>
  if (trimmed.startsWith(`${PIN_CREDENTIAL_VERSION}$`)) {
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

  // Legacy v1 SHA-256 hex digest (64 hex chars)
  const legacyShaBytes = hexToBytes(trimmed);
  if (legacyShaBytes) {
    return { kind: 'legacy-sha256', hashBytes: legacyShaBytes };
  }

  // Legacy FNV-1a fallback hash (fnv_<hex>)
  if (/^fnv_[0-9a-f]{1,8}$/i.test(trimmed)) {
    return { kind: 'legacy-fnv', fnvHash: trimmed.toLowerCase() };
  }

  return { kind: 'invalid' };
}

export async function hashPin(pin: string): Promise<string> {
  if (!isValidPin(pin)) {
    throw new Error('PIN must be exactly 4 digits.');
  }
  getSubtleCrypto();
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(PIN_SALT_BYTES));
  const derived = await derivePbkdf2Sha256(pin, salt, PBKDF2_ITERATIONS);
  return [
    PIN_CREDENTIAL_VERSION,
    PIN_KDF_ALGORITHM,
    String(PBKDF2_ITERATIONS),
    toBase64Url(salt),
    toBase64Url(derived),
  ].join('$');
}

export async function verifyPinCredential(
  pin: string,
  storedCredential: unknown
): Promise<PinVerificationResult> {
  const parsed = parseStoredPinCredential(storedCredential);
  if (parsed.kind === 'invalid') {
    return { valid: false, upgradedCredential: null, malformed: true };
  }
  if (!isValidPin(pin)) {
    return { valid: false, upgradedCredential: null, malformed: false };
  }

  if (parsed.kind === 'v2') {
    const derived = await derivePbkdf2Sha256(
      pin,
      parsed.salt,
      parsed.iterations
    );
    const valid = constantTimeEqual(derived, parsed.hash);
    return { valid, upgradedCredential: null, malformed: false };
  }

  if (parsed.kind === 'legacy-sha256') {
    const digest = await computeLegacySha256Bytes(pin);
    if (!digest) {
      return { valid: false, upgradedCredential: null, malformed: false };
    }
    const valid = constantTimeEqual(digest, parsed.hashBytes);
    if (!valid) {
      return { valid: false, upgradedCredential: null, malformed: false };
    }
    const upgradedCredential = await hashPin(pin);
    return { valid: true, upgradedCredential, malformed: false };
  }

  // legacy-fnv
  const expectedBytes = new TextEncoder().encode(parsed.fnvHash);
  const actualBytes = new TextEncoder().encode(computeLegacyFnvHash(pin));
  const valid = constantTimeEqual(actualBytes, expectedBytes);
  if (!valid) {
    return { valid: false, upgradedCredential: null, malformed: false };
  }
  const upgradedCredential = await hashPin(pin);
  return { valid: true, upgradedCredential, malformed: false };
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

export async function isBiometricAvailable(): Promise<boolean> {
  try {
    if (
      typeof window === 'undefined' ||
      !window.PublicKeyCredential ||
      !PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable
    ) {
      return false;
    }
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

function bufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export async function registerBiometricCredential(): Promise<string | null> {
  try {
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const userId = crypto.getRandomValues(new Uint8Array(16));
    const cred = (await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: {
          name: 'Amar Bari',
        },
        user: {
          id: userId,
          name: 'landlord@amarbari.local',
          displayName: 'Landlord',
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
        },
        timeout: 60000,
      },
    })) as PublicKeyCredential | null;

    if (!cred) return null;
    return bufferToBase64(cred.rawId);
  } catch {
    return null;
  }
}

export async function verifyBiometricCredential(
  credentialIdBase64: string
): Promise<boolean> {
  try {
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const rawId = base64ToBuffer(credentialIdBase64);
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        allowCredentials: [
          {
            type: 'public-key',
            id: rawId,
            transports: ['internal'],
          },
        ],
        userVerification: 'required',
        timeout: 60000,
      },
    });
    return !!assertion;
  } catch {
    return false;
  }
}
