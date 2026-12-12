import React, { useEffect, useState } from 'react';
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import type {
  Language,
  Unit,
  UnitFieldDefinition,
  UnitFieldScope,
  UnitFieldValue,
} from '../types/ledger';
import { t } from '../i18n/translations';
import {
  getFieldsForUnit,
  getUnitFieldValueMap,
  UNIT_FIELD_NAME_MAX_LENGTH,
  UNIT_FIELD_VALUE_MAX_LENGTH,
  validateCustomFieldName,
  type CustomFieldNameErrorCode,
} from '../utils/unitCustomFields';
import { ConfirmDialog } from './ConfirmDialog';

function formatFieldError(
  lang: Language,
  code: CustomFieldNameErrorCode,
  conflictingName?: string
): string {
  switch (code) {
    case 'empty':
      return t(lang, 'customFieldErrEmpty');
    case 'too_long':
      return t(lang, 'customFieldErrTooLong');
    case 'duplicate_global':
      return t(lang, 'customFieldErrDuplicateGlobal').replace(
        '{name}',
        conflictingName || ''
      );
    case 'duplicate_unit':
      return t(lang, 'customFieldErrDuplicateUnit').replace(
        '{name}',
        conflictingName || ''
      );
    case 'conflicts_with_global':
      return t(lang, 'customFieldErrConflictsGlobal').replace(
        '{name}',
        conflictingName || ''
      );
  }
}

export interface AddCustomFieldDialogProps {
  open: boolean;
  lang: Language;
  scope: UnitFieldScope;
  unit?: Unit;
  definitions: UnitFieldDefinition[];
  onClose: () => void;
  onAdd: (params: {
    scope: UnitFieldScope;
    unitId?: string;
    name: string;
  }) => Promise<void>;
}

export const AddCustomFieldDialog: React.FC<AddCustomFieldDialogProps> = ({
  open,
  lang,
  scope,
  unit,
  definitions,
  onClose,
  onAdd,
}) => {
  const [name, setName] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setName('');
      setErrorMsg('');
      setSaving(false);
    }
  }, [open, scope, unit?.id]);

  if (!open) return null;

  const title =
    scope === 'global'
      ? t(lang, 'addFieldAllUnitsTitle')
      : t(lang, 'addFieldUnitOnlyTitle');
  const hint =
    scope === 'global'
      ? t(lang, 'customFieldGlobalHint')
      : t(lang, 'customFieldUnitHint').replace('{unit}', unit?.name || '');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateCustomFieldName({
      scope,
      unitId: unit?.id,
      rawName: name,
      definitions,
    });
    if (!check.ok) {
      setErrorMsg(formatFieldError(lang, check.errorCode, check.conflictingName));
      return;
    }

    setSaving(true);
    setErrorMsg('');
    try {
      await onAdd({
        scope,
        ...(scope === 'unit' && unit ? { unitId: unit.id } : {}),
        name: check.trimmedName,
      });
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (
        msg === 'empty' ||
        msg === 'too_long' ||
        msg === 'duplicate_global' ||
        msg === 'duplicate_unit' ||
        msg === 'conflicts_with_global'
      ) {
        setErrorMsg(formatFieldError(lang, msg, name.trim()));
      } else {
        setErrorMsg(t(lang, 'customFieldErrEmpty'));
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-custom-field-title"
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-full max-w-md rounded-2xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] p-6 shadow-xl space-y-4 my-auto"
      >
        <div className="space-y-1">
          <h2 id="add-custom-field-title" className="text-2xl font-bold">
            {title}
          </h2>
          <p className="text-base text-[var(--text-secondary)]">{hint}</p>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl border border-[var(--status-unpaid-border)] bg-[var(--status-unpaid-bg)] text-[var(--status-unpaid-text)] p-3.5 text-base font-bold"
          >
            {errorMsg}
          </div>
        )}

        <div>
          <label
            htmlFor="custom-field-name-input"
            className="block text-lg font-bold mb-2"
          >
            {t(lang, 'customFieldNameLabel')}
          </label>
          <input
            id="custom-field-name-input"
            type="text"
            autoFocus
            maxLength={UNIT_FIELD_NAME_MAX_LENGTH}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (errorMsg) setErrorMsg('');
            }}
            placeholder={t(lang, 'customFieldPlaceholder')}
            className="w-full min-h-[56px] px-4 rounded-xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] text-xl font-semibold"
          />
        </div>

        <div className="flex flex-wrap gap-3 justify-end pt-1">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="min-h-[56px] px-5 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] font-bold text-lg"
          >
            {t(lang, 'cancel')}
          </button>
          <button
            type="submit"
            disabled={saving}
            className="min-h-[56px] px-6 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] font-bold text-lg flex items-center gap-2 disabled:opacity-60"
          >
            <Plus className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>{t(lang, 'addFieldConfirmBtn')}</span>
          </button>
        </div>
      </form>
    </div>
  );
};

