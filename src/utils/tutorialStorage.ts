export const TUTORIAL_STORAGE_KEY = 'amar_bari_tutorials_v1';
export const TUTORIAL_SCHEMA_VERSION = 1;

export const QUICK_GUIDE_TOTAL_STEPS = 6;
export const DETAILED_GUIDE_TOTAL_CHAPTERS = 11;

export type QuickGuideStatus =
  | 'not_started'
  | 'in_progress'
  | 'completed'
  | 'skipped';

export interface QuickGuideState {
  status: QuickGuideStatus;
  currentStep: number;
  showingCompletion: boolean;
  updatedAt: string;
}

export interface DetailedGuideState {
  currentChapter: number;
  updatedAt: string;
}

export interface TutorialPreferencesState {
  schemaVersion: number;
  quickGuide: QuickGuideState;
  detailedGuide: DetailedGuideState;
}

export interface TutorialStorageAdapter {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

function getDefaultStorage(): TutorialStorageAdapter | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Restricted storage access (e.g. private mode or SSR)
  }
  return null;
}

export function clampQuickStep(step: unknown): number {
  const num = typeof step === 'number' ? Math.round(step) : Number(step);
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.min(QUICK_GUIDE_TOTAL_STEPS - 1, num));
}

export function clampDetailedChapter(chapter: unknown): number {
  const num =
    typeof chapter === 'number' ? Math.round(chapter) : Number(chapter);
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.min(DETAILED_GUIDE_TOTAL_CHAPTERS - 1, num));
}

export function createDefaultTutorialPreferences(
  nowIso: string = new Date().toISOString()
): TutorialPreferencesState {
  return {
    schemaVersion: TUTORIAL_SCHEMA_VERSION,
    quickGuide: {
      status: 'not_started',
      currentStep: 0,
      showingCompletion: false,
      updatedAt: nowIso,
    },
    detailedGuide: {
      currentChapter: 0,
      updatedAt: nowIso,
    },
  };
}

function isValidQuickStatus(value: unknown): value is QuickGuideStatus {
  return (
    value === 'not_started' ||
    value === 'in_progress' ||
    value === 'completed' ||
    value === 'skipped'
  );
}

export function parseTutorialPreferences(
  raw: string | null | undefined
): TutorialPreferencesState {
  const fallback = createDefaultTutorialPreferences();
  if (!raw || typeof raw !== 'string') return fallback;

  try {
    const parsed = JSON.parse(raw) as Partial<TutorialPreferencesState> | null;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      parsed.schemaVersion !== TUTORIAL_SCHEMA_VERSION
    ) {
      return fallback;
    }

    const q = parsed.quickGuide as Partial<QuickGuideState> | undefined;
    const d = parsed.detailedGuide as Partial<DetailedGuideState> | undefined;

    const status: QuickGuideStatus = isValidQuickStatus(q?.status)
      ? q.status
      : 'not_started';
    const currentStep = clampQuickStep(q?.currentStep ?? 0);
    const showingCompletion =
      status === 'in_progress' && Boolean(q?.showingCompletion);

    return {
      schemaVersion: TUTORIAL_SCHEMA_VERSION,
      quickGuide: {
        status,
        currentStep: status === 'completed' || status === 'skipped' ? 0 : currentStep,
        showingCompletion,
        updatedAt:
          typeof q?.updatedAt === 'string' && q.updatedAt
            ? q.updatedAt
            : fallback.quickGuide.updatedAt,
      },
      detailedGuide: {
        currentChapter: clampDetailedChapter(d?.currentChapter ?? 0),
        updatedAt:
          typeof d?.updatedAt === 'string' && d.updatedAt
            ? d.updatedAt
            : fallback.detailedGuide.updatedAt,
      },
    };
  } catch {
    return fallback;
  }
}

export function loadTutorialPreferences(
  storage: TutorialStorageAdapter | null = getDefaultStorage()
): TutorialPreferencesState {
  if (!storage) return createDefaultTutorialPreferences();
  try {
    return parseTutorialPreferences(storage.getItem(TUTORIAL_STORAGE_KEY));
  } catch {
    return createDefaultTutorialPreferences();
  }
}

export function saveTutorialPreferences(
  state: TutorialPreferencesState,
  storage: TutorialStorageAdapter | null = getDefaultStorage()
): TutorialPreferencesState {
  const normalized: TutorialPreferencesState = {
    schemaVersion: TUTORIAL_SCHEMA_VERSION,
    quickGuide: {
      status: isValidQuickStatus(state.quickGuide.status)
        ? state.quickGuide.status
        : 'not_started',
      currentStep:
        state.quickGuide.status === 'completed' ||
        state.quickGuide.status === 'skipped'
          ? 0
          : clampQuickStep(state.quickGuide.currentStep),
      showingCompletion:
        state.quickGuide.status === 'in_progress' &&
        Boolean(state.quickGuide.showingCompletion),
      updatedAt: state.quickGuide.updatedAt || new Date().toISOString(),
    },
    detailedGuide: {
      currentChapter: clampDetailedChapter(state.detailedGuide.currentChapter),
      updatedAt: state.detailedGuide.updatedAt || new Date().toISOString(),
    },
  };

  if (storage) {
    try {
      storage.setItem(TUTORIAL_STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // Ignore quota/storage errors so UI preferences never crash the app
    }
  }
  return normalized;
}

export function shouldAutoLaunchQuickGuide(
  state: TutorialPreferencesState
): boolean {
  return (
    state.quickGuide.status === 'not_started' ||
    state.quickGuide.status === 'in_progress'
  );
}

export function markQuickGuideStep(
  state: TutorialPreferencesState,
  step: number,
  showingCompletion = false,
  nowIso: string = new Date().toISOString()
): TutorialPreferencesState {
  return {
    ...state,
    quickGuide: {
      status: 'in_progress',
      currentStep: clampQuickStep(step),
      showingCompletion: Boolean(showingCompletion),
      updatedAt: nowIso,
    },
  };
}

export function markQuickGuideSkipped(
  state: TutorialPreferencesState,
  nowIso: string = new Date().toISOString()
): TutorialPreferencesState {
  return {
    ...state,
    quickGuide: {
      status: 'skipped',
      currentStep: 0,
      showingCompletion: false,
      updatedAt: nowIso,
    },
  };
}

export function markQuickGuideCompleted(
  state: TutorialPreferencesState,
  nowIso: string = new Date().toISOString()
): TutorialPreferencesState {
  return {
    ...state,
    quickGuide: {
      status: 'completed',
      currentStep: 0,
      showingCompletion: false,
      updatedAt: nowIso,
    },
  };
}

export function restartQuickGuideState(
  state: TutorialPreferencesState,
  nowIso: string = new Date().toISOString()
): TutorialPreferencesState {
  return {
    ...state,
    quickGuide: {
      status: 'in_progress',
      currentStep: 0,
      showingCompletion: false,
      updatedAt: nowIso,
    },
  };
}

export function setDetailedGuideChapterState(
  state: TutorialPreferencesState,
  chapterIndex: number,
  nowIso: string = new Date().toISOString()
): TutorialPreferencesState {
  return {
    ...state,
    detailedGuide: {
      currentChapter: clampDetailedChapter(chapterIndex),
      updatedAt: nowIso,
    },
  };
}

export function restartDetailedGuideState(
  state: TutorialPreferencesState,
  nowIso: string = new Date().toISOString()
): TutorialPreferencesState {
  return setDetailedGuideChapterState(state, 0, nowIso);
}
