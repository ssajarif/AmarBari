import { describe, expect, test } from 'bun:test';
import {
  buildPropertyDashboard,
  calculateMonthlyUnitLedger,
  getLeasesForUnitInMonth,
  getPrimaryLeaseForUnitInMonth,
  getTodayDateKey,
  isLeaseActiveInMonth,
  isValidMonthKey,
  listMonthsBetween,
  resolveTermsForMonth,
  shiftMonth,
  sumTerms,
  toIntTaka,
  toNonNegativeIntTaka,
} from '../src/engine/ledgerEngine';
import type {
  Lease,
  LeaseTermsHistory,
  MonthlyCharge,
  Payment,
  Property,
  Tenant,
  Unit,
} from '../src/types/ledger';
import { validateBackupPayload } from '../src/utils/backupValidation';
import { buildReceiptTextSummary } from '../src/utils/receiptGenerator';
import { buildYearlySummaryData } from '../src/utils/reportExporter';

function makeProperty(id = 'prop_1'): Property {
  return {
    id,
    name: 'Shapla Bhaban',
    address: 'House 14, Dhanmondi, Dhaka',
    createdAt: '2025-01-01T00:00:00.000Z',
  };
}

function makeUnit(
  id: string,
  name: string,
  sortOrder = 0,
  isHidden = false,
  propertyId = 'prop_1'
): Unit {
  return { id, propertyId, name, sortOrder, isHidden };
}

function makeTenant(id: string, name: string): Tenant {
  return {
    id,
    name,
    nidNumber: '1990123456789',
    phone: '01711000000',
    permanentAddress: 'Dhaka',
  };
}

function makeLease(
  overrides: Partial<Lease> & Pick<Lease, 'id' | 'unitId' | 'tenantId'>
): Lease {
  return {
    startDate: '2026-01-01',
    trackingStartMonth: '2026-01',
    openingBalance: 0,
    depositAmount: 20000,
    depositStatus: 'held',
    status: 'active',
    ...overrides,
  };
}

function makeTerms(
  leaseId: string,
  effectiveFromMonth: string,
  overrides: Partial<Omit<LeaseTermsHistory, 'id' | 'leaseId' | 'effectiveFromMonth'>> = {}
): LeaseTermsHistory {
  return {
    id: `terms_${leaseId}_${effectiveFromMonth}`,
    leaseId,
    effectiveFromMonth,
    rent: 15000,
    water: 500,
    electricity: 0,
    gas: 1080,
    cleaner: 300,
    others: 0,
    ...overrides,
  };
}

function makePayment(
  id: string,
  leaseId: string,
  unitId: string,
  month: string,
  amount: number,
  date?: string,
  createdAtSuffix = '10:00:00.000Z',
  propertyId = 'prop_1'
): Payment {
  const payDate = date || `${month}-05`;
  return {
    id,
    leaseId,
    unitId,
    propertyId,
    month,
    amount,
    date: payDate,
    createdAt: `${payDate}T${createdAtSuffix}`,
    updatedAt: `${payDate}T${createdAtSuffix}`,
  };
}

