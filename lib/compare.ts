import type { Analysis, PhaseKey, PhaseNote, StrokeKey } from "./types";
import { PHASES } from "./types";

const RATING_RANK: Record<PhaseNote["rating"], number> = { "work-on": 0, solid: 1, strong: 2 };

export interface StrokeChange {
  key: StrokeKey;
  label: string;
  /** null when the stroke wasn't in that clip (scored 0). */
  before: number | null;
  after: number | null;
  delta: number | null;
}

export interface PhaseChange {
  key: PhaseKey;
  label: string;
  before: PhaseNote | null;
  after: PhaseNote | null;
  /** +1 better rating, -1 worse, 0 same, null if either side is missing. */
  direction: 1 | 0 | -1 | null;
}

export interface Comparison {
  overallDelta: number;
  daysApart: number;
  sameStroke: boolean;
  anyDemo: boolean;
  strokes: StrokeChange[];
  phases: PhaseChange[];
  headline: string;
}

/**
 * The pair the compare page opens on: the chosen (or latest) report as
 * "after", and the most recent earlier report of the same stroke as "before",
 * falling back to simply the previous report.
 */
export function defaultPair(
  analyses: Analysis[],
  afterId?: string | null,
): { before: Analysis; after: Analysis } | null {
  if (analyses.length < 2) return null;
  const sorted = [...analyses].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const after = sorted.find((a) => a.id === afterId) ?? sorted[0];
  const earlier = sorted.filter((a) => a.createdAt < after.createdAt && a.id !== after.id);
  const before =
    earlier.find((a) => a.strokeType && a.strokeType === after.strokeType) ??
    earlier[0] ??
    sorted.find((a) => a.id !== after.id);
  return before ? { before, after } : null;
}

const shown = (score: number | undefined) => (score && score > 0 ? score : null);

export function compareReports(before: Analysis, after: Analysis): Comparison {
  const strokes: StrokeChange[] = after.strokes.map((s) => {
    const prev = before.strokes.find((p) => p.key === s.key);
    const b = shown(prev?.score);
    const a = shown(s.score);
    return { key: s.key, label: s.label, before: b, after: a, delta: a !== null && b !== null ? a - b : null };
  });

  const phases: PhaseChange[] = PHASES.map(({ key, label }) => {
    const b = before.phases?.find((p) => p.key === key) ?? null;
    const a = after.phases?.find((p) => p.key === key) ?? null;
    const direction =
      a && b ? (Math.sign(RATING_RANK[a.rating] - RATING_RANK[b.rating]) as 1 | 0 | -1) : null;
    return { key, label, before: b, after: a, direction };
  });

  const overallDelta = after.overall - before.overall;
  const daysApart = Math.max(
    0,
    Math.round((new Date(after.createdAt).getTime() - new Date(before.createdAt).getTime()) / 86_400_000),
  );

  return {
    overallDelta,
    daysApart,
    sameStroke: !!before.strokeType && before.strokeType === after.strokeType,
    anyDemo: before.source === "demo" || after.source === "demo",
    strokes,
    phases,
    headline: headline(overallDelta, daysApart, strokes, phases),
  };
}

function headline(
  overallDelta: number,
  daysApart: number,
  strokes: StrokeChange[],
  phases: PhaseChange[],
): string {
  const span = daysApart === 0 ? "on the same day" : `in ${daysApart} day${daysApart === 1 ? "" : "s"}`;
  const overall =
    overallDelta > 0
      ? `Overall up ${overallDelta} point${overallDelta === 1 ? "" : "s"} ${span}.`
      : overallDelta < 0
        ? `Overall down ${-overallDelta} point${overallDelta === -1 ? "" : "s"} ${span}.`
        : `Overall score unchanged ${span}.`;

  const ranked = strokes.filter((s) => s.delta !== null).sort((a, b) => b.delta! - a.delta!);
  const best = ranked[0];
  const worst = ranked[ranked.length - 1];
  const raised = phases.find((p) => p.direction === 1);

  const parts = [overall];
  if (best && best.delta! > 0) parts.push(`Biggest gain: ${best.label.toLowerCase()} (+${best.delta}).`);
  else if (raised) parts.push(`${raised.label} moved up a rating.`);
  if (worst && worst !== best && worst.delta! < 0) {
    parts.push(`Watch your ${worst.label.toLowerCase()} (${worst.delta}).`);
  }
  return parts.join(" ");
}
