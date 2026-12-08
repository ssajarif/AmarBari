import type {
  AppSettings,
  DataSnapshot,
  FullBackupPayload,
  Lease,
  LeaseTermsHistory,
  MonthlyCharge,
  Payment,
  PhotoAsset,
  Property,
  Tenant,
  Unit,
} from '../types/ledger';
import { clearPinLockoutState } from '../utils/security';

const DB_NAME = 'amar-bari-db';
const DB_VERSION = 2;

const STORES = [
  'properties',
  'units',
  'tenants',
  'leases',
  'termsHistory',
  'monthlyCharges',
  'payments',
  'photos',
  'snapshots',
  'settings',
] as const;

export type StoreName = (typeof STORES)[number];

export const DEFAULT_SETTINGS: AppSettings = {
  id: 'app_settings',
  setupCompleted: false,
  language: 'en',
  banglaNumerals: false,
  themeMode: 'light',
  highContrast: false,
  gridColumns: 3,
  activePropertyId: null,
  pinHash: null,
  pinLockout: null,
  biometricEnabled: false,
  biometricCredentialId: null,
  autoLockMinutes: 5,
  lastExportAt: null,
  lastDriveBackupAt: null,
  lastDailySnapshotDate: null,
  firstDataCreatedAt: null,
};

let dbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const storeName of STORES) {
        if (!db.objectStoreNames.contains(storeName)) {
          db.createObjectStore(storeName, { keyPath: 'id' });
        }
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return dbPromise;
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage && navigator.storage.persist) {
      const already = await navigator.storage.persisted();
      if (already) return true;
      return await navigator.storage.persist();
    }
  } catch {
    // Ignore unsupported environments
  }
  return false;
}

export async function getAllFromStore<T>(storeName: StoreName): Promise<T[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as T[]) || []);
    req.onerror = () => reject(req.error);
  });
}