describe('Amar Bari Financial Ledger Engine Audit Suite', () => {
  test('1. Monthly rent calculation & whole-Taka term clamping (full-month rule)', () => {
    const unit = makeUnit('u1', 'A1');
    const tenant = makeTenant('t1', 'Karim');
    // Mid-month move-in still bills full month per approved rule
    const lease = makeLease({
      id: 'l1',
      unitId: 'u1',
      tenantId: 't1',
      startDate: '2026-03-18',
      trackingStartMonth: '2026-03',
    });
    const termsHistory = [
      makeTerms('l1', '2026-03', {
        rent: 15000,
        water: 500,
        electricity: -200, // corrupted negative utility clamped to 0
        gas: 1080.4, // rounded to integer Taka
        cleaner: 300,
        others: 0,
      }),
    ];

    const ledger = calculateMonthlyUnitLedger({
      unit,
      lease,
      tenant,
      targetMonth: '2026-03',
      termsHistory,
      monthlyCharges: [],
      payments: [],
    });

    expect(ledger.terms).toEqual({
      rent: 15000,
      water: 500,
      electricity: 0,
      gas: 1080,
      cleaner: 300,
      others: 0,
    });
    expect(ledger.grossCharge).toBe(16880);
    expect(ledger.carryIn).toBe(0);
    expect(ledger.effectiveDue).toBe(16880);
    expect(ledger.remainingDue).toBe(16880);
    expect(ledger.status).toBe('unpaid');
  });

  test('2. Partial payments across multiple installments in the same month', () => {
    const property = makeProperty();
    const unit = makeUnit('u1', 'A1');
    const tenant = makeTenant('t1', 'Rahim');
    const lease = makeLease({ id: 'l1', unitId: 'u1', tenantId: 't1' });
    const termsHistory = [
      makeTerms('l1', '2026-01', { rent: 18000, water: 0, gas: 0, cleaner: 0 }),
    ];

    const payments = [
      makePayment('p1', 'l1', 'u1', '2026-01', 6000, '2026-01-03', '09:00:00.000Z'),
      makePayment('p2', 'l1', 'u1', '2026-01', 7000, '2026-01-12', '10:00:00.000Z'),
    ];

    const partialLedger = calculateMonthlyUnitLedger({
      unit,
      lease,
      tenant,
      targetMonth: '2026-01',
      termsHistory,
      monthlyCharges: [],
      payments,
    });

    expect(partialLedger.paidThisMonth).toBe(13000);
    expect(partialLedger.remainingDue).toBe(5000);
    expect(partialLedger.advanceEnding).toBe(0);
    expect(partialLedger.status).toBe('partly_paid');
    expect(partialLedger.payments.map((p) => p.id)).toEqual(['p2', 'p1']);

    // Receipt text summary includes Total Paid This Month when multiple partial payments exist
    const receiptText = buildReceiptTextSummary({
      lang: 'en',
      banglaNumerals: false,
      property,
      ledger: partialLedger,
      payment: payments[1],
    });
    expect(receiptText).toContain('Amount Paid: ৳\u00A07,000');
    expect(receiptText).toContain('Total Paid This Month: ৳\u00A013,000');
    expect(receiptText).toContain('Left to pay: ৳\u00A05,000');

    // Final installment settles remaining balance
    const fullLedger = calculateMonthlyUnitLedger({
      unit,
      lease,
      tenant,
      targetMonth: '2026-01',
      termsHistory,
      monthlyCharges: [],
      payments: [
        ...payments,
        makePayment('p3', 'l1', 'u1', '2026-01', 5000, '2026-01-20'),
      ],
    });
    expect(fullLedger.paidThisMonth).toBe(18000);
    expect(fullLedger.remainingDue).toBe(0);
    expect(fullLedger.status).toBe('paid');
  });

  test('3. Advance payments & negative openingBalance credit roll across multiple months', () => {
    const unit = makeUnit('u1', 'B1');
    const tenant = makeTenant('t1', 'Nadia');
    // Tenant starts Jan with 25,000 advance credit; monthly bill is 10,000
    const lease = makeLease({
      id: 'l1',
      unitId: 'u1',
      tenantId: 't1',
      openingBalance: -25000,
    });
    const termsHistory = [
      makeTerms('l1', '2026-01', { rent: 10000, water: 0, gas: 0, cleaner: 0 }),
    ];

    const jan = calculateMonthlyUnitLedger({
      unit,
      lease,
      tenant,
      targetMonth: '2026-01',
      termsHistory,
      monthlyCharges: [],
      payments: [],
    });
    expect(jan.carryIn).toBe(-25000);
    expect(jan.effectiveDue).toBe(0);
    expect(jan.remainingDue).toBe(0);
    expect(jan.advanceEnding).toBe(15000);
    expect(jan.status).toBe('paid');

    const mar = calculateMonthlyUnitLedger({
      unit,
      lease,
      tenant,
      targetMonth: '2026-03',
      termsHistory,
      monthlyCharges: [],
      payments: [],
    });
    // Mar: 10,000 bill - 5,000 carryIn advance = 5,000 due -> partly_paid even with 0 cash in March
    expect(mar.carryIn).toBe(-5000);
    expect(mar.grossCharge).toBe(10000);
    expect(mar.effectiveDue).toBe(5000);
    expect(mar.paidThisMonth).toBe(0);
    expect(mar.remainingDue).toBe(5000);
    expect(mar.status).toBe('partly_paid');

    // Paying 20,000 in March clears 5,000 due and creates 15,000 advance for April
    const apr = calculateMonthlyUnitLedger({
      unit,
      lease,
      tenant,
      targetMonth: '2026-04',
      termsHistory,
      monthlyCharges: [],
      payments: [makePayment('p_mar', 'l1', 'u1', '2026-03', 20000)],
    });
    expect(apr.carryIn).toBe(-15000);
    expect(apr.advanceEnding).toBe(5000);
    expect(apr.status).toBe('paid');
  });

  test('4. Outstanding dues snowball accurately and clear on catch-up payment', () => {
    const unit = makeUnit('u1', 'B2');
    const tenant = makeTenant('t1', 'Tariq');
    const lease = makeLease({
      id: 'l1',
      unitId: 'u1',
      tenantId: 't1',
      openingBalance: 4000,
    });
    const termsHistory = [
      makeTerms('l1', '2026-01', { rent: 12000, water: 0, gas: 0, cleaner: 0 }),
    ];
    const payments = [
      makePayment('p1', 'l1', 'u1', '2026-01', 10000), // leaves 6,000 due
      makePayment('p2', 'l1', 'u1', '2026-03', 30000), // catches up Feb + Mar
    ];

    const feb = calculateMonthlyUnitLedger({
      unit,
      lease,
      tenant,
      targetMonth: '2026-02',
      termsHistory,
      monthlyCharges: [],
      payments,
    });
    expect(feb.carryIn).toBe(6000);
    expect(feb.effectiveDue).toBe(18000);
    expect(feb.remainingDue).toBe(18000);
    expect(feb.status).toBe('unpaid');

    const mar = calculateMonthlyUnitLedger({
      unit,
      lease,
      tenant,
      targetMonth: '2026-03',
      termsHistory,
      monthlyCharges: [],
      payments,
    });
    expect(mar.carryIn).toBe(18000);
    expect(mar.effectiveDue).toBe(30000);
    expect(mar.remainingDue).toBe(0);
    expect(mar.status).toBe('paid');
  });

  test('5. Security deposits & settlements stay completely separate from rent ledgers and rental income', () => {
    const property = makeProperty();
    const unit = makeUnit('u1', 'C1');
    const tenant = makeTenant('t1', 'Farhana');
    const lease = makeLease({
      id: 'l1',
      unitId: 'u1',
      tenantId: 't1',
      startDate: '2026-01-01',
      trackingStartMonth: '2026-01',
      endDate: '2026-03-31',
      depositAmount: 30000,
      depositDate: '2026-01-01',
      depositStatus: 'partial_deducted',
      depositReturnedAmount: 25000,
      depositReturnDate: '2026-04-02',
      depositNote: 'Deducted 5,000 for painting',
      status: 'closed',
    });
    const termsHistory = [
      makeTerms('l1', '2026-01', { rent: 15000, water: 0, gas: 0, cleaner: 0 }),
    ];
    const payments = [
      makePayment('p1', 'l1', 'u1', '2026-01', 15000),
      makePayment('p2', 'l1', 'u1', '2026-02', 15000),
      makePayment('p3', 'l1', 'u1', '2026-03', 15000),
    ];

    const marLedger = calculateMonthlyUnitLedger({
      unit,
      lease,
      tenant,
      targetMonth: '2026-03',
      termsHistory,
      monthlyCharges: [],
      payments,
    });
    expect(marLedger.grossCharge).toBe(15000);
    expect(marLedger.remainingDue).toBe(0);

    const dash = buildPropertyDashboard({
      propertyId: property.id,
      month: '2026-03',
      units: [unit],
      leases: [lease],
      tenants: [tenant],
      termsHistory,
      monthlyCharges: [],
      payments,
    });
    expect(dash.ytdCollected).toBe(45000);

    const yearly = buildYearlySummaryData({
      propertyId: property.id,
      year: '2026',
      units: [unit],
      leases: [lease],
      tenants: [tenant],
      termsHistory,
      monthlyCharges: [],
      payments,
      asOfMonth: '2026-04',
    });
    expect(yearly.yearCollectedTotal).toBe(45000);
  });

  test('6. Rent changes during active lease + single-month utility overrides preserve past months', () => {
    const unit = makeUnit('u1', 'C2');
    const tenant = makeTenant('t1', 'Sajib');
    const lease = makeLease({ id: 'l1', unitId: 'u1', tenantId: 't1' });
    const termsHistory: LeaseTermsHistory[] = [
      makeTerms('l1', '2026-01', { rent: 15000, water: 500, gas: 1080, cleaner: 300 }),
      makeTerms('l1', '2026-04', { rent: 17000, water: 600, gas: 1080, cleaner: 300 }),
    ];
    const monthlyCharges: MonthlyCharge[] = [
      {
        id: 'mc_feb',
        leaseId: 'l1',
        month: '2026-02',
        rent: 15000,
        water: 500,
        electricity: 1420,
        gas: 1080,
        cleaner: 300,
        others: 0,
        adjustmentNote: 'AC meter',
      },
    ];
    const payments = [
      makePayment('p1', 'l1', 'u1', '2026-01', 16880),
      makePayment('p2', 'l1', 'u1', '2026-02', 18300),
      makePayment('p3', 'l1', 'u1', '2026-03', 16880),
    ];

    const jan = calculateMonthlyUnitLedger({
      unit,
      lease,
      tenant,
      targetMonth: '2026-01',
      termsHistory,
      monthlyCharges,
      payments,
    });
    const feb = calculateMonthlyUnitLedger({
      unit,
      lease,
      tenant,
      targetMonth: '2026-02',
      termsHistory,
      monthlyCharges,
      payments,
    });
    const mar = calculateMonthlyUnitLedger({
      unit,
      lease,
      tenant,
      targetMonth: '2026-03',
      termsHistory,
      monthlyCharges,
      payments,
    });
    const apr = calculateMonthlyUnitLedger({
      unit,
      lease,
      tenant,
      targetMonth: '2026-04',
      termsHistory,
      monthlyCharges,
      payments,
    });

    expect(jan.grossCharge).toBe(16880);
    expect(feb.isAdjustedThisMonth).toBe(true);
    expect(feb.grossCharge).toBe(18300);
    expect(mar.isAdjustedThisMonth).toBe(false);
    expect(mar.grossCharge).toBe(16880);
    expect(mar.remainingDue).toBe(0);
    expect(apr.grossCharge).toBe(18980);
    expect(apr.carryIn).toBe(0);

    // Fallback when termsHistory only starts later than target month
    const futureOnly = resolveTermsForMonth(
      'l_future',
      '2026-01',
      [makeTerms('l_future', '2026-05', { rent: 20000, water: 0, gas: 0, cleaner: 0 })],
      []
    );
    expect(sumTerms(futureOnly.terms)).toBe(20000);
  });

  test('7. Date boundaries: year rollover, month-end, trackingStartMonth, closed leases & >240-month leases', () => {
    // Pure month math avoids timezone/DST bugs and crosses Dec->Jan cleanly
    expect(shiftMonth('2025-12', 1)).toBe('2026-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-01', 12)).toBe('2027-01');
    expect(shiftMonth('bad-month', 1)).toBe('bad-month');
    expect(isValidMonthKey('2026-02')).toBe(true);
    expect(isValidMonthKey('2026-13')).toBe(false);
    expect(listMonthsBetween('2026-05', '2026-03')).toEqual([]);

    // 25-year lease (>240 months) must calculate cleanly without returning 0/baseline
    const longUnit = makeUnit('u_long', 'L1');
    const longTenant = makeTenant('t_long', 'Long Tenant');
    const longLease = makeLease({
      id: 'l_long',
      unitId: 'u_long',
      tenantId: 't_long',
      startDate: '2000-01-01',
      trackingStartMonth: '2000-01',
    });
    const longTerms = [
      makeTerms('l_long', '2000-01', { rent: 1000, water: 0, gas: 0, cleaner: 0 }),
    ];
    const longMonths = listMonthsBetween('2000-01', '2025-01');
    expect(longMonths).toHaveLength(301);

    const longLedger = calculateMonthlyUnitLedger({
      unit: longUnit,
      lease: longLease,
      tenant: longTenant,
      targetMonth: '2025-01',
      termsHistory: longTerms,
      monthlyCharges: [],
      payments: [],
    });
    expect(longLedger.carryIn).toBe(300000);
    expect(longLedger.effectiveDue).toBe(301000);

    // Pre-trackingStartMonth target returns neutral paid baseline (0 due)
    const preTracking = calculateMonthlyUnitLedger({
      unit: longUnit,
      lease: makeLease({
        id: 'l_pre',
        unitId: 'u_long',
        tenantId: 't_long',
        startDate: '2020-01-01',
        trackingStartMonth: '2026-03',
        openingBalance: 9000,
      }),
      tenant: longTenant,
      targetMonth: '2026-02',
      termsHistory: [makeTerms('l_pre', '2026-03', { rent: 10000, water: 0, gas: 0, cleaner: 0 })],
      monthlyCharges: [],
      payments: [],
    });
    expect(preTracking.carryIn).toBe(0);
    expect(preTracking.effectiveDue).toBe(0);
    expect(preTracking.status).toBe('paid');

    // Lease closed with endDate 2026-05-31 even if closedAt recorded 2026-06-02
    const closedLease = makeLease({
      id: 'l_c',
      unitId: 'u1',
      tenantId: 't1',
      startDate: '2026-01-01',
      trackingStartMonth: '2026-01',
      endDate: '2026-05-31',
      closedAt: '2026-06-02T10:00:00.000Z',
      status: 'closed',
    });
    expect(isLeaseActiveInMonth(closedLease, '2026-05')).toBe(true);
    expect(isLeaseActiveInMonth(closedLease, '2026-06')).toBe(false);
  });

  test('8 & 9. Retrospective payments, payment edit/deletion, no double counting, cross-unit filter', () => {
    const property = makeProperty();
    const unit1 = makeUnit('u1', 'A1');
    const unit2 = makeUnit('u2', 'A2');
    const tenant1 = makeTenant('t1', 'Aziz');
    const lease1 = makeLease({ id: 'l1', unitId: 'u1', tenantId: 't1' });
    const termsHistory = [
      makeTerms('l1', '2026-01', { rent: 10000, water: 0, gas: 0, cleaner: 0 }),
    ];

    // Retrospective payment paid in March for January billing month + bogus cross-unit mismatched payment
    const payJanLate = makePayment('p_late', 'l1', 'u1', '2026-01', 10000, '2026-03-04');
    const payFeb = makePayment('p_feb', 'l1', 'u1', '2026-02', 6000, '2026-02-10');
    const bogusWrongUnit = makePayment('p_bogus', 'l1', 'u2', '2026-02', 50000, '2026-02-11');

    const feb1 = calculateMonthlyUnitLedger({
      unit: unit1,
      lease: lease1,
      tenant: tenant1,
      targetMonth: '2026-02',
      termsHistory,
      monthlyCharges: [],
      payments: [payJanLate, payFeb, bogusWrongUnit],
    });
    // Cross-unit payment excluded; January late payment covers Jan cleanly so carryIn is 0
    expect(feb1.carryIn).toBe(0);
    expect(feb1.paidThisMonth).toBe(6000);
    expect(feb1.remainingDue).toBe(4000);

    // Edit p_feb from 6,000 -> 10,000, delete payJanLate -> downstream Feb & Mar update cleanly
    const marAfterEditDelete = calculateMonthlyUnitLedger({
      unit: unit1,
      lease: lease1,
      tenant: tenant1,
      targetMonth: '2026-03',
      termsHistory,
      monthlyCharges: [],
      payments: [{ ...payFeb, amount: 10000 }],
    });
    expect(marAfterEditDelete.carryIn).toBe(10000); // Jan unpaid 10,000 + Feb 0 net
    expect(marAfterEditDelete.effectiveDue).toBe(20000);

    // Dashboard sums unit2 vacant & unit1 properly without double counting
    const dash = buildPropertyDashboard({
      propertyId: property.id,
      month: '2026-02',
      units: [unit1, unit2],
      leases: [lease1],
      tenants: [tenant1],
      termsHistory,
      monthlyCharges: [],
      payments: [payJanLate, payFeb],
    });
    expect(dash.totalPaid).toBe(6000);
    expect(dash.ytdCollected).toBe(16000);
  });

  test('10. Tenant replacement & historical primary lease resolution match Dashboard', () => {
    const unit = makeUnit('u1', 'D1');
    const tOld = makeTenant('t_old', 'Old Tenant');
    const tNew = makeTenant('t_new', 'New Tenant');
    const oldLease = makeLease({
      id: 'l_old',
      unitId: 'u1',
      tenantId: 't_old',
      startDate: '2026-01-01',
      trackingStartMonth: '2026-01',
      endDate: '2026-04-30',
      status: 'closed',
    });
    const newLease = makeLease({
      id: 'l_new',
      unitId: 'u1',
      tenantId: 't_new',
      startDate: '2026-06-01',
      trackingStartMonth: '2026-06',
      status: 'active',
    });
    const leases = [oldLease, newLease];

    // Historical month returns old closed lease
    expect(getPrimaryLeaseForUnitInMonth('u1', '2026-03', leases)?.id).toBe('l_old');
    // Gap month (vacant) returns undefined
    expect(getPrimaryLeaseForUnitInMonth('u1', '2026-05', leases)).toBeUndefined();
    // Current month returns active lease
    expect(getPrimaryLeaseForUnitInMonth('u1', '2026-07', leases)?.id).toBe('l_new');

    // Overlapping turnover in the same month prefers active lease, while getLeasesForUnitInMonth returns both
    const turnoverOld: Lease = { ...oldLease, endDate: '2026-06-02' };
    expect(getLeasesForUnitInMonth('u1', '2026-06', [turnoverOld, newLease])).toHaveLength(2);
    expect(
      getPrimaryLeaseForUnitInMonth('u1', '2026-06', [turnoverOld, newLease])?.id
    ).toBe('l_new');
    expect(tOld.id).not.toBe(tNew.id);
    expect(unit.id).toBe('u1');
  });

  test('11. Yearly Summary caps unpaid months after asOfMonth and marks prepaid future months', () => {
    const property = makeProperty();
    const unit = makeUnit('u1', 'E1');
    const tenant = makeTenant('t1', 'Kamal');
    const lease = makeLease({
      id: 'l1',
      unitId: 'u1',
      tenantId: 't1',
      startDate: '2026-01-01',
      trackingStartMonth: '2026-01',
      status: 'active',
    });
    const termsHistory = [
      makeTerms('l1', '2026-01', { rent: 10000, water: 0, gas: 0, cleaner: 0 }),
    ];
    const payments = [
      makePayment('p1', 'l1', 'u1', '2026-01', 10000),
      makePayment('p2', 'l1', 'u1', '2026-02', 10000),
      // Advance rent explicitly recorded for future month August while asOfMonth is March
      makePayment('p_aug', 'l1', 'u1', '2026-08', 10000, '2026-03-01'),
    ];

    const yearly = buildYearlySummaryData({
      propertyId: property.id,
      year: '2026',
      units: [unit],
      leases: [lease],
      tenants: [tenant],
      termsHistory,
      monthlyCharges: [],
      payments,
      asOfMonth: '2026-03',
    });

    // Only Jan..Mar (<= asOfMonth) plus Aug (prepaid future month) appear — Apr..Jul & Sep..Dec do not project fake debt
    expect(yearly.monthRows.map((r) => r.month)).toEqual([
      '2026-01',
      '2026-02',
      '2026-03',
      '2026-08',
    ]);
    expect(yearly.monthRows[2]).toMatchObject({
      month: '2026-03',
      totalDue: 10000,
      totalPaid: 0,
      totalPending: 10000,
      isFutureMonth: false,
    });
    expect(yearly.monthRows[3]).toMatchObject({
      month: '2026-08',
      totalDue: 0,
      totalPaid: 10000,
      totalPending: 0,
      isFutureMonth: true,
    });

    // Monthly paid sum strictly reconciles with yearCollectedTotal and unit/tenant totals
    const sumMonths = yearly.monthRows.reduce((s, r) => s + r.totalPaid, 0);
    expect(sumMonths).toBe(30000);
    expect(yearly.yearCollectedTotal).toBe(30000);
    expect(yearly.unitTotals[0].totalPaidInYear).toBe(30000);

    // Viewing an entire upcoming year (2027) with no payments produces empty monthRows and 0 total
    const futureYear = buildYearlySummaryData({
      propertyId: property.id,
      year: '2027',
      units: [unit],
      leases: [lease],
      tenants: [tenant],
      termsHistory,
      monthlyCharges: [],
      payments,
      asOfMonth: '2026-12',
    });
    expect(futureYear.monthRows).toEqual([]);
    expect(futureYear.yearCollectedTotal).toBe(0);
  });

  test('12. Whole-Taka rounding, -0 normalization, local date formatting & backup integer validation', () => {
    expect(Object.is(toIntTaka(-0), 0)).toBe(true);
    expect(Object.is(toIntTaka('-0'), 0)).toBe(true);
    expect(toIntTaka(1500.6)).toBe(1501);
    expect(toIntTaka('৳ 12,500')).toBe(12500);
    expect(toNonNegativeIntTaka(-500)).toBe(0);
    expect(getTodayDateKey(new Date(2026, 11, 8, 23, 55))).toBe('2026-12-08');

    // Fractional monetary values are rejected by whole-Taka backup validator
    expect(() =>
      validateBackupPayload({
        version: 3,
        exportedAt: '2026-12-08T10:00:00.000Z',
        includesPhotos: false,
        properties: [makeProperty()],
        units: [makeUnit('u1', 'A1')],
        tenants: [makeTenant('t1', 'Test')],
        leases: [makeLease({ id: 'l1', unitId: 'u1', tenantId: 't1' })],
        termsHistory: [
          makeTerms('l1', '2026-01', { rent: 15000.5 }),
        ],
        monthlyCharges: [],
        payments: [],
        settings: {},
      })
    ).toThrow(/Invalid monetary value/);
  });
});
