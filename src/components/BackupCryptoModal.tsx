import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Eye,
  EyeOff,
  Image as ImageIcon,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldAlert,
  Smartphone,
  Unlock,
} from 'lucide-react';
import {
  formatBackupValidationError,
  formatBytesLabel,
  formatDateTimeDDMMYYYY,
  formatNumber,
  t,
} from '../i18n/translations';
import type {
  EncryptedBackupEnvelope,
  FullBackupPayload,
  Language,
  LockSecretKind,
} from '../types/ledger';
import {
  BACKUP_PASSWORD_MIN_LENGTH,
  BackupCryptoError,
  decryptBackupPayload,
  generateBackupRecoveryKey,
  verifyLockSecretCredential,
} from '../utils/security';
import { BackupValidationError } from '../utils/backupValidation';
import { ConfirmDialog } from './ConfirmDialog';

type ExportAuthMode = 'app_secret' | 'password' | 'recovery_key';

interface BackupCryptoExportModalProps {
  open: boolean;
  mode: 'export';
  target: 'json' | 'drive';
  lang: Language;
  banglaNumerals?: boolean;
  storedPinHash?: string | null;
  secretKind?: LockSecretKind;
  photoCount?: number;
  photosSizeBytes?: number;
  defaultIncludePhotos?: boolean;
  onCancel: () => void;
  onConfirmEncrypt: (
    backupSecret: string,
    usedAppSecret?: boolean,
    includePhotos?: boolean
  ) => Promise<void>;
  onConfirmUnencryptedJson?: (includePhotos?: boolean) => Promise<void>;
}

interface BackupCryptoDecryptModalProps {
  open: boolean;
  mode: 'decrypt';
  envelope: EncryptedBackupEnvelope | null;
  lang: Language;
  banglaNumerals?: boolean;
  fileSizeBytes?: number;
  onCancel: () => void;
  onDecrypted: (payload: FullBackupPayload) => Promise<void>;
}

export type BackupCryptoModalProps =
  | BackupCryptoExportModalProps
  | BackupCryptoDecryptModalProps;

