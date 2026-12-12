import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Building2,
  Check,
  Compass,
  Download,
  Edit3,
  Eye,
  EyeOff,
  Fingerprint,
  HelpCircle,
  History,
  KeyRound,
  Lock,
  Moon,
  Plus,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AppSettings,
  DataSnapshot,
  EncryptedBackupEnvelope,
  FullBackupPayload,
  LockSecretKind,
  Property,
  ThemeMode,
  Unit,
  UnitFieldDefinition,
  UnitFieldValue,
} from '../types/ledger';
import {
  formatBackupCountsSummary,
  formatBackupValidationError,
  formatBytesLabel,
  formatDateTimeDDMMYYYY,
  formatNumber,
  t,
} from '../i18n/translations';
import {
  inspectBackupPayload,
  type BackupRecordCounts,
  type RestoreBackupOptions,
} from '../db/indexedDb';
import {
  BackupValidationError,
  validateBackupFileSize,
  validateBackupPayload,
} from '../utils/backupValidation';
import {
  checkWebAuthnCapabilities,
  isEncryptedBackupEnvelope,
  isValidPassphrase,
  isValidPin4,
  parseWebAuthnMetadata,
  WebAuthnUnlockError,
  type WebAuthnCapabilities,
} from '../utils/security';
import { BackupCryptoModal } from './BackupCryptoModal';
import { ConfirmDialog } from './ConfirmDialog';
import { GoogleDriveBackupCard } from './GoogleDriveBackupCard';
import { PWAInstallButton } from './PWAInstallButton';
import {
  DETAILED_GUIDE_TOTAL_CHAPTERS,
  QUICK_GUIDE_TOTAL_STEPS,
  type TutorialPreferencesState,
} from '../utils/tutorialStorage';

