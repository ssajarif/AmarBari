import React, { useState } from 'react';
import { Eye, EyeOff, History, Lock, X } from 'lucide-react';
import type {
  Language,
  Lease,
  Payment,
  PhotoAsset,
  Tenant,
  Unit,
} from '../types/ledger';
import {
  formatDateDDMMYYYY,
  formatMonthLabel,
  formatNumber,
  formatTaka,
  t,
} from '../i18n/translations';
import { toIntTaka } from '../engine/ledgerEngine';
import { PhotoLightboxModal } from './PhotoPicker';

interface PastTenantsModalProps {
  lang: Language;
  banglaNumerals: boolean;
  unit: Unit;
  closedLeases: Lease[];
  tenantsById: Map<string, Tenant>;
  payments: Payment[];
  photosById: Map<string, PhotoAsset>;
  onClose: () => void;
}

function maskNid(nid: string): string {
  const trimmed = nid.trim();
  if (!trimmed) return '—';
  if (trimmed.length <= 4) return trimmed;
  return `•••• ••${trimmed.slice(-4)}`;
}

export const PastTenantsModal: React.FC<PastTenantsModalProps> = ({
  lang,
  banglaNumerals,
  unit,
  closedLeases,
  tenantsById,
  payments,
  photosById,
  onClose,
}) => {
  const [revealedNidLeases, setRevealedNidLeases] = useState<Set<string>>(
    new Set()
  );
  const [lightboxPhoto, setLightboxPhoto] = useState<PhotoAsset | null>(null);

  const sortedLeases = [...closedLeases].sort((a, b) =>
    (b.closedAt || b.endDate || b.startDate).localeCompare(
      a.closedAt || a.endDate || a.startDate
    )
  );

  const toggleNid = (leaseId: string) => {
    setRevealedNidLeases((prev) => {
      const next = new Set(prev);
      if (next.has(leaseId)) next.delete(leaseId);
      else next.add(leaseId);
      return next;
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] p-5 sm:p-6 shadow-2xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
          <div>
            <h2 className="text-2xl font-bold flex items-center gap-2">
              <History className="w-6 h-6 shrink-0" aria-hidden="true" />
              <span>
                {unit.name} — {t(lang, 'pastTenantsTitle')}
              </span>
            </h2>
            <p className="text-base text-[var(--text-secondary)] flex items-center gap-1.5 mt-1">
              <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{t(lang, 'readOnlyNotice')}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[56px] px-4 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] font-bold text-lg flex items-center gap-1.5"
          >
            <X className="w-5 h-5" aria-hidden="true" />
            <span>{t(lang, 'close')}</span>
          </button>
        </div>

        {sortedLeases.length === 0 ? (
          <p className="text-lg text-[var(--text-secondary)] py-6 text-center">
            {t(lang, 'noPastTenants')}
          </p>
        ) : (
          <div className="space-y-5">
            {sortedLeases.map((lease) => {
              const tenant = tenantsById.get(lease.tenantId);
              const tenantPhoto = tenant?.photoId
                ? photosById.get(tenant.photoId)
                : undefined;
              const leasePayments = payments
                .filter((p) => p.leaseId === lease.id)
                .sort((a, b) => b.date.localeCompare(a.date));
              const totalPaid = leasePayments.reduce(
                (sum, p) => sum + toIntTaka(p.amount),
                0
              );
              const showNid = revealedNidLeases.has(lease.id);

              const depositLabel =
                lease.depositStatus === 'returned'
                  ? t(lang, 'depositReturned')
                  : lease.depositStatus === 'partial_deducted'
                    ? t(lang, 'depositPartial')
                    : t(lang, 'depositHeld');

              return (
                <div
                  key={lease.id}
                  className="rounded-2xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] p-4 sm:p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-start gap-4">
                    {tenantPhoto && (
                      <button
                        type="button"
                        onClick={() => setLightboxPhoto(tenantPhoto)}
                        className="w-20 h-20 rounded-xl overflow-hidden border border-[var(--border-subtle)] shrink-0"
                      >
                        <img
                          src={tenantPhoto.dataUrl}
                          alt={tenant?.name || t(lang, 'tenantPhoto')}
                          className="w-full h-full object-cover"
                        />
                      </button>
                    )}

                    <div className="flex-1 min-w-0 space-y-1">
                      <h3 className="text-2xl font-bold">
                        {tenant?.name || '—'}
                      </h3>
                      <p className="text-base text-[var(--text-secondary)] tabular-nums">
                        {formatDateDDMMYYYY(lease.startDate, banglaNumerals)} →{' '}
                        {formatDateDDMMYYYY(lease.endDate, banglaNumerals)}
                      </p>
                      {tenant?.phone && (
                        <p className="text-base font-semibold tabular-nums">
                          {t(lang, 'phoneNumber')}:{' '}
                          {formatNumber(tenant.phone, banglaNumerals)}
                        </p>
                      )}
                      {tenant?.permanentAddress && (
                        <p className="text-base text-[var(--text-secondary)]">
                          {tenant.permanentAddress}
                        </p>
                      )}
                    </div>
                  </div>

                  {tenant?.nidNumber && (
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="text-base font-semibold tabular-nums">
                        {t(lang, 'nidNumber')}:{' '}
                        {showNid
                          ? formatNumber(tenant.nidNumber, banglaNumerals)
                          : maskNid(tenant.nidNumber)}
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleNid(lease.id)}
                        className="min-h-[48px] px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-base font-bold flex items-center gap-1.5"
                      >
                        {showNid ? (
                          <EyeOff className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <Eye className="w-4 h-4" aria-hidden="true" />
                        )}
                        <span>
                          {showNid ? t(lang, 'hideNid') : t(lang, 'showNid')}
                        </span>
                      </button>
                    </div>
                  )}

                  {/* Deposit Settlement */}
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 space-y-1 text-base">
                    <p className="font-bold">
                      {t(lang, 'securityDeposit')}:{' '}
                      <span className="tabular-nums">
                        {formatTaka(lease.depositAmount, banglaNumerals)}
                      </span>{' '}
                      — {depositLabel}
                    </p>
                    {lease.depositReturnedAmount !== undefined && (
                      <p className="tabular-nums">
                        {t(lang, 'depositReturnedAmount')}:{' '}
                        <strong>
                          {formatTaka(
                            lease.depositReturnedAmount,
                            banglaNumerals
                          )}
                        </strong>
                        {lease.depositReturnDate
                          ? ` (${formatDateDDMMYYYY(
                              lease.depositReturnDate,
                              banglaNumerals
                            )})`
                          : ''}
                      </p>
                    )}
                    {lease.depositNote && (
                      <p className="text-[var(--text-secondary)]">
                        {lease.depositNote}
                      </p>
                    )}
                  </div>

                  {/* Read-only Payment History */}
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-lg font-bold">
                        {t(lang, 'paymentHistoryTitle')} (
                        {formatNumber(leasePayments.length, banglaNumerals)})
                      </h4>
                      <span className="text-base font-bold tabular-nums">
                        {t(lang, 'paidAmount')}:{' '}
                        {formatTaka(totalPaid, banglaNumerals)}
                      </span>
                    </div>

                    {leasePayments.length === 0 ? (
                      <p className="text-base text-[var(--text-secondary)]">
                        {t(lang, 'noPaymentsYet')}
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {leasePayments.map((p) => {
                          const pPhotos = (p.receiptPhotoIds || [])
                            .map((pid) => photosById.get(pid))
                            .filter((x): x is PhotoAsset => !!x);
                          return (
                            <div
                              key={p.id}
                              className="p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2"
                            >
                              <div>
                                <p className="font-bold text-lg tabular-nums">
                                  {formatTaka(p.amount, banglaNumerals)}
                                </p>
                                <p className="text-sm text-[var(--text-secondary)]">
                                  {formatMonthLabel(
                                    p.month,
                                    lang,
                                    banglaNumerals
                                  )}{' '}
                                  ·{' '}
                                  {formatDateDDMMYYYY(p.date, banglaNumerals)}
                                  {p.note ? ` · ${p.note}` : ''}
                                </p>
                              </div>
                              {pPhotos.length > 0 && (
                                <div className="flex gap-1.5">
                                  {pPhotos.map((ph) => (
                                    <button
                                      key={ph.id}
                                      type="button"
                                      onClick={() => setLightboxPhoto(ph)}
                                      className="w-12 h-12 rounded-lg overflow-hidden border border-[var(--border-subtle)]"
                                      aria-label={t(lang, 'viewPhoto')}
                                    >
                                      <img
                                        src={ph.dataUrl}
                                        alt={t(lang, 'receiptPhotos')}
                                        className="w-full h-full object-cover"
                                      />
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {lightboxPhoto && (
        <PhotoLightboxModal
          lang={lang}
          photo={lightboxPhoto}
          onClose={() => setLightboxPhoto(null)}
        />
      )}
    </div>
  );
};
