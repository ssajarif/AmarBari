import React, { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Cloud,
  CloudUpload,
  LogOut,
  RefreshCw,
  RotateCcw,
  Trash2,
  WifiOff,
} from 'lucide-react';
import { buildBackupPayload } from '../db/indexedDb';
import { useOnlineStatus } from '../hooks/usePWA';
import {
  formatDateTimeDDMMYYYY,
  formatNumber,
  t,
} from '../i18n/translations';
import {
  deleteDriveBackup,
  downloadDriveBackup,
  DriveApiError,
  DriveAuthExpiredError,
  getCachedDriveAccessToken,
  initGoogleDriveAuth,
  listDriveBackups,
  signInWithGoogleDrive,
  signOutGoogleDrive,
  uploadDriveBackup,
  type DriveBackupFileItem,
} from '../services/googleDriveBackup';
import type {
  EncryptedBackupEnvelope,
  FullBackupPayload,
  Language,
  LockSecretKind,
} from '../types/ledger';
import {
  encryptBackupPayload,
  encryptBackupPayloadWithAppSecret,
  isEncryptedBackupEnvelope,
} from '../utils/security';
import { BackupCryptoModal } from './BackupCryptoModal';
import { ConfirmDialog } from './ConfirmDialog';
import { GoogleSignInButton } from './GoogleSignInButton';

interface GoogleDriveBackupCardProps {
  lang: Language;
  banglaNumerals: boolean;
  lastDriveBackupAt?: string | null;
  restoreOnly?: boolean;
  storedPinHash?: string | null;
  secretKind?: LockSecretKind;
  onDriveBackupSaved?: (isoTimestamp: string) => Promise<void>;
  onRestoreBackup: (payload: FullBackupPayload) => Promise<void>;
}

