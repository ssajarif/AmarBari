import React from 'react';
import { AlertCircle, CheckCircle2, Clock } from 'lucide-react';
import type { Language, PaymentStatus } from '../types/ledger';
import { t } from '../i18n/translations';

interface StatusBadgeProps {
  status: PaymentStatus;
  lang: Language;
  size?: 'default' | 'compact' | 'micro';
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  status,
  lang,
  size = 'default',
}) => {
  const styles =
    status === 'paid'
      ? 'border-[var(--status-paid-border)] bg-[var(--status-paid-bg)] text-[var(--status-paid-text)]'
      : status === 'partly_paid'
        ? 'border-[var(--status-partly-border)] bg-[var(--status-partly-bg)] text-[var(--status-partly-text)]'
        : 'border-[var(--status-unpaid-border)] bg-[var(--status-unpaid-bg)] text-[var(--status-unpaid-text)]';

  const label =
    status === 'paid'
      ? t(lang, 'paid')
      : status === 'partly_paid'
        ? t(lang, 'partlyPaid')
        : t(lang, 'unpaid');

  const Icon =
    status === 'paid'
      ? CheckCircle2
      : status === 'partly_paid'
        ? Clock
        : AlertCircle;

  if (size === 'micro') {
    return (
      <span
        className={`w-full sm:w-auto max-w-full inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 rounded-lg border ${styles} font-bold leading-tight px-1 py-1 sm:px-2.5 sm:py-1 text-[10px] sm:text-sm text-center`}
      >
        <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" aria-hidden="true" />
        <span className="max-w-full truncate">{label}</span>
      </span>
    );
  }

  if (size === 'compact') {
    return (
      <span
        className={`w-full sm:w-auto max-w-full inline-flex items-center justify-center gap-1 sm:gap-1.5 rounded-lg border ${styles} font-bold leading-tight px-1.5 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-base text-center`}
      >
        <Icon className="w-3.5 h-3.5 sm:w-5 sm:h-5 shrink-0" aria-hidden="true" />
        <span className="truncate">{label}</span>
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-lg border ${styles} font-bold leading-snug px-3 py-1.5 text-base`}
    >
      <Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
};