interface UnitCustomFieldsSectionProps {
  lang: Language;
  unit: Unit;
  definitions: UnitFieldDefinition[];
  values: UnitFieldValue[];
  embeddedInModal?: boolean;
  onAddCustomField: (params: {
    scope: UnitFieldScope;
    unitId?: string;
    name: string;
  }) => Promise<void>;
  onRenameCustomField: (fieldId: string, newName: string) => Promise<void>;
  onDeleteCustomField: (fieldId: string) => Promise<void>;
  onSaveCustomFieldValue: (
    unitId: string,
    fieldId: string,
    value: string
  ) => Promise<void>;
}

export const UnitCustomFieldsSection: React.FC<UnitCustomFieldsSectionProps> = ({
  lang,
  unit,
  definitions,
  values,
  embeddedInModal = false,
  onAddCustomField,
  onRenameCustomField,
  onDeleteCustomField,
  onSaveCustomFieldValue,
}) => {
  const unitFields = getFieldsForUnit(unit.id, definitions);
  const valueMap = getUnitFieldValueMap(unit.id, values);

  const [editingValueFieldId, setEditingValueFieldId] = useState<string | null>(
    null
  );
  const [editingValueText, setEditingValueText] = useState('');
  const [savingValue, setSavingValue] = useState(false);

  const [showAddUnitFieldModal, setShowAddUnitFieldModal] = useState(false);

  const [renamingField, setRenamingField] =
    useState<UnitFieldDefinition | null>(null);
  const [renameFieldText, setRenameFieldText] = useState('');
  const [renameFieldError, setRenameFieldError] = useState('');
  const [savingRename, setSavingRename] = useState(false);

  const [pendingDeleteField, setPendingDeleteField] =
    useState<UnitFieldDefinition | null>(null);

  useEffect(() => {
    setEditingValueFieldId(null);
    setEditingValueText('');
  }, [unit.id]);

  const handleStartEditValue = (field: UnitFieldDefinition) => {
    setEditingValueFieldId(field.id);
    setEditingValueText(valueMap.get(field.id)?.value ?? '');
  };

  const handleCommitEditValue = async (
    e: React.FormEvent,
    fieldId: string
  ) => {
    e.preventDefault();
    setSavingValue(true);
    try {
      await onSaveCustomFieldValue(unit.id, fieldId, editingValueText);
      setEditingValueFieldId(null);
      setEditingValueText('');
    } finally {
      setSavingValue(false);
    }
  };

  const handleSubmitRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingField) return;
    const check = validateCustomFieldName({
      scope: renamingField.scope,
      unitId: renamingField.unitId,
      rawName: renameFieldText,
      definitions,
      excludeFieldId: renamingField.id,
    });
    if (!check.ok) {
      setRenameFieldError(
        formatFieldError(lang, check.errorCode, check.conflictingName)
      );
      return;
    }

    setSavingRename(true);
    setRenameFieldError('');
    try {
      await onRenameCustomField(renamingField.id, check.trimmedName);
      setRenamingField(null);
      setRenameFieldText('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (
        msg === 'empty' ||
        msg === 'too_long' ||
        msg === 'duplicate_global' ||
        msg === 'duplicate_unit' ||
        msg === 'conflicts_with_global'
      ) {
        setRenameFieldError(formatFieldError(lang, msg, renameFieldText.trim()));
      } else {
        setRenameFieldError(t(lang, 'customFieldErrEmpty'));
      }
    } finally {
      setSavingRename(false);
    }
  };

  const containerClass = embeddedInModal
    ? 'space-y-4'
    : 'rounded-2xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4';

  return (
    <div className={containerClass}>
      {!embeddedInModal && (
        <div className="space-y-1">
          <h3 className="text-2xl font-bold">
            {t(lang, 'customInfoSectionTitle')}
          </h3>
          <p className="text-base text-[var(--text-secondary)]">
            {t(lang, 'customInfoSectionHint')}
          </p>
        </div>
      )}

      {unitFields.length === 0 ? (
        <p className="py-3 text-base text-[var(--text-secondary)]">
          {t(lang, 'customInfoEmpty')}
        </p>
      ) : (
        <div className="divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)]">
          {unitFields.map((field) => {
            const currentVal = valueMap.get(field.id)?.value ?? '';
            const isEditingValue = editingValueFieldId === field.id;
            const scopeText =
              field.scope === 'global'
                ? t(lang, 'customFieldScopeAllUnits')
                : t(lang, 'customFieldScopeThisUnit');

            return (
              <div key={field.id} className="py-3.5 space-y-2.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className="text-lg font-bold break-words">
                        {field.name}
                      </span>
                      <span
                        aria-hidden="true"
                        className="text-sm text-[var(--text-secondary)]"
                      >
                        ·
                      </span>
                      <span className="text-sm font-semibold text-[var(--text-secondary)]">
                        {scopeText}
                      </span>
                    </div>

                    {!isEditingValue && (
                      <p
                        className={`text-xl tabular-nums break-words ${
                          currentVal.length > 0
                            ? 'font-bold text-[var(--text-primary)]'
                            : 'font-normal text-[var(--text-secondary)]'
                        }`}
                      >
                        {currentVal.length > 0
                          ? currentVal
                          : t(lang, 'customFieldEmptyValue')}
                      </p>
                    )}
                  </div>

                  {!isEditingValue && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleStartEditValue(field)}
                        className="min-h-[48px] px-3.5 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] font-bold text-base flex items-center gap-1.5"
                      >
                        <Pencil className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>{t(lang, 'edit')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingField(field);
                          setRenameFieldText(field.name);
                          setRenameFieldError('');
                        }}
                        className="min-h-[48px] px-3.5 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] font-bold text-base"
                      >
                        {t(lang, 'renameUnitBtn')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDeleteField(field)}
                        aria-label={`${t(lang, 'deleteCustomFieldBtn')}: ${field.name}`}
                        className="min-h-[48px] px-3.5 rounded-xl border border-[var(--status-unpaid-border)] bg-[var(--status-unpaid-bg)] text-[var(--status-unpaid-text)] font-bold text-base flex items-center gap-1.5"
                      >
                        <Trash2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>{t(lang, 'deleteCustomFieldBtn')}</span>
                      </button>
                    </div>
                  )}
                </div>

                {isEditingValue && (
                  <form
                    onSubmit={(e) => void handleCommitEditValue(e, field.id)}
                    className="flex flex-wrap items-center gap-2"
                  >
                    <input
                      type="text"
                      autoFocus
                      maxLength={UNIT_FIELD_VALUE_MAX_LENGTH}
                      aria-label={field.name}
                      value={editingValueText}
                      onChange={(e) => setEditingValueText(e.target.value)}
                      placeholder={t(lang, 'customFieldValuePlaceholder')}
                      className="flex-1 min-w-[180px] min-h-[52px] px-3.5 rounded-xl border-2 border-[var(--accent-primary)] bg-[var(--bg-surface)] text-lg font-bold tabular-nums"
                    />
                    <button
                      type="button"
                      disabled={savingValue}
                      onClick={() => {
                        setEditingValueFieldId(null);
                        setEditingValueText('');
                      }}
                      className="min-h-[52px] px-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] font-bold text-base"
                    >
                      {t(lang, 'cancel')}
                    </button>
                    <button
                      type="submit"
                      disabled={savingValue}
                      className="min-h-[52px] px-5 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] font-bold text-base flex items-center gap-1.5 disabled:opacity-60"
                    >
                      <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>{t(lang, 'save')}</span>
                    </button>
                  </form>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div className="pt-1">
        <button
          type="button"
          onClick={() => setShowAddUnitFieldModal(true)}
          className="w-full sm:w-auto min-h-[56px] px-5 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] font-bold text-lg flex items-center justify-center gap-2"
        >
          <Plus className="w-5 h-5 shrink-0" aria-hidden="true" />
          <span>{t(lang, 'addFieldUnitOnlyBtn')}</span>
        </button>
      </div>

      {/* Add Unit-Specific Field Modal */}
      <AddCustomFieldDialog
        open={showAddUnitFieldModal}
        lang={lang}
        scope="unit"
        unit={unit}
        definitions={definitions}
        onClose={() => setShowAddUnitFieldModal(false)}
        onAdd={onAddCustomField}
      />

      {/* Rename Custom Field Modal */}
      {renamingField && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="rename-custom-field-title"
        >
          <form
            onSubmit={(e) => void handleSubmitRename(e)}
            className="w-full max-w-md rounded-2xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] p-6 shadow-xl space-y-4 my-auto"
          >
            <h2 id="rename-custom-field-title" className="text-2xl font-bold">
              {t(lang, 'renameCustomFieldTitle')}
            </h2>

            {renameFieldError && (
              <div
                role="alert"
                className="rounded-xl border border-[var(--status-unpaid-border)] bg-[var(--status-unpaid-bg)] text-[var(--status-unpaid-text)] p-3.5 text-base font-bold"
              >
                {renameFieldError}
              </div>
            )}

            <div>
              <label
                htmlFor="rename-custom-field-input"
                className="block text-lg font-bold mb-2"
              >
                {t(lang, 'customFieldNameLabel')}
              </label>
              <input
                id="rename-custom-field-input"
                type="text"
                autoFocus
                maxLength={UNIT_FIELD_NAME_MAX_LENGTH}
                value={renameFieldText}
                onChange={(e) => {
                  setRenameFieldText(e.target.value);
                  if (renameFieldError) setRenameFieldError('');
                }}
                placeholder={t(lang, 'customFieldPlaceholder')}
                className="w-full min-h-[56px] px-4 rounded-xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] text-xl font-bold"
              />
            </div>

            <div className="flex flex-wrap gap-3 justify-end">
              <button
                type="button"
                disabled={savingRename}
                onClick={() => setRenamingField(null)}
                className="min-h-[56px] px-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] font-bold text-lg"
              >
                {t(lang, 'cancel')}
              </button>
              <button
                type="submit"
                disabled={savingRename}
                className="min-h-[56px] px-6 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] font-bold text-lg disabled:opacity-60"
              >
                {t(lang, 'save')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={!!pendingDeleteField}
        lang={lang}
        danger
        title={t(lang, 'deleteCustomFieldTitle')}
        message={
          pendingDeleteField
            ? pendingDeleteField.scope === 'global'
              ? t(lang, 'confirmDeleteGlobalField').replace(
                  '{name}',
                  pendingDeleteField.name
                )
              : t(lang, 'confirmDeleteUnitField')
                  .replace('{name}', pendingDeleteField.name)
                  .replace('{unit}', unit.name)
            : ''
        }
        confirmLabel={t(lang, 'deleteCustomFieldBtn')}
        onCancel={() => setPendingDeleteField(null)}
        onConfirm={() => {
          const target = pendingDeleteField;
          setPendingDeleteField(null);
          if (target) {
            void onDeleteCustomField(target.id);
          }
        }}
      />
    </div>
  );
};

interface UnitCustomFieldsModalProps {
  open: boolean;
  lang: Language;
  unit: Unit | null;
  definitions: UnitFieldDefinition[];
  values: UnitFieldValue[];
  onClose: () => void;
  onAddCustomField: (params: {
    scope: UnitFieldScope;
    unitId?: string;
    name: string;
  }) => Promise<void>;
  onRenameCustomField: (fieldId: string, newName: string) => Promise<void>;
  onDeleteCustomField: (fieldId: string) => Promise<void>;
  onSaveCustomFieldValue: (
    unitId: string,
    fieldId: string,
    value: string
  ) => Promise<void>;
}

export const UnitCustomFieldsModal: React.FC<UnitCustomFieldsModalProps> = ({
  open,
  lang,
  unit,
  definitions,
  values,
  onClose,
  onAddCustomField,
  onRenameCustomField,
  onDeleteCustomField,
  onSaveCustomFieldValue,
}) => {
  if (!open || !unit) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="unit-custom-fields-modal-title"
    >
      <div className="w-full max-w-xl rounded-2xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] p-5 sm:p-6 shadow-xl space-y-4 my-auto max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <h2
              id="unit-custom-fields-modal-title"
              className="text-2xl font-bold break-words"
            >
              {unit.name} · {t(lang, 'customInfoSectionTitle')}
            </h2>
            <p className="text-sm sm:text-base text-[var(--text-secondary)]">
              {t(lang, 'customInfoSectionHint')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t(lang, 'close')}
            className="min-h-[48px] min-w-[48px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] flex items-center justify-center shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <UnitCustomFieldsSection
          lang={lang}
          unit={unit}
          definitions={definitions}
          values={values}
          embeddedInModal
          onAddCustomField={onAddCustomField}
          onRenameCustomField={onRenameCustomField}
          onDeleteCustomField={onDeleteCustomField}
          onSaveCustomFieldValue={onSaveCustomFieldValue}
        />
      </div>
    </div>
  );
};
