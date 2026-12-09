import { getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  EncryptedBackupEnvelope,
  FullBackupPayload,
} from '../types/ledger';
import {
  BackupValidationError,
  validateBackupFileSize,
  validateBackupPayload,
} from '../utils/backupValidation';
import { isEncryptedBackupEnvelope } from '../utils/security';

export const GOOGLE_DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive.appdata',
];

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of GOOGLE_DRIVE_SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({ prompt: 'select_account' });

// In-memory access token cache ONLY (never persisted to localStorage or sessionStorage)
let isSigningIn = false;
let cachedAccessToken: string | null = null;

export type DriveErrorCategory =
  | 'api_disabled'
  | 'insufficient_permissions'
  | 'network'
  | 'timeout'
  | 'invalid_payload'
  | 'other';

export class DriveAuthExpiredError extends Error {
  constructor() {
    super('Google Drive session expired');
    this.name = 'DriveAuthExpiredError';
  }
}

export class DriveApiError extends Error {
  readonly category: DriveErrorCategory;
  readonly status: number;
  readonly reason?: string;
  readonly detail: string;

  constructor(params: {
    category: DriveErrorCategory;
    status: number;
    reason?: string;
    detail: string;
  }) {
    super(params.detail);
    this.name = 'DriveApiError';
    this.category = params.category;
    this.status = params.status;
    this.reason = params.reason;
    this.detail = params.detail;
  }
}

export interface DriveBackupFileItem {
  id: string;
  name: string;
  modifiedTime: string;
  size?: string;
  appProperties?: {
    payloadVersion?: string;
    includesPhotos?: string;
    encrypted?: string;
  };
}

export function initGoogleDriveAuth(
  onAuthReady?: (user: User, token: string) => void,
  onNeedsSignIn?: (user: User | null) => void
) {
  return onAuthStateChanged(auth, (user) => {
    if (user && cachedAccessToken) {
      onAuthReady?.(user, cachedAccessToken);
    } else if (!isSigningIn) {
      cachedAccessToken = null;
      onNeedsSignIn?.(user);
    }
  });
}

export async function signInWithGoogleDrive(forceConsent = false): Promise<{
  user: User;
  accessToken: string;
}> {
  isSigningIn = true;
  try {
    provider.setCustomParameters({
      prompt: forceConsent ? 'consent select_account' : 'select_account',
    });
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Failed to obtain Google Drive access token');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export async function signOutGoogleDrive(): Promise<void> {
  cachedAccessToken = null;
  await auth.signOut();
}

export function getCachedDriveAccessToken(): string | null {
  return cachedAccessToken;
}

export function getCurrentFirebaseUser(): User | null {
  return auth.currentUser;
}

const DEFAULT_DRIVE_TIMEOUT_MS = 30_000;
const TRANSFER_DRIVE_TIMEOUT_MS = 60_000;

async function driveFetch(
  url: string,
  accessToken: string,
  init: RequestInit,
  timeoutMs = DEFAULT_DRIVE_TIMEOUT_MS
): Promise<Response> {
  if (!accessToken || !accessToken.trim()) {
    throw new DriveAuthExpiredError();
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      headers: {
        ...(init.headers || {}),
        Authorization: `Bearer ${accessToken}`,
      },
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new DriveApiError({
        category: 'timeout',
        status: 0,
        detail: 'Google Drive request timed out before completion.',
      });
    }
    throw new DriveApiError({
      category: 'network',
      status: 0,
      detail:
        err instanceof Error && err.message
          ? err.message
          : 'Network connection failed while contacting Google Drive.',
    });
  } finally {
    clearTimeout(timer);
  }
}

async function throwIfDriveError(res: Response): Promise<void> {
  if (res.status === 401) {
    cachedAccessToken = null;
    throw new DriveAuthExpiredError();
  }
  if (res.ok) return;

  let reason: string | undefined;
  let detail = `HTTP ${res.status}`;
  try {
    const body = (await res.json()) as {
      error?: {
        message?: string;
        errors?: Array<{ reason?: string; message?: string }>;
        status?: string;
      };
    };
    reason = body.error?.errors?.[0]?.reason || body.error?.status;
    if (body.error?.message) {
      detail = body.error.message;
    }
  } catch {
    // Keep fallback HTTP status detail
  }

  const lowerDetail = detail.toLowerCase();
  const lowerReason = (reason || '').toLowerCase();

  if (
    res.status === 403 &&
    (lowerReason.includes('insufficient') ||
      lowerDetail.includes('insufficient authentication scopes') ||
      lowerDetail.includes('insufficient permission'))
  ) {
    cachedAccessToken = null;
    throw new DriveApiError({
      category: 'insufficient_permissions',
      status: res.status,
      reason,
      detail,
    });
  }

  if (
    res.status === 403 &&
    (lowerReason === 'accessnotconfigured' ||
      lowerDetail.includes('has not been used in project') ||
      lowerDetail.includes('is disabled'))
  ) {
    throw new DriveApiError({
      category: 'api_disabled',
      status: res.status,
      reason,
      detail,
    });
  }

  throw new DriveApiError({
    category: 'other',
    status: res.status,
    reason,
    detail,
  });
}

