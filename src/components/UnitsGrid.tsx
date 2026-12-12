import React, { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Eye,
  EyeOff,
  History,
  Pencil,
  Plus,
  Settings2,
  SlidersHorizontal,
  Trash2,
  UserPlus,
} from 'lucide-react';
import type {
  GridColumns,
  Language,
  LockSecretKind,
  MonthlyUnitLedger,
  PinLockoutState,
  Unit,
  UnitFieldDefinition,
  UnitFieldScope,
  UnitFieldValue,
} from '../types/ledger';
import {
  formatMonthLabel,
  formatNumber,
  formatShortMonthLabel,
  formatTaka,
  t,
} from '../i18n/translations';
import { StatusBadge } from './StatusBadge';
import { ConfirmDialog } from './ConfirmDialog';
import {
  AddCustomFieldDialog,
  UnitCustomFieldsModal,
} from './UnitCustomFieldsSection';
import { getFieldsForUnit } from '../utils/unitCustomFields';

interface UnitsGridProps {
  lang: Language;
  banglaNumerals: boolean;
  month: string;
  currentMonthKey: string;
  onChangeMonth: (delta: number) => void;
  onJumpToCurrentMonth: () => void;
  units: Unit[];
  ledgersByUnitId: Map<string, MonthlyUnitLedger>;
  unitsWithHistory: Set<string>;
  pastLeaseCountByUnitId: Map<string, number>;
  unitFieldDefinitions: UnitFieldDefinition[];
  unitFieldValues: UnitFieldValue[];
  secretKind?: LockSecretKind;
  pinLockout?: PinLockoutState | null;
  gridColumns: GridColumns;
  onChangeGridColumns: (cols: GridColumns) => void;
  onSelectOccupiedUnit: (unitId: string) => void;
  onAddTenantToUnit: (unitId: string) => void;
  onOpenPastTenants: (unitId: string) => void;
  onAddUnit: (name: string) => Promise<void>;
  onRenameUnit: (unitId: string, newName: string) => Promise<void>;
  onDeleteUnit: (unitId: string) => Promise<void>;
  onToggleHideUnit: (unitId: string, hidden: boolean) => Promise<void>;
  onAddCustomField: (params: {
    scope: UnitFieldScope;
    unitId?: string;
    name: string;
  }) => Promise<void>;
  onRenameCustomField: (fieldId: string, newName: string) => Promise<void>;
  onDeleteCustomField: (
    fieldId: string,
    verificationSecret?: string
  ) => Promise<void>;
  onSaveCustomFieldValue: (
    unitId: string,
    fieldId: string,
    value: string
  ) => Promise<void>;
}

const MIN_COLS = 1;
const MAX_COLS = 8;

function clampCols(n: number): number {
  if (!Number.isFinite(n)) return 3;
  return Math.min(MAX_COLS, Math.max(MIN_COLS, Math.round(n)));
}

