import React, { useEffect, useRef, useState } from 'react';
import {
  Building2,
  Check,
  Download,
  Edit3,
  Fingerprint,
  History,
  Lock,
  Moon,
  Plus,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AppSettings,
  DataSnapshot,
  FullBackupPayload,
  Property,
  ThemeMode,
  Unit,
} from '../types/ledger';
import {
  formatDateTimeDDMMYYYY,
  formatNumber,
  t,
} from '../i18n/translations';
import {
  clearPinLockoutState,
  hashPin,
  isBiometricAvailable,
  registerBiometricCredential,
} from '../utils/security';
import { ConfirmDialog } from './ConfirmDialog';
import { GoogleDriveBackupCard } from './GoogleDriveBackupCard';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsViewProps {
  settings: AppSettings;
  properties: Property[];
  allUnits: Unit[];
  snapshots: DataSnapshot[];
  onUpdateSettings: (partial: Partial<AppSettings>) => Promise<void>;
  onSwitchProperty: (propertyId: string) => Promise<void>;
  onAddProperty: (payload: {
    name: string;
    address: string;
    initialUnitsCount: number;
  }) => Promise<void>;
  onUpdateProperty: (property: Property) => Promise<void>;
  onDeleteProperty: (propertyId: string) => Promise<void>;
  onExportBackup: () => Promise<void>;
  onImportBackup: (payload: FullBackupPayload) => Promise<void>;
  onRestoreSnapshot: (snapshot: DataSnapshot) => Promise<void>;
  onLoadSample: () => Promise<void>;
  onResetApp: () => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  properties,
  allUnits,
  snapshots,
  onUpdateSettings,
  onSwitchProperty,
  onAddProperty,
  onUpdateProperty,
  onDeleteProperty,
  onExportBackup,
  onImportBackup,
  onRestoreSnapshot,
  onLoadSample,
  onResetApp,
}) => {
  const lang = settings.language;
  const bn = settings.banglaNumerals;

  const [bioSupported, setBioSupported] = useState(false);
  const [showPinForm, setShowPinForm] = useState(false);
  const [pin1, setPin1] = useState('');
  const [pin2, setPin2] = useState('');
  const [pinMsg, setPinMsg] = useState('');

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
  const [pendingImport, setPendingImport] = useState<FullBackupPayload | null>(
    null
  );
  const [pendingSnapshot, setPendingSnapshot] = useState<DataSnapshot | null>(
    null
  );
  const [confirmLoadSample, setConfirmLoadSample] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    void isBiometricAvailable().then(setBioSupported);
  }, []);

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{4}$/.test(pin1) || pin1 !== pin2) {
      setPinMsg(t(lang, 'pinMismatch'));
      return;
    }
    try {
      const hashed = await hashPin(pin1);
      clearPinLockoutState();
      await onUpdateSettings({ pinHash: hashed, pinLockout: null });
      setPin1('');
      setPin2('');
      setShowPinForm(false);
      setPinMsg(t(lang, 'pinSaved'));
    } catch {
      setPinMsg(t(lang, 'pinCryptoUnsupported'));
    }
  };

  const handleRemovePin = async () => {
    clearPinLockoutState();
    await onUpdateSettings({
      pinHash: null,
      pinLockout: null,
      biometricEnabled: false,
      biometricCredentialId: null,
    });
    setPinMsg('');
  };

  const handleToggleFingerprint = async () => {
    if (settings.biometricEnabled) {
      await onUpdateSettings({
        biometricEnabled: false,
        biometricCredentialId: null,
      });
      return;
    }
    const credId = await registerBiometricCredential();
    if (credId) {
      await onUpdateSettings({
        biometricEnabled: true,
        biometricCredentialId: credId,
      });
    }
  };

  const handleFileChosen = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as FullBackupPayload;
      if (
        !parsed ||
        !Array.isArray(parsed.properties) ||
        !Array.isArray(parsed.units)
      ) {
        setStatusBanner(t(lang, 'invalidBackupFile'));
        return;
      }
      setPendingImport(parsed);
    } catch {
      setStatusBanner(t(lang, 'invalidBackupFile'));
    }
  };

  return (
    <div className="space-y-6">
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

      {/* App Lock & Security */}
      <div className="rounded-2xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-3">
          <Lock className="w-6 h-6 text-[var(--accent-primary)]" aria-hidden="true" />
          <h2 className="text-2xl font-bold">{t(lang, 'securitySection')}</h2>
        </div>

        <p className="text-lg font-bold">
          {settings.pinHash
            ? t(lang, 'pinLockStatusOn')
            : t(lang, 'pinLockStatusOff')}
        </p>

        {pinMsg && (
          <p className="text-lg font-semibold text-[var(--accent-primary)]">
            {pinMsg}
          </p>
        )}

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => {
              setShowPinForm(!showPinForm);
              setPinMsg('');
            }}
            className="min-h-[56px] px-5 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] font-bold text-lg"
          >
            {settings.pinHash ? t(lang, 'changePinBtn') : t(lang, 'setPinBtn')}
          </button>

          {settings.pinHash && (
            <button
              type="button"
              onClick={() => void handleRemovePin()}
              className="min-h-[56px] px-5 rounded-xl border border-[var(--status-unpaid-border)] bg-[var(--status-unpaid-bg)] text-[var(--status-unpaid-text)] font-bold text-lg"
            >
              {t(lang, 'removePinBtn')}
            </button>
          )}
        </div>

        {showPinForm && (
          <form
            onSubmit={(e) => void handleSavePin(e)}
            className="p-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] space-y-4"
          >
            <div>
              <label className="block text-base font-bold mb-1">
                {t(lang, 'enterNewPin')}
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                required
                value={pin1}
                onChange={(e) =>
                  setPin1(e.target.value.replace(/\D/g, '').slice(0, 4))
                }
                className="w-full min-h-[56px] px-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-2xl font-bold tracking-widest tabular-nums"
              />
            </div>
            <div>
              <label className="block text-base font-bold mb-1">
                {t(lang, 'confirmNewPin')}
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                required
                value={pin2}
                onChange={(e) =>
                  setPin2(e.target.value.replace(/\D/g, '').slice(0, 4))
                }
                className="w-full min-h-[56px] px-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-2xl font-bold tracking-widest tabular-nums"
              />
            </div>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => setShowPinForm(false)}
                className="min-h-[56px] px-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-bold text-lg"
              >
                {t(lang, 'cancel')}
              </button>
              <button
                type="submit"
                className="min-h-[56px] px-6 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] font-bold text-lg"
              >
                {t(lang, 'save')}
              </button>
            </div>
          </form>
        )}

        {settings.pinHash && (
          <div className="space-y-4 pt-3 border-t border-[var(--border-subtle)]">
            {bioSupported ? (
              <button
                type="button"
                onClick={() => void handleToggleFingerprint()}
                className="w-full min-h-[56px] px-5 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] font-bold text-lg flex items-center justify-center gap-2.5"
              >
                <Fingerprint className="w-6 h-6 shrink-0" aria-hidden="true" />
                <span>
                  {settings.biometricEnabled
                    ? t(lang, 'fingerprintDisableBtn')
                    : t(lang, 'fingerprintRegisterBtn')}
                </span>
              </button>
            ) : (
              <p className="text-base text-[var(--text-secondary)]">
                {t(lang, 'fingerprintStatusUnsupported')}
              </p>
            )}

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
        )}

        {/* Privacy Promise */}
        <div className="p-4 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] space-y-1">
          <h3 className="text-lg font-bold flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[var(--accent-primary)]" aria-hidden="true" />
            <span>{t(lang, 'privacyTitle')}</span>
          </h3>
          <p className="text-base text-[var(--text-secondary)] leading-relaxed">
            {t(lang, 'privacyBody')}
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
            onClick={() => {
              void onExportBackup().then(() =>
                setStatusBanner(t(lang, 'backupSavedSuccess'))
              );
            }}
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
              {snapshots.map((snap) => (
                <div
                  key={snap.id}
                  className="p-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <p className="font-bold text-base">{snap.label}</p>
                    <p className="text-sm text-[var(--text-secondary)] tabular-nums">
                      {formatDateTimeDDMMYYYY(snap.createdAt, bn)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPendingSnapshot(snap)}
                    className="min-h-[56px] px-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-bold text-base"
                  >
                    {t(lang, 'restoreThisCopyBtn')}
                  </button>
                </div>
              ))}
            </div>
          )}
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
        onCancel={() => setPendingImport(null)}
        onConfirm={() => {
          if (!pendingImport) return;
          const payload = pendingImport;
          setPendingImport(null);
          void onImportBackup(payload).then(() =>
            setStatusBanner(t(lang, 'backupRestoredSuccess'))
          );
        }}
      />

      <ConfirmDialog
        open={!!pendingSnapshot}
        lang={lang}
        title={t(lang, 'restoreDailyTitle')}
        message={t(lang, 'confirmRestoreBackup')}
        danger={false}
        onCancel={() => setPendingSnapshot(null)}
        onConfirm={() => {
          if (!pendingSnapshot) return;
          const snap = pendingSnapshot;
          setPendingSnapshot(null);
          void onRestoreSnapshot(snap).then(() =>
            setStatusBanner(t(lang, 'backupRestoredSuccess'))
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
    </div>
  );
};
