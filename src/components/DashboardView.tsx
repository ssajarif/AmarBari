import React, { useMemo } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileSpreadsheet,
  Printer,
  Receipt,
} from 'lucide-react';
import { calculateMonthlyUnitLedger } from '../engine/ledgerEngine';
import type {
  DashboardSummary,
  Language,
  Lease,
  LeaseTermsHistory,
  MonthlyCharge,
  MonthlyUnitLedger,
  Payment,
  Property,
  Tenant,
  Unit,
} from '../types/ledger';
import {
  formatDateDDMMYYYY,
  formatMonthLabel,
  formatNumber,
  formatShortMonthLabel,
  formatTaka,
  t,
} from '../i18n/translations';
import {
  buildYearlySummaryData,
  exportMonthlyCsv,
  exportYearlyCsv,
} from '../utils/reportExporter';
import { getNonZeroBreakdownLines } from '../utils/receiptGenerator';
import { StatusBadge } from './StatusBadge';

interface DashboardViewProps {
  lang: Language;
  banglaNumerals: boolean;
  property: Property;
  summary: DashboardSummary;
  monthLedgers: MonthlyUnitLedger[];
  allUnits: Unit[];
  allLeases: Lease[];
  allTenants: Tenant[];
  termsHistory: LeaseTermsHistory[];
  monthlyCharges: MonthlyCharge[];
  allPayments: Payment[];
  onChangeMonth: (delta: number) => void;
  onTapUnpaidUnit: (unitId: string) => void;
  onOpenReceipt: (ledger: MonthlyUnitLedger, payment: Payment) => void;
  onOpenReportModal: (mode: 'monthly' | 'yearly') => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  lang,
  banglaNumerals,
  property,
  summary,
  monthLedgers,
  allUnits,
  allLeases,
  allTenants,
  termsHistory,
  monthlyCharges,
  allPayments,
  onChangeMonth,
  onTapUnpaidUnit,
  onOpenReceipt,
  onOpenReportModal,
}) => {
  const year = summary.month.slice(0, 4);

  const monthReceiptItems = useMemo(() => {
    const ledgerByLeaseId = new Map<string, MonthlyUnitLedger>();
    for (const l of monthLedgers) {
      ledgerByLeaseId.set(l.lease.id, l);
    }

    return allPayments
      .filter((p) => p.propertyId === property.id && p.month === summary.month)
      .sort((a, b) => b.date.localeCompare(a.date))
      .map((payment) => {
        let ledger = ledgerByLeaseId.get(payment.leaseId);
        if (!ledger) {
          const unit = allUnits.find((u) => u.id === payment.unitId);
          const lease = allLeases.find((l) => l.id === payment.leaseId);
          const tenant = lease
            ? allTenants.find((tn) => tn.id === lease.tenantId)
            : undefined;
          if (unit && lease && tenant) {
            ledger = calculateMonthlyUnitLedger({
              unit,
              lease,
              tenant,
              targetMonth: summary.month,
              termsHistory,
              monthlyCharges,
              payments: allPayments,
            });
          }
        }
        return { payment, ledger };
      })
      .filter(
        (x): x is { payment: Payment; ledger: MonthlyUnitLedger } => !!x.ledger
      );
  }, [
    allPayments,
    property.id,
    summary.month,
    monthLedgers,
    allUnits,
    allLeases,
    allTenants,
    termsHistory,
    monthlyCharges,
  ]);

  const handleExportMonthlyCsv = () => {
    exportMonthlyCsv({
      lang,
      property,
      month: summary.month,
      ledgers: monthLedgers,
    });
  };

  const handleExportYearlyCsv = () => {
    const yearly = buildYearlySummaryData({
      propertyId: property.id,
      year,
      units: allUnits,
      leases: allLeases,
      tenants: allTenants,
      termsHistory,
      monthlyCharges,
      payments: allPayments,
    });
    exportYearlyCsv({
      lang,
      property,
      year,
      ...yearly,
    });
  };
  const pct =
    summary.totalDue > 0
      ? Math.min(100, Math.round((summary.totalPaid / summary.totalDue) * 100))
      : 100;

  return (
    <div className="space-y-5">
      {/* Month Switcher */}
      <div className="rounded-2xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] p-2.5 sm:p-4 flex items-center justify-between gap-1.5 sm:gap-3 overflow-hidden">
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
            {formatShortMonthLabel(summary.month, lang, banglaNumerals)}
          </span>
          <span className="hidden sm:inline">
            {formatMonthLabel(summary.month, lang, banglaNumerals)}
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

      {/* Main Collection Progress Card */}
      <div className="rounded-2xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-2xl font-bold">{t(lang, 'collectionProgress')}</h3>
          <span className="text-2xl font-bold tabular-nums text-[var(--accent-primary)]">
            {formatNumber(pct, banglaNumerals)}%
          </span>
        </div>

        {/* Accessible Progress Bar */}
        <div className="w-full h-5 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-subtle)] overflow-hidden">
          <div
            className="h-full bg-[var(--accent-primary)] transition-all duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-4 rounded-xl bg-[var(--bg-subtle)]">
            <span className="block text-base text-[var(--text-secondary)]">
              {t(lang, 'totalDue')}
            </span>
            <span className="text-2xl font-bold tabular-nums">
              {formatTaka(summary.totalDue, banglaNumerals)}
            </span>
          </div>
          <div className="p-4 rounded-xl bg-[var(--status-paid-bg)] text-[var(--status-paid-text)]">
            <span className="block text-base font-semibold">
              {t(lang, 'paidAmount')}
            </span>
            <span className="text-2xl font-bold tabular-nums">
              {formatTaka(summary.totalPaid, banglaNumerals)}
            </span>
          </div>
          <div className="p-4 rounded-xl bg-[var(--status-unpaid-bg)] text-[var(--status-unpaid-text)]">
            <span className="block text-base font-semibold">
              {t(lang, 'totalPending')}
            </span>
            <span className="text-2xl font-bold tabular-nums">
              {formatTaka(summary.totalPending, banglaNumerals)}
            </span>
          </div>
        </div>

        {/* Unit Counts by Status (Icon + Word + Count) */}
        <div className="pt-3 border-t border-[var(--border-subtle)]">
          <h4 className="text-lg font-bold mb-3">
            {t(lang, 'unitStatusBreakdown')}
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3 rounded-xl border border-[var(--status-paid-border)] bg-[var(--status-paid-bg)] text-[var(--status-paid-text)] flex items-center justify-between font-bold text-lg">
              <span className="flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
                <span>{t(lang, 'paid')}</span>
              </span>
              <span className="text-2xl tabular-nums">
                {formatNumber(summary.paidCount, banglaNumerals)}
              </span>
            </div>

            <div className="p-3 rounded-xl border border-[var(--status-partly-border)] bg-[var(--status-partly-bg)] text-[var(--status-partly-text)] flex items-center justify-between font-bold text-lg">
              <span className="flex items-center gap-2">
                <Clock className="w-5 h-5" aria-hidden="true" />
                <span>{t(lang, 'partlyPaid')}</span>
              </span>
              <span className="text-2xl tabular-nums">
                {formatNumber(summary.partlyPaidCount, banglaNumerals)}
              </span>
            </div>

            <div className="p-3 rounded-xl border border-[var(--status-unpaid-border)] bg-[var(--status-unpaid-bg)] text-[var(--status-unpaid-text)] flex items-center justify-between font-bold text-lg">
              <span className="flex items-center gap-2">
                <AlertCircle className="w-5 h-5" aria-hidden="true" />
                <span>{t(lang, 'unpaid')}</span>
              </span>
              <span className="text-2xl tabular-nums">
                {formatNumber(summary.unpaidCount, banglaNumerals)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Previous Dues & YTD Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] p-5">
          <p className="text-lg text-[var(--text-secondary)]">
            {t(lang, 'totalPreviousDuesAll')}
          </p>
          <p className="text-3xl font-bold mt-1 tabular-nums text-[var(--status-unpaid-text)]">
            {formatTaka(summary.totalPreviousDues, banglaNumerals)}
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] p-5">
          <p className="text-lg text-[var(--text-secondary)]">
            {t(lang, 'ytdCollected')}
          </p>
          <p className="text-3xl font-bold mt-1 tabular-nums text-[var(--status-paid-text)]">
            {formatTaka(summary.ytdCollected, banglaNumerals)}
          </p>
        </div>
      </div>

      {/* Unpaid / Pending Units List */}
      <div className="rounded-2xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4">
        <h3 className="text-2xl font-bold">{t(lang, 'unpaidUnitsHeading')}</h3>

        {summary.unpaidLedgers.length === 0 ? (
          <p className="text-lg font-semibold text-[var(--status-paid-text)]">
            {t(lang, 'allPaidMessage')}
          </p>
        ) : (
          <div className="space-y-3">
            {summary.unpaidLedgers.map((l) => (
              <button
                key={l.unit.id}
                type="button"
                onClick={() => onTapUnpaidUnit(l.unit.id)}
                className="w-full min-h-[64px] text-left p-4 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] flex flex-wrap items-center justify-between gap-3"
              >
                <div>
                  <p className="text-xl font-bold">
                    {l.unit.name} — {l.tenant.name}
                  </p>
                  <p className="text-base font-bold text-[var(--status-unpaid-text)] tabular-nums">
                    {t(lang, 'remainingAmount')}:{' '}
                    {formatTaka(l.remainingDue, banglaNumerals)}
                  </p>
                </div>
                <StatusBadge status={l.status} lang={lang} />
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Money Receipts Log */}
      <div className="rounded-2xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-2xl font-bold">{t(lang, 'receiptsLogTitle')}</h3>
          <span className="text-base font-bold text-[var(--text-secondary)] tabular-nums">
            ({formatNumber(monthReceiptItems.length, banglaNumerals)})
          </span>
        </div>

        {monthReceiptItems.length === 0 ? (
          <p className="text-lg text-[var(--text-secondary)]">
            {t(lang, 'noReceiptsThisMonth')}
          </p>
        ) : (
          <div className="space-y-3">
            {monthReceiptItems.map(({ payment, ledger }) => {
              const photoCount = (payment.receiptPhotoIds || []).length;
              const breakdown = getNonZeroBreakdownLines(ledger.terms, lang);

              return (
                <div
                  key={payment.id}
                  className="p-4 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <p className="text-xl font-bold">
                        {ledger.unit.name} — {ledger.tenant.name}
                      </p>
                      <p className="text-lg font-bold text-[var(--status-paid-text)] tabular-nums">
                        {formatTaka(payment.amount, banglaNumerals)}
                      </p>
                      <p className="text-base text-[var(--text-secondary)]">
                        {formatDateDDMMYYYY(payment.date, banglaNumerals)}
                        {payment.note ? ` · ${payment.note}` : ''}
                        {photoCount > 0
                          ? ` · ${formatNumber(photoCount, banglaNumerals)} ${t(
                              lang,
                              'photosCountLabel'
                            )}`
                          : ''}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenReceipt(ledger, payment)}
                      className="min-h-[56px] px-5 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] font-bold text-lg flex items-center gap-2 shrink-0"
                    >
                      <Receipt className="w-5 h-5 shrink-0" aria-hidden="true" />
                      <span>{t(lang, 'receiptBtn')}</span>
                    </button>
                  </div>

                  {breakdown.length > 0 && (
                    <div className="pt-2 border-t border-[var(--border-subtle)] text-base text-[var(--text-secondary)] flex flex-wrap gap-x-4 gap-y-1">
                      <span className="font-bold text-[var(--text-primary)]">
                        {t(lang, 'billBreakdownTitle')}:
                      </span>
                      {breakdown.map((b) => (
                        <span key={b.key} className="tabular-nums">
                          {b.label}:{' '}
                          <strong className="text-[var(--text-primary)]">
                            {formatTaka(b.amount, banglaNumerals)}
                          </strong>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Reports & Export */}
      <div className="rounded-2xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4">
        <h3 className="text-2xl font-bold">{t(lang, 'reportsExportTitle')}</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={handleExportMonthlyCsv}
            className="min-h-[56px] px-4 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] font-bold text-lg flex items-center justify-center gap-2"
          >
            <FileSpreadsheet className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>{t(lang, 'exportMonthlyCsv')}</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenReportModal('monthly')}
            className="min-h-[56px] px-4 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] font-bold text-lg flex items-center justify-center gap-2"
          >
            <Printer className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>{t(lang, 'exportMonthlyPdf')}</span>
          </button>

          <button
            type="button"
            onClick={handleExportYearlyCsv}
            className="min-h-[56px] px-4 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] font-bold text-lg flex items-center justify-center gap-2"
          >
            <FileSpreadsheet className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>{t(lang, 'exportYearlyCsv')}</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenReportModal('yearly')}
            className="min-h-[56px] px-4 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] font-bold text-lg flex items-center justify-center gap-2"
          >
            <Printer className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>{t(lang, 'exportYearlyPdf')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