export const UnitsGrid: React.FC<UnitsGridProps> = ({
  lang,
  banglaNumerals,
  month,
  currentMonthKey,
  onChangeMonth,
  onJumpToCurrentMonth,
  units,
  ledgersByUnitId,
  unitsWithHistory,
  pastLeaseCountByUnitId,
  unitFieldDefinitions,
  unitFieldValues,
  secretKind = 'pin4',
  pinLockout = null,
  gridColumns,
  onChangeGridColumns,
  onSelectOccupiedUnit,
  onAddTenantToUnit,
  onOpenPastTenants,
  onAddUnit,
  onRenameUnit,
  onDeleteUnit,
  onToggleHideUnit,
  onAddCustomField,
  onRenameCustomField,
  onDeleteCustomField,
  onSaveCustomFieldValue,
}) => {
  const safeCols = clampCols(gridColumns || 3);
  const [colsInput, setColsInput] = useState(String(safeCols));
  const [manageMode, setManageMode] = useState(false);
  const [showHidden, setShowHidden] = useState(false);

  useEffect(() => {
    setColsInput(String(safeCols));
  }, [safeCols]);

  // Add unit modal
  const [showAddUnitModal, setShowAddUnitModal] = useState(false);
  const [newUnitName, setNewUnitName] = useState('');

  // Rename modal
  const [renamingUnit, setRenamingUnit] = useState<Unit | null>(null);
  const [renameValue, setRenameValue] = useState('');

  // Custom fields modals
  const [showAddGlobalFieldModal, setShowAddGlobalFieldModal] = useState(false);
  const [managingFieldsUnitId, setManagingFieldsUnitId] = useState<
    string | null
  >(null);
  const managingFieldsUnit = managingFieldsUnitId
    ? units.find((u) => u.id === managingFieldsUnitId) || null
    : null;

  // Confirm delete / hide
  const [confirmUnitAction, setConfirmUnitAction] = useState<{
    unit: Unit;
    mode: 'delete' | 'hide';
  } | null>(null);

  const visibleUnits = units.filter((u) => (showHidden ? true : !u.isHidden));
  const hiddenCount = units.filter((u) => u.isHidden).length;

  const isTwoOrLessCol = safeCols <= 2;
  const isThreeCol = safeCols === 3;
  const isDense = safeCols >= 4;
  const showPhoneSmallNote = safeCols >= 5;

  const gridGapClass = isTwoOrLessCol
    ? 'gap-3 sm:gap-4'
    : isThreeCol
      ? 'gap-2 sm:gap-4'
      : 'gap-1 sm:gap-3';

  const cardPadding = isTwoOrLessCol
    ? 'p-3.5 sm:p-4'
    : isThreeCol
      ? 'p-2 sm:p-4'
      : 'p-1.5 sm:p-3';

  const unitTitleClass = isTwoOrLessCol
    ? 'text-2xl font-bold leading-tight'
    : isThreeCol
      ? 'text-lg sm:text-2xl font-bold leading-tight'
      : 'text-sm sm:text-xl font-bold leading-tight';

  const tenantNameClass = isTwoOrLessCol
    ? 'text-lg font-semibold leading-snug line-clamp-2'
    : isThreeCol
      ? 'text-[13px] sm:text-lg font-semibold leading-snug line-clamp-2'
      : 'text-[11px] sm:text-base font-semibold leading-tight line-clamp-2';

  const badgeSize = isTwoOrLessCol ? 'default' : isThreeCol ? 'compact' : 'micro';

  const handleColsInputChange = (val: string) => {
    setColsInput(val);
    const parsed = Number(val);
    if (val.trim() !== '' && Number.isFinite(parsed) && parsed >= MIN_COLS && parsed <= MAX_COLS) {
      onChangeGridColumns(Math.round(parsed));
    }
  };

  const handleColsBlur = () => {
    const parsed = Number(colsInput);
    if (colsInput.trim() === '' || !Number.isFinite(parsed)) {
      setColsInput(String(safeCols));
      return;
    }
    const clamped = clampCols(parsed);
    setColsInput(String(clamped));
    onChangeGridColumns(clamped);
  };

  const handleStepCols = (delta: number) => {
    const next = clampCols(safeCols + delta);
    setColsInput(String(next));
    onChangeGridColumns(next);
  };

  const handleSaveNewUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUnitName.trim()) return;
    await onAddUnit(newUnitName.trim());
    setNewUnitName('');
    setShowAddUnitModal(false);
  };

  const handleSaveRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingUnit || !renameValue.trim()) return;
    await onRenameUnit(renamingUnit.id, renameValue.trim());
    setRenamingUnit(null);
    setRenameValue('');
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Month Switcher (Previous / Short Month / Next) */}
      <div className="rounded-2xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] p-2.5 sm:p-4 space-y-2 overflow-hidden">
        <div className="flex items-center justify-between gap-1.5 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={() => onChangeMonth(-1)}
            className="min-h-[56px] px-2.5 sm:px-4 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] font-bold text-[15px] sm:text-lg flex items-center gap-1 shrink-0"
          >
            <ChevronLeft className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" aria-hidden="true" />
            <span>{t(lang, 'previousMonth')}</span>
          </button>

          <h2 className="text-lg sm:text-2xl font-bold text-center leading-tight min-w-0 px-1 whitespace-nowrap">
            <span className="sm:hidden">
              {formatShortMonthLabel(month, lang, banglaNumerals)}
            </span>
            <span className="hidden sm:inline">
              {formatMonthLabel(month, lang, banglaNumerals)}
            </span>
          </h2>

          <button
            type="button"
            onClick={() => onChangeMonth(1)}
            className="min-h-[56px] px-2.5 sm:px-4 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] font-bold text-[15px] sm:text-lg flex items-center gap-1 shrink-0"
          >
            <span>{t(lang, 'nextMonth')}</span>
            <ChevronRight className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" aria-hidden="true" />
          </button>
        </div>

        {month !== currentMonthKey && (
          <div className="flex justify-center">
            <button
              type="button"
              onClick={onJumpToCurrentMonth}
              className="min-h-[48px] px-4 rounded-xl border border-[var(--accent-primary)] bg-[var(--status-paid-bg)] text-[var(--status-paid-text)] font-bold text-base"
            >
              {t(lang, 'currentMonthBtn')}:{' '}
              {formatShortMonthLabel(currentMonthKey, lang, banglaNumerals)}
            </button>
          </div>
        )}
      </div>

      {hiddenCount > 0 && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setShowHidden(!showHidden)}
            className="min-h-[56px] px-4 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] font-semibold text-lg flex items-center gap-2"
          >
            {showHidden ? (
              <EyeOff className="w-5 h-5" aria-hidden="true" />
            ) : (
              <Eye className="w-5 h-5" aria-hidden="true" />
            )}
            <span>
              {t(lang, 'showHiddenUnits')} (
              {formatNumber(hiddenCount, banglaNumerals)})
            </span>
          </button>
        </div>
      )}

      {/* Units Grid */}
      <div
        className={`grid ${gridGapClass}`}
        style={{ gridTemplateColumns: `repeat(${safeCols}, minmax(0, 1fr))` }}
      >
        {visibleUnits.map((unit) => {
          const ledger = ledgersByUnitId.get(unit.id);
          const hasHistory = unitsWithHistory.has(unit.id);

          return (
            <div
              key={unit.id}
              className={`rounded-2xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] flex flex-col justify-between min-w-0 overflow-hidden ${cardPadding} ${
                unit.isHidden ? 'opacity-65' : ''
              }`}
            >
              {/* Unit Title & Content */}
              {ledger ? (
                <button
                  type="button"
                  disabled={manageMode}
                  onClick={() => onSelectOccupiedUnit(unit.id)}
                  className="text-left w-full flex flex-col gap-1.5 sm:gap-2 min-h-[104px] sm:min-h-[120px] min-w-0 focus-visible:rounded-xl"
                >
                  <div className="w-full min-w-0">
                    <span className={`${unitTitleClass} block truncate`}>
                      {unit.name}
                    </span>
                  </div>
                  <p
                    className={`${tenantNameClass} text-[var(--text-primary)] w-full min-w-0`}
                  >
                    {ledger.tenant.name}
                  </p>
                  <div className="mt-auto pt-1.5 w-full flex flex-col gap-1 items-start min-w-0">
                    <StatusBadge
                      status={ledger.status}
                      lang={lang}
                      size={badgeSize}
                    />
                    {!isDense && ledger.remainingDue > 0 && (
                      <span
                        className={`font-bold text-[var(--status-unpaid-text)] tabular-nums whitespace-nowrap ${
                          isTwoOrLessCol ? 'text-base' : 'text-[13px] sm:text-base'
                        }`}
                      >
                        {formatTaka(ledger.remainingDue, banglaNumerals)}
                      </span>
                    )}
                  </div>
                </button>
              ) : (
                <div className="flex flex-col justify-between gap-2 min-h-[104px] sm:min-h-[120px] min-w-0">
                  <div className="min-w-0">
                    <div className={`${unitTitleClass} truncate`}>
                      {unit.name}
                    </div>
                    <p
                      className={`text-[var(--text-secondary)] font-semibold mt-0.5 ${
                        isTwoOrLessCol
                          ? 'text-lg'
                          : isThreeCol
                            ? 'text-sm sm:text-lg'
                            : 'text-[11px] sm:text-base'
                      }`}
                    >
                      {t(lang, 'vacant')}
                    </p>
                  </div>
                  {!manageMode && !unit.isHidden && (
                    <div className="flex flex-col gap-1.5 w-full">
                      <button
                        type="button"
                        onClick={() => onAddTenantToUnit(unit.id)}
                        className={`w-full rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] font-bold flex items-center justify-center ${
                          isTwoOrLessCol
                            ? 'min-h-[56px] px-3 gap-2 text-base'
                            : isThreeCol
                              ? 'min-h-[52px] sm:min-h-[56px] px-1.5 py-1.5 flex-col sm:flex-row gap-0.5 sm:gap-1.5 text-[12px] sm:text-base leading-tight'
                              : 'min-h-[48px] sm:min-h-[56px] px-1 py-1 flex-col sm:flex-row gap-0.5 sm:gap-1.5 text-[10px] sm:text-sm leading-tight'
                        }`}
                      >
                        <UserPlus
                          className={`${
                            isTwoOrLessCol
                              ? 'w-5 h-5'
                              : 'w-4 h-4 sm:w-5 sm:h-5'
                          } shrink-0`}
                          aria-hidden="true"
                        />
                        <span className="text-center max-w-full">
                          {t(lang, 'addTenantBtn')}
                        </span>
                      </button>

                      {(pastLeaseCountByUnitId.get(unit.id) || 0) > 0 && (
                        <button
                          type="button"
                          onClick={() => onOpenPastTenants(unit.id)}
                          className={`w-full rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] font-bold flex items-center justify-center ${
                            isTwoOrLessCol
                              ? 'min-h-[48px] px-2 gap-1.5 text-sm'
                              : isThreeCol
                                ? 'min-h-[44px] px-1 py-1 gap-1 text-[11px] sm:text-sm leading-tight'
                                : 'min-h-[40px] px-1 py-1 gap-0.5 text-[10px] sm:text-xs leading-tight'
                          }`}
                        >
                          <History
                            className="w-3.5 h-3.5 shrink-0"
                            aria-hidden="true"
                          />
                          <span className="truncate">
                            {t(lang, 'pastTenantsBtn')} (
                            {formatNumber(
                              pastLeaseCountByUnitId.get(unit.id) || 0,
                              banglaNumerals
                            )}
                            )
                          </span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Manage Mode Controls */}
              {manageMode && (
                <div className="mt-3 pt-3 border-t border-[var(--border-subtle)] flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => setManagingFieldsUnitId(unit.id)}
                    className="w-full min-h-[52px] px-2 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] font-bold text-sm sm:text-base flex items-center justify-center gap-1.5"
                  >
                    <SlidersHorizontal
                      className="w-4 h-4 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="truncate">
                      {t(lang, 'customFieldsBtn')}
                      {getFieldsForUnit(unit.id, unitFieldDefinitions).length > 0
                        ? ` (${formatNumber(
                            getFieldsForUnit(unit.id, unitFieldDefinitions).length,
                            banglaNumerals
                          )})`
                        : ''}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setRenamingUnit(unit);
                      setRenameValue(unit.name);
                    }}
                    className="w-full min-h-[52px] px-2 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] font-bold text-sm sm:text-base flex items-center justify-center gap-1.5"
                  >
                    <Pencil className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{t(lang, 'renameUnitBtn')}</span>
                  </button>

                  {unit.isHidden ? (
                    <button
                      type="button"
                      onClick={() => void onToggleHideUnit(unit.id, false)}
                      className="w-full min-h-[52px] px-2 rounded-xl border border-[var(--accent-primary)] bg-[var(--status-paid-bg)] text-[var(--status-paid-text)] font-bold text-sm sm:text-base flex items-center justify-center gap-1.5"
                    >
                      <Eye className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span className="truncate">{t(lang, 'unhideUnitBtn')}</span>
                    </button>
                  ) : hasHistory ? (
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmUnitAction({ unit, mode: 'hide' })
                      }
                      className="w-full min-h-[52px] px-2 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] font-bold text-sm sm:text-base flex items-center justify-center gap-1.5"
                    >
                      <EyeOff className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span className="truncate">{t(lang, 'hideUnitBtn')}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmUnitAction({ unit, mode: 'delete' })
                      }
                      className="w-full min-h-[52px] px-2 rounded-xl border border-[var(--status-unpaid-border)] bg-[var(--status-unpaid-bg)] text-[var(--status-unpaid-text)] font-bold text-sm sm:text-base flex items-center justify-center gap-1.5"
                    >
                      <Trash2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span className="truncate">{t(lang, 'deleteUnitBtn')}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {showPhoneSmallNote && (
        <p className="rounded-xl border border-[var(--status-partly-border)] bg-[var(--status-partly-bg)] text-[var(--status-partly-text)] px-4 py-3 text-base font-semibold">
          {t(lang, 'gridSmallNote')}
        </p>
      )}

      {/* Bottom Toolbar: Per-row number box + Add field to all units + Add & Manage units */}
      <div className="rounded-2xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] p-4 flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col items-start gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor="units-per-row-input"
              className="text-lg font-bold mr-1"
            >
              {t(lang, 'gridPerRow')}
            </label>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safeCols <= MIN_COLS}
                onClick={() => handleStepCols(-1)}
                aria-label={t(lang, 'decreasePerRow')}
                className="min-h-[56px] min-w-[56px] px-3 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] font-bold flex items-center justify-center disabled:opacity-45"
              >
                <ChevronDown className="w-6 h-6" aria-hidden="true" />
              </button>

              <input
                id="units-per-row-input"
                type="number"
                inputMode="numeric"
                min={MIN_COLS}
                max={MAX_COLS}
                value={colsInput}
                onChange={(e) => handleColsInputChange(e.target.value)}
                onBlur={handleColsBlur}
                className="w-20 min-h-[56px] px-2 rounded-xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] text-center text-2xl font-bold tabular-nums"
              />

              <button
                type="button"
                disabled={safeCols >= MAX_COLS}
                onClick={() => handleStepCols(1)}
                aria-label={t(lang, 'increasePerRow')}
                className="min-h-[56px] min-w-[56px] px-3 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] font-bold flex items-center justify-center disabled:opacity-45"
              >
                <ChevronUp className="w-6 h-6" aria-hidden="true" />
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowAddGlobalFieldModal(true)}
            className="min-h-[56px] px-4 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] font-bold text-base sm:text-lg flex items-center gap-2"
          >
            <Plus className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>{t(lang, 'addFieldAllUnitsBtn')}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setShowAddUnitModal(true)}
            className="min-h-[56px] px-4 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] font-bold text-lg flex items-center gap-2"
          >
            <Plus className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>{t(lang, 'addUnitBtn')}</span>
          </button>

          <button
            type="button"
            onClick={() => setManageMode(!manageMode)}
            className={`min-h-[56px] px-4 rounded-xl border font-bold text-lg flex items-center gap-2 ${
              manageMode
                ? 'bg-[var(--accent-primary)] text-[var(--accent-text)] border-[var(--accent-primary)]'
                : 'bg-[var(--bg-subtle)] text-[var(--text-primary)] border-[var(--border-subtle)] hc-border'
            }`}
          >
            <Settings2 className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>
              {manageMode
                ? t(lang, 'doneManagingBtn')
                : t(lang, 'manageUnitsBtn')}
            </span>
          </button>
        </div>
      </div>

      {/* Add Unit Modal */}
      {showAddUnitModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={(e) => void handleSaveNewUnit(e)}
            className="w-full max-w-md rounded-2xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] p-6 shadow-xl space-y-5"
          >
            <h2 className="text-2xl font-bold">{t(lang, 'addUnitBtn')}</h2>
            <div>
              <label className="block text-lg font-bold mb-2">
                {t(lang, 'unitNameLabel')} *
              </label>
              <input
                type="text"
                autoFocus
                required
                value={newUnitName}
                onChange={(e) => setNewUnitName(e.target.value)}
                placeholder="e.g. D4"
                className="w-full min-h-[56px] px-4 rounded-xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] text-xl font-bold"
              />
            </div>
            <div className="flex flex-wrap gap-3 justify-end">
              <button
                type="button"
                onClick={() => setShowAddUnitModal(false)}
                className="min-h-[56px] px-5 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] font-bold text-lg"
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
        </div>
      )}

      {/* Rename Unit Modal */}
      {renamingUnit && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={(e) => void handleSaveRename(e)}
            className="w-full max-w-md rounded-2xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] p-6 shadow-xl space-y-5"
          >
            <h2 className="text-2xl font-bold">{t(lang, 'renameUnitBtn')}</h2>
            <div>
              <label className="block text-lg font-bold mb-2">
                {t(lang, 'unitNameLabel')} *
              </label>
              <input
                type="text"
                autoFocus
                required
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                className="w-full min-h-[56px] px-4 rounded-xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] text-xl font-bold"
              />
            </div>
            <div className="flex flex-wrap gap-3 justify-end">
              <button
                type="button"
                onClick={() => setRenamingUnit(null)}
                className="min-h-[56px] px-5 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] font-bold text-lg"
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
        </div>
      )}

      {/* Confirm Delete or Hide Unit */}
      <ConfirmDialog
        open={!!confirmUnitAction}
        lang={lang}
        title={
          confirmUnitAction?.mode === 'hide'
            ? t(lang, 'hideUnitBtn')
            : t(lang, 'deleteUnitBtn')
        }
        message={
          confirmUnitAction
            ? confirmUnitAction.mode === 'hide'
              ? `${t(lang, 'unitHasHistoryNote')} ${t(
                  lang,
                  'confirmHideUnit'
                ).replace('{name}', confirmUnitAction.unit.name)}`
              : t(lang, 'confirmDeleteUnit').replace(
                  '{name}',
                  confirmUnitAction.unit.name
                )
            : ''
        }
        danger={confirmUnitAction?.mode === 'delete'}
        onCancel={() => setConfirmUnitAction(null)}
        onConfirm={() => {
          if (!confirmUnitAction) return;
          const target = confirmUnitAction;
          setConfirmUnitAction(null);
          if (target.mode === 'hide') {
            void onToggleHideUnit(target.unit.id, true);
          } else {
            void onDeleteUnit(target.unit.id);
          }
        }}
      />

      {/* Global Custom Field Modal ("Add field to all units") */}
      <AddCustomFieldDialog
        open={showAddGlobalFieldModal}
        lang={lang}
        scope="global"
        definitions={unitFieldDefinitions}
        onClose={() => setShowAddGlobalFieldModal(false)}
        onAdd={onAddCustomField}
      />

      {/* Manage Units -> Unit Custom Information Modal (for occupied OR vacant units) */}
      <UnitCustomFieldsModal
        open={!!managingFieldsUnit}
        lang={lang}
        banglaNumerals={banglaNumerals}
        unit={managingFieldsUnit}
        definitions={unitFieldDefinitions}
        values={unitFieldValues}
        secretKind={secretKind}
        pinLockout={pinLockout}
        onClose={() => setManagingFieldsUnitId(null)}
        onAddCustomField={onAddCustomField}
        onRenameCustomField={onRenameCustomField}
        onDeleteCustomField={onDeleteCustomField}
        onSaveCustomFieldValue={onSaveCustomFieldValue}
      />
    </div>
  );
};
