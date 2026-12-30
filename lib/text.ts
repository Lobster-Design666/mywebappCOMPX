import type { Analysis } from "./types";

/**
 * Swaps em dashes in prose for a comma, which reads more naturally on a phone.
 * A dash between numbers (a range like 60—70) is left alone.
 */
export function noDashes(text: string): string {
  return text
    .replace(/(\S?)\s*—\s*(\S?)/g, (match, before: string, after: string) => {
      if (/\d/.test(before) && /\d/.test(after)) return match;
      if (!after) return before; // trailing dash
      if (!before) return after; // leading dash
      if (/[.,;:!?]/.test(before)) return `${before} ${after}`;
      return `${before}, ${after}`;
    })
    .replace(/,\s*([.,;:!?])/g, "$1");
}

/** Applies `noDashes` to every piece of written feedback in a report. */
export function tidyAnalysisText<T extends Pick<Analysis, "summary" | "strengths" | "improvements" | "drills" | "strokes"> & Partial<Pick<Analysis, "phases" | "proComparisons">>>(a: T): T {
  return {
    ...a,
    summary: noDashes(a.summary),
    strengths: a.strengths.map(noDashes),
    improvements: a.improvements.map(noDashes),
    drills: a.drills.map((d) => ({ ...d, name: noDashes(d.name), focus: noDashes(d.focus) })),
    strokes: a.strokes.map((s) => ({ ...s, note: noDashes(s.note) })),
    phases: a.phases?.map((p) => ({ ...p, observation: noDashes(p.observation), fix: noDashes(p.fix) })),
    proComparisons: a.proComparisons?.map((p) => ({ ...p, difference: noDashes(p.difference) })),
  };
}
