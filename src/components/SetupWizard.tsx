import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  Eye,
  EyeOff,
  Home,
  KeyRound,
  Lock,
  Plus,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { generateQuickUnitNames } from '../engine/ledgerEngine';
import {
  inspectBackupPayload,
  type RestoreBackupOptions,
} from '../db/indexedDb';
import type {
  EncryptedBackupEnvelope,
  EncryptionMetadata,
  FullBackupPayload,
  Language,
  LockSecretKind,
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
  validateBackupFileSize,
  validateBackupPayload,
} from '../utils/backupValidation';
import {
  clearActiveEncryptionKey,
  initializeEncryptionWithSecret,
  isEncryptedBackupEnvelope,
  isValidPassphrase,
  isValidPin4,
} from '../utils/security';
import { BackupCryptoModal } from './BackupCryptoModal';
import { ConfirmDialog } from './ConfirmDialog';
import { GoogleDriveBackupCard } from './GoogleDriveBackupCard';

interface SetupWizardProps {
  initialLang: Language;
  initialBanglaNumerals: boolean;
  encryptionAlreadyInitialized: boolean;
  onChangeLanguage: (lang: Language, banglaNumerals: boolean) => void;
  onEncryptionInitialized: (crypto: {
    pinHash: string;
    encryptionMeta: EncryptionMetadata;
  }) => Promise<void>;
  onCompleteSetup: (payload: {
    propertyName: string;
    propertyAddress: string;
    unitNames: string[];
  }) => Promise<void>;
  onImportBackup: (
    payload: FullBackupPayload,
    options?: RestoreBackupOptions
  ) => Promise<void>;
  onLoadSample: () => Promise<void>;
}

