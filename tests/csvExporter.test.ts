import { afterEach, describe, expect, test } from 'bun:test';
import type {
  Lease,
  LeaseTermsHistory,
  MonthlyUnitLedger,
  Payment,
  Property,
  Tenant,
  Unit,
} from '../src/types/ledger';
import {
  buildYearlySummaryData,
  downloadCsvFile,
  exportMonthlyCsv,
  exportYearlyCsv,
  sanitizeCsvCell,
  serializeCsvRows,
} from '../src/utils/reportExporter';

const originalDocument = globalThis.document;
const originalCreateObjectURL = globalThis.URL.createObjectURL;
const originalRevokeObjectURL = globalThis.URL.revokeObjectURL;

afterEach(() => {
  globalThis.document = originalDocument;
  globalThis.URL.createObjectURL = originalCreateObjectURL;
  globalThis.URL.revokeObjectURL = originalRevokeObjectURL;
});

async function captureDownloadedCsv(
  runExport: () => void
): Promise<{ filename: string; text: string; hasUtf8Bom: boolean }> {
  let capturedBlob: Blob | null = null;
  let capturedFilename = '';

  globalThis.URL.createObjectURL = ((blob: Blob) => {
    capturedBlob = blob;
    return 'blob:mock-csv-url';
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
  const hasUtf8Bom =
    bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
  const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
  return { filename: capturedFilename, text, hasUtf8Bom };
}

describe('Amar Bari CSV Formula Injection & Escaping Suite', () => {
  test('1. Neutralizes =HYPERLINK, +SUM, -expr, @SUM, tab, and CR triggers', () => {
    expect(sanitizeCsvCell('=HYPERLINK("http://evil.example","Click")')).toBe(
      '"\'=HYPERLINK(""http://evil.example"",""Click"")"'
    );
    expect(sanitizeCsvCell('+SUM(A1:A10)')).toBe("'+SUM(A1:A10)");
    expect(sanitizeCsvCell('-2+3*cmd|" /C calc"!A0')).toBe(
      '"\'-2+3*cmd|"" /C calc""!A0"'
    );
    expect(sanitizeCsvCell('@SUM(1+1)*cmd|" /C calc"!A0')).toBe(
      '"\'@SUM(1+1)*cmd|"" /C calc""!A0"'
    );
    expect(sanitizeCsvCell('\t=1+1')).toBe("'\t=1+1");
    expect(sanitizeCsvCell('\r=1+1')).toBe('"\'\r=1+1"');
  });

  test('2. Neutralizes dangerous prefixes preceded by spaces, tabs, newlines, or control characters', () => {
    const payloads = [
      '   =HYPERLINK("https://evil.test","bad")',
      '\t +SUM(1,2)',
      '\n-cmd|"/C calc"!A0',
      '\r\n  @SUM(A1:A5)',
      '\u0000=1+1',
      '\u001F+1+2',
      '\u007F-3+4',
      '\u00A0=1+1',
    ];

    for (const payload of payloads) {
      const escaped = sanitizeCsvCell(payload);
      // Unwrap outer RFC 4180 quotes if present to check the first cell character
      const cellValue = escaped.startsWith('"')
        ? escaped.slice(1, -1).replace(/""/g, '"')
        : escaped;
      expect(cellValue.startsWith("'")).toBe(true);
    }
  });

  test('3. Properly escapes double quotes, commas, carriage returns, and newlines per RFC 4180', () => {
    expect(sanitizeCsvCell('House 14, Road 6')).toBe('"House 14, Road 6"');
    expect(sanitizeCsvCell('Say "Hello"')).toBe('"Say ""Hello"""');
    expect(sanitizeCsvCell('Line 1\nLine 2')).toBe('"Line 1\nLine 2"');
    expect(sanitizeCsvCell('Line 1\rLine 2')).toBe('"Line 1\rLine 2"');
    expect(sanitizeCsvCell('Line 1\r\n"A, B"')).toBe('"Line 1\r\n""A, B"""');
    expect(sanitizeCsvCell('Shapla Bhaban')).toBe('Shapla Bhaban');
  });

  test('4. Preserves legitimate numeric values and negative financial amounts without converting to text', () => {
    expect(sanitizeCsvCell(0)).toBe('0');
    expect(sanitizeCsvCell(20000)).toBe('20000');
    expect(sanitizeCsvCell(23330.5)).toBe('23330.5');
    expect(sanitizeCsvCell(-5000)).toBe('-5000');
    expect(sanitizeCsvCell(-1250.75)).toBe('-1250.75');

    // Non-finite numbers and null/undefined emit empty string cleanly
    expect(sanitizeCsvCell(Number.NaN)).toBe('');
    expect(sanitizeCsvCell(Number.POSITIVE_INFINITY)).toBe('');
    expect(sanitizeCsvCell(null)).toBe('');
    expect(sanitizeCsvCell(undefined)).toBe('');

    // User-controlled strings starting with '-' are still neutralized
    expect(sanitizeCsvCell('-5000')).toBe("'-5000");
    expect(sanitizeCsvCell(' -5000')).toBe("' -5000");
  });

  test('5. exportMonthlyCsv sanitizes user-controlled fields while preserving negative carryIn and calculations', async () => {
    const property: Property = {
      id: 'prop_1',
      name: '=HYPERLINK("https://evil.test","Shapla")',
      address: 'Dhaka',
      createdAt: '2026-01-01T00:00:00.000Z',
    };
    const unit: Unit = {
      id: 'unit_1',
      propertyId: 'prop_1',
      name: '  +SUM(1,2)',
      sortOrder: 0,
      isHidden: false,
    };
    const tenant: Tenant = {
      id: 'tenant_1',
      name: '@SUM(1+1), "Alice"\r\nNext',
      nidNumber: '1990123456789',
      phone: '01711000000',
      permanentAddress: 'Dhaka',
    };
    const lease: Lease = {
      id: 'lease_1',
      unitId: 'unit_1',
      tenantId: 'tenant_1',
      startDate: '2026-01-01',
      trackingStartMonth: '2026-01',
      openingBalance: -5000,
      depositAmount: 20000,
      depositStatus: 'held',
      status: 'active',
    };

    const ledger: MonthlyUnitLedger = {
      unit,
      lease,
      tenant,
      month: '2026-12',
      terms: {
        rent: 20000,
        water: 500,
        electricity: 1000,
        gas: 1080,
        cleaner: 300,
        others: 0,
      },
      isAdjusted: false,
      grossCharge: 22880,
      carryIn: -5000,
      effectiveDue: 17880,
      paidThisMonth: 17880,
      remainingDue: 0,
      advanceCarried: 0,
      status: 'paid',
      paymentsInMonth: [],
    };

    const { filename, text, hasUtf8Bom } = await captureDownloadedCsv(() => {
      exportMonthlyCsv({
        lang: 'en',
        property,
        month: '2026-12',
        ledgers: [ledger],
      });
    });

    // UTF-8 BOM preserved
    expect(hasUtf8Bom).toBe(true);
    expect(text.startsWith('\uFEFF')).toBe(true);
    // Safe filename stripped leading dangerous chars
    expect(filename.startsWith('=')).toBe(false);

    const body = text.slice(1);
    expect(body).toContain('"\'=HYPERLINK(""https://evil.test"",""Shapla"")"');
    expect(body).toContain('"\'  +SUM(1,2)"');
    expect(body).toContain('"\'@SUM(1+1), ""Alice""\r\nNext"');

    // Negative advance carryIn (-5000) and positive financials remain unquoted numbers
    expect(body).toContain(',20000,500,1000,1080,300,0,22880,-5000,17880,17880,0,Paid');
  });

  test('6. exportYearlyCsv sanitizes property, unit, and tenant names without changing financial totals', async () => {
    const property: Property = {
      id: 'prop_y',
      name: '-evil-building',
      address: 'Dhaka',
      createdAt: '2026-01-01T00:00:00.000Z',
    };
    const units: Unit[] = [
      {
        id: 'u1',
        propertyId: 'prop_y',
        name: '\t=cmd|"/C calc"!A0',
        sortOrder: 0,
        isHidden: false,
      },
    ];
    const tenants: Tenant[] = [
      {
        id: 't1',
        name: ' =IMPORTXML("http://evil.test","//a")',
        nidNumber: '1991000111222',
        phone: '01811000000',
        permanentAddress: 'Khulna',
      },
    ];
    const leases: Lease[] = [
      {
        id: 'l1',
        unitId: 'u1',
        tenantId: 't1',
        startDate: '2026-01-01',
        trackingStartMonth: '2026-01',
        openingBalance: 0,
        depositAmount: 15000,
        depositStatus: 'held',
        status: 'active',
      },
    ];
    const termsHistory: LeaseTermsHistory[] = [
      {
        id: 'th1',
        leaseId: 'l1',
        effectiveFromMonth: '2026-01',
        rent: 15000,
        water: 0,
        electricity: 0,
        gas: 0,
        cleaner: 0,
        others: 0,
      },
    ];
    const payments: Payment[] = [
      {
        id: 'p1',
        leaseId: 'l1',
        unitId: 'u1',
        propertyId: 'prop_y',
        month: '2026-01',
        amount: 15000,
        date: '2026-01-05',
        createdAt: '2026-01-05T10:00:00.000Z',
        updatedAt: '2026-01-05T10:00:00.000Z',
      },
    ];

    const summary = buildYearlySummaryData({
      propertyId: 'prop_y',
      year: '2026',
      units,
      leases,
      tenants,
      termsHistory,
      monthlyCharges: [],
      payments,
    });
    expect(summary.yearCollectedTotal).toBe(15000);

    const { filename, text } = await captureDownloadedCsv(() => {
      exportYearlyCsv({
        lang: 'en',
        property,
        year: '2026',
        ...summary,
      });
    });

    expect(filename).toBe('evil-building-2026-yearly.csv');
    const body = text.slice(1);
    expect(body).toContain("'-evil-building,Yearly Summary Report (2026)");
    expect(body).toContain('Total Collected in Year,15000');
    expect(body).toContain(
      '"\'\t=cmd|""/C calc""!A0","\' =IMPORTXML(""http://evil.test"",""//a"")",15000'
    );

    // Direct serializeCsvRows & downloadCsvFile check
    const rawCsv = serializeCsvRows([['+1+1', -250, 'Normal, "Text"']]);
    expect(rawCsv).toBe("'+1+1,-250,\"Normal, \"\"Text\"\"\"");
    const dl = await captureDownloadedCsv(() =>
      downloadCsvFile('direct.csv', [['=1+1', -99]])
    );
    expect(dl.text).toBe("\uFEFF'=1+1,-99");
  });
});