export async function putInStore<T>(storeName: StoreName, item: T): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function putManyInStore<T>(storeName: StoreName, items: T[]): Promise<void> {
  if (items.length === 0) return;
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    for (const item of items) {
      store.put(item);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteFromStore(storeName: StoreName, id: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function clearStore(storeName: StoreName): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadSettings(): Promise<AppSettings> {
  const all = await getAllFromStore<AppSettings>('settings');
  const existing = all.find((s) => s.id === 'app_settings');
  if (!existing) {
    await putInStore('settings', DEFAULT_SETTINGS);
    return DEFAULT_SETTINGS;
  }
  return { ...DEFAULT_SETTINGS, ...existing };
}

export async function saveSettings(next: AppSettings): Promise<void> {
  await putInStore('settings', next);
}

export interface AllAppData {
  properties: Property[];
  units: Unit[];
  tenants: Tenant[];
  leases: Lease[];
  termsHistory: LeaseTermsHistory[];
  monthlyCharges: MonthlyCharge[];
  payments: Payment[];
  photos: PhotoAsset[];
  snapshots: DataSnapshot[];
  settings: AppSettings;
}

export async function loadAllAppData(): Promise<AllAppData> {
  const [
    properties,
    units,
    tenants,
    leases,
    termsHistory,
    monthlyCharges,
    payments,
    photos,
    snapshots,
    settings,
  ] = await Promise.all([
    getAllFromStore<Property>('properties'),
    getAllFromStore<Unit>('units'),
    getAllFromStore<Tenant>('tenants'),
    getAllFromStore<Lease>('leases'),
    getAllFromStore<LeaseTermsHistory>('termsHistory'),
    getAllFromStore<MonthlyCharge>('monthlyCharges'),
    getAllFromStore<Payment>('payments'),
    getAllFromStore<PhotoAsset>('photos'),
    getAllFromStore<DataSnapshot>('snapshots'),
    loadSettings(),
  ]);

  return {
    properties,
    units: units.sort((a, b) => a.sortOrder - b.sortOrder),
    tenants,
    leases,
    termsHistory,
    monthlyCharges,
    payments,
    photos,
    snapshots: snapshots.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    settings,
  };
}

export async function buildBackupPayload(
  includePhotos = false
): Promise<FullBackupPayload> {
  const data = await loadAllAppData();
  return {
    version: 2,
    exportedAt: new Date().toISOString(),
    properties: data.properties,
    units: data.units,
    tenants: data.tenants,
    leases: data.leases,
    termsHistory: data.termsHistory,
    monthlyCharges: data.monthlyCharges,
    payments: data.payments,
    ...(includePhotos ? { photos: data.photos } : {}),
    settings: {
      language: data.settings.language,
      banglaNumerals: data.settings.banglaNumerals,
      themeMode: data.settings.themeMode,
      highContrast: data.settings.highContrast,
      gridColumns: data.settings.gridColumns,
      activePropertyId: data.settings.activePropertyId,
      setupCompleted: data.settings.setupCompleted,
    },
  };
}

export async function createSnapshot(
  kind: 'daily' | 'pre_action',
  label: string
): Promise<DataSnapshot | null> {
  const data = await loadAllAppData();
  if (data.properties.length === 0 && data.units.length === 0) {
    return null;
  }

  const now = new Date();
  const dateKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;

  if (kind === 'daily') {
    const alreadyToday = data.snapshots.some(
      (s) => s.kind === 'daily' && s.dateKey === dateKey
    );
    if (alreadyToday) return null;
  }

  const payload = await buildBackupPayload();
  const snapshot: DataSnapshot = {
    id: `snap_${kind}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    kind,
    label,
    dateKey,
    createdAt: now.toISOString(),
    payload,
  };

  await putInStore('snapshots', snapshot);

  // Prune: keep last 7 daily snapshots and last 10 pre-action snapshots
  const allSnapshots = (await getAllFromStore<DataSnapshot>('snapshots')).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );
  const dailies = allSnapshots.filter((s) => s.kind === 'daily');
  const preActions = allSnapshots.filter((s) => s.kind === 'pre_action');
  const toDelete = [...dailies.slice(7), ...preActions.slice(10)];
  for (const old of toDelete) {
    await deleteFromStore('snapshots', old.id);
  }

  return snapshot;
}

export async function restoreFromBackupPayload(
  payload: FullBackupPayload,
  preserveSecuritySettings = true
): Promise<void> {
  const currentSettings = await loadSettings();

  await Promise.all([
    clearStore('properties'),
    clearStore('units'),
    clearStore('tenants'),
    clearStore('leases'),
    clearStore('termsHistory'),
    clearStore('monthlyCharges'),
    clearStore('payments'),
    ...(payload.photos ? [clearStore('photos')] : []),
  ]);

  await Promise.all([
    putManyInStore('properties', payload.properties || []),
    putManyInStore('units', payload.units || []),
    putManyInStore('tenants', payload.tenants || []),
    putManyInStore('leases', payload.leases || []),
    putManyInStore('termsHistory', payload.termsHistory || []),
    putManyInStore('monthlyCharges', payload.monthlyCharges || []),
    putManyInStore('payments', payload.payments || []),
    ...(payload.photos ? [putManyInStore('photos', payload.photos)] : []),
  ]);

  const firstPropId = payload.properties?.[0]?.id || null;
  const restoredSettings: AppSettings = {
    ...DEFAULT_SETTINGS,
    ...(preserveSecuritySettings
      ? {
          pinHash: currentSettings.pinHash,
          pinLockout: currentSettings.pinLockout ?? null,
          biometricEnabled: currentSettings.biometricEnabled,
          biometricCredentialId: currentSettings.biometricCredentialId,
          autoLockMinutes: currentSettings.autoLockMinutes,
          lastExportAt: currentSettings.lastExportAt,
          lastDriveBackupAt: currentSettings.lastDriveBackupAt,
        }
      : {}),
    language: payload.settings?.language || currentSettings.language,
    banglaNumerals:
      payload.settings?.banglaNumerals ?? currentSettings.banglaNumerals,
    themeMode: payload.settings?.themeMode || currentSettings.themeMode,
    highContrast: payload.settings?.highContrast ?? currentSettings.highContrast,
    gridColumns: payload.settings?.gridColumns || currentSettings.gridColumns,
    activePropertyId: payload.settings?.activePropertyId || firstPropId,
    setupCompleted: (payload.properties?.length || 0) > 0,
    firstDataCreatedAt:
      currentSettings.firstDataCreatedAt || new Date().toISOString(),
  };

  await saveSettings(restoredSettings);
}

export async function resetAllAppData(): Promise<void> {
  clearPinLockoutState();
  await Promise.all(STORES.map((s) => clearStore(s)));
  await saveSettings({ ...DEFAULT_SETTINGS });
}
