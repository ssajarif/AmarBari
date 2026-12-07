import React from 'react';
import type { Language } from '../types/ledger';
import { t } from '../i18n/translations';

interface ConfirmDialogProps {
  open: boolean;
  lang: Language;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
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
  onConfirm,
  onCancel,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="w-full max-w-md rounded-2xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] p-6 shadow-xl">
        <h2 id="confirm-dialog-title" className="text-2xl font-bold mb-3">
          {title}
        </h2>
        <p className="text-lg text-[var(--text-secondary)] mb-6 leading-relaxed">
          {message}
        </p>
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
