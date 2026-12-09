import type {
  DashboardSummary,
  Lease,
  LeaseTermsHistory,
  MonthlyCharge,
  MonthlyUnitLedger,
  Payment,
  PaymentStatus,
  Tenant,
  TermsBreakdown,
  Unit,
} from '../types/ledger';

const MONTH_KEY_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function isValidMonthKey(val: string): boolean {
  return MONTH_KEY_RE.test(val);
}

export function toIntTaka(val: number | string | undefined | null): number {
  if (val === undefined || val === null || val === '') return 0;
  const n = typeof val === 'number' ? val : Number(String(val).replace(/[^\d.-]/g, ''));
  if (!Number.isFinite(n)) return 0;
  const rounded = Math.round(n);
  return rounded === 0 ? 0 : rounded;
}

export function toNonNegativeIntTaka(
  val: number | string | undefined | null
): number {
  return Math.max(0, toIntTaka(val));
}

export function getCurrentMonthKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function getTodayDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function shiftMonth(monthKey: string, delta: number): string {
  const match = MONTH_KEY_RE.exec(monthKey.trim());
  if (!match) return monthKey;
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const totalMonths = Math.max(0, year * 12 + monthIdx + Math.trunc(delta));
  const nextYear = Math.floor(totalMonths / 12);
  const nextMonth = (totalMonths % 12) + 1;
  return `${String(nextYear).padStart(4, '0')}-${String(nextMonth).padStart(2, '0')}`;
}

export function listMonthsBetween(startMonth: string, endMonth: string): string[] {
  if (!isValidMonthKey(startMonth) || !isValidMonthKey(endMonth)) return [];
  if (startMonth > endMonth) return [];
  const months: string[] = [];
  let cursor = startMonth;
  let guard = 0;
  while (cursor <= endMonth && guard < 2400) {
    months.push(cursor);
    cursor = shiftMonth(cursor, 1);
    guard++;
  }
  return months;
}

export function sumTerms(t: TermsBreakdown): number {
  return (
    toNonNegativeIntTaka(t.rent) +
    toNonNegativeIntTaka(t.water) +
    toNonNegativeIntTaka(t.electricity) +
    toNonNegativeIntTaka(t.gas) +
    toNonNegativeIntTaka(t.cleaner) +
    toNonNegativeIntTaka(t.others)
  );
}

export function resolveTermsForMonth(
  leaseId: string,
  month: string,
  termsHistory: LeaseTermsHistory[],
  monthlyCharges: MonthlyCharge[]
): {
  terms: TermsBreakdown;
  isAdjustedThisMonth: boolean;
  adjustmentNote?: string;
} {
  const override = monthlyCharges.find(
    (c) => c.leaseId === leaseId && c.month === month
  );
  if (override) {
    return {
      terms: {
        rent: toNonNegativeIntTaka(override.rent),
        water: toNonNegativeIntTaka(override.water),
        electricity: toNonNegativeIntTaka(override.electricity),
        gas: toNonNegativeIntTaka(override.gas),
        cleaner: toNonNegativeIntTaka(override.cleaner),
        others: toNonNegativeIntTaka(override.others),
      },
      isAdjustedThisMonth: true,
      adjustmentNote: override.adjustmentNote,
    };
  }

  const candidates = termsHistory
    .filter((h) => h.leaseId === leaseId && h.effectiveFromMonth <= month)
    .sort((a, b) => b.effectiveFromMonth.localeCompare(a.effectiveFromMonth));

  const fallback =
    candidates[0] ||
    termsHistory
      .filter((h) => h.leaseId === leaseId)
      .sort((a, b) => a.effectiveFromMonth.localeCompare(b.effectiveFromMonth))[0];

  if (!fallback) {
    return {
      terms: { rent: 0, water: 0, electricity: 0, gas: 0, cleaner: 0, others: 0 },
      isAdjustedThisMonth: false,
    };
  }

  return {
    terms: {
      rent: toNonNegativeIntTaka(fallback.rent),
      water: toNonNegativeIntTaka(fallback.water),
      electricity: toNonNegativeIntTaka(fallback.electricity),
      gas: toNonNegativeIntTaka(fallback.gas),
      cleaner: toNonNegativeIntTaka(fallback.cleaner),
      others: toNonNegativeIntTaka(fallback.others),
    },
    isAdjustedThisMonth: false,
  };
}

