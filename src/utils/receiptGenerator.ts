import { getTodayDateKey, toNonNegativeIntTaka } from '../engine/ledgerEngine';
import type {
  Language,
  MonthlyUnitLedger,
  Payment,
  Property,
  TermsBreakdown,
} from '../types/ledger';
import {
  formatDateDDMMYYYY,
  formatMonthLabel,
  formatTaka,
  t,
} from '../i18n/translations';

export interface BillBreakdownLine {
  key: keyof TermsBreakdown;
  label: string;
  amount: number;
}

export function getNonZeroBreakdownLines(
  terms: TermsBreakdown,
  lang: Language
): BillBreakdownLine[] {
  const entries: Array<[keyof TermsBreakdown, string, number]> = [
    ['rent', t(lang, 'rent'), toNonNegativeIntTaka(terms.rent)],
    ['water', t(lang, 'water'), toNonNegativeIntTaka(terms.water)],
    ['electricity', t(lang, 'electricity'), toNonNegativeIntTaka(terms.electricity)],
    ['gas', t(lang, 'gas'), toNonNegativeIntTaka(terms.gas)],
    ['cleaner', t(lang, 'cleaner'), toNonNegativeIntTaka(terms.cleaner)],
    ['others', t(lang, 'others'), toNonNegativeIntTaka(terms.others)],
  ];

  return entries
    .filter(([, , amt]) => amt > 0)
    .map(([key, label, amount]) => ({ key, label, amount }));
}

