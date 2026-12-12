import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  ChevronDown,
  Download,
  Home,
  LayoutGrid,
  PieChart,
  Settings as SettingsIcon,
  Undo2,
  WifiOff,
} from 'lucide-react';
import {
  buildBackupPayload,
  commitInitialEncryptionSetup,
  completeBuildingSetupAtomic,
  createSnapshot,
  DEFAULT_PUBLIC_SETTINGS,
  DEFAULT_SETTINGS,
  deleteCustomFieldDefinitionAtomic,
  deleteFromStore,
  deletePropertyCascadeAtomic,
  deleteUnitCascadeAtomic,
  hasUnencryptedOrOrphanProtectedRecords,
  isEncryptionConfigured,
  loadAllAppData,
  loadPublicSettings,
  loadSampleBuildingAtomic,
  loadSettings,
  putInStore,
  putManyInStore,
  requestPersistentStorage,
  resetAllAppData,
  restoreFromBackupPayload,
  restoreUnitCascadeAtomic,
  savePublicSettings,
  saveSettings,
  type AllAppData,
  type BackupRecordCounts,
  type RestoreBackupOptions,
} from './db/indexedDb';
import { validateBackupPayload } from './utils/backupValidation';
import {
  makeUnitFieldDefinitionId,
  makeUnitFieldValueId,
  validateCustomFieldName,
} from './utils/unitCustomFields';
import { buildSampleBuildingData } from './db/sampleData';
import {
  buildPropertyDashboard,
  calculateMonthlyUnitLedger,
  getCurrentMonthKey,
  getPrimaryLeaseForUnitInMonth,
  shiftMonth,
} from './engine/ledgerEngine';
import { useOnlineStatus } from './hooks/usePWA';
import { t } from './i18n/translations';
import type {
  AppSettings,
  DataSnapshot,
  EncryptionMetadata,
  FullBackupPayload,
  GridColumns,
  Language,
  Lease,
  LeaseTermsHistory,
  LockSecretKind,
  MonthlyCharge,
  MonthlyUnitLedger,
  Payment,
  PhotoAsset,
  PinLockoutState,
  Property,
  PublicAppSettings,
  Tenant,
  TermsBreakdown,
  Unit,
  UnitFieldDefinition,
  UnitFieldScope,
  UnitFieldValue,
} from './types/ledger';
import { buildYearlySummaryData } from './utils/reportExporter';
import {
  clearActiveEncryptionKey,
  clearPendingWebAuthnChallenge,
  clearPinLockoutState,
  encryptBackupPayload,
  encryptBackupPayloadWithAppSecret,
  hasActiveEncryptionKey,
  registerWebAuthnUnlock,
  rewrapDekWithNewSecret,
} from './utils/security';
import { LockScreen } from './components/LockScreen';
import { SetupWizard } from './components/SetupWizard';
import { UnitsGrid } from './components/UnitsGrid';
import { AddTenantWizard } from './components/AddTenantWizard';
import {
  UnitDetailView,
  type CloseLeasePayload,
} from './components/UnitDetailView';
import { MonthlyView } from './components/MonthlyView';
import { UnitPaymentView } from './components/UnitPaymentView';
import { DashboardView } from './components/DashboardView';
import { SettingsView } from './components/SettingsView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { PastTenantsModal } from './components/PastTenantsModal';
import { ReceiptPreviewModal } from './components/ReceiptPreviewModal';
import { ReportPrintModal } from './components/ReportPrintModal';
import { BackupCryptoModal } from './components/BackupCryptoModal';
import { ConfirmDialog } from './components/ConfirmDialog';
import { QuickStartupGuideModal } from './components/QuickStartupGuideModal';
import { DetailedUserGuideModal } from './components/DetailedUserGuideModal';
import {
  loadTutorialPreferences,
  markQuickGuideCompleted,
  markQuickGuideSkipped,
  markQuickGuideStep,
  restartDetailedGuideState,
  restartQuickGuideState,
  saveTutorialPreferences,
  setDetailedGuideChapterState,
  shouldAutoLaunchQuickGuide,
  type TutorialPreferencesState,
} from './utils/tutorialStorage';

type MainTab = 'units' | 'monthly' | 'dashboard' | 'settings';

type SubScreen =
  | { type: 'none' }
  | { type: 'add_tenant'; unitId: string }
  | { type: 'edit_tenant'; unitId: string; tenant: Tenant }
  | { type: 'unit_detail'; unitId: string }
  | { type: 'unit_payment'; unitId: string };

interface UndoAction {
  message: string;
  restore: () => Promise<void>;
}

