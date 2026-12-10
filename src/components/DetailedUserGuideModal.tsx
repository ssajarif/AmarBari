import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ChevronDown,
  ChevronUp,
  List,
  RotateCcw,
  X,
} from 'lucide-react';
import { DETAILED_GUIDE_CHAPTERS } from '../data/tutorialContent';
import { formatNumber, t } from '../i18n/translations';
import type { Language } from '../types/ledger';
import {
  DETAILED_GUIDE_TOTAL_CHAPTERS,
  clampDetailedChapter,
} from '../utils/tutorialStorage';
import { TutorialPreviewDiagram } from './TutorialPreviewDiagrams';

interface DetailedUserGuideModalProps {
  open: boolean;
  lang: Language;
  banglaNumerals: boolean;
  currentChapter: number;
  onSelectChapter: (chapterIndex: number) => void;
  onRestartGuide: () => void;
  onClose: () => void;
}

export const DetailedUserGuideModal: React.FC<DetailedUserGuideModalProps> = ({
  open,
  lang,
  banglaNumerals,
  currentChapter,
  onSelectChapter,
  onRestartGuide,
  onClose,
}) => {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const readerScrollRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const [mobileTocOpen, setMobileTocOpen] = useState(false);

  const chapters = DETAILED_GUIDE_CHAPTERS[lang];
  const safeChapter = clampDetailedChapter(currentChapter);
  const activeChapter = chapters[safeChapter];

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    setMobileTocOpen(false);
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
    readerScrollRef.current?.scrollTo({ top: 0 });
  }, [open, safeChapter]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowLeft' && safeChapter > 0) {
        e.preventDefault();
        onSelectChapter(safeChapter - 1);
      } else if (
        e.key === 'ArrowRight' &&
        safeChapter < DETAILED_GUIDE_TOTAL_CHAPTERS - 1
      ) {
        e.preventDefault();
        onSelectChapter(safeChapter + 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, safeChapter, onSelectChapter, onClose]);

  if (!open) return null;

  const chapterProgressText = t(lang, 'detailedGuideChapterOf')
    .replace('{chapter}', formatNumber(safeChapter + 1, banglaNumerals))
    .replace(
      '{total}',
      formatNumber(DETAILED_GUIDE_TOTAL_CHAPTERS, banglaNumerals)
    );

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="detailed-guide-title"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="w-full sm:max-w-5xl h-[94dvh] sm:h-[88vh] flex flex-col rounded-t-3xl sm:rounded-2xl border-2 border-[var(--border-subtle)] hc-border bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-2xl outline-none"
      >
        {/* Pinned Header */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
              <BookOpen className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="detailed-guide-title"
                className="text-lg sm:text-2xl font-bold truncate"
              >
                {t(lang, 'detailedGuideTitle')}
              </h2>
              <p className="text-xs sm:text-sm font-semibold text-[var(--text-secondary)] tabular-nums truncate">
                {chapterProgressText} · {t(lang, 'detailedGuideSubtitle')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                onRestartGuide();
                setMobileTocOpen(false);
              }}
              className="min-h-[48px] px-3 sm:px-4 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] text-[var(--text-primary)] font-bold text-sm sm:text-base flex items-center gap-1.5 whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">
                {t(lang, 'detailedGuideRestart')}
              </span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label={t(lang, 'close')}
              className="min-h-[48px] px-3.5 sm:px-4 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] text-[var(--text-primary)] font-bold text-sm sm:text-base flex items-center gap-1.5 whitespace-nowrap"
            >
              <X className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{t(lang, 'close')}</span>
            </button>
          </div>
        </div>

        {/* Mobile Collapsible Table of Contents */}
        <div className="md:hidden border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-4 py-2.5 shrink-0">
          <button
            type="button"
            aria-expanded={mobileTocOpen}
            onClick={() => setMobileTocOpen((v) => !v)}
            className="w-full min-h-[48px] px-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-bold text-sm flex items-center justify-between gap-2"
          >
            <span className="flex items-center gap-2 min-w-0 truncate">
              <List className="w-4 h-4 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
              <span className="truncate">
                {mobileTocOpen
                  ? t(lang, 'detailedGuideHideToc')
                  : `${t(lang, 'detailedGuideShowToc')} · ${activeChapter.shortTitle}`}
              </span>
            </span>
            {mobileTocOpen ? (
              <ChevronUp className="w-4 h-4 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
          </button>

          {mobileTocOpen && (
            <nav
              aria-label={t(lang, 'detailedGuideTocTitle')}
              className="mt-2 max-h-56 overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 space-y-1"
            >
              {chapters.map((ch, idx) => {
                const selected = idx === safeChapter;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    aria-current={selected ? 'page' : undefined}
                    onClick={() => {
                      onSelectChapter(idx);
                      setMobileTocOpen(false);
                    }}
                    className={`w-full min-h-[44px] px-3 py-2 rounded-lg text-left text-sm font-bold transition-colors ${
                      selected
                        ? 'bg-[var(--accent-primary)] text-[var(--accent-text)]'
                        : 'text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    {ch.title}
                  </button>
                );
              })}
            </nav>
          )}
        </div>

        {/* Main Desktop Split Body (TOC Sidebar + Chapter Reader) */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row">
          <aside className="hidden md:flex md:w-72 shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-subtle)] overflow-y-auto p-3">
            <p className="px-2.5 pb-2 text-xs font-bold text-[var(--text-secondary)]">
              {t(lang, 'detailedGuideTocTitle')}
            </p>
            <nav
              aria-label={t(lang, 'detailedGuideTocTitle')}
              className="space-y-1"
            >
              {chapters.map((ch, idx) => {
                const selected = idx === safeChapter;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    aria-current={selected ? 'page' : undefined}
                    onClick={() => onSelectChapter(idx)}
                    className={`w-full min-h-[44px] px-3 py-2 rounded-xl text-left text-sm font-bold leading-snug transition-colors ${
                      selected
                        ? 'bg-[var(--accent-primary)] text-[var(--accent-text)]'
                        : 'text-[var(--text-primary)] hover:bg-[var(--bg-surface)]'
                    }`}
                  >
                    {ch.title}
                  </button>
                );
              })}
            </nav>
          </aside>

          {/* Scrollable Chapter Content */}
          <div
            ref={readerScrollRef}
            className="flex-1 min-w-0 overflow-y-auto px-4 sm:px-7 py-5 space-y-6"
          >
            <div className="space-y-2">
              <h3 className="text-xl sm:text-2xl font-bold leading-snug">
                {activeChapter.title}
              </h3>
              <p className="text-base sm:text-lg text-[var(--text-secondary)] leading-relaxed">
                {activeChapter.overview}
              </p>
            </div>

            {/* Interactive UI Preview + Numbered Callouts */}
            <section className="space-y-3">
              <h4 className="text-sm font-bold text-[var(--text-secondary)]">
                {t(lang, 'detailedGuidePreviewLabel')}
              </h4>

              <TutorialPreviewDiagram
                diagramId={activeChapter.diagramId}
                lang={lang}
                banglaNumerals={banglaNumerals}
              />

              <ul className="space-y-1.5 text-sm sm:text-base text-[var(--text-secondary)]">
                {activeChapter.callouts.map((callout, idx) => (
                  <li key={idx} className="leading-relaxed">
                    {callout}
                  </li>
                ))}
              </ul>
            </section>

            {/* Subsections & Step-by-Step Instructions */}
            <div className="space-y-5 pt-2 border-t border-[var(--border-subtle)]">
              <p className="text-sm font-bold text-[var(--text-secondary)]">
                {t(lang, 'detailedGuideStepsLabel')}
              </p>
              {activeChapter.subsections.map((sub, sIdx) => (
                <section key={sIdx} className="space-y-2">
                  <h4 className="text-lg sm:text-xl font-bold text-[var(--accent-primary)]">
                    {sub.title}
                  </h4>
                  <p className="text-base text-[var(--text-primary)] leading-relaxed">
                    {sub.body}
                  </p>
                  <ol className="space-y-1.5 text-base text-[var(--text-secondary)] list-decimal pl-5">
                    {sub.steps.map((stepText, stepIdx) => (
                      <li key={stepIdx} className="leading-relaxed">
                        {stepText}
                      </li>
                    ))}
                  </ol>
                </section>
              ))}
            </div>
          </div>
        </div>

        {/* Pinned Footer Navigation */}
        <div className="px-4 sm:px-6 py-3 sm:py-4 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] rounded-b-2xl flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            disabled={safeChapter === 0}
            onClick={() => onSelectChapter(safeChapter - 1)}
            className="min-h-[52px] px-4 sm:px-5 rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-subtle)] text-[var(--text-primary)] font-bold text-base flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{t(lang, 'detailedGuidePrevious')}</span>
          </button>

          <span className="hidden sm:inline text-sm font-semibold text-[var(--text-secondary)] tabular-nums">
            {chapterProgressText}
          </span>

          <button
            type="button"
            disabled={safeChapter >= DETAILED_GUIDE_TOTAL_CHAPTERS - 1}
            onClick={() => onSelectChapter(safeChapter + 1)}
            className="min-h-[52px] px-5 sm:px-6 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-text)] font-bold text-base flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <span>{t(lang, 'detailedGuideNext')}</span>
            <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
};
