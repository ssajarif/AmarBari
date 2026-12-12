import type {
  UnitFieldDefinition,
  UnitFieldScope,
  UnitFieldValue,
} from '../types/ledger';

export const UNIT_FIELD_NAME_MAX_LENGTH = 80;
export const UNIT_FIELD_VALUE_MAX_LENGTH = 240;

export function normalizeCustomFieldName(name: string): string {
  return name.trim().toLocaleLowerCase();
}

export function makeUnitFieldDefinitionId(): string {
  return `ufd_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function makeUnitFieldValueId(unitId: string, fieldId: string): string {
  return `${unitId}__${fieldId}`;
}

export function sortUnitFieldDefinitions(
  defs: UnitFieldDefinition[]
): UnitFieldDefinition[] {
  return [...defs].sort((a, b) => {
    if (a.scope !== b.scope) {
      return a.scope === 'global' ? -1 : 1;
    }
    if (a.sortOrder !== b.sortOrder) {
      return a.sortOrder - b.sortOrder;
    }
    const byCreated = a.createdAt.localeCompare(b.createdAt);
    if (byCreated !== 0) return byCreated;
    return a.id.localeCompare(b.id);
  });
}

export function getFieldsForUnit(
  unitId: string,
  definitions: UnitFieldDefinition[]
): UnitFieldDefinition[] {
  const applicable = definitions.filter(
    (def) => def.scope === 'global' || (def.scope === 'unit' && def.unitId === unitId)
  );
  return sortUnitFieldDefinitions(applicable);
}

export function getUnitFieldValueMap(
  unitId: string,
  values: UnitFieldValue[]
): Map<string, UnitFieldValue> {
  const map = new Map<string, UnitFieldValue>();
  for (const val of values) {
    if (val.unitId === unitId) {
      map.set(val.fieldId, val);
    }
  }
  return map;
}

export type CustomFieldNameErrorCode =
  | 'empty'
  | 'too_long'
  | 'duplicate_global'
  | 'duplicate_unit'
  | 'conflicts_with_global';

export function validateCustomFieldName(params: {
  scope: UnitFieldScope;
  unitId?: string;
  rawName: string;
  definitions: UnitFieldDefinition[];
  excludeFieldId?: string;
}):
  | { ok: true; trimmedName: string }
  | { ok: false; errorCode: CustomFieldNameErrorCode; conflictingName?: string } {
  const trimmedName = params.rawName.trim();
  if (trimmedName.length === 0) {
    return { ok: false, errorCode: 'empty' };
  }
  if (trimmedName.length > UNIT_FIELD_NAME_MAX_LENGTH) {
    return { ok: false, errorCode: 'too_long' };
  }

  const normalized = normalizeCustomFieldName(trimmedName);

  if (params.scope === 'global') {
    const dupGlobal = params.definitions.find(
      (def) =>
        def.scope === 'global' &&
        def.id !== params.excludeFieldId &&
        normalizeCustomFieldName(def.name) === normalized
    );
    if (dupGlobal) {
      return {
        ok: false,
        errorCode: 'duplicate_global',
        conflictingName: dupGlobal.name,
      };
    }
    return { ok: true, trimmedName };
  }

  // Unit-specific scope: first check global definitions so we never create
  // a duplicate unit-level copy of an existing global custom field.
  const matchingGlobal = params.definitions.find(
    (def) =>
      def.scope === 'global' &&
      def.id !== params.excludeFieldId &&
      normalizeCustomFieldName(def.name) === normalized
  );
  if (matchingGlobal) {
    return {
      ok: false,
      errorCode: 'conflicts_with_global',
      conflictingName: matchingGlobal.name,
    };
  }

  const dupUnit = params.definitions.find(
    (def) =>
      def.scope === 'unit' &&
      def.unitId === params.unitId &&
      def.id !== params.excludeFieldId &&
      normalizeCustomFieldName(def.name) === normalized
  );
  if (dupUnit) {
    return {
      ok: false,
      errorCode: 'duplicate_unit',
      conflictingName: dupUnit.name,
    };
  }

  return { ok: true, trimmedName };
}
