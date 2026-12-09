import React, { useEffect, useState } from 'react';
import {
  Download,
  MessageCircle,
  Printer,
  Share2,
  X,
} from 'lucide-react';
import type {
  Language,
  MonthlyUnitLedger,
  Payment,
  Property,
} from '../types/ledger';
import {
  formatDateDDMMYYYY,
  formatMonthLabel,
  formatTaka,
  t,
} from '../i18n/translations';
import {
  buildReceiptTextSummary,
  getNonZeroBreakdownLines,
  renderReceiptPng,
} from '../utils/receiptGenerator';
import {
  buildWhatsAppAnyContactHref,
  buildWhatsAppHref,
} from '../utils/communication';

interface ReceiptPreviewModalProps {
  lang: Language;
  banglaNumerals: boolean;
  property: Property;
  ledger: MonthlyUnitLedger;
  payment: Payment;
  onClose: () => void;
}

export const ReceiptPreviewModal: React.FC<ReceiptPreviewModalProps> = ({
  lang,
  banglaNumerals,
  property,
  ledger,
  payment,
  onClose,
}) => {
  const [pngDataUrl, setPngDataUrl] = useState<string | null>(null);
  const [pngBlob, setPngBlob] = useState<Blob | null>(null);

  useEffect(() => {
    document.body.classList.add('has-print-modal');
    return () => {
      document.body.classList.remove('has-print-modal');
    };
  }, []);

  useEffect(() => {
    let active = true;
    void renderReceiptPng({
      lang,
      banglaNumerals,
      property,
      ledger,
      payment,
    }).then(({ dataUrl, blob }) => {
      if (!active) return;
      setPngDataUrl(dataUrl);
      setPngBlob(blob);
    });
    return () => {
      active = false;
    };
  }, [lang, banglaNumerals, property, ledger, payment]);

  const textSummary = buildReceiptTextSummary({
    lang,
    banglaNumerals,
    property,
    ledger,
    payment,
  });

  const fileName = `amar-bari-receipt-${ledger.unit.name.replace(/\s+/g, '_')}-${payment.date}.png`;

  const handleDownloadPng = () => {
    if (!pngDataUrl) return;
    const a = document.createElement('a');
    a.href = pngDataUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleShare = async () => {
    if (pngBlob && navigator.share) {
      const file = new File([pngBlob], fileName, { type: 'image/png' });
      try {
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: `${property.name} — ${t(lang, 'receiptTitle')}`,
            text: textSummary,
            files: [file],
          });
          return;
        }
        await navigator.share({
          title: `${property.name} — ${t(lang, 'receiptTitle')}`,
          text: textSummary,
        });
        return;
      } catch {
        // User cancelled or share failed; fallback to PNG download
      }
    }
    handleDownloadPng();
  };

  const hasPhone = ledger.tenant.phone.trim().length > 0;
  const breakdownLines = getNonZeroBreakdownLines(ledger.terms, lang);
  const statusLabel =
    ledger.status === 'paid'
      ? t(lang, 'paid')
      : ledger.status === 'partly_paid'
        ? t(lang, 'partlyPaid')
        : t(lang, 'unpaid');

  return (
    <div
      className="print-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
    >
      <div className="print-area w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-2xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] p-5 sm:p-6 shadow-2xl space-y-5">
        <div className="no-print flex items-center justify-between gap-3">
          <h2 className="text-2xl font-bold">{t(lang, 'receiptTitle')}</h2>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[56px] px-4 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] font-bold text-lg flex items-center gap-1.5"
          >
            <X className="w-5 h-5" aria-hidden="true" />
            <span>{t(lang, 'close')}</span>
          </button>
        </div>

        {/* Visual PNG preview on screen */}
        {pngDataUrl && (
          <div className="no-print rounded-xl border border-[var(--border-subtle)] overflow-hidden bg-[#FBF7F0]">
            <img
              src={pngDataUrl}
              alt={t(lang, 'receiptTitle')}
              className="w-full h-auto block"
            />
          </div>
        )}

        {/* Vector HTML receipt shown only when printing / saving as PDF */}
        <div className="hidden print:block p-6 border-2 border-black bg-white text-black space-y-4">
          <div className="border-b-2 border-black pb-3">
            <h1 className="text-2xl font-bold">{property.name}</h1>
            {property.address && <p className="text-base">{property.address}</p>}
          </div>
          <div className="flex justify-between items-center">
            <h2 className="text-xl font-bold">{t(lang, 'receiptTitle')}</h2>
            <span className="font-bold text-lg">{statusLabel}</span>
          </div>
          <div className="space-y-2 text-base border-t border-b border-gray-400 py-3">
            <div className="flex justify-between">
              <span>{lang === 'bn' ? 'ইউনিট' : 'Unit'}</span>
              <strong>{ledger.unit.name}</strong>
            </div>
            <div className="flex justify-between">
              <span>{lang === 'bn' ? 'ভাড়াটিয়া' : 'Tenant'}</span>
              <strong>{ledger.tenant.name}</strong>
            </div>
            <div className="flex justify-between">
              <span>{lang === 'bn' ? 'বিলের মাস' : 'Billing Month'}</span>
              <span>{formatMonthLabel(ledger.month, lang, banglaNumerals)}</span>
            </div>
            <div className="flex justify-between">
              <span>{t(lang, 'paymentDateLabel')}</span>
              <span>{formatDateDDMMYYYY(payment.date, banglaNumerals)}</span>
            </div>
            {breakdownLines.length > 0 && (
              <div className="border-t border-b border-gray-300 py-2 space-y-1">
                <p className="font-bold text-sm uppercase tracking-wide">
                  {t(lang, 'billBreakdownTitle')}
                </p>
                {breakdownLines.map((item) => (
                  <div key={item.key} className="flex justify-between text-base">
                    <span>{item.label}</span>
                    <span>{formatTaka(item.amount, banglaNumerals)}</span>
                  </div>
                ))}
              </div>
            )}
            <div className="flex justify-between">
              <span>{t(lang, 'thisMonthBill')}</span>
              <span>{formatTaka(ledger.grossCharge, banglaNumerals)}</span>
            </div>
            {ledger.carryIn > 0 && (
              <div className="flex justify-between">
                <span>{t(lang, 'previousDues')}</span>
                <span>{formatTaka(ledger.carryIn, banglaNumerals)}</span>
              </div>
            )}
            {ledger.carryIn < 0 && (
              <div className="flex justify-between">
                <span>{t(lang, 'advanceCredit')}</span>
                <span>
                  - {formatTaka(Math.abs(ledger.carryIn), banglaNumerals)}
                </span>
              </div>
            )}
            <div className="flex justify-between font-bold">
              <span>{t(lang, 'totalDue')}</span>
              <span>{formatTaka(ledger.effectiveDue, banglaNumerals)}</span>
            </div>
          </div>
          <div className="p-3 border-2 border-black flex justify-between items-center text-xl font-bold">
            <span>{lang === 'bn' ? 'এই রসিদে জমা' : 'Paid in This Receipt'}</span>
            <span>{formatTaka(payment.amount, banglaNumerals)}</span>
          </div>
          {ledger.payments.length > 1 && (
            <div className="flex justify-between text-base">
              <span>{t(lang, 'totalPaidThisMonthLabel')}</span>
              <span className="font-bold">
                {formatTaka(ledger.paidThisMonth, banglaNumerals)}
              </span>
            </div>
          )}
          <div className="flex justify-between text-base font-bold">
            <span>
              {ledger.advanceEnding > 0
                ? t(lang, 'advanceCarried')
                : t(lang, 'remainingAmount')}
            </span>
            <span>
              {ledger.advanceEnding > 0
                ? formatTaka(ledger.advanceEnding, banglaNumerals)
                : formatTaka(ledger.remainingDue, banglaNumerals)}
            </span>
          </div>
          {payment.note && (
            <p className="text-base">
              {lang === 'bn' ? 'নোট' : 'Note'}: {payment.note}
            </p>
          )}
        </div>

        {/* Action Buttons */}
        <div className="no-print grid grid-cols-1 sm:grid-cols-2 gap-3">
          {hasPhone ? (
            <a
              href={buildWhatsAppHref(ledger.tenant.phone, textSummary)}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[58px] px-4 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] font-bold text-lg flex items-center justify-center gap-2 sm:col-span-2 text-center"
            >
              <MessageCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
              <span>
                {t(lang, 'sendToTenantWhatsapp').replace(
                  '{name}',
                  ledger.tenant.name
                )}
              </span>
            </a>
          ) : (
            <div className="sm:col-span-2 space-y-2">
              <a
                href={buildWhatsAppAnyContactHref(textSummary)}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[58px] px-4 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] font-bold text-lg flex items-center justify-center gap-2 text-center"
              >
                <MessageCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span>{t(lang, 'sendWhatsappPickContact')}</span>
              </a>
              <p className="text-sm text-[var(--text-secondary)]">
                {t(lang, 'addPhoneForDirectWhatsapp')}
              </p>
            </div>
          )}

          <button
            type="button"
            onClick={() => void handleShare()}
            className="min-h-[56px] px-4 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] font-bold text-lg flex items-center justify-center gap-2 sm:col-span-2"
          >
            <Share2 className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>{t(lang, 'shareReceiptBtn')}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadPng}
            disabled={!pngDataUrl}
            className="min-h-[56px] px-4 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] font-bold text-lg flex items-center justify-center gap-2"
          >
            <Download className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>{t(lang, 'downloadReceiptBtn')}</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[56px] px-4 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] font-bold text-lg flex items-center justify-center gap-2"
          >
            <Printer className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>{t(lang, 'printPdfBtn')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
