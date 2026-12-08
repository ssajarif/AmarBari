import React, { useEffect, useRef, useState } from 'react';
import { Delete, Eye, EyeOff, Fingerprint, Lock } from 'lucide-react';
import type {
  EncryptionMetadata,
  Language,
  PinLockoutState,
  WebAuthnUnlockMetadata,
} from '../types/ledger';
import { formatNumber, t } from '../i18n/translations';
import {
  checkWebAuthnCapabilities,
  clearPinLockoutState,
  computeNextLockoutState,
  getRemainingCooldownSeconds,
  isValidPin4,
  loadPinLockoutState,
  LOCKOUT_TRIGGER_ATTEMPTS,
  parseWebAuthnMetadata,
  savePinLockoutState,
  unlockEncryptionWithSecret,
  unlockEncryptionWithWebAuthn,
  type WebAuthnFailureReason,
} from '../utils/security';
import { ConfirmDialog } from './ConfirmDialog';

interface LockScreenProps {
  lang: Language;
  banglaNumerals: boolean;
  pinHash: string;
  encryptionMeta: EncryptionMetadata;
  webauthnMeta?: WebAuthnUnlockMetadata | null;
  initialLockout?: PinLockoutState | null;
  onPinLockoutChange?: (next: PinLockoutState) => Promise<void> | void;
  onUnlock: () => Promise<void> | void;
  onWebAuthnSuccess?: (nextSignCount?: number) => Promise<void> | void;
  onResetApp?: () => Promise<void> | void;
}