export function isLeaseActiveInMonth(lease: Lease, month: string): boolean {
  const trackingStart = lease.trackingStartMonth || lease.startDate.slice(0, 7);
  if (month < trackingStart) return false;
  if (lease.status === 'closed') {
    const endRef = lease.endDate || lease.closedAt;
    if (endRef) {
      const endMonth = endRef.slice(0, 7);
      if (month > endMonth) return false;
    }
  }
  return true;
}

export function getLeasesForUnitInMonth(
  unitId: string,
  month: string,
  leases: Lease[]
): Lease[] {
  return leases
    .filter((l) => l.unitId === unitId && isLeaseActiveInMonth(l, month))
    .sort((a, b) => {
      const aStart = a.trackingStartMonth || a.startDate.slice(0, 7);
      const bStart = b.trackingStartMonth || b.startDate.slice(0, 7);
      return aStart.localeCompare(bStart) || a.startDate.localeCompare(b.startDate);
    });
}

export function getPrimaryLeaseForUnitInMonth(
  unitId: string,
  month: string,
  leases: Lease[]
): Lease | undefined {
  const candidates = getLeasesForUnitInMonth(unitId, month, leases);
  if (candidates.length === 0) return undefined;
  // Prefer an active lease if present (e.g. mid-month turnover), otherwise the latest closed lease in that month
  const active = candidates.find((l) => l.status === 'active');
  return active || candidates[candidates.length - 1];
}

export function calculateMonthlyUnitLedger(params: {
  unit: Unit;
  lease: Lease;
  tenant: Tenant;
  targetMonth: string;
  termsHistory: LeaseTermsHistory[];
  monthlyCharges: MonthlyCharge[];
  payments: Payment[];
}): MonthlyUnitLedger {
  const {
    unit,
    lease,
    tenant,
    targetMonth,
    termsHistory,
    monthlyCharges,
    payments,
  } = params;

  const trackingStart = lease.trackingStartMonth || lease.startDate.slice(0, 7);
  const months = listMonthsBetween(trackingStart, targetMonth);
  const leasePayments = payments.filter(
    (p) => p.leaseId === lease.id && (!p.unitId || p.unitId === unit.id)
  );

  let carryIn = toIntTaka(lease.openingBalance);

  const buildBaselineLedger = (): MonthlyUnitLedger => {
    const resolved = resolveTermsForMonth(
      lease.id,
      targetMonth,
      termsHistory,
      monthlyCharges
    );
    const grossCharge = sumTerms(resolved.terms);
    return {
      unit,
      lease,
      tenant,
      month: targetMonth,
      terms: resolved.terms,
      isAdjustedThisMonth: resolved.isAdjustedThisMonth,
      adjustmentNote: resolved.adjustmentNote,
      grossCharge,
      carryIn: 0,
      totalPayable: 0,
      effectiveDue: 0,
      paidThisMonth: 0,
      remainingDue: 0,
      advanceEnding: 0,
      endingBalance: 0,
      status: 'paid',
      payments: [],
    };
  };

  // If targetMonth is before trackingStart (or invalid), return baseline
  if (months.length === 0) {
    return buildBaselineLedger();
  }

  let finalResult: MonthlyUnitLedger | null = null;

  for (const month of months) {
    const resolved = resolveTermsForMonth(
      lease.id,
      month,
      termsHistory,
      monthlyCharges
    );
    const grossCharge = sumTerms(resolved.terms);
    const monthPayments = leasePayments
      .filter((p) => p.month === month)
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));

    const paidThisMonth = monthPayments.reduce((acc, p) => acc + toIntTaka(p.amount), 0);
    const totalPayable = grossCharge + carryIn;
    const effectiveDue = Math.max(0, totalPayable);
    const endingBalance = totalPayable - paidThisMonth;
    const remainingDue = Math.max(0, endingBalance);
    const advanceEnding = Math.max(0, -endingBalance);

    let status: PaymentStatus;
    if (endingBalance <= 0) {
      status = 'paid';
    } else if (paidThisMonth > 0 || (carryIn < 0 && endingBalance < grossCharge)) {
      status = 'partly_paid';
    } else {
      status = 'unpaid';
    }

    if (month === targetMonth) {
      finalResult = {
        unit,
        lease,
        tenant,
        month,
        terms: resolved.terms,
        isAdjustedThisMonth: resolved.isAdjustedThisMonth,
        adjustmentNote: resolved.adjustmentNote,
        grossCharge,
        carryIn,
        totalPayable,
        effectiveDue,
        paidThisMonth,
        remainingDue,
        advanceEnding,
        endingBalance,
        status,
        payments: monthPayments,
      };
    }

    carryIn = endingBalance;
  }

  return finalResult ?? buildBaselineLedger();
}

