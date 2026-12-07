import React from 'react';
import type { Language, MonthlyUnitLedger } from '../types/ledger';
import {
  formatMonthLabel,
  formatNumber,
  formatTaka,
  getMonthOptions,
  t,
} from '../i18n/translations';
import { getCurrentMonthKey } from '../engine/ledgerEngine';
import { StatusBadge } from './StatusBadge';

interface MonthlyViewProps {
  lang: Language;
  banglaNumerals: boolean;
  month: string;
  onSelectMonth: (monthKey: string) => void;
  ledgers: MonthlyUnitLedger[];
  onSelectUnitForPayment: (unitId: string) => void;
}

export const MonthlyView: React.FC<MonthlyViewProps> = ({
  lang,
  banglaNumerals,
  month,
  onSelectMonth,
  ledgers,
  onSelectUnitForPayment,
}) => {
  const [selectedYearStr, selectedMonthStr] = month.split('-');
  const selectedYear = Number(selectedYearStr) || new Date().getFullYear();
  const currentYear = new Date().getFullYear();
  const currentMonthKey = getCurrentMonthKey();

  const minYear = Math.min(currentYear - 5, selectedYear - 1);
  const maxYear = Math.max(currentYear + 2, selectedYear + 1);
  const years: number[] = [];
  for (let y = minYear; y <= maxYear; y++) {
    years.push(y);
  }

  const monthOptions = getMonthOptions(lang);

  return (
    <div className="space-y-5">
      {/* Month & Year Picker */}
      <div className="rounded-2xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-2xl font-bold">
            {formatMonthLabel(month, lang, banglaNumerals)}
          </h2>
          {month !== currentMonthKey && (
            <button
              type="button"
              onClick={() => onSelectMonth(currentMonthKey)}
              className="min-h-[56px] px-4 rounded-xl border border-[var(--accent-primary)] bg-[var(--status-paid-bg)] text-[var(--status-paid-text)] font-bold text-base"
            >
              {t(lang, 'currentMonthBtn')}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="monthly-picker-month"
              className="block text-base font-bold mb-1"
            >
              {t(lang, 'monthLabel')}
            </label>
            <select
              id="monthly-picker-month"
              value={selectedMonthStr}
              onChange={(e) => onSelectMonth(`${selectedYearStr}-${e.target.value}`)}
              className="w-full min-h-[56px] px-4 rounded-xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] text-xl font-bold"
            >
              {monthOptions.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="monthly-picker-year"
              className="block text-base font-bold mb-1"
            >
              {t(lang, 'yearLabel')}
            </label>
            <select
              id="monthly-picker-year"
              value={selectedYearStr}
              onChange={(e) => onSelectMonth(`${e.target.value}-${selectedMonthStr}`)}
              className="w-full min-h-[56px] px-4 rounded-xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] text-xl font-bold tabular-nums"
            >
              {years.map((y) => (
                <option key={y} value={String(y)}>
                  {formatNumber(y, banglaNumerals)}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <p className="text-lg font-semibold text-[var(--text-secondary)]">
        {t(lang, 'occupiedUnitsCount')}:{' '}
        <span className="font-bold text-[var(--text-primary)] tabular-nums">
          {formatNumber(ledgers.length, banglaNumerals)}
        </span>{' '}
        · {t(lang, 'tapToRecord')}
      </p>

      {ledgers.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] p-8 text-center text-xl text-[var(--text-secondary)]">
          {t(lang, 'noOccupiedUnits')}
        </div>
      ) : (
        <div className="space-y-3">
          {ledgers.map((l) => (
            <button
              key={l.unit.id}
              type="button"
              onClick={() => onSelectUnitForPayment(l.unit.id)}
              className="w-full text-left rounded-2xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] p-4 sm:p-5 hover:opacity-95 active:scale-[0.995] transition-transform"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
                <div className="min-w-0">
                  <h3 className="text-2xl font-bold break-words">
                    {l.unit.name} — {l.tenant.name}
                  </h3>
                  {l.carryIn > 0 && (
                    <p className="text-base font-bold text-[var(--status-unpaid-text)] mt-1 tabular-nums">
                      {t(lang, 'previousDues')}:{' '}
                      {formatTaka(l.carryIn, banglaNumerals)}
                    </p>
                  )}
                  {l.carryIn < 0 && (
                    <p className="text-base font-bold text-[var(--status-paid-text)] mt-1 tabular-nums">
                      {t(lang, 'advanceCredit')}:{' '}
                      {formatTaka(Math.abs(l.carryIn), banglaNumerals)}
                    </p>
                  )}
                </div>
                <StatusBadge status={l.status} lang={lang} />
              </div>

              <div className="grid grid-cols-3 gap-3 pt-3 border-t border-[var(--border-subtle)] text-base sm:text-lg">
                <div>
                  <span className="block text-[var(--text-secondary)] text-sm sm:text-base">
                    {t(lang, 'totalDue')}
                  </span>
                  <span className="font-bold tabular-nums">
                    {formatTaka(l.effectiveDue, banglaNumerals)}
                  </span>
                </div>
                <div>
                  <span className="block text-[var(--text-secondary)] text-sm sm:text-base">
                    {t(lang, 'paidAmount')}
                  </span>
                  <span className="font-bold text-[var(--status-paid-text)] tabular-nums">
                    {formatTaka(l.paidThisMonth, banglaNumerals)}
                  </span>
                </div>
                <div>
                  <span className="block text-[var(--text-secondary)] text-sm sm:text-base">
                    {l.advanceEnding > 0
                      ? t(lang, 'advanceCarried')
                      : t(lang, 'remainingAmount')}
                  </span>
                  <span
                    className={`font-bold tabular-nums ${
                      l.remainingDue > 0
                        ? 'text-[var(--status-unpaid-text)]'
                        : 'text-[var(--status-paid-text)]'
                    }`}
                  >
                    {l.advanceEnding > 0
                      ? formatTaka(l.advanceEnding, banglaNumerals)
                      : formatTaka(l.remainingDue, banglaNumerals)}
                  </span>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
