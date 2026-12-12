import React, { useState } from 'react';
import {
  ArrowLeft,
  DoorClosed,
  Eye,
  EyeOff,
  History,
  MessageCircle,
  MessageSquare,
  Pencil,
  Phone,
  Wallet,
} from 'lucide-react';
import {
  getTodayDateKey,
  sumTerms,
  toIntTaka,
  toNonNegativeIntTaka,
} from '../engine/ledgerEngine';
import type {
  Language,
  LeaseTermsHistory,
  LockSecretKind,
  MonthlyUnitLedger,
  PhotoAsset,
  PinLockoutState,
  TermsBreakdown,
  UnitFieldDefinition,
  UnitFieldScope,
  UnitFieldValue,
} from '../types/ledger';
import {
  formatDateDDMMYYYY,
  formatMonthLabel,
  formatNumber,
  formatTaka,
  t,
} from '../i18n/translations';
import {
  buildSmsHref,
  buildTelHref,
  buildWhatsAppHref,
} from '../utils/communication';
import { StatusBadge } from './StatusBadge';
import { ConfirmDialog } from './ConfirmDialog';
import { PhotoLightboxModal } from './PhotoPicker';
import { UnitCustomFieldsSection } from './UnitCustomFieldsSection';

export interface CloseLeasePayload {
  moveOutDate: string;
  depositStatus: 'held' | 'returned' | 'partial_deducted';
  depositReturnedAmount?: number;
  depositReturnDate?: string;
  depositNote?: string;
}

interface UnitDetailViewProps {
  lang: Language;
  banglaNumerals: boolean;
  ledger: MonthlyUnitLedger;
  leaseTermsHistory: LeaseTermsHistory[];
  photosById: Map<string, PhotoAsset>;
  pastLeasesCount: number;
  unitFieldDefinitions: UnitFieldDefinition[];
  unitFieldValues: UnitFieldValue[];
  secretKind?: LockSecretKind;
  pinLockout?: PinLockoutState | null;
  onBack: () => void;
  onEditTenant: () => void;
  onGoToPayment: () => void;
  onOpenPastTenants: () => void;
  onCloseLease: (payload: CloseLeasePayload) => Promise<void>;
  onSaveNewTerms: (
    leaseId: string,
    effectiveFromMonth: string,
    terms: TermsBreakdown
  ) => Promise<void>;
  onAddCustomField: (params: {
    scope: UnitFieldScope;
    unitId?: string;
    name: string;
  }) => Promise<void>;
  onRenameCustomField: (fieldId: string, newName: string) => Promise<void>;
  onDeleteCustomField: (
    fieldId: string,
    verificationSecret?: string
  ) => Promise<void>;
  onSaveCustomFieldValue: (
    unitId: string,
    fieldId: string,
    value: string
  ) => Promise<void>;
}

function maskNid(nid: string): string {
  const trimmed = nid.trim();
  if (!trimmed) return '—';
  if (trimmed.length <= 4) return trimmed;
  return `•••• ••${trimmed.slice(-4)}`;
}

