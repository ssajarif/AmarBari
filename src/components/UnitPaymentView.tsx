import React, { useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Pencil,
  Plus,
  Receipt,
  Trash2,
} from 'lucide-react';
import {
  getTodayDateKey,
  toIntTaka,
  toNonNegativeIntTaka,
} from '../engine/ledgerEngine';
import type {
  Language,
  MonthlyUnitLedger,
  Payment,
  PhotoAsset,
  TermsBreakdown,
} from '../types/ledger';
import {
  formatDateDDMMYYYY,
  formatMonthLabel,
  formatTaka,
  t,
} from '../i18n/translations';
import { StatusBadge } from './StatusBadge';
import { ConfirmDialog } from './ConfirmDialog';
import { PhotoLightboxModal, PhotoPicker } from './PhotoPicker';

interface UnitPaymentViewProps {
  lang: Language;
  banglaNumerals: boolean;
  ledger: MonthlyUnitLedger;
  photosById: Map<string, PhotoAsset>;
  onSavePhoto: (asset: PhotoAsset) => Promise<void>;
  onOpenReceipt: (payment: Payment) => void;
  onBack: () => void;
  onAddPayment: (data: {
    leaseId: string;
    unitId: string;
    propertyId: string;
    month: string;
    amount: number;
    date: string;
    note?: string;
    receiptPhotoIds?: string[];
  }) => Promise<void>;
  onUpdatePayment: (payment: Payment) => Promise<void>;
  onDeletePayment: (payment: Payment) => Promise<void>;
  onSaveMonthlyAdjustment: (
    leaseId: string,
    month: string,
    terms: TermsBreakdown,
    note?: string
  ) => Promise<void>;
  onResetMonthlyAdjustment: (leaseId: string, month: string) => Promise<void>;
  onOpenUnitDetails: () => void;
}

