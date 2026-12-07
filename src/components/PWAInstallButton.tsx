import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWA';
import type { Language } from '../types/ledger';
import { t } from '../i18n/translations';

interface PWAInstallButtonProps {
  lang: Language;
  fullWidth?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  lang,
  fullWidth = false,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`${
          fullWidth ? 'w-full' : ''
        } min-h-[56px] px-5 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] font-bold text-lg flex items-center justify-center gap-2.5 shadow-sm`}
      >
        <Download className="w-5 h-5 shrink-0" aria-hidden="true" />
        <span>{t(lang, 'installApp')}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`${
            fullWidth ? 'w-full' : ''
          } min-h-[56px] px-5 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] text-[var(--text-primary)] font-bold text-lg flex items-center justify-center gap-2.5`}
        >
          <Download className="w-5 h-5 shrink-0" aria-hidden="true" />
          <span>{t(lang, 'installApp')}</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-md rounded-2xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] p-6 shadow-xl">
              <h3 className="text-2xl font-bold mb-3">
                {t(lang, 'installIosTitle')}
              </h3>
              <p className="text-lg whitespace-pre-line text-[var(--text-secondary)] mb-6">
                {t(lang, 'installIosSteps')}
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full min-h-[56px] rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] font-bold text-lg"
              >
                {t(lang, 'close')}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
