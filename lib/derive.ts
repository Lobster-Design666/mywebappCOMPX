import type { Analysis, StrokeKey } from "./types";
import { dayKey, startOfDay } from "./format";

export interface WeekBucket {
  label: string;
  start: Date;
  analyses: Analysis[];
}

/** Groups analyses into the last `count` calendar weeks, oldest first. */
export function weekBuckets(analyses: Analysis[], count = 6): WeekBucket[] {
  const today = startOfDay(new Date());
  const buckets: WeekBucket[] = [];

  for (let i = count - 1; i >= 0; i--) {
    const start = new Date(today);
    start.setDate(start.getDate() - i * 7 - 6);
    const end = new Date(start);
    end.setDate(end.getDate() + 7);

    buckets.push({
      label: i === 0 ? "This week" : `Wk ${count - i}`,
      start,
      analyses: analyses.filter((a) => {
        const at = new Date(a.createdAt);
        return at >= start && at < end;
      }),
    });
  }

  return buckets;
}

/**
 * A score of 0 means "this stroke wasn't in the clip", not "you scored zero" —
 * now that users pick a stroke type, most clips legitimately score only one.
 * Averaging those zeros in would drag every trend line down, so they're skipped.
 */
function averageOf(list: Analysis[], get: (a: Analysis) => number, fallback: number): number {
  const scored = list.map(get).filter((n) => n > 0);
  if (!scored.length) return fallback;
  return scored.reduce((sum, n) => sum + n, 0) / scored.length;
}

const strokeScore = (key: StrokeKey) => (a: Analysis) =>
  a.strokes.find((s) => s.key === key)?.score ?? 0;

/**
 * Builds three carry-forward series across the week buckets. Weeks with no
 * sessions repeat the previous value rather than dropping to zero, so the line
 * shows a plateau instead of a phantom crash.
 */
export function trendSeries(analyses: Analysis[], weeks = 6) {
  const buckets = weekBuckets(analyses, weeks);
  const seed = analyses.length
    ? {
        overall: averageOf(analyses, (a) => a.overall, 0),
        serve: averageOf(analyses, strokeScore("serve"), 0),
        footwork: averageOf(analyses, strokeScore("footwork"), 0),
      }
    : { overall: 0, serve: 0, footwork: 0 };

  const overall: number[] = [];
  const serve: number[] = [];
  const footwork: number[] = [];

  let lastOverall = seed.overall;
  let lastServe = seed.serve;
  let lastFootwork = seed.footwork;

  for (const bucket of buckets) {
    lastOverall = averageOf(bucket.analyses, (a) => a.overall, lastOverall);
    lastServe = averageOf(bucket.analyses, strokeScore("serve"), lastServe);
    lastFootwork = averageOf(bucket.analyses, strokeScore("footwork"), lastFootwork);
    overall.push(lastOverall);
    serve.push(lastServe);
    footwork.push(lastFootwork);
  }

  return { labels: buckets.map((b) => b.label), overall, serve, footwork };
}

/** One cell per day for the last `weeks` weeks, aligned so each column is Mon–Sun. */
export function heatmapCells(analyses: Analysis[], weeks = 18) {
  const counts = new Map<string, number>();
  for (const analysis of analyses) {
    const key = dayKey(analysis.createdAt);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  const today = startOfDay(new Date());
  const end = new Date(today);
  // Walk forward to the Sunday that closes the current week.
  const dow = (end.getDay() + 6) % 7; // 0 = Monday
  end.setDate(end.getDate() + (6 - dow));

  const start = new Date(end);
  start.setDate(start.getDate() - weeks * 7 + 1);

  const cells: { date: Date; count: number }[] = [];
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const date = new Date(d);
    cells.push({ date, count: counts.get(dayKey(date)) ?? 0 });
  }
  return cells;
}

export function strokeAverages(analyses: Analysis[]) {
  const keys: StrokeKey[] = ["forehand", "backhand", "serve", "footwork"];
  return keys.map((key) => {
    const scored = analyses
      .map((a) => a.strokes.find((s) => s.key === key))
      .filter((s): s is NonNullable<typeof s> => !!s && s.score > 0);
    return {
      key,
      label: scored[0]?.label ?? key,
      score: scored.length
        ? Math.round(scored.reduce((sum, s) => sum + s.score, 0) / scored.length)
        : 0,
      samples: scored.length,
    };
  });
}

export function buildSummaryDocument(analyses: Analysis[], playerName: string): string {
  const latest = analyses[0];
  const averages = strokeAverages(analyses);
  const lines: string[] = [
    `# CompX coach summary — ${playerName}`,
    "",
    `Generated ${new Date().toLocaleString()}`,
    `Sessions analysed: ${analyses.length}`,
    "",
    "## Averages across all sessions",
    "",
    ...averages.map(
      (a) =>
        `- ${a.label}: ${a.samples ? `${a.score}/100 (${a.samples} session${a.samples === 1 ? "" : "s"})` : "not seen in any clip"}`,
    ),
  ];

  if (latest) {
    lines.push(
      "",
      `## Most recent session — ${latest.fileName}`,
      "",
      `Overall: ${latest.overall}/100`,
      "",
      latest.summary,
      "",
      "### What's working",
      "",
      ...(latest.strengths.length ? latest.strengths.map((s) => `- ${s}`) : ["- Nothing flagged."]),
      "",
      "### What needs work",
      "",
      ...(latest.improvements.length
        ? latest.improvements.map((s, i) => `${i + 1}. ${s}`)
        : ["- Nothing flagged."]),
      "",
      "### Prescribed drills",
      "",
      ...(latest.drills.length
        ? latest.drills.map((d) => `- ${d.name} — ${d.duration} · ${d.focus}`)
        : ["- None."]),
    );

    if (latest.source === "demo") {
      lines.push(
        "",
        "> Note: this report was generated in demo mode. The figures are simulated, not read from footage.",
      );
    }
  }

  lines.push("", "---", "", "CompX gives technique feedback, not medical advice.");
  return lines.join("\n");
}
