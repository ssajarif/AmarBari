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

export function toIntTaka(val: number | string | undefined | null): number {
  if (val === undefined || val === null || val === '') return 0;
  const n = typeof val === 'number' ? val : Number(String(val).replace(/[^\d.-]/g, ''));
  if (!Number.isFinite(n)) return 0;
  return Math.round(n);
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
  const [yStr, mStr] = monthKey.split('-');
  const d = new Date(Number(yStr), Number(mStr) - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function listMonthsBetween(startMonth: string, endMonth: string): string[] {
  if (startMonth > endMonth) return [];
  const months: string[] = [];
  let cursor = startMonth;
  let guard = 0;
  while (cursor <= endMonth && guard < 240) {
    months.push(cursor);
    cursor = shiftMonth(cursor, 1);
    guard++;
  }
  return months;
}

export function sumTerms(t: TermsBreakdown): number {
  return (
    toIntTaka(t.rent) +
    toIntTaka(t.water) +
    toIntTaka(t.electricity) +
    toIntTaka(t.gas) +
    toIntTaka(t.cleaner) +
    toIntTaka(t.others)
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
        rent: toIntTaka(override.rent),
        water: toIntTaka(override.water),
        electricity: toIntTaka(override.electricity),
        gas: toIntTaka(override.gas),
        cleaner: toIntTaka(override.cleaner),
        others: toIntTaka(override.others),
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
      rent: toIntTaka(fallback.rent),
      water: toIntTaka(fallback.water),
      electricity: toIntTaka(fallback.electricity),
      gas: toIntTaka(fallback.gas),
      cleaner: toIntTaka(fallback.cleaner),
      others: toIntTaka(fallback.others),
    },
    isAdjustedThisMonth: false,
  };
}

export function isLeaseActiveInMonth(lease: Lease, month: string): boolean {
  const trackingStart = lease.trackingStartMonth || lease.startDate.slice(0, 7);
  if (month < trackingStart) return false;
  if (lease.status === 'closed' && lease.closedAt) {
    const closedMonth = lease.closedAt.slice(0, 7);
    if (month > closedMonth) return false;
  }
  return true;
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
  const leasePayments = payments.filter((p) => p.leaseId === lease.id);

  let carryIn = toIntTaka(lease.openingBalance);

  // If targetMonth is before trackingStart, show baseline
  if (months.length === 0) {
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

  return finalResult!;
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
  let vacantCount = 0;

  for (const unit of visibleUnits) {
    const activeLease = leases.find(
      (l) => l.unitId === unit.id && l.status === 'active'
    );
    if (!activeLease || !isLeaseActiveInMonth(activeLease, month)) {
      vacantCount++;
      continue;
    }
    const tenant = tenants.find((t) => t.id === activeLease.tenantId);
    if (!tenant) {
      vacantCount++;
      continue;
    }
    ledgers.push(
      calculateMonthlyUnitLedger({
        unit,
        lease: activeLease,
        tenant,
        targetMonth: month,
        termsHistory,
        monthlyCharges,
        payments,
      })
    );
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
    occupiedCount: ledgers.length,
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
