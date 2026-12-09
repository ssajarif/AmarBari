import { afterEach, describe, expect, test } from 'bun:test';
import {
  buildPropertyDashboard,
  calculateMonthlyUnitLedger,
  isLeaseActiveInMonth,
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
import {
  buildYearlySummaryData,
  exportYearlyCsv,
} from '../src/utils/reportExporter';

const originalDocument = globalThis.document;
const originalCreateObjectURL = globalThis.URL.createObjectURL;
const originalRevokeObjectURL = globalThis.URL.revokeObjectURL;

afterEach(() => {
  globalThis.document = originalDocument;
  globalThis.URL.createObjectURL = originalCreateObjectURL;
  globalThis.URL.revokeObjectURL = originalRevokeObjectURL;
});

async function captureYearlyCsv(
  runExport: () => void
): Promise<{ filename: string; text: string }> {
  let capturedBlob: Blob | null = null;
  let capturedFilename = '';

  globalThis.URL.createObjectURL = ((blob: Blob) => {
    capturedBlob = blob;
    return 'blob:mock-yearly-csv';
  }) as typeof URL.createObjectURL;
  globalThis.URL.revokeObjectURL = (() => {}) as typeof URL.revokeObjectURL;

  const anchorMock = {
    href: '',
    download: '',
    click: () => {
      capturedFilename = anchorMock.download;
    },
  };

  globalThis.document = {
    createElement: () => anchorMock,
    body: {
      appendChild: () => {},
      removeChild: () => {},
    },
  } as unknown as Document;

  runExport();
  expect(capturedBlob).not.toBeNull();
  const bytes = new Uint8Array(await (capturedBlob as unknown as Blob).arrayBuffer());
  const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
  return { filename: capturedFilename, text };
}

function makeProperty(id = 'prop_1'): Property {
  return {
    id,
    name: 'Shapla Bhaban',
    address: 'Dhaka',
    createdAt: '2025-01-01T00:00:00.000Z',
  };
}

function makeUnit(id: string, name: string, sortOrder = 0, isHidden = false): Unit {
  return {
    id,
    propertyId: 'prop_1',
    name,
    sortOrder,
    isHidden,
  };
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

function makeLease(overrides: Partial<Lease> & Pick<Lease, 'id' | 'unitId' | 'tenantId'>): Lease {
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

function makeTerms(leaseId: string, rent: number, effectiveFromMonth = '2026-01'): LeaseTermsHistory {
  return {
    id: `terms_${leaseId}_${effectiveFromMonth}`,
    leaseId,
    effectiveFromMonth,
    rent,
    water: 0,
    electricity: 0,
    gas: 0,
    cleaner: 0,
    others: 0,
  };
}

function makePayment(
  id: string,
  leaseId: string,
  unitId: string,
  month: string,
  amount: number,
  date?: string
): Payment {
  const payDate = date || `${month}-05`;
  return {
    id,
    leaseId,
    unitId,
    propertyId: 'prop_1',
    month,
    amount,
    date: payDate,
    createdAt: `${payDate}T10:00:00.000Z`,
    updatedAt: `${payDate}T10:00:00.000Z`,
  };
}

describe('Amar Bari Yearly Summary & Historical Tenant Attribution Suite', () => {
  test('1. One tenant throughout the year matches unit, tenant, monthly, and yearly totals', () => {
    const property = makeProperty();
    const unit = makeUnit('u1', 'A1');
    const tenant = makeTenant('t1', 'Rahim Mia');
    const lease = makeLease({ id: 'l1', unitId: 'u1', tenantId: 't1' });
    const termsHistory = [makeTerms('l1', 15000, '2026-01')];
    const payments = [
      '2026-01',
      '2026-02',
      '2026-03',
      '2026-04',
      '2026-05',
      '2026-06',
      '2026-07',
      '2026-08',
      '2026-09',
      '2026-10',
      '2026-11',
      '2026-12',
    ].map((m, idx) => makePayment(`p_${idx}`, 'l1', 'u1', m, 15000));

    const summary = buildYearlySummaryData({
      propertyId: property.id,
      year: '2026',
      units: [unit],
      leases: [lease],
      tenants: [tenant],
      termsHistory,
      monthlyCharges: [],
      payments,
    });

    expect(summary.yearCollectedTotal).toBe(180000);
    expect(summary.unitTotals).toHaveLength(1);
    expect(summary.unitTotals[0].unitName).toBe('A1');
    expect(summary.unitTotals[0].tenantName).toBe('Rahim Mia');
    expect(summary.unitTotals[0].tenantNames).toEqual(['Rahim Mia']);
    expect(summary.unitTotals[0].totalPaidInYear).toBe(180000);

    expect(summary.tenantTotals).toHaveLength(1);
    expect(summary.tenantTotals[0]).toMatchObject({
      unitId: 'u1',
      unitName: 'A1',
      tenantId: 't1',
      tenantName: 'Rahim Mia',
      totalPaidInYear: 180000,
      paymentCount: 12,
      firstMonthInYear: '2026-01',
      lastMonthInYear: '2026-12',
      hasActiveLease: true,
    });

    const monthlySum = summary.monthRows.reduce((s, r) => s + r.totalPaid, 0);
    expect(monthlySum).toBe(180000);
    expect(summary.monthRows.every((r) => r.totalDue === 15000 && r.totalPending === 0)).toBe(
      true
    );

    // Existing calculateMonthlyUnitLedger remains unchanged
    const decLedger = calculateMonthlyUnitLedger({
      unit,
      lease,
      tenant,
      targetMonth: '2026-12',
      termsHistory,
      monthlyCharges: [],
      payments,
    });
    expect(decLedger.grossCharge).toBe(15000);
    expect(decLedger.paidThisMonth).toBe(15000);
    expect(decLedger.remainingDue).toBe(0);
    expect(decLedger.status).toBe('paid');
  });

  test('2. Two tenants in the same unit during one year keep distinct tenant attribution and accurate unit total', () => {
    const property = makeProperty();
    const unit = makeUnit('u1', 'A1');
    const tenant1 = makeTenant('t1', 'Alice Begum');
    const tenant2 = makeTenant('t2', 'Bob Chowdhury');

    const lease1 = makeLease({
      id: 'l1',
      unitId: 'u1',
      tenantId: 't1',
      startDate: '2025-03-01',
      trackingStartMonth: '2026-01',
      endDate: '2026-05-31',
      closedAt: '2026-06-02T09:00:00.000Z', // closed 2 days after move-out
      status: 'closed',
    });
    const lease2 = makeLease({
      id: 'l2',
      unitId: 'u1',
      tenantId: 't2',
      startDate: '2026-06-01',
      trackingStartMonth: '2026-06',
      status: 'active',
    });

    const termsHistory = [
      makeTerms('l1', 20000, '2026-01'),
      makeTerms('l2', 22000, '2026-06'),
    ];

    const payments = [
      makePayment('p1', 'l1', 'u1', '2026-01', 20000),
      makePayment('p2', 'l1', 'u1', '2026-02', 20000),
      makePayment('p3', 'l1', 'u1', '2026-03', 20000),
      makePayment('p4', 'l1', 'u1', '2026-04', 20000),
      makePayment('p5', 'l1', 'u1', '2026-05', 20000),
      makePayment('p6', 'l2', 'u1', '2026-06', 22000),
      makePayment('p7', 'l2', 'u1', '2026-07', 22000),
      makePayment('p8', 'l2', 'u1', '2026-08', 22000),
    ];

    // Closed lease endDate ('2026-05-31') prevents false June overlap even when closedAt is June 2
    expect(isLeaseActiveInMonth(lease1, '2026-05')).toBe(true);
    expect(isLeaseActiveInMonth(lease1, '2026-06')).toBe(false);

    const summary = buildYearlySummaryData({
      propertyId: property.id,
      year: '2026',
      units: [unit],
      leases: [lease1, lease2],
      tenants: [tenant1, tenant2],
      termsHistory,
      monthlyCharges: [],
      payments,
    });

    // Unit-level total sums all payments on unit A1 (100,000 + 66,000 = 166,000)
    expect(summary.yearCollectedTotal).toBe(166000);
    expect(summary.unitTotals).toHaveLength(1);
    expect(summary.unitTotals[0].totalPaidInYear).toBe(166000);
    // Unit row does NOT falsely label Alice's payments as only Bob
    expect(summary.unitTotals[0].tenantNames).toEqual([
      'Alice Begum',
      'Bob Chowdhury',
    ]);
    expect(summary.unitTotals[0].tenantName).toBe('Alice Begum, Bob Chowdhury');

    // Tenant-level totals preserve exact split between Alice and Bob
    expect(summary.tenantTotals).toHaveLength(2);
    expect(summary.tenantTotals[0]).toMatchObject({
      unitName: 'A1',
      tenantId: 't1',
      tenantName: 'Alice Begum',
      totalPaidInYear: 100000,
      paymentCount: 5,
      firstMonthInYear: '2026-01',
      lastMonthInYear: '2026-05',
      hasActiveLease: false,
    });
    expect(summary.tenantTotals[1]).toMatchObject({
      unitName: 'A1',
      tenantId: 't2',
      tenantName: 'Bob Chowdhury',
      totalPaidInYear: 66000,
      paymentCount: 3,
      firstMonthInYear: '2026-06',
      lastMonthInYear: '2026-12',
      hasActiveLease: true,
    });

    // Historical months (Jan-May) reflect Alice's closed lease rather than 0
    const janRow = summary.monthRows.find((r) => r.month === '2026-01')!;
    const mayRow = summary.monthRows.find((r) => r.month === '2026-05')!;
    const junRow = summary.monthRows.find((r) => r.month === '2026-06')!;
    expect(janRow.totalDue).toBe(20000);
    expect(janRow.totalPaid).toBe(20000);
    expect(mayRow.totalDue).toBe(20000);
    expect(mayRow.totalPaid).toBe(20000);
    expect(junRow.totalDue).toBe(22000);
    expect(junRow.totalPaid).toBe(22000);

    const monthlySum = summary.monthRows.reduce((s, r) => s + r.totalPaid, 0);
    expect(monthlySum).toBe(166000);

    // Same-month dashboard query for March 2026 sees Alice's occupied ledger
    const marchDash = buildPropertyDashboard({
      propertyId: property.id,
      month: '2026-03',
      units: [unit],
      leases: [lease1, lease2],
      tenants: [tenant1, tenant2],
      termsHistory,
      monthlyCharges: [],
      payments,
    });
    expect(marchDash.occupiedCount).toBe(1);
    expect(marchDash.vacantCount).toBe(0);
    expect(marchDash.totalPaid).toBe(20000);
  });

  test('3. Tenant moving out before year-end (unit currently vacant) preserves tenant attribution', () => {
    const property = makeProperty();
    const unit = makeUnit('u1', 'B1');
    const tenant = makeTenant('t1', 'Salma Khatun');
    const closedLease = makeLease({
      id: 'l1',
      unitId: 'u1',
      tenantId: 't1',
      startDate: '2026-01-01',
      trackingStartMonth: '2026-01',
      endDate: '2026-04-30',
      closedAt: '2026-04-30T15:00:00.000Z',
      status: 'closed',
    });
    const termsHistory = [makeTerms('l1', 12000, '2026-01')];
    const payments = [
      makePayment('p1', 'l1', 'u1', '2026-01', 12000),
      makePayment('p2', 'l1', 'u1', '2026-02', 12000),
      makePayment('p3', 'l1', 'u1', '2026-03', 12000),
      makePayment('p4', 'l1', 'u1', '2026-04', 12000),
    ];

    const summary = buildYearlySummaryData({
      propertyId: property.id,
      year: '2026',
      units: [unit],
      leases: [closedLease],
      tenants: [tenant],
      termsHistory,
      monthlyCharges: [],
      payments,
    });

    expect(summary.yearCollectedTotal).toBe(48000);
    expect(summary.unitTotals[0].tenantName).toBe('Salma Khatun');
    expect(summary.unitTotals[0].totalPaidInYear).toBe(48000);
    expect(summary.tenantTotals).toHaveLength(1);
    expect(summary.tenantTotals[0]).toMatchObject({
      tenantName: 'Salma Khatun',
      totalPaidInYear: 48000,
      hasActiveLease: false,
      firstMonthInYear: '2026-01',
      lastMonthInYear: '2026-04',
    });

    // Vacant months (May-Dec) have 0 due and 0 paid
    const mayRow = summary.monthRows.find((r) => r.month === '2026-05')!;
    expect(mayRow.totalDue).toBe(0);
    expect(mayRow.totalPaid).toBe(0);
  });

  test('4. New tenant moving in during the year + lease renewal + prior year isolation', () => {
    const property = makeProperty();
    const unit = makeUnit('u1', 'C1');
    const oldTenant = makeTenant('t_old', 'Kamal Uddin');
    const newTenant = makeTenant('t_new', 'Nadia Rahman');

    // Old tenant occupied all of 2025 (closed Dec 2025)
    const oldLease2025 = makeLease({
      id: 'l_2025',
      unitId: 'u1',
      tenantId: 't_old',
      startDate: '2025-01-01',
      trackingStartMonth: '2025-01',
      endDate: '2025-12-31',
      closedAt: '2025-12-31T10:00:00.000Z',
      status: 'closed',
    });

    // New tenant moves in Aug 2026, then renews lease in Nov 2026 (same tenant)
    const newLeaseAug = makeLease({
      id: 'l_2026_1',
      unitId: 'u1',
      tenantId: 't_new',
      startDate: '2026-08-01',
      trackingStartMonth: '2026-08',
      endDate: '2026-10-31',
      closedAt: '2026-10-31T10:00:00.000Z',
      status: 'closed',
    });
    const newLeaseRenewed = makeLease({
      id: 'l_2026_2',
      unitId: 'u1',
      tenantId: 't_new',
      startDate: '2026-11-01',
      trackingStartMonth: '2026-11',
      status: 'active',
    });

    const termsHistory = [
      makeTerms('l_2025', 16000, '2025-01'),
      makeTerms('l_2026_1', 18000, '2026-08'),
      makeTerms('l_2026_2', 19000, '2026-11'),
    ];
    const payments = [
      makePayment('p_25_1', 'l_2025', 'u1', '2025-06', 16000),
      makePayment('p_25_2', 'l_2025', 'u1', '2025-12', 16000),
      makePayment('p_26_1', 'l_2026_1', 'u1', '2026-08', 18000),
      makePayment('p_26_2', 'l_2026_1', 'u1', '2026-09', 18000),
      makePayment('p_26_3', 'l_2026_1', 'u1', '2026-10', 18000),
      makePayment('p_26_4', 'l_2026_2', 'u1', '2026-11', 19000),
      makePayment('p_26_5', 'l_2026_2', 'u1', '2026-12', 19000),
    ];

    // 2025 report must attribute ONLY to Kamal Uddin, never Nadia Rahman
    const summary2025 = buildYearlySummaryData({
      propertyId: property.id,
      year: '2025',
      units: [unit],
      leases: [oldLease2025, newLeaseAug, newLeaseRenewed],
      tenants: [oldTenant, newTenant],
      termsHistory,
      monthlyCharges: [],
      payments,
    });
    expect(summary2025.yearCollectedTotal).toBe(32000);
    expect(summary2025.unitTotals[0].tenantName).toBe('Kamal Uddin');
    expect(summary2025.tenantTotals).toHaveLength(1);
    expect(summary2025.tenantTotals[0].tenantName).toBe('Kamal Uddin');
    expect(summary2025.tenantTotals[0].totalPaidInYear).toBe(32000);

    // 2026 report attributes ONLY to Nadia Rahman and merges her renewed lease cleanly at tenant level
    const summary2026 = buildYearlySummaryData({
      propertyId: property.id,
      year: '2026',
      units: [unit],
      leases: [oldLease2025, newLeaseAug, newLeaseRenewed],
      tenants: [oldTenant, newTenant],
      termsHistory,
      monthlyCharges: [],
      payments,
    });
    expect(summary2026.yearCollectedTotal).toBe(92000);
    expect(summary2026.unitTotals[0].tenantName).toBe('Nadia Rahman');
    expect(summary2026.unitTotals[0].tenantNames).toEqual(['Nadia Rahman']);
    expect(summary2026.tenantTotals).toHaveLength(1);
    expect(summary2026.tenantTotals[0]).toMatchObject({
      tenantId: 't_new',
      tenantName: 'Nadia Rahman',
      leaseIds: ['l_2026_1', 'l_2026_2'],
      totalPaidInYear: 92000,
      paymentCount: 5,
      firstMonthInYear: '2026-08',
      lastMonthInYear: '2026-12',
      hasActiveLease: true,
    });
  });

  test('5. Payments recorded after a lease ends still attribute to the original tenant without inflating post-lease rent', () => {
    const property = makeProperty();
    const unit = makeUnit('u1', 'D1');
    const tenant1 = makeTenant('t1', 'Tariqul Islam');
    const tenant2 = makeTenant('t2', 'Farhana Yasmin');

    // Tariqul leased in 2025 and moved out Dec 31, 2025
    const lease1 = makeLease({
      id: 'l1',
      unitId: 'u1',
      tenantId: 't1',
      startDate: '2025-01-01',
      trackingStartMonth: '2025-01',
      endDate: '2025-12-31',
      closedAt: '2025-12-31T10:00:00.000Z',
      status: 'closed',
    });
    // Farhana moved in Jan 2026
    const lease2 = makeLease({
      id: 'l2',
      unitId: 'u1',
      tenantId: 't2',
      startDate: '2026-01-01',
      trackingStartMonth: '2026-01',
      status: 'active',
    });

    const termsHistory = [
      makeTerms('l1', 15000, '2025-01'),
      makeTerms('l2', 17000, '2026-01'),
    ];
    const payments: Payment[] = [
      // Late settlement payment for Tariqul recorded under 2026-01 after his 2025 lease ended
      makePayment('p_late', 'l1', 'u1', '2026-01', 5000, '2026-01-12'),
      makePayment('p_f1', 'l2', 'u1', '2026-01', 17000, '2026-01-05'),
    ];
    const originalPaymentsSnapshot = JSON.stringify(payments);

    const summary = buildYearlySummaryData({
      propertyId: property.id,
      year: '2026',
      units: [unit],
      leases: [lease1, lease2],
      tenants: [tenant1, tenant2],
      termsHistory,
      monthlyCharges: [],
      payments,
    });

    // Does not mutate underlying Payment records
    expect(JSON.stringify(payments)).toBe(originalPaymentsSnapshot);

    // Total collected includes both Tariqul's post-lease payment and Farhana's rent
    expect(summary.yearCollectedTotal).toBe(22000);
    expect(summary.unitTotals[0].totalPaidInYear).toBe(22000);
    expect(summary.unitTotals[0].tenantNames).toEqual([
      'Tariqul Islam',
      'Farhana Yasmin',
    ]);

    expect(summary.tenantTotals).toHaveLength(2);
    expect(summary.tenantTotals[0]).toMatchObject({
      tenantId: 't1',
      tenantName: 'Tariqul Islam',
      totalPaidInYear: 5000,
      paymentCount: 1,
    });
    expect(summary.tenantTotals[1]).toMatchObject({
      tenantId: 't2',
      tenantName: 'Farhana Yasmin',
      totalPaidInYear: 17000,
      paymentCount: 1,
    });

    // January 2026 monthly breakdown includes the 22,000 collected, while only charging Farhana's 17,000 due
    const janRow = summary.monthRows.find((r) => r.month === '2026-01')!;
    expect(janRow.totalDue).toBe(17000);
    expect(janRow.totalPaid).toBe(22000);
    expect(summary.monthRows.reduce((s, r) => s + r.totalPaid, 0)).toBe(22000);
  });

  test('6. Edited or deleted payments update yearly unit, tenant, monthly totals and CSV export cleanly', async () => {
    const property = makeProperty();
    const unit = makeUnit('u1', 'E1');
    const tenant1 = makeTenant('t1', 'Hassan Ali');
    const tenant2 = makeTenant('t2', 'Mina Akter');
    const lease1 = makeLease({
      id: 'l1',
      unitId: 'u1',
      tenantId: 't1',
      startDate: '2026-01-01',
      trackingStartMonth: '2026-01',
      endDate: '2026-03-31',
      status: 'closed',
    });
    const lease2 = makeLease({
      id: 'l2',
      unitId: 'u1',
      tenantId: 't2',
      startDate: '2026-04-01',
      trackingStartMonth: '2026-04',
      status: 'active',
    });
    const termsHistory = [
      makeTerms('l1', 10000, '2026-01'),
      makeTerms('l2', 11000, '2026-04'),
    ];
    const monthlyCharges: MonthlyCharge[] = [];

    const initialPayments = [
      makePayment('p1', 'l1', 'u1', '2026-01', 10000),
      makePayment('p2', 'l1', 'u1', '2026-02', 10000),
      makePayment('p3', 'l2', 'u1', '2026-04', 11000),
    ];

    const initialSummary = buildYearlySummaryData({
      propertyId: property.id,
      year: '2026',
      units: [unit],
      leases: [lease1, lease2],
      tenants: [tenant1, tenant2],
      termsHistory,
      monthlyCharges,
      payments: initialPayments,
    });
    expect(initialSummary.yearCollectedTotal).toBe(31000);

    // Simulate editing p2 (10,000 -> 7,500) and deleting p3
    const editedPayments = [
      initialPayments[0],
      { ...initialPayments[1], amount: 7500 },
    ];
    const updatedSummary = buildYearlySummaryData({
      propertyId: property.id,
      year: '2026',
      units: [unit],
      leases: [lease1, lease2],
      tenants: [tenant1, tenant2],
      termsHistory,
      monthlyCharges,
      payments: editedPayments,
    });

    expect(updatedSummary.yearCollectedTotal).toBe(17500);
    expect(updatedSummary.unitTotals[0].totalPaidInYear).toBe(17500);
    expect(updatedSummary.tenantTotals).toHaveLength(2);
    expect(updatedSummary.tenantTotals[0].totalPaidInYear).toBe(17500); // Hassan Ali
    expect(updatedSummary.tenantTotals[1].totalPaidInYear).toBe(0); // Mina Akter after delete
    expect(updatedSummary.monthRows.find((r) => r.month === '2026-02')!.totalPaid).toBe(7500);
    expect(updatedSummary.monthRows.find((r) => r.month === '2026-04')!.totalPaid).toBe(0);

    // Export yearly CSV and verify both Unit-level and Tenant-level sections appear
    const { text } = await captureYearlyCsv(() => {
      exportYearlyCsv({
        lang: 'en',
        property,
        year: '2026',
        ...updatedSummary,
      });
    });
    expect(text).toContain('Unit,Tenant(s) in 2026,Collected in 2026');
    expect(text).toContain('E1,"Hassan Ali, Mina Akter",17500');
    expect(text).toContain('Unit,Tenant (Historical Attribution),Collected in 2026,Payments');
    expect(text).toContain('E1,Hassan Ali,17500,2');
    expect(text).toContain('E1,Mina Akter,0,0');
  });
});