export function buildPropertyDashboard(params: {
  propertyId: string;
  month: string;
  units: Unit[];
  leases: Lease[];
  tenants: Tenant[];
  termsHistory: LeaseTermsHistory[];
  monthlyCharges: MonthlyCharge[];
  payments: Payment[];
}): DashboardSummary {
  const {
    propertyId,
    month,
    units,
    leases,
    tenants,
    termsHistory,
    monthlyCharges,
    payments,
  } = params;

  const visibleUnits = units.filter((u) => u.propertyId === propertyId && !u.isHidden);
  const ledgers: MonthlyUnitLedger[] = [];
  let occupiedCount = 0;
  let vacantCount = 0;

  for (const unit of visibleUnits) {
    const leasesInMonth = getLeasesForUnitInMonth(unit.id, month, leases);

    let unitHadLedger = false;
    for (const lease of leasesInMonth) {
      const tenant = tenants.find((t) => t.id === lease.tenantId);
      if (!tenant) continue;
      unitHadLedger = true;
      ledgers.push(
        calculateMonthlyUnitLedger({
          unit,
          lease,
          tenant,
          targetMonth: month,
          termsHistory,
          monthlyCharges,
          payments,
        })
      );
    }

    if (unitHadLedger) {
      occupiedCount++;
    } else {
      vacantCount++;
    }
  }

  const totalDue = ledgers.reduce((sum, l) => sum + l.effectiveDue, 0);
  const totalPaid = ledgers.reduce((sum, l) => sum + l.paidThisMonth, 0);
  const totalPending = ledgers.reduce((sum, l) => sum + l.remainingDue, 0);
  const totalPreviousDues = ledgers.reduce(
    (sum, l) => sum + (l.carryIn > 0 ? l.carryIn : 0),
    0
  );

  const yearPrefix = month.slice(0, 4);
  const ytdCollected = payments
    .filter((p) => p.propertyId === propertyId && p.month.startsWith(`${yearPrefix}-`) && p.month <= month)
    .reduce((sum, p) => sum + toIntTaka(p.amount), 0);

  const paidCount = ledgers.filter((l) => l.status === 'paid').length;
  const partlyPaidCount = ledgers.filter((l) => l.status === 'partly_paid').length;
  const unpaidCount = ledgers.filter((l) => l.status === 'unpaid').length;

  const unpaidLedgers = ledgers
    .filter((l) => l.status !== 'paid')
    .sort((a, b) => b.remainingDue - a.remainingDue);

  return {
    month,
    totalDue,
    totalPaid,
    totalPending,
    totalPreviousDues,
    ytdCollected,
    occupiedCount,
    vacantCount,
    paidCount,
    partlyPaidCount,
    unpaidCount,
    unpaidLedgers,
  };
}

export function generateQuickUnitNames(
  letterStart: string,
  letterEnd: string,
  floorStart: number,
  floorEnd: number
): string[] {
  const startCode = letterStart.trim().toUpperCase().charCodeAt(0);
  const endCode = letterEnd.trim().toUpperCase().charCodeAt(0);
  if (
    Number.isNaN(startCode) ||
    Number.isNaN(endCode) ||
    startCode > endCode ||
    floorStart > floorEnd
  ) {
    return [];
  }
  const names: string[] = [];
  for (let floor = floorStart; floor <= floorEnd; floor++) {
    for (let c = startCode; c <= endCode; c++) {
      names.push(`${String.fromCharCode(c)}${floor}`);
      if (names.length >= 60) return names;
    }
  }
  return names;
}