function formatBytesLabel(sizeStr: string | undefined, bn: boolean): string {
  const bytes = Number(sizeStr || 0);
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${formatNumber(bytes, bn)} B`;
  const kb = Math.round(bytes / 1024);
  if (kb < 1024) return `${formatNumber(kb, bn)} KB`;
  const mb = (bytes / (1024 * 1024)).toFixed(1);
  return `${formatNumber(mb, bn)} MB`;
}

export const GoogleDriveBackupCard: React.FC<GoogleDriveBackupCardProps> = ({
  lang,
  banglaNumerals,
  lastDriveBackupAt,
  restoreOnly = false,
  storedPinHash,
  secretKind,
  onDriveBackupSaved,
  onRestoreBackup,
}) => {
  const isOnline = useOnlineStatus();
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(() =>
    getCachedDriveAccessToken()
  );
  const [needsAuth, setNeedsAuth] = useState<boolean>(
    () => !getCachedDriveAccessToken()
  );
  const [backups, setBackups] = useState<DriveBackupFileItem[]>([]);
  const [busyAction, setBusyAction] = useState<
    'none' | 'signin' | 'list' | 'backup' | 'restore' | 'delete'
  >('none');
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [errorDetail, setErrorDetail] = useState('');
  const [forceConsentNext, setForceConsentNext] = useState(false);

  const [pendingRestoreFile, setPendingRestoreFile] =
    useState<DriveBackupFileItem | null>(null);
  const [pendingDeleteFile, setPendingDeleteFile] =
    useState<DriveBackupFileItem | null>(null);
  const [showEncryptDriveModal, setShowEncryptDriveModal] = useState(false);
  const [pendingEncryptedEnvelope, setPendingEncryptedEnvelope] =
    useState<EncryptedBackupEnvelope | null>(null);

  const handleDriveError = useCallback(
    (err: unknown, fallbackKey: 'driveErrorGeneric' | 'invalidBackupFile' = 'driveErrorGeneric') => {
      if (err instanceof DriveAuthExpiredError) {
        setAccessToken(null);
        setNeedsAuth(true);
        setErrorMsg(t(lang, 'driveSessionExpired'));
        setErrorDetail('');
        return;
      }
      if (err instanceof DriveApiError) {
        if (err.category === 'insufficient_permissions') {
          setAccessToken(null);
          setNeedsAuth(true);
          setForceConsentNext(true);
          setErrorMsg(t(lang, 'drivePermissionMissingError'));
          setErrorDetail(`[${err.status}] ${err.detail}`);
          return;
        }
        if (err.category === 'api_disabled') {
          setErrorMsg(t(lang, 'driveApiDisabledError'));
          setErrorDetail(`[${err.status}] ${err.detail}`);
          return;
        }
        setErrorMsg(t(lang, fallbackKey));
        setErrorDetail(`[${err.status}${err.reason ? ` · ${err.reason}` : ''}] ${err.detail}`);
        return;
      }
      setErrorMsg(t(lang, fallbackKey));
      setErrorDetail(err instanceof Error ? err.message : '');
    },
    [lang]
  );

  const loadListWithToken = useCallback(
    async (token: string) => {
      setBusyAction('list');
      setErrorMsg('');
      setErrorDetail('');
      try {
        const files = await listDriveBackups(token);
        setBackups(files);
      } catch (err) {
        handleDriveError(err);
      } finally {
        setBusyAction('none');
      }
    },
    [handleDriveError]
  );

  useEffect(() => {
    const unsub = initGoogleDriveAuth(
      (signedUser, token) => {
        setUser(signedUser);
        setAccessToken(token);
        setNeedsAuth(false);
      },
      (signedUser) => {
        setUser(signedUser);
        setAccessToken(null);
        setNeedsAuth(true);
      }
    );
    return unsub;
  }, []);

  useEffect(() => {
    if (accessToken && isOnline) {
      void loadListWithToken(accessToken);
    }
  }, [accessToken, isOnline, loadListWithToken]);

  const handleSignIn = async () => {
    if (!isOnline) {
      setErrorMsg(t(lang, 'driveOfflineNotice'));
      setErrorDetail('');
      return;
    }
    setBusyAction('signin');
    setErrorMsg('');
    setErrorDetail('');
    setStatusMsg('');
    try {
      const res = await signInWithGoogleDrive(forceConsentNext);
      setForceConsentNext(false);
      setUser(res.user);
      setAccessToken(res.accessToken);
      setNeedsAuth(false);
    } catch (err) {
      handleDriveError(err);
    } finally {
      setBusyAction('none');
    }
  };

  const handleSignOut = async () => {
    setErrorMsg('');
    setErrorDetail('');
    setStatusMsg('');
    await signOutGoogleDrive();
    setUser(null);
    setAccessToken(null);
    setNeedsAuth(true);
    setBackups([]);
  };

  const handleBackupNow = () => {
    if (!isOnline) {
      setErrorMsg(t(lang, 'driveOfflineNotice'));
      setErrorDetail('');
      return;
    }
    if (!accessToken) {
      setNeedsAuth(true);
      setErrorMsg(t(lang, 'driveSessionExpired'));
      setErrorDetail('');
      return;
    }
    setErrorMsg('');
    setErrorDetail('');
    setStatusMsg('');
    setShowEncryptDriveModal(true);
  };

  const executeEncryptedBackupUpload = async (
    backupSecret: string,
    usedAppSecret?: boolean
  ) => {
    if (!accessToken) {
      setNeedsAuth(true);
      throw new Error(t(lang, 'driveSessionExpired'));
    }
    setBusyAction('backup');
    try {
      const payload = await buildBackupPayload(true);
      const envelope =
        usedAppSecret && storedPinHash
          ? await encryptBackupPayloadWithAppSecret({
              payload,
              appSecret: backupSecret,
              storedPinHash,
              secretKind,
            })
          : await encryptBackupPayload(payload, backupSecret);
      await uploadDriveBackup(accessToken, envelope);
      const nowIso = new Date().toISOString();
      if (onDriveBackupSaved) {
        await onDriveBackupSaved(nowIso);
      }
      setShowEncryptDriveModal(false);
      setStatusMsg(t(lang, 'driveBackupSuccess'));
      await loadListWithToken(accessToken);
    } catch (err) {
      handleDriveError(err);
      throw err;
    } finally {
      setBusyAction('none');
    }
  };

  const executeRestore = async (file: DriveBackupFileItem) => {
    if (!isOnline) {
      setErrorMsg(t(lang, 'driveOfflineNotice'));
      setErrorDetail('');
      return;
    }
    if (!accessToken) {
      setNeedsAuth(true);
      setErrorMsg(t(lang, 'driveSessionExpired'));
      setErrorDetail('');
      return;
    }

    setBusyAction('restore');
    setErrorMsg('');
    setErrorDetail('');
    setStatusMsg('');
    try {
      const downloaded = await downloadDriveBackup(accessToken, file.id);
      if (isEncryptedBackupEnvelope(downloaded)) {
        setPendingEncryptedEnvelope(downloaded);
        return;
      }
      await onRestoreBackup(downloaded);
      setStatusMsg(t(lang, 'backupRestoredSuccess'));
    } catch (err) {
      handleDriveError(err, 'invalidBackupFile');
    } finally {
      setBusyAction('none');
    }
  };

  const executeDelete = async (file: DriveBackupFileItem) => {
    if (!isOnline) {
      setErrorMsg(t(lang, 'driveOfflineNotice'));
      setErrorDetail('');
      return;
    }
    if (!accessToken) {
      setNeedsAuth(true);
      setErrorMsg(t(lang, 'driveSessionExpired'));
      setErrorDetail('');
      return;
    }

    setBusyAction('delete');
    setErrorMsg('');
    setErrorDetail('');
    setStatusMsg('');
    try {
      await deleteDriveBackup(accessToken, file.id);
      setStatusMsg(t(lang, 'driveDeleteSuccess'));
      setBackups((prev) => prev.filter((b) => b.id !== file.id));
    } catch (err) {
      handleDriveError(err);
    } finally {
      setBusyAction('none');
    }
  };

  return (
    <div
      className={
        restoreOnly
          ? 'rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] p-4 sm:p-5 space-y-4'
          : 'pt-4 border-t border-[var(--border-subtle)] space-y-4'
      }
    >
      <div className="space-y-1.5">
        <h3 className="text-xl font-bold flex items-center gap-2">
          <Cloud className="w-5 h-5 text-[var(--accent-primary)] shrink-0" aria-hidden="true" />
          <span>
            {restoreOnly
              ? t(lang, 'driveSetupRestoreTitle')
              : t(lang, 'driveSectionTitle')}
          </span>
        </h3>
        <p className="text-base text-[var(--text-secondary)]">
          {restoreOnly
            ? t(lang, 'driveSetupRestoreHint')
            : t(lang, 'drivePrivacyNote')}
        </p>
      </div>

      {!restoreOnly && (
        <p className="text-lg">
          <span className="text-[var(--text-secondary)]">
            {t(lang, 'lastDriveBackupLabel')}:{' '}
          </span>
          <span className="font-bold tabular-nums">
            {lastDriveBackupAt
              ? formatDateTimeDDMMYYYY(lastDriveBackupAt, banglaNumerals)
              : t(lang, 'neverSaved')}
          </span>
        </p>
      )}

      {!isOnline && (
        <div className="rounded-xl border border-[var(--status-partly-border)] bg-[var(--status-partly-bg)] text-[var(--status-partly-text)] p-3.5 text-base font-bold flex items-center gap-2">
          <WifiOff className="w-5 h-5 shrink-0" aria-hidden="true" />
          <span>{t(lang, 'driveOfflineNotice')}</span>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--status-unpaid-border)] bg-[var(--status-unpaid-bg)] text-[var(--status-unpaid-text)] p-3.5 space-y-1"
        >
          <p className="text-base font-bold">{errorMsg}</p>
          {errorDetail && (
            <p className="text-sm opacity-90 break-words">{errorDetail}</p>
          )}
        </div>
      )}

      {statusMsg && (
        <div className="rounded-xl border border-[var(--status-paid-border)] bg-[var(--status-paid-bg)] text-[var(--status-paid-text)] p-3.5 text-base font-bold">
          {statusMsg}
        </div>
      )}

      {needsAuth || !accessToken ? (
        <GoogleSignInButton
          label={
            busyAction === 'signin'
              ? t(lang, 'signingInWithGoogle')
              : t(lang, 'signInWithGoogle')
          }
          disabled={busyAction !== 'none' || !isOnline}
          onClick={() => void handleSignIn()}
        />
      ) : (
        <div className="space-y-4">
          {/* Connected account summary */}
          <div className="p-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm text-[var(--text-secondary)]">
                {t(lang, 'signedInAs')}
              </p>
              <p className="text-base font-bold truncate">
                {user?.email || user?.displayName || 'Google'}
              </p>
            </div>
            <button
              type="button"
              disabled={busyAction !== 'none'}
              onClick={() => void handleSignOut()}
              className="min-h-[56px] px-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-bold text-base flex items-center gap-2"
            >
              <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{t(lang, 'signOutGoogleBtn')}</span>
            </button>
          </div>

          {!restoreOnly && (
            <button
              type="button"
              disabled={busyAction !== 'none' || !isOnline}
              onClick={() => void handleBackupNow()}
              className="w-full min-h-[58px] px-5 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] font-bold text-lg flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <CloudUpload className="w-5 h-5 shrink-0" aria-hidden="true" />
              <span>
                {busyAction === 'backup'
                  ? t(lang, 'backingUpToDrive')
                  : t(lang, 'backupToDriveBtn')}
              </span>
            </button>
          )}

          {/* Drive Backups List */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-lg font-bold">
                {t(lang, 'driveBackupsListTitle')}
              </h4>
              <button
                type="button"
                disabled={busyAction !== 'none' || !isOnline}
                onClick={() =>
                  accessToken && void loadListWithToken(accessToken)
                }
                className="min-h-[48px] px-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-bold text-base flex items-center gap-1.5 disabled:opacity-60"
              >
                <RefreshCw
                  className={`w-4 h-4 shrink-0 ${
                    busyAction === 'list' ? 'animate-spin' : ''
                  }`}
                  aria-hidden="true"
                />
                <span>{t(lang, 'refreshDriveListBtn')}</span>
              </button>
            </div>

            {busyAction === 'list' && backups.length === 0 ? (
              <p className="text-base text-[var(--text-secondary)]">
                {t(lang, 'loadingDriveBackups')}
              </p>
            ) : backups.length === 0 ? (
              <p className="text-base text-[var(--text-secondary)]">
                {t(lang, 'noDriveBackupsYet')}
              </p>
            ) : (
              <div className="space-y-2.5">
                {backups.map((file) => {
                  const sizeLabel = formatBytesLabel(file.size, banglaNumerals);
                  return (
                    <div
                      key={file.id}
                      className="p-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-base tabular-nums">
                          {formatDateTimeDDMMYYYY(
                            file.modifiedTime,
                            banglaNumerals
                          )}
                          {sizeLabel ? ` · ${sizeLabel}` : ''}
                        </p>
                        <p className="text-sm text-[var(--text-secondary)] truncate">
                          {file.name}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={busyAction !== 'none' || !isOnline}
                          onClick={() => {
                            if (restoreOnly) {
                              void executeRestore(file);
                            } else {
                              setPendingRestoreFile(file);
                            }
                          }}
                          className="min-h-[56px] px-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] font-bold text-base flex items-center gap-1.5 disabled:opacity-60"
                        >
                          <RotateCcw
                            className="w-4 h-4 shrink-0"
                            aria-hidden="true"
                          />
                          <span>{t(lang, 'restoreFromDriveBtn')}</span>
                        </button>

                        {!restoreOnly && (
                          <button
                            type="button"
                            disabled={busyAction !== 'none' || !isOnline}
                            onClick={() => setPendingDeleteFile(file)}
                            className="min-h-[56px] px-4 rounded-xl border border-[var(--status-unpaid-border)] bg-[var(--status-unpaid-bg)] text-[var(--status-unpaid-text)] font-bold text-base flex items-center gap-1.5 disabled:opacity-60"
                          >
                            <Trash2
                              className="w-4 h-4 shrink-0"
                              aria-hidden="true"
                            />
                            <span>{t(lang, 'deleteDriveBackupBtn')}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!pendingRestoreFile}
        lang={lang}
        title={t(lang, 'restoreFromDriveBtn')}
        message={t(lang, 'confirmRestoreBackup')}
        danger={false}
        onCancel={() => setPendingRestoreFile(null)}
        onConfirm={() => {
          const target = pendingRestoreFile;
          setPendingRestoreFile(null);
          if (target) {
            void executeRestore(target);
          }
        }}
      />

      <ConfirmDialog
        open={!!pendingDeleteFile}
        lang={lang}
        title={t(lang, 'deleteDriveBackupBtn')}
        message={t(lang, 'confirmDeleteDriveBackup').replace(
          '{name}',
          pendingDeleteFile?.name || ''
        )}
        danger
        onCancel={() => setPendingDeleteFile(null)}
        onConfirm={() => {
          const target = pendingDeleteFile;
          setPendingDeleteFile(null);
          if (target) {
            void executeDelete(target);
          }
        }}
      />

      <BackupCryptoModal
        open={showEncryptDriveModal}
        mode="export"
        target="drive"
        lang={lang}
        storedPinHash={storedPinHash}
        secretKind={secretKind}
        onCancel={() => setShowEncryptDriveModal(false)}
        onConfirmEncrypt={executeEncryptedBackupUpload}
      />

      <BackupCryptoModal
        open={!!pendingEncryptedEnvelope}
        mode="decrypt"
        envelope={pendingEncryptedEnvelope}
        lang={lang}
        onCancel={() => setPendingEncryptedEnvelope(null)}
        onDecrypted={async (decrypted) => {
          setPendingEncryptedEnvelope(null);
          await onRestoreBackup(decrypted);
          setStatusMsg(t(lang, 'backupRestoredSuccess'));
        }}
      />
    </div>
  );
};
