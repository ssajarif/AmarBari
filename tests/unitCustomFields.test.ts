import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from 'bun:test';
import {
  ensureBrowserStorageShims,
  rawTables,
  resetBrowserStorageShims,
} from './helpers/browserShims';

ensureBrowserStorageShims();

import {
  buildBackupPayload,
  commitInitialEncryptionSetup,
  completeBuildingSetupAtomic,
  createSnapshot,
  CURRENT_BACKUP_VERSION,
  DB_VERSION,
  DEFAULT_PUBLIC_SETTINGS,
  deleteCustomFieldDefinitionAtomic,
  deleteFromStore,
  deletePropertyCascadeAtomic,
  deleteUnitCascadeAtomic,
  GlobalFieldDeleteAuthError,
  inspectBackupPayload,
  loadAllAppData,
  loadPublicSettings,
  putInStore,
  resetCachedDbConnection,
  restoreFromBackupPayload,
  restoreUnitCascadeAtomic,
} from '../src/db/indexedDb';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { formatBackupValidationError } from '../src/i18n/translations';
import { VerifyGlobalFieldDeleteDialog } from '../src/components/UnitCustomFieldsSection';
import {
  APP_VERSION,
  type FullBackupPayload,
  type Lease,
  type Payment,
  type Property,
  type Tenant,
  type Unit,
  type UnitFieldDefinition,
  type UnitFieldValue,
} from '../src/types/ledger';
import {
  BackupValidationError,
  hasBackupCustomFieldsSection,
  migrateBackupPayloadToV4,
  validateBackupPayload,
} from '../src/utils/backupValidation';
import {
  clearActiveEncryptionKey,
  clearPinLockoutState,
  decryptBackupPayload,
  encryptBackupPayload,
  initializeEncryptionWithSecret,
  loadPinLockoutState,
} from '../src/utils/security';
import {
  getFieldsForUnit,
  getUnitFieldValueMap,
  makeUnitFieldDefinitionId,
  makeUnitFieldValueId,
  validateCustomFieldName,
} from '../src/utils/unitCustomFields';

async function seedTwoBuildingDevice(): Promise<void> {
  const { pinHash, encryptionMeta } = await initializeEncryptionWithSecret(
    '4829',
    'pin4'
  );
  await commitInitialEncryptionSetup({
    ...DEFAULT_PUBLIC_SETTINGS,
    pinHash,
    encryptionMeta,
  });

  const settings = await loadAllAppData().then((d) => d.settings);

  const prop1: Property = {
    id: 'prop_1',
    name: 'Padma Bhaban',
    address: 'Banani, Dhaka',
    createdAt: '2026-01-01T00:00:00.000Z',
  };
  const units1: Unit[] = [
    { id: 'unit_a1', propertyId: 'prop_1', name: 'A1', sortOrder: 0, isHidden: false },
    { id: 'unit_a2', propertyId: 'prop_1', name: 'A2', sortOrder: 1, isHidden: false },
  ];

  await completeBuildingSetupAtomic({
    property: prop1,
    units: units1,
    nextSettings: {
      ...settings,
      setupCompleted: true,
      activePropertyId: prop1.id,
    },
  });

  const prop2: Property = {
    id: 'prop_2',
    name: 'Meghna House',
    address: 'Uttara, Dhaka',
    createdAt: '2026-02-01T00:00:00.000Z',
  };
  const unitB1: Unit = {
    id: 'unit_b1',
    propertyId: 'prop_2',
    name: 'B1',
    sortOrder: 0,
    isHidden: false,
  };
  await putInStore('properties', prop2);
  await putInStore('units', unitB1);

  const tenant: Tenant = {
    id: 'tenant_a1',
    name: 'Rafiqul Islam',
    nidNumber: '1988123456789',
    phone: '01711009988',
    permanentAddress: 'Bogura',
  };
  const lease: Lease = {
    id: 'lease_a1',
    unitId: 'unit_a1',
    tenantId: 'tenant_a1',
    startDate: '2026-01-01',
    trackingStartMonth: '2026-01',
    openingBalance: 0,
    depositAmount: 25000,
    depositStatus: 'held',
    status: 'active',
  };
  const payment: Payment = {
    id: 'pay_a1',
    leaseId: 'lease_a1',
    unitId: 'unit_a1',
    propertyId: 'prop_1',
    month: '2026-12',
    amount: 18000,
    date: '2026-12-02',
    createdAt: '2026-12-02T08:00:00.000Z',
    updatedAt: '2026-12-02T08:00:00.000Z',
  };
  await putInStore('tenants', tenant);
  await putInStore('leases', lease);
  await putInStore('payments', payment);
}

beforeAll(async () => {
  await loadPublicSettings();
});

beforeEach(async () => {
  resetCachedDbConnection();
  resetBrowserStorageShims();
  clearActiveEncryptionKey();
  clearPinLockoutState();
  await loadPublicSettings();
});

afterEach(() => {
  resetCachedDbConnection();
});

