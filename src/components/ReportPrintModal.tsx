import React, { useEffect } from 'react';
import { Printer, X } from 'lucide-react';
import type {
  Language,
  MonthlyUnitLedger,
  Property,
} from '../types/ledger';
import {
  formatMonthLabel,
  formatNumber,
  formatTaka,
  t,
} from '../i18n/translations';
import type {
  YearlyMonthRow,
  YearlyTenantTotal,
  YearlyUnitTotal,
} from '../utils/reportExporter';

interface ReportPrintModalProps {
  lang: Language;
  banglaNumerals: boolean;
  mode: 'monthly' | 'yearly';
  property: Property;
  month: string;
  year: string;
  monthlyLedgers?: MonthlyUnitLedger[];
  yearlyData?: {
    monthRows: YearlyMonthRow[];
    unitTotals: YearlyUnitTotal[];
    tenantTotals?: YearlyTenantTotal[];
    yearCollectedTotal: number;
  };
  onClose: () => void;
}

export const ReportPrintModal: React.FC<ReportPrintModalProps> = ({
  lang,
  banglaNumerals,
  mode,
  property,
  month,
  year,
  monthlyLedgers = [],
  yearlyData,
  onClose,
}) => {
  useEffect(() => {
    document.body.classList.add('has-print-modal');
    return () => {
      document.body.classList.remove('has-print-modal');
    };
  }, []);

  const totalMonthDue = monthlyLedgers.reduce((s, l) => s + l.effectiveDue, 0);
  const totalMonthPaid = monthlyLedgers.reduce((s, l) => s + l.paidThisMonth, 0);
  const totalMonthRemaining = monthlyLedgers.reduce(
    (s, l) => s + l.remainingDue,
    0
  );

  return (
    <div
      className="print-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
    >
      <div className="print-area w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-2xl border-2 border-[var(--border-subtle)] bg-white text-black p-5 sm:p-8 shadow-2xl space-y-6">
        <div className="no-print flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-gray-300">
          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[56px] px-6 rounded-xl bg-[#065F46] text-white font-bold text-lg flex items-center gap-2"
          >
            <Printer className="w-5 h-5" aria-hidden="true" />
            <span>{t(lang, 'printPdfBtn')}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[56px] px-4 rounded-xl border border-gray-400 bg-gray-100 text-black font-bold text-lg flex items-center gap-1.5"
          >
            <X className="w-5 h-5" aria-hidden="true" />
            <span>{t(lang, 'close')}</span>
          </button>
        </div>

        {/* Printable Report Header */}
        <div className="border-b-2 border-black pb-3">
          <h1 className="text-2xl font-bold">{property.name}</h1>
          {property.address && (
            <p className="text-base text-gray-700">{property.address}</p>
          )}
          <h2 className="text-xl font-bold mt-2">
            {mode === 'monthly'
              ? `${t(lang, 'monthlySummaryTitle')} — ${formatMonthLabel(
                  month,
                  lang,
                  banglaNumerals
                )}`
              : `${t(lang, 'yearlySummaryTitle')} — ${formatNumber(
                  year,
                  banglaNumerals
                )}`}
          </h2>
        </div>

        {mode === 'monthly' ? (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-base">
              <thead>
                <tr className="border-b-2 border-black bg-gray-100">
                  <th className="p-2">{lang === 'bn' ? 'ইউনিট' : 'Unit'}</th>
                  <th className="p-2">{t(lang, 'tenantName')}</th>
                  <th className="p-2 text-right">{t(lang, 'thisMonthBill')}</th>
                  <th className="p-2 text-right">{t(lang, 'previousDues')}</th>
                  <th className="p-2 text-right">{t(lang, 'totalDue')}</th>
                  <th className="p-2 text-right">{t(lang, 'paidAmount')}</th>
                  <th className="p-2 text-right">{t(lang, 'remainingAmount')}</th>
                  <th className="p-2">{lang === 'bn' ? 'অবস্থা' : 'Status'}</th>
                </tr>
              </thead>
              <tbody>
                {monthlyLedgers.map((l) => (
                  <tr key={l.unit.id} className="border-b border-gray-300">
                    <td className="p-2 font-bold">{l.unit.name}</td>
                    <td className="p-2">{l.tenant.name}</td>
                    <td className="p-2 text-right tabular-nums">
                      {formatTaka(l.grossCharge, banglaNumerals)}
                    </td>
                    <td className="p-2 text-right tabular-nums">
                      {formatTaka(l.carryIn, banglaNumerals)}
                    </td>
                    <td className="p-2 text-right font-bold tabular-nums">
                      {formatTaka(l.effectiveDue, banglaNumerals)}
                    </td>
                    <td className="p-2 text-right tabular-nums">
                      {formatTaka(l.paidThisMonth, banglaNumerals)}
                    </td>
                    <td className="p-2 text-right font-bold tabular-nums">
                      {formatTaka(l.remainingDue, banglaNumerals)}
                    </td>
                    <td className="p-2">
                      {l.status === 'paid'
                        ? t(lang, 'paid')
                        : l.status === 'partly_paid'
                          ? t(lang, 'partlyPaid')
                          : t(lang, 'unpaid')}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-black font-bold bg-gray-100">
                  <td className="p-2" colSpan={4}>
                    {lang === 'bn' ? 'সর্বমোট' : 'Total'}
                  </td>
                  <td className="p-2 text-right tabular-nums">
                    {formatTaka(totalMonthDue, banglaNumerals)}
                  </td>
                  <td className="p-2 text-right tabular-nums">
                    {formatTaka(totalMonthPaid, banglaNumerals)}
                  </td>
                  <td className="p-2 text-right tabular-nums">
                    {formatTaka(totalMonthRemaining, banglaNumerals)}
                  </td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          yearlyData && (
            <div className="space-y-6">
              <div className="p-4 border-2 border-black bg-gray-50 flex items-center justify-between text-xl font-bold">
                <span>{t(lang, 'ytdCollected')}</span>
                <span className="tabular-nums">
                  {formatTaka(yearlyData.yearCollectedTotal, banglaNumerals)}
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-base">
                  <thead>
                    <tr className="border-b-2 border-black bg-gray-100">
                      <th className="p-2">{lang === 'bn' ? 'মাস' : 'Month'}</th>
                      <th className="p-2 text-right">{t(lang, 'totalDue')}</th>
                      <th className="p-2 text-right">{t(lang, 'paidAmount')}</th>
                      <th className="p-2 text-right">
                        {t(lang, 'totalPending')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {yearlyData.monthRows.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="p-3 text-center text-gray-600">
                          {t(lang, 'noMonthsRecordedYet')}
                        </td>
                      </tr>
                    ) : (
                      yearlyData.monthRows.map((r) => (
                        <tr key={r.month} className="border-b border-gray-300">
                          <td className="p-2 font-semibold">
                            {formatMonthLabel(r.month, lang, banglaNumerals)}
                            {r.isFutureMonth ? (
                              <span className="ml-2 text-xs font-bold uppercase px-1.5 py-0.5 rounded bg-gray-200 text-gray-800">
                                {t(lang, 'upcomingMonthTag')}
                              </span>
                            ) : null}
                          </td>
                          <td className="p-2 text-right tabular-nums">
                            {formatTaka(r.totalDue, banglaNumerals)}
                          </td>
                          <td className="p-2 text-right font-bold tabular-nums">
                            {formatTaka(r.totalPaid, banglaNumerals)}
                          </td>
                          <td className="p-2 text-right tabular-nums">
                            {formatTaka(r.totalPending, banglaNumerals)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <div className="overflow-x-auto">
                <h3 className="text-lg font-bold mb-2">
                  {lang === 'bn'
                    ? 'ইউনিট অনুযায়ী বার্ষিক আদায়'
                    : 'Collected by Unit'}
                </h3>
                <table className="w-full border-collapse text-left text-base">
                  <thead>
                    <tr className="border-b-2 border-black bg-gray-100">
                      <th className="p-2">
                        {lang === 'bn' ? 'ইউনিট' : 'Unit'}
                      </th>
                      <th className="p-2">
                        {lang === 'bn' ? 'ভাড়াটিয়া(গণ)' : 'Tenant(s)'}
                      </th>
                      <th className="p-2 text-right">
                        {t(lang, 'paidAmount')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {yearlyData.unitTotals.map((u) => (
                      <tr
                        key={u.unitId || u.unitName}
                        className="border-b border-gray-300"
                      >
                        <td className="p-2 font-bold">{u.unitName}</td>
                        <td className="p-2">{u.tenantName}</td>
                        <td className="p-2 text-right font-bold tabular-nums">
                          {formatTaka(u.totalPaidInYear, banglaNumerals)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {yearlyData.tenantTotals && yearlyData.tenantTotals.length > 0 && (
                <div className="overflow-x-auto">
                  <h3 className="text-lg font-bold mb-2">
                    {lang === 'bn'
                      ? 'ভাড়াটিয়া অনুযায়ী বার্ষিক আদায়'
                      : 'Collected by Tenant'}
                  </h3>
                  <table className="w-full border-collapse text-left text-base">
                    <thead>
                      <tr className="border-b-2 border-black bg-gray-100">
                        <th className="p-2">
                          {lang === 'bn' ? 'ইউনিট' : 'Unit'}
                        </th>
                        <th className="p-2">{t(lang, 'tenantName')}</th>
                        <th className="p-2 text-right">
                          {t(lang, 'paidAmount')}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {yearlyData.tenantTotals.map((tt, idx) => (
                        <tr
                          key={`${tt.unitId}_${tt.tenantId || idx}`}
                          className="border-b border-gray-300"
                        >
                          <td className="p-2 font-bold">{tt.unitName}</td>
                          <td className="p-2">{tt.tenantName}</td>
                          <td className="p-2 text-right font-bold tabular-nums">
                            {formatTaka(tt.totalPaidInYear, banglaNumerals)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )
        )}
      </div>
    </div>
  );
};