export const LockScreen: React.FC<LockScreenProps> = ({
  lang,
  banglaNumerals,
  pinHash,
  encryptionMeta,
  webauthnMeta,
  initialLockout,
  onPinLockoutChange,
  onUnlock,
  onWebAuthnSuccess,
  onResetApp,
}) => {
  const secretKind = encryptionMeta.secretKind;
  const [entered, setEntered] = useState('');
  const [showPassphrase, setShowPassphrase] = useState(false);
  const [errorKind, setErrorKind] = useState<
    'none' | 'wrong' | 'malformed' | 'webauthn'
  >('none');
  const [webauthnErrorReason, setWebauthnErrorReason] =
    useState<WebAuthnFailureReason | null>(null);
  const [webauthnSupported, setWebauthnSupported] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [confirmForgotReset, setConfirmForgotReset] = useState(false);
  const [lockoutState, setLockoutState] = useState<PinLockoutState>(() =>
    loadPinLockoutState(initialLockout)
  );
  const [nowMs, setNowMs] = useState(() => Date.now());
  const verifyingRef = useRef(false);

  const parsedWebAuthn = parseWebAuthnMetadata(webauthnMeta);
  const canAttemptWebAuthn = Boolean(
    webauthnSupported &&
      parsedWebAuthn &&
      typeof window !== 'undefined' &&
      parsedWebAuthn.rpId === window.location.hostname
  );

  useEffect(() => {
    let active = true;
    if (!parsedWebAuthn) {
      setWebauthnSupported(false);
      return;
    }
    void checkWebAuthnCapabilities().then((caps) => {
      if (active) {
        setWebauthnSupported(caps.supported);
      }
    });
    return () => {
      active = false;
    };
  }, [webauthnMeta]);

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
  const isInputDisabled = isVerifying || isCoolingDown;

  // Tick countdown every 250ms while progressive delay / lockout is active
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

  const verifySecret = async (candidate: string) => {
    if (verifyingRef.current) return;
    const preCheckNow = Date.now();
    const persistedBeforeVerify = loadPinLockoutState(lockoutState, preCheckNow);
    if (getRemainingCooldownSeconds(persistedBeforeVerify, preCheckNow) > 0) {
      setLockoutState(persistedBeforeVerify);
      setNowMs(preCheckNow);
      if (secretKind === 'pin4') setEntered('');
      return;
    }

    verifyingRef.current = true;
    setIsVerifying(true);
    try {
      const result = await unlockEncryptionWithSecret(
        candidate,
        pinHash,
        encryptionMeta
      );
      if (result.valid) {
        clearPinLockoutState();
        setEntered('');
        setErrorKind('none');
        await onUnlock();
        return;
      }

      const currentNow = Date.now();
      const latestPersisted = loadPinLockoutState(lockoutState, currentNow);
      const nextLockout = computeNextLockoutState(latestPersisted, currentNow);
      savePinLockoutState(nextLockout);
      setLockoutState(nextLockout);
      setNowMs(currentNow);
      void onPinLockoutChange?.(nextLockout);

      setErrorKind(result.malformed ? 'malformed' : 'wrong');
      if (secretKind === 'pin4') {
        window.setTimeout(() => {
          setEntered('');
        }, 450);
      }
    } catch {
      setErrorKind('malformed');
      if (secretKind === 'pin4') {
        window.setTimeout(() => {
          setEntered('');
        }, 450);
      }
    } finally {
      verifyingRef.current = false;
      setIsVerifying(false);
    }
  };

  const handleDigit = async (digit: string) => {
    if (!/^\d$/.test(digit)) return;
    if (verifyingRef.current || isInputDisabled || entered.length >= 4) {
      return;
    }

    const next = entered + digit;
    setEntered(next);
    setErrorKind('none');

    if (next.length === 4) {
      if (!isValidPin4(next)) {
        setEntered('');
        return;
      }
      await verifySecret(next);
    }
  };

  const handlePassphraseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isInputDisabled || !entered.trim()) return;
    setErrorKind('none');
    await verifySecret(entered);
  };

  const handleWebAuthnUnlock = async () => {
    if (verifyingRef.current || isVerifying || !canAttemptWebAuthn) return;
    verifyingRef.current = true;
    setIsVerifying(true);
    setErrorKind('none');
    setWebauthnErrorReason(null);
    try {
      const res = await unlockEncryptionWithWebAuthn(webauthnMeta);
      if (res.valid) {
        clearPinLockoutState();
        setEntered('');
        if (onWebAuthnSuccess) {
          await onWebAuthnSuccess(res.nextSignCount);
        } else {
          await onUnlock();
        }
        return;
      }
      setErrorKind('webauthn');
      setWebauthnErrorReason(res.reason || 'verification_failed');
    } catch {
      setErrorKind('webauthn');
      setWebauthnErrorReason('verification_failed');
    } finally {
      verifyingRef.current = false;
      setIsVerifying(false);
    }
  };

  const digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

  const formattedSeconds = formatNumber(remainingSeconds, banglaNumerals);
  let alertMessage = '';
  if (errorKind === 'malformed') {
    alertMessage = t(lang, 'pinCredentialMalformed');
  } else if (errorKind === 'webauthn' && webauthnErrorReason) {
    if (webauthnErrorReason === 'cancelled') {
      alertMessage = t(lang, 'fingerprintCancelled');
    } else if (webauthnErrorReason === 'prf_unavailable') {
      alertMessage = t(lang, 'fingerprintPrfUnsupported');
    } else if (webauthnErrorReason === 'unsupported') {
      alertMessage = t(lang, 'fingerprintStatusUnsupported');
    } else {
      alertMessage = t(lang, 'fingerprintFailed');
    }
  } else if (remainingSeconds > 0) {
    const template =
      lockoutState.failedAttempts >= LOCKOUT_TRIGGER_ATTEMPTS
        ? t(lang, 'pinLockoutWait')
        : t(lang, 'pinCooldownWait');
    alertMessage = template.replace('{seconds}', formattedSeconds);
  } else if (errorKind === 'wrong') {
    alertMessage =
      secretKind === 'passphrase' ? t(lang, 'wrongPassphrase') : t(lang, 'wrongPin');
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
            {isVerifying
              ? t(lang, 'pinVerifying')
              : secretKind === 'passphrase'
                ? t(lang, 'lockSubtitlePassphrase')
                : t(lang, 'lockSubtitle')}
          </p>
        </div>

        {secretKind === 'pin4' && (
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
        )}

        {alertMessage && (
          <p
            role="alert"
            aria-live="polite"
            className="text-center font-semibold text-[var(--status-unpaid-text)] bg-[var(--status-unpaid-bg)] border border-[var(--status-unpaid-border)] rounded-xl py-3 px-4 mb-5 tabular-nums"
          >
            {alertMessage}
          </p>
        )}

        {canAttemptWebAuthn && (
          <div className="mb-5 space-y-3">
            <button
              type="button"
              disabled={isVerifying}
              onClick={() => void handleWebAuthnUnlock()}
              className="w-full min-h-[58px] px-4 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] font-bold text-lg flex items-center justify-center gap-2.5 disabled:opacity-50"
            >
              <Fingerprint className="w-6 h-6 shrink-0" aria-hidden="true" />
              <span>{t(lang, 'unlockWithFingerprint')}</span>
            </button>
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-secondary)]">
              <div className="flex-1 h-px bg-[var(--border-subtle)]" />
              <span>{t(lang, 'fingerprintOrUsePin')}</span>
              <div className="flex-1 h-px bg-[var(--border-subtle)]" />
            </div>
          </div>
        )}

        {secretKind === 'pin4' ? (
          <div className="grid grid-cols-3 gap-3 mb-5">
            {digits.map((d) => (
              <button
                key={d}
                type="button"
                disabled={isInputDisabled}
                onClick={() => void handleDigit(d)}
                className="min-h-[64px] rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] hover:opacity-90 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed text-2xl font-bold tabular-nums transition-transform"
              >
                {formatNumber(d, banglaNumerals)}
              </button>
            ))}
            <button
              type="button"
              disabled={isInputDisabled}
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
              disabled={isInputDisabled}
              onClick={() => void handleDigit('0')}
              className="min-h-[64px] rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] hover:opacity-90 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed text-2xl font-bold tabular-nums transition-transform"
            >
              {formatNumber('0', banglaNumerals)}
            </button>
            <button
              type="button"
              disabled={isInputDisabled}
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
        ) : (
          <form
            onSubmit={(e) => void handlePassphraseSubmit(e)}
            className="space-y-4 mb-5"
          >
            <div className="flex gap-2">
              <input
                type={showPassphrase ? 'text' : 'password'}
                disabled={isInputDisabled}
                value={entered}
                onChange={(e) => {
                  setEntered(e.target.value);
                  setErrorKind('none');
                }}
                placeholder={t(lang, 'passphrasePlaceholder')}
                className="flex-1 min-w-0 min-h-[58px] px-4 rounded-xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] text-lg"
                autoComplete="current-password"
              />
              <button
                type="button"
                disabled={isInputDisabled}
                onClick={() => setShowPassphrase((v) => !v)}
                aria-label={
                  showPassphrase ? t(lang, 'hideSecret') : t(lang, 'showSecret')
                }
                className="min-h-[58px] px-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] font-bold text-base flex items-center shrink-0"
              >
                {showPassphrase ? (
                  <EyeOff className="w-5 h-5" aria-hidden="true" />
                ) : (
                  <Eye className="w-5 h-5" aria-hidden="true" />
                )}
              </button>
            </div>
            <button
              type="submit"
              disabled={isInputDisabled || !entered.trim()}
              className="w-full min-h-[58px] rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] font-bold text-xl disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {t(lang, 'unlockBtn')}
            </button>
          </form>
        )}

        <p className="text-sm text-center text-[var(--text-secondary)] leading-relaxed">
          {t(lang, 'pinRecoveryBody')}
        </p>

        {onResetApp && (
          <div className="mt-4 pt-3 border-t border-[var(--border-subtle)] text-center">
            <button
              type="button"
              disabled={isVerifying}
              onClick={() => setConfirmForgotReset(true)}
              className="w-full min-h-[48px] px-3 rounded-xl border border-[var(--status-unpaid-border)] bg-[var(--status-unpaid-bg)] text-[var(--status-unpaid-text)] font-semibold text-sm disabled:opacity-50"
            >
              {t(lang, 'forgotPinResetBtn')}
            </button>
          </div>
        )}
      </div>

      {onResetApp && (
        <ConfirmDialog
          open={confirmForgotReset}
          lang={lang}
          title={t(lang, 'forgotPinResetTitle')}
          message={t(lang, 'forgotPinResetConfirmBody')}
          confirmLabel={t(lang, 'eraseAndStartFreshBtn')}
          danger
          onCancel={() => setConfirmForgotReset(false)}
          onConfirm={() => {
            setConfirmForgotReset(false);
            void onResetApp();
          }}
        />
      )}
    </div>
  );
};
