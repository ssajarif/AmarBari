import React, { useEffect, useState } from 'react';
import { Fingerprint, Lock, Delete } from 'lucide-react';
import type { Language } from '../types/ledger';
import { formatNumber, t } from '../i18n/translations';
import { hashPin, verifyBiometricCredential } from '../utils/security';

interface LockScreenProps {
  lang: Language;
  banglaNumerals: boolean;
  pinHash: string;
  biometricEnabled: boolean;
  biometricCredentialId: string | null;
  onUnlock: () => void;
}

export const LockScreen: React.FC<LockScreenProps> = ({
  lang,
  banglaNumerals,
  pinHash,
  biometricEnabled,
  biometricCredentialId,
  onUnlock,
}) => {
  const [entered, setEntered] = useState('');
  const [error, setError] = useState(false);
  const [checkingBio, setCheckingBio] = useState(false);

  const handleDigit = async (digit: string) => {
    if (entered.length >= 4) return;
    const next = entered + digit;
    setEntered(next);
    setError(false);

    if (next.length === 4) {
      const hashed = await hashPin(next);
      if (hashed === pinHash) {
        onUnlock();
      } else {
        setError(true);
        setTimeout(() => {
          setEntered('');
        }, 450);
      }
    }
  };

  const handleBiometric = async () => {
    if (!biometricCredentialId || checkingBio) return;
    setCheckingBio(true);
    const ok = await verifyBiometricCredential(biometricCredentialId);
    setCheckingBio(false);
    if (ok) {
      onUnlock();
    }
  };

  useEffect(() => {
    if (biometricEnabled && biometricCredentialId) {
      // Gently offer biometric prompt on initial lock display
      const timer = setTimeout(() => {
        void handleBiometric();
      }, 250);
      return () => clearTimeout(timer);
    }
  }, []);

  const digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-5 bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <div className="w-full max-w-md rounded-2xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] p-6 sm:p-8 shadow-sm">
        <div className="flex flex-col items-center text-center mb-6">
          <div className="w-16 h-16 rounded-2xl bg-[var(--accent-primary)] text-[var(--accent-text)] flex items-center justify-center mb-4">
            <Lock className="w-8 h-8" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-bold">{t(lang, 'lockTitle')}</h1>
          <p className="text-lg text-[var(--text-secondary)] mt-1">
            {t(lang, 'lockSubtitle')}
          </p>
        </div>

        {/* PIN Indicators */}
        <div
          className="flex items-center justify-center gap-4 mb-5"
          aria-label="PIN progress"
        >
          {[0, 1, 2, 3].map((idx) => {
            const filled = idx < entered.length;
            return (
              <div
                key={idx}
                className={`w-6 h-6 rounded-full border-2 transition-colors ${
                  error
                    ? 'bg-red-700 border-red-800'
                    : filled
                      ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)]'
                      : 'bg-transparent border-[var(--border-subtle)]'
                }`}
              />
            );
          })}
        </div>

        {error && (
          <p
            role="alert"
            className="text-center font-semibold text-[var(--status-unpaid-text)] bg-[var(--status-unpaid-bg)] border border-[var(--status-unpaid-border)] rounded-xl py-3 px-4 mb-5"
          >
            {t(lang, 'wrongPin')}
          </p>
        )}

        {/* Numeric Keypad (>=56px touch targets) */}
        <div className="grid grid-cols-3 gap-3 mb-5">
          {digits.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => void handleDigit(d)}
              className="min-h-[64px] rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] hover:opacity-90 active:scale-[0.98] text-2xl font-bold tabular-nums transition-transform"
            >
              {formatNumber(d, banglaNumerals)}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setEntered('');
              setError(false);
            }}
            className="min-h-[64px] rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] text-base font-semibold px-2"
          >
            {t(lang, 'clearPin')}
          </button>
          <button
            type="button"
            onClick={() => void handleDigit('0')}
            className="min-h-[64px] rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] hover:opacity-90 active:scale-[0.98] text-2xl font-bold tabular-nums transition-transform"
          >
            {formatNumber('0', banglaNumerals)}
          </button>
          <button
            type="button"
            onClick={() => {
              setEntered((prev) => prev.slice(0, -1));
              setError(false);
            }}
            className="min-h-[64px] rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] text-base font-semibold flex items-center justify-center gap-1.5 px-2"
          >
            <Delete className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>{t(lang, 'backspace')}</span>
          </button>
        </div>

        {biometricEnabled && biometricCredentialId && (
          <button
            type="button"
            onClick={() => void handleBiometric()}
            disabled={checkingBio}
            className="w-full min-h-[58px] rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] font-bold text-lg flex items-center justify-center gap-3 px-4 active:scale-[0.99] transition-transform"
          >
            <Fingerprint className="w-6 h-6 shrink-0" aria-hidden="true" />
            <span>{t(lang, 'unlockWithFingerprint')}</span>
          </button>
        )}
      </div>
    </div>
  );
};
