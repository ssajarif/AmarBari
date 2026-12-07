import { getCurrentMonthKey, shiftMonth } from '../engine/ledgerEngine';
import type {
  Lease,
  LeaseTermsHistory,
  Payment,
  Property,
  Tenant,
  Unit,
} from '../types/ledger';

export function buildSampleBuildingData(): {
  property: Property;
  units: Unit[];
  tenants: Tenant[];
  leases: Lease[];
  termsHistory: LeaseTermsHistory[];
  payments: Payment[];
} {
  const now = new Date().toISOString();
  const currentMonth = getCurrentMonthKey();
  const prevMonth = shiftMonth(currentMonth, -1);

  const property: Property = {
    id: 'prop_sample_1',
    name: 'Shapla Bhaban (শাপলা ভবন)',
    address: 'House 14, Road 6, Dhanmondi, Dhaka',
    createdAt: now,
  };

  const unitNames = ['A2', 'B2', 'C2', 'A3', 'B3', 'C3'];
  const units: Unit[] = unitNames.map((name, idx) => ({
    id: `unit_sample_${idx + 1}`,
    propertyId: property.id,
    name,
    sortOrder: idx,
    isHidden: false,
  }));

  const tenants: Tenant[] = [
    {
      id: 'tenant_sample_1',
      name: 'Md. Rafiqul Islam',
      nidNumber: '1978261094512',
      phone: '01711223344',
      permanentAddress: 'Village: Sonapur, Cumilla',
    },
    {
      id: 'tenant_sample_2',
      name: 'Farhana Akter',
      nidNumber: '1986442910833',
      phone: '01819556677',
      permanentAddress: 'Chawk Bazar, Chattogram',
    },
    {
      id: 'tenant_sample_3',
      name: 'Kamrul Hasan',
      nidNumber: '1982901123456',
      phone: '01911889900',
      permanentAddress: 'Bogura Sadar, Bogura',
    },
    {
      id: 'tenant_sample_4',
      name: 'Nasrin Sultana',
      nidNumber: '1990112233445',
      phone: '01677334455',
      permanentAddress: 'Zindabazar, Sylhet',
    },
    {
      id: 'tenant_sample_5',
      name: 'Tariqul Alam',
      nidNumber: '1975334455667',
      phone: '01552445566',
      permanentAddress: 'Rajshahi Sadar, Rajshahi',
    },
  ];

  // A2: Paid in full this month
  // B2: Partly paid this month (paid 10,000 of 18,500)
  // C2: Unpaid with 2,000 opening previous dues
  // A3: Paid with 1,500 advance credit from last month
  // B3: Unpaid this month
  // C3: Vacant
  const leases: Lease[] = [
    {
      id: 'lease_sample_1',
      unitId: units[0].id,
      tenantId: tenants[0].id,
      startDate: '2023-06-01',
      trackingStartMonth: prevMonth,
      openingBalance: 0,
      depositAmount: 30000,
      depositDate: '2023-06-01',
      depositStatus: 'held',
      status: 'active',
    },
    {
      id: 'lease_sample_2',
      unitId: units[1].id,
      tenantId: tenants[1].id,
      startDate: '2024-02-01',
      trackingStartMonth: prevMonth,
      openingBalance: 0,
      depositAmount: 32000,
      depositDate: '2024-02-01',
      depositStatus: 'held',
      status: 'active',
    },
    {
      id: 'lease_sample_3',
      unitId: units[2].id,
      tenantId: tenants[2].id,
      startDate: '2024-09-01',
      trackingStartMonth: prevMonth,
      openingBalance: 2000,
      depositAmount: 28000,
      depositDate: '2024-09-01',
      depositStatus: 'held',
      status: 'active',
    },
    {
      id: 'lease_sample_4',
      unitId: units[3].id,
      tenantId: tenants[3].id,
      startDate: '2025-01-01',
      trackingStartMonth: prevMonth,
      openingBalance: -1500,
      depositAmount: 35000,
      depositDate: '2025-01-01',
      depositStatus: 'held',
      status: 'active',
    },
    {
      id: 'lease_sample_5',
      unitId: units[4].id,
      tenantId: tenants[4].id,
      startDate: `${currentMonth}-01`,
      trackingStartMonth: currentMonth,
      openingBalance: 0,
      depositAmount: 30000,
      depositDate: `${currentMonth}-01`,
      depositStatus: 'held',
      status: 'active',
    },
  ];

  const termsHistory: LeaseTermsHistory[] = [
    {
      id: 'terms_sample_1',
      leaseId: leases[0].id,
      effectiveFromMonth: prevMonth,
      rent: 15000,
      water: 600,
      electricity: 1400,
      gas: 1080,
      cleaner: 300,
      others: 0,
    },
    {
      id: 'terms_sample_2',
      leaseId: leases[1].id,
      effectiveFromMonth: prevMonth,
      rent: 15500,
      water: 600,
      electricity: 1100,
      gas: 1080,
      cleaner: 300,
      others: 0,
    },
    {
      id: 'terms_sample_3',
      leaseId: leases[2].id,
      effectiveFromMonth: prevMonth,
      rent: 14000,
      water: 500,
      electricity: 1200,
      gas: 1080,
      cleaner: 300,
      others: 0,
    },
    {
      id: 'terms_sample_4',
      leaseId: leases[3].id,
      effectiveFromMonth: prevMonth,
      rent: 17000,
      water: 600,
      electricity: 1500,
      gas: 1080,
      cleaner: 300,
      others: 0,
    },
    {
      id: 'terms_sample_5',
      leaseId: leases[4].id,
      effectiveFromMonth: currentMonth,
      rent: 16000,
      water: 600,
      electricity: 1200,
      gas: 1080,
      cleaner: 300,
      others: 0,
    },
  ];

  const payments: Payment[] = [
    // Previous month paid in full for A2, B2, C2, A3
    {
      id: 'pay_sample_1',
      leaseId: leases[0].id,
      unitId: units[0].id,
      propertyId: property.id,
      month: prevMonth,
      amount: 18380,
      date: `${prevMonth}-05`,
      note: 'Cash received',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'pay_sample_2',
      leaseId: leases[1].id,
      unitId: units[1].id,
      propertyId: property.id,
      month: prevMonth,
      amount: 18580,
      date: `${prevMonth}-07`,
      note: 'bKash + cash',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'pay_sample_3',
      leaseId: leases[2].id,
      unitId: units[2].id,
      propertyId: property.id,
      month: prevMonth,
      amount: 17080,
      date: `${prevMonth}-10`,
      note: 'Paid month bill (2,000 old due remains)',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'pay_sample_4',
      leaseId: leases[3].id,
      unitId: units[3].id,
      propertyId: property.id,
      month: prevMonth,
      amount: 18980,
      date: `${prevMonth}-04`,
      note: 'Adjusted with advance',
      createdAt: now,
      updatedAt: now,
    },
    // Current month payments
    {
      id: 'pay_sample_5',
      leaseId: leases[0].id,
      unitId: units[0].id,
      propertyId: property.id,
      month: currentMonth,
      amount: 18380,
      date: `${currentMonth}-03`,
      note: 'Paid on time',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'pay_sample_6',
      leaseId: leases[1].id,
      unitId: units[1].id,
      propertyId: property.id,
      month: currentMonth,
      amount: 10000,
      date: `${currentMonth}-04`,
      note: 'First installment',
      createdAt: now,
      updatedAt: now,
    },
  ];

  return { property, units, tenants, leases, termsHistory, payments };
}
