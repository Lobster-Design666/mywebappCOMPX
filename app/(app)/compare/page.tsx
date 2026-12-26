"use client";

import { Suspense, useMemo } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { PageHeader } from "@/components/app-shell";
import { ButtonLink, Card, EmptyState, Notice, ScoreRing, SectionTitle } from "@/components/ui";
import { IconAlert, IconArrowRight, IconCompare, IconUpload } from "@/components/icons";
import { useStore } from "@/lib/storage";
import { compareReports, defaultPair, type PhaseChange } from "@/lib/compare";
import { relativeDay } from "@/lib/format";
import { STROKE_TYPES } from "@/lib/types";
import type { Analysis, PhaseNote } from "@/lib/types";

const RATING_LABEL: Record<PhaseNote["rating"], string> = {
  strong: "Strong",
  solid: "Solid",
  "work-on": "Work on",
};
const RATING_CHIP: Record<PhaseNote["rating"], string> = {
  strong: "bg-mint/15 text-mint border-mint/30",
  solid: "bg-lime/15 text-lime border-lime/30",
  "work-on": "bg-amber/15 text-amber border-amber/30",
};

const strokeLabel = (a: Analysis) => STROKE_TYPES.find((s) => s.id === a.strokeType)?.label ?? "Clip";
const reportLabel = (a: Analysis) =>
  `${relativeDay(a.createdAt)} · ${strokeLabel(a)} · ${a.overall} — ${a.fileName.slice(0, 28)}`;

/** Signed change with an arrow, so direction never depends on colour alone. */
function Delta({ value, size = "sm" }: { value: number | null; size?: "sm" | "lg" }) {
  if (value === null) return <span className="text-xs text-faint">—</span>;
  const tone = value > 0 ? "text-mint" : value < 0 ? "text-amber" : "text-muted";
  const text = value > 0 ? `▲ +${value}` : value < 0 ? `▼ ${value}` : "= 0";
  return (
    <span className={`font-semibold tabular-nums ${tone} ${size === "lg" ? "text-lg" : "text-sm"}`}>
      {text}
    </span>
  );
}

function ReportPicker({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: Analysis[];
  onChange: (id: string) => void;
}) {
  const id = `pick-${label.toLowerCase()}`;
  return (
    <div className="min-w-0 flex-1">
      <label htmlFor={id} className="mb-1.5 block text-xs font-medium text-muted">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-11 w-full rounded-xl border border-line bg-panel-2 px-3.5 text-sm text-text transition-colors focus:border-lime focus:outline-none"
      >
        {options.map((a) => (
          <option key={a.id} value={a.id}>
            {reportLabel(a)}
          </option>
        ))}
      </select>
    </div>
  );
}

function PhaseSide({ note, caption }: { note: PhaseNote | null; caption: string }) {
  if (!note) {
    return (
      <div className="grid min-h-24 place-items-center rounded-lg border border-dashed border-line text-xs text-faint">
        Not in this report
      </div>
    );
  }
  return (
    <div className="min-w-0 lg:flex lg:items-start lg:gap-3">
      {note.frame ? (
        <figure className="relative overflow-hidden rounded-lg border border-line bg-black lg:w-40 lg:shrink-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={note.frame} alt={`${caption}: ${note.label}`} className="aspect-video w-full object-contain" />
          <figcaption className="absolute top-1.5 left-1.5 rounded bg-ink/85 px-1.5 py-0.5 text-[10px] font-bold tracking-[0.08em] text-muted uppercase">
            {caption}
          </figcaption>
        </figure>
      ) : (
        <p className="text-[10px] font-bold tracking-[0.08em] text-faint uppercase">{caption}</p>
      )}
      <div className="min-w-0">
        <span
          className={`mt-2 inline-flex rounded-md border px-2 py-0.5 text-[10px] font-bold tracking-[0.08em] uppercase lg:mt-0 ${RATING_CHIP[note.rating]}`}
        >
          {RATING_LABEL[note.rating]}
        </span>
        <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{note.observation}</p>
      </div>
    </div>
  );
}

function PhaseRow({ change }: { change: PhaseChange }) {
  const verdict =
    change.direction === 1
      ? { text: "Improved", tone: "text-mint" }
      : change.direction === -1
        ? { text: "Slipped", tone: "text-amber" }
        : change.direction === 0
          ? { text: "Same rating", tone: "text-muted" }
          : null;
  return (
    <li className="border-t border-line pt-4 first:border-t-0 first:pt-0">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-text">{change.label}</h3>
        {verdict && <span className={`text-xs font-semibold ${verdict.tone}`}>{verdict.text}</span>}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:gap-5">
        <PhaseSide note={change.before} caption="Before" />
        <PhaseSide note={change.after} caption="After" />
      </div>
    </li>
  );
}

