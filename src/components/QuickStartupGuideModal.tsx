import React, { useEffect, useRef } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Compass,
  MapPin,
} from 'lucide-react';
import {
  QUICK_GUIDE_COMPLETION,
  QUICK_GUIDE_STEPS,
} from '../data/tutorialContent';
import { formatNumber, t } from '../i18n/translations';
import type { Language } from '../types/ledger';
import { QUICK_GUIDE_TOTAL_STEPS, clampQuickStep } from '../utils/tutorialStorage';
import { TutorialPreviewDiagram } from './TutorialPreviewDiagrams';

interface QuickStartupGuideModalProps {
  open: boolean;
  lang: Language;
  banglaNumerals: boolean;
  currentStep: number;
  showingCompletion: boolean;
  onStepChange: (nextStep: number, showingCompletion: boolean) => void;
  onSkip: () => void;
  onFinish: () => void;
  onPauseSession: () => void;
  onOpenDetailedGuide: () => void;
}

export const QuickStartupGuideModal: React.FC<QuickStartupGuideModalProps> = ({
  open,
  lang,
  banglaNumerals,
  currentStep,
  showingCompletion,
  onStepChange,
  onSkip,
  onFinish,
  onPauseSession,
  onOpenDetailedGuide,
}) => {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const bodyScrollRef = useRef<HTMLDivElement | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const steps = QUICK_GUIDE_STEPS[lang];
  const safeStep = clampQuickStep(currentStep);
  const activeStep = steps[safeStep];
  const completion = QUICK_GUIDE_COMPLETION[lang];

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const frame = window.requestAnimationFrame(() => {
      dialogRef.current?.focus();
    });
    return () => {
      window.cancelAnimationFrame(frame);
      if (
        previousFocusRef.current &&
        typeof previousFocusRef.current.focus === 'function'
      ) {
        previousFocusRef.current.focus();
      }
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    bodyScrollRef.current?.scrollTo({ top: 0 });
  }, [open, safeStep, showingCompletion]);

  const handlePrevious = () => {
    if (showingCompletion) {
      onStepChange(QUICK_GUIDE_TOTAL_STEPS - 1, false);
      return;
    }
    if (safeStep > 0) {
      onStepChange(safeStep - 1, false);
    }
  };

  const handleNext = () => {
    if (showingCompletion) {
      onFinish();
      return;
    }
    if (safeStep >= QUICK_GUIDE_TOTAL_STEPS - 1) {
      onStepChange(QUICK_GUIDE_TOTAL_STEPS - 1, true);
    } else {
      onStepChange(safeStep + 1, false);
    }
  };

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'Escape') {
        e.preventDefault();
        onPauseSession();
      } else if (e.key === 'ArrowLeft') {
        if (showingCompletion || safeStep > 0) {
          e.preventDefault();
          if (showingCompletion) {
            onStepChange(QUICK_GUIDE_TOTAL_STEPS - 1, false);
          } else {
            onStepChange(safeStep - 1, false);
          }
        }
      } else if (e.key === 'ArrowRight') {
        if (!showingCompletion) {
          e.preventDefault();
          if (safeStep >= QUICK_GUIDE_TOTAL_STEPS - 1) {
            onStepChange(QUICK_GUIDE_TOTAL_STEPS - 1, true);
          } else {
            onStepChange(safeStep + 1, false);
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, safeStep, showingCompletion, onStepChange, onPauseSession]);

  if (!open) return null;

  const progressText = showingCompletion
    ? `${formatNumber(QUICK_GUIDE_TOTAL_STEPS, banglaNumerals)} / ${formatNumber(
        QUICK_GUIDE_TOTAL_STEPS,
        banglaNumerals
      )}`
    : t(lang, 'quickGuideStepOf')
        .replace('{step}', formatNumber(safeStep + 1, banglaNumerals))
        .replace('{total}', formatNumber(QUICK_GUIDE_TOTAL_STEPS, banglaNumerals));

  const progressPct = showingCompletion
    ? 100
    : Math.round(((safeStep + 1) / QUICK_GUIDE_TOTAL_STEPS) * 100);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-guide-title"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        onTouchStart={(e) => {
          const touch = e.touches[0];
          if (touch) {
            touchStartRef.current = { x: touch.clientX, y: touch.clientY };
          }
        }}
        onTouchEnd={(e) => {
          const start = touchStartRef.current;
          touchStartRef.current = null;
          const touch = e.changedTouches[0];
          if (!start || !touch) return;
          const dx = touch.clientX - start.x;
          const dy = touch.clientY - start.y;
          if (Math.abs(dx) < 56 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
          if (dx < 0 && !showingCompletion) {
            handleNext();
          } else if (dx > 0 && (showingCompletion || safeStep > 0)) {
            handlePrevious();
          }
        }}
        className="w-full sm:max-w-2xl max-h-[94dvh] sm:max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-2xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-2xl outline-none"
      >
        {/* Pinned Header */}
        <div className="px-4 sm:px-6 pt-4 pb-3 border-b border-[var(--border-subtle)] space-y-3 shrink-0">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
                <Compass className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2
                  id="quick-guide-title"
                  className="text-lg sm:text-xl font-bold truncate"
                >
                  {t(lang, 'quickGuideTitle')}
                </h2>
                <p className="text-sm font-semibold text-[var(--text-secondary)] tabular-nums">
                  {progressText}
                </p>
              </div>
            </div>

            {!showingCompletion && (
              <button
                type="button"
                onClick={onSkip}
                className="min-h-[44px] px-4 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] text-[var(--text-primary)] font-bold text-sm sm:text-base whitespace-nowrap shrink-0"
              >
                {t(lang, 'quickGuideSkip')}
              </button>
            )}
          </div>

          {/* Subtle Progress Bar */}
          <div
            role="progressbar"
            aria-valuemin={1}
            aria-valuemax={QUICK_GUIDE_TOTAL_STEPS}
            aria-valuenow={showingCompletion ? QUICK_GUIDE_TOTAL_STEPS : safeStep + 1}
            className="w-full h-2 rounded-full bg-[var(--bg-subtle)] overflow-hidden"
          >
            <div
              className="h-full bg-[var(--accent-primary)] transition-all duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* Scrollable Content */}
        <div
          ref={bodyScrollRef}
          className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 sm:py-5 space-y-4"
        >
          {showingCompletion ? (
            <div className="space-y-4 py-2">
              <div className="flex items-start gap-3">
                <CheckCircle2
                  className="w-8 h-8 text-[var(--status-paid-text)] shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="space-y-1.5">
                  <h3 className="text-xl sm:text-2xl font-bold">
                    {completion.title}
                  </h3>
                  <p className="text-base sm:text-lg text-[var(--text-secondary)] leading-relaxed">
                    {completion.summary}
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-[var(--status-paid-border)] bg-[var(--status-paid-bg)] text-[var(--status-paid-text)] p-4 space-y-2">
                <div className="flex items-start gap-2.5">
                  <BookOpen className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
                  <p className="text-base font-bold leading-relaxed">
                    {completion.detailedGuideLocationNote}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onOpenDetailedGuide}
                className="w-full min-h-[52px] px-4 rounded-xl border border-[var(--accent-primary)] bg-[var(--bg-subtle)] text-[var(--accent-primary)] font-bold text-base flex items-center justify-center gap-2"
              >
                <BookOpen className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span>{t(lang, 'quickGuideOpenDetailedCta')}</span>
              </button>
            </div>
          ) : (
            <>
              <div className="space-y-1.5">
                <h3 className="text-xl sm:text-2xl font-bold leading-snug">
                  {activeStep.title}
                </h3>
                <p className="text-sm sm:text-base font-semibold text-[var(--accent-primary)] flex items-start gap-1.5">
                  <MapPin className="w-4 h-4 shrink-0 mt-1" aria-hidden="true" />
                  <span>
                    {t(lang, 'quickGuideWhereLabel')}: {activeStep.whereToFind}
                  </span>
                </p>
              </div>

              <TutorialPreviewDiagram
                diagramId={activeStep.diagramId}
                lang={lang}
                banglaNumerals={banglaNumerals}
              />

              <p className="text-base sm:text-lg text-[var(--text-primary)] leading-relaxed">
                {activeStep.summary}
              </p>

              <ul className="space-y-2 text-sm sm:text-base text-[var(--text-secondary)] list-disc pl-5">
                {activeStep.highlights.map((item, idx) => (
                  <li key={idx} className="leading-relaxed">
                    {item}
                  </li>
                ))}
              </ul>

              <p className="sm:hidden text-xs text-[var(--text-secondary)]">
                {t(lang, 'quickGuideSwipeHint')}
              </p>
            </>
          )}
        </div>

        {/* Pinned Footer Navigation */}
        <div className="px-4 sm:px-6 py-3 sm:py-4 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] rounded-b-2xl flex items-center justify-between gap-2.5 shrink-0">
          <button
            type="button"
            disabled={!showingCompletion && safeStep === 0}
            onClick={handlePrevious}
            className="min-h-[52px] px-4 sm:px-5 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] text-[var(--text-primary)] font-bold text-base flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{t(lang, 'quickGuidePrevious')}</span>
          </button>

          <div className="flex items-center gap-2">
            {!showingCompletion && (
              <button
                type="button"
                onClick={onSkip}
                className="hidden sm:inline-flex min-h-[52px] px-4 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] text-[var(--text-secondary)] font-bold text-base items-center whitespace-nowrap shrink-0"
              >
                {t(lang, 'quickGuideSkip')}
              </button>
            )}

            <button
              type="button"
              onClick={handleNext}
              className="min-h-[52px] px-5 sm:px-6 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] font-bold text-base sm:text-lg flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <span>
                {showingCompletion
                  ? t(lang, 'quickGuideFinish')
                  : t(lang, 'quickGuideNext')}
              </span>
              {!showingCompletion && (
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
