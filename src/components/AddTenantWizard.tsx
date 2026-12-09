import React, { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import {
  getCurrentMonthKey,
  getTodayDateKey,
  sumTerms,
  toIntTaka,
  toNonNegativeIntTaka,
} from '../engine/ledgerEngine';
import type {
  Language,
  PhotoAsset,
  Tenant,
  TermsBreakdown,
  Unit,
} from '../types/ledger';
import { formatTaka, t } from '../i18n/translations';
import { PhotoPicker } from './PhotoPicker';

interface AddTenantWizardProps {
  lang: Language;
  banglaNumerals: boolean;
  unit: Unit;
  editingTenant?: Tenant | null;
  photosById: Map<string, PhotoAsset>;
  onSavePhoto: (asset: PhotoAsset) => Promise<void>;
  onCancel: () => void;
  onSaveNewTenant: (data: {
    tenant: Omit<Tenant, 'id'>;
    startDate: string;
    endDate?: string;
    trackingStartMonth: string;
    openingBalance: number;
    depositAmount: number;
    depositDate?: string;
    terms: TermsBreakdown;
  }) => Promise<void>;
  onSaveEditTenant?: (tenant: Tenant) => Promise<void>;
}

export const AddTenantWizard: React.FC<AddTenantWizardProps> = ({
  lang,
  banglaNumerals,
  unit,
  editingTenant,
  photosById,
  onSavePhoto,
  onCancel,
  onSaveNewTenant,
  onSaveEditTenant,
}) => {
  const isEditing = !!editingTenant;
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  // Step 1: Tenant info
  const [name, setName] = useState(editingTenant?.name || '');
  const [phone, setPhone] = useState(editingTenant?.phone || '');
  const [nidNumber, setNidNumber] = useState(editingTenant?.nidNumber || '');
  const [permanentAddress, setPermanentAddress] = useState(
    editingTenant?.permanentAddress || ''
  );
  const [photoId, setPhotoId] = useState(editingTenant?.photoId || '');

  // Step 2: Lease & Opening balance
  const [startDate, setStartDate] = useState(getTodayDateKey());
  const [endDate, setEndDate] = useState('');
  const [trackingStartMonth, setTrackingStartMonth] = useState(
    getCurrentMonthKey()
  );
  const [openingType, setOpeningType] = useState<'none' | 'dues' | 'advance'>(
    'none'
  );
  const [openingAmount, setOpeningAmount] = useState('');
  const [depositAmount, setDepositAmount] = useState('');
  const [depositDate, setDepositDate] = useState(getTodayDateKey());

  // Step 3: Monthly Terms
  const [rent, setRent] = useState('');
  const [water, setWater] = useState('500');
  const [electricity, setElectricity] = useState('0');
  const [gas, setGas] = useState('1080');
  const [cleaner, setCleaner] = useState('300');
  const [others, setOthers] = useState('0');

  const termsPreview: TermsBreakdown = {
    rent: toNonNegativeIntTaka(rent),
    water: toNonNegativeIntTaka(water),
    electricity: toNonNegativeIntTaka(electricity),
    gas: toNonNegativeIntTaka(gas),
    cleaner: toNonNegativeIntTaka(cleaner),
    others: toNonNegativeIntTaka(others),
  };

  const handleStep1Submit = async () => {
    if (!name.trim()) {
      setError(t(lang, 'requiredField'));
      return;
    }
    setError('');

    if (isEditing && editingTenant && onSaveEditTenant) {
      setSaving(true);
      try {
        await onSaveEditTenant({
          ...editingTenant,
          name: name.trim(),
          phone: phone.trim(),
          nidNumber: nidNumber.trim(),
          permanentAddress: permanentAddress.trim(),
          photoId: photoId || undefined,
        });
      } catch (err) {
        setError(
          err instanceof Error && err.name === 'StorageQuotaError'
            ? t(lang, 'photoErrQuotaExceeded')
            : err instanceof Error
              ? err.message
              : t(lang, 'requiredField')
        );
      } finally {
        setSaving(false);
      }
      return;
    }

    setStep(2);
  };

  const handleStep2Next = () => {
    if (!startDate) {
      setError(t(lang, 'requiredField'));
      return;
    }
    if (endDate && endDate < startDate) {
      setError(t(lang, 'invalidEndDateBeforeStart'));
      return;
    }
    setError('');
    setStep(3);
  };

  const handleFinalSave = async () => {
    setSaving(true);
    setError('');
    try {
      const rawOpen = Math.abs(toIntTaka(openingAmount));
      const signedOpening =
        openingType === 'dues'
          ? rawOpen
          : openingType === 'advance'
            ? -rawOpen
            : 0;
      const clampedDeposit = toNonNegativeIntTaka(depositAmount);

      await onSaveNewTenant({
        tenant: {
          name: name.trim(),
          phone: phone.trim(),
          nidNumber: nidNumber.trim(),
          permanentAddress: permanentAddress.trim(),
          photoId: photoId || undefined,
        },
        startDate,
        endDate: endDate || undefined,
        trackingStartMonth: trackingStartMonth || startDate.slice(0, 7),
        openingBalance: signedOpening,
        depositAmount: clampedDeposit,
        depositDate: clampedDeposit > 0 ? depositDate : undefined,
        terms: termsPreview,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : t(lang, 'requiredField'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onCancel}
          className="min-h-[56px] px-4 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] font-bold text-lg flex items-center gap-2"
        >
          <ArrowLeft className="w-5 h-5" aria-hidden="true" />
          <span>{t(lang, 'goBack')}</span>
        </button>
        <h2 className="text-2xl font-bold">
          {unit.name} —{' '}
          {isEditing ? t(lang, 'editTenant') : t(lang, 'addTenantBtn')}
        </h2>
      </div>

      <div className="rounded-2xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] p-5 sm:p-7 space-y-5">
        {error && (
          <div
            role="alert"
            className="rounded-xl border border-[var(--status-unpaid-border)] bg-[var(--status-unpaid-bg)] text-[var(--status-unpaid-text)] p-4 font-bold text-lg"
          >
            {error}
          </div>
        )}

        {step === 1 && (
          <div className="space-y-5">
            {!isEditing && (
              <h3 className="text-2xl font-bold">{t(lang, 'addTenantStep1')}</h3>
            )}

            <div>
              <label className="block text-lg font-bold mb-2">
                {t(lang, 'tenantName')} *
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full min-h-[56px] px-4 rounded-xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] text-xl"
              />
            </div>

            <div>
              <label className="block text-lg font-bold mb-2">
                {t(lang, 'phoneNumber')} ({t(lang, 'optional')})
              </label>
              <input
                type="tel"
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="017XXXXXXXX"
                className="w-full min-h-[56px] px-4 rounded-xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] text-xl tabular-nums"
              />
            </div>

            <div>
              <label className="block text-lg font-bold mb-2">
                {t(lang, 'nidNumber')} ({t(lang, 'optional')})
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={nidNumber}
                onChange={(e) => setNidNumber(e.target.value)}
                className="w-full min-h-[56px] px-4 rounded-xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] text-xl tabular-nums"
              />
            </div>

            <div>
              <label className="block text-lg font-bold mb-2">
                {t(lang, 'permanentAddress')} ({t(lang, 'optional')})
              </label>
              <textarea
                rows={2}
                value={permanentAddress}
                onChange={(e) => setPermanentAddress(e.target.value)}
                className="w-full p-4 rounded-xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] text-xl"
              />
            </div>

            <div className="pt-1">
              <PhotoPicker
                lang={lang}
                label={`${t(lang, 'tenantPhoto')} (${t(lang, 'optional')})`}
                photoIds={photoId ? [photoId] : []}
                photosById={photosById}
                maxPhotos={1}
                onAddPhoto={async (asset) => {
                  await onSavePhoto(asset);
                  setPhotoId(asset.id);
                }}
                onRemovePhoto={() => {
                  setPhotoId('');
                }}
              />
            </div>

            <button
              type="button"
              disabled={saving}
              onClick={() => void handleStep1Submit()}
              className="w-full min-h-[58px] rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] font-bold text-xl"
            >
              {isEditing ? t(lang, 'save') : t(lang, 'nextStep')}
            </button>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-5">
            <h3 className="text-2xl font-bold">{t(lang, 'addTenantStep2')}</h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-lg font-bold mb-2">
                  {t(lang, 'leaseStartDate')}
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full min-h-[56px] px-4 rounded-xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] text-xl"
                />
              </div>
              <div>
                <label className="block text-lg font-bold mb-2">
                  {t(lang, 'leaseEndDate')}
                </label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full min-h-[56px] px-4 rounded-xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] text-xl"
                />
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] p-4 space-y-4">
              <div>
                <label className="block text-lg font-bold mb-1">
                  {t(lang, 'trackingStartMonth')}
                </label>
                <p className="text-base text-[var(--text-secondary)] mb-2">
                  {t(lang, 'trackingStartHint')}
                </p>
                <input
                  type="month"
                  value={trackingStartMonth}
                  onChange={(e) => setTrackingStartMonth(e.target.value)}
                  className="w-full min-h-[56px] px-4 rounded-xl border-2 border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xl"
                />
              </div>

              <div>
                <label className="block text-lg font-bold mb-2">
                  {t(lang, 'openingBalanceLabel')}
                </label>
                <div className="grid grid-cols-1 gap-2">
                  {(
                    [
                      ['none', t(lang, 'openingNone')],
                      ['dues', t(lang, 'openingDues')],
                      ['advance', t(lang, 'openingAdvance')],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setOpeningType(val)}
                      className={`min-h-[56px] px-4 rounded-xl border-2 text-left font-bold text-lg ${
                        openingType === val
                          ? 'border-[var(--accent-primary)] bg-[var(--status-paid-bg)] text-[var(--status-paid-text)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {openingType !== 'none' && (
                  <div className="mt-3">
                    <label className="block text-base font-bold mb-1">
                      {t(lang, 'openingAmountLabel')}
                    </label>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      step={1}
                      value={openingAmount}
                      onChange={(e) => setOpeningAmount(e.target.value)}
                      placeholder="0"
                      className="w-full min-h-[56px] px-4 rounded-xl border-2 border-[var(--border-subtle)] bg-[var(--bg-surface)] text-2xl font-bold tabular-nums"
                    />
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-lg font-bold mb-2">
                  {t(lang, 'securityDeposit')} ({t(lang, 'optional')})
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  value={depositAmount}
                  onChange={(e) => setDepositAmount(e.target.value)}
                  placeholder="0"
                  className="w-full min-h-[56px] px-4 rounded-xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] text-xl font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="block text-lg font-bold mb-2">
                  {t(lang, 'depositDate')}
                </label>
                <input
                  type="date"
                  value={depositDate}
                  onChange={(e) => setDepositDate(e.target.value)}
                  className="w-full min-h-[56px] px-4 rounded-xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] text-xl"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="min-h-[58px] px-6 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] font-bold text-lg"
              >
                {t(lang, 'back')}
              </button>
              <button
                type="button"
                onClick={handleStep2Next}
                className="flex-1 min-h-[58px] px-6 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] font-bold text-xl"
              >
                {t(lang, 'nextStep')}
              </button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-5">
            <h3 className="text-2xl font-bold">{t(lang, 'addTenantStep3')}</h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-lg font-bold mb-1">
                  {t(lang, 'rent')} (৳)
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  value={rent}
                  onChange={(e) => setRent(e.target.value)}
                  placeholder="15000"
                  className="w-full min-h-[56px] px-4 rounded-xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] text-xl font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="block text-lg font-bold mb-1">
                  {t(lang, 'water')} (৳)
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  value={water}
                  onChange={(e) => setWater(e.target.value)}
                  className="w-full min-h-[56px] px-4 rounded-xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] text-xl font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="block text-lg font-bold mb-1">
                  {t(lang, 'electricity')} (৳)
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  value={electricity}
                  onChange={(e) => setElectricity(e.target.value)}
                  className="w-full min-h-[56px] px-4 rounded-xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] text-xl font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="block text-lg font-bold mb-1">
                  {t(lang, 'gas')} (৳)
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  value={gas}
                  onChange={(e) => setGas(e.target.value)}
                  className="w-full min-h-[56px] px-4 rounded-xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] text-xl font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="block text-lg font-bold mb-1">
                  {t(lang, 'cleaner')} (৳)
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  value={cleaner}
                  onChange={(e) => setCleaner(e.target.value)}
                  className="w-full min-h-[56px] px-4 rounded-xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] text-xl font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="block text-lg font-bold mb-1">
                  {t(lang, 'others')} (৳)
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  value={others}
                  onChange={(e) => setOthers(e.target.value)}
                  className="w-full min-h-[56px] px-4 rounded-xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] text-xl font-bold tabular-nums"
                />
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] p-4 flex items-center justify-between">
              <span className="text-xl font-bold">
                {t(lang, 'totalMonthlyBill')}
              </span>
              <span className="text-2xl font-bold tabular-nums">
                {formatTaka(sumTerms(termsPreview), banglaNumerals)}
              </span>
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="min-h-[58px] px-6 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] font-bold text-lg"
              >
                {t(lang, 'back')}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleFinalSave()}
                className="flex-1 min-h-[58px] px-6 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] font-bold text-xl"
              >
                {t(lang, 'saveTenantBtn')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
