import {
  buildPropertyDashboard,
  getCurrentMonthKey,
  isLeaseActiveInMonth,
  isValidMonthKey,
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

// Matches leading ASCII control characters or Unicode whitespace followed by
// spreadsheet formula/control triggers: =, +, -, @, tab (\t), or carriage return (\r).
const CSV_FORMULA_TRIGGER_RE = /^[\u0000-\u0020\u007F\s]*[=+\-@\t\r]/;
const CSV_NEEDS_QUOTES_RE = /[,"\r\n]/;

/**
 * Sanitizes a single CSV cell against spreadsheet formula injection while
 * preserving legitimate numeric values (including negative financial amounts)
 * and correctly escaping RFC 4180 special characters (", CR, LF, comma).
 */
export function sanitizeCsvCell(val: string | number | null | undefined): string {
  if (val === null || val === undefined) {
    return '';
  }

  if (typeof val === 'number') {
    if (!Number.isFinite(val)) {
      return '';
    }
    return String(val);
  }

  const raw = String(val);
  const neutralized = CSV_FORMULA_TRIGGER_RE.test(raw) ? `'${raw}` : raw;

  if (CSV_NEEDS_QUOTES_RE.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

export function serializeCsvRows(
  rows: Array<Array<string | number | null | undefined>>
): string {
  return rows
    .map((row) => row.map((cell) => sanitizeCsvCell(cell)).join(','))
    .join('\n');
}

export function downloadCsvFile(
  filename: string,
  rows: Array<Array<string | number | null | undefined>>
) {
  const csvBody = serializeCsvRows(rows);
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

  const safeProp =
    property.name
      .replace(/[^\w\u0980-\u09FF-]+/g, '_')
      .replace(/^-+/, '')
      .slice(0, 24) || 'amar-bari';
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
  isFutureMonth?: boolean;
}

export interface YearlyTenantTotal {
  unitId: string;
  unitName: string;
  tenantId: string | null;
  tenantName: string;
  leaseIds: string[];
  totalPaidInYear: number;
  paymentCount: number;
  firstMonthInYear: string | null;
  lastMonthInYear: string | null;
  hasActiveLease: boolean;
}

export interface YearlyUnitTotal {
  unitId: string;
  unitName: string;
  tenantName: string;
  tenantNames: string[];
  totalPaidInYear: number;
  tenantBreakdown: YearlyTenantTotal[];
}

function getLeaseStartMonth(lease: Lease): string {
  return lease.trackingStartMonth || lease.startDate.slice(0, 7);
}

function getLeaseClosedMonth(lease: Lease): string | null {
  if (lease.status !== 'closed') return null;
  const endRef = lease.endDate || lease.closedAt;
  return endRef ? endRef.slice(0, 7) : null;
}

function leaseOverlapsYear(lease: Lease, year: string): boolean {
  const yearStart = `${year}-01`;
  const yearEnd = `${year}-12`;
  if (getLeaseStartMonth(lease) > yearEnd) return false;
  const closedMonth = getLeaseClosedMonth(lease);
  if (closedMonth && closedMonth < yearStart) return false;
  return true;
}

function compareLeasesChronologically(a: Lease, b: Lease): number {
  const aStart = getLeaseStartMonth(a);
  const bStart = getLeaseStartMonth(b);
  if (aStart !== bStart) return aStart.localeCompare(bStart);
  if (a.startDate !== b.startDate) return a.startDate.localeCompare(b.startDate);
  const aEnd = a.endDate || a.closedAt || '9999-12-31';
  const bEnd = b.endDate || b.closedAt || '9999-12-31';
  if (aEnd !== bEnd) return aEnd.localeCompare(bEnd);
  return a.id.localeCompare(b.id);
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
  asOfMonth?: string;
}): {
  monthRows: YearlyMonthRow[];
  unitTotals: YearlyUnitTotal[];
  tenantTotals: YearlyTenantTotal[];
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
    asOfMonth,
  } = params;

  const capMonth =
    asOfMonth && isValidMonthKey(asOfMonth) ? asOfMonth : getCurrentMonthKey();

  const yearStart = `${year}-01`;
  const yearEnd = `${year}-12`;
  const tenantsById = new Map<string, Tenant>();
  for (const tn of tenants) {
    tenantsById.set(tn.id, tn);
  }

  const yearPaymentsAll = payments.filter(
    (p) => p.propertyId === propertyId && p.month.startsWith(`${year}-`)
  );

  const visibleUnits = units.filter(
    (u) => u.propertyId === propertyId && !u.isHidden
  );
  const months = listMonthsBetween(yearStart, yearEnd);
  const monthRows: YearlyMonthRow[] = [];

  for (const m of months) {
    if (m > capMonth) {
      // Cap projected dues/pending after the current month, but still include
      // future-month rows if advance payments were explicitly recorded in them
      // so monthly sums always reconcile with yearCollectedTotal.
      const futurePaid = yearPaymentsAll
        .filter((p) => p.month === m)
        .reduce((sum, p) => sum + toIntTaka(p.amount), 0);
      if (futurePaid > 0) {
        monthRows.push({
          month: m,
          totalDue: 0,
          totalPaid: futurePaid,
          totalPending: 0,
          paidCount: 0,
          partlyPaidCount: 0,
          unpaidCount: 0,
          isFutureMonth: true,
        });
      }
      continue;
    }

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

    // Include payments recorded in month m whose lease was not part of
    // buildPropertyDashboard (e.g., payments recorded after a lease ended or on
    // a unit hidden later) without inflating rent due for closed leases.
    const countedLeaseIds = new Set<string>();
    for (const u of visibleUnits) {
      for (const l of leases) {
        if (
          l.unitId === u.id &&
          isLeaseActiveInMonth(l, m) &&
          tenantsById.has(l.tenantId)
        ) {
          countedLeaseIds.add(l.id);
        }
      }
    }
    const extraPaid = yearPaymentsAll
      .filter((p) => p.month === m && !countedLeaseIds.has(p.leaseId))
      .reduce((sum, p) => sum + toIntTaka(p.amount), 0);

    monthRows.push({
      month: m,
      totalDue: dash.totalDue,
      totalPaid: dash.totalPaid + extraPaid,
      totalPending: dash.totalPending,
      paidCount: dash.paidCount,
      partlyPaidCount: dash.partlyPaidCount,
      unpaidCount: dash.unpaidCount,
      isFutureMonth: false,
    });
  }

  // Include visible units plus any hidden unit that has historical leases or payments in this year
  const propUnits = units
    .filter((u) => {
      if (u.propertyId !== propertyId) return false;
      if (!u.isHidden) return true;
      const hasYearPayment = yearPaymentsAll.some((p) => p.unitId === u.id);
      const hasYearLease = leases.some(
        (l) => l.unitId === u.id && leaseOverlapsYear(l, year)
      );
      return hasYearPayment || hasYearLease;
    })
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const tenantTotals: YearlyTenantTotal[] = [];

  const unitTotals: YearlyUnitTotal[] = propUnits.map((u) => {
    const unitYearPays = yearPaymentsAll.filter((p) => p.unitId === u.id);
    const totalPaidInYear = unitYearPays.reduce(
      (sum, p) => sum + toIntTaka(p.amount),
      0
    );

    const paymentsByLeaseId = new Map<string, Payment[]>();
    for (const p of unitYearPays) {
      const list = paymentsByLeaseId.get(p.leaseId);
      if (list) list.push(p);
      else paymentsByLeaseId.set(p.leaseId, [p]);
    }

    const unitLeases = leases.filter((l) => l.unitId === u.id);
    const unitLeaseIds = new Set(unitLeases.map((l) => l.id));

    const relevantLeases = unitLeases
      .filter((l) => leaseOverlapsYear(l, year) || paymentsByLeaseId.has(l.id))
      .sort(compareLeasesChronologically);

    interface TenantBucket {
      tenantId: string | null;
      tenantName: string;
      leaseIds: string[];
      leases: Lease[];
      payments: Payment[];
    }

    const bucketsByKey = new Map<string, TenantBucket>();
    const orderedBuckets: TenantBucket[] = [];

    const getOrCreateBucket = (
      key: string,
      tenantId: string | null,
      tenantName: string
    ): TenantBucket => {
      const existing = bucketsByKey.get(key);
      if (existing) return existing;
      const bucket: TenantBucket = {
        tenantId,
        tenantName,
        leaseIds: [],
        leases: [],
        payments: [],
      };
      bucketsByKey.set(key, bucket);
      orderedBuckets.push(bucket);
      return bucket;
    };

    for (const lease of relevantLeases) {
      const tenant = tenantsById.get(lease.tenantId);
      const key = `tenant:${lease.tenantId}`;
      const bucket = getOrCreateBucket(
        key,
        lease.tenantId,
        tenant ? tenant.name : '—'
      );
      bucket.leaseIds.push(lease.id);
      bucket.leases.push(lease);
      const leasePays = paymentsByLeaseId.get(lease.id);
      if (leasePays) {
        bucket.payments.push(...leasePays);
      }
    }

    // Defensive fallback for any payment whose lease record is absent
    for (const [leaseId, leasePays] of paymentsByLeaseId.entries()) {
      if (unitLeaseIds.has(leaseId)) continue;
      const bucket = getOrCreateBucket(`orphan:${leaseId}`, null, '—');
      bucket.leaseIds.push(leaseId);
      bucket.payments.push(...leasePays);
    }

    const tenantBreakdown: YearlyTenantTotal[] = orderedBuckets.map((b) => {
      const candidateMonths: string[] = [];
      for (const l of b.leases) {
        if (leaseOverlapsYear(l, year)) {
          const lStart = getLeaseStartMonth(l);
          const lEnd = getLeaseClosedMonth(l);
          candidateMonths.push(lStart < yearStart ? yearStart : lStart);
          candidateMonths.push(!lEnd || lEnd > yearEnd ? yearEnd : lEnd);
        }
      }
      for (const p of b.payments) {
        candidateMonths.push(p.month);
      }
      candidateMonths.sort();

      const paid = b.payments.reduce((sum, p) => sum + toIntTaka(p.amount), 0);
      return {
        unitId: u.id,
        unitName: u.name,
        tenantId: b.tenantId,
        tenantName: b.tenantName,
        leaseIds: b.leaseIds,
        totalPaidInYear: paid,
        paymentCount: b.payments.length,
        firstMonthInYear: candidateMonths.length > 0 ? candidateMonths[0] : null,
        lastMonthInYear:
          candidateMonths.length > 0
            ? candidateMonths[candidateMonths.length - 1]
            : null,
        hasActiveLease: b.leases.some((l) => l.status === 'active'),
      };
    });

    for (const tb of tenantBreakdown) {
      tenantTotals.push(tb);
    }

    const tenantNames = tenantBreakdown.map((tb) => tb.tenantName);
    const tenantName =
      tenantNames.length > 0 ? tenantNames.join(', ') : '—';

    return {
      unitId: u.id,
      unitName: u.name,
      tenantName,
      tenantNames,
      totalPaidInYear,
      tenantBreakdown,
    };
  });

  const yearCollectedTotal = yearPaymentsAll.reduce(
    (sum, p) => sum + toIntTaka(p.amount),
    0
  );

  return { monthRows, unitTotals, tenantTotals, yearCollectedTotal };
}

export function exportYearlyCsv(params: {
  lang: Language;
  property: Property;
  year: string;
  monthRows: YearlyMonthRow[];
  unitTotals: YearlyUnitTotal[];
  tenantTotals?: YearlyTenantTotal[];
  yearCollectedTotal: number;
}) {
  const {
    lang,
    property,
    year,
    monthRows,
    unitTotals,
    tenantTotals,
    yearCollectedTotal,
  } = params;
  const resolvedTenantTotals =
    tenantTotals || unitTotals.flatMap((u) => u.tenantBreakdown || []);

  const rows: Array<Array<string | number>> = [
    [property.name, `${t(lang, 'yearlySummaryTitle')} (${year})`],
    ['Total Collected in Year', yearCollectedTotal],
    [],
    ['Month', 'Total Due', 'Total Paid', 'Total Pending', 'Paid Units', 'Partly Paid', 'Unpaid'],
    ...monthRows.map((r) => [
      r.isFutureMonth
        ? `${formatMonthLabel(r.month, lang, false)} (${t(lang, 'upcomingMonthTag')})`
        : formatMonthLabel(r.month, lang, false),
      r.totalDue,
      r.totalPaid,
      r.totalPending,
      r.paidCount,
      r.partlyPaidCount,
      r.unpaidCount,
    ]),
    [],
    ['Unit', `Tenant(s) in ${year}`, `Collected in ${year}`],
    ...unitTotals.map((u) => [u.unitName, u.tenantName, u.totalPaidInYear]),
    [],
    ['Unit', 'Tenant (Historical Attribution)', `Collected in ${year}`, 'Payments'],
    ...resolvedTenantTotals.map((tt) => [
      tt.unitName,
      tt.tenantName,
      tt.totalPaidInYear,
      tt.paymentCount,
    ]),
  ];

  const safeProp =
    property.name
      .replace(/[^\w\u0980-\u09FF-]+/g, '_')
      .replace(/^-+/, '')
      .slice(0, 24) || 'amar-bari';
  downloadCsvFile(`${safeProp}-${year}-yearly.csv`, rows);
}

export function getPaymentDateDisplay(date: string, bn: boolean): string {
  return formatDateDDMMYYYY(date, bn);
}