describe('Unit Custom Fields & Schema v4 Backward Compatibility Suite', () => {
  test('1. Initial setup and new units have zero predefined custom fields', async () => {
    await seedTwoBuildingDevice();
    const data = await loadAllAppData();

    expect(data.unitFieldDefinitions).toEqual([]);
    expect(data.unitFieldValues).toEqual([]);
    expect(getFieldsForUnit('unit_a1', data.unitFieldDefinitions)).toEqual([]);
    expect(getFieldsForUnit('unit_a2', data.unitFieldDefinitions)).toEqual([]);
  });

  test('2. Global custom fields appear across all existing and new units with independent unit values & leading zeros', async () => {
    await seedTwoBuildingDevice();

    const globalDef: UnitFieldDefinition = {
      id: makeUnitFieldDefinitionId(),
      name: 'DESCO Account No.',
      scope: 'global',
      sortOrder: 0,
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    };
    await putInStore('unitFieldDefinitions', globalDef);

    // Add a new unit after creating the global field
    const newUnit: Unit = {
      id: 'unit_b2',
      propertyId: 'prop_2',
      name: 'B2',
      sortOrder: 1,
      isHidden: false,
    };
    await putInStore('units', newUnit);

    // Save independent values per unit, including leading zeros
    await putInStore('unitFieldValues', {
      id: makeUnitFieldValueId('unit_a1', globalDef.id),
      unitId: 'unit_a1',
      fieldId: globalDef.id,
      value: '0048109',
      updatedAt: '2026-12-01T10:05:00.000Z',
    } satisfies UnitFieldValue);
    await putInStore('unitFieldValues', {
      id: makeUnitFieldValueId('unit_b2', globalDef.id),
      unitId: 'unit_b2',
      fieldId: globalDef.id,
      value: '0991234',
      updatedAt: '2026-12-01T10:06:00.000Z',
    } satisfies UnitFieldValue);

    const data = await loadAllAppData();
    expect(getFieldsForUnit('unit_a1', data.unitFieldDefinitions).map((d) => d.id)).toEqual([
      globalDef.id,
    ]);
    expect(getFieldsForUnit('unit_a2', data.unitFieldDefinitions).map((d) => d.id)).toEqual([
      globalDef.id,
    ]);
    expect(getFieldsForUnit('unit_b2', data.unitFieldDefinitions).map((d) => d.id)).toEqual([
      globalDef.id,
    ]);

    const a1Values = getUnitFieldValueMap('unit_a1', data.unitFieldValues);
    const a2Values = getUnitFieldValueMap('unit_a2', data.unitFieldValues);
    const b2Values = getUnitFieldValueMap('unit_b2', data.unitFieldValues);

    expect(a1Values.get(globalDef.id)?.value).toBe('0048109');
    expect(a2Values.get(globalDef.id)).toBeUndefined();
    expect(b2Values.get(globalDef.id)?.value).toBe('0991234');
  });

  test('3. Unit-specific custom fields stay strictly isolated to their unit and persist across tenant move-out & new lease', async () => {
    await seedTwoBuildingDevice();

    const unitOnlyDef: UnitFieldDefinition = {
      id: makeUnitFieldDefinitionId(),
      name: 'Sub-meter Serial',
      scope: 'unit',
      unitId: 'unit_a1',
      sortOrder: 0,
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    };
    await putInStore('unitFieldDefinitions', unitOnlyDef);
    await putInStore('unitFieldValues', {
      id: makeUnitFieldValueId('unit_a1', unitOnlyDef.id),
      unitId: 'unit_a1',
      fieldId: unitOnlyDef.id,
      value: '0009123',
      updatedAt: '2026-12-01T10:01:00.000Z',
    } satisfies UnitFieldValue);

    // Close existing lease (tenant moves out -> unit becomes vacant), then add new tenant/lease
    await putInStore('leases', {
      id: 'lease_a1',
      unitId: 'unit_a1',
      tenantId: 'tenant_a1',
      startDate: '2026-01-01',
      trackingStartMonth: '2026-01',
      openingBalance: 0,
      depositAmount: 25000,
      depositStatus: 'returned',
      depositReturnedAmount: 25000,
      endDate: '2026-12-05',
      moveOutDate: '2026-12-05',
      status: 'closed',
    });

    await putInStore('tenants', {
      id: 'tenant_a1_new',
      name: 'Nusrat Jahan',
      nidNumber: '1995123456789',
      phone: '01811223344',
      permanentAddress: 'Sylhet',
    });
    await putInStore('leases', {
      id: 'lease_a1_new',
      unitId: 'unit_a1',
      tenantId: 'tenant_a1_new',
      startDate: '2026-12-10',
      trackingStartMonth: '2026-12',
      openingBalance: 0,
      depositAmount: 26000,
      depositStatus: 'held',
      status: 'active',
    });

    const data = await loadAllAppData();
    expect(getFieldsForUnit('unit_a1', data.unitFieldDefinitions).map((d) => d.id)).toEqual([
      unitOnlyDef.id,
    ]);
    expect(getFieldsForUnit('unit_a2', data.unitFieldDefinitions)).toEqual([]);
    expect(
      getUnitFieldValueMap('unit_a1', data.unitFieldValues).get(unitOnlyDef.id)?.value
    ).toBe('0009123');
    // Tenant objects never hold unit custom fields
    expect((data.tenants[0] as unknown as Record<string, unknown>).unitFieldValues).toBeUndefined();
  });

  test('4. Enforces duplicate name rules (case-insensitive trimmed) and allows rename without value loss', async () => {
    const existingDefs: UnitFieldDefinition[] = [
      {
        id: 'ufdef_global_1',
        name: 'Electricity Meter No.',
        scope: 'global',
        sortOrder: 0,
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
      {
        id: 'ufdef_unit_a1',
        name: 'Titas Gas ID',
        scope: 'unit',
        unitId: 'unit_a1',
        sortOrder: 1,
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
    ];

    expect(
      validateCustomFieldName({
        rawName: '   ',
        scope: 'global',
        definitions: existingDefs,
      })
    ).toEqual({ ok: false, errorCode: 'empty' });

    expect(
      validateCustomFieldName({
        rawName: '  electricity meter no. ',
        scope: 'global',
        definitions: existingDefs,
      })
    ).toEqual({
      ok: false,
      errorCode: 'duplicate_global',
      conflictingName: 'Electricity Meter No.',
    });

    // Unit-specific cannot shadow a global field name
    expect(
      validateCustomFieldName({
        rawName: 'ELECTRICITY METER NO.',
        scope: 'unit',
        unitId: 'unit_a1',
        definitions: existingDefs,
      })
    ).toEqual({
      ok: false,
      errorCode: 'conflicts_with_global',
      conflictingName: 'Electricity Meter No.',
    });

    // Duplicate unit-specific on same unit blocked, but allowed on different unit
    expect(
      validateCustomFieldName({
        rawName: ' titas gas id ',
        scope: 'unit',
        unitId: 'unit_a1',
        definitions: existingDefs,
      })
    ).toEqual({
      ok: false,
      errorCode: 'duplicate_unit',
      conflictingName: 'Titas Gas ID',
    });

    expect(
      validateCustomFieldName({
        rawName: 'Titas Gas ID',
        scope: 'unit',
        unitId: 'unit_a2',
        definitions: existingDefs,
      })
    ).toEqual({ ok: true, trimmedName: 'Titas Gas ID' });

    // Rename keeps immutable ID & preserved value
    await seedTwoBuildingDevice();
    await putInStore('unitFieldDefinitions', existingDefs[0]);
    await putInStore('unitFieldValues', {
      id: makeUnitFieldValueId('unit_a1', existingDefs[0].id),
      unitId: 'unit_a1',
      fieldId: existingDefs[0].id,
      value: '009876',
      updatedAt: '2026-12-01T00:01:00.000Z',
    });

    expect(
      validateCustomFieldName({
        rawName: 'Electricity Meter No.',
        scope: 'global',
        definitions: existingDefs,
        excludeFieldId: existingDefs[0].id,
      })
    ).toEqual({ ok: true, trimmedName: 'Electricity Meter No.' });

    await putInStore('unitFieldDefinitions', {
      ...existingDefs[0],
      name: 'DESCO Prepaid Meter',
      updatedAt: '2026-12-02T00:00:00.000Z',
    });
    const afterRename = await loadAllAppData();
    expect(afterRename.unitFieldDefinitions[0]?.id).toBe(existingDefs[0].id);
    expect(afterRename.unitFieldDefinitions[0]?.name).toBe('DESCO Prepaid Meter');
    expect(afterRename.unitFieldValues[0]?.value).toBe('009876');
  });

  test('5. Deleting global vs unit-specific fields and cascading unit/building deletions leave zero orphans (with Undo restoration)', async () => {
    await seedTwoBuildingDevice();

    const gDef: UnitFieldDefinition = {
      id: 'ufdef_g',
      name: 'WASA Meter',
      scope: 'global',
      sortOrder: 0,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    };
    const uA1Def: UnitFieldDefinition = {
      id: 'ufdef_u_a1',
      name: 'Intercom Code',
      scope: 'unit',
      unitId: 'unit_a1',
      sortOrder: 1,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    };
    const uA2Def: UnitFieldDefinition = {
      id: 'ufdef_u_a2',
      name: 'Parking Slot',
      scope: 'unit',
      unitId: 'unit_a2',
      sortOrder: 2,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    };
    const uB1Def: UnitFieldDefinition = {
      id: 'ufdef_u_b1',
      name: 'Generator Line',
      scope: 'unit',
      unitId: 'unit_b1',
      sortOrder: 3,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    };
    for (const def of [gDef, uA1Def, uA2Def, uB1Def]) {
      await putInStore('unitFieldDefinitions', def);
    }
    const vals: UnitFieldValue[] = [
      { id: makeUnitFieldValueId('unit_a1', gDef.id), unitId: 'unit_a1', fieldId: gDef.id, value: 'W-01', updatedAt: '2026-12-01T00:00:00.000Z' },
      { id: makeUnitFieldValueId('unit_a2', gDef.id), unitId: 'unit_a2', fieldId: gDef.id, value: 'W-02', updatedAt: '2026-12-01T00:00:00.000Z' },
      { id: makeUnitFieldValueId('unit_a1', uA1Def.id), unitId: 'unit_a1', fieldId: uA1Def.id, value: '101', updatedAt: '2026-12-01T00:00:00.000Z' },
      { id: makeUnitFieldValueId('unit_a2', uA2Def.id), unitId: 'unit_a2', fieldId: uA2Def.id, value: 'P-02', updatedAt: '2026-12-01T00:00:00.000Z' },
      { id: makeUnitFieldValueId('unit_b1', uB1Def.id), unitId: 'unit_b1', fieldId: uB1Def.id, value: 'GEN-B', updatedAt: '2026-12-01T00:00:00.000Z' },
    ];
    for (const val of vals) {
      await putInStore('unitFieldValues', val);
    }

    // Delete unit_a1 atomically, then undo via restoreUnitCascadeAtomic
    await deleteUnitCascadeAtomic({
      unitId: 'unit_a1',
      leaseIds: ['lease_a1'],
      termsHistoryIds: [],
      monthlyChargeIds: [],
      paymentIds: ['pay_a1'],
      orphanTenantIds: ['tenant_a1'],
      unitFieldDefinitionIds: [uA1Def.id],
      unitFieldValueIds: [
        makeUnitFieldValueId('unit_a1', gDef.id),
        makeUnitFieldValueId('unit_a1', uA1Def.id),
      ],
    });
    let state = await loadAllAppData();
    expect(state.units.some((u) => u.id === 'unit_a1')).toBe(false);
    expect(state.unitFieldDefinitions.some((d) => d.id === uA1Def.id)).toBe(false);
    expect(state.unitFieldValues.some((v) => v.unitId === 'unit_a1')).toBe(false);
    expect(state.unitFieldValues.some((v) => v.unitId === 'unit_a2' && v.fieldId === gDef.id)).toBe(true);

    // Restore unit_a1 via Undo
    await restoreUnitCascadeAtomic({
      unit: { id: 'unit_a1', propertyId: 'prop_1', name: 'A1', sortOrder: 0, isHidden: false },
      tenants: [{ id: 'tenant_a1', name: 'Rafiqul Islam', nidNumber: '1988123456789', phone: '01711009988', permanentAddress: 'Bogura' }],
      leases: [{ id: 'lease_a1', unitId: 'unit_a1', tenantId: 'tenant_a1', startDate: '2026-01-01', trackingStartMonth: '2026-01', openingBalance: 0, depositAmount: 25000, depositStatus: 'held', status: 'active' }],
      termsHistory: [],
      monthlyCharges: [],
      payments: [{ id: 'pay_a1', leaseId: 'lease_a1', unitId: 'unit_a1', propertyId: 'prop_1', month: '2026-12', amount: 18000, date: '2026-12-02', createdAt: '2026-12-02T08:00:00.000Z', updatedAt: '2026-12-02T08:00:00.000Z' }],
      unitFieldDefinitions: [uA1Def],
      unitFieldValues: vals.filter((v) => v.unitId === 'unit_a1'),
    });
    state = await loadAllAppData();
    expect(state.unitFieldDefinitions.some((d) => d.id === uA1Def.id)).toBe(true);
    expect(state.unitFieldValues.some((v) => v.unitId === 'unit_a1' && v.value === 'W-01')).toBe(true);

    // Deleting global field requires valid PIN/passphrase verification; direct unverified calls fail closed
    await expect(
      deleteCustomFieldDefinitionAtomic({
        definitionId: gDef.id,
        valueIds: [
          makeUnitFieldValueId('unit_a1', gDef.id),
          makeUnitFieldValueId('unit_a2', gDef.id),
        ],
      })
    ).rejects.toBeInstanceOf(GlobalFieldDeleteAuthError);

    // Verified global field deletion removes definition & all values across all units, keeping unit-specific fields
    await deleteCustomFieldDefinitionAtomic({
      definitionId: gDef.id,
      valueIds: [
        makeUnitFieldValueId('unit_a1', gDef.id),
        makeUnitFieldValueId('unit_a2', gDef.id),
      ],
      verificationSecret: '4829',
    });
    state = await loadAllAppData();
    expect(state.unitFieldDefinitions.some((d) => d.id === gDef.id)).toBe(false);
    expect(state.unitFieldValues.some((v) => v.fieldId === gDef.id)).toBe(false);
    expect(state.unitFieldDefinitions.some((d) => d.id === uA1Def.id)).toBe(true);

    // Delete building prop_2 cleans up unit_b1's unit-specific field & value
    await deletePropertyCascadeAtomic({
      propertyId: 'prop_2',
      unitIds: ['unit_b1'],
      leaseIds: [],
      termsHistoryIds: [],
      monthlyChargeIds: [],
      paymentIds: [],
      orphanTenantIds: [],
      unitFieldDefinitionIds: [uB1Def.id],
      unitFieldValueIds: [makeUnitFieldValueId('unit_b1', uB1Def.id)],
      nextSettings: state.settings,
    });
    state = await loadAllAppData();
    expect(state.unitFieldDefinitions.some((d) => d.id === uB1Def.id)).toBe(false);
    expect(state.unitFieldValues.some((v) => v.unitId === 'unit_b1')).toBe(false);
  });

  test('6. Non-destructive DB v3 -> v4 schema upgrade preserves 100% of existing encrypted stores and creates custom-field stores', async () => {
    await seedTwoBuildingDevice();

    // Simulate a pre-upgrade DB_VERSION=3 state where the new stores do not exist yet
    rawTables.delete('unitFieldDefinitions');
    rawTables.delete('unitFieldValues');
    resetCachedDbConnection();

    const upgraded = await loadAllAppData();
    expect(DB_VERSION).toBe(4);
    expect(upgraded.properties.length).toBe(2);
    expect(upgraded.units.length).toBe(3);
    expect(upgraded.tenants[0]?.nidNumber).toBe('1988123456789');
    expect(upgraded.payments[0]?.amount).toBe(18000);
    expect(upgraded.unitFieldDefinitions).toEqual([]);
    expect(upgraded.unitFieldValues).toEqual([]);
    expect(rawTables.has('unitFieldDefinitions')).toBe(true);
    expect(rawTables.has('unitFieldValues')).toBe(true);
  });

  test('7. Legacy v1–v3 backups migrate cleanly, preserve matching device custom fields by default, and clear on explicit opt-in', async () => {
    await seedTwoBuildingDevice();

    const gDef: UnitFieldDefinition = {
      id: 'ufdef_g_legacy',
      name: 'DESCO Account',
      scope: 'global',
      sortOrder: 0,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    };
    const uA1Def: UnitFieldDefinition = {
      id: 'ufdef_u_a1_legacy',
      name: 'Meter PIN',
      scope: 'unit',
      unitId: 'unit_a1',
      sortOrder: 1,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    };
    const uB1Def: UnitFieldDefinition = {
      id: 'ufdef_u_b1_dropped',
      name: 'Old Note',
      scope: 'unit',
      unitId: 'unit_b1',
      sortOrder: 2,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    };
    for (const def of [gDef, uA1Def, uB1Def]) {
      await putInStore('unitFieldDefinitions', def);
    }
    await putInStore('unitFieldValues', {
      id: makeUnitFieldValueId('unit_a1', gDef.id),
      unitId: 'unit_a1',
      fieldId: gDef.id,
      value: '001122',
      updatedAt: '2026-12-01T00:00:00.000Z',
    });
    await putInStore('unitFieldValues', {
      id: makeUnitFieldValueId('unit_b1', uB1Def.id),
      unitId: 'unit_b1',
      fieldId: uB1Def.id,
      value: 'orphan-unit',
      updatedAt: '2026-12-01T00:00:00.000Z',
    });

    // Build a v3 backup that only includes prop_1 & unit_a1 (and NO custom field arrays)
    const legacyV3: FullBackupPayload = {
      version: 3,
      exportedAt: '2026-12-05T10:00:00.000Z',
      includesPhotos: false,
      properties: [
        {
          id: 'prop_1',
          name: 'Padma Bhaban Restored',
          address: 'Banani, Dhaka',
          createdAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      units: [
        {
          id: 'unit_a1',
          propertyId: 'prop_1',
          name: 'A1',
          sortOrder: 0,
          isHidden: false,
        },
      ],
      tenants: [
        {
          id: 'tenant_a1',
          name: 'Rafiqul Islam',
          nidNumber: '1988123456789',
          phone: '01711009988',
          permanentAddress: 'Bogura',
        },
      ],
      leases: [
        {
          id: 'lease_a1',
          unitId: 'unit_a1',
          tenantId: 'tenant_a1',
          startDate: '2026-01-01',
          trackingStartMonth: '2026-01',
          openingBalance: 0,
          depositAmount: 25000,
          depositStatus: 'held',
          status: 'active',
        },
      ],
      termsHistory: [],
      monthlyCharges: [],
      payments: [
        {
          id: 'pay_a1',
          leaseId: 'lease_a1',
          unitId: 'unit_a1',
          propertyId: 'prop_1',
          month: '2026-12',
          amount: 18000,
          date: '2026-12-02',
          createdAt: '2026-12-02T08:00:00.000Z',
          updatedAt: '2026-12-02T08:00:00.000Z',
        },
      ],
    };

    expect(hasBackupCustomFieldsSection(legacyV3)).toBe(false);
    expect(inspectBackupPayload(legacyV3).hasCustomFieldsSection).toBe(false);
    const migrated = migrateBackupPayloadToV4(legacyV3);
    expect(migrated.hasCustomFieldsSection).toBe(false);
    expect(migrated.originalVersion).toBe(3);
    expect(migrated.payload.version).toBe(4);
    expect(migrated.payload.databaseSchemaVersion).toBeUndefined();
    expect(migrated.payload.appVersion).toBeUndefined();

    // Default restore preserves global + matching unit_a1 custom fields/values, and drops unit_b1's non-matching custom field
    await restoreFromBackupPayload(legacyV3, true);
    let restored = await loadAllAppData();
    expect(restored.properties[0]?.name).toBe('Padma Bhaban Restored');
    expect(restored.unitFieldDefinitions.map((d) => d.id).sort()).toEqual(
      [gDef.id, uA1Def.id].sort()
    );
    expect(restored.unitFieldValues.map((v) => v.value)).toEqual(['001122']);

    // Opt-in clear removes existing device custom fields when restoring a legacy v1–v3 backup
    await restoreFromBackupPayload(legacyV3, true, {
      clearExistingCustomFieldsIfMissing: true,
    });
    restored = await loadAllAppData();
    expect(restored.unitFieldDefinitions).toEqual([]);
    expect(restored.unitFieldValues).toEqual([]);
  });

  test('8. v4 export/import (plain, encrypted, and snapshots) round-trips provenance and honors explicit empty [] arrays', async () => {
    await seedTwoBuildingDevice();

    const gDef: UnitFieldDefinition = {
      id: 'ufdef_g_rt',
      name: 'Gas Meter',
      scope: 'global',
      sortOrder: 0,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    };
    await putInStore('unitFieldDefinitions', gDef);
    await putInStore('unitFieldValues', {
      id: makeUnitFieldValueId('unit_a1', gDef.id),
      unitId: 'unit_a1',
      fieldId: gDef.id,
      value: '00042',
      updatedAt: '2026-12-01T00:01:00.000Z',
    });

    const exported = await buildBackupPayload({ includePhotos: false });
    expect(exported.version).toBe(CURRENT_BACKUP_VERSION);
    expect(exported.version).toBe(4);
    expect(exported.databaseSchemaVersion).toBe(4);
    expect(exported.appVersion).toBe(APP_VERSION);
    expect(exported.unitFieldDefinitions?.length).toBe(1);
    expect(exported.unitFieldValues?.length).toBe(1);

    const meta = inspectBackupPayload(exported);
    expect(meta.hasCustomFieldsSection).toBe(true);
    expect(meta.customFieldCounts).toEqual({ definitions: 1, values: 1 });

    // Snapshot preserves v4 custom fields
    const snap = await createSnapshot('pre_action', 'Custom field snapshot');
    expect(snap?.payload.unitFieldDefinitions?.length).toBe(1);
    expect(snap?.payload.unitFieldValues?.[0]?.value).toBe('00042');

    // Encrypted backup round-trip
    const envelope = await encryptBackupPayload(exported, 'StrongPass#2026');
    expect(envelope.payloadVersion).toBe(4);
    const decrypted = await decryptBackupPayload(envelope, 'StrongPass#2026');
    expect(decrypted.unitFieldValues?.[0]?.value).toBe('00042');

    // A v4 backup with EXPLICIT empty arrays [] clears device custom fields even without opt-in flag
    const explicitEmptyV4: FullBackupPayload = {
      ...exported,
      unitFieldDefinitions: [],
      unitFieldValues: [],
    };
    expect(hasBackupCustomFieldsSection(explicitEmptyV4)).toBe(true);
    await restoreFromBackupPayload(explicitEmptyV4, true);
    let afterEmptyV4 = await loadAllAppData();
    expect(afterEmptyV4.unitFieldDefinitions).toEqual([]);
    expect(afterEmptyV4.unitFieldValues).toEqual([]);

    // Restoring encrypted decrypted backup brings custom fields back cleanly
    await restoreFromBackupPayload(decrypted, true);
    afterEmptyV4 = await loadAllAppData();
    expect(afterEmptyV4.unitFieldDefinitions.length).toBe(1);
    expect(afterEmptyV4.unitFieldValues[0]?.value).toBe('00042');
  });

  test('9. Rejects malformed custom field definitions/values without modifying existing device data', async () => {
    await seedTwoBuildingDevice();
    const valid = await buildBackupPayload({ includePhotos: false });

    const defGlobal: UnitFieldDefinition = {
      id: 'd_global',
      name: 'Electric Meter',
      scope: 'global',
      sortOrder: 0,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    };
    const defUnitA1: UnitFieldDefinition = {
      id: 'd_unit_a1',
      name: 'Breaker Box',
      scope: 'unit',
      unitId: 'unit_a1',
      sortOrder: 1,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    };

    const invalidCases: Array<{
      label: string;
      patch: Partial<FullBackupPayload>;
      expectedCode: BackupValidationError['code'];
    }> = [
      {
        label: 'unit-scoped definition referencing unknown unitId',
        patch: {
          unitFieldDefinitions: [{ ...defUnitA1, unitId: 'missing_unit' }],
          unitFieldValues: [],
        },
        expectedCode: 'invalid_reference',
      },
      {
        label: 'value referencing unknown fieldId',
        patch: {
          unitFieldDefinitions: [defGlobal],
          unitFieldValues: [
            {
              id: makeUnitFieldValueId('unit_a1', 'missing_field'),
              unitId: 'unit_a1',
              fieldId: 'missing_field',
              value: '123',
              updatedAt: '2026-12-01T00:00:00.000Z',
            },
          ],
        },
        expectedCode: 'invalid_reference',
      },
      {
        label: 'value linking unit_a2 to unit_a1-scoped field',
        patch: {
          unitFieldDefinitions: [defUnitA1],
          unitFieldValues: [
            {
              id: makeUnitFieldValueId('unit_a2', defUnitA1.id),
              unitId: 'unit_a2',
              fieldId: defUnitA1.id,
              value: 'mismatch',
              updatedAt: '2026-12-01T00:00:00.000Z',
            },
          ],
        },
        expectedCode: 'invalid_reference',
      },
      {
        label: 'duplicate normalized global names',
        patch: {
          unitFieldDefinitions: [
            defGlobal,
            { ...defGlobal, id: 'd_global_2', name: '  electric meter ' },
          ],
          unitFieldValues: [],
        },
        expectedCode: 'invalid_record',
      },
      {
        label: 'unit-scoped field conflicting with global name',
        patch: {
          unitFieldDefinitions: [
            defGlobal,
            { ...defUnitA1, name: 'ELECTRIC METER' },
          ],
          unitFieldValues: [],
        },
        expectedCode: 'invalid_record',
      },
      {
        label: 'duplicate (unitId, fieldId) pair',
        patch: {
          unitFieldDefinitions: [defGlobal],
          unitFieldValues: [
            {
              id: 'v1',
              unitId: 'unit_a1',
              fieldId: defGlobal.id,
              value: '001',
              updatedAt: '2026-12-01T00:00:00.000Z',
            },
            {
              id: 'v2',
              unitId: 'unit_a1',
              fieldId: defGlobal.id,
              value: '002',
              updatedAt: '2026-12-01T00:00:00.000Z',
            },
          ],
        },
        expectedCode: 'duplicate_id',
      },
    ];

    for (const c of invalidCases) {
      let caught: unknown;
      try {
        validateBackupPayload({ ...valid, ...c.patch });
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeInstanceOf(BackupValidationError);
      expect((caught as BackupValidationError).code).toBe(c.expectedCode);
    }

    // Seed a valid custom field first, then ensure failed restore leaves it untouched
    await putInStore('unitFieldDefinitions', defGlobal);
    await expect(
      restoreFromBackupPayload(
        {
          ...valid,
          unitFieldDefinitions: [{ ...defUnitA1, unitId: 'nonexistent_unit' }],
          unitFieldValues: [],
        },
        true
      )
    ).rejects.toBeInstanceOf(BackupValidationError);

    const untouched = await loadAllAppData();
    expect(untouched.unitFieldDefinitions.map((d) => d.id)).toEqual([defGlobal.id]);
  });

  test('10. Rejects incomplete custom-field backup sections symmetrically without modifying existing custom fields', async () => {
    await seedTwoBuildingDevice();

    const existingGlobal: UnitFieldDefinition = {
      id: 'ufdef_existing_g',
      name: 'DESCO Account',
      scope: 'global',
      sortOrder: 0,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    };
    const existingVal: UnitFieldValue = {
      id: makeUnitFieldValueId('unit_a1', existingGlobal.id),
      unitId: 'unit_a1',
      fieldId: existingGlobal.id,
      value: '005544',
      updatedAt: '2026-12-01T00:05:00.000Z',
    };
    await putInStore('unitFieldDefinitions', existingGlobal);
    await putInStore('unitFieldValues', existingVal);

    const base = await buildBackupPayload({ includePhotos: false });

    // Case A: unitFieldDefinitions present (non-empty), unitFieldValues missing
    const { unitFieldValues: _omitVals1, ...defsWithoutVals } = base;
    let errA: unknown;
    try {
      validateBackupPayload(defsWithoutVals);
    } catch (err) {
      errA = err;
    }
    expect(errA).toBeInstanceOf(BackupValidationError);
    expect((errA as BackupValidationError).code).toBe('missing_required_section');
    expect((errA as BackupValidationError).store).toBe('unitFieldValues');
    expect(formatBackupValidationError(errA, 'en')).toContain('unitFieldValues');

    // Case B: unitFieldDefinitions explicitly empty [], unitFieldValues missing
    const emptyDefsWithoutVals: Record<string, unknown> = {
      ...defsWithoutVals,
      unitFieldDefinitions: [],
    };
    await expect(
      restoreFromBackupPayload(
        emptyDefsWithoutVals as unknown as FullBackupPayload,
        true
      )
    ).rejects.toBeInstanceOf(BackupValidationError);

    // Case C: unitFieldValues present (including []), unitFieldDefinitions missing
    const { unitFieldDefinitions: _omitDefs, ...valsWithoutDefs } = base;
    let errC: unknown;
    try {
      validateBackupPayload({ ...valsWithoutDefs, unitFieldValues: [] });
    } catch (err) {
      errC = err;
    }
    expect(errC).toBeInstanceOf(BackupValidationError);
    expect((errC as BackupValidationError).code).toBe('missing_required_section');
    expect((errC as BackupValidationError).store).toBe('unitFieldDefinitions');

    // hasBackupCustomFieldsSection must return false for partial shapes
    expect(
      hasBackupCustomFieldsSection(
        defsWithoutVals as unknown as FullBackupPayload
      )
    ).toBe(false);
    expect(
      hasBackupCustomFieldsSection(
        valsWithoutDefs as unknown as FullBackupPayload
      )
    ).toBe(false);

    // Existing custom fields and values on device must remain completely untouched
    const untouched = await loadAllAppData();
    expect(untouched.unitFieldDefinitions.map((d) => d.id)).toEqual([
      existingGlobal.id,
    ]);
    expect(untouched.unitFieldValues.map((v) => v.value)).toEqual(['005544']);
  });

  test('11. Historical provenance preserves explicit metadata and leaves absent provenance undefined', async () => {
    await seedTwoBuildingDevice();
    const baseV4 = await buildBackupPayload({ includePhotos: false });

    // Remove custom fields + provenance to build a bare legacy v2 payload
    const {
      databaseSchemaVersion: _omitDb,
      appVersion: _omitApp,
      unitFieldDefinitions: _omitDefs,
      unitFieldValues: _omitVals,
      ...bareV2
    } = baseV4;

    // 1) Neither present -> both remain undefined after migration
    const mNeither = migrateBackupPayloadToV4({ ...bareV2, version: 2 });
    expect(mNeither.originalVersion).toBe(2);
    expect(mNeither.payload.version).toBe(4);
    expect(mNeither.payload.databaseSchemaVersion).toBeUndefined();
    expect(mNeither.payload.appVersion).toBeUndefined();
    expect('databaseSchemaVersion' in mNeither.payload).toBe(false);
    expect('appVersion' in mNeither.payload).toBe(false);

    // 2) Only databaseSchemaVersion present -> preserved, appVersion undefined
    const mOnlySchema = migrateBackupPayloadToV4({
      ...bareV2,
      version: 3,
      databaseSchemaVersion: 2,
    });
    expect(mOnlySchema.payload.databaseSchemaVersion).toBe(2);
    expect(mOnlySchema.payload.appVersion).toBeUndefined();

    // 3) Only appVersion present -> preserved, databaseSchemaVersion undefined
    const mOnlyApp = migrateBackupPayloadToV4({
      ...bareV2,
      version: 3,
      appVersion: '1.1.0',
    });
    expect(mOnlyApp.payload.appVersion).toBe('1.1.0');
    expect(mOnlyApp.payload.databaseSchemaVersion).toBeUndefined();

    // 4) Both present -> both preserved identically
    const mBoth = migrateBackupPayloadToV4({
      ...bareV2,
      version: 3,
      databaseSchemaVersion: 3,
      appVersion: '1.3.0',
    });
    expect(mBoth.payload.databaseSchemaVersion).toBe(3);
    expect(mBoth.payload.appVersion).toBe('1.3.0');

    // Restore succeeds cleanly when historical provenance is absent
    await restoreFromBackupPayload(mNeither.payload, true);
    const restored = await loadAllAppData();
    expect(restored.properties.length).toBe(2);
  });

  test('12. Global field deletion fails closed without valid PIN, enforces rate-limiting/lockout, and succeeds with verified PIN', async () => {
    await seedTwoBuildingDevice();

    const gDef: UnitFieldDefinition = {
      id: 'ufdef_g_pin',
      name: 'DESCO Meter',
      scope: 'global',
      sortOrder: 0,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    };
    const uDef: UnitFieldDefinition = {
      id: 'ufdef_u_keep',
      name: 'Balcony Note',
      scope: 'unit',
      unitId: 'unit_a1',
      sortOrder: 1,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    };
    await putInStore('unitFieldDefinitions', gDef);
    await putInStore('unitFieldDefinitions', uDef);
    await putInStore('unitFieldValues', {
      id: makeUnitFieldValueId('unit_a1', gDef.id),
      unitId: 'unit_a1',
      fieldId: gDef.id,
      value: '111222',
      updatedAt: '2026-12-01T00:00:00.000Z',
    });
    await putInStore('unitFieldValues', {
      id: makeUnitFieldValueId('unit_b1', gDef.id),
      unitId: 'unit_b1',
      fieldId: gDef.id,
      value: '333444',
      updatedAt: '2026-12-01T00:00:00.000Z',
    });
    await putInStore('unitFieldValues', {
      id: makeUnitFieldValueId('unit_a1', uDef.id),
      unitId: 'unit_a1',
      fieldId: uDef.id,
      value: 'West facing',
      updatedAt: '2026-12-01T00:00:00.000Z',
    });

    // Direct bypass via deleteFromStore is blocked
    await expect(
      deleteFromStore('unitFieldDefinitions', gDef.id)
    ).rejects.toMatchObject({ reason: 'pin_required' });

    // Missing or empty secret rejected
    await expect(
      deleteCustomFieldDefinitionAtomic({
        definitionId: gDef.id,
        valueIds: [makeUnitFieldValueId('unit_a1', gDef.id)],
      })
    ).rejects.toMatchObject({ reason: 'pin_required' });

    // Wrong PIN #1 -> wrong_secret, failedAttempts = 1
    let err1: unknown;
    try {
      await deleteCustomFieldDefinitionAtomic({
        definitionId: gDef.id,
        valueIds: [],
        verificationSecret: '0000',
      });
    } catch (e) {
      err1 = e;
    }
    expect(err1).toBeInstanceOf(GlobalFieldDeleteAuthError);
    expect((err1 as GlobalFieldDeleteAuthError).reason).toBe('wrong_secret');
    expect((err1 as GlobalFieldDeleteAuthError).lockoutState?.failedAttempts).toBe(1);

    // Wrong PIN #2 -> triggers cooldown lockout (2s)
    let err2: unknown;
    try {
      await deleteCustomFieldDefinitionAtomic({
        definitionId: gDef.id,
        valueIds: [],
        verificationSecret: '9999',
      });
    } catch (e) {
      err2 = e;
    }
    expect(err2).toBeInstanceOf(GlobalFieldDeleteAuthError);
    expect((err2 as GlobalFieldDeleteAuthError).reason).toBe('locked_out');
    expect((err2 as GlobalFieldDeleteAuthError).remainingSeconds).toBeGreaterThan(0);

    // Persisted lockout blocks even the CORRECT PIN while cooldown is active
    await expect(
      deleteCustomFieldDefinitionAtomic({
        definitionId: gDef.id,
        valueIds: [],
        verificationSecret: '4829',
      })
    ).rejects.toMatchObject({ reason: 'locked_out' });

    // Everything must still exist untouched after failures/lockout
    let data = await loadAllAppData();
    expect(data.unitFieldDefinitions.map((d) => d.id)).toContain(gDef.id);
    expect(data.unitFieldValues.filter((v) => v.fieldId === gDef.id).length).toBe(2);

    // Unit-specific field STILL deletes cleanly with confirmation only (no PIN needed)
    await deleteCustomFieldDefinitionAtomic({
      definitionId: uDef.id,
      valueIds: [makeUnitFieldValueId('unit_a1', uDef.id)],
    });
    data = await loadAllAppData();
    expect(data.unitFieldDefinitions.some((d) => d.id === uDef.id)).toBe(false);
    expect(data.unitFieldValues.some((v) => v.fieldId === uDef.id)).toBe(false);

    // Simulate cooldown expiry without clearing failedAttempts, then verify with correct PIN
    const pubNow = await loadPublicSettings();
    clearPinLockoutState();
    await loadPublicSettings().then(async (p) => {
      const { savePublicSettings } = await import('../src/db/indexedDb');
      await savePublicSettings({
        ...p,
        pinLockout: {
          failedAttempts: pubNow.pinLockout?.failedAttempts || 2,
          lockedUntilMs: Date.now() - 1000,
          lastFailedAtMs: Date.now() - 5000,
        },
      });
    });

    await deleteCustomFieldDefinitionAtomic({
      definitionId: gDef.id,
      valueIds: [],
      verificationSecret: '4829',
    });

    // Global field + all its values across all units are deleted and lockout cleared
    data = await loadAllAppData();
    expect(data.unitFieldDefinitions.some((d) => d.id === gDef.id)).toBe(false);
    expect(data.unitFieldValues.some((v) => v.fieldId === gDef.id)).toBe(false);
    const pubAfter = await loadPublicSettings();
    expect(pubAfter.pinLockout).toBeNull();
    expect(loadPinLockoutState(pubAfter.pinLockout).failedAttempts).toBe(0);
  });

  test('13. Global field deletion also verifies 10+ character app passphrase and renders masked verification dialog', async () => {
    const passphrase = 'AmarBari#Passphrase2026';
    const { pinHash, encryptionMeta } = await initializeEncryptionWithSecret(
      passphrase,
      'passphrase'
    );
    await commitInitialEncryptionSetup({
      ...DEFAULT_PUBLIC_SETTINGS,
      pinHash,
      encryptionMeta,
    });

    const prop: Property = {
      id: 'prop_pass',
      name: 'Passphrase House',
      address: 'Gulshan, Dhaka',
      createdAt: '2026-12-01T00:00:00.000Z',
    };
    const unit: Unit = {
      id: 'unit_p1',
      propertyId: prop.id,
      name: 'P1',
      sortOrder: 0,
      isHidden: false,
    };
    const settings = await loadAllAppData().then((d) => d.settings);
    await completeBuildingSetupAtomic({
      property: prop,
      units: [unit],
      nextSettings: {
        ...settings,
        setupCompleted: true,
        activePropertyId: prop.id,
      },
    });

    const gDef: UnitFieldDefinition = {
      id: 'ufdef_g_pass',
      name: 'Titas Account',
      scope: 'global',
      sortOrder: 0,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    };
    await putInStore('unitFieldDefinitions', gDef);
    await putInStore('unitFieldValues', {
      id: makeUnitFieldValueId('unit_p1', gDef.id),
      unitId: 'unit_p1',
      fieldId: gDef.id,
      value: 'TG-0091',
      updatedAt: '2026-12-01T00:00:00.000Z',
    });

    // Dialog renders masked input for passphrase and PIN modes cleanly
    const htmlPass = renderToStaticMarkup(
      React.createElement(VerifyGlobalFieldDeleteDialog, {
        open: true,
        lang: 'en',
        field: gDef,
        secretKind: 'passphrase',
        onCancel: () => {},
        onVerifyAndConfirm: async () => {},
      })
    );
    expect(htmlPass).toContain('type="password"');
    expect(htmlPass).toContain('Titas Account');
    expect(htmlPass).toContain('Verify to Delete Global Field');

    const htmlPin = renderToStaticMarkup(
      React.createElement(VerifyGlobalFieldDeleteDialog, {
        open: true,
        lang: 'en',
        field: gDef,
        secretKind: 'pin4',
        onCancel: () => {},
        onVerifyAndConfirm: async () => {},
      })
    );
    expect(htmlPin).toContain('type="password"');
    expect(htmlPin).toContain('inputMode="numeric"');

    // Wrong passphrase rejected
    await expect(
      deleteCustomFieldDefinitionAtomic({
        definitionId: gDef.id,
        valueIds: [makeUnitFieldValueId('unit_p1', gDef.id)],
        verificationSecret: 'WrongPassphrase!123',
      })
    ).rejects.toMatchObject({ reason: 'wrong_secret' });

    // Correct passphrase deletes global field + value
    await deleteCustomFieldDefinitionAtomic({
      definitionId: gDef.id,
      valueIds: [makeUnitFieldValueId('unit_p1', gDef.id)],
      verificationSecret: passphrase,
    });
    const after = await loadAllAppData();
    expect(after.unitFieldDefinitions).toEqual([]);
    expect(after.unitFieldValues).toEqual([]);
  });

  test('14. Cascade deletions enforce scope/ownership checks, reject global or foreign fields atomically, and preserve Undo', async () => {
    await seedTwoBuildingDevice();

    const gDef: UnitFieldDefinition = {
      id: 'ufdef_g_cascade',
      name: 'DESCO Account',
      scope: 'global',
      sortOrder: 0,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    };
    const uA1Def: UnitFieldDefinition = {
      id: 'ufdef_u_a1_cascade',
      name: 'A1 Intercom',
      scope: 'unit',
      unitId: 'unit_a1',
      sortOrder: 1,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    };
    const uA2Def: UnitFieldDefinition = {
      id: 'ufdef_u_a2_cascade',
      name: 'A2 Parking',
      scope: 'unit',
      unitId: 'unit_a2',
      sortOrder: 2,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    };
    const uB1Def: UnitFieldDefinition = {
      id: 'ufdef_u_b1_cascade',
      name: 'B1 Sub-meter',
      scope: 'unit',
      unitId: 'unit_b1',
      sortOrder: 3,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    };

    for (const def of [gDef, uA1Def, uA2Def, uB1Def]) {
      await putInStore('unitFieldDefinitions', def);
    }

    const valA1Global = makeUnitFieldValueId('unit_a1', gDef.id);
    const valA2Global = makeUnitFieldValueId('unit_a2', gDef.id);
    const valB1Global = makeUnitFieldValueId('unit_b1', gDef.id);
    const valA1Unit = makeUnitFieldValueId('unit_a1', uA1Def.id);
    const valA2Unit = makeUnitFieldValueId('unit_a2', uA2Def.id);
    const valB1Unit = makeUnitFieldValueId('unit_b1', uB1Def.id);

    await putInStore('unitFieldValues', {
      id: valA1Global,
      unitId: 'unit_a1',
      fieldId: gDef.id,
      value: 'D-A1',
      updatedAt: '2026-12-01T00:00:00.000Z',
    });
    await putInStore('unitFieldValues', {
      id: valA2Global,
      unitId: 'unit_a2',
      fieldId: gDef.id,
      value: 'D-A2',
      updatedAt: '2026-12-01T00:00:00.000Z',
    });
    await putInStore('unitFieldValues', {
      id: valB1Global,
      unitId: 'unit_b1',
      fieldId: gDef.id,
      value: 'D-B1',
      updatedAt: '2026-12-01T00:00:00.000Z',
    });
    await putInStore('unitFieldValues', {
      id: valA1Unit,
      unitId: 'unit_a1',
      fieldId: uA1Def.id,
      value: '101',
      updatedAt: '2026-12-01T00:00:00.000Z',
    });
    await putInStore('unitFieldValues', {
      id: valA2Unit,
      unitId: 'unit_a2',
      fieldId: uA2Def.id,
      value: 'P-02',
      updatedAt: '2026-12-01T00:00:00.000Z',
    });
    await putInStore('unitFieldValues', {
      id: valB1Unit,
      unitId: 'unit_b1',
      fieldId: uB1Def.id,
      value: 'SM-B1',
      updatedAt: '2026-12-01T00:00:00.000Z',
    });

    const initial = await loadAllAppData();

    // 1. Passing a global field ID to deleteUnitCascadeAtomic is rejected & touches nothing
    await expect(
      deleteUnitCascadeAtomic({
        unitId: 'unit_a2',
        unitFieldDefinitionIds: [gDef.id],
        unitFieldValueIds: [valA2Unit],
      })
    ).rejects.toMatchObject({
      name: 'GlobalFieldDeleteAuthError',
      reason: 'pin_required',
    });

    // 2. Passing another unit's custom field ID to deleteUnitCascadeAtomic is rejected & touches nothing
    await expect(
      deleteUnitCascadeAtomic({
        unitId: 'unit_a2',
        unitFieldDefinitionIds: [uA1Def.id],
        unitFieldValueIds: [valA2Unit],
      })
    ).rejects.toThrow();

    // 3. Passing another unit's value ID to deleteUnitCascadeAtomic is rejected & touches nothing
    await expect(
      deleteUnitCascadeAtomic({
        unitId: 'unit_a2',
        unitFieldDefinitionIds: [uA2Def.id],
        unitFieldValueIds: [valA1Global],
      })
    ).rejects.toThrow();

    // 4. Passing a global field ID to deletePropertyCascadeAtomic is rejected & touches nothing
    await expect(
      deletePropertyCascadeAtomic({
        propertyId: 'prop_2',
        unitIds: ['unit_b1'],
        leaseIds: [],
        termsHistoryIds: [],
        monthlyChargeIds: [],
        paymentIds: [],
        orphanTenantIds: [],
        unitFieldDefinitionIds: [gDef.id],
        unitFieldValueIds: [valB1Unit],
        nextSettings: initial.settings,
      })
    ).rejects.toMatchObject({
      name: 'GlobalFieldDeleteAuthError',
      reason: 'pin_required',
    });

    // 5. Passing a unit-specific field from another property to deletePropertyCascadeAtomic is rejected & touches nothing
    await expect(
      deletePropertyCascadeAtomic({
        propertyId: 'prop_2',
        unitIds: ['unit_b1'],
        leaseIds: [],
        termsHistoryIds: [],
        monthlyChargeIds: [],
        paymentIds: [],
        orphanTenantIds: [],
        unitFieldDefinitionIds: [uA1Def.id],
        unitFieldValueIds: [valB1Unit],
        nextSettings: initial.settings,
      })
    ).rejects.toThrow();

    // 6. Passing a unit from another property in unitIds to deletePropertyCascadeAtomic is rejected
    await expect(
      deletePropertyCascadeAtomic({
        propertyId: 'prop_2',
        unitIds: ['unit_a1'],
        leaseIds: [],
        termsHistoryIds: [],
        monthlyChargeIds: [],
        paymentIds: [],
        orphanTenantIds: [],
        unitFieldDefinitionIds: [uB1Def.id],
        unitFieldValueIds: [valB1Unit],
        nextSettings: initial.settings,
      })
    ).rejects.toThrow();

    // Verify zero records were altered by any of the rejected operations
    let state = await loadAllAppData();
    expect(state.properties.length).toBe(2);
    expect(state.units.length).toBe(3);
    expect(state.unitFieldDefinitions.length).toBe(4);
    expect(state.unitFieldValues.length).toBe(6);

    // 7. Valid unit deletion removes only unit_a2's own field/values and preserves global def & other units
    const unitA2 = state.units.find((u) => u.id === 'unit_a2')!;
    const a2DeletedVals = state.unitFieldValues.filter(
      (v) => v.unitId === 'unit_a2'
    );
    await deleteUnitCascadeAtomic({
      unitId: 'unit_a2',
      unitFieldDefinitionIds: [uA2Def.id],
      unitFieldValueIds: a2DeletedVals.map((v) => v.id),
    });

    state = await loadAllAppData();
    expect(state.units.some((u) => u.id === 'unit_a2')).toBe(false);
    expect(state.unitFieldDefinitions.some((d) => d.id === uA2Def.id)).toBe(false);
    expect(state.unitFieldValues.some((v) => v.unitId === 'unit_a2')).toBe(false);
    expect(state.unitFieldDefinitions.some((d) => d.id === gDef.id)).toBe(true);
    expect(state.unitFieldDefinitions.some((d) => d.id === uA1Def.id)).toBe(true);
    expect(state.unitFieldValues.some((v) => v.id === valA1Global)).toBe(true);

    // 8. Undo restores unit_a2, its unit-specific definition, and its saved values cleanly
    await restoreUnitCascadeAtomic({
      unit: unitA2,
      unitFieldDefinitions: [uA2Def],
      unitFieldValues: a2DeletedVals,
    });
    state = await loadAllAppData();
    expect(state.units.some((u) => u.id === 'unit_a2')).toBe(true);
    expect(state.unitFieldDefinitions.some((d) => d.id === uA2Def.id)).toBe(true);
    expect(state.unitFieldValues.some((v) => v.id === valA2Global && v.value === 'D-A2')).toBe(true);
    expect(state.unitFieldValues.some((v) => v.id === valA2Unit && v.value === 'P-02')).toBe(true);

    // 9. Valid property deletion removes prop_2's unit-specific fields/values while keeping global def & prop_1 intact
    await deletePropertyCascadeAtomic({
      propertyId: 'prop_2',
      unitIds: ['unit_b1'],
      leaseIds: [],
      termsHistoryIds: [],
      monthlyChargeIds: [],
      paymentIds: [],
      orphanTenantIds: [],
      unitFieldDefinitionIds: [uB1Def.id],
      unitFieldValueIds: [valB1Global, valB1Unit],
      nextSettings: state.settings,
    });

    state = await loadAllAppData();
    expect(state.properties.map((p) => p.id)).toEqual(['prop_1']);
    expect(state.units.some((u) => u.id === 'unit_b1')).toBe(false);
    expect(state.unitFieldDefinitions.some((d) => d.id === uB1Def.id)).toBe(false);
    expect(state.unitFieldValues.some((v) => v.unitId === 'unit_b1')).toBe(false);
    expect(state.unitFieldDefinitions.some((d) => d.id === gDef.id)).toBe(true);
    expect(state.unitFieldDefinitions.some((d) => d.id === uA1Def.id)).toBe(true);
    expect(state.unitFieldDefinitions.some((d) => d.id === uA2Def.id)).toBe(true);
  });
});