function triggerJsonDownload(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export default function App() {
  const [publicSettings, setPublicSettings] =
    useState<PublicAppSettings | null>(null);
  const [hasOrphanDb, setHasOrphanDb] = useState(false);
  const [bootError, setBootError] = useState('');
  const [confirmOrphanReset, setConfirmOrphanReset] = useState(false);

  const [data, setData] = useState<AllAppData | null>(null);
  const [isLocked, setIsLocked] = useState(false);
  const [activeTab, setActiveTab] = useState<MainTab>('units');
  const [subScreen, setSubScreen] = useState<SubScreen>({ type: 'none' });
  const [selectedMonth, setSelectedMonth] = useState<string>(
    getCurrentMonthKey()
  );
  const [undoToast, setUndoToast] = useState<UndoAction | null>(null);
  const [activePastTenantsUnitId, setActivePastTenantsUnitId] = useState<
    string | null
  >(null);
  const [activeReceipt, setActiveReceipt] = useState<{
    ledger: MonthlyUnitLedger;
    payment: Payment;
  } | null>(null);
  const [activeReportModal, setActiveReportModal] = useState<
    'monthly' | 'yearly' | null
  >(null);
  const [showJsonExportModal, setShowJsonExportModal] = useState(false);
  const [tutorialPrefs, setTutorialPrefs] = useState<TutorialPreferencesState>(
    () => loadTutorialPreferences()
  );
  const [showQuickGuide, setShowQuickGuide] = useState(false);
  const [showDetailedGuide, setShowDetailedGuide] = useState(false);
  const quickGuideAutoTriggeredRef = useRef(false);
  const backgroundTimestampRef = useRef<number | null>(null);
  const [isMobileKeyboardOpen, setIsMobileKeyboardOpen] = useState(false);
  const isOnline = useOnlineStatus();

  const reloadData = useCallback(async () => {
    const loaded = await loadAllAppData();
    setData(loaded);
    setPublicSettings({
      id: loaded.settings.id,
      language: loaded.settings.language,
      banglaNumerals: loaded.settings.banglaNumerals,
      themeMode: loaded.settings.themeMode,
      highContrast: loaded.settings.highContrast,
      autoLockMinutes: loaded.settings.autoLockMinutes,
      pinHash: loaded.settings.pinHash,
      pinLockout: loaded.settings.pinLockout,
      encryptionMeta: loaded.settings.encryptionMeta,
      webauthnMeta: loaded.settings.webauthnMeta ?? null,
    });
    return loaded;
  }, []);

  const lockApplication = useCallback(() => {
    clearActiveEncryptionKey();
    clearPendingWebAuthnChallenge();
    setData(null);
    setSubScreen({ type: 'none' });
    setActivePastTenantsUnitId(null);
    setActiveReceipt(null);
    setActiveReportModal(null);
    setUndoToast(null);
    setShowJsonExportModal(false);
    setShowQuickGuide(false);
    setShowDetailedGuide(false);
    quickGuideAutoTriggeredRef.current = false;
    setIsLocked(true);
  }, []);

  const initializeBoot = useCallback(async () => {
    setBootError('');
    try {
      await requestPersistentStorage();
      const [pub, orphan] = await Promise.all([
        loadPublicSettings(),
        hasUnencryptedOrOrphanProtectedRecords(),
      ]);
      setPublicSettings(pub);
      setHasOrphanDb(orphan);

      if (orphan || !isEncryptionConfigured(pub)) {
        clearActiveEncryptionKey();
        setData(null);
        setIsLocked(false);
        return;
      }

      if (!hasActiveEncryptionKey()) {
        setData(null);
        setIsLocked(true);
        return;
      }

      const loaded = await reloadData();
      setIsLocked(false);
      if (loaded.settings.setupCompleted && loaded.properties.length > 0) {
        const label =
          loaded.settings.language === 'bn'
            ? 'দৈনিক স্বয়ংক্রিয় ব্যাকআপ'
            : 'Daily automatic copy';
        await createSnapshot('daily', label);
        await reloadData();
      }
    } catch {
      clearActiveEncryptionKey();
      setData(null);
      setBootError('Could not access encrypted device storage.');
    }
  }, [reloadData]);

  // Initial boot
  useEffect(() => {
    void initializeBoot();
  }, [initializeBoot]);

  // Apply Light / Dark / System & High-Contrast classes on <html>
  const effectiveThemeMode =
    data?.settings.themeMode || publicSettings?.themeMode || 'light';
  const effectiveHighContrast =
    data?.settings.highContrast ?? publicSettings?.highContrast ?? false;

  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia('(prefers-color-scheme: dark)');

    const applyTheme = () => {
      const isDark =
        effectiveThemeMode === 'dark' ||
        (effectiveThemeMode === 'system' && media.matches);
      if (isDark) {
        root.classList.add('dark');
      } else {
        root.classList.remove('dark');
      }

      if (effectiveHighContrast) {
        root.classList.add('high-contrast');
      } else {
        root.classList.remove('high-contrast');
      }

      const metaTheme = document.querySelector('meta[name="theme-color"]');
      if (metaTheme) {
        metaTheme.setAttribute('content', isDark ? '#141210' : '#065F46');
      }
    };

    applyTheme();
    media.addEventListener('change', applyTheme);
    return () => media.removeEventListener('change', applyTheme);
  }, [effectiveThemeMode, effectiveHighContrast]);

  // Auto-lock when background timeout expires (both in background timer and upon return)
  useEffect(() => {
    let backgroundLockTimer: number | null = null;
    const clearBgTimer = () => {
      if (backgroundLockTimer !== null) {
        window.clearTimeout(backgroundLockTimer);
        backgroundLockTimer = null;
      }
    };

    const onVisibility = () => {
      if (!publicSettings || !isEncryptionConfigured(publicSettings)) return;
      const autoLockMins = publicSettings.autoLockMinutes;
      if (autoLockMins < 0) return;

      if (document.visibilityState === 'hidden') {
        backgroundTimestampRef.current = Date.now();
        clearBgTimer();
        if (autoLockMins > 0) {
          backgroundLockTimer = window.setTimeout(() => {
            backgroundTimestampRef.current = null;
            lockApplication();
          }, autoLockMins * 60 * 1000);
        }
      } else if (document.visibilityState === 'visible') {
        clearBgTimer();
        if (backgroundTimestampRef.current !== null) {
          const elapsedMs = Date.now() - backgroundTimestampRef.current;
          if (elapsedMs >= autoLockMins * 60 * 1000) {
            lockApplication();
          }
          backgroundTimestampRef.current = null;
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearBgTimer();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [publicSettings, lockApplication]);

  // Hide mobile bottom navigation bar only when virtual keyboard is open (text input focused)
  useEffect(() => {
    const isTextInputElement = (el: Element | null): boolean => {
      if (!el) return false;
      const tag = el.tagName;
      if (tag === 'TEXTAREA') return true;
      if (tag === 'INPUT') {
        const type = ((el as HTMLInputElement).type || 'text').toLowerCase();
        return ![
          'checkbox',
          'radio',
          'file',
          'button',
          'submit',
          'reset',
          'range',
          'color',
        ].includes(type);
      }
      return false;
    };

    const getViewportHeight = () =>
      window.visualViewport ? window.visualViewport.height : window.innerHeight;

    let lastWidth = window.innerWidth;
    let prevHeight = getViewportHeight();
    let blurTimer: number | null = null;

    const onFocusIn = (e: FocusEvent) => {
      if (blurTimer !== null) {
        window.clearTimeout(blurTimer);
        blurTimer = null;
      }
      if (isTextInputElement(e.target as Element | null)) {
        prevHeight = getViewportHeight();
        setIsMobileKeyboardOpen(true);
      }
    };

    const onFocusOut = () => {
      if (blurTimer !== null) {
        window.clearTimeout(blurTimer);
      }
      blurTimer = window.setTimeout(() => {
        if (!isTextInputElement(document.activeElement)) {
          setIsMobileKeyboardOpen(false);
        }
      }, 120);
    };

    const onViewportResize = () => {
      const currentWidth = window.innerWidth;
      const currentHeight = getViewportHeight();

      if (Math.abs(currentWidth - lastWidth) > 40) {
        lastWidth = currentWidth;
        prevHeight = currentHeight;
        setIsMobileKeyboardOpen(isTextInputElement(document.activeElement));
        return;
      }

      if (currentHeight - prevHeight > 160) {
        setIsMobileKeyboardOpen(false);
      }

      prevHeight = currentHeight;
    };

    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    window.addEventListener('resize', onViewportResize);
    window.visualViewport?.addEventListener('resize', onViewportResize);

    return () => {
      if (blurTimer !== null) window.clearTimeout(blurTimer);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      window.removeEventListener('resize', onViewportResize);
      window.visualViewport?.removeEventListener('resize', onViewportResize);
    };
  }, []);

  // Safe public-only preference change before encryption is initialized
  const handleSetupLanguageChange = async (
    language: Language,
    banglaNumerals: boolean
  ) => {
    const latestPub = await loadPublicSettings();
    const nextPub: PublicAppSettings = {
      ...latestPub,
      language,
      banglaNumerals,
    };
    await savePublicSettings(nextPub);
    setPublicSettings(nextPub);
    if (hasActiveEncryptionKey() && isEncryptionConfigured(nextPub)) {
      const latestFull = await loadSettings();
      await saveSettings({ ...latestFull, language, banglaNumerals });
      await reloadData();
    }
  };

  // Initial encryption setup commitment (atomic public settings + protectedMeta)
  const handleEncryptionInitialized = async (crypto: {
    pinHash: string;
    encryptionMeta: EncryptionMetadata;
  }) => {
    const latestPub = await loadPublicSettings();
    const nextPub: PublicAppSettings = {
      ...latestPub,
      pinHash: crypto.pinHash,
      encryptionMeta: crypto.encryptionMeta,
      pinLockout: null,
    };
    await commitInitialEncryptionSetup(nextPub);
    setPublicSettings(nextPub);
    setHasOrphanDb(false);
    await reloadData();
  };

  const handleLockoutPersist = async (nextLockout: PinLockoutState) => {
    const latestPub = await loadPublicSettings();
    const nextPub: PublicAppSettings = { ...latestPub, pinLockout: nextLockout };
    await savePublicSettings(nextPub);
    setPublicSettings(nextPub);
  };

  const handleUnlocked = async () => {
    const latestPub = await loadPublicSettings();
    const cleanedPub: PublicAppSettings = { ...latestPub, pinLockout: null };
    await savePublicSettings(cleanedPub);
    setPublicSettings(cleanedPub);
    const loaded = await reloadData();
    setIsLocked(false);
    if (loaded.settings.setupCompleted && loaded.properties.length > 0) {
      const label =
        loaded.settings.language === 'bn'
          ? 'দৈনিক স্বয়ংক্রিয় ব্যাকআপ'
          : 'Daily automatic copy';
      await createSnapshot('daily', label);
      await reloadData();
    }
  };

  // Helper to update unlocked settings safely without stale closure overwrites
  const handleUpdateSettings = async (partial: Partial<AppSettings>) => {
    const latest = await loadSettings();
    const next: AppSettings = { ...latest, ...partial };
    await saveSettings(next);
    await reloadData();
  };

  const handleWebAuthnUnlocked = async (nextSignCount?: number) => {
    const latestPub = await loadPublicSettings();
    const updatedWebAuthn =
      latestPub.webauthnMeta &&
      typeof nextSignCount === 'number' &&
      nextSignCount > latestPub.webauthnMeta.signCount
        ? { ...latestPub.webauthnMeta, signCount: nextSignCount }
        : latestPub.webauthnMeta ?? null;
    const cleanedPub: PublicAppSettings = {
      ...latestPub,
      pinLockout: null,
      webauthnMeta: updatedWebAuthn,
    };
    await savePublicSettings(cleanedPub);
    setPublicSettings(cleanedPub);
    const loaded = await reloadData();
    setIsLocked(false);
    if (loaded.settings.setupCompleted && loaded.properties.length > 0) {
      const label =
        loaded.settings.language === 'bn'
          ? 'দৈনিক স্বয়ংক্রিয় ব্যাকআপ'
          : 'Daily automatic copy';
      await createSnapshot('daily', label);
      await reloadData();
    }
  };

  const handleEnableWebAuthnUnlock = async (currentSecret: string) => {
    const latestPub = await loadPublicSettings();
    const webauthnMeta = await registerWebAuthnUnlock({
      currentSecret,
      storedPinHash: latestPub.pinHash,
      currentMeta: latestPub.encryptionMeta,
    });
    await handleUpdateSettings({ webauthnMeta });
  };

  const handleDisableWebAuthnUnlock = async () => {
    await handleUpdateSettings({ webauthnMeta: null });
  };

  // Re-wrap DEK when changing PIN or passphrase in Settings
  const handleUpdateLockSecret = async (params: {
    currentSecret: string;
    newSecret: string;
    newKind: LockSecretKind;
  }) => {
    const latestPub = await loadPublicSettings();
    const { pinHash, encryptionMeta } = await rewrapDekWithNewSecret({
      currentSecret: params.currentSecret,
      newSecret: params.newSecret,
      newKind: params.newKind,
      storedPinHash: latestPub.pinHash,
      currentMeta: latestPub.encryptionMeta,
    });
    clearPinLockoutState();
    await handleUpdateSettings({
      pinHash,
      encryptionMeta,
      pinLockout: null,
    });
  };

  // Setup Wizard Completion (atomic encrypted write)
  const handleCompleteSetup = async (payload: {
    propertyName: string;
    propertyAddress: string;
    unitNames: string[];
  }) => {
    const now = new Date().toISOString();
    const property: Property = {
      id: `prop_${Date.now()}`,
      name: payload.propertyName,
      address: payload.propertyAddress,
      createdAt: now,
    };
    const units: Unit[] = payload.unitNames.map((name, idx) => ({
      id: `unit_${Date.now()}_${idx}`,
      propertyId: property.id,
      name,
      sortOrder: idx,
      isHidden: false,
    }));

    const currentSettings = await loadSettings();
    await completeBuildingSetupAtomic({
      property,
      units,
      nextSettings: {
        ...currentSettings,
        setupCompleted: true,
        activePropertyId: property.id,
        firstDataCreatedAt: currentSettings.firstDataCreatedAt || now,
      },
    });
    await createSnapshot(
      'daily',
      currentSettings.language === 'bn'
        ? 'দৈনিক স্বয়ংক্রিয় ব্যাকআপ'
        : 'Daily automatic copy'
    );
    await reloadData();
  };

  // Load Sample Building (atomic encrypted write)
  const handleLoadSample = async () => {
    if (data && data.properties.length > 0) {
      await createSnapshot(
        'pre_action',
        data.settings.language === 'bn'
          ? 'নমুনা বাড়ি চালুর আগের কপি'
          : 'Before loading sample building'
      );
    }

    const sample = buildSampleBuildingData();
    const currentSettings = await loadSettings().catch(() => ({
      ...DEFAULT_SETTINGS,
      ...(publicSettings || {}),
    }));

    await loadSampleBuildingAtomic({
      property: sample.property,
      units: sample.units,
      tenants: sample.tenants,
      leases: sample.leases,
      termsHistory: sample.termsHistory,
      payments: sample.payments,
      nextSettings: {
        ...currentSettings,
        setupCompleted: true,
        activePropertyId: sample.property.id,
        firstDataCreatedAt:
          currentSettings.firstDataCreatedAt || new Date().toISOString(),
      },
    });
    setSubScreen({ type: 'none' });
    setActiveTab('units');
    setSelectedMonth(getCurrentMonthKey());
    await reloadData();
  };

  // Encrypted JSON Backup Export (default)
  const handleExportEncryptedJson = async (
    backupSecret: string,
    usedAppSecret?: boolean,
    includePhotos = true
  ) => {
    const payload = await buildBackupPayload({ includePhotos });
    const activePinHash = data?.settings.pinHash || publicSettings?.pinHash;
    const activeSecretKind =
      data?.settings.encryptionMeta?.secretKind ||
      publicSettings?.encryptionMeta?.secretKind;
    const envelope =
      usedAppSecret && activePinHash
        ? await encryptBackupPayloadWithAppSecret({
            payload,
            appSecret: backupSecret,
            storedPinHash: activePinHash,
            secretKind: activeSecretKind,
          })
        : await encryptBackupPayload(payload, backupSecret);
    const dateStr = new Date().toISOString().slice(0, 10);
    const photoSuffix = includePhotos ? '' : '-no-photos';
    triggerJsonDownload(
      `amar-bari-encrypted-backup-${dateStr}${photoSuffix}.json`,
      JSON.stringify(envelope, null, 2)
    );
    setShowJsonExportModal(false);
    await handleUpdateSettings({ lastExportAt: new Date().toISOString() });
  };

  // Explicit opt-in Unencrypted JSON Backup Export (after prominent warning dialog)
  const handleExportUnencryptedJson = async (includePhotos = true) => {
    const payload = await buildBackupPayload({ includePhotos });
    const dateStr = new Date().toISOString().slice(0, 10);
    const photoSuffix = includePhotos ? '' : '-no-photos';
    triggerJsonDownload(
      `amar-bari-backup-UNENCRYPTED-${dateStr}${photoSuffix}.json`,
      JSON.stringify(payload, null, 2)
    );
    setShowJsonExportModal(false);
    await handleUpdateSettings({ lastExportAt: new Date().toISOString() });
  };

  const handleImportBackup = async (
    payload: FullBackupPayload,
    options?: RestoreBackupOptions
  ) => {
    const validated = validateBackupPayload(payload);
    await createSnapshot(
      'pre_action',
      data?.settings.language === 'bn'
        ? 'ব্যাকআপ ফাইল পুনরুদ্ধারের আগের কপি'
        : 'Before restoring backup file'
    );
    await restoreFromBackupPayload(validated, true, options);
    setSubScreen({ type: 'none' });
    await reloadData();
  };

  const handleImportBackupFromSetup = async (
    payload: FullBackupPayload,
    options?: RestoreBackupOptions
  ) => {
    const validated = validateBackupPayload(payload);
    await restoreFromBackupPayload(validated, true, options);
    setSubScreen({ type: 'none' });
    setActiveTab('units');
    setSelectedMonth(getCurrentMonthKey());
    await reloadData();
  };

  const handleRestoreSnapshot = async (
    snapshot: DataSnapshot,
    options?: RestoreBackupOptions
  ) => {
    const validated = validateBackupPayload(snapshot.payload);
    await createSnapshot(
      'pre_action',
      data?.settings.language === 'bn'
        ? 'আগের কপি ফেরানোর আগের অবস্থা'
        : 'Before restoring previous day copy'
    );
    await restoreFromBackupPayload(validated, true, options);
    setSubScreen({ type: 'none' });
    await reloadData();
  };

  const handleResetApp = async () => {
    await resetAllAppData();
    setData(null);
    setSubScreen({ type: 'none' });
    setActivePastTenantsUnitId(null);
    setActiveReceipt(null);
    setActiveReportModal(null);
    setUndoToast(null);
    setShowJsonExportModal(false);
    setShowQuickGuide(false);
    setShowDetailedGuide(false);
    quickGuideAutoTriggeredRef.current = false;
    setActiveTab('units');
    setHasOrphanDb(false);
    setIsLocked(false);
    const pub = await loadPublicSettings();
    setPublicSettings(pub);
  };

  // Active Property & Derived Data
  const activeProperty = useMemo(() => {
    if (!data || data.properties.length === 0) return null;
    return (
      data.properties.find((p) => p.id === data.settings.activePropertyId) ||
      data.properties[0]
    );
  }, [data]);

  // Auto-launch Quick Startup Guide once after initial setup (or resume if interrupted midway)
  useEffect(() => {
    if (
      bootError ||
      hasOrphanDb ||
      isLocked ||
      !publicSettings ||
      !isEncryptionConfigured(publicSettings) ||
      !data?.settings.setupCompleted ||
      !activeProperty
    ) {
      return;
    }
    if (quickGuideAutoTriggeredRef.current) return;
    quickGuideAutoTriggeredRef.current = true;

    const latest = loadTutorialPreferences();
    if (shouldAutoLaunchQuickGuide(latest)) {
      const next =
        latest.quickGuide.status === 'not_started'
          ? saveTutorialPreferences(markQuickGuideStep(latest, 0, false))
          : latest;
      setTutorialPrefs(next);
      setShowQuickGuide(true);
    }
  }, [
    bootError,
    hasOrphanDb,
    isLocked,
    publicSettings,
    data?.settings.setupCompleted,
    activeProperty,
  ]);

  const handleQuickGuideStepChange = useCallback(
    (step: number, showingCompletion: boolean) => {
      setTutorialPrefs((prev) =>
        saveTutorialPreferences(markQuickGuideStep(prev, step, showingCompletion))
      );
    },
    []
  );

  const handleSkipQuickGuide = useCallback(() => {
    setShowQuickGuide(false);
    setTutorialPrefs((prev) =>
      saveTutorialPreferences(markQuickGuideSkipped(prev))
    );
  }, []);

  const handleFinishQuickGuide = useCallback(() => {
    setShowQuickGuide(false);
    setTutorialPrefs((prev) =>
      saveTutorialPreferences(markQuickGuideCompleted(prev))
    );
  }, []);

  const handlePauseQuickGuideSession = useCallback(() => {
    setShowQuickGuide(false);
  }, []);

  const handleRestartQuickGuide = useCallback(() => {
    setShowDetailedGuide(false);
    setTutorialPrefs((prev) =>
      saveTutorialPreferences(restartQuickGuideState(prev))
    );
    setShowQuickGuide(true);
  }, []);

  const handleOpenDetailedGuide = useCallback(() => {
    setShowDetailedGuide(true);
  }, []);

  const handleOpenDetailedGuideFromQuick = useCallback(() => {
    setShowQuickGuide(false);
    setTutorialPrefs((prev) =>
      saveTutorialPreferences(markQuickGuideCompleted(prev))
    );
    setShowDetailedGuide(true);
  }, []);

  const handleSelectDetailedChapter = useCallback((chapterIndex: number) => {
    setTutorialPrefs((prev) =>
      saveTutorialPreferences(setDetailedGuideChapterState(prev, chapterIndex))
    );
  }, []);

  const handleRestartDetailedGuide = useCallback(() => {
    setTutorialPrefs((prev) =>
      saveTutorialPreferences(restartDetailedGuideState(prev))
    );
  }, []);

  const propertyUnits = useMemo(() => {
    if (!data || !activeProperty) return [];
    return data.units
      .filter((u) => u.propertyId === activeProperty.id)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }, [data, activeProperty]);

  const unitsWithHistory = useMemo(() => {
    const set = new Set<string>();
    if (!data) return set;
    for (const p of data.payments) set.add(p.unitId);
    for (const l of data.leases) set.add(l.unitId);
    return set;
  }, [data]);

  const photosById = useMemo(() => {
    const map = new Map<string, PhotoAsset>();
    if (!data) return map;
    for (const ph of data.photos) map.set(ph.id, ph);
    return map;
  }, [data]);

  const photoStats = useMemo(() => {
    if (!data) return { count: 0, bytes: 0 };
    let bytes = 0;
    for (const ph of data.photos) {
      bytes +=
        typeof ph.sizeBytes === 'number' && Number.isFinite(ph.sizeBytes)
          ? ph.sizeBytes
          : ph.dataUrl?.length || 0;
    }
    return { count: data.photos.length, bytes };
  }, [data]);

  const deviceCounts = useMemo<BackupRecordCounts>(() => {
    if (!data) {
      return {
        properties: 0,
        units: 0,
        tenants: 0,
        leases: 0,
        termsHistory: 0,
        monthlyCharges: 0,
        payments: 0,
        photos: 0,
      };
    }
    return {
      properties: data.properties.length,
      units: data.units.length,
      tenants: data.tenants.length,
      leases: data.leases.length,
      termsHistory: data.termsHistory.length,
      monthlyCharges: data.monthlyCharges.length,
      payments: data.payments.length,
      photos: data.photos.length,
    };
  }, [data]);

  const tenantsById = useMemo(() => {
    const map = new Map<string, Tenant>();
    if (!data) return map;
    for (const tn of data.tenants) map.set(tn.id, tn);
    return map;
  }, [data]);

  const pastLeaseCountByUnitId = useMemo(() => {
    const map = new Map<string, number>();
    if (!data) return map;
    for (const l of data.leases) {
      if (l.status === 'closed') {
        map.set(l.unitId, (map.get(l.unitId) || 0) + 1);
      }
    }
    return map;
  }, [data]);

  // Ledgers for selectedMonth
  const currentMonthKey = getCurrentMonthKey();

  const selectedMonthLedgersByUnit = useMemo(() => {
    const map = new Map<string, MonthlyUnitLedger>();
    if (!data || !activeProperty) return map;
    for (const unit of propertyUnits) {
      const lease = getPrimaryLeaseForUnitInMonth(
        unit.id,
        selectedMonth,
        data.leases
      );
      if (!lease) continue;
      const tenant = data.tenants.find((tn) => tn.id === lease.tenantId);
      if (!tenant) continue;
      map.set(
        unit.id,
        calculateMonthlyUnitLedger({
          unit,
          lease,
          tenant,
          targetMonth: selectedMonth,
          termsHistory: data.termsHistory,
          monthlyCharges: data.monthlyCharges,
          payments: data.payments,
        })
      );
    }
    return map;
  }, [data, activeProperty, propertyUnits, selectedMonth]);

  const selectedMonthLedgers = useMemo(() => {
    if (!data || !activeProperty) return [];
    const list: MonthlyUnitLedger[] = [];
    for (const unit of propertyUnits) {
      if (unit.isHidden) continue;
      const ledger = selectedMonthLedgersByUnit.get(unit.id);
      if (ledger) {
        list.push(ledger);
      }
    }
    return list;
  }, [data, activeProperty, propertyUnits, selectedMonthLedgersByUnit]);

  const dashboardSummary = useMemo(() => {
    if (!data || !activeProperty) return null;
    return buildPropertyDashboard({
      propertyId: activeProperty.id,
      month: selectedMonth,
      units: data.units,
      leases: data.leases,
      tenants: data.tenants,
      termsHistory: data.termsHistory,
      monthlyCharges: data.monthlyCharges,
      payments: data.payments,
    });
  }, [data, activeProperty, selectedMonth]);

  // Weekly Backup Reminder Check
  const showWeeklyBackupReminder = useMemo(() => {
    if (!data || !data.settings.setupCompleted) return false;
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    const exportTs = data.settings.lastExportAt
      ? new Date(data.settings.lastExportAt).getTime()
      : 0;
    const driveTs = data.settings.lastDriveBackupAt
      ? new Date(data.settings.lastDriveBackupAt).getTime()
      : 0;
    const latestBackupMs = Math.max(exportTs, driveTs);
    if (latestBackupMs > 0) {
      return Date.now() - latestBackupMs > sevenDaysMs;
    }
    if (data.settings.firstDataCreatedAt) {
      return (
        Date.now() - new Date(data.settings.firstDataCreatedAt).getTime() >
        sevenDaysMs
      );
    }
    return false;
  }, [data]);

  // Property (Multi-Building) Handlers
  const handleSwitchProperty = async (propertyId: string) => {
    setSubScreen({ type: 'none' });
    setActivePastTenantsUnitId(null);
    setActiveReceipt(null);
    setActiveReportModal(null);
    await handleUpdateSettings({ activePropertyId: propertyId });
  };

  const handleAddProperty = async (payload: {
    name: string;
    address: string;
    initialUnitsCount: number;
  }) => {
    if (!data) return;
    const now = new Date().toISOString();
    const stamp = Date.now();
    const newProperty: Property = {
      id: `prop_${stamp}`,
      name: payload.name,
      address: payload.address,
      createdAt: now,
    };
    const newUnits: Unit[] = [];
    for (let i = 0; i < payload.initialUnitsCount; i++) {
      newUnits.push({
        id: `unit_${stamp}_${i}`,
        propertyId: newProperty.id,
        name: `U${i + 1}`,
        sortOrder: i,
        isHidden: false,
      });
    }
    await putInStore('properties', newProperty);
    if (newUnits.length > 0) {
      await putManyInStore('units', newUnits);
    }
    setSubScreen({ type: 'none' });
    await saveSettings({
      ...data.settings,
      activePropertyId: newProperty.id,
    });
    await reloadData();
  };

  const handleUpdateProperty = async (property: Property) => {
    await putInStore('properties', property);
    await reloadData();
  };

  const handleDeleteProperty = async (propertyId: string) => {
    if (!data || data.properties.length <= 1) return;
    const target = data.properties.find((p) => p.id === propertyId);
    if (!target) return;

    await createSnapshot(
      'pre_action',
      `${data.settings.language === 'bn' ? 'বাড়ি মুছে ফেলার আগে' : 'Before removing building'} (${target.name})`
    );

    const unitIds = data.units
      .filter((u) => u.propertyId === propertyId)
      .map((u) => u.id);
    const unitIdSet = new Set(unitIds);
    const deletedLeases = data.leases.filter((l) => unitIdSet.has(l.unitId));
    const leaseIds = deletedLeases.map((l) => l.id);
    const leaseIdSet = new Set(leaseIds);
    const candidateTenantIds = new Set(deletedLeases.map((l) => l.tenantId));
    const remainingTenantIds = new Set(
      data.leases
        .filter((l) => !leaseIdSet.has(l.id))
        .map((l) => l.tenantId)
    );

    const termsHistoryIds = data.termsHistory
      .filter((th) => leaseIdSet.has(th.leaseId))
      .map((th) => th.id);
    const monthlyChargeIds = data.monthlyCharges
      .filter((mc) => leaseIdSet.has(mc.leaseId))
      .map((mc) => mc.id);
    const paymentIds = data.payments
      .filter((pay) => pay.propertyId === propertyId || unitIdSet.has(pay.unitId))
      .map((pay) => pay.id);
    const orphanTenantIds = Array.from(candidateTenantIds).filter(
      (tId) => !remainingTenantIds.has(tId)
    );
    const unitFieldDefinitionIds = data.unitFieldDefinitions
      .filter((d) => d.scope === 'unit' && d.unitId && unitIdSet.has(d.unitId))
      .map((d) => d.id);
    const unitFieldValueIds = data.unitFieldValues
      .filter((v) => unitIdSet.has(v.unitId))
      .map((v) => v.id);

    const remainingProps = data.properties.filter((p) => p.id !== propertyId);
    const nextActiveId =
      data.settings.activePropertyId === propertyId && remainingProps[0]
        ? remainingProps[0].id
        : data.settings.activePropertyId;

    await deletePropertyCascadeAtomic({
      propertyId,
      unitIds,
      leaseIds,
      termsHistoryIds,
      monthlyChargeIds,
      paymentIds,
      orphanTenantIds,
      unitFieldDefinitionIds,
      unitFieldValueIds,
      nextSettings: {
        ...data.settings,
        activePropertyId: nextActiveId,
      },
    });
    setSubScreen({ type: 'none' });
    await reloadData();
  };

  // Unit & Tenant Handlers
  const handleAddUnit = async (name: string) => {
    if (!activeProperty) return;
    const maxSort = propertyUnits.reduce(
      (max, u) => Math.max(max, u.sortOrder),
      -1
    );
    const unit: Unit = {
      id: `unit_${Date.now()}`,
      propertyId: activeProperty.id,
      name,
      sortOrder: maxSort + 1,
      isHidden: false,
    };
    await putInStore('units', unit);
    await reloadData();
  };

  const handleRenameUnit = async (unitId: string, newName: string) => {
    const existing = data?.units.find((u) => u.id === unitId);
    if (!existing) return;
    await putInStore('units', { ...existing, name: newName });
    await reloadData();
  };

  const handleDeleteUnit = async (unitId: string) => {
    const existing = data?.units.find((u) => u.id === unitId);
    if (!existing || !data) return;
    await createSnapshot(
      'pre_action',
      `${data.settings.language === 'bn' ? 'ইউনিট মোছার আগে' : 'Before removing unit'} ${existing.name}`
    );
    const deletedFieldDefs = data.unitFieldDefinitions.filter(
      (d) => d.scope === 'unit' && d.unitId === unitId
    );
    const deletedFieldVals = data.unitFieldValues.filter(
      (v) => v.unitId === unitId
    );
    await deleteUnitCascadeAtomic({
      unitId,
      unitFieldDefinitionIds: deletedFieldDefs.map((d) => d.id),
      unitFieldValueIds: deletedFieldVals.map((v) => v.id),
    });
    await reloadData();
    setUndoToast({
      message: `${existing.name} — ${t(data.settings.language, 'deletedNotice')}`,
      restore: async () => {
        await restoreUnitCascadeAtomic({
          unit: existing,
          unitFieldDefinitions: deletedFieldDefs,
          unitFieldValues: deletedFieldVals,
        });
        await reloadData();
      },
    });
  };

  const handleToggleHideUnit = async (unitId: string, hidden: boolean) => {
    const existing = data?.units.find((u) => u.id === unitId);
    if (!existing || !data) return;
    await putInStore('units', { ...existing, isHidden: hidden });
    await reloadData();
    if (hidden) {
      setUndoToast({
        message: `${existing.name} — ${t(data.settings.language, 'hideUnitBtn')}`,
        restore: async () => {
          await putInStore('units', { ...existing, isHidden: false });
          await reloadData();
        },
      });
    }
  };

  // Unit Custom Field Handlers
  const handleAddCustomField = async (params: {
    scope: UnitFieldScope;
    unitId?: string;
    name: string;
  }) => {
    const latest = await loadAllAppData();
    const check = validateCustomFieldName({
      scope: params.scope,
      unitId: params.unitId,
      rawName: params.name,
      definitions: latest.unitFieldDefinitions,
    });
    if (!check.ok) {
      throw new Error(check.errorCode);
    }
    const maxSort = latest.unitFieldDefinitions
      .filter((d) =>
        params.scope === 'global'
          ? d.scope === 'global'
          : d.scope === 'unit' && d.unitId === params.unitId
      )
      .reduce((max, d) => Math.max(max, d.sortOrder), -1);
    const now = new Date().toISOString();
    const def: UnitFieldDefinition = {
      id: makeUnitFieldDefinitionId(),
      scope: params.scope,
      ...(params.scope === 'unit' && params.unitId
        ? { unitId: params.unitId }
        : {}),
      name: check.trimmedName,
      sortOrder: maxSort + 1,
      createdAt: now,
      updatedAt: now,
    };
    await putInStore('unitFieldDefinitions', def);
    await reloadData();
  };

  const handleRenameCustomField = async (fieldId: string, newName: string) => {
    const latest = await loadAllAppData();
    const existing = latest.unitFieldDefinitions.find((d) => d.id === fieldId);
    if (!existing) return;
    const check = validateCustomFieldName({
      scope: existing.scope,
      unitId: existing.unitId,
      rawName: newName,
      definitions: latest.unitFieldDefinitions,
      excludeFieldId: fieldId,
    });
    if (!check.ok) {
      throw new Error(check.errorCode);
    }
    await putInStore('unitFieldDefinitions', {
      ...existing,
      name: check.trimmedName,
      updatedAt: new Date().toISOString(),
    });
    await reloadData();
  };

  const handleDeleteCustomField = async (
    fieldId: string,
    verificationSecret?: string
  ) => {
    const latest = await loadAllAppData();
    const valueIds = latest.unitFieldValues
      .filter((v) => v.fieldId === fieldId)
      .map((v) => v.id);
    try {
      await deleteCustomFieldDefinitionAtomic({
        definitionId: fieldId,
        valueIds,
        verificationSecret,
      });
    } finally {
      const freshPub = await loadPublicSettings();
      setPublicSettings(freshPub);
    }
    await reloadData();
  };

  const handleSaveCustomFieldValue = async (
    unitId: string,
    fieldId: string,
    value: string
  ) => {
    const latest = await loadAllAppData();
    const existing = latest.unitFieldValues.find(
      (v) => v.unitId === unitId && v.fieldId === fieldId
    );
    const nextVal: UnitFieldValue = {
      id: existing?.id || makeUnitFieldValueId(unitId, fieldId),
      unitId,
      fieldId,
      value,
      updatedAt: new Date().toISOString(),
    };
    await putInStore('unitFieldValues', nextVal);
    await reloadData();
  };

  const handleSaveNewTenant = async (
    unitId: string,
    payload: {
      tenant: Omit<Tenant, 'id'>;
      startDate: string;
      endDate?: string;
      trackingStartMonth: string;
      openingBalance: number;
      depositAmount: number;
      depositDate?: string;
      terms: TermsBreakdown;
    }
  ) => {
    if (data?.leases.some((l) => l.unitId === unitId && l.status === 'active')) {
      throw new Error(t(data.settings.language, 'duplicateActiveLeaseError'));
    }
    const tenantId = `tenant_${Date.now()}`;
    const leaseId = `lease_${Date.now()}`;
    const tenant: Tenant = { id: tenantId, ...payload.tenant };
    const lease: Lease = {
      id: leaseId,
      unitId,
      tenantId,
      startDate: payload.startDate,
      endDate: payload.endDate,
      trackingStartMonth: payload.trackingStartMonth,
      openingBalance: payload.openingBalance,
      depositAmount: payload.depositAmount,
      depositDate: payload.depositDate,
      depositStatus: 'held',
      status: 'active',
    };
    const terms: LeaseTermsHistory = {
      id: `terms_${Date.now()}`,
      leaseId,
      effectiveFromMonth: payload.trackingStartMonth,
      ...payload.terms,
    };

    await Promise.all([
      putInStore('tenants', tenant),
      putInStore('leases', lease),
      putInStore('termsHistory', terms),
    ]);
    setSubScreen({ type: 'none' });
    await reloadData();
  };

  const handleSaveEditTenant = async (tenant: Tenant, unitId: string) => {
    await putInStore('tenants', tenant);
    setSubScreen({ type: 'unit_detail', unitId });
    await reloadData();
  };

  const handleSaveNewTerms = async (
    leaseId: string,
    effectiveFromMonth: string,
    terms: TermsBreakdown
  ) => {
    if (!data) return;
    const existingSameMonth = data.termsHistory.find(
      (h) =>
        h.leaseId === leaseId && h.effectiveFromMonth === effectiveFromMonth
    );
    const entry: LeaseTermsHistory = {
      id: existingSameMonth?.id || `terms_${Date.now()}`,
      leaseId,
      effectiveFromMonth,
      ...terms,
    };
    await putInStore('termsHistory', entry);
    await reloadData();
  };

  const handleSavePhoto = async (asset: PhotoAsset) => {
    await putInStore('photos', asset);
    await reloadData();
  };

  const handleCloseLease = async (
    lease: Lease,
    unitName: string,
    payload: CloseLeasePayload
  ) => {
    if (!data) return;
    await createSnapshot(
      'pre_action',
      `${data.settings.language === 'bn' ? 'ভাড়া শেষ করার আগে' : 'Before closing lease'} (${unitName})`
    );
    const updatedLease: Lease = {
      ...lease,
      status: 'closed',
      endDate: payload.moveOutDate,
      closedAt: new Date().toISOString(),
      depositStatus: payload.depositStatus,
      depositReturnedAmount: payload.depositReturnedAmount,
      depositReturnDate: payload.depositReturnDate,
      depositNote: payload.depositNote,
    };
    await putInStore('leases', updatedLease);
    setSubScreen({ type: 'none' });
    await reloadData();
  };

  // Payment Handlers
  const handleAddPayment = async (payload: {
    leaseId: string;
    unitId: string;
    propertyId: string;
    month: string;
    amount: number;
    date: string;
    note?: string;
    receiptPhotoIds?: string[];
  }) => {
    const now = new Date().toISOString();
    const payment: Payment = {
      id: `pay_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      ...payload,
      createdAt: now,
      updatedAt: now,
    };
    await putInStore('payments', payment);
    await reloadData();
  };

  const handleUpdatePayment = async (payment: Payment) => {
    await putInStore('payments', payment);
    await reloadData();
  };

  const handleDeletePayment = async (payment: Payment) => {
    if (!data) return;
    await createSnapshot(
      'pre_action',
      data.settings.language === 'bn'
        ? 'জমা মুছে ফেলার আগের কপি'
        : 'Before deleting payment'
    );
    await deleteFromStore('payments', payment.id);
    await reloadData();
    setUndoToast({
      message: t(data.settings.language, 'deletedNotice'),
      restore: async () => {
        await putInStore('payments', payment);
        await reloadData();
      },
    });
  };

  const handleSaveMonthlyAdjustment = async (
    leaseId: string,
    month: string,
    terms: TermsBreakdown,
    note?: string
  ) => {
    if (!data) return;
    const existing = data.monthlyCharges.find(
      (c) => c.leaseId === leaseId && c.month === month
    );
    const entry: MonthlyCharge = {
      id: existing?.id || `mcharge_${leaseId}_${month}`,
      leaseId,
      month,
      ...terms,
      adjustmentNote: note,
    };
    await putInStore('monthlyCharges', entry);
    await reloadData();
  };

  const handleResetMonthlyAdjustment = async (
    leaseId: string,
    month: string
  ) => {
    if (!data) return;
    const existing = data.monthlyCharges.find(
      (c) => c.leaseId === leaseId && c.month === month
    );
    if (existing) {
      await deleteFromStore('monthlyCharges', existing.id);
      await reloadData();
    }
  };

  const bootLang: Language = publicSettings?.language || 'en';
  const bootBn: boolean = publicSettings?.banglaNumerals || false;

  // Boot / Fatal Error State (fail-closed)
  if (bootError || hasOrphanDb) {
    return (
      <>
        <div className="min-h-screen flex items-center justify-center bg-[var(--bg-canvas)] text-[var(--text-primary)] p-5">
          <div className="w-full max-w-md rounded-2xl border-2 border-[var(--status-unpaid-border)] bg-[var(--bg-surface)] p-6 space-y-5 shadow-sm">
            <div className="flex items-start gap-3">
              <AlertTriangle
                className="w-7 h-7 text-[var(--status-unpaid-text)] shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div className="space-y-2">
                <h1 className="text-2xl font-bold">
                  {t(bootLang, 'incompleteDbTitle')}
                </h1>
                <p className="text-base text-[var(--text-secondary)] leading-relaxed">
                  {bootError || t(bootLang, 'incompleteDbBody')}
                </p>
              </div>
            </div>
            <div className="flex flex-col gap-3">
              <button
                type="button"
                onClick={() => void initializeBoot()}
                className="w-full min-h-[56px] rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] font-bold text-lg"
              >
                {t(bootLang, 'retryBtn')}
              </button>
              <button
                type="button"
                onClick={() => setConfirmOrphanReset(true)}
                className="w-full min-h-[56px] rounded-xl border border-[var(--status-unpaid-border)] bg-[var(--status-unpaid-bg)] text-[var(--status-unpaid-text)] font-bold text-lg"
              >
                {t(bootLang, 'eraseAndStartFreshBtn')}
              </button>
            </div>
          </div>
        </div>
        <ConfirmDialog
          open={confirmOrphanReset}
          lang={bootLang}
          title={t(bootLang, 'resetAppBtn')}
          message={t(bootLang, 'confirmResetApp')}
          onCancel={() => setConfirmOrphanReset(false)}
          onConfirm={() => {
            setConfirmOrphanReset(false);
            void handleResetApp();
          }}
        />
      </>
    );
  }

  if (!publicSettings) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg-canvas)] text-[var(--text-primary)] p-6 text-center">
        <div className="space-y-2">
          <h1 className="text-2xl font-bold">Amar Bari</h1>
          <p className="text-base text-[var(--text-secondary)]">
            Building Rent &amp; Utility Book
          </p>
        </div>
      </div>
    );
  }

  // Lock Screen (when encryption is configured and DEK is not in memory)
  if (
    isLocked &&
    isEncryptionConfigured(publicSettings) &&
    publicSettings.pinHash &&
    publicSettings.encryptionMeta
  ) {
    return (
      <LockScreen
        lang={bootLang}
        banglaNumerals={bootBn}
        pinHash={publicSettings.pinHash}
        encryptionMeta={publicSettings.encryptionMeta}
        webauthnMeta={publicSettings.webauthnMeta ?? null}
        initialLockout={publicSettings.pinLockout ?? null}
        onPinLockoutChange={handleLockoutPersist}
        onUnlock={handleUnlocked}
        onWebAuthnSuccess={handleWebAuthnUnlocked}
        onResetApp={handleResetApp}
      />
    );
  }

  // Fresh Setup Step 1 (mandatory PIN/passphrase & encryption initialization)
  if (!isEncryptionConfigured(publicSettings)) {
    return (
      <SetupWizard
        initialLang={bootLang}
        initialBanglaNumerals={bootBn}
        encryptionAlreadyInitialized={false}
        onChangeLanguage={(nextLang, nextBn) =>
          void handleSetupLanguageChange(nextLang, nextBn)
        }
        onEncryptionInitialized={handleEncryptionInitialized}
        onCompleteSetup={handleCompleteSetup}
        onImportBackup={handleImportBackupFromSetup}
        onLoadSample={handleLoadSample}
      />
    );
  }

  // Waiting for unlocked data load
  if (!data) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg-canvas)] text-[var(--text-primary)] p-6 text-center">
        <div className="space-y-2">
          <h1 className="text-2xl font-bold">{t(bootLang, 'appName')}</h1>
          <p className="text-base text-[var(--text-secondary)]">
            {t(bootLang, 'pinVerifying')}
          </p>
        </div>
      </div>
    );
  }

  const lang: Language = data.settings.language;
  const bn = data.settings.banglaNumerals;

  if (!data.settings.setupCompleted || !activeProperty) {
    return (
      <SetupWizard
        initialLang={lang}
        initialBanglaNumerals={bn}
        encryptionAlreadyInitialized={true}
        onChangeLanguage={(nextLang, nextBn) =>
          void handleUpdateSettings({
            language: nextLang,
            banglaNumerals: nextBn,
          })
        }
        onEncryptionInitialized={handleEncryptionInitialized}
        onCompleteSetup={handleCompleteSetup}
        onImportBackup={handleImportBackupFromSetup}
        onLoadSample={handleLoadSample}
      />
    );
  }

  const renderMainContent = () => {
    if (subScreen.type === 'add_tenant') {
      const unit = propertyUnits.find((u) => u.id === subScreen.unitId);
      if (unit) {
        return (
          <AddTenantWizard
            lang={lang}
            banglaNumerals={bn}
            unit={unit}
            photosById={photosById}
            onSavePhoto={handleSavePhoto}
            onCancel={() => setSubScreen({ type: 'none' })}
            onSaveNewTenant={(payload) =>
              handleSaveNewTenant(unit.id, payload)
            }
          />
        );
      }
    }

    if (subScreen.type === 'edit_tenant') {
      const unit = propertyUnits.find((u) => u.id === subScreen.unitId);
      if (unit) {
        return (
          <AddTenantWizard
            lang={lang}
            banglaNumerals={bn}
            unit={unit}
            editingTenant={subScreen.tenant}
            photosById={photosById}
            onSavePhoto={handleSavePhoto}
            onCancel={() =>
              setSubScreen({ type: 'unit_detail', unitId: unit.id })
            }
            onSaveNewTenant={async () => {}}
            onSaveEditTenant={(updated) =>
              handleSaveEditTenant(updated, unit.id)
            }
          />
        );
      }
    }

    if (subScreen.type === 'unit_detail') {
      const ledger = selectedMonthLedgersByUnit.get(subScreen.unitId);
      if (ledger) {
        const leaseTerms = data.termsHistory.filter(
          (h) => h.leaseId === ledger.lease.id
        );
        return (
          <UnitDetailView
            lang={lang}
            banglaNumerals={bn}
            ledger={ledger}
            leaseTermsHistory={leaseTerms}
            photosById={photosById}
            pastLeasesCount={pastLeaseCountByUnitId.get(ledger.unit.id) || 0}
            unitFieldDefinitions={data.unitFieldDefinitions}
            unitFieldValues={data.unitFieldValues}
            secretKind={
              publicSettings?.encryptionMeta?.secretKind ||
              data.settings.encryptionMeta?.secretKind ||
              'pin4'
            }
            pinLockout={
              publicSettings?.pinLockout ?? data.settings.pinLockout ?? null
            }
            onBack={() => setSubScreen({ type: 'none' })}
            onEditTenant={() =>
              setSubScreen({
                type: 'edit_tenant',
                unitId: ledger.unit.id,
                tenant: ledger.tenant,
              })
            }
            onGoToPayment={() => {
              setSubScreen({ type: 'unit_payment', unitId: ledger.unit.id });
            }}
            onOpenPastTenants={() => setActivePastTenantsUnitId(ledger.unit.id)}
            onCloseLease={(payload) =>
              handleCloseLease(ledger.lease, ledger.unit.name, payload)
            }
            onSaveNewTerms={handleSaveNewTerms}
            onAddCustomField={handleAddCustomField}
            onRenameCustomField={handleRenameCustomField}
            onDeleteCustomField={handleDeleteCustomField}
            onSaveCustomFieldValue={handleSaveCustomFieldValue}
          />
        );
      }
    }

    if (subScreen.type === 'unit_payment') {
      const ledger =
        selectedMonthLedgers.find((l) => l.unit.id === subScreen.unitId) ||
        selectedMonthLedgersByUnit.get(subScreen.unitId);
      if (ledger) {
        return (
          <UnitPaymentView
            lang={lang}
            banglaNumerals={bn}
            ledger={ledger}
            photosById={photosById}
            onSavePhoto={handleSavePhoto}
            onOpenReceipt={(payment) => setActiveReceipt({ ledger, payment })}
            onBack={() => setSubScreen({ type: 'none' })}
            onAddPayment={handleAddPayment}
            onUpdatePayment={handleUpdatePayment}
            onDeletePayment={handleDeletePayment}
            onSaveMonthlyAdjustment={handleSaveMonthlyAdjustment}
            onResetMonthlyAdjustment={handleResetMonthlyAdjustment}
            onOpenUnitDetails={() =>
              setSubScreen({ type: 'unit_detail', unitId: ledger.unit.id })
            }
          />
        );
      }
    }

    if (activeTab === 'units') {
      return (
        <UnitsGrid
          lang={lang}
          banglaNumerals={bn}
          month={selectedMonth}
          currentMonthKey={currentMonthKey}
          onChangeMonth={(delta) =>
            setSelectedMonth((prev) => shiftMonth(prev, delta))
          }
          onJumpToCurrentMonth={() => setSelectedMonth(currentMonthKey)}
          units={propertyUnits}
          ledgersByUnitId={selectedMonthLedgersByUnit}
          unitsWithHistory={unitsWithHistory}
          pastLeaseCountByUnitId={pastLeaseCountByUnitId}
          unitFieldDefinitions={data.unitFieldDefinitions}
          unitFieldValues={data.unitFieldValues}
          secretKind={
            publicSettings?.encryptionMeta?.secretKind ||
            data.settings.encryptionMeta?.secretKind ||
            'pin4'
          }
          pinLockout={
            publicSettings?.pinLockout ?? data.settings.pinLockout ?? null
          }
          gridColumns={data.settings.gridColumns}
          onChangeGridColumns={(cols: GridColumns) =>
            void handleUpdateSettings({ gridColumns: cols })
          }
          onSelectOccupiedUnit={(unitId) =>
            setSubScreen({ type: 'unit_detail', unitId })
          }
          onAddTenantToUnit={(unitId) =>
            setSubScreen({ type: 'add_tenant', unitId })
          }
          onOpenPastTenants={(unitId) => setActivePastTenantsUnitId(unitId)}
          onAddUnit={handleAddUnit}
          onRenameUnit={handleRenameUnit}
          onDeleteUnit={handleDeleteUnit}
          onToggleHideUnit={handleToggleHideUnit}
          onAddCustomField={handleAddCustomField}
          onRenameCustomField={handleRenameCustomField}
          onDeleteCustomField={handleDeleteCustomField}
          onSaveCustomFieldValue={handleSaveCustomFieldValue}
        />
      );
    }

    if (activeTab === 'monthly') {
      return (
        <MonthlyView
          lang={lang}
          banglaNumerals={bn}
          month={selectedMonth}
          onSelectMonth={(monthKey) => setSelectedMonth(monthKey)}
          ledgers={selectedMonthLedgers}
          onSelectUnitForPayment={(unitId) =>
            setSubScreen({ type: 'unit_payment', unitId })
          }
        />
      );
    }

    if (activeTab === 'dashboard' && dashboardSummary) {
      return (
        <DashboardView
          lang={lang}
          banglaNumerals={bn}
          property={activeProperty}
          summary={dashboardSummary}
          monthLedgers={selectedMonthLedgers}
          allUnits={data.units}
          allLeases={data.leases}
          allTenants={data.tenants}
          termsHistory={data.termsHistory}
          monthlyCharges={data.monthlyCharges}
          allPayments={data.payments}
          onChangeMonth={(delta) =>
            setSelectedMonth((prev) => shiftMonth(prev, delta))
          }
          onTapUnpaidUnit={(unitId) =>
            setSubScreen({ type: 'unit_payment', unitId })
          }
          onOpenReceipt={(ledger, payment) =>
            setActiveReceipt({ ledger, payment })
          }
          onOpenReportModal={(mode) => setActiveReportModal(mode)}
        />
      );
    }

    return (
      <SettingsView
        settings={data.settings}
        properties={data.properties}
        allUnits={data.units}
        snapshots={data.snapshots}
        photoCount={photoStats.count}
        photosSizeBytes={photoStats.bytes}
        existingCounts={deviceCounts}
        existingUnitFieldDefinitions={data.unitFieldDefinitions}
        existingUnitFieldValues={data.unitFieldValues}
        onUpdateSettings={handleUpdateSettings}
        onUpdateLockSecret={handleUpdateLockSecret}
        onEnableWebAuthnUnlock={handleEnableWebAuthnUnlock}
        onDisableWebAuthnUnlock={handleDisableWebAuthnUnlock}
        onLockNow={lockApplication}
        onSwitchProperty={handleSwitchProperty}
        onAddProperty={handleAddProperty}
        onUpdateProperty={handleUpdateProperty}
        onDeleteProperty={handleDeleteProperty}
        onRequestExportBackup={() => setShowJsonExportModal(true)}
        onImportBackup={handleImportBackup}
        onRestoreSnapshot={handleRestoreSnapshot}
        onLoadSample={handleLoadSample}
        onResetApp={handleResetApp}
        tutorialPrefs={tutorialPrefs}
        onRestartQuickGuide={handleRestartQuickGuide}
        onOpenDetailedGuide={handleOpenDetailedGuide}
      />
    );
  };

  const pastTenantsUnit = activePastTenantsUnitId
    ? propertyUnits.find((u) => u.id === activePastTenantsUnitId) || null
    : null;

  const reportYearlyData =
    activeReportModal === 'yearly'
      ? buildYearlySummaryData({
          propertyId: activeProperty.id,
          year: selectedMonth.slice(0, 4),
          units: data.units,
          leases: data.leases,
          tenants: data.tenants,
          termsHistory: data.termsHistory,
          monthlyCharges: data.monthlyCharges,
          payments: data.payments,
        })
      : undefined;

  return (
    <>
      <div
        className={`app-main-shell min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] md:pb-12 ${
          isMobileKeyboardOpen ? 'pb-6' : 'pb-28'
        }`}
      >
        {/* Top Header */}
        <header className="border-b border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)]">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="w-11 h-11 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
                <Home className="w-6 h-6" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1 max-w-sm">
                {data.properties.length > 1 ? (
                  <div className="relative flex items-center">
                    <select
                      aria-label={t(lang, 'switchBuildingLabel')}
                      value={activeProperty.id}
                      onChange={(e) => void handleSwitchProperty(e.target.value)}
                      className="w-full min-h-[48px] pl-3 pr-9 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] text-lg sm:text-xl font-bold appearance-none truncate cursor-pointer"
                    >
                      {data.properties.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <ChevronDown
                      className="w-5 h-5 pointer-events-none absolute right-2.5 text-[var(--text-secondary)]"
                      aria-hidden="true"
                    />
                  </div>
                ) : (
                  <h1 className="text-xl sm:text-2xl font-bold truncate">
                    {activeProperty.name}
                  </h1>
                )}
              </div>
            </div>

            {/* Desktop Navigation */}
            <nav className="hidden md:flex items-center gap-2">
              {(
                [
                  ['units', t(lang, 'navUnits'), LayoutGrid],
                  ['monthly', t(lang, 'navMonthly'), CalendarDays],
                  ['dashboard', t(lang, 'navDashboard'), PieChart],
                  ['settings', t(lang, 'navSettings'), SettingsIcon],
                ] as const
              ).map(([tabKey, label, Icon]) => {
                const active = activeTab === tabKey && subScreen.type === 'none';
                return (
                  <button
                    key={tabKey}
                    type="button"
                    onClick={() => {
                      setActiveTab(tabKey);
                      setSubScreen({ type: 'none' });
                    }}
                    className={`min-h-[56px] px-4 rounded-xl font-bold text-lg flex items-center gap-2 whitespace-nowrap ${
                      active
                        ? 'bg-[var(--accent-primary)] text-[var(--accent-text)]'
                        : 'bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-subtle)] hc-border'
                    }`}
                  >
                    <Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="hidden sm:block shrink-0">
              <PWAInstallButton lang={lang} />
            </div>
          </div>
        </header>

        {/* Main Content */}
        <main className="max-w-6xl mx-auto px-3 sm:px-6 py-4 sm:py-5 space-y-5">
          {!isOnline && (
            <div className="rounded-xl border border-[var(--status-partly-border)] bg-[var(--status-partly-bg)] text-[var(--status-partly-text)] px-4 py-3 font-bold text-base flex items-center gap-2">
              <WifiOff className="w-5 h-5 shrink-0" aria-hidden="true" />
              <span>{t(lang, 'offlineNote')}</span>
            </div>
          )}

          {/* Weekly Backup Reminder Banner */}
          {showWeeklyBackupReminder && (
            <div className="rounded-2xl border-2 border-[var(--status-partly-border)] bg-[var(--status-partly-bg)] text-[var(--status-partly-text)] p-4 sm:p-5 space-y-3">
              <h2 className="text-xl font-bold">
                {t(lang, 'weeklyBackupReminderTitle')}
              </h2>
              <p className="text-base font-semibold">
                {t(lang, 'weeklyBackupReminderBody')}
              </p>
              <button
                type="button"
                onClick={() => setShowJsonExportModal(true)}
                className="w-full sm:w-auto min-h-[58px] px-6 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] font-bold text-lg flex items-center justify-center gap-2"
              >
                <Download className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span>{t(lang, 'saveBackupFileBtn')}</span>
              </button>
            </div>
          )}

          {renderMainContent()}
        </main>

        {/* Undo Toast */}
        {undoToast && (
          <div className="fixed bottom-24 md:bottom-6 left-4 right-4 z-40 max-w-lg mx-auto rounded-2xl border-2 border-[var(--border-subtle)] bg-[var(--toast-bg)] text-[var(--toast-text)] p-4 shadow-xl flex flex-wrap items-center justify-between gap-3">
            <span className="text-lg font-semibold">{undoToast.message}</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const fn = undoToast.restore;
                  setUndoToast(null);
                  void fn();
                }}
                className="min-h-[48px] px-4 rounded-xl bg-[var(--toast-btn-bg)] text-[var(--toast-btn-text)] font-bold text-base flex items-center gap-1.5"
              >
                <Undo2 className="w-4 h-4" aria-hidden="true" />
                <span>{t(lang, 'undo')}</span>
              </button>
              <button
                type="button"
                onClick={() => setUndoToast(null)}
                className="min-h-[48px] px-3 rounded-xl border border-current/30 font-bold text-base"
              >
                {t(lang, 'close')}
              </button>
            </div>
          </div>
        )}

        {/* Mobile Bottom Navigation */}
        {!isMobileKeyboardOpen && (
          <nav
            aria-label="Primary navigation"
            className="md:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] px-2 py-1.5"
          >
            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  ['units', t(lang, 'navUnits'), LayoutGrid],
                  ['monthly', t(lang, 'navMonthly'), CalendarDays],
                  ['dashboard', t(lang, 'navDashboard'), PieChart],
                  ['settings', t(lang, 'navSettings'), SettingsIcon],
                ] as const
              ).map(([tabKey, label, Icon]) => {
                const active = activeTab === tabKey && subScreen.type === 'none';
                return (
                  <button
                    key={tabKey}
                    type="button"
                    onClick={() => {
                      setActiveTab(tabKey);
                      setSubScreen({ type: 'none' });
                    }}
                    className={`min-h-[58px] rounded-xl flex flex-col items-center justify-center gap-1 px-0.5 font-bold text-[12px] sm:text-sm leading-tight ${
                      active
                        ? 'bg-[var(--accent-primary)] text-[var(--accent-text)]'
                        : 'text-[var(--text-primary)]'
                    }`}
                  >
                    <Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
                    <span className="max-w-full text-center">{label}</span>
                  </button>
                );
              })}
            </div>
          </nav>
        )}
      </div>

      {pastTenantsUnit && (
        <PastTenantsModal
          lang={lang}
          banglaNumerals={bn}
          unit={pastTenantsUnit}
          closedLeases={data.leases.filter(
            (l) => l.unitId === pastTenantsUnit.id && l.status === 'closed'
          )}
          tenantsById={tenantsById}
          payments={data.payments}
          photosById={photosById}
          onClose={() => setActivePastTenantsUnitId(null)}
        />
      )}

      {activeReceipt && (
        <ReceiptPreviewModal
          lang={lang}
          banglaNumerals={bn}
          property={activeProperty}
          ledger={activeReceipt.ledger}
          payment={activeReceipt.payment}
          onClose={() => setActiveReceipt(null)}
        />
      )}

      {activeReportModal && (
        <ReportPrintModal
          lang={lang}
          banglaNumerals={bn}
          mode={activeReportModal}
          property={activeProperty}
          month={selectedMonth}
          year={selectedMonth.slice(0, 4)}
          monthlyLedgers={selectedMonthLedgers}
          yearlyData={reportYearlyData}
          onClose={() => setActiveReportModal(null)}
        />
      )}

      <BackupCryptoModal
        open={showJsonExportModal}
        mode="export"
        target="json"
        lang={lang}
        banglaNumerals={bn}
        storedPinHash={data.settings.pinHash}
        secretKind={data.settings.encryptionMeta?.secretKind}
        photoCount={photoStats.count}
        photosSizeBytes={photoStats.bytes}
        defaultIncludePhotos={true}
        onCancel={() => setShowJsonExportModal(false)}
        onConfirmEncrypt={handleExportEncryptedJson}
        onConfirmUnencryptedJson={handleExportUnencryptedJson}
      />

      <QuickStartupGuideModal
        open={showQuickGuide}
        lang={lang}
        banglaNumerals={bn}
        currentStep={tutorialPrefs.quickGuide.currentStep}
        showingCompletion={tutorialPrefs.quickGuide.showingCompletion}
        onStepChange={handleQuickGuideStepChange}
        onSkip={handleSkipQuickGuide}
        onFinish={handleFinishQuickGuide}
        onPauseSession={handlePauseQuickGuideSession}
        onOpenDetailedGuide={handleOpenDetailedGuideFromQuick}
      />

      <DetailedUserGuideModal
        open={showDetailedGuide}
        lang={lang}
        banglaNumerals={bn}
        currentChapter={tutorialPrefs.detailedGuide.currentChapter}
        onSelectChapter={handleSelectDetailedChapter}
        onRestartGuide={handleRestartDetailedGuide}
        onClose={() => setShowDetailedGuide(false)}
      />
    </>
  );
}