function CompareView() {
  const params = useSearchParams();
  const router = useRouter();
  const { store } = useStore();

  const sorted = useMemo(
    () => [...store.analyses].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [store.analyses],
  );

  const pair = useMemo(() => {
    const byId = (id: string | null) => sorted.find((a) => a.id === id) ?? null;
    const fallback = defaultPair(sorted, params.get("after"));
    const after = byId(params.get("after")) ?? fallback?.after ?? null;
    const before = byId(params.get("before")) ?? fallback?.before ?? null;
    return after && before ? { before, after } : null;
  }, [sorted, params]);

  if (!pair) {
    return (
      <div className="mx-auto max-w-6xl px-5 pt-7 sm:px-8">
        <PageHeader title="Compare Reports" subtitle="See how your technique has moved between sessions." />
        <EmptyState
          icon={<IconCompare className="h-6 w-6" />}
          title={sorted.length ? "One more report to go" : "No reports yet"}
          body="Comparing needs at least two analysed clips. Film the same stroke again after a few practice sessions and you'll see exactly what changed."
          action={
            <ButtonLink href="/upload" size="md">
              <IconUpload className="h-4 w-4" />
              Upload a clip
            </ButtonLink>
          }
        />
      </div>
    );
  }

  const { before, after } = pair;
  const diff = compareReports(before, after);

  const select = (side: "before" | "after", id: string) => {
    const next = new URLSearchParams({ before: before.id, after: after.id, [side]: id });
    router.replace(`/compare?${next}`, { scroll: false });
  };

  return (
    <div className="mx-auto max-w-6xl px-5 pt-7 sm:px-8">
      <PageHeader title="Compare Reports" subtitle="See how your technique has moved between sessions." />

      <Card>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <ReportPicker label="Before" value={before.id} options={sorted} onChange={(id) => select("before", id)} />
          <span className="hidden pb-3 text-faint sm:block" aria-hidden="true">
            <IconArrowRight className="h-4 w-4" />
          </span>
          <ReportPicker label="After" value={after.id} options={sorted} onChange={(id) => select("after", id)} />
        </div>

        {before.id === after.id && (
          <p className="mt-3 text-xs text-amber">You&apos;ve picked the same report twice — choose a different one on either side.</p>
        )}

        {(!diff.sameStroke || diff.anyDemo) && before.id !== after.id && (
          <div className="mt-4 space-y-2">
            {!diff.sameStroke && (
              <Notice tone="warn" icon={<IconAlert className="h-4 w-4" />}>
                These reports cover different strokes ({strokeLabel(before)} and {strokeLabel(after)}), so the
                scores aren&apos;t like for like.
              </Notice>
            )}
            {diff.anyDemo && (
              <Notice tone="warn" icon={<IconAlert className="h-4 w-4" />}>
                At least one of these is a demo report with simulated numbers, so changes here don&apos;t reflect
                your real technique.
              </Notice>
            )}
          </div>
        )}
      </Card>

      {/* --------------------------------------------------------- headline */}
      <div className="mt-5">
        <Card>
          <div className="flex flex-wrap items-center gap-5 sm:gap-8">
            <div className="flex items-center gap-4 sm:gap-6">
              <div className="text-center">
                <ScoreRing value={before.overall} size={84} />
                <p className="mt-2 text-xs text-faint">{relativeDay(before.createdAt)}</p>
              </div>
              <IconArrowRight className="h-5 w-5 text-faint" />
              <div className="text-center">
                <ScoreRing value={after.overall} size={84} />
                <p className="mt-2 text-xs text-faint">{relativeDay(after.createdAt)}</p>
              </div>
            </div>
            <div className="min-w-0 flex-1 basis-64">
              <Delta value={diff.overallDelta} size="lg" />
              <p className="mt-1.5 text-[15px] leading-relaxed text-text">{diff.headline}</p>
            </div>
          </div>
        </Card>
      </div>

      {/* ---------------------------------------------------------- strokes */}
      <div className="mt-5">
        <Card>
          <SectionTitle title="Stroke by stroke" hint="Strokes that weren't in a clip show a dash" />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[22rem] text-sm">
              <thead>
                <tr className="text-left text-xs text-faint">
                  <th scope="col" className="pb-2 font-medium">Stroke</th>
                  <th scope="col" className="pb-2 text-right font-medium">Before</th>
                  <th scope="col" className="pb-2 text-right font-medium">After</th>
                  <th scope="col" className="pb-2 text-right font-medium">Change</th>
                </tr>
              </thead>
              <tbody>
                {diff.strokes.map((s) => (
                  <tr key={s.key} className="border-t border-line">
                    <th scope="row" className="py-3 text-left font-medium text-text">{s.label}</th>
                    <td className="py-3 text-right text-muted tabular-nums">{s.before ?? "—"}</td>
                    <td className="py-3 text-right text-text tabular-nums">{s.after ?? "—"}</td>
                    <td className="py-3 text-right"><Delta value={s.delta} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      {/* ----------------------------------------------------------- phases */}
      {diff.phases.some((p) => p.before || p.after) && (
        <div className="mt-5">
          <Card>
            <SectionTitle title="Phase by phase" hint="The frame each note was based on, then and now" />
            <ol className="space-y-5">
              {diff.phases.map((change) => (
                <PhaseRow key={change.key} change={change} />
              ))}
            </ol>
          </Card>
        </div>
      )}

      <div className="mt-5 flex flex-wrap gap-2 text-sm">
        <Link href={`/analysis?id=${before.id}`} className="rounded-xl border border-line bg-panel px-3.5 py-2 text-muted transition-colors hover:border-lime hover:text-lime focus-ring">
          Open the before report
        </Link>
        <Link href={`/analysis?id=${after.id}`} className="rounded-xl border border-line bg-panel px-3.5 py-2 text-muted transition-colors hover:border-lime hover:text-lime focus-ring">
          Open the after report
        </Link>
      </div>
    </div>
  );
}

export default function ComparePage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl px-5 pt-7 sm:px-8">
          <div className="h-64 animate-pulse rounded-2xl bg-panel" />
        </div>
      }
    >
      <CompareView />
    </Suspense>
  );
}