export function buildReceiptTextSummary(params: {
  lang: Language;
  banglaNumerals: boolean;
  property: Property;
  ledger: MonthlyUnitLedger;
  payment: Payment;
}): string {
  const { lang, banglaNumerals, property, ledger, payment } = params;
  const monthLabel = formatMonthLabel(ledger.month, lang, banglaNumerals);
  const paidAmt = formatTaka(payment.amount, banglaNumerals);
  const dateStr = formatDateDDMMYYYY(payment.date, banglaNumerals);
  const breakdown = getNonZeroBreakdownLines(ledger.terms, lang);

  const remainingStr =
    ledger.advanceEnding > 0
      ? `${t(lang, 'advanceCarried')}: ${formatTaka(ledger.advanceEnding, banglaNumerals)}`
      : `${t(lang, 'remainingAmount')}: ${formatTaka(ledger.remainingDue, banglaNumerals)}`;

  const breakdownLines =
    breakdown.length > 0
      ? [
          `${t(lang, 'billBreakdownTitle')}:`,
          ...breakdown.map(
            (b) => `• ${b.label}: ${formatTaka(b.amount, banglaNumerals)}`
          ),
        ]
      : [];

  const carryLine =
    ledger.carryIn > 0
      ? `${t(lang, 'previousDues')}: ${formatTaka(ledger.carryIn, banglaNumerals)}`
      : ledger.carryIn < 0
        ? `${t(lang, 'advanceCredit')}: -${formatTaka(Math.abs(ledger.carryIn), banglaNumerals)}`
        : '';

  const hasMultiplePayments = ledger.payments.length > 1;
  const totalPaidMonthLine = hasMultiplePayments
    ? `${t(lang, 'totalPaidThisMonthLabel')}: ${formatTaka(ledger.paidThisMonth, banglaNumerals)}`
    : '';

  if (lang === 'bn') {
    return [
      `*${property.name}*`,
      `${t(lang, 'receiptTitle')}`,
      `ইউনিট: ${ledger.unit.name} · ${ledger.tenant.name}`,
      `মাস: ${monthLabel}`,
      `জমার তারিখ: ${dateStr}`,
      ...breakdownLines,
      `${t(lang, 'thisMonthBill')}: ${formatTaka(ledger.grossCharge, banglaNumerals)}`,
      carryLine,
      `${t(lang, 'totalDue')}: ${formatTaka(ledger.effectiveDue, banglaNumerals)}`,
      `*জমা: ${paidAmt}*`,
      totalPaidMonthLine,
      `${remainingStr}`,
      payment.note ? `নোট: ${payment.note}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  return [
    `*${property.name}*`,
    `${t(lang, 'receiptTitle')}`,
    `Unit: ${ledger.unit.name} · ${ledger.tenant.name}`,
    `Month: ${monthLabel}`,
    `Date: ${dateStr}`,
    ...breakdownLines,
    `${t(lang, 'thisMonthBill')}: ${formatTaka(ledger.grossCharge, banglaNumerals)}`,
    carryLine,
    `${t(lang, 'totalDue')}: ${formatTaka(ledger.effectiveDue, banglaNumerals)}`,
    `*Amount Paid: ${paidAmt}*`,
    totalPaidMonthLine,
    `${remainingStr}`,
    payment.note ? `Note: ${payment.note}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export async function renderReceiptPng(params: {
  lang: Language;
  banglaNumerals: boolean;
  property: Property;
  ledger: MonthlyUnitLedger;
  payment: Payment;
}): Promise<{ dataUrl: string; blob: Blob }> {
  const { lang, banglaNumerals, property, ledger, payment } = params;

  const breakdown = getNonZeroBreakdownLines(ledger.terms, lang);
  const hasCarry = ledger.carryIn !== 0;
  const hasMultiplePayments = ledger.payments.length > 1;
  const hasNote = !!payment.note;

  // Dynamic height calculation so all non-zero breakdown items fit comfortably
  const breakdownBlockHeight =
    breakdown.length > 0 ? 44 + breakdown.length * 42 + 18 : 0;
  const extraRowsHeight =
    (hasCarry ? 48 : 0) + (hasMultiplePayments ? 48 : 0) + (hasNote ? 48 : 0);
  const width = 900;
  const height = Math.max(
    980,
    880 + breakdownBlockHeight + extraRowsHeight
  );

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  // Warm cream background
  ctx.fillStyle = '#FBF7F0';
  ctx.fillRect(0, 0, width, height);

  // Outer receipt card
  ctx.fillStyle = '#FFFDF9';
  ctx.strokeStyle = '#1C1917';
  ctx.lineWidth = 3;
  ctx.fillRect(40, 40, width - 80, height - 80);
  ctx.strokeRect(40, 40, width - 80, height - 80);

  // Header band
  ctx.fillStyle = '#065F46';
  ctx.fillRect(40, 40, width - 80, 140);

  ctx.fillStyle = '#FFFDF9';
  ctx.font = 'bold 34px "Plus Jakarta Sans", "Noto Sans Bengali", sans-serif';
  ctx.fillText(property.name, 75, 102, width - 150);

  ctx.font = '600 22px "Plus Jakarta Sans", "Noto Sans Bengali", sans-serif';
  ctx.fillText(
    property.address || t(lang, 'receiptTitle'),
    75,
    144,
    width - 150
  );

  let y = 236;
  const left = 75;
  const right = width - 75;

  // Title + Status
  ctx.fillStyle = '#1C1917';
  ctx.font = 'bold 30px "Plus Jakarta Sans", "Noto Sans Bengali", sans-serif';
  ctx.fillText(t(lang, 'receiptTitle'), left, y);

  const statusText =
    ledger.status === 'paid'
      ? t(lang, 'paid')
      : ledger.status === 'partly_paid'
        ? t(lang, 'partlyPaid')
        : t(lang, 'unpaid');
  ctx.font = 'bold 24px "Plus Jakarta Sans", "Noto Sans Bengali", sans-serif';
  ctx.fillStyle = ledger.status === 'paid' ? '#065F46' : '#78350F';
  ctx.textAlign = 'right';
  ctx.fillText(statusText, right, y);
  ctx.textAlign = 'left';

  y += 26;
  ctx.strokeStyle = '#C8BBA6';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(left, y);
  ctx.lineTo(right, y);
  ctx.stroke();

  const drawRow = (
    label: string,
    value: string,
    boldVal = false,
    step = 48,
    mutedLabel = false
  ) => {
    y += step;
    ctx.fillStyle = mutedLabel ? '#57534E' : '#44403C';
    ctx.font = '600 22px "Plus Jakarta Sans", "Noto Sans Bengali", sans-serif';
    ctx.fillText(label, left, y, 420);

    ctx.fillStyle = '#1C1917';
    ctx.font = `${boldVal ? 'bold' : '600'} 24px "Plus Jakarta Sans", "Noto Sans Bengali", sans-serif`;
    ctx.textAlign = 'right';
    ctx.fillText(value, right, y, 320);
    ctx.textAlign = 'left';
  };

  drawRow(lang === 'bn' ? 'ইউনিট' : 'Unit', ledger.unit.name, true);
  drawRow(lang === 'bn' ? 'ভাড়াটিয়া' : 'Tenant', ledger.tenant.name, true);
  drawRow(
    lang === 'bn' ? 'বিলের মাস' : 'Billing Month',
    formatMonthLabel(ledger.month, lang, banglaNumerals)
  );
  drawRow(
    t(lang, 'paymentDateLabel'),
    formatDateDDMMYYYY(payment.date, banglaNumerals)
  );

  // Itemized Bill Breakdown (omitting zero categories)
  if (breakdown.length > 0) {
    y += 24;
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(right, y);
    ctx.stroke();

    y += 38;
    ctx.fillStyle = '#065F46';
    ctx.font = 'bold 21px "Plus Jakarta Sans", "Noto Sans Bengali", sans-serif';
    ctx.fillText(t(lang, 'billBreakdownTitle'), left, y);

    for (const item of breakdown) {
      drawRow(
        item.label,
        formatTaka(item.amount, banglaNumerals),
        false,
        42,
        true
      );
    }
  }

  y += 24;
  ctx.beginPath();
  ctx.moveTo(left, y);
  ctx.lineTo(right, y);
  ctx.stroke();

  drawRow(
    t(lang, 'thisMonthBill'),
    formatTaka(ledger.grossCharge, banglaNumerals)
  );
  if (ledger.carryIn > 0) {
    drawRow(
      t(lang, 'previousDues'),
      formatTaka(ledger.carryIn, banglaNumerals)
    );
  } else if (ledger.carryIn < 0) {
    drawRow(
      t(lang, 'advanceCredit'),
      `- ${formatTaka(Math.abs(ledger.carryIn), banglaNumerals)}`
    );
  }
  drawRow(
    t(lang, 'totalDue'),
    formatTaka(ledger.effectiveDue, banglaNumerals),
    true
  );

  // Highlight Box for Amount Paid
  y += 34;
  ctx.fillStyle = '#ECFDF5';
  ctx.strokeStyle = '#065F46';
  ctx.lineWidth = 2;
  ctx.fillRect(left, y, right - left, 88);
  ctx.strokeRect(left, y, right - left, 88);

  ctx.fillStyle = '#065F46';
  ctx.font = 'bold 25px "Plus Jakarta Sans", "Noto Sans Bengali", sans-serif';
  ctx.fillText(
    lang === 'bn' ? 'এই রসিদে জমা' : 'Paid in This Receipt',
    left + 24,
    y + 54
  );
  ctx.font = 'bold 33px "Plus Jakarta Sans", "Noto Sans Bengali", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(formatTaka(payment.amount, banglaNumerals), right - 24, y + 56);
  ctx.textAlign = 'left';

  y += 102;
  if (hasMultiplePayments) {
    drawRow(
      t(lang, 'totalPaidThisMonthLabel'),
      formatTaka(ledger.paidThisMonth, banglaNumerals)
    );
  }
  if (ledger.advanceEnding > 0) {
    drawRow(
      t(lang, 'advanceCarried'),
      formatTaka(ledger.advanceEnding, banglaNumerals),
      true
    );
  } else {
    drawRow(
      t(lang, 'remainingAmount'),
      formatTaka(ledger.remainingDue, banglaNumerals),
      true
    );
  }

  if (payment.note) {
    drawRow(lang === 'bn' ? 'নোট' : 'Note', payment.note);
  }

  // Footer
  ctx.fillStyle = '#44403C';
  ctx.font = '600 19px "Plus Jakarta Sans", "Noto Sans Bengali", sans-serif';
  ctx.fillText(
    `${t(lang, 'appName')} · ${formatDateDDMMYYYY(getTodayDateKey(), banglaNumerals)}`,
    left,
    height - 70
  );

  const dataUrl = canvas.toDataURL('image/png');
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('PNG export failed'))),
      'image/png'
    );
  });

  return { dataUrl, blob };
}
