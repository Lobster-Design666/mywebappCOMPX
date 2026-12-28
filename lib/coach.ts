import type { Analysis, StrokeType } from "./types";

/** How many earlier sessions the coach sees as a score history. */
const HISTORY_LENGTH = 8;

/** One past session, reduced to what the coach needs to talk about progress. */
export interface HistoryPoint {
  createdAt: string;
  strokeType?: StrokeType;
  overall: number;
  demo: boolean;
  /** The report being discussed. */
  open: boolean;
}

/** Everything the chat route is sent about the player's footage. */
export interface CoachContext {
  /** The report being discussed, without images (they'd only bloat each request). */
  analysis: Analysis | null;
  /** True when that report isn't the player's most recent one. */
  olderReport: boolean;
  /** The most recent sessions, oldest first, with the open report marked. */
  history: HistoryPoint[];
}

const newestFirst = (analyses: Analysis[]) =>
  [...analyses].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

/** The report the coach should talk about: the one asked for, else the latest. */
export function focusReport(analyses: Analysis[], reportId: string | null): Analysis | null {
  const sorted = newestFirst(analyses);
  return sorted.find((a) => a.id === reportId) ?? sorted[0] ?? null;
}

export function coachContext(analyses: Analysis[], focus: Analysis | null): CoachContext {
  if (!focus) return { analysis: null, olderReport: false, history: [] };
  const sorted = newestFirst(analyses);

  const recent = sorted.slice(0, HISTORY_LENGTH);
  // Keep the open report in the history even when it's older than the recent window.
  if (!recent.some((a) => a.id === focus.id)) recent[recent.length - 1] = focus;

  const history = recent.reverse().map((a) => ({
    createdAt: a.createdAt,
    strokeType: a.strokeType,
    overall: a.overall,
    demo: a.source === "demo",
    open: a.id === focus.id,
  }));

  return {
    analysis: {
      ...focus,
      thumbnail: null,
      phases: focus.phases?.map((phase) => ({ ...phase, frame: undefined })),
    },
    olderReport: sorted[0]?.id !== focus.id,
    history,
  };
}
