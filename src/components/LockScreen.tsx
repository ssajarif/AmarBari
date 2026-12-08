import React, { useEffect, useRef, useState } from 'react';
import { Fingerprint, Lock, Delete } from 'lucide-react';
import type { Language, PinLockoutState } from '../types/ledger';
import { formatNumber, t } from '../i18n/translations';
import {
  clearPinLockoutState,
  computeNextLockoutState,
  getRemainingCooldownSeconds,
  isValidPin,
  loadPinLockoutState,
  LOCKOUT_TRIGGER_ATTEMPTS,
  savePinLockoutState,
  verifyBiometricCredential,
  verifyPinCredential,
} from '../utils/security';

interface LockScreenProps {
  lang: Language;
  banglaNumerals: boolean;
  pinHash: string;
  initialLockout?: PinLockoutState | null;
  biometricEnabled: boolean;
  biometricCredentialId: string | null;
  onPinLockoutChange?: (next: PinLockoutState) => Promise<void> | void;
  onUnlock: (upgradedPinHash?: string) => Promise<void> | void;
}

export const LockScreen: React.FC<LockScreenProps> = ({
  lang,
  banglaNumerals,
  pinHash,
  initialLockout,
  biometricEnabled,
  biometricCredentialId,
  onPinLockoutChange,
  onUnlock,
}) => {
  const [entered, setEntered] = useState('');
  const [errorKind, setErrorKind] = useState<'none' | 'wrong' | 'malformed'>(
    'none'
  );
  const [isVerifying, setIsVerifying] = useState(false);
  const [checkingBio, setCheckingBio] = useState(false);
  const [lockoutState, setLockoutState] = useState<PinLockoutState>(() =>
    loadPinLockoutState(initialLockout)
  );
  const [nowMs, setNowMs] = useState(() => Date.now());
  const verifyingRef = useRef(false);

  // Sync strictest persisted lockout state across localStorage and IndexedDB
  useEffect(() => {
    const merged = loadPinLockoutState(initialLockout);
    setLockoutState(merged);
    if (merged.failedAttempts > 0 || merged.lockedUntilMs) {
      savePinLockoutState(merged);
    }
  }, [initialLockout]);

  const remainingSeconds = getRemainingCooldownSeconds(lockoutState, nowMs);
  const isCoolingDown = remainingSeconds > 0;
  const isKeypadDisabled = isVerifying || isCoolingDown;

  // Tick countdown every second while progressive delay / lockout is active
  useEffect(() => {
    if (!lockoutState.lockedUntilMs || lockoutState.lockedUntilMs <= Date.now()) {
      return;
    }
    setNowMs(Date.now());
    const interval = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (
        !lockoutState.lockedUntilMs ||
        current >= lockoutState.lockedUntilMs
      ) {
        window.clearInterval(interval);
      }
    }, 250);
    return () => window.clearInterval(interval);
  }, [lockoutState.lockedUntilMs]);

  const handleDigit = async (digit: string) => {
    if (!/^\d$/.test(digit)) return;
    if (verifyingRef.current || isKeypadDisabled || entered.length >= 4) {
      return;
    }

    const next = entered + digit;
    setEntered(next);
    setErrorKind('none');

    if (next.length === 4) {
      if (!isValidPin(next)) {
        setEntered('');
        return;
      }
      const preCheckNow = Date.now();
      const persistedBeforeVerify = loadPinLockoutState(
        lockoutState,
        preCheckNow
      );
      if (getRemainingCooldownSeconds(persistedBeforeVerify, preCheckNow) > 0) {
        setLockoutState(persistedBeforeVerify);
        setNowMs(preCheckNow);
        setEntered('');
        return;
      }
      verifyingRef.current = true;
      setIsVerifying(true);
      try {
        const result = await verifyPinCredential(next, pinHash);
        if (result.valid) {
          clearPinLockoutState();
          setEntered('');
          setErrorKind('none');
          await onUnlock(result.upgradedCredential ?? undefined);
          return;
        }

        const currentNow = Date.now();
        const latestPersisted = loadPinLockoutState(lockoutState, currentNow);
        const nextLockout = computeNextLockoutState(
          latestPersisted,
          currentNow
        );
        savePinLockoutState(nextLockout);
        setLockoutState(nextLockout);
        setNowMs(currentNow);
        void onPinLockoutChange?.(nextLockout);

        setErrorKind(result.malformed ? 'malformed' : 'wrong');
        window.setTimeout(() => {
          setEntered('');
        }, 450);
      } catch {
        setErrorKind('malformed');
        window.setTimeout(() => {
          setEntered('');
        }, 450);
      } finally {
        verifyingRef.current = false;
        setIsVerifying(false);
      }
    }
  };

  const handleBiometric = async () => {
    if (!biometricCredentialId || checkingBio) return;
    setCheckingBio(true);
    const ok = await verifyBiometricCredential(biometricCredentialId);
    setCheckingBio(false);
    if (ok) {
      clearPinLockoutState();
      setEntered('');
      setErrorKind('none');
      await onUnlock();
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

  const formattedSeconds = formatNumber(remainingSeconds, banglaNumerals);
  let alertMessage = '';
  if (errorKind === 'malformed') {
    alertMessage = t(lang, 'pinCredentialMalformed');
  } else if (remainingSeconds > 0) {
    const template =
      lockoutState.failedAttempts >= LOCKOUT_TRIGGER_ATTEMPTS
        ? t(lang, 'pinLockoutWait')
        : t(lang, 'pinCooldownWait');
    alertMessage = template.replace('{seconds}', formattedSeconds);
  } else if (errorKind === 'wrong') {
    alertMessage = t(lang, 'wrongPin');
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-5 bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <div className="w-full max-w-md rounded-2xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] p-6 sm:p-8 shadow-sm">
        <div className="flex flex-col items-center text-center mb-6">
          <div className="w-16 h-16 rounded-2xl bg-[var(--accent-primary)] text-[var(--accent-text)] flex items-center justify-center mb-4">
            <Lock className="w-8 h-8" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-bold">{t(lang, 'lockTitle')}</h1>
          <p className="text-lg text-[var(--text-secondary)] mt-1">
            {isVerifying ? t(lang, 'pinVerifying') : t(lang, 'lockSubtitle')}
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
                  errorKind !== 'none' || isCoolingDown
                    ? 'bg-red-700 border-red-800'
                    : filled
                      ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)]'
                      : 'bg-transparent border-[var(--border-subtle)]'
                }`}
              />
            );
          })}
        </div>

        {alertMessage && (
          <p
            role="alert"
            aria-live="polite"
            className="text-center font-semibold text-[var(--status-unpaid-text)] bg-[var(--status-unpaid-bg)] border border-[var(--status-unpaid-border)] rounded-xl py-3 px-4 mb-5 tabular-nums"
          >
            {alertMessage}
          </p>
        )}

        {/* Numeric Keypad (>=56px touch targets) */}
        <div className="grid grid-cols-3 gap-3 mb-5">
          {digits.map((d) => (
            <button
              key={d}
              type="button"
              disabled={isKeypadDisabled}
              onClick={() => void handleDigit(d)}
              className="min-h-[64px] rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] hover:opacity-90 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed text-2xl font-bold tabular-nums transition-transform"
            >
              {formatNumber(d, banglaNumerals)}
            </button>
          ))}
          <button
            type="button"
            disabled={isKeypadDisabled}
            onClick={() => {
              setEntered('');
              setErrorKind('none');
            }}
            className="min-h-[64px] rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] disabled:opacity-50 disabled:cursor-not-allowed text-base font-semibold px-2"
          >
            {t(lang, 'clearPin')}
          </button>
          <button
            type="button"
            disabled={isKeypadDisabled}
            onClick={() => void handleDigit('0')}
            className="min-h-[64px] rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] hover:opacity-90 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed text-2xl font-bold tabular-nums transition-transform"
          >
            {formatNumber('0', banglaNumerals)}
          </button>
          <button
            type="button"
            disabled={isKeypadDisabled}
            onClick={() => {
              setEntered((prev) => prev.slice(0, -1));
              setErrorKind('none');
            }}
            className="min-h-[64px] rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] disabled:opacity-50 disabled:cursor-not-allowed text-base font-semibold flex items-center justify-center gap-1.5 px-2"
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