export const SetupWizard: React.FC<SetupWizardProps> = ({
  initialLang,
  initialBanglaNumerals,
  encryptionAlreadyInitialized,
  onChangeLanguage,
  onEncryptionInitialized,
  onCompleteSetup,
  onImportBackup,
  onLoadSample,
}) => {
  const [encryptionReady, setEncryptionReady] = useState(
    encryptionAlreadyInitialized
  );
  const [step, setStep] = useState<1 | 2 | 3>(
    encryptionAlreadyInitialized ? 2 : 1
  );
  const [lang, setLang] = useState<Language>(initialLang);
  const [banglaNumerals, setBanglaNumerals] = useState<boolean>(
    initialBanglaNumerals
  );

  // Step 1: Mandatory PIN / Passphrase
  const [secretKind, setSecretKind] = useState<LockSecretKind>('pin4');
  const [secret1, setSecret1] = useState('');
  const [secret2, setSecret2] = useState('');
  const [showPassphrase, setShowPassphrase] = useState(false);

  // Step 2: Property
  const [propertyName, setPropertyName] = useState('');
  const [propertyAddress, setPropertyAddress] = useState('');
  const [pendingEncryptedBackup, setPendingEncryptedBackup] =
    useState<EncryptedBackupEnvelope | null>(null);
  const [pendingEncryptedFileSize, setPendingEncryptedFileSize] = useState<
    number | undefined
  >(undefined);
  const [pendingPlainImport, setPendingPlainImport] =
    useState<FullBackupPayload | null>(null);

  // Step 3: Units
  const [letterFrom, setLetterFrom] = useState('A');
  const [letterTo, setLetterTo] = useState('C');
  const [floorFrom, setFloorFrom] = useState('2');
  const [floorTo, setFloorTo] = useState('5');
  const [unitCount, setUnitCount] = useState('12');
  const [unitNames, setUnitNames] = useState<string[]>([
    'A2',
    'B2',
    'C2',
    'A3',
    'B3',
    'C3',
    'A4',
    'B4',
    'C4',
    'A5',
    'B5',
    'C5',
  ]);
  const [errorMsg, setErrorMsg] = useState('');
  const [initFailed, setInitFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const backupFileInputRef = useRef<HTMLInputElement | null>(null);

  const handleLangSelect = (nextLang: Language) => {
    setLang(nextLang);
    const defaultBnNums = nextLang === 'bn' ? true : banglaNumerals;
    setBanglaNumerals(defaultBnNums);
    onChangeLanguage(nextLang, defaultBnNums);
  };

  const handleGenerateGrid = () => {
    const fStart = Math.max(1, Number(floorFrom) || 1);
    const fEnd = Math.max(fStart, Number(floorTo) || fStart);
    const generated = generateQuickUnitNames(letterFrom, letterTo, fStart, fEnd);
    if (generated.length > 0) {
      setUnitNames(generated);
      setErrorMsg('');
    }
  };

  const handleGenerateNumbered = () => {
    const count = Math.min(60, Math.max(1, Number(unitCount) || 6));
    const list: string[] = [];
    for (let i = 1; i <= count; i++) {
      list.push(`U${i}`);
    }
    setUnitNames(list);
    setErrorMsg('');
  };

  const ensureEncryptionInitialized = async (): Promise<boolean> => {
    if (encryptionReady) return true;
    setErrorMsg('');
    setInitFailed(false);

    if (secretKind === 'pin4') {
      if (!isValidPin4(secret1)) {
        setErrorMsg(t(lang, 'invalidPin4Msg'));
        return false;
      }
    } else {
      if (!isValidPassphrase(secret1)) {
        setErrorMsg(t(lang, 'invalidPassphraseMsg'));
        return false;
      }
    }

    if (secret1 !== secret2) {
      setErrorMsg(t(lang, 'pinMismatch'));
      return false;
    }

    setSaving(true);
    try {
      const cryptoResult = await initializeEncryptionWithSecret(
        secret1,
        secretKind
      );
      await onEncryptionInitialized(cryptoResult);
      setSecret1('');
      setSecret2('');
      setEncryptionReady(true);
      return true;
    } catch {
      clearActiveEncryptionKey();
      setEncryptionReady(false);
      setInitFailed(true);
      setErrorMsg(t(lang, 'encryptionInitFailed'));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleNextFromStep1 = async () => {
    const ok = await ensureEncryptionInitialized();
    if (ok) {
      setStep(2);
    }
  };

  const handleLoadSampleWithCrypto = async () => {
    const ok = await ensureEncryptionInitialized();
    if (!ok) return;
    setSaving(true);
    try {
      await onLoadSample();
    } catch {
      setErrorMsg(t(lang, 'encryptionInitFailed'));
    } finally {
      setSaving(false);
    }
  };

  const handleNextFromStep2 = () => {
    if (!propertyName.trim()) {
      setErrorMsg(t(lang, 'requiredField'));
      return;
    }
    setErrorMsg('');
    setStep(3);
  };

  const handleBackupFileSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setSaving(true);
    setErrorMsg('');
    try {
      validateBackupFileSize(file.size);
      const text = await file.text();
      validateBackupFileSize(new TextEncoder().encode(text).byteLength);
      const parsed = JSON.parse(text) as unknown;
      if (isEncryptedBackupEnvelope(parsed)) {
        setPendingEncryptedFileSize(file.size > 0 ? file.size : undefined);
        setPendingEncryptedBackup(parsed);
        return;
      }
      const validated = validateBackupPayload(parsed);
      setPendingPlainImport(validated);
    } catch (err) {
      setErrorMsg(
        formatBackupValidationError(err, lang, 'invalidBackupFile')
      );
    } finally {
      setSaving(false);
    }
  };

  const handleFinish = async () => {
    const cleanUnits = unitNames.map((u) => u.trim()).filter(Boolean);
    if (cleanUnits.length === 0) {
      setErrorMsg(t(lang, 'requiredField'));
      return;
    }
    setSaving(true);
    setErrorMsg('');
    try {
      await onCompleteSetup({
        propertyName: propertyName.trim(),
        propertyAddress: propertyAddress.trim(),
        unitNames: cleanUnits,
      });
    } catch {
      setErrorMsg(t(lang, 'encryptionInitFailed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] p-4 sm:p-8 flex flex-col items-center justify-start">
      <div className="w-full max-w-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] flex items-center justify-center">
              <Home className="w-7 h-7" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-2xl font-bold">{t(lang, 'appName')}</h1>
              <p className="text-base text-[var(--text-secondary)]">
                {t(lang, 'appSubtitle')} · {t(lang, 'setupStepOf')}{' '}
                {formatNumber(step, banglaNumerals)} {t(lang, 'of')}{' '}
                {formatNumber(3, banglaNumerals)}
              </p>
            </div>
          </div>
          <a
            href={`${import.meta.env.BASE_URL}privacy.html`}
            className="min-h-[48px] px-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--accent-primary)] font-bold text-base inline-flex items-center underline underline-offset-4"
          >
            {t(lang, 'privacyPolicyLink')}
          </a>
        </div>

        {/* Public Product Overview */}
        <div className="mb-5 rounded-2xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] p-4 sm:p-5 space-y-2">
          <p className="text-base sm:text-lg text-[var(--text-primary)] font-semibold">
            {t(lang, 'setupWelcome')}
          </p>
          <p className="text-base text-[var(--text-secondary)]">
            {t(lang, 'appOverviewShort')}
          </p>
        </div>

        {/* Step Card */}
        <div className="rounded-2xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] p-5 sm:p-8 shadow-sm">
          {errorMsg && (
            <div
              role="alert"
              className="mb-5 rounded-xl border border-[var(--status-unpaid-border)] bg-[var(--status-unpaid-bg)] text-[var(--status-unpaid-text)] p-4 font-semibold text-base space-y-3"
            >
              <p>{errorMsg}</p>
              {initFailed && (
                <button
                  type="button"
                  onClick={() => void handleNextFromStep1()}
                  className="min-h-[48px] px-4 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] font-bold text-base"
                >
                  {t(lang, 'retryBtn')}
                </button>
              )}
            </div>
          )}

          {encryptionReady && step > 1 && (
            <div className="mb-5 rounded-xl border border-[var(--status-paid-border)] bg-[var(--status-paid-bg)] text-[var(--status-paid-text)] px-4 py-3 font-bold text-base flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 shrink-0" aria-hidden="true" />
              <span>{t(lang, 'pinLockStatusOn')}</span>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-6">
              <div>
                <h2 className="text-2xl font-bold mb-3">
                  {t(lang, 'chooseLanguage')}
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => handleLangSelect('en')}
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
                    onClick={() => handleLangSelect('bn')}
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

                <label className="mt-4 min-h-[56px] flex items-center gap-3 p-3 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={banglaNumerals}
                    onChange={(e) => {
                      setBanglaNumerals(e.target.checked);
                      onChangeLanguage(lang, e.target.checked);
                    }}
                    className="w-6 h-6 accent-[var(--accent-primary)]"
                  />
                  <span className="text-lg font-semibold">
                    {t(lang, 'useBanglaNumerals')}
                  </span>
                </label>
              </div>

              {!encryptionReady && (
                <div className="pt-4 border-t border-[var(--border-subtle)] space-y-4">
                  <div>
                    <h2 className="text-2xl font-bold mb-1">
                      {t(lang, 'optionalPinHeading')}
                    </h2>
                    <p className="text-base text-[var(--text-secondary)]">
                      {t(lang, 'optionalPinHint')}
                    </p>
                  </div>

                  {/* PIN vs Passphrase Toggle */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setSecretKind('pin4');
                        setSecret1('');
                        setSecret2('');
                        setErrorMsg('');
                      }}
                      className={`min-h-[56px] px-4 rounded-xl border-2 font-bold text-base flex items-center justify-center gap-2 ${
                        secretKind === 'pin4'
                          ? 'border-[var(--accent-primary)] bg-[var(--status-paid-bg)] text-[var(--status-paid-text)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)]'
                      }`}
                    >
                      <Lock className="w-5 h-5 shrink-0" aria-hidden="true" />
                      <span>{t(lang, 'lockTypePin4Label')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSecretKind('passphrase');
                        setSecret1('');
                        setSecret2('');
                        setErrorMsg('');
                      }}
                      className={`min-h-[56px] px-4 rounded-xl border-2 font-bold text-base flex items-center justify-center gap-2 ${
                        secretKind === 'passphrase'
                          ? 'border-[var(--accent-primary)] bg-[var(--status-paid-bg)] text-[var(--status-paid-text)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)]'
                      }`}
                    >
                      <KeyRound className="w-5 h-5 shrink-0" aria-hidden="true" />
                      <span>{t(lang, 'lockTypePassphraseLabel')}</span>
                    </button>
                  </div>

                  {secretKind === 'pin4' && (
                    <div className="rounded-xl border border-[var(--status-partly-border)] bg-[var(--status-partly-bg)] text-[var(--status-partly-text)] p-3.5 text-sm font-semibold flex items-start gap-2.5 leading-relaxed">
                      <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{t(lang, 'pin4RiskNotice')}</span>
                    </div>
                  )}

                  {secretKind === 'pin4' ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-base font-bold mb-1">
                          {t(lang, 'pinPlaceholder')} *
                        </label>
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={4}
                          value={secret1}
                          onChange={(e) =>
                            setSecret1(
                              e.target.value.replace(/\D/g, '').slice(0, 4)
                            )
                          }
                          placeholder="••••"
                          className="w-full min-h-[56px] px-4 rounded-xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] text-2xl font-bold tracking-widest tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-base font-bold mb-1">
                          {t(lang, 'confirmPinPlaceholder')} *
                        </label>
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={4}
                          value={secret2}
                          onChange={(e) =>
                            setSecret2(
                              e.target.value.replace(/\D/g, '').slice(0, 4)
                            )
                          }
                          placeholder="••••"
                          className="w-full min-h-[56px] px-4 rounded-xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] text-2xl font-bold tracking-widest tabular-nums"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div>
                        <label className="block text-base font-bold mb-1">
                          {t(lang, 'passphrasePlaceholder')} *
                        </label>
                        <div className="flex gap-2">
                          <input
                            type={showPassphrase ? 'text' : 'password'}
                            value={secret1}
                            onChange={(e) => setSecret1(e.target.value)}
                            placeholder={t(lang, 'passphrasePlaceholder')}
                            className="flex-1 min-w-0 min-h-[56px] px-4 rounded-xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] text-lg"
                            autoComplete="new-password"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassphrase((v) => !v)}
                            aria-label={
                              showPassphrase
                                ? t(lang, 'hideSecret')
                                : t(lang, 'showSecret')
                            }
                            className="min-h-[56px] px-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] font-bold text-base flex items-center shrink-0"
                          >
                            {showPassphrase ? (
                              <EyeOff className="w-5 h-5" aria-hidden="true" />
                            ) : (
                              <Eye className="w-5 h-5" aria-hidden="true" />
                            )}
                          </button>
                        </div>
                      </div>
                      <div>
                        <label className="block text-base font-bold mb-1">
                          {t(lang, 'confirmPassphrasePlaceholder')} *
                        </label>
                        <input
                          type={showPassphrase ? 'text' : 'password'}
                          value={secret2}
                          onChange={(e) => setSecret2(e.target.value)}
                          placeholder={t(lang, 'confirmPassphrasePlaceholder')}
                          className="w-full min-h-[56px] px-4 rounded-xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] text-lg"
                          autoComplete="new-password"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="pt-4 flex flex-col gap-3">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleNextFromStep1()}
                  className="w-full min-h-[58px] rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] font-bold text-xl disabled:opacity-60"
                >
                  {t(lang, 'nextStep')}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleLoadSampleWithCrypto()}
                  className="w-full min-h-[56px] rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] text-[var(--text-primary)] font-semibold text-lg px-4 disabled:opacity-60"
                >
                  {t(lang, 'loadSampleQuickly')}
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-6">
              <div className="flex items-center gap-3">
                <Building2 className="w-7 h-7 text-[var(--accent-primary)]" aria-hidden="true" />
                <h2 className="text-2xl font-bold">
                  {t(lang, 'buildingDetailsHeading')}
                </h2>
              </div>
              <p className="text-lg text-[var(--text-secondary)]">
                {t(lang, 'buildingDetailsHint')}
              </p>

              <div>
                <label className="block text-lg font-bold mb-2">
                  {t(lang, 'buildingNameLabel')} *
                </label>
                <input
                  type="text"
                  value={propertyName}
                  onChange={(e) => setPropertyName(e.target.value)}
                  placeholder={t(lang, 'buildingNamePlaceholder')}
                  className="w-full min-h-[56px] px-4 rounded-xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] text-xl"
                />
              </div>

              <div>
                <label className="block text-lg font-bold mb-2">
                  {t(lang, 'buildingAddressLabel')} ({t(lang, 'optional')})
                </label>
                <input
                  type="text"
                  value={propertyAddress}
                  onChange={(e) => setPropertyAddress(e.target.value)}
                  placeholder={t(lang, 'buildingAddressPlaceholder')}
                  className="w-full min-h-[56px] px-4 rounded-xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] text-xl"
                />
              </div>

              <div className="flex flex-wrap gap-3 pt-2">
                {!encryptionReady && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      setErrorMsg('');
                      setStep(1);
                    }}
                    className="min-h-[58px] px-6 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] font-bold text-lg"
                  >
                    {t(lang, 'back')}
                  </button>
                )}
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleNextFromStep2}
                  className="flex-1 min-h-[58px] px-6 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] font-bold text-xl"
                >
                  {t(lang, 'nextStep')}
                </button>
              </div>

              <div className="flex items-center gap-3 py-1">
                <div className="flex-1 h-px bg-[var(--border-subtle)]" />
                <span className="text-lg font-bold text-[var(--text-secondary)]">
                  {lang === 'bn' ? 'অথবা' : 'OR'}
                </span>
                <div className="flex-1 h-px bg-[var(--border-subtle)]" />
              </div>

              <div className="rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] p-4 sm:p-5 space-y-3">
                <h3 className="text-xl font-bold">
                  {t(lang, 'importBackupHeading')}
                </h3>
                <p className="text-base text-[var(--text-secondary)]">
                  {t(lang, 'importBackupHint')}
                </p>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => backupFileInputRef.current?.click()}
                  className="w-full min-h-[58px] px-5 rounded-xl border-2 border-[var(--accent-primary)] bg-[var(--bg-surface)] text-[var(--accent-primary)] font-bold text-lg flex items-center justify-center gap-2.5"
                >
                  <Upload className="w-5 h-5 shrink-0" aria-hidden="true" />
                  <span>{t(lang, 'restoreBackupFileBtn')}</span>
                </button>
                <input
                  ref={backupFileInputRef}
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={(e) => void handleBackupFileSelected(e)}
                />
              </div>

              <GoogleDriveBackupCard
                lang={lang}
                banglaNumerals={banglaNumerals}
                restoreOnly
                onRestoreBackup={onImportBackup}
              />
            </div>
          )}

          {step === 3 && (
            <div className="space-y-6">
              <div>
                <h2 className="text-2xl font-bold mb-1">
                  {t(lang, 'unitsSetupHeading')}
                </h2>
                <p className="text-lg text-[var(--text-secondary)]">
                  {t(lang, 'unitsSetupHint')}
                </p>
              </div>

              {/* Quick Generator */}
              <div className="rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] p-4 space-y-4">
                <h3 className="text-xl font-bold">
                  {t(lang, 'quickGeneratorTitle')}
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-base font-semibold mb-1">
                      {t(lang, 'letterFrom')}
                    </label>
                    <input
                      type="text"
                      maxLength={1}
                      value={letterFrom}
                      onChange={(e) =>
                        setLetterFrom(e.target.value.toUpperCase())
                      }
                      className="w-full min-h-[56px] px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xl font-bold text-center"
                    />
                  </div>
                  <div>
                    <label className="block text-base font-semibold mb-1">
                      {t(lang, 'letterTo')}
                    </label>
                    <input
                      type="text"
                      maxLength={1}
                      value={letterTo}
                      onChange={(e) =>
                        setLetterTo(e.target.value.toUpperCase())
                      }
                      className="w-full min-h-[56px] px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xl font-bold text-center"
                    />
                  </div>
                  <div>
                    <label className="block text-base font-semibold mb-1">
                      {t(lang, 'floorFrom')}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={floorFrom}
                      onChange={(e) => setFloorFrom(e.target.value)}
                      className="w-full min-h-[56px] px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xl font-bold text-center tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-base font-semibold mb-1">
                      {t(lang, 'floorTo')}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={floorTo}
                      onChange={(e) => setFloorTo(e.target.value)}
                      className="w-full min-h-[56px] px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xl font-bold text-center tabular-nums"
                    />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleGenerateGrid}
                  className="w-full min-h-[56px] rounded-xl border-2 border-[var(--accent-primary)] bg-[var(--bg-surface)] text-[var(--accent-primary)] font-bold text-lg"
                >
                  {t(lang, 'generateUnitsBtn')}
                </button>

                <div className="flex items-center gap-3 py-1">
                  <div className="flex-1 h-px bg-[var(--border-subtle)]" />
                  <span className="text-lg font-bold text-[var(--text-secondary)]">
                    {lang === 'bn' ? 'অথবা' : 'OR'}
                  </span>
                  <div className="flex-1 h-px bg-[var(--border-subtle)]" />
                </div>

                <div className="flex flex-wrap items-end gap-3">
                  <div className="flex-1 min-w-[140px]">
                    <label className="block text-base font-semibold mb-1">
                      {t(lang, 'unitCountLabel')}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={60}
                      value={unitCount}
                      onChange={(e) => setUnitCount(e.target.value)}
                      className="w-full min-h-[56px] px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xl font-bold tabular-nums"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleGenerateNumbered}
                    className="min-h-[56px] px-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-bold text-lg"
                  >
                    {t(lang, 'createNumberedBtn')}
                  </button>
                </div>
              </div>

              {/* Editable List */}
              <div>
                <h3 className="text-xl font-bold mb-3">
                  {t(lang, 'unitNamesListTitle')} (
                  {formatNumber(unitNames.length, banglaNumerals)})
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {unitNames.map((name, idx) => (
                    <div key={idx} className="flex items-center gap-2 min-w-0">
                      <input
                        type="text"
                        value={name}
                        onChange={(e) => {
                          const next = [...unitNames];
                          next[idx] = e.target.value;
                          setUnitNames(next);
                        }}
                        className="flex-1 min-w-0 min-h-[56px] px-4 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] text-xl font-bold"
                      />
                      {unitNames.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setUnitNames(unitNames.filter((_, i) => i !== idx))
                          }
                          aria-label={`Remove ${name}`}
                          className="min-h-[56px] px-4 rounded-xl border border-[var(--status-unpaid-border)] bg-[var(--status-unpaid-bg)] text-[var(--status-unpaid-text)] font-bold text-base flex items-center justify-center gap-1.5 shrink-0"
                        >
                          <Trash2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>{t(lang, 'deleteUnitBtn')}</span>
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setUnitNames([...unitNames, `U${unitNames.length + 1}`])
                  }
                  className="mt-4 w-full sm:w-auto min-h-[56px] px-5 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] font-bold text-lg flex items-center justify-center gap-2"
                >
                  <Plus className="w-5 h-5" aria-hidden="true" />
                  <span>{t(lang, 'addOneMoreUnit')}</span>
                </button>
              </div>

              <div className="flex flex-wrap gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg('');
                    setStep(2);
                  }}
                  className="min-h-[58px] px-6 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] font-bold text-lg"
                >
                  {t(lang, 'back')}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleFinish()}
                  className="flex-1 min-h-[58px] px-6 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] font-bold text-xl"
                >
                  {t(lang, 'finishSetup')}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Public App Overview & Privacy Policy Link */}
        <footer className="mt-6 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-4 text-center space-y-2">
          <p className="text-base text-[var(--text-secondary)]">
            {t(lang, 'appOverviewShort')}
          </p>
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
            {t(lang, 'browserStorageNotice')}
          </p>
          <p>
            <a
              href={`${import.meta.env.BASE_URL}privacy.html`}
              className="inline-flex items-center justify-center min-h-[48px] px-4 font-bold text-base text-[var(--accent-primary)] underline underline-offset-4"
            >
              {t(lang, 'privacyPolicyLink')}
            </a>
          </p>
        </footer>
      </div>

      <BackupCryptoModal
        open={!!pendingEncryptedBackup}
        mode="decrypt"
        envelope={pendingEncryptedBackup}
        lang={lang}
        banglaNumerals={banglaNumerals}
        fileSizeBytes={pendingEncryptedFileSize}
        onCancel={() => {
          setPendingEncryptedBackup(null);
          setPendingEncryptedFileSize(undefined);
        }}
        onDecrypted={async (decrypted) => {
          setPendingEncryptedBackup(null);
          setPendingEncryptedFileSize(undefined);
          setPendingPlainImport(decrypted);
        }}
      />

      {(() => {
        const pendingMeta = pendingPlainImport
          ? inspectBackupPayload(pendingPlainImport)
          : null;
        const pendingSize = pendingMeta
          ? formatBytesLabel(pendingMeta.estimatedBytes, banglaNumerals)
          : '';
        return (
          <ConfirmDialog
            open={!!pendingPlainImport}
            lang={lang}
            title={t(lang, 'restoreBackupFileBtn')}
            message={t(lang, 'confirmRestoreBackup')}
            danger={false}
            metadataItems={
              pendingMeta
                ? [
                    {
                      label: t(lang, 'backupDateLabel'),
                      value: formatDateTimeDDMMYYYY(
                        pendingMeta.exportedAt,
                        banglaNumerals
                      ),
                    },
                    ...(pendingSize
                      ? [
                          {
                            label: t(lang, 'backupSizeLabel'),
                            value: pendingSize,
                          },
                        ]
                      : []),
                    {
                      label: t(lang, 'backupVersionLabel'),
                      value: `v${formatNumber(
                        pendingMeta.version,
                        banglaNumerals
                      )}`,
                    },
                    {
                      label: t(lang, 'backupPhotosLabel'),
                      value: pendingMeta.includesPhotos
                        ? t(lang, 'backupPhotosIncludedCount').replace(
                            '{count}',
                            formatNumber(pendingMeta.photoCount, banglaNumerals)
                          )
                        : t(lang, 'backupPhotosExcluded'),
                    },
                    {
                      label: t(lang, 'backupContentsSummaryLabel'),
                      value: formatBackupCountsSummary(
                        pendingMeta.counts,
                        lang,
                        banglaNumerals
                      ),
                    },
                    ...(pendingMeta.hasCustomFieldsSection &&
                    (pendingMeta.customFieldCounts.definitions > 0 ||
                      pendingMeta.customFieldCounts.values > 0)
                      ? [
                          {
                            label: t(lang, 'backupCustomFieldsLabel'),
                            value: t(lang, 'backupCustomFieldsSummary')
                              .replace(
                                '{defs}',
                                formatNumber(
                                  pendingMeta.customFieldCounts.definitions,
                                  banglaNumerals
                                )
                              )
                              .replace(
                                '{vals}',
                                formatNumber(
                                  pendingMeta.customFieldCounts.values,
                                  banglaNumerals
                                )
                              ),
                          },
                        ]
                      : []),
                  ]
                : undefined
            }
            onCancel={() => setPendingPlainImport(null)}
            onConfirm={() => {
              const target = pendingPlainImport;
              setPendingPlainImport(null);
              if (!target) return;
              setSaving(true);
              setErrorMsg('');
              void onImportBackup(target, {
                clearExistingPhotosIfMissing: false,
              })
                .catch((err) => {
                  setErrorMsg(
                    formatBackupValidationError(err, lang, 'restoreFailedError')
                  );
                })
                .finally(() => setSaving(false));
            }}
          />
        );
      })()}
    </div>
  );
};