export const BackupCryptoModal: React.FC<BackupCryptoModalProps> = (props) => {
  const { open, mode, lang, onCancel } = props;
  const bn = props.banglaNumerals ?? lang === 'bn';
  const hasAppSecretOption =
    mode === 'export' && Boolean(props.storedPinHash);
  const appSecretKind: LockSecretKind =
    mode === 'export' ? props.secretKind || 'pin4' : 'pin4';
  const defaultIncludePhotos =
    mode === 'export' ? (props.defaultIncludePhotos ?? true) : true;

  // Export state
  const [authMode, setAuthMode] = useState<ExportAuthMode>('app_secret');
  const [includePhotos, setIncludePhotos] = useState<boolean>(
    defaultIncludePhotos
  );
  const [appSecretInput, setAppSecretInput] = useState('');
  const [showAppSecret, setShowAppSecret] = useState(false);
  const [pw1, setPw1] = useState('');
  const [pw2, setPw2] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [recoveryKey, setRecoveryKey] = useState('');
  const [copiedKey, setCopiedKey] = useState(false);
  const [ackSaved, setAckSaved] = useState(false);
  const [showUnencryptedConfirm, setShowUnencryptedConfirm] = useState(false);

  // Decrypt state
  const [decryptSecret, setDecryptSecret] = useState('');
  const [showDecryptSecret, setShowDecryptSecret] = useState(false);

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!open) return;
    setErrorMsg('');
    setBusy(false);
    setAuthMode(hasAppSecretOption ? 'app_secret' : 'password');
    setIncludePhotos(defaultIncludePhotos);
    setAppSecretInput('');
    setShowAppSecret(false);
    setPw1('');
    setPw2('');
    setShowPw(false);
    setDecryptSecret('');
    setShowDecryptSecret(false);
    setCopiedKey(false);
    setAckSaved(false);
    setShowUnencryptedConfirm(false);
    if (mode === 'export') {
      try {
        setRecoveryKey(generateBackupRecoveryKey());
      } catch {
        setRecoveryKey('');
      }
    }
  }, [open, mode, hasAppSecretOption, defaultIncludePhotos]);

  if (!open) return null;

  const handleCopyRecoveryKey = async () => {
    if (!recoveryKey) return;
    try {
      await navigator.clipboard.writeText(recoveryKey);
      setCopiedKey(true);
      window.setTimeout(() => setCopiedKey(false), 2000);
    } catch {
      // Clipboard may be blocked in restricted contexts; key remains visible for manual copy
    }
  };

  const handleExportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (props.mode !== 'export') return;
    setErrorMsg('');

    if (authMode === 'app_secret') {
      if (!appSecretInput.trim()) {
        setErrorMsg(t(lang, 'requiredField'));
        return;
      }
      setBusy(true);
      try {
        const check = await verifyLockSecretCredential(
          appSecretInput,
          props.storedPinHash,
          appSecretKind
        );
        if (!check.valid) {
          setErrorMsg(t(lang, 'currentSecretWrong'));
          setBusy(false);
          return;
        }
        await props.onConfirmEncrypt(appSecretInput, true, includePhotos);
        setAppSecretInput('');
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : t(lang, 'invalidBackupFile')
        );
      } finally {
        setBusy(false);
      }
      return;
    }

    let chosenSecret = '';
    if (authMode === 'password') {
      const trimmed = pw1.trim();
      if (trimmed.length < BACKUP_PASSWORD_MIN_LENGTH) {
        setErrorMsg(t(lang, 'backupPasswordTooShort'));
        return;
      }
      if (pw1 !== pw2) {
        setErrorMsg(t(lang, 'backupPasswordMismatch'));
        return;
      }
      chosenSecret = trimmed;
    } else {
      if (!ackSaved) {
        setErrorMsg(t(lang, 'recoveryKeySavedAck'));
        return;
      }
      chosenSecret = recoveryKey;
    }

    setBusy(true);
    try {
      await props.onConfirmEncrypt(chosenSecret, false, includePhotos);
      setPw1('');
      setPw2('');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : t(lang, 'invalidBackupFile')
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDecryptSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (props.mode !== 'decrypt' || !props.envelope) return;
    setErrorMsg('');

    if (!decryptSecret.trim()) {
      setErrorMsg(t(lang, 'requiredField'));
      return;
    }

    setBusy(true);
    try {
      const decrypted = await decryptBackupPayload(
        props.envelope,
        decryptSecret
      );
      setDecryptSecret('');
      await props.onDecrypted(decrypted);
    } catch (err) {
      if (err instanceof BackupValidationError) {
        setErrorMsg(formatBackupValidationError(err, lang));
      } else if (err instanceof BackupCryptoError) {
        if (err.reason === 'wrong_password') {
          setErrorMsg(t(lang, 'wrongBackupSecret'));
        } else if (err.reason === 'crypto_unavailable') {
          setErrorMsg(t(lang, 'pinCryptoUnsupported'));
        } else {
          setErrorMsg(t(lang, 'invalidBackupFile'));
        }
      } else {
        setErrorMsg(
          err instanceof Error ? err.message : t(lang, 'wrongBackupSecret')
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const exportPhotoCount = mode === 'export' ? (props.photoCount ?? 0) : 0;
  const exportPhotoSize =
    mode === 'export'
      ? formatBytesLabel(props.photosSizeBytes ?? 0, bn) ||
        formatNumber(0, bn) + ' B'
      : '';

  const decryptEnvelope = mode === 'decrypt' ? props.envelope : null;
  const decryptSizeLabel =
    mode === 'decrypt' ? formatBytesLabel(props.fileSizeBytes, bn) : '';

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto"
      >
        <div className="w-full max-w-lg rounded-2xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] text-[var(--text-primary)] p-5 sm:p-6 shadow-2xl space-y-5 my-auto">
          {mode === 'export' ? (
            <>
              <div className="flex items-start gap-3">
                <div className="w-12 h-12 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
                  <Lock className="w-6 h-6" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-xl sm:text-2xl font-bold">
                    {props.target === 'drive'
                      ? t(lang, 'encryptedDriveBackupTitle')
                      : t(lang, 'encryptedBackupExportTitle')}
                  </h2>
                  <p className="text-sm sm:text-base text-[var(--text-secondary)]">
                    {t(lang, 'backupPasswordHint')}
                  </p>
                </div>
              </div>

              {/* Photo Inclusion Option */}
              <div className="space-y-2">
                <label className="min-h-[56px] flex items-start gap-3 p-3.5 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={busy}
                    checked={includePhotos}
                    onChange={(e) => setIncludePhotos(e.target.checked)}
                    className="w-6 h-6 mt-0.5 accent-[var(--accent-primary)] shrink-0"
                  />
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <span className="text-base font-bold flex items-center gap-1.5">
                      <ImageIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>{t(lang, 'includePhotosBackupToggle')}</span>
                    </span>
                    {typeof props.photoCount === 'number' && (
                      <p className="text-sm text-[var(--text-secondary)] tabular-nums">
                        {t(lang, 'includePhotosBackupStatus')
                          .replace('{count}', formatNumber(exportPhotoCount, bn))
                          .replace('{size}', exportPhotoSize)}
                      </p>
                    )}
                  </div>
                </label>

                {!includePhotos && (
                  <p className="rounded-xl border border-[var(--status-partly-border)] bg-[var(--status-partly-bg)] text-[var(--status-partly-text)] p-3 text-sm font-semibold leading-relaxed">
                    {t(lang, 'excludePhotosBackupWarning')}
                  </p>
                )}
              </div>

              {/* Auth Mode Selector */}
              <div
                className={`grid gap-2 ${
                  hasAppSecretOption ? 'grid-cols-3' : 'grid-cols-2'
                }`}
              >
                {hasAppSecretOption && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setAuthMode('app_secret');
                      setErrorMsg('');
                    }}
                    className={`min-h-[60px] px-2 py-2 rounded-xl border-2 font-bold text-xs sm:text-sm flex flex-col items-center justify-center gap-1 text-center leading-tight ${
                      authMode === 'app_secret'
                        ? 'border-[var(--accent-primary)] bg-[var(--status-paid-bg)] text-[var(--status-paid-text)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)]'
                    }`}
                  >
                    <Smartphone className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>
                      {appSecretKind === 'passphrase'
                        ? t(lang, 'backupAuthModeAppPassphrase')
                        : t(lang, 'backupAuthModeAppPin')}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setAuthMode('password');
                    setErrorMsg('');
                  }}
                  className={`min-h-[60px] px-2 py-2 rounded-xl border-2 font-bold text-xs sm:text-sm flex flex-col items-center justify-center gap-1 text-center leading-tight ${
                    authMode === 'password'
                      ? 'border-[var(--accent-primary)] bg-[var(--status-paid-bg)] text-[var(--status-paid-text)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)]'
                  }`}
                >
                  <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{t(lang, 'backupAuthModePassword')}</span>
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setAuthMode('recovery_key');
                    setErrorMsg('');
                  }}
                  className={`min-h-[60px] px-2 py-2 rounded-xl border-2 font-bold text-xs sm:text-sm flex flex-col items-center justify-center gap-1 text-center leading-tight ${
                    authMode === 'recovery_key'
                      ? 'border-[var(--accent-primary)] bg-[var(--status-paid-bg)] text-[var(--status-paid-text)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)]'
                  }`}
                >
                  <KeyRound className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{t(lang, 'backupAuthModeRecoveryKey')}</span>
                </button>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-xl border border-[var(--status-unpaid-border)] bg-[var(--status-unpaid-bg)] text-[var(--status-unpaid-text)] p-3.5 font-semibold text-base"
                >
                  {errorMsg}
                </div>
              )}

              <form onSubmit={(e) => void handleExportSubmit(e)} className="space-y-4">
                {authMode === 'app_secret' ? (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-base font-bold mb-1">
                        {appSecretKind === 'passphrase'
                          ? t(lang, 'backupAppPassphraseLabel')
                          : t(lang, 'backupAppPinLabel')}
                      </label>
                      <div className="flex gap-2">
                        <input
                          type={showAppSecret ? 'text' : 'password'}
                          inputMode={
                            appSecretKind === 'pin4' ? 'numeric' : 'text'
                          }
                          maxLength={appSecretKind === 'pin4' ? 4 : 128}
                          value={appSecretInput}
                          onChange={(e) => {
                            const val =
                              appSecretKind === 'pin4'
                                ? e.target.value.replace(/\D/g, '').slice(0, 4)
                                : e.target.value;
                            setAppSecretInput(val);
                            setErrorMsg('');
                          }}
                          placeholder={
                            appSecretKind === 'passphrase'
                              ? t(lang, 'currentSecretLabel')
                              : t(lang, 'backupAppPinPlaceholder')
                          }
                          className="flex-1 min-w-0 min-h-[56px] px-4 rounded-xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] text-lg tabular-nums"
                          autoComplete="current-password"
                        />
                        <button
                          type="button"
                          onClick={() => setShowAppSecret((v) => !v)}
                          aria-label={
                            showAppSecret
                              ? t(lang, 'hideSecret')
                              : t(lang, 'showSecret')
                          }
                          className="min-h-[56px] px-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] font-bold text-base flex items-center gap-1.5 shrink-0"
                        >
                          {showAppSecret ? (
                            <EyeOff className="w-5 h-5" aria-hidden="true" />
                          ) : (
                            <Eye className="w-5 h-5" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </div>

                    <p
                      className={`text-sm leading-relaxed rounded-xl p-3 border ${
                        appSecretKind === 'pin4'
                          ? 'border-[var(--status-partly-border)] bg-[var(--status-partly-bg)] text-[var(--status-partly-text)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {appSecretKind === 'passphrase'
                        ? t(lang, 'backupAppPassphraseNote')
                        : t(lang, 'backupAppPinNote')}
                    </p>
                  </div>
                ) : authMode === 'password' ? (
                  <>
                    <div>
                      <label className="block text-base font-bold mb-1">
                        {t(lang, 'backupPasswordPlaceholder')}
                      </label>
                      <div className="flex gap-2">
                        <input
                          type={showPw ? 'text' : 'password'}
                          value={pw1}
                          onChange={(e) => setPw1(e.target.value)}
                          placeholder={t(lang, 'backupPasswordPlaceholder')}
                          className="flex-1 min-w-0 min-h-[56px] px-4 rounded-xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] text-lg"
                          autoComplete="new-password"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPw((v) => !v)}
                          aria-label={showPw ? t(lang, 'hideSecret') : t(lang, 'showSecret')}
                          className="min-h-[56px] px-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] font-bold text-base flex items-center gap-1.5 shrink-0"
                        >
                          {showPw ? (
                            <EyeOff className="w-5 h-5" aria-hidden="true" />
                          ) : (
                            <Eye className="w-5 h-5" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </div>
                    <div>
                      <label className="block text-base font-bold mb-1">
                        {t(lang, 'confirmBackupPasswordPlaceholder')}
                      </label>
                      <input
                        type={showPw ? 'text' : 'password'}
                        value={pw2}
                        onChange={(e) => setPw2(e.target.value)}
                        placeholder={t(lang, 'confirmBackupPasswordPlaceholder')}
                        className="w-full min-h-[56px] px-4 rounded-xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] text-lg"
                        autoComplete="new-password"
                      />
                    </div>
                  </>
                ) : (
                  <div className="space-y-3">
                    <label className="block text-base font-bold">
                      {t(lang, 'generatedRecoveryKeyLabel')}
                    </label>
                    <div className="p-4 rounded-xl border-2 border-[var(--accent-primary)] bg-[var(--bg-subtle)] font-mono text-base sm:text-lg font-bold tracking-wider break-all select-all text-center">
                      {recoveryKey}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void handleCopyRecoveryKey()}
                        className="flex-1 min-h-[56px] px-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-bold text-base flex items-center justify-center gap-2"
                      >
                        {copiedKey ? (
                          <Check className="w-5 h-5 text-[var(--status-paid-text)]" aria-hidden="true" />
                        ) : (
                          <Copy className="w-5 h-5" aria-hidden="true" />
                        )}
                        <span>
                          {copiedKey
                            ? t(lang, 'recoveryKeyCopied')
                            : t(lang, 'copyRecoveryKeyBtn')}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRecoveryKey(generateBackupRecoveryKey());
                          setCopiedKey(false);
                          setAckSaved(false);
                        }}
                        className="min-h-[56px] px-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-bold text-base flex items-center justify-center gap-2"
                      >
                        <RefreshCw className="w-4 h-4" aria-hidden="true" />
                        <span>{t(lang, 'regenerateRecoveryKeyBtn')}</span>
                      </button>
                    </div>
                    <label className="min-h-[56px] flex items-start gap-3 p-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={ackSaved}
                        onChange={(e) => setAckSaved(e.target.checked)}
                        className="w-6 h-6 mt-0.5 accent-[var(--accent-primary)] shrink-0"
                      />
                      <span className="text-base font-semibold">
                        {t(lang, 'recoveryKeySavedAck')}
                      </span>
                    </label>
                  </div>
                )}

                <div className="flex flex-wrap gap-3 pt-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={onCancel}
                    className="min-h-[56px] px-5 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] font-bold text-lg"
                  >
                    {t(lang, 'cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="flex-1 min-h-[56px] px-5 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] font-bold text-lg disabled:opacity-60"
                  >
                    {props.target === 'drive'
                      ? t(lang, 'encryptAndUploadDriveBtn')
                      : t(lang, 'encryptAndDownloadBtn')}
                  </button>
                </div>
              </form>

              {props.target === 'json' && props.onConfirmUnencryptedJson && (
                <div className="pt-3 border-t border-[var(--border-subtle)]">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setShowUnencryptedConfirm(true)}
                    className="w-full min-h-[48px] px-3 rounded-xl border border-[var(--status-unpaid-border)] bg-[var(--status-unpaid-bg)] text-[var(--status-unpaid-text)] font-semibold text-sm flex items-center justify-center gap-2"
                  >
                    <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{t(lang, 'unencryptedExportLink')}</span>
                  </button>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="flex items-start gap-3">
                <div className="w-12 h-12 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
                  <Unlock className="w-6 h-6" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-xl sm:text-2xl font-bold">
                    {t(lang, 'decryptBackupTitle')}
                  </h2>
                  <p className="text-base text-[var(--text-secondary)]">
                    {t(lang, 'decryptBackupHint')}
                  </p>
                </div>
              </div>

              {decryptEnvelope && (
                <dl className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3.5 space-y-1.5 text-sm">
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-[var(--text-secondary)] font-semibold">
                      {t(lang, 'backupDateLabel')}:
                    </dt>
                    <dd className="font-bold tabular-nums">
                      {formatDateTimeDDMMYYYY(decryptEnvelope.exportedAt, bn)}
                    </dd>
                  </div>
                  {decryptSizeLabel && (
                    <div className="flex items-baseline justify-between gap-3">
                      <dt className="text-[var(--text-secondary)] font-semibold">
                        {t(lang, 'backupSizeLabel')}:
                      </dt>
                      <dd className="font-bold tabular-nums">{decryptSizeLabel}</dd>
                    </div>
                  )}
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-[var(--text-secondary)] font-semibold">
                      {t(lang, 'backupVersionLabel')}:
                    </dt>
                    <dd className="font-bold tabular-nums">
                      v{formatNumber(decryptEnvelope.payloadVersion ?? 2, bn)}
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-[var(--text-secondary)] font-semibold">
                      {t(lang, 'backupPhotosLabel')}:
                    </dt>
                    <dd className="font-bold">
                      {decryptEnvelope.includesPhotos === true
                        ? t(lang, 'backupPhotosIncluded')
                        : decryptEnvelope.includesPhotos === false
                          ? t(lang, 'backupPhotosExcluded')
                          : t(lang, 'backupPhotosLegacyUnknown')}
                    </dd>
                  </div>
                </dl>
              )}

              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-xl border border-[var(--status-unpaid-border)] bg-[var(--status-unpaid-bg)] text-[var(--status-unpaid-text)] p-3.5 font-semibold text-base flex items-start gap-2"
                >
                  <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <form onSubmit={(e) => void handleDecryptSubmit(e)} className="space-y-4">
                <div>
                  <label className="block text-base font-bold mb-1">
                    {t(lang, 'backupSecretInputLabel')}
                  </label>
                  <div className="flex gap-2">
                    <input
                      type={showDecryptSecret ? 'text' : 'password'}
                      value={decryptSecret}
                      onChange={(e) => setDecryptSecret(e.target.value)}
                      placeholder={t(lang, 'backupSecretInputLabel')}
                      className="flex-1 min-w-0 min-h-[56px] px-4 rounded-xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] text-lg font-mono"
                      autoComplete="off"
                    />
                    <button
                      type="button"
                      onClick={() => setShowDecryptSecret((v) => !v)}
                      aria-label={
                        showDecryptSecret
                          ? t(lang, 'hideSecret')
                          : t(lang, 'showSecret')
                      }
                      className="min-h-[56px] px-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] font-bold text-base flex items-center gap-1.5 shrink-0"
                    >
                      {showDecryptSecret ? (
                        <EyeOff className="w-5 h-5" aria-hidden="true" />
                      ) : (
                        <Eye className="w-5 h-5" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-3 pt-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={onCancel}
                    className="min-h-[56px] px-5 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] font-bold text-lg"
                  >
                    {t(lang, 'cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="flex-1 min-h-[56px] px-5 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] font-bold text-lg disabled:opacity-60"
                  >
                    {t(lang, 'decryptAndRestoreBtn')}
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>

      {mode === 'export' && props.onConfirmUnencryptedJson && (
        <ConfirmDialog
          open={showUnencryptedConfirm}
          lang={lang}
          title={t(lang, 'unencryptedExportConfirmTitle')}
          message={t(lang, 'unencryptedExportConfirmBody')}
          confirmLabel={t(lang, 'unencryptedExportConfirmBtn')}
          danger
          onCancel={() => setShowUnencryptedConfirm(false)}
          onConfirm={() => {
            setShowUnencryptedConfirm(false);
            setBusy(true);
            void props
              .onConfirmUnencryptedJson!(includePhotos)
              .finally(() => setBusy(false));
          }}
        />
      )}
    </>
  );
};
