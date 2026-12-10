import { describe, expect, test } from 'bun:test';
import {
  DETAILED_GUIDE_CHAPTERS,
  QUICK_GUIDE_COMPLETION,
  QUICK_GUIDE_STEPS,
} from '../src/data/tutorialContent';
import { STRINGS } from '../src/i18n/translations';
import {
  TUTORIAL_SCHEMA_VERSION,
  TUTORIAL_STORAGE_KEY,
  clampDetailedChapter,
  clampQuickStep,
  createDefaultTutorialPreferences,
  loadTutorialPreferences,
  markQuickGuideCompleted,
  markQuickGuideSkipped,
  markQuickGuideStep,
  parseTutorialPreferences,
  restartDetailedGuideState,
  restartQuickGuideState,
  saveTutorialPreferences,
  setDetailedGuideChapterState,
  shouldAutoLaunchQuickGuide,
  type TutorialStorageAdapter,
} from '../src/utils/tutorialStorage';

function createMemoryStorage(): TutorialStorageAdapter & {
  store: Map<string, string>;
} {
  const store = new Map<string, string>();
  return {
    store,
    getItem(key: string) {
      return store.has(key) ? (store.get(key) ?? null) : null;
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe('Amar Bari Tutorial Storage & Bilingual Content', () => {
  test('1. Fresh storage returns default state and auto-launches Quick Startup Guide', () => {
    const storage = createMemoryStorage();
    const prefs = loadTutorialPreferences(storage);

    expect(prefs.schemaVersion).toBe(TUTORIAL_SCHEMA_VERSION);
    expect(prefs.quickGuide.status).toBe('not_started');
    expect(prefs.quickGuide.currentStep).toBe(0);
    expect(prefs.quickGuide.showingCompletion).toBe(false);
    expect(prefs.detailedGuide.currentChapter).toBe(0);
    expect(shouldAutoLaunchQuickGuide(prefs)).toBe(true);
  });

  test('2. Interruption/reload midway resumes at exact step and never marks skipped', () => {
    const storage = createMemoryStorage();
    const initial = loadTutorialPreferences(storage);

    const atStep4 = markQuickGuideStep(initial, 3, false, '2026-12-10T01:00:00.000Z');
    saveTutorialPreferences(atStep4, storage);

    const reloaded = loadTutorialPreferences(storage);
    expect(reloaded.quickGuide.status).toBe('in_progress');
    expect(reloaded.quickGuide.currentStep).toBe(3);
    expect(reloaded.quickGuide.showingCompletion).toBe(false);
    expect(shouldAutoLaunchQuickGuide(reloaded)).toBe(true);

    // Reloading while on the completion screen before clicking Finish resumes on completion screen
    const onCompletion = markQuickGuideStep(
      reloaded,
      5,
      true,
      '2026-12-10T01:05:00.000Z'
    );
    saveTutorialPreferences(onCompletion, storage);

    const reloadedCompletion = loadTutorialPreferences(storage);
    expect(reloadedCompletion.quickGuide.status).toBe('in_progress');
    expect(reloadedCompletion.quickGuide.currentStep).toBe(5);
    expect(reloadedCompletion.quickGuide.showingCompletion).toBe(true);
    expect(shouldAutoLaunchQuickGuide(reloadedCompletion)).toBe(true);
  });

  test('3. Explicit Skip and Finish stop automatic launch on future opens', () => {
    const storage = createMemoryStorage();
    const base = createDefaultTutorialPreferences('2026-12-10T00:00:00.000Z');

    const skipped = markQuickGuideSkipped(
      markQuickGuideStep(base, 2),
      '2026-12-10T00:02:00.000Z'
    );
    saveTutorialPreferences(skipped, storage);

    const reloadedAfterSkip = loadTutorialPreferences(storage);
    expect(reloadedAfterSkip.quickGuide.status).toBe('skipped');
    expect(reloadedAfterSkip.quickGuide.currentStep).toBe(0);
    expect(reloadedAfterSkip.quickGuide.showingCompletion).toBe(false);
    expect(shouldAutoLaunchQuickGuide(reloadedAfterSkip)).toBe(false);

    const completed = markQuickGuideCompleted(
      markQuickGuideStep(base, 5, true),
      '2026-12-10T00:05:00.000Z'
    );
    saveTutorialPreferences(completed, storage);

    const reloadedAfterComplete = loadTutorialPreferences(storage);
    expect(reloadedAfterComplete.quickGuide.status).toBe('completed');
    expect(reloadedAfterComplete.quickGuide.currentStep).toBe(0);
    expect(reloadedAfterComplete.quickGuide.showingCompletion).toBe(false);
    expect(shouldAutoLaunchQuickGuide(reloadedAfterComplete)).toBe(false);
  });

  test('4. Quick Startup Guide and Detailed User Guide remain completely independent', () => {
    const storage = createMemoryStorage();
    let prefs = createDefaultTutorialPreferences('2026-12-10T00:00:00.000Z');

    prefs = markQuickGuideCompleted(prefs, '2026-12-10T00:10:00.000Z');
    prefs = setDetailedGuideChapterState(prefs, 6, '2026-12-10T00:12:00.000Z');
    saveTutorialPreferences(prefs, storage);

    // Restarting Detailed Guide keeps Quick Guide completed
    prefs = restartDetailedGuideState(loadTutorialPreferences(storage));
    saveTutorialPreferences(prefs, storage);
    expect(loadTutorialPreferences(storage).quickGuide.status).toBe('completed');
    expect(loadTutorialPreferences(storage).detailedGuide.currentChapter).toBe(0);

    // Navigating Detailed Guide to Chapter 9 then restarting Quick Guide keeps Chapter 9
    prefs = setDetailedGuideChapterState(prefs, 8);
    prefs = restartQuickGuideState(prefs);
    saveTutorialPreferences(prefs, storage);

    const finalState = loadTutorialPreferences(storage);
    expect(finalState.quickGuide.status).toBe('in_progress');
    expect(finalState.quickGuide.currentStep).toBe(0);
    expect(finalState.detailedGuide.currentChapter).toBe(8);
  });

  test('5. Clamping, malformed storage recovery, and quota-safe saving', () => {
    expect(clampQuickStep(-10)).toBe(0);
    expect(clampQuickStep(99)).toBe(5);
    expect(clampQuickStep(Number.NaN)).toBe(0);
    expect(clampDetailedChapter(-3)).toBe(0);
    expect(clampDetailedChapter(42)).toBe(10);
    expect(clampDetailedChapter('invalid')).toBe(0);

    // Corrupted JSON or incompatible schemaVersion falls back cleanly
    expect(parseTutorialPreferences('{bad-json').quickGuide.status).toBe('not_started');
    expect(
      parseTutorialPreferences(
        JSON.stringify({ schemaVersion: 999, quickGuide: { status: 'skipped' } })
      ).quickGuide.status
    ).toBe('not_started');

    // Out-of-bounds values inside stored JSON get clamped safely
    const outOfBounds = parseTutorialPreferences(
      JSON.stringify({
        schemaVersion: TUTORIAL_SCHEMA_VERSION,
        quickGuide: { status: 'in_progress', currentStep: 99, showingCompletion: true },
        detailedGuide: { currentChapter: 999 },
      })
    );
    expect(outOfBounds.quickGuide.currentStep).toBe(5);
    expect(outOfBounds.quickGuide.showingCompletion).toBe(true);
    expect(outOfBounds.detailedGuide.currentChapter).toBe(10);

    // Throwing storage adapter never crashes save or load
    const throwingStorage: TutorialStorageAdapter = {
      getItem() {
        throw new Error('storage blocked');
      },
      setItem() {
        throw new Error('QuotaExceededError');
      },
    };
    expect(loadTutorialPreferences(throwingStorage).quickGuide.status).toBe('not_started');
    const saved = saveTutorialPreferences(outOfBounds, throwingStorage);
    expect(saved.quickGuide.currentStep).toBe(5);
    expect(TUTORIAL_STORAGE_KEY).toBe('amar_bari_tutorials_v1');
  });

  test('6. Bilingual Quick Startup Guide and Detailed User Guide content integrity', () => {
    expect(QUICK_GUIDE_STEPS.en).toHaveLength(6);
    expect(QUICK_GUIDE_STEPS.bn).toHaveLength(6);

    QUICK_GUIDE_STEPS.en.forEach((enStep, idx) => {
      const bnStep = QUICK_GUIDE_STEPS.bn[idx];
      expect(bnStep.id).toBe(enStep.id);
      expect(bnStep.diagramId).toBe(enStep.diagramId);
      expect(enStep.title.trim().length).toBeGreaterThan(0);
      expect(bnStep.title.trim().length).toBeGreaterThan(0);
      expect(enStep.whereToFind.trim().length).toBeGreaterThan(0);
      expect(bnStep.whereToFind.trim().length).toBeGreaterThan(0);
      expect(enStep.highlights.length).toBeGreaterThan(0);
      expect(bnStep.highlights.length).toBeGreaterThan(0);
    });

    // Completion screen informs user where to find the Detailed User Guide later
    expect(QUICK_GUIDE_COMPLETION.en.detailedGuideLocationNote).toContain('Settings');
    expect(QUICK_GUIDE_COMPLETION.en.detailedGuideLocationNote).toContain(
      'Detailed User Guide'
    );
    expect(QUICK_GUIDE_COMPLETION.bn.detailedGuideLocationNote).toContain('সেটিংস');

    expect(DETAILED_GUIDE_CHAPTERS.en).toHaveLength(11);
    expect(DETAILED_GUIDE_CHAPTERS.bn).toHaveLength(11);

    DETAILED_GUIDE_CHAPTERS.en.forEach((enChapter, idx) => {
      const bnChapter = DETAILED_GUIDE_CHAPTERS.bn[idx];
      expect(bnChapter.id).toBe(enChapter.id);
      expect(bnChapter.diagramId).toBe(enChapter.diagramId);
      expect(enChapter.callouts.length).toBeGreaterThan(0);
      expect(bnChapter.callouts.length).toBe(enChapter.callouts.length);
      expect(enChapter.subsections.length).toBeGreaterThan(0);
      expect(bnChapter.subsections.length).toBe(enChapter.subsections.length);
      enChapter.subsections.forEach((sub, sIdx) => {
        expect(sub.steps.length).toBeGreaterThan(0);
        expect(bnChapter.subsections[sIdx].steps.length).toBeGreaterThan(0);
      });
    });
  });

  test('7. Translation key parity between English and Bangla dictionaries', () => {
    const enKeys = Object.keys(STRINGS.en).sort();
    const bnKeys = Object.keys(STRINGS.bn).sort();
    expect(bnKeys).toEqual(enKeys);
  });
});
