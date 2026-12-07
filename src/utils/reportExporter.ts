import {
  buildPropertyDashboard,
  listMonthsBetween,
  toIntTaka,
} from '../engine/ledgerEngine';
import type {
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
  t,
} from '../i18n/translations';

function escapeCsvCell(val: string | number): string {
  const s = String(val);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function downloadCsvFile(filename: string, rows: Array<Array<string | number>>) {
  const csvBody = rows.map((row) => row.map(escapeCsvCell).join(',')).join('\n');
  // UTF-8 BOM ensures Bangla characters render properly in Excel
  const blob = new Blob(['\uFEFF' + csvBody], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportMonthlyCsv(params: {
  lang: Language;
  property: Property;
  month: string;
  ledgers: MonthlyUnitLedger[];
}) {
  const { lang, property, month, ledgers } = params;
  const rows: Array<Array<string | number>> = [
    [property.name, formatMonthLabel(month, lang, false)],
    [],
    [
      'Unit',
      'Tenant',
      'Rent',
      'Water',
      'Electricity',
      'Gas',
      'Cleaner',
      'Others',
      'This Month Bill',
      'Previous Dues / Advance',
      'Total Due',
      'Paid',
      'Remaining',
      'Status',
    ],
  ];

  for (const l of ledgers) {
    rows.push([
      l.unit.name,
      l.tenant.name,
      l.terms.rent,
      l.terms.water,
      l.terms.electricity,
      l.terms.gas,
      l.terms.cleaner,
      l.terms.others,
      l.grossCharge,
      l.carryIn,
      l.effectiveDue,
      l.paidThisMonth,
      l.remainingDue,
      l.status === 'paid'
        ? t(lang, 'paid')
        : l.status === 'partly_paid'
          ? t(lang, 'partlyPaid')
          : t(lang, 'unpaid'),
    ]);
  }

  const safeProp = property.name.replace(/[^\w\u0980-\u09FF-]+/g, '_').slice(0, 24);
  downloadCsvFile(`${safeProp}-${month}-monthly.csv`, rows);
}

export interface YearlyMonthRow {
  month: string;
  totalDue: number;
  totalPaid: number;
  totalPending: number;
  paidCount: number;
  partlyPaidCount: number;
  unpaidCount: number;
}

export interface YearlyUnitTotal {
  unitName: string;
  tenantName: string;
  totalPaidInYear: number;
}

export function buildYearlySummaryData(params: {
  propertyId: string;
  year: string;
  units: Unit[];
  leases: Lease[];
  tenants: Tenant[];
  termsHistory: LeaseTermsHistory[];
  monthlyCharges: MonthlyCharge[];
  payments: Payment[];
}): {
  monthRows: YearlyMonthRow[];
  unitTotals: YearlyUnitTotal[];
  yearCollectedTotal: number;
} {
  const {
    propertyId,
    year,
    units,
    leases,
    tenants,
    termsHistory,
    monthlyCharges,
    payments,
  } = params;

  const months = listMonthsBetween(`${year}-01`, `${year}-12`);
  const monthRows: YearlyMonthRow[] = months.map((m) => {
    const dash = buildPropertyDashboard({
      propertyId,
      month: m,
      units,
      leases,
      tenants,
      termsHistory,
      monthlyCharges,
      payments,
    });
    return {
      month: m,
      totalDue: dash.totalDue,
      totalPaid: dash.totalPaid,
      totalPending: dash.totalPending,
      paidCount: dash.paidCount,
      partlyPaidCount: dash.partlyPaidCount,
      unpaidCount: dash.unpaidCount,
    };
  });

  const propUnits = units
    .filter((u) => u.propertyId === propertyId && !u.isHidden)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const unitTotals: YearlyUnitTotal[] = propUnits.map((u) => {
    const yearPays = payments.filter(
      (p) =>
        p.propertyId === propertyId &&
        p.unitId === u.id &&
        p.month.startsWith(`${year}-`)
    );
    const totalPaidInYear = yearPays.reduce(
      (sum, p) => sum + toIntTaka(p.amount),
      0
    );
    const activeLease = leases.find(
      (l) => l.unitId === u.id && l.status === 'active'
    );
    const tenant = activeLease
      ? tenants.find((tn) => tn.id === activeLease.tenantId)
      : undefined;

    return {
      unitName: u.name,
      tenantName: tenant ? tenant.name : '—',
      totalPaidInYear,
    };
  });

  const yearCollectedTotal = payments
    .filter((p) => p.propertyId === propertyId && p.month.startsWith(`${year}-`))
    .reduce((sum, p) => sum + toIntTaka(p.amount), 0);

  return { monthRows, unitTotals, yearCollectedTotal };
}

export function exportYearlyCsv(params: {
  lang: Language;
  property: Property;
  year: string;
  monthRows: YearlyMonthRow[];
  unitTotals: YearlyUnitTotal[];
  yearCollectedTotal: number;
}) {
  const { lang, property, year, monthRows, unitTotals, yearCollectedTotal } = params;
  const rows: Array<Array<string | number>> = [
    [property.name, `${t(lang, 'yearlySummaryTitle')} (${year})`],
    ['Total Collected in Year', yearCollectedTotal],
    [],
    ['Month', 'Total Due', 'Total Paid', 'Total Pending', 'Paid Units', 'Partly Paid', 'Unpaid'],
    ...monthRows.map((r) => [
      formatMonthLabel(r.month, lang, false),
      r.totalDue,
      r.totalPaid,
      r.totalPending,
      r.paidCount,
      r.partlyPaidCount,
      r.unpaidCount,
    ]),
    [],
    ['Unit', 'Current Tenant', `Collected in ${year}`],
    ...unitTotals.map((u) => [u.unitName, u.tenantName, u.totalPaidInYear]),
  ];

  const safeProp = property.name.replace(/[^\w\u0980-\u09FF-]+/g, '_').slice(0, 24);
  downloadCsvFile(`${safeProp}-${year}-yearly.csv`, rows);
}

export function getPaymentDateDisplay(date: string, bn: boolean): string {
  return formatDateDDMMYYYY(date, bn);
}