export async function listDriveBackups(
  accessToken: string
): Promise<DriveBackupFileItem[]> {
  const params = new URLSearchParams({
    spaces: 'appDataFolder',
    fields: 'files(id,name,modifiedTime,size,appProperties)',
    pageSize: '20',
  });

  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    accessToken,
    { method: 'GET' }
  );
  await throwIfDriveError(res);
  let json: { files?: DriveBackupFileItem[] };
  try {
    json = (await res.json()) as { files?: DriveBackupFileItem[] };
  } catch {
    throw new DriveApiError({
      category: 'invalid_payload',
      status: res.status,
      detail: 'Received malformed file list from Google Drive.',
    });
  }
  return (json.files || [])
    .filter((f) => f.name.endsWith('.json'))
    .sort((a, b) => (b.modifiedTime || '').localeCompare(a.modifiedTime || ''));
}

export async function uploadDriveBackup(
  accessToken: string,
  envelope: EncryptedBackupEnvelope
): Promise<DriveBackupFileItem> {
  if (!isEncryptedBackupEnvelope(envelope)) {
    throw new Error('Google Drive backups must be encrypted before upload.');
  }
  const now = new Date();
  const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
    2,
    '0'
  )}-${String(now.getDate()).padStart(2, '0')}-${String(
    now.getHours()
  ).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
  const includesPhotosFlag =
    typeof envelope.includesPhotos === 'boolean'
      ? envelope.includesPhotos
      : true;
  const fileName = `amar-bari-encrypted-backup-${stamp}${
    includesPhotosFlag ? '' : '-no-photos'
  }.json`;

  const metadata = {
    name: fileName,
    parents: ['appDataFolder'],
    mimeType: 'application/json',
    appProperties: {
      payloadVersion: String(envelope.payloadVersion ?? 3),
      includesPhotos: includesPhotosFlag ? 'true' : 'false',
      encrypted: 'AES-256-GCM',
    },
  };

  const boundary = `amar_bari_boundary_${Date.now()}_${Math.random()
    .toString(36)
    .slice(2, 8)}`;

  const multipartBody =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(envelope)}\r\n` +
    `--${boundary}--`;

  const res = await driveFetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,modifiedTime,size,appProperties',
    accessToken,
    {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    },
    TRANSFER_DRIVE_TIMEOUT_MS
  );
  await throwIfDriveError(res);
  let uploaded: DriveBackupFileItem;
  try {
    uploaded = (await res.json()) as DriveBackupFileItem;
  } catch {
    throw new DriveApiError({
      category: 'invalid_payload',
      status: res.status,
      detail: 'Upload response from Google Drive was incomplete.',
    });
  }
  if (!uploaded?.id) {
    throw new DriveApiError({
      category: 'invalid_payload',
      status: res.status,
      detail: 'Google Drive upload did not return a confirmed file ID.',
    });
  }
  return uploaded;
}

export async function downloadDriveBackup(
  accessToken: string,
  fileId: string
): Promise<EncryptedBackupEnvelope | FullBackupPayload> {
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      fileId
    )}?alt=media`,
    accessToken,
    { method: 'GET' },
    TRANSFER_DRIVE_TIMEOUT_MS
  );
  await throwIfDriveError(res);

  const contentLengthHeader = res.headers?.get?.('content-length');
  if (contentLengthHeader) {
    const contentLength = Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > 0) {
      try {
        validateBackupFileSize(contentLength);
      } catch (err) {
        throw new DriveApiError({
          category: 'invalid_payload',
          status: res.status,
          detail:
            err instanceof BackupValidationError
              ? err.message
              : 'Downloaded backup exceeds maximum allowed file size.',
        });
      }
    }
  }

  let rawText: string;
  let parsed: unknown;
  try {
    rawText = await res.text();
    const byteLength = new TextEncoder().encode(rawText).byteLength;
    validateBackupFileSize(byteLength);
    parsed = JSON.parse(rawText) as unknown;
  } catch (err) {
    if (err instanceof BackupValidationError) {
      throw new DriveApiError({
        category: 'invalid_payload',
        status: res.status,
        detail: err.message,
      });
    }
    throw new DriveApiError({
      category: 'invalid_payload',
      status: res.status,
      detail: 'Downloaded backup file is incomplete or corrupted.',
    });
  }
  if (isEncryptedBackupEnvelope(parsed)) {
    return parsed;
  }
  try {
    return validateBackupPayload(parsed);
  } catch (err) {
    throw new DriveApiError({
      category: 'invalid_payload',
      status: res.status,
      detail:
        err instanceof BackupValidationError
          ? err.message
          : 'Downloaded file is not a valid Amar Bari backup.',
    });
  }
}

export async function deleteDriveBackup(
  accessToken: string,
  fileId: string
): Promise<void> {
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    accessToken,
    { method: 'DELETE' }
  );
  await throwIfDriveError(res);
}