interface SettingsViewProps {
  settings: AppSettings;
  properties: Property[];
  allUnits: Unit[];
  snapshots: DataSnapshot[];
  photoCount?: number;
  photosSizeBytes?: number;
  existingCounts?: BackupRecordCounts;
  existingUnitFieldDefinitions?: UnitFieldDefinition[];
  existingUnitFieldValues?: UnitFieldValue[];
  onUpdateSettings: (partial: Partial<AppSettings>) => Promise<void>;
  onUpdateLockSecret: (params: {
    currentSecret: string;
    newSecret: string;
    newKind: LockSecretKind;
  }) => Promise<void>;
  onEnableWebAuthnUnlock?: (currentSecret: string) => Promise<void>;
  onDisableWebAuthnUnlock?: () => Promise<void>;
  onLockNow: () => void;
  onSwitchProperty: (propertyId: string) => Promise<void>;
  onAddProperty: (payload: {
    name: string;
    address: string;
    initialUnitsCount: number;
  }) => Promise<void>;
  onUpdateProperty: (property: Property) => Promise<void>;
  onDeleteProperty: (propertyId: string) => Promise<void>;
  onRequestExportBackup: () => void;
  onImportBackup: (
    payload: FullBackupPayload,
    options?: RestoreBackupOptions
  ) => Promise<void>;
  onRestoreSnapshot: (
    snapshot: DataSnapshot,
    options?: RestoreBackupOptions
  ) => Promise<void>;
  onLoadSample: () => Promise<void>;
  onResetApp: () => Promise<void>;
  tutorialPrefs?: TutorialPreferencesState;
  onRestartQuickGuide?: () => void;
  onOpenDetailedGuide?: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  properties,
  allUnits,
  snapshots,
  photoCount = 0,
  photosSizeBytes = 0,
  existingCounts,
  existingUnitFieldDefinitions = [],
  existingUnitFieldValues = [],
  onUpdateSettings,
  onUpdateLockSecret,
  onEnableWebAuthnUnlock,
  onDisableWebAuthnUnlock,
  onLockNow,
  onSwitchProperty,
  onAddProperty,
  onUpdateProperty,
  onDeleteProperty,
  onRequestExportBackup,
  onImportBackup,
  onRestoreSnapshot,
  onLoadSample,
  onResetApp,
  tutorialPrefs,
  onRestartQuickGuide,
  onOpenDetailedGuide,
}) => {
  const lang = settings.language;
  const bn = settings.banglaNumerals;
  const currentKind: LockSecretKind =
    settings.encryptionMeta?.secretKind || 'pin4';

  const [showPinForm, setShowPinForm] = useState(false);
  const [currentSecret, setCurrentSecret] = useState('');
  const [newKind, setNewKind] = useState<LockSecretKind>(currentKind);
  const [secret1, setSecret1] = useState('');
  const [secret2, setSecret2] = useState('');
  const [showSecrets, setShowSecrets] = useState(false);
  const [pinMsg, setPinMsg] = useState('');
  const [pinError, setPinError] = useState('');
  const [savingSecret, setSavingSecret] = useState(false);

  // WebAuthn PRF Biometric / Passkey unlock state
  const validWebAuthnMeta = parseWebAuthnMetadata(settings.webauthnMeta);
  const [webauthnCaps, setWebauthnCaps] = useState<WebAuthnCapabilities | null>(
    null
  );
  const [showBioSetupForm, setShowBioSetupForm] = useState(false);
  const [bioConfirmSecret, setBioConfirmSecret] = useState('');
  const [bioMsg, setBioMsg] = useState('');
  const [bioError, setBioError] = useState('');
  const [savingBio, setSavingBio] = useState(false);

  useEffect(() => {
    let active = true;
    void checkWebAuthnCapabilities().then((caps) => {
      if (active) setWebauthnCaps(caps);
    });
    return () => {
      active = false;
    };
  }, []);

  // Multi-building management state
  const [showAddBuilding, setShowAddBuilding] = useState(false);
  const [newBldName, setNewBldName] = useState('');
  const [newBldAddress, setNewBldAddress] = useState('');
  const [newBldUnitsCount, setNewBldUnitsCount] = useState('6');
  const [editingPropertyId, setEditingPropertyId] = useState<string | null>(null);
  const [editBldName, setEditBldName] = useState('');
  const [editBldAddress, setEditBldAddress] = useState('');
  const [pendingDeleteProperty, setPendingDeleteProperty] =
    useState<Property | null>(null);

  const [statusBanner, setStatusBanner] = useState('');
  const [errorBanner, setErrorBanner] = useState('');
  const [pendingEncryptedImport, setPendingEncryptedImport] =
    useState<EncryptedBackupEnvelope | null>(null);
  const [pendingEncryptedSizeBytes, setPendingEncryptedSizeBytes] = useState<
    number | undefined
  >(undefined);
  const [pendingImport, setPendingImport] = useState<FullBackupPayload | null>(
    null
  );
  const [clearPhotosOnImport, setClearPhotosOnImport] = useState(false);
  const [clearCustomFieldsOnImport, setClearCustomFieldsOnImport] =
    useState(false);
  const [pendingSnapshot, setPendingSnapshot] = useState<DataSnapshot | null>(
    null
  );
  const [clearPhotosOnSnapshot, setClearPhotosOnSnapshot] = useState(false);
  const [clearCustomFieldsOnSnapshot, setClearCustomFieldsOnSnapshot] =
    useState(false);
  const [confirmLoadSample, setConfirmLoadSample] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleSaveSecret = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError('');
    setPinMsg('');

    if (!currentSecret.trim()) {
      setPinError(t(lang, 'requiredField'));
      return;
    }

    if (newKind === 'pin4') {
      if (!isValidPin4(secret1)) {
        setPinError(t(lang, 'invalidPin4Msg'));
        return;
      }
    } else {
      if (!isValidPassphrase(secret1)) {
        setPinError(t(lang, 'invalidPassphraseMsg'));
        return;
      }
    }

    if (secret1 !== secret2) {
      setPinError(t(lang, 'pinMismatch'));
      return;
    }

    setSavingSecret(true);
    try {
      await onUpdateLockSecret({
        currentSecret,
        newSecret: secret1,
        newKind,
      });
      setCurrentSecret('');
      setSecret1('');
      setSecret2('');
      setShowSecrets(false);
      setShowPinForm(false);
      setPinMsg(t(lang, 'pinSaved'));
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.toLowerCase().includes('incorrect')) {
        setPinError(t(lang, 'currentSecretWrong'));
      } else {
        setPinError(t(lang, 'pinCryptoUnsupported'));
      }
    } finally {
      setSavingSecret(false);
    }
  };

  const handleEnableBioSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onEnableWebAuthnUnlock) return;
    setBioError('');
    setBioMsg('');
    if (!bioConfirmSecret.trim()) {
      setBioError(t(lang, 'requiredField'));
      return;
    }
    setSavingBio(true);
    try {
      await onEnableWebAuthnUnlock(bioConfirmSecret);
      setBioConfirmSecret('');
      setShowBioSetupForm(false);
      setBioMsg(t(lang, 'fingerprintSaved'));
    } catch (err) {
      if (err instanceof WebAuthnUnlockError) {
        if (err.reason === 'cancelled') {
          setBioError(t(lang, 'fingerprintCancelled'));
        } else if (err.reason === 'prf_unavailable') {
          setBioError(t(lang, 'fingerprintPrfUnsupported'));
        } else if (err.reason === 'unsupported') {
          setBioError(t(lang, 'fingerprintStatusUnsupported'));
        } else {
          setBioError(t(lang, 'fingerprintFailed'));
        }
      } else {
        const msg = err instanceof Error ? err.message : '';
        setBioError(
          msg.toLowerCase().includes('incorrect')
            ? t(lang, 'currentSecretWrong')
            : t(lang, 'fingerprintFailed')
        );
      }
    } finally {
      setSavingBio(false);
    }
  };

  const handleDisableBio = async () => {
    if (!onDisableWebAuthnUnlock) return;
    setBioError('');
    setBioMsg('');
    setSavingBio(true);
    try {
      await onDisableWebAuthnUnlock();
      setBioMsg(t(lang, 'fingerprintDisabled'));
    } catch {
      setBioError(t(lang, 'fingerprintFailed'));
    } finally {
      setSavingBio(false);
    }
  };

  const currentDeviceCounts: BackupRecordCounts = existingCounts ?? {
    properties: properties.length,
    units: allUnits.length,
    tenants: 0,
    leases: 0,
    termsHistory: 0,
    monthlyCharges: 0,
    payments: 0,
    photos: photoCount,
  };

  const handleFileChosen = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorBanner('');
    setStatusBanner('');
    try {
      validateBackupFileSize(file.size);
      const text = await file.text();
      validateBackupFileSize(new TextEncoder().encode(text).byteLength);
      const parsed = JSON.parse(text) as unknown;
      if (isEncryptedBackupEnvelope(parsed)) {
        setPendingEncryptedSizeBytes(file.size > 0 ? file.size : undefined);
        setPendingEncryptedImport(parsed);
        return;
      }
      const validated = validateBackupPayload(parsed);
      setClearPhotosOnImport(false);
      setClearCustomFieldsOnImport(false);
      setPendingImport(validated);
    } catch (err) {
      setErrorBanner(
        formatBackupValidationError(err, lang, 'invalidBackupFile')
      );
    }
  };

  const countMatchingExistingCustomFields = (payload: FullBackupPayload | null) => {
    if (!payload) return 0;
    const incomingUnitIds = new Set(payload.units.map((u) => u.id));
    return (
      existingUnitFieldDefinitions.filter(
        (d) =>
          d.scope === 'global' ||
          (d.scope === 'unit' && d.unitId && incomingUnitIds.has(d.unitId))
      ).length +
      existingUnitFieldValues.filter((v) => incomingUnitIds.has(v.unitId)).length
    );
  };

  const pendingImportMeta = pendingImport
    ? inspectBackupPayload(pendingImport)
    : null;
  const pendingImportSize = pendingImportMeta
    ? formatBytesLabel(pendingImportMeta.estimatedBytes, bn)
    : '';
  const warnImportPhotos =
    Boolean(pendingImportMeta) &&
    !pendingImportMeta!.includesPhotos &&
    photoCount > 0;
  const warnImportReplacePhotos =
    Boolean(pendingImportMeta) &&
    pendingImportMeta!.includesPhotos &&
    photoCount > 0;
  const matchingImportCustomFieldsCount =
    countMatchingExistingCustomFields(pendingImport);
  const warnImportKeepCustomFields =
    Boolean(pendingImportMeta) &&
    !pendingImportMeta!.hasCustomFieldsSection &&
    matchingImportCustomFieldsCount > 0;

  const importWarningNotices: string[] = [];
  if (warnImportPhotos) {
    importWarningNotices.push(
      t(lang, 'restoreKeepExistingPhotosNotice').replace(
        '{count}',
        formatNumber(photoCount, bn)
      )
    );
  } else if (warnImportReplacePhotos && pendingImportMeta) {
    importWarningNotices.push(
      t(lang, 'restorePhotosWillReplaceNotice')
        .replace('{incoming}', formatNumber(pendingImportMeta.photoCount, bn))
        .replace('{existing}', formatNumber(photoCount, bn))
    );
  }
  if (warnImportKeepCustomFields) {
    importWarningNotices.push(
      t(lang, 'restoreKeepExistingCustomFieldsNotice').replace(
        '{count}',
        formatNumber(matchingImportCustomFieldsCount, bn)
      )
    );
  }
  const importCheckboxOptions = [
    ...(warnImportPhotos
      ? [
          {
            label: t(lang, 'restoreDeleteExistingPhotosCheckbox'),
            checked: clearPhotosOnImport,
            onChange: setClearPhotosOnImport,
          },
        ]
      : []),
    ...(warnImportKeepCustomFields
      ? [
          {
            label: t(lang, 'restoreDeleteExistingCustomFieldsCheckbox'),
            checked: clearCustomFieldsOnImport,
            onChange: setClearCustomFieldsOnImport,
          },
        ]
      : []),
  ];

  const pendingSnapshotMeta = pendingSnapshot
    ? inspectBackupPayload(pendingSnapshot.payload)
    : null;
  const pendingSnapshotSize = pendingSnapshotMeta
    ? formatBytesLabel(pendingSnapshotMeta.estimatedBytes, bn)
    : '';
  const warnSnapshotPhotos =
    Boolean(pendingSnapshotMeta) &&
    !pendingSnapshotMeta!.includesPhotos &&
    photoCount > 0;
  const warnSnapshotReplacePhotos =
    Boolean(pendingSnapshotMeta) &&
    pendingSnapshotMeta!.includesPhotos &&
    photoCount > 0;
  const matchingSnapshotCustomFieldsCount = countMatchingExistingCustomFields(
    pendingSnapshot ? pendingSnapshot.payload : null
  );
  const warnSnapshotKeepCustomFields =
    Boolean(pendingSnapshotMeta) &&
    !pendingSnapshotMeta!.hasCustomFieldsSection &&
    matchingSnapshotCustomFieldsCount > 0;

  const snapshotWarningNotices: string[] = [];
  if (warnSnapshotPhotos) {
    snapshotWarningNotices.push(
      t(lang, 'restoreKeepExistingPhotosNotice').replace(
        '{count}',
        formatNumber(photoCount, bn)
      )
    );
  } else if (warnSnapshotReplacePhotos && pendingSnapshotMeta) {
    snapshotWarningNotices.push(
      t(lang, 'restorePhotosWillReplaceNotice')
        .replace('{incoming}', formatNumber(pendingSnapshotMeta.photoCount, bn))
        .replace('{existing}', formatNumber(photoCount, bn))
    );
  }
  if (warnSnapshotKeepCustomFields) {
    snapshotWarningNotices.push(
      t(lang, 'restoreKeepExistingCustomFieldsNotice').replace(
        '{count}',
        formatNumber(matchingSnapshotCustomFieldsCount, bn)
      )
    );
  }
  const snapshotCheckboxOptions = [
    ...(warnSnapshotPhotos
      ? [
          {
            label: t(lang, 'restoreDeleteExistingPhotosCheckbox'),
            checked: clearPhotosOnSnapshot,
            onChange: setClearPhotosOnSnapshot,
          },
        ]
      : []),
    ...(warnSnapshotKeepCustomFields
      ? [
          {
            label: t(lang, 'restoreDeleteExistingCustomFieldsCheckbox'),
            checked: clearCustomFieldsOnSnapshot,
            onChange: setClearCustomFieldsOnSnapshot,
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6">
      {errorBanner && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--status-unpaid-border)] bg-[var(--status-unpaid-bg)] text-[var(--status-unpaid-text)] p-4 text-lg font-bold"
        >
          {errorBanner}
        </div>
      )}

      {statusBanner && (
        <div className="rounded-xl border border-[var(--status-paid-border)] bg-[var(--status-paid-bg)] text-[var(--status-paid-text)] p-4 text-lg font-bold">
          {statusBanner}
        </div>
      )}

      {/* Install App (PWA) if not installed yet */}
      <PWAInstallButton lang={lang} fullWidth />

      {/* Language & Display */}
      <div className="rounded-2xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] p-5 sm:p-6 space-y-5">
        <h2 className="text-2xl font-bold">
          {t(lang, 'languageDisplaySection')}
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => void onUpdateSettings({ language: 'en' })}
            className={`min-h-[58px] px-5 rounded-xl border-2 font-bold text-lg flex items-center justify-between ${
              lang === 'en'
                ? 'border-[var(--accent-primary)] bg-[var(--status-paid-bg)] text-[var(--status-paid-text)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)]'
            }`}
          >
            <span>{t(lang, 'english')}</span>
            {lang === 'en' && <Check className="w-6 h-6" aria-hidden="true" />}
          </button>

          <button
            type="button"
            onClick={() => void onUpdateSettings({ language: 'bn' })}
            className={`min-h-[58px] px-5 rounded-xl border-2 font-bold text-lg flex items-center justify-between ${
              lang === 'bn'
                ? 'border-[var(--accent-primary)] bg-[var(--status-paid-bg)] text-[var(--status-paid-text)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)]'
            }`}
          >
            <span>{t(lang, 'bangla')}</span>
            {lang === 'bn' && <Check className="w-6 h-6" aria-hidden="true" />}
          </button>
        </div>

        <label className="min-h-[58px] flex items-center gap-3 p-4 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] cursor-pointer">
          <input
            type="checkbox"
            checked={settings.banglaNumerals}
            onChange={(e) =>
              void onUpdateSettings({ banglaNumerals: e.target.checked })
            }
            className="w-6 h-6 accent-[var(--accent-primary)]"
          />
          <span className="text-lg font-bold">
            {t(lang, 'useBanglaNumerals')}
          </span>
        </label>

        {/* Theme Mode: Light / Dark / Follow phone setting */}
        <div className="pt-2 space-y-2">
          <h3 className="text-lg font-bold">{t(lang, 'themeModeLabel')}</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {(
              [
                ['light', t(lang, 'themeLight'), Sun],
                ['dark', t(lang, 'themeDark'), Moon],
                ['system', t(lang, 'themeSystem'), Smartphone],
              ] as const
            ).map(([mode, label, Icon]) => {
              const selected = (settings.themeMode || 'light') === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() =>
                    void onUpdateSettings({ themeMode: mode as ThemeMode })
                  }
                  className={`min-h-[58px] px-4 rounded-xl border-2 font-bold text-lg flex items-center justify-between gap-2 ${
                    selected
                      ? 'border-[var(--accent-primary)] bg-[var(--status-paid-bg)] text-[var(--status-paid-text)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)]'
                  }`}
                >
                  <span className="flex items-center gap-2 text-left">
                    <Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
                    <span>{label}</span>
                  </span>
                  {selected && (
                    <Check className="w-5 h-5 shrink-0" aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <label className="min-h-[58px] flex items-center gap-3 p-4 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] cursor-pointer">
          <input
            type="checkbox"
            checked={settings.highContrast}
            onChange={(e) =>
              void onUpdateSettings({ highContrast: e.target.checked })
            }
            className="w-6 h-6 accent-[var(--accent-primary)]"
          />
          <span className="text-lg font-bold">
            {t(lang, 'highContrastToggle')}
          </span>
        </label>
      </div>

      {/* Help & Tutorials */}
      {(onRestartQuickGuide || onOpenDetailedGuide) && (
        <div className="rounded-2xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4">
          <div className="space-y-1">
            <div className="flex items-center gap-3">
              <HelpCircle
                className="w-6 h-6 text-[var(--accent-primary)] shrink-0"
                aria-hidden="true"
              />
              <h2 className="text-2xl font-bold">
                {t(lang, 'tutorialsSectionTitle')}
              </h2>
            </div>
            <p className="text-base text-[var(--text-secondary)] leading-relaxed">
              {t(lang, 'tutorialsSectionHint')}
            </p>
            {tutorialPrefs && (
              <p className="text-sm font-semibold text-[var(--text-secondary)] tabular-nums pt-1">
                {tutorialPrefs.quickGuide.status === 'completed'
                  ? t(lang, 'quickGuideStatusCompleted')
                  : tutorialPrefs.quickGuide.status === 'skipped'
                    ? t(lang, 'quickGuideStatusSkipped')
                    : tutorialPrefs.quickGuide.status === 'in_progress'
                      ? t(lang, 'quickGuideStatusInProgress')
                          .replace(
                            '{step}',
                            formatNumber(
                              tutorialPrefs.quickGuide.currentStep + 1,
                              bn
                            )
                          )
                          .replace(
                            '{total}',
                            formatNumber(QUICK_GUIDE_TOTAL_STEPS, bn)
                          )
                      : t(lang, 'quickGuideStatusNotStarted')}{' '}
                ·{' '}
                {t(lang, 'detailedGuideLastChapterNote')
                  .replace(
                    '{chapter}',
                    formatNumber(
                      tutorialPrefs.detailedGuide.currentChapter + 1,
                      bn
                    )
                  )
                  .replace(
                    '{total}',
                    formatNumber(DETAILED_GUIDE_TOTAL_CHAPTERS, bn)
                  )}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {onRestartQuickGuide && (
              <button
                type="button"
                onClick={onRestartQuickGuide}
                className="min-h-[58px] px-5 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] text-[var(--text-primary)] font-bold text-base sm:text-lg flex items-center justify-center gap-2"
              >
                <Compass className="w-5 h-5 text-[var(--accent-primary)] shrink-0" aria-hidden="true" />
                <RotateCcw className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{t(lang, 'restartQuickGuideBtn')}</span>
              </button>
            )}

            {onOpenDetailedGuide && (
              <button
                type="button"
                onClick={onOpenDetailedGuide}
                className="min-h-[58px] px-5 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] font-bold text-base sm:text-lg flex items-center justify-center gap-2"
              >
                <BookOpen className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span>{t(lang, 'openDetailedGuideBtn')}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* My Buildings (Multi-Property Manager) */}
      <div className="rounded-2xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] p-5 sm:p-6 space-y-5">
        <div className="space-y-1">
          <div className="flex items-center gap-3">
            <Building2
              className="w-6 h-6 text-[var(--accent-primary)]"
              aria-hidden="true"
            />
            <h2 className="text-2xl font-bold">
              {t(lang, 'buildingsSectionTitle')}
            </h2>
          </div>
          <p className="text-base text-[var(--text-secondary)]">
            {t(lang, 'buildingsSectionHint')}
          </p>
        </div>

        <div className="space-y-3">
          {properties.map((prop) => {
            const isActive = prop.id === settings.activePropertyId;
            const unitCount = allUnits.filter(
              (u) => u.propertyId === prop.id && !u.isHidden
            ).length;
            const isEditing = editingPropertyId === prop.id;

            return (
              <div
                key={prop.id}
                className={`p-4 rounded-xl border-2 space-y-3 ${
                  isActive
                    ? 'border-[var(--accent-primary)] bg-[var(--bg-subtle)]'
                    : 'border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)]'
                }`}
              >
                {isEditing ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!editBldName.trim()) return;
                      void onUpdateProperty({
                        ...prop,
                        name: editBldName.trim(),
                        address: editBldAddress.trim(),
                      }).then(() => {
                        setEditingPropertyId(null);
                        setStatusBanner(t(lang, 'buildingUpdatedSuccess'));
                      });
                    }}
                    className="space-y-3"
                  >
                    <div>
                      <label className="block text-base font-bold mb-1">
                        {t(lang, 'buildingNameLabel')} *
                      </label>
                      <input
                        type="text"
                        required
                        value={editBldName}
                        onChange={(e) => setEditBldName(e.target.value)}
                        className="w-full min-h-[56px] px-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xl font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-base font-bold mb-1">
                        {t(lang, 'buildingAddressLabel')} ({t(lang, 'optional')})
                      </label>
                      <input
                        type="text"
                        value={editBldAddress}
                        onChange={(e) => setEditBldAddress(e.target.value)}
                        className="w-full min-h-[56px] px-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-lg"
                      />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingPropertyId(null)}
                        className="min-h-[56px] px-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-bold text-base"
                      >
                        {t(lang, 'cancel')}
                      </button>
                      <button
                        type="submit"
                        className="min-h-[56px] px-5 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] font-bold text-base"
                      >
                        {t(lang, 'save')}
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-xl font-bold break-words">
                            {prop.name}
                          </h3>
                          {isActive && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg border border-[var(--status-paid-border)] bg-[var(--status-paid-bg)] text-[var(--status-paid-text)] text-sm font-bold">
                              <Check className="w-4 h-4" aria-hidden="true" />
                              <span>{t(lang, 'activeBuildingTag')}</span>
                            </span>
                          )}
                        </div>
                        {prop.address && (
                          <p className="text-base text-[var(--text-secondary)]">
                            {prop.address}
                          </p>
                        )}
                        <p className="text-base font-semibold text-[var(--text-secondary)] tabular-nums mt-0.5">
                          {formatNumber(unitCount, bn)} {t(lang, 'unitsCountTag')}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {!isActive && (
                        <button
                          type="button"
                          onClick={() => void onSwitchProperty(prop.id)}
                          className="min-h-[56px] px-4 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] font-bold text-base"
                        >
                          {t(lang, 'switchToBuildingBtn')}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPropertyId(prop.id);
                          setEditBldName(prop.name);
                          setEditBldAddress(prop.address);
                        }}
                        className="min-h-[56px] px-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-bold text-base flex items-center gap-1.5"
                      >
                        <Edit3 className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>{t(lang, 'edit')}</span>
                      </button>
                      {properties.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setPendingDeleteProperty(prop)}
                          className="min-h-[56px] px-4 rounded-xl border border-[var(--status-unpaid-border)] bg-[var(--status-unpaid-bg)] text-[var(--status-unpaid-text)] font-bold text-base flex items-center gap-1.5"
                        >
                          <Trash2
                            className="w-4 h-4 shrink-0"
                            aria-hidden="true"
                          />
                          <span>{t(lang, 'deleteBuildingBtn')}</span>
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>

        {!showAddBuilding ? (
          <button
            type="button"
            onClick={() => {
              setNewBldName('');
              setNewBldAddress('');
              setNewBldUnitsCount('6');
              setShowAddBuilding(true);
            }}
            className="w-full min-h-[58px] px-5 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] font-bold text-lg flex items-center justify-center gap-2"
          >
            <Plus className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>{t(lang, 'addBuildingBtn')}</span>
          </button>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newBldName.trim()) return;
              const count = Math.min(
                60,
                Math.max(0, Math.round(Number(newBldUnitsCount) || 0))
              );
              void onAddProperty({
                name: newBldName.trim(),
                address: newBldAddress.trim(),
                initialUnitsCount: count,
              }).then(() => {
                setShowAddBuilding(false);
                setStatusBanner(t(lang, 'buildingAddedSuccess'));
              });
            }}
            className="p-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] space-y-4"
          >
            <div>
              <label className="block text-base font-bold mb-1">
                {t(lang, 'buildingNameLabel')} *
              </label>
              <input
                type="text"
                required
                value={newBldName}
                onChange={(e) => setNewBldName(e.target.value)}
                placeholder={t(lang, 'buildingNamePlaceholder')}
                className="w-full min-h-[56px] px-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xl"
              />
            </div>
            <div>
              <label className="block text-base font-bold mb-1">
                {t(lang, 'buildingAddressLabel')} ({t(lang, 'optional')})
              </label>
              <input
                type="text"
                value={newBldAddress}
                onChange={(e) => setNewBldAddress(e.target.value)}
                placeholder={t(lang, 'buildingAddressPlaceholder')}
                className="w-full min-h-[56px] px-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-lg"
              />
            </div>
            <div>
              <label className="block text-base font-bold mb-1">
                {t(lang, 'initialUnitsCountLabel')}
              </label>
              <input
                type="number"
                min={0}
                max={60}
                value={newBldUnitsCount}
                onChange={(e) => setNewBldUnitsCount(e.target.value)}
                className="w-full min-h-[56px] px-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xl font-bold tabular-nums"
              />
            </div>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => setShowAddBuilding(false)}
                className="min-h-[56px] px-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-bold text-lg"
              >
                {t(lang, 'cancel')}
              </button>
              <button
                type="submit"
                className="flex-1 min-h-[56px] px-6 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] font-bold text-lg"
              >
                {t(lang, 'saveBuildingBtn')}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* App Lock & Encryption */}
      <div className="rounded-2xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-3">
          <Lock className="w-6 h-6 text-[var(--accent-primary)]" aria-hidden="true" />
          <h2 className="text-2xl font-bold">{t(lang, 'securitySection')}</h2>
        </div>

        <div className="p-3.5 rounded-xl border border-[var(--status-paid-border)] bg-[var(--status-paid-bg)] text-[var(--status-paid-text)] space-y-1">
          <p className="text-lg font-bold flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>{t(lang, 'pinLockStatusOn')}</span>
          </p>
          <p className="text-base font-semibold">
            {t(lang, 'lockModeCurrentLabel')}:{' '}
            {currentKind === 'passphrase'
              ? t(lang, 'lockTypePassphraseLabel')
              : t(lang, 'lockTypePin4Label')}
          </p>
        </div>

        {pinMsg && (
          <p className="text-lg font-semibold text-[var(--status-paid-text)]">
            {pinMsg}
          </p>
        )}

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={onLockNow}
            className="min-h-[56px] px-5 rounded-xl border-2 border-[var(--accent-primary)] bg-[var(--bg-subtle)] text-[var(--accent-primary)] font-bold text-lg flex items-center gap-2"
          >
            <Lock className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>{t(lang, 'lockAppNowBtn')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setShowPinForm(!showPinForm);
              setNewKind(currentKind);
              setPinMsg('');
              setPinError('');
              setCurrentSecret('');
              setSecret1('');
              setSecret2('');
            }}
            className="min-h-[56px] px-5 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] font-bold text-lg"
          >
            {t(lang, 'changePinBtn')}
          </button>
        </div>

        {showPinForm && (
          <form
            onSubmit={(e) => void handleSaveSecret(e)}
            className="p-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] space-y-4"
          >
            {pinError && (
              <div
                role="alert"
                className="rounded-xl border border-[var(--status-unpaid-border)] bg-[var(--status-unpaid-bg)] text-[var(--status-unpaid-text)] p-3 font-semibold text-base"
              >
                {pinError}
              </div>
            )}

            <div>
              <label className="block text-base font-bold mb-1">
                {t(lang, 'currentSecretLabel')} *
              </label>
              <div className="flex gap-2">
                <input
                  type={showSecrets ? 'text' : 'password'}
                  required
                  value={currentSecret}
                  onChange={(e) => setCurrentSecret(e.target.value)}
                  className="flex-1 min-w-0 min-h-[56px] px-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-lg"
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  onClick={() => setShowSecrets((v) => !v)}
                  aria-label={
                    showSecrets ? t(lang, 'hideSecret') : t(lang, 'showSecret')
                  }
                  className="min-h-[56px] px-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-bold text-base flex items-center shrink-0"
                >
                  {showSecrets ? (
                    <EyeOff className="w-5 h-5" aria-hidden="true" />
                  ) : (
                    <Eye className="w-5 h-5" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setNewKind('pin4');
                  setSecret1('');
                  setSecret2('');
                }}
                className={`min-h-[56px] px-4 rounded-xl border-2 font-bold text-base flex items-center justify-center gap-2 ${
                  newKind === 'pin4'
                    ? 'border-[var(--accent-primary)] bg-[var(--status-paid-bg)] text-[var(--status-paid-text)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
                }`}
              >
                <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{t(lang, 'lockTypePin4Label')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setNewKind('passphrase');
                  setSecret1('');
                  setSecret2('');
                }}
                className={`min-h-[56px] px-4 rounded-xl border-2 font-bold text-base flex items-center justify-center gap-2 ${
                  newKind === 'passphrase'
                    ? 'border-[var(--accent-primary)] bg-[var(--status-paid-bg)] text-[var(--status-paid-text)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
                }`}
              >
                <KeyRound className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{t(lang, 'lockTypePassphraseLabel')}</span>
              </button>
            </div>

            {newKind === 'pin4' && (
              <div className="rounded-xl border border-[var(--status-partly-border)] bg-[var(--status-partly-bg)] text-[var(--status-partly-text)] p-3 text-sm font-semibold flex items-start gap-2 leading-relaxed">
                <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{t(lang, 'pin4RiskNotice')}</span>
              </div>
            )}

            <div>
              <label className="block text-base font-bold mb-1">
                {newKind === 'pin4'
                  ? t(lang, 'pinPlaceholder')
                  : t(lang, 'passphrasePlaceholder')}{' '}
                *
              </label>
              <input
                type={showSecrets ? 'text' : 'password'}
                inputMode={newKind === 'pin4' ? 'numeric' : 'text'}
                maxLength={newKind === 'pin4' ? 4 : 128}
                required
                value={secret1}
                onChange={(e) =>
                  setSecret1(
                    newKind === 'pin4'
                      ? e.target.value.replace(/\D/g, '').slice(0, 4)
                      : e.target.value
                  )
                }
                className={`w-full min-h-[56px] px-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] ${
                  newKind === 'pin4'
                    ? 'text-2xl font-bold tracking-widest tabular-nums'
                    : 'text-lg'
                }`}
                autoComplete="new-password"
              />
            </div>

            <div>
              <label className="block text-base font-bold mb-1">
                {newKind === 'pin4'
                  ? t(lang, 'confirmPinPlaceholder')
                  : t(lang, 'confirmPassphrasePlaceholder')}{' '}
                *
              </label>
              <input
                type={showSecrets ? 'text' : 'password'}
                inputMode={newKind === 'pin4' ? 'numeric' : 'text'}
                maxLength={newKind === 'pin4' ? 4 : 128}
                required
                value={secret2}
                onChange={(e) =>
                  setSecret2(
                    newKind === 'pin4'
                      ? e.target.value.replace(/\D/g, '').slice(0, 4)
                      : e.target.value
                  )
                }
                className={`w-full min-h-[56px] px-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] ${
                  newKind === 'pin4'
                    ? 'text-2xl font-bold tracking-widest tabular-nums'
                    : 'text-lg'
                }`}
                autoComplete="new-password"
              />
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={savingSecret}
                onClick={() => setShowPinForm(false)}
                className="min-h-[56px] px-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-bold text-lg"
              >
                {t(lang, 'cancel')}
              </button>
              <button
                type="submit"
                disabled={savingSecret}
                className="min-h-[56px] px-6 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] font-bold text-lg disabled:opacity-60"
              >
                {t(lang, 'save')}
              </button>
            </div>
          </form>
        )}

        <div className="space-y-4 pt-3 border-t border-[var(--border-subtle)]">
          {/* WebAuthn PRF Biometric / Passkey Unlock */}
          <div className="p-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] space-y-3">
            <div className="flex items-start gap-2.5">
              <Fingerprint
                className="w-5 h-5 text-[var(--accent-primary)] shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div className="space-y-1 flex-1 min-w-0">
                <p className="text-base font-bold">
                  {validWebAuthnMeta
                    ? t(lang, 'fingerprintStatusOn')
                    : webauthnCaps?.supported
                      ? t(lang, 'fingerprintStatusReady')
                      : t(lang, 'fingerprintStatusUnsupported')}
                </p>
                <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                  {t(lang, 'fingerprintClientBoundary')}
                </p>
              </div>
            </div>

            {bioMsg && (
              <p className="text-base font-semibold text-[var(--status-paid-text)]">
                {bioMsg}
              </p>
            )}
            {bioError && (
              <div
                role="alert"
                className="rounded-xl border border-[var(--status-unpaid-border)] bg-[var(--status-unpaid-bg)] text-[var(--status-unpaid-text)] p-3 font-semibold text-sm"
              >
                {bioError}
              </div>
            )}

            {validWebAuthnMeta ? (
              onDisableWebAuthnUnlock && (
                <button
                  type="button"
                  disabled={savingBio}
                  onClick={() => void handleDisableBio()}
                  className="min-h-[52px] px-4 rounded-xl border border-[var(--status-unpaid-border)] bg-[var(--bg-surface)] text-[var(--status-unpaid-text)] font-bold text-base disabled:opacity-60"
                >
                  {t(lang, 'fingerprintDisableBtn')}
                </button>
              )
            ) : webauthnCaps?.supported && onEnableWebAuthnUnlock ? (
              !showBioSetupForm ? (
                <button
                  type="button"
                  onClick={() => {
                    setShowBioSetupForm(true);
                    setBioError('');
                    setBioMsg('');
                    setBioConfirmSecret('');
                  }}
                  className="min-h-[52px] px-4 rounded-xl border border-[var(--accent-primary)] bg-[var(--bg-surface)] text-[var(--accent-primary)] font-bold text-base flex items-center gap-2"
                >
                  <Fingerprint className="w-5 h-5 shrink-0" aria-hidden="true" />
                  <span>{t(lang, 'fingerprintRegisterBtn')}</span>
                </button>
              ) : (
                <form
                  onSubmit={(e) => void handleEnableBioSubmit(e)}
                  className="space-y-3 pt-1"
                >
                  <label className="block text-sm font-bold">
                    {t(lang, 'fingerprintConfirmPinHint')}
                  </label>
                  <input
                    type="password"
                    required
                    value={bioConfirmSecret}
                    onChange={(e) => setBioConfirmSecret(e.target.value)}
                    placeholder={t(lang, 'currentSecretLabel')}
                    className="w-full min-h-[52px] px-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-lg"
                    autoComplete="current-password"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={savingBio}
                      onClick={() => setShowBioSetupForm(false)}
                      className="min-h-[48px] px-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-bold text-base"
                    >
                      {t(lang, 'cancel')}
                    </button>
                    <button
                      type="submit"
                      disabled={savingBio}
                      className="min-h-[48px] px-5 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] font-bold text-base disabled:opacity-60"
                    >
                      {savingBio
                        ? t(lang, 'fingerprintRegisteringBtn')
                        : t(lang, 'fingerprintRegisterBtn')}
                    </button>
                  </div>
                </form>
              )
            ) : null}
          </div>

          <div>
            <label className="block text-lg font-bold mb-2">
              {t(lang, 'autoLockLabel')}
            </label>
            <select
              value={settings.autoLockMinutes}
              onChange={(e) =>
                void onUpdateSettings({
                  autoLockMinutes: Number(e.target.value),
                })
              }
              className="w-full min-h-[56px] px-4 rounded-xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] text-lg font-bold"
            >
              <option value={0}>{t(lang, 'autoLockImmediate')}</option>
              <option value={1}>{t(lang, 'autoLock1Min')}</option>
              <option value={5}>{t(lang, 'autoLock5Min')}</option>
              <option value={15}>{t(lang, 'autoLock15Min')}</option>
              <option value={-1}>{t(lang, 'autoLockNever')}</option>
            </select>
          </div>
        </div>

        {/* Recovery Guidance */}
        <div className="p-4 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] space-y-1">
          <h3 className="text-lg font-bold flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-[var(--accent-primary)]" aria-hidden="true" />
            <span>{t(lang, 'pinRecoveryTitle')}</span>
          </h3>
          <p className="text-base text-[var(--text-secondary)] leading-relaxed">
            {t(lang, 'pinRecoveryBody')}
          </p>
        </div>

        {/* Privacy Promise + XSS Security Boundary */}
        <div className="p-4 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] space-y-2">
          <h3 className="text-lg font-bold flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[var(--accent-primary)]" aria-hidden="true" />
            <span>{t(lang, 'privacyTitle')}</span>
          </h3>
          <p className="text-base text-[var(--text-secondary)] leading-relaxed">
            {t(lang, 'privacyBody')}
          </p>
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed font-semibold">
            {t(lang, 'privacyXssLimitation')}
          </p>
        </div>
      </div>

      {/* Backup & Safety */}
      <div className="rounded-2xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] p-5 sm:p-6 space-y-5">
        <h2 className="text-2xl font-bold">{t(lang, 'backupSection')}</h2>

        <p className="text-lg">
          <span className="text-[var(--text-secondary)]">
            {t(lang, 'lastBackupFileLabel')}:{' '}
          </span>
          <span className="font-bold tabular-nums">
            {settings.lastExportAt
              ? formatDateTimeDDMMYYYY(settings.lastExportAt, bn)
              : t(lang, 'neverSaved')}
          </span>
        </p>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={onRequestExportBackup}
            className="flex-1 min-h-[58px] px-5 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] font-bold text-lg flex items-center justify-center gap-2"
          >
            <Download className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>{t(lang, 'saveBackupFileBtn')}</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex-1 min-h-[58px] px-5 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] font-bold text-lg flex items-center justify-center gap-2"
          >
            <Upload className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>{t(lang, 'restoreBackupFileBtn')}</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => void handleFileChosen(e)}
          />
        </div>

        {/* Google Drive Backup (Optional) */}
        <GoogleDriveBackupCard
          lang={lang}
          banglaNumerals={bn}
          lastDriveBackupAt={settings.lastDriveBackupAt}
          storedPinHash={settings.pinHash}
          secretKind={currentKind}
          existingPhotoCount={photoCount}
          existingPhotosSizeBytes={photosSizeBytes}
          existingCounts={currentDeviceCounts}
          existingUnitFieldDefinitions={existingUnitFieldDefinitions}
          existingUnitFieldValues={existingUnitFieldValues}
          onDriveBackupSaved={(iso) =>
            onUpdateSettings({ lastDriveBackupAt: iso })
          }
          onRestoreBackup={onImportBackup}
        />

        {/* Restore from a previous day (7-day snapshots + pre-action snapshots) */}
        <div className="pt-4 border-t border-[var(--border-subtle)] space-y-3">
          <h3 className="text-xl font-bold flex items-center gap-2">
            <History className="w-5 h-5" aria-hidden="true" />
            <span>{t(lang, 'restoreDailyTitle')}</span>
          </h3>
          <p className="text-base text-[var(--text-secondary)]">
            {t(lang, 'restoreDailyHint')}
          </p>

          {snapshots.length > 0 && (
            <div className="space-y-2">
              {snapshots.map((snap) => {
                const snapMeta = inspectBackupPayload(snap.payload);
                const snapSize = formatBytesLabel(snapMeta.estimatedBytes, bn);
                return (
                  <div
                    key={snap.id}
                    className="p-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <p className="font-bold text-base">{snap.label}</p>
                      <p className="text-sm text-[var(--text-secondary)] tabular-nums">
                        {formatDateTimeDDMMYYYY(snap.createdAt, bn)}
                        {snapSize ? ` · ${snapSize}` : ''} · v
                        {formatNumber(snapMeta.version, bn)}
                      </p>
                      <p className="text-xs font-semibold text-[var(--text-secondary)]">
                        {snapMeta.includesPhotos
                          ? t(lang, 'backupPhotosIncludedCount').replace(
                              '{count}',
                              formatNumber(snapMeta.photoCount, bn)
                            )
                          : t(lang, 'backupPhotosExcluded')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setClearPhotosOnSnapshot(false);
                        setClearCustomFieldsOnSnapshot(false);
                        setPendingSnapshot(snap);
                      }}
                      className="min-h-[56px] px-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-bold text-base"
                    >
                      {t(lang, 'restoreThisCopyBtn')}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          <p className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3.5 text-sm text-[var(--text-secondary)] leading-relaxed">
            {t(lang, 'browserStorageNotice')}
          </p>
        </div>
      </div>

      {/* Testing & Reset */}
      <div className="rounded-2xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4">
        <h2 className="text-2xl font-bold">
          {t(lang, 'sampleAndResetSection')}
        </h2>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => setConfirmLoadSample(true)}
            className="min-h-[56px] px-5 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] font-bold text-lg"
          >
            {t(lang, 'loadSampleBtn')}
          </button>
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="min-h-[56px] px-5 rounded-xl border border-[var(--status-unpaid-border)] bg-[var(--status-unpaid-bg)] text-[var(--status-unpaid-text)] font-bold text-lg"
          >
            {t(lang, 'resetAppBtn')}
          </button>
        </div>
      </div>

      {/* Privacy Policy */}
      <div className="rounded-2xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] p-5 sm:p-6 space-y-3">
        <h2 className="text-2xl font-bold">{t(lang, 'privacyTitle')}</h2>
        <p className="text-base text-[var(--text-secondary)]">
          {t(lang, 'privacyBody')}
        </p>
        <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
          {t(lang, 'networkServicesNotice')}
        </p>
        <a
          href={`${import.meta.env.BASE_URL}privacy.html`}
          className="inline-flex items-center justify-center min-h-[56px] px-5 rounded-xl border border-[var(--accent-primary)] bg-[var(--bg-subtle)] text-[var(--accent-primary)] font-bold text-lg"
        >
          {t(lang, 'privacyPolicyLink')}
        </a>
      </div>

      <ConfirmDialog
        open={!!pendingImport}
        lang={lang}
        title={t(lang, 'restoreBackupFileBtn')}
        message={t(lang, 'confirmRestoreBackup')}
        danger={false}
        metadataItems={
          pendingImportMeta
            ? [
                {
                  label: t(lang, 'backupDateLabel'),
                  value: formatDateTimeDDMMYYYY(
                    pendingImportMeta.exportedAt,
                    bn
                  ),
                },
                ...(pendingImportSize
                  ? [
                      {
                        label: t(lang, 'backupSizeLabel'),
                        value: pendingImportSize,
                      },
                    ]
                  : []),
                {
                  label: t(lang, 'backupVersionLabel'),
                  value: `v${formatNumber(pendingImportMeta.version, bn)}`,
                },
                {
                  label: t(lang, 'backupPhotosLabel'),
                  value: pendingImportMeta.includesPhotos
                    ? t(lang, 'backupPhotosIncludedCount').replace(
                        '{count}',
                        formatNumber(pendingImportMeta.photoCount, bn)
                      )
                    : t(lang, 'backupPhotosExcluded'),
                },
                {
                  label: t(lang, 'backupContentsSummaryLabel'),
                  value: formatBackupCountsSummary(
                    pendingImportMeta.counts,
                    lang,
                    bn
                  ),
                },
                ...(pendingImportMeta.hasCustomFieldsSection &&
                (pendingImportMeta.customFieldCounts.definitions > 0 ||
                  pendingImportMeta.customFieldCounts.values > 0)
                  ? [
                      {
                        label: t(lang, 'backupCustomFieldsLabel'),
                        value: t(lang, 'backupCustomFieldsSummary')
                          .replace(
                            '{defs}',
                            formatNumber(
                              pendingImportMeta.customFieldCounts.definitions,
                              bn
                            )
                          )
                          .replace(
                            '{vals}',
                            formatNumber(
                              pendingImportMeta.customFieldCounts.values,
                              bn
                            )
                          ),
                      },
                    ]
                  : []),
                {
                  label: t(lang, 'deviceWillBeReplacedLabel'),
                  value: formatBackupCountsSummary(
                    currentDeviceCounts,
                    lang,
                    bn
                  ),
                },
              ]
            : undefined
        }
        warningNotices={importWarningNotices}
        checkboxOptions={importCheckboxOptions}
        onCancel={() => {
          setPendingImport(null);
          setClearPhotosOnImport(false);
          setClearCustomFieldsOnImport(false);
        }}
        onConfirm={() => {
          if (!pendingImport) return;
          const payload = pendingImport;
          const clearPhotos = clearPhotosOnImport;
          const clearCustomFields = clearCustomFieldsOnImport;
          setPendingImport(null);
          setClearPhotosOnImport(false);
          setClearCustomFieldsOnImport(false);
          setErrorBanner('');
          setStatusBanner('');
          void onImportBackup(payload, {
            clearExistingPhotosIfMissing: clearPhotos,
            clearExistingCustomFieldsIfMissing: clearCustomFields,
          })
            .then(() => setStatusBanner(t(lang, 'backupRestoredSuccess')))
            .catch((err) =>
              setErrorBanner(
                formatBackupValidationError(err, lang, 'restoreFailedError')
              )
            );
        }}
      />

      <ConfirmDialog
        open={!!pendingSnapshot}
        lang={lang}
        title={t(lang, 'restoreDailyTitle')}
        message={t(lang, 'confirmRestoreBackup')}
        danger={false}
        metadataItems={
          pendingSnapshotMeta
            ? [
                {
                  label: t(lang, 'backupDateLabel'),
                  value: formatDateTimeDDMMYYYY(
                    pendingSnapshot?.createdAt ||
                      pendingSnapshotMeta.exportedAt,
                    bn
                  ),
                },
                ...(pendingSnapshotSize
                  ? [
                      {
                        label: t(lang, 'backupSizeLabel'),
                        value: pendingSnapshotSize,
                      },
                    ]
                  : []),
                {
                  label: t(lang, 'backupVersionLabel'),
                  value: `v${formatNumber(pendingSnapshotMeta.version, bn)}`,
                },
                {
                  label: t(lang, 'backupPhotosLabel'),
                  value: pendingSnapshotMeta.includesPhotos
                    ? t(lang, 'backupPhotosIncludedCount').replace(
                        '{count}',
                        formatNumber(pendingSnapshotMeta.photoCount, bn)
                      )
                    : t(lang, 'backupPhotosExcluded'),
                },
                {
                  label: t(lang, 'backupContentsSummaryLabel'),
                  value: formatBackupCountsSummary(
                    pendingSnapshotMeta.counts,
                    lang,
                    bn
                  ),
                },
                ...(pendingSnapshotMeta.hasCustomFieldsSection &&
                (pendingSnapshotMeta.customFieldCounts.definitions > 0 ||
                  pendingSnapshotMeta.customFieldCounts.values > 0)
                  ? [
                      {
                        label: t(lang, 'backupCustomFieldsLabel'),
                        value: t(lang, 'backupCustomFieldsSummary')
                          .replace(
                            '{defs}',
                            formatNumber(
                              pendingSnapshotMeta.customFieldCounts.definitions,
                              bn
                            )
                          )
                          .replace(
                            '{vals}',
                            formatNumber(
                              pendingSnapshotMeta.customFieldCounts.values,
                              bn
                            )
                          ),
                      },
                    ]
                  : []),
                {
                  label: t(lang, 'deviceWillBeReplacedLabel'),
                  value: formatBackupCountsSummary(
                    currentDeviceCounts,
                    lang,
                    bn
                  ),
                },
              ]
            : undefined
        }
        warningNotices={snapshotWarningNotices}
        checkboxOptions={snapshotCheckboxOptions}
        onCancel={() => {
          setPendingSnapshot(null);
          setClearPhotosOnSnapshot(false);
          setClearCustomFieldsOnSnapshot(false);
        }}
        onConfirm={() => {
          if (!pendingSnapshot) return;
          const snap = pendingSnapshot;
          const clearPhotos = clearPhotosOnSnapshot;
          const clearCustomFields = clearCustomFieldsOnSnapshot;
          setPendingSnapshot(null);
          setClearPhotosOnSnapshot(false);
          setClearCustomFieldsOnSnapshot(false);
          setErrorBanner('');
          setStatusBanner('');
          void onRestoreSnapshot(snap, {
            clearExistingPhotosIfMissing: clearPhotos,
            clearExistingCustomFieldsIfMissing: clearCustomFields,
          })
            .then(() => setStatusBanner(t(lang, 'backupRestoredSuccess')))
            .catch((err) =>
              setErrorBanner(
                formatBackupValidationError(err, lang, 'restoreFailedError')
              )
            );
        }}
      />

      <ConfirmDialog
        open={confirmLoadSample}
        lang={lang}
        title={t(lang, 'loadSampleBtn')}
        message={t(lang, 'confirmLoadSample')}
        danger={false}
        onCancel={() => setConfirmLoadSample(false)}
        onConfirm={() => {
          setConfirmLoadSample(false);
          void onLoadSample();
        }}
      />

      <ConfirmDialog
        open={confirmReset}
        lang={lang}
        title={t(lang, 'resetAppBtn')}
        message={t(lang, 'confirmResetApp')}
        onCancel={() => setConfirmReset(false)}
        onConfirm={() => {
          setConfirmReset(false);
          void onResetApp();
        }}
      />

      <ConfirmDialog
        open={!!pendingDeleteProperty}
        lang={lang}
        title={t(lang, 'deleteBuildingBtn')}
        message={t(lang, 'confirmDeleteBuilding').replace(
          '{name}',
          pendingDeleteProperty?.name || ''
        )}
        onCancel={() => setPendingDeleteProperty(null)}
        onConfirm={() => {
          const target = pendingDeleteProperty;
          setPendingDeleteProperty(null);
          if (target) {
            void onDeleteProperty(target.id).then(() =>
              setStatusBanner(t(lang, 'buildingDeletedSuccess'))
            );
          }
        }}
      />

      <BackupCryptoModal
        open={!!pendingEncryptedImport}
        mode="decrypt"
        envelope={pendingEncryptedImport}
        lang={lang}
        banglaNumerals={bn}
        fileSizeBytes={pendingEncryptedSizeBytes}
        onCancel={() => {
          setPendingEncryptedImport(null);
          setPendingEncryptedSizeBytes(undefined);
        }}
        onDecrypted={async (decrypted) => {
          setPendingEncryptedImport(null);
          setPendingEncryptedSizeBytes(undefined);
          setClearPhotosOnImport(false);
          setClearCustomFieldsOnImport(false);
          setPendingImport(decrypted);
        }}
      />
    </div>
  );
};