export const UnitDetailView: React.FC<UnitDetailViewProps> = ({
  lang,
  banglaNumerals,
  ledger,
  leaseTermsHistory,
  photosById,
  pastLeasesCount,
  unitFieldDefinitions,
  unitFieldValues,
  secretKind = 'pin4',
  pinLockout = null,
  onBack,
  onEditTenant,
  onGoToPayment,
  onOpenPastTenants,
  onCloseLease,
  onSaveNewTerms,
  onAddCustomField,
  onRenameCustomField,
  onDeleteCustomField,
  onSaveCustomFieldValue,
}) => {
  const { unit, tenant, lease, terms } = ledger;
  const [showNid, setShowNid] = useState(false);
  const [showChangeTerms, setShowChangeTerms] = useState(false);
  const [lightboxPhoto, setLightboxPhoto] = useState<PhotoAsset | null>(null);

  const [effectiveMonth, setEffectiveMonth] = useState(ledger.month);
  const [rent, setRent] = useState(String(terms.rent));
  const [water, setWater] = useState(String(terms.water));
  const [electricity, setElectricity] = useState(String(terms.electricity));
  const [gas, setGas] = useState(String(terms.gas));
  const [cleaner, setCleaner] = useState(String(terms.cleaner));
  const [others, setOthers] = useState(String(terms.others));
  const [savingTerms, setSavingTerms] = useState(false);

  const handleToggleChangeTerms = () => {
    if (!showChangeTerms) {
      setEffectiveMonth(ledger.month);
      setRent(String(terms.rent));
      setWater(String(terms.water));
      setElectricity(String(terms.electricity));
      setGas(String(terms.gas));
      setCleaner(String(terms.cleaner));
      setOthers(String(terms.others));
    }
    setShowChangeTerms(!showChangeTerms);
  };

  // Close Lease state
  const [showCloseLease, setShowCloseLease] = useState(false);
  const [moveOutDate, setMoveOutDate] = useState(getTodayDateKey());
  const [depositStatus, setDepositStatus] = useState<
    'held' | 'returned' | 'partial_deducted'
  >(lease.depositAmount > 0 ? 'returned' : 'held');
  const [depositReturnedAmount, setDepositReturnedAmount] = useState(
    String(lease.depositAmount || 0)
  );
  const [depositReturnDate, setDepositReturnDate] = useState(getTodayDateKey());
  const [depositNote, setDepositNote] = useState('');
  const [closeLeaseError, setCloseLeaseError] = useState('');
  const [confirmCloseOpen, setConfirmCloseOpen] = useState(false);
  const [closingLease, setClosingLease] = useState(false);

  const tenantPhoto = tenant.photoId ? photosById.get(tenant.photoId) : undefined;
  const hasPhone = tenant.phone.trim().length > 0;

  const sortedHistory = [...leaseTermsHistory].sort((a, b) =>
    b.effectiveFromMonth.localeCompare(a.effectiveFromMonth)
  );

  const handleSaveTerms = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingTerms(true);
    try {
      await onSaveNewTerms(lease.id, effectiveMonth, {
        rent: toNonNegativeIntTaka(rent),
        water: toNonNegativeIntTaka(water),
        electricity: toNonNegativeIntTaka(electricity),
        gas: toNonNegativeIntTaka(gas),
        cleaner: toNonNegativeIntTaka(cleaner),
        others: toNonNegativeIntTaka(others),
      });
      setShowChangeTerms(false);
    } finally {
      setSavingTerms(false);
    }
  };

  const handleRequestCloseLease = () => {
    const resolvedMoveOut = moveOutDate || getTodayDateKey();
    if (resolvedMoveOut < lease.startDate) {
      setCloseLeaseError(t(lang, 'invalidMoveOutBeforeStart'));
      return;
    }
    if (depositStatus !== 'held') {
      const returnedVal = toIntTaka(depositReturnedAmount);
      if (returnedVal < 0 || returnedVal > toNonNegativeIntTaka(lease.depositAmount)) {
        setCloseLeaseError(t(lang, 'depositReturnedExceedsDeposit'));
        return;
      }
    }
    setCloseLeaseError('');
    setConfirmCloseOpen(true);
  };

  return (
    <div className="space-y-5">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[56px] px-4 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] font-bold text-lg flex items-center gap-2"
        >
          <ArrowLeft className="w-5 h-5" aria-hidden="true" />
          <span>{t(lang, 'goBack')}</span>
        </button>

        <button
          type="button"
          onClick={onGoToPayment}
          className="min-h-[56px] px-6 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] font-bold text-lg flex items-center gap-2"
        >
          <Wallet className="w-5 h-5" aria-hidden="true" />
          <span>{t(lang, 'addPaymentBtn')}</span>
        </button>
      </div>

      {/* Unit & Current Month Status */}
      <div className="rounded-2xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-3xl font-bold">
            {unit.name} · {tenant.name}
          </h2>
          <p className="text-lg text-[var(--text-secondary)] mt-1">
            {formatMonthLabel(ledger.month, lang, banglaNumerals)} ·{' '}
            <span className="tabular-nums font-bold text-[var(--text-primary)]">
              {t(lang, 'remainingAmount')}:{' '}
              {formatTaka(ledger.remainingDue, banglaNumerals)}
            </span>
          </p>
        </div>
        <StatusBadge status={ledger.status} lang={lang} />
      </div>

      {/* Tenant Information */}
      <div className="rounded-2xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-2xl font-bold">{t(lang, 'tenantDetailsTitle')}</h3>
          <button
            type="button"
            onClick={onEditTenant}
            className="min-h-[56px] px-4 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] font-bold text-lg flex items-center gap-2"
          >
            <Pencil className="w-5 h-5" aria-hidden="true" />
            <span>{t(lang, 'editTenant')}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-start gap-4">
          {tenantPhoto && (
            <button
              type="button"
              onClick={() => setLightboxPhoto(tenantPhoto)}
              className="w-24 h-24 rounded-2xl overflow-hidden border-2 border-[var(--border-subtle)] hc-border shrink-0"
              aria-label={t(lang, 'viewPhoto')}
            >
              <img
                src={tenantPhoto.dataUrl}
                alt={tenant.name}
                className="w-full h-full object-cover"
              />
            </button>
          )}

          <div className="flex-1 min-w-[200px] grid grid-cols-1 sm:grid-cols-2 gap-4 text-lg">
            <div>
              <p className="text-base text-[var(--text-secondary)]">
                {t(lang, 'phoneNumber')}
              </p>
              <p className="font-bold tabular-nums">
                {tenant.phone ? formatNumber(tenant.phone, banglaNumerals) : '—'}
              </p>
            </div>
            <div>
              <p className="text-base text-[var(--text-secondary)]">
                {t(lang, 'nidNumber')}
              </p>
              <div className="flex flex-wrap items-center gap-3 mt-1">
                <span className="font-bold tabular-nums">
                  {showNid
                    ? formatNumber(tenant.nidNumber || '—', banglaNumerals)
                    : maskNid(tenant.nidNumber)}
                </span>
                {tenant.nidNumber && (
                  <button
                    type="button"
                    onClick={() => setShowNid(!showNid)}
                    className="min-h-[48px] px-3 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] text-base font-bold flex items-center gap-1.5"
                  >
                    {showNid ? (
                      <EyeOff className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    )}
                    <span>{showNid ? t(lang, 'hideNid') : t(lang, 'showNid')}</span>
                  </button>
                )}
              </div>
            </div>
            <div className="sm:col-span-2">
              <p className="text-base text-[var(--text-secondary)]">
                {t(lang, 'permanentAddress')}
              </p>
              <p className="font-bold">{tenant.permanentAddress || '—'}</p>
            </div>
          </div>
        </div>

        {/* Optional Call / WhatsApp / SMS buttons (only if phone exists) */}
        {hasPhone && (
          <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-wrap gap-3">
            <a
              href={buildTelHref(tenant.phone)}
              className="min-h-[56px] px-5 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] font-bold text-lg flex items-center gap-2"
            >
              <Phone className="w-5 h-5 shrink-0" aria-hidden="true" />
              <span>{t(lang, 'callTenant')}</span>
            </a>
            <a
              href={buildWhatsAppHref(tenant.phone)}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[56px] px-5 rounded-xl border border-[var(--status-paid-border)] bg-[var(--status-paid-bg)] text-[var(--status-paid-text)] font-bold text-lg flex items-center gap-2"
            >
              <MessageCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
              <span>{t(lang, 'whatsappTenant')}</span>
            </a>
            <a
              href={buildSmsHref(tenant.phone)}
              className="min-h-[56px] px-5 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] font-bold text-lg flex items-center gap-2"
            >
              <MessageSquare className="w-5 h-5 shrink-0" aria-hidden="true" />
              <span>{t(lang, 'smsTenant')}</span>
            </a>
          </div>
        )}
      </div>

      {/* Lease & Deposit */}
      <div className="rounded-2xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4">
        <h3 className="text-2xl font-bold">{t(lang, 'leaseSection')}</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-lg">
          <div>
            <p className="text-base text-[var(--text-secondary)]">
              {t(lang, 'leaseStartDate')}
            </p>
            <p className="font-bold tabular-nums">
              {formatDateDDMMYYYY(lease.startDate, banglaNumerals)}
            </p>
          </div>
          <div>
            <p className="text-base text-[var(--text-secondary)]">
              {t(lang, 'leaseEndDate')}
            </p>
            <p className="font-bold tabular-nums">
              {formatDateDDMMYYYY(lease.endDate, banglaNumerals)}
            </p>
          </div>
          <div>
            <p className="text-base text-[var(--text-secondary)]">
              {t(lang, 'securityDeposit')}
            </p>
            <p className="font-bold tabular-nums">
              {formatTaka(lease.depositAmount, banglaNumerals)}
            </p>
          </div>
          <div>
            <p className="text-base text-[var(--text-secondary)]">
              {t(lang, 'trackingStartMonth')}
            </p>
            <p className="font-bold">
              {formatMonthLabel(
                lease.trackingStartMonth || lease.startDate.slice(0, 7),
                lang,
                banglaNumerals
              )}
            </p>
          </div>
        </div>
      </div>

      {/* Monthly Terms & Change Rent History */}
      <div className="rounded-2xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-2xl font-bold">
            {t(lang, 'monthlyTermsSection')}
          </h3>
          <button
            type="button"
            aria-expanded={showChangeTerms}
            onClick={handleToggleChangeTerms}
            className={`min-h-[56px] px-4 rounded-xl border font-bold text-lg ${
              showChangeTerms
                ? 'bg-[var(--accent-primary)] text-[var(--accent-text)] border-[var(--accent-primary)]'
                : 'border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)]'
            }`}
          >
            {showChangeTerms ? t(lang, 'cancel') : t(lang, 'changeRentBtn')}
          </button>
        </div>

        {/* Change Rent Form (opens immediately below button so it is always visible) */}
        {showChangeTerms && (
          <form
            onSubmit={(e) => void handleSaveTerms(e)}
            className="p-4 rounded-xl border-2 border-[var(--accent-primary)] bg-[var(--bg-subtle)] space-y-4"
          >
            <div>
              <label className="block text-lg font-bold mb-1">
                {t(lang, 'effectiveFromMonth')}
              </label>
              <p className="text-base text-[var(--text-secondary)] mb-2">
                {t(lang, 'effectiveFromHint')}
              </p>
              <input
                type="month"
                required
                value={effectiveMonth}
                onChange={(e) => setEffectiveMonth(e.target.value)}
                className="w-full min-h-[56px] px-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xl font-bold"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-base font-bold mb-1">
                  {t(lang, 'rent')} (৳)
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  value={rent}
                  onChange={(e) => setRent(e.target.value)}
                  className="w-full min-h-[56px] px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xl font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="block text-base font-bold mb-1">
                  {t(lang, 'water')} (৳)
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  value={water}
                  onChange={(e) => setWater(e.target.value)}
                  className="w-full min-h-[56px] px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xl font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="block text-base font-bold mb-1">
                  {t(lang, 'electricity')} (৳)
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  value={electricity}
                  onChange={(e) => setElectricity(e.target.value)}
                  className="w-full min-h-[56px] px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xl font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="block text-base font-bold mb-1">
                  {t(lang, 'gas')} (৳)
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  value={gas}
                  onChange={(e) => setGas(e.target.value)}
                  className="w-full min-h-[56px] px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xl font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="block text-base font-bold mb-1">
                  {t(lang, 'cleaner')} (৳)
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  value={cleaner}
                  onChange={(e) => setCleaner(e.target.value)}
                  className="w-full min-h-[56px] px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xl font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="block text-base font-bold mb-1">
                  {t(lang, 'others')} (৳)
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  value={others}
                  onChange={(e) => setOthers(e.target.value)}
                  className="w-full min-h-[56px] px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xl font-bold tabular-nums"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => setShowChangeTerms(false)}
                className="min-h-[56px] px-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-bold text-lg"
              >
                {t(lang, 'cancel')}
              </button>
              <button
                type="submit"
                disabled={savingTerms}
                className="flex-1 min-h-[56px] px-5 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] font-bold text-lg"
              >
                {t(lang, 'saveNewTerms')}
              </button>
            </div>
          </form>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-lg">
          <div className="p-3 rounded-xl bg-[var(--bg-subtle)]">
            <span className="block text-base text-[var(--text-secondary)]">
              {t(lang, 'rent')}
            </span>
            <span className="font-bold tabular-nums">
              {formatTaka(terms.rent, banglaNumerals)}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-[var(--bg-subtle)]">
            <span className="block text-base text-[var(--text-secondary)]">
              {t(lang, 'water')}
            </span>
            <span className="font-bold tabular-nums">
              {formatTaka(terms.water, banglaNumerals)}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-[var(--bg-subtle)]">
            <span className="block text-base text-[var(--text-secondary)]">
              {t(lang, 'electricity')}
            </span>
            <span className="font-bold tabular-nums">
              {formatTaka(terms.electricity, banglaNumerals)}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-[var(--bg-subtle)]">
            <span className="block text-base text-[var(--text-secondary)]">
              {t(lang, 'gas')}
            </span>
            <span className="font-bold tabular-nums">
              {formatTaka(terms.gas, banglaNumerals)}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-[var(--bg-subtle)]">
            <span className="block text-base text-[var(--text-secondary)]">
              {t(lang, 'cleaner')}
            </span>
            <span className="font-bold tabular-nums">
              {formatTaka(terms.cleaner, banglaNumerals)}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-[var(--bg-subtle)]">
            <span className="block text-base text-[var(--text-secondary)]">
              {t(lang, 'others')}
            </span>
            <span className="font-bold tabular-nums">
              {formatTaka(terms.others, banglaNumerals)}
            </span>
          </div>
        </div>

        <div className="pt-2 flex items-center justify-between text-xl font-bold border-t border-[var(--border-subtle)]">
          <span>{t(lang, 'totalMonthlyBill')}</span>
          <span className="tabular-nums">
            {formatTaka(sumTerms(terms), banglaNumerals)}
          </span>
        </div>

        {/* Rent History List */}
        {sortedHistory.length > 0 && (
          <div className="pt-3 border-t border-[var(--border-subtle)]">
            <h4 className="text-lg font-bold flex items-center gap-2 mb-2">
              <History className="w-5 h-5" aria-hidden="true" />
              <span>{t(lang, 'termsHistoryTitle')}</span>
            </h4>
            <div className="space-y-2">
              {sortedHistory.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 text-base py-2 border-b border-[var(--border-subtle)] last:border-b-0"
                >
                  <span className="font-semibold">
                    {formatMonthLabel(
                      item.effectiveFromMonth,
                      lang,
                      banglaNumerals
                    )}
                  </span>
                  <span className="font-bold tabular-nums">
                    {formatTaka(sumTerms(item), banglaNumerals)} (
                    {t(lang, 'rent')}: {formatTaka(item.rent, banglaNumerals)})
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Past Tenants & Close Lease Actions */}
      <div className="rounded-2xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4">
        {lease.status === 'closed' && (
          <p className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3.5 text-base font-semibold text-[var(--text-secondary)]">
            {t(lang, 'closedLeaseReadOnlyNotice')}
          </p>
        )}

        <div className="flex flex-wrap gap-3 justify-between">
          <button
            type="button"
            onClick={onOpenPastTenants}
            className="min-h-[56px] px-5 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] font-bold text-lg flex items-center gap-2"
          >
            <History className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>
              {t(lang, 'pastTenantsBtn')} (
              {formatNumber(pastLeasesCount, banglaNumerals)})
            </span>
          </button>

          {lease.status === 'active' && (
            <button
              type="button"
              onClick={() => {
                setCloseLeaseError('');
                setShowCloseLease(!showCloseLease);
              }}
              className="min-h-[56px] px-5 rounded-xl border border-[var(--status-unpaid-border)] bg-[var(--status-unpaid-bg)] text-[var(--status-unpaid-text)] font-bold text-lg flex items-center gap-2"
            >
              <DoorClosed className="w-5 h-5 shrink-0" aria-hidden="true" />
              <span>{t(lang, 'closeLeaseBtn')}</span>
            </button>
          )}
        </div>

        {lease.status === 'active' && showCloseLease && (
          <div className="p-4 sm:p-5 rounded-xl border-2 border-[var(--status-unpaid-border)] bg-[var(--bg-subtle)] space-y-4">
            <h4 className="text-xl font-bold">{t(lang, 'closeLeaseTitle')}</h4>
            <p className="text-base text-[var(--text-secondary)]">
              {t(lang, 'closeLeaseExplain')}
            </p>

            {(ledger.remainingDue > 0 || ledger.advanceEnding > 0) && (
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 flex items-center justify-between text-base font-bold">
                <span>
                  {formatMonthLabel(ledger.month, lang, banglaNumerals)} ·{' '}
                  {ledger.advanceEnding > 0
                    ? t(lang, 'advanceCarried')
                    : t(lang, 'remainingAmount')}
                </span>
                <span
                  className={`tabular-nums ${
                    ledger.remainingDue > 0
                      ? 'text-[var(--status-unpaid-text)]'
                      : 'text-[var(--status-paid-text)]'
                  }`}
                >
                  {formatTaka(
                    ledger.advanceEnding > 0
                      ? ledger.advanceEnding
                      : ledger.remainingDue,
                    banglaNumerals
                  )}
                </span>
              </div>
            )}

            {closeLeaseError && (
              <div
                role="alert"
                className="rounded-xl border border-[var(--status-unpaid-border)] bg-[var(--status-unpaid-bg)] text-[var(--status-unpaid-text)] p-3.5 font-bold text-base"
              >
                {closeLeaseError}
              </div>
            )}

            <div>
              <label className="block text-base font-bold mb-1">
                {t(lang, 'moveOutDateLabel')}
              </label>
              <input
                type="date"
                value={moveOutDate}
                onChange={(e) => setMoveOutDate(e.target.value)}
                className="w-full min-h-[56px] px-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-lg"
              />
            </div>

            <div>
              <label className="block text-base font-bold mb-1">
                {t(lang, 'depositSettlementLabel')} (
                {formatTaka(lease.depositAmount, banglaNumerals)})
              </label>
              <p className="text-sm text-[var(--text-secondary)] mb-2">
                {t(lang, 'depositSettledNote')}
              </p>
              <div className="grid grid-cols-1 gap-2">
                {(
                  [
                    ['returned', t(lang, 'depositReturned')],
                    ['partial_deducted', t(lang, 'depositPartial')],
                    ['held', t(lang, 'depositHeld')],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => {
                      setDepositStatus(val);
                      setCloseLeaseError('');
                      if (val === 'returned') {
                        setDepositReturnedAmount(
                          String(lease.depositAmount || 0)
                        );
                      } else if (val === 'held') {
                        setDepositReturnedAmount('0');
                      }
                    }}
                    className={`min-h-[56px] px-4 rounded-xl border-2 text-left font-bold text-lg ${
                      depositStatus === val
                        ? 'border-[var(--accent-primary)] bg-[var(--status-paid-bg)] text-[var(--status-paid-text)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {depositStatus !== 'held' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-base font-bold mb-1">
                    {t(lang, 'depositReturnedAmount')}
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={Math.max(0, lease.depositAmount)}
                    step={1}
                    value={depositReturnedAmount}
                    onChange={(e) => setDepositReturnedAmount(e.target.value)}
                    className="w-full min-h-[56px] px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xl font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-base font-bold mb-1">
                    {t(lang, 'depositReturnDate')}
                  </label>
                  <input
                    type="date"
                    value={depositReturnDate}
                    onChange={(e) => setDepositReturnDate(e.target.value)}
                    className="w-full min-h-[56px] px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-lg"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-base font-bold mb-1">
                {t(lang, 'depositNoteLabel')}
              </label>
              <input
                type="text"
                value={depositNote}
                onChange={(e) => setDepositNote(e.target.value)}
                placeholder={t(lang, 'depositNotePlaceholder')}
                className="w-full min-h-[56px] px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-lg"
              />
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => setShowCloseLease(false)}
                className="min-h-[56px] px-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-bold text-lg"
              >
                {t(lang, 'cancel')}
              </button>
              <button
                type="button"
                disabled={closingLease}
                onClick={handleRequestCloseLease}
                className="flex-1 min-h-[56px] px-5 rounded-xl bg-[var(--status-unpaid-border)] text-white font-bold text-lg"
              >
                {t(lang, 'closeLeaseBtn')}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Unit-Level Custom Information Section (after existing unit/lease info) */}
      <UnitCustomFieldsSection
        lang={lang}
        banglaNumerals={banglaNumerals}
        unit={unit}
        definitions={unitFieldDefinitions}
        values={unitFieldValues}
        secretKind={secretKind}
        pinLockout={pinLockout}
        onAddCustomField={onAddCustomField}
        onRenameCustomField={onRenameCustomField}
        onDeleteCustomField={onDeleteCustomField}
        onSaveCustomFieldValue={onSaveCustomFieldValue}
      />

      <ConfirmDialog
        open={confirmCloseOpen}
        lang={lang}
        danger
        title={t(lang, 'closeLeaseTitle')}
        message={t(lang, 'confirmCloseLease').replace('{name}', unit.name)}
        onCancel={() => setConfirmCloseOpen(false)}
        onConfirm={() => {
          setConfirmCloseOpen(false);
          setClosingLease(true);
          void onCloseLease({
            moveOutDate: moveOutDate || getTodayDateKey(),
            depositStatus,
            depositReturnedAmount:
              depositStatus === 'held'
                ? 0
                : Math.min(
                    toNonNegativeIntTaka(lease.depositAmount),
                    toNonNegativeIntTaka(depositReturnedAmount)
                  ),
            depositReturnDate:
              depositStatus === 'held' ? undefined : depositReturnDate,
            depositNote: depositNote.trim() || undefined,
          }).finally(() => setClosingLease(false));
        }}
      />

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
