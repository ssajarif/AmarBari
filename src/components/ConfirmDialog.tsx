import React from 'react';
import type { Language } from '../types/ledger';
import { t } from '../i18n/translations';

interface ConfirmCheckboxOption {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

interface ConfirmDialogProps {
  open: boolean;
  lang: Language;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  metadataItems?: Array<{ label: string; value: string }>;
  warningNotice?: string;
  warningNotices?: string[];
  checkboxOption?: ConfirmCheckboxOption;
  checkboxOptions?: ConfirmCheckboxOption[];
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  lang,
  title,
  message,
  confirmLabel,
  danger = true,
  metadataItems,
  warningNotice,
  warningNotices,
  checkboxOption,
  checkboxOptions,
  onConfirm,
  onCancel,
}) => {
  if (!open) return null;

  const notices = [
    ...(warningNotice ? [warningNotice] : []),
    ...(warningNotices || []),
  ];
  const checkboxes = [
    ...(checkboxOption ? [checkboxOption] : []),
    ...(checkboxOptions || []),
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="w-full max-w-md rounded-2xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] p-6 shadow-xl my-auto">
        <h2 id="confirm-dialog-title" className="text-2xl font-bold mb-3">
          {title}
        </h2>
        <p className="text-lg text-[var(--text-secondary)] mb-4 leading-relaxed">
          {message}
        </p>

        {metadataItems && metadataItems.length > 0 && (
          <dl className="mb-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3.5 space-y-1.5 text-sm">
            {metadataItems.map((item) => (
              <div
                key={item.label}
                className="flex items-baseline justify-between gap-3"
              >
                <dt className="text-[var(--text-secondary)] font-semibold shrink-0">
                  {item.label}:
                </dt>
                <dd className="font-bold text-right break-words tabular-nums">
                  {item.value}
                </dd>
              </div>
            ))}
          </dl>
        )}

        {notices.map((notice, idx) => (
          <div
            key={idx}
            className="mb-4 rounded-xl border border-[var(--status-partly-border)] bg-[var(--status-partly-bg)] text-[var(--status-partly-text)] p-3 text-sm font-semibold leading-relaxed"
          >
            {notice}
          </div>
        ))}

        {checkboxes.length > 0 && (
          <div className="mb-5 space-y-2.5">
            {checkboxes.map((opt, idx) => (
              <label
                key={idx}
                className="min-h-[52px] flex items-start gap-3 p-3 rounded-xl border border-[var(--status-unpaid-border)] bg-[var(--status-unpaid-bg)] text-[var(--status-unpaid-text)] cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={opt.checked}
                  onChange={(e) => opt.onChange(e.target.checked)}
                  className="w-5 h-5 mt-0.5 accent-[var(--accent-primary)] shrink-0"
                />
                <span className="text-sm font-bold leading-snug">
                  {opt.label}
                </span>
              </label>
            ))}
          </div>
        )}

        <div className="flex flex-wrap gap-3 justify-end">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[56px] px-5 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] text-[var(--text-primary)] font-bold text-lg"
          >
            {t(lang, 'cancel')}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`min-h-[56px] px-6 rounded-xl font-bold text-lg ${
              danger
                ? 'bg-[#991B1B] text-white'
                : 'bg-[var(--accent-primary)] text-[var(--accent-text)]'
            }`}
          >
            {confirmLabel || t(lang, 'confirm')}
          </button>
        </div>
      </div>
    </div>
  );
};