export const UnitPaymentView: React.FC<UnitPaymentViewProps> = ({
  lang,
  banglaNumerals,
  ledger,
  photosById,
  onSavePhoto,
  onOpenReceipt,
  onBack,
  onAddPayment,
  onUpdatePayment,
  onDeletePayment,
  onSaveMonthlyAdjustment,
  onResetMonthlyAdjustment,
  onOpenUnitDetails,
}) => {
  const { unit, tenant, lease, month, terms } = ledger;

  // Add payment form (2 taps from MonthlyView: tap unit -> tap "Add payment" -> type & save)
  const [showAddForm, setShowAddForm] = useState(false);
  const [amountInput, setAmountInput] = useState(
    ledger.remainingDue > 0 ? String(ledger.remainingDue) : ''
  );
  const [dateInput, setDateInput] = useState(getTodayDateKey());
  const [noteInput, setNoteInput] = useState('');
  const [receiptPhotoIds, setReceiptPhotoIds] = useState<string[]>([]);
  const [savingPayment, setSavingPayment] = useState(false);
  const [paymentError, setPaymentError] = useState('');

  // Edit existing payment
  const [editingPayment, setEditingPayment] = useState<Payment | null>(null);
  const [editAmount, setEditAmount] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editReceiptPhotoIds, setEditReceiptPhotoIds] = useState<string[]>([]);
  const [savingEditPayment, setSavingEditPayment] = useState(false);

  // Confirm delete payment & Lightbox
  const [deletingPayment, setDeletingPayment] = useState<Payment | null>(null);
  const [lightboxPhoto, setLightboxPhoto] = useState<PhotoAsset | null>(null);

  // Collapsed-by-default "Adjust this month's charges"
  const [showAdjustCharges, setShowAdjustCharges] = useState(false);
  const [adjRent, setAdjRent] = useState(String(terms.rent));
  const [adjWater, setAdjWater] = useState(String(terms.water));
  const [adjElectricity, setAdjElectricity] = useState(String(terms.electricity));
  const [adjGas, setAdjGas] = useState(String(terms.gas));
  const [adjCleaner, setAdjCleaner] = useState(String(terms.cleaner));
  const [adjOthers, setAdjOthers] = useState(String(terms.others));
  const [adjNote, setAdjNote] = useState(ledger.adjustmentNote || '');
  const [savingAdj, setSavingAdj] = useState(false);

  const handleOpenAddForm = () => {
    setAmountInput(ledger.remainingDue > 0 ? String(ledger.remainingDue) : '');
    setDateInput(getTodayDateKey());
    setNoteInput('');
    setReceiptPhotoIds([]);
    setPaymentError('');
    setShowAddForm(true);
  };

  const handleSubmitNewPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = toIntTaka(amountInput);
    if (amt <= 0) return;
    setSavingPayment(true);
    setPaymentError('');
    try {
      await onAddPayment({
        leaseId: lease.id,
        unitId: unit.id,
        propertyId: unit.propertyId,
        month,
        amount: amt,
        date: dateInput || getTodayDateKey(),
        note: noteInput.trim() || undefined,
        receiptPhotoIds:
          receiptPhotoIds.length > 0 ? receiptPhotoIds : undefined,
      });
      setShowAddForm(false);
      setNoteInput('');
      setReceiptPhotoIds([]);
    } catch (err) {
      setPaymentError(
        err instanceof Error && err.name === 'StorageQuotaError'
          ? t(lang, 'photoErrQuotaExceeded')
          : err instanceof Error
            ? err.message
            : t(lang, 'restoreFailedError')
      );
    } finally {
      setSavingPayment(false);
    }
  };

  const handleStartEditPayment = (p: Payment) => {
    setPaymentError('');
    setEditingPayment(p);
    setEditAmount(String(p.amount));
    setEditDate(p.date);
    setEditNote(p.note || '');
    setEditReceiptPhotoIds(p.receiptPhotoIds || []);
  };

  const handleSaveEditPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPayment || savingEditPayment) return;
    const amt = toIntTaka(editAmount);
    if (amt <= 0) return;
    setSavingEditPayment(true);
    setPaymentError('');
    try {
      await onUpdatePayment({
        ...editingPayment,
        amount: amt,
        date: editDate || editingPayment.date,
        note: editNote.trim() || undefined,
        receiptPhotoIds:
          editReceiptPhotoIds.length > 0 ? editReceiptPhotoIds : undefined,
        updatedAt: new Date().toISOString(),
      });
      setEditingPayment(null);
    } catch (err) {
      setPaymentError(
        err instanceof Error && err.name === 'StorageQuotaError'
          ? t(lang, 'photoErrQuotaExceeded')
          : err instanceof Error
            ? err.message
            : t(lang, 'restoreFailedError')
      );
    } finally {
      setSavingEditPayment(false);
    }
  };

  const handleSaveAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAdj(true);
    try {
      await onSaveMonthlyAdjustment(
        lease.id,
        month,
        {
          rent: toNonNegativeIntTaka(adjRent),
          water: toNonNegativeIntTaka(adjWater),
          electricity: toNonNegativeIntTaka(adjElectricity),
          gas: toNonNegativeIntTaka(adjGas),
          cleaner: toNonNegativeIntTaka(adjCleaner),
          others: toNonNegativeIntTaka(adjOthers),
        },
        adjNote.trim() || undefined
      );
      setShowAdjustCharges(false);
    } finally {
      setSavingAdj(false);
    }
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
          onClick={onOpenUnitDetails}
          className="min-h-[56px] px-4 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] font-bold text-lg"
        >
          {t(lang, 'viewDetails')}
        </button>
      </div>

      {/* Header Summary Card */}
      <div className="rounded-2xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold">
              {unit.name} · {tenant.name}
            </h2>
            <p className="text-lg text-[var(--text-secondary)] mt-1">
              {formatMonthLabel(month, lang, banglaNumerals)}
            </p>
          </div>
          <StatusBadge status={ledger.status} lang={lang} />
        </div>

        {/* Breakdown numbers */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-[var(--border-subtle)] text-lg">
          <div className="flex items-center justify-between p-3 rounded-xl bg-[var(--bg-subtle)]">
            <span>{t(lang, 'thisMonthBill')}</span>
            <span className="font-bold tabular-nums">
              {formatTaka(ledger.grossCharge, banglaNumerals)}
            </span>
          </div>

          {ledger.carryIn > 0 && (
            <div className="flex items-center justify-between p-3 rounded-xl bg-[var(--status-unpaid-bg)] text-[var(--status-unpaid-text)]">
              <span>{t(lang, 'previousDues')}</span>
              <span className="font-bold tabular-nums">
                + {formatTaka(ledger.carryIn, banglaNumerals)}
              </span>
            </div>
          )}

          {ledger.carryIn < 0 && (
            <div className="flex items-center justify-between p-3 rounded-xl bg-[var(--status-paid-bg)] text-[var(--status-paid-text)]">
              <span>{t(lang, 'advanceCredit')}</span>
              <span className="font-bold tabular-nums">
                - {formatTaka(Math.abs(ledger.carryIn), banglaNumerals)}
              </span>
            </div>
          )}

          <div className="flex items-center justify-between p-3 rounded-xl bg-[var(--bg-subtle)]">
            <span>{t(lang, 'totalDue')}</span>
            <span className="font-bold tabular-nums">
              {formatTaka(ledger.effectiveDue, banglaNumerals)}
            </span>
          </div>

          <div className="flex items-center justify-between p-3 rounded-xl bg-[var(--bg-subtle)]">
            <span>{t(lang, 'paidAmount')}</span>
            <span className="font-bold text-[var(--status-paid-text)] tabular-nums">
              {formatTaka(ledger.paidThisMonth, banglaNumerals)}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between p-4 rounded-xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-canvas)] text-xl font-bold">
          <span>
            {ledger.advanceEnding > 0
              ? t(lang, 'advanceCarried')
              : t(lang, 'remainingAmount')}
          </span>
          <span
            className={`text-2xl tabular-nums ${
              ledger.remainingDue > 0
                ? 'text-[var(--status-unpaid-text)]'
                : 'text-[var(--status-paid-text)]'
            }`}
          >
            {ledger.advanceEnding > 0
              ? formatTaka(ledger.advanceEnding, banglaNumerals)
              : formatTaka(ledger.remainingDue, banglaNumerals)}
          </span>
        </div>

        {/* Primary CTA: Add Payment */}
        {!showAddForm && (
          <button
            type="button"
            onClick={handleOpenAddForm}
            className="w-full min-h-[60px] rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] font-bold text-xl flex items-center justify-center gap-2 shadow-sm"
          >
            <Plus className="w-6 h-6" aria-hidden="true" />
            <span>{t(lang, 'addPaymentBtn')}</span>
          </button>
        )}
      </div>

      {/* Add Payment Form */}
      {showAddForm && (
        <form
          onSubmit={(e) => void handleSubmitNewPayment(e)}
          className="rounded-2xl border-2 border-[var(--accent-primary)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4 shadow-sm"
        >
          <h3 className="text-2xl font-bold">{t(lang, 'addPaymentBtn')}</h3>
          {paymentError && (
            <p
              role="alert"
              className="rounded-xl border border-[var(--status-unpaid-border)] bg-[var(--status-unpaid-bg)] text-[var(--status-unpaid-text)] p-3 font-bold text-base"
            >
              {paymentError}
            </p>
          )}

          <div>
            <label className="block text-lg font-bold mb-2">
              {t(lang, 'paymentAmountLabel')} *
            </label>
            <input
              type="number"
              inputMode="numeric"
              min={1}
              step={1}
              required
              autoFocus
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              className="w-full min-h-[60px] px-4 rounded-xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] text-2xl font-bold tabular-nums"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-lg font-bold mb-2">
                {t(lang, 'paymentDateLabel')}
              </label>
              <input
                type="date"
                required
                value={dateInput}
                onChange={(e) => setDateInput(e.target.value)}
                className="w-full min-h-[56px] px-4 rounded-xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] text-xl"
              />
            </div>

            <div>
              <label className="block text-lg font-bold mb-2">
                {t(lang, 'paymentNoteLabel')}
              </label>
              <input
                type="text"
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder={t(lang, 'paymentNotePlaceholder')}
                className="w-full min-h-[56px] px-4 rounded-xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] text-xl"
              />
            </div>
          </div>

          <PhotoPicker
            lang={lang}
            label={`${t(lang, 'receiptPhotos')} (${t(lang, 'optional')})`}
            photoIds={receiptPhotoIds}
            photosById={photosById}
            maxPhotos={5}
            onAddPhoto={async (asset) => {
              await onSavePhoto(asset);
              setReceiptPhotoIds((prev) => [...prev, asset.id]);
            }}
            onRemovePhoto={(id) => {
              setReceiptPhotoIds((prev) => prev.filter((x) => x !== id));
            }}
          />

          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="min-h-[56px] px-6 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] font-bold text-lg"
            >
              {t(lang, 'cancel')}
            </button>
            <button
              type="submit"
              disabled={savingPayment}
              className="flex-1 min-h-[58px] px-6 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] font-bold text-xl"
            >
              {t(lang, 'savePaymentBtn')}
            </button>
          </div>
        </form>
      )}

      {/* Collapsed-by-default: Adjust this month's charges */}
      <div className="rounded-2xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] overflow-hidden">
        <button
          type="button"
          onClick={() => {
            setAdjRent(String(terms.rent));
            setAdjWater(String(terms.water));
            setAdjElectricity(String(terms.electricity));
            setAdjGas(String(terms.gas));
            setAdjCleaner(String(terms.cleaner));
            setAdjOthers(String(terms.others));
            setAdjNote(ledger.adjustmentNote || '');
            setShowAdjustCharges(!showAdjustCharges);
          }}
          className="w-full min-h-[58px] px-5 py-4 flex items-center justify-between gap-3 text-left font-bold text-lg bg-[var(--bg-surface)]"
        >
          <div>
            <span>{t(lang, 'adjustChargesToggle')}</span>
            {ledger.isAdjustedThisMonth && (
              <span className="block text-sm text-[var(--status-partly-text)] mt-0.5">
                {t(lang, 'adjustedTag')}
              </span>
            )}
          </div>
          {showAdjustCharges ? (
            <ChevronUp className="w-6 h-6 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-6 h-6 shrink-0" aria-hidden="true" />
          )}
        </button>

        {showAdjustCharges && (
          <form
            onSubmit={(e) => void handleSaveAdjustment(e)}
            className="p-5 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)] space-y-4"
          >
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
                  value={adjRent}
                  onChange={(e) => setAdjRent(e.target.value)}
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
                  value={adjWater}
                  onChange={(e) => setAdjWater(e.target.value)}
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
                  value={adjElectricity}
                  onChange={(e) => setAdjElectricity(e.target.value)}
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
                  value={adjGas}
                  onChange={(e) => setAdjGas(e.target.value)}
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
                  value={adjCleaner}
                  onChange={(e) => setAdjCleaner(e.target.value)}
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
                  value={adjOthers}
                  onChange={(e) => setAdjOthers(e.target.value)}
                  className="w-full min-h-[56px] px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xl font-bold tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-base font-bold mb-1">
                {t(lang, 'adjustmentNoteLabel')}
              </label>
              <input
                type="text"
                value={adjNote}
                onChange={(e) => setAdjNote(e.target.value)}
                className="w-full min-h-[56px] px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-lg"
              />
            </div>

            <div className="flex flex-wrap gap-3">
              {ledger.isAdjustedThisMonth && (
                <button
                  type="button"
                  onClick={() =>
                    void onResetMonthlyAdjustment(lease.id, month)
                  }
                  className="min-h-[56px] px-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-bold text-base"
                >
                  {t(lang, 'resetAdjustedCharges')}
                </button>
              )}
              <button
                type="submit"
                disabled={savingAdj}
                className="flex-1 min-h-[56px] px-5 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] font-bold text-lg"
              >
                {t(lang, 'saveAdjustedCharges')}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Payments Recorded This Month */}
      <div className="rounded-2xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4">
        <h3 className="text-2xl font-bold">{t(lang, 'paymentsThisMonth')}</h3>

        {ledger.payments.length === 0 ? (
          <p className="text-lg text-[var(--text-secondary)]">
            {t(lang, 'noPaymentsYet')}
          </p>
        ) : (
          <div className="space-y-3">
            {ledger.payments.map((p) =>
              editingPayment?.id === p.id ? (
                <form
                  key={p.id}
                  onSubmit={(e) => void handleSaveEditPayment(e)}
                  className="p-4 rounded-xl border-2 border-[var(--accent-primary)] bg-[var(--bg-subtle)] space-y-3"
                >
                  {paymentError && (
                    <p
                      role="alert"
                      className="rounded-xl border border-[var(--status-unpaid-border)] bg-[var(--status-unpaid-bg)] text-[var(--status-unpaid-text)] p-3 font-bold text-base"
                    >
                      {paymentError}
                    </p>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-base font-bold mb-1">
                        {t(lang, 'paymentAmountLabel')}
                      </label>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={1}
                        step={1}
                        required
                        value={editAmount}
                        onChange={(e) => setEditAmount(e.target.value)}
                        className="w-full min-h-[56px] px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xl font-bold tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-base font-bold mb-1">
                        {t(lang, 'paymentDateLabel')}
                      </label>
                      <input
                        type="date"
                        required
                        value={editDate}
                        onChange={(e) => setEditDate(e.target.value)}
                        className="w-full min-h-[56px] px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-lg"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-base font-bold mb-1">
                      {t(lang, 'paymentNoteLabel')}
                    </label>
                    <input
                      type="text"
                      value={editNote}
                      onChange={(e) => setEditNote(e.target.value)}
                      className="w-full min-h-[56px] px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-lg"
                    />
                  </div>
                  <PhotoPicker
                    lang={lang}
                    label={`${t(lang, 'receiptPhotos')} (${t(lang, 'optional')})`}
                    photoIds={editReceiptPhotoIds}
                    photosById={photosById}
                    maxPhotos={5}
                    onAddPhoto={async (asset) => {
                      await onSavePhoto(asset);
                      setEditReceiptPhotoIds((prev) => [...prev, asset.id]);
                    }}
                    onRemovePhoto={(id) => {
                      setEditReceiptPhotoIds((prev) =>
                        prev.filter((x) => x !== id)
                      );
                    }}
                  />
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => setEditingPayment(null)}
                      className="min-h-[56px] px-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-bold text-lg"
                    >
                      {t(lang, 'cancel')}
                    </button>
                    <button
                      type="submit"
                      disabled={savingEditPayment}
                      className="flex-1 min-h-[56px] px-5 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] font-bold text-lg"
                    >
                      {t(lang, 'updatePaymentBtn')}
                    </button>
                  </div>
                </form>
              ) : (
                <div
                  key={p.id}
                  className="p-4 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-2xl font-bold tabular-nums">
                        {formatTaka(p.amount, banglaNumerals)}
                      </p>
                      <p className="text-base text-[var(--text-secondary)]">
                        {formatDateDDMMYYYY(p.date, banglaNumerals)}
                        {p.note ? ` · ${p.note}` : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenReceipt(p)}
                        className="min-h-[56px] px-4 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] font-bold text-base flex items-center gap-1.5"
                      >
                        <Receipt className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>{t(lang, 'receiptBtn')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStartEditPayment(p)}
                        className="min-h-[56px] px-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-bold text-base flex items-center gap-1.5"
                      >
                        <Pencil className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>{t(lang, 'editPaymentBtn')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingPayment(p)}
                        className="min-h-[56px] px-4 rounded-xl border border-[var(--status-unpaid-border)] bg-[var(--status-unpaid-bg)] text-[var(--status-unpaid-text)] font-bold text-base flex items-center gap-1.5"
                      >
                        <Trash2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>{t(lang, 'deletePaymentBtn')}</span>
                      </button>
                    </div>
                  </div>

                  {(p.receiptPhotoIds || []).length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {(p.receiptPhotoIds || []).map((pid) => {
                        const ph = photosById.get(pid);
                        if (!ph) return null;
                        return (
                          <button
                            key={pid}
                            type="button"
                            onClick={() => setLightboxPhoto(ph)}
                            className="w-16 h-16 rounded-xl overflow-hidden border border-[var(--border-subtle)] bg-black/10"
                            aria-label={t(lang, 'viewPhoto')}
                          >
                            <img
                              src={ph.dataUrl}
                              alt={t(lang, 'receiptPhotos')}
                              className="w-full h-full object-cover"
                            />
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )
            )}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={!!deletingPayment}
        lang={lang}
        title={t(lang, 'deletePaymentBtn')}
        message={
          deletingPayment
            ? t(lang, 'confirmDeletePayment').replace(
                '{amount}',
                formatTaka(deletingPayment.amount, banglaNumerals)
              )
            : ''
        }
        onCancel={() => setDeletingPayment(null)}
        onConfirm={() => {
          if (!deletingPayment) return;
          const target = deletingPayment;
          setDeletingPayment(null);
          void onDeletePayment(target);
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
