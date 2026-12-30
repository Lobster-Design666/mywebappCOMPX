"use client";

import { Suspense, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { PageHeader } from "@/components/app-shell";
import {
  BandBadge,
  ButtonLink,
  Card,
  EmptyState,
  Meter,
  Notice,
  Pill,
  ScoreRing,
  SectionTitle,
} from "@/components/ui";
import {
  IconAlert,
  IconArrowRight,
  IconChat,
  IconCheck,
  IconClock,
  IconCompare,
  IconTarget,
  IconUpload,
  IconVideo,
} from "@/components/icons";
import { SwingPlayer, type SwingPlayerHandle } from "@/components/swing-player";
import { useStore } from "@/lib/storage";
import { formatDuration, relativeDay } from "@/lib/format";
import { BRAND } from "@/lib/viz";
import { CAMERA_VIEWS, STROKE_TYPES } from "@/lib/types";
import type { Analysis } from "@/lib/types";

const PHASE_TONE = {
  strong: { chip: "bg-mint/15 text-mint border-mint/30", dot: BRAND.mint, label: "Strong" },
  solid: { chip: "bg-lime/15 text-lime border-lime/30", dot: BRAND.lime, label: "Solid" },
  "work-on": { chip: "bg-amber/15 text-amber border-amber/30", dot: BRAND.amber, label: "Work on" },
} as const;

function bandColor(score: number) {
  if (score >= 88) return BRAND.mint;
  if (score >= 74) return BRAND.lime;
  if (score >= 58) return BRAND.cyan;
  return BRAND.amber;
}

function AnalysisView() {
  const params = useSearchParams();
  const id = params.get("id");
  const { store } = useStore();
  const player = useRef<SwingPlayerHandle>(null);
  const [hasVideo, setHasVideo] = useState(false);

  const analysis: Analysis | null = useMemo(() => {
    if (id) return store.analyses.find((a) => a.id === id) ?? null;
    return store.analyses[0] ?? null;
  }, [id, store.analyses]);

  if (!analysis) {
    return (
      <div className="mx-auto max-w-6xl px-5 pt-7 sm:px-8">
        <PageHeader title="Video Analysis" subtitle="Your most recent technique breakdown." />
        <EmptyState
          icon={<IconVideo className="h-6 w-6" />}
          title="No analysis yet"
          body="Upload a clip of yourself hitting and CompX will score your forehand, backhand, serve and footwork, then tell you what to work on next."
          action={
            <ButtonLink href="/upload" size="md">
              <IconUpload className="h-4 w-4" />
              Upload your first clip
            </ButtonLink>
          }
        />
      </div>
    );
  }

  // A stroke scored 0 wasn't in the clip, so it can't be the weakest one.
  const scored = analysis.strokes.filter((s) => s.score > 0);
  const weakest = [...(scored.length ? scored : analysis.strokes)].sort((a, b) => a.score - b.score)[0];
  const strokeMeta = STROKE_TYPES.find((s) => s.id === analysis.strokeType);
  const viewMeta = CAMERA_VIEWS.find((v) => v.id === analysis.cameraView);

  return (
    <div className="mx-auto max-w-6xl px-5 pt-7 sm:px-8">
      <PageHeader
        title="Rally Technique Analysis"
        subtitle={`Reviewing ${analysis.fileName} · ${relativeDay(analysis.createdAt)}`}
        action={
          store.analyses.length > 1 ? (
            <ButtonLink href={`/compare?after=${analysis.id}`} variant="secondary" size="md">
              <IconCompare className="h-4 w-4" />
              Compare with earlier
            </ButtonLink>
          ) : undefined
        }
      />

      {analysis.source === "demo" && (
        <div className="mb-6">
          <Notice tone="warn" icon={<IconAlert className="h-4 w-4" />}>
            This report was generated in demo mode. The numbers are simulated, not read from your
            footage. Set{" "}
            <code className="font-mono text-[12px]">GOOGLE_GENERATIVE_AI_API_KEY</code> and
            re-upload for a real analysis.
          </Notice>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[1.35fr_1fr] lg:items-start">
        {/* ------------------------------------------------- summary card */}
        <Card className="flex flex-col">
          <div className="flex flex-wrap items-start gap-5">
            <ScoreRing value={analysis.overall} size={104} label="Overall" />
            <div className="min-w-0 flex-1">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <Pill tone="lime">
                  <IconClock className="h-3.5 w-3.5" />
                  {formatDuration(analysis.durationSec)}
                </Pill>
                <Pill tone={analysis.source === "ai" ? "mint" : "muted"}>
                  {analysis.source === "ai" ? "AI analysed" : "Demo report"}
                </Pill>
                {strokeMeta && <Pill tone="lime">{strokeMeta.label}</Pill>}
                {viewMeta && <Pill tone="muted">{viewMeta.label}</Pill>}
                {typeof analysis.clipStartSec === "number" &&
                  typeof analysis.clipEndSec === "number" &&
                  analysis.clipEndSec > analysis.clipStartSec && (
                    <Pill>
                      Segment {formatDuration(analysis.clipStartSec)}–
                      {formatDuration(analysis.clipEndSec)}
                    </Pill>
                  )}
              </div>
              <p className="text-[15px] leading-relaxed text-text">{analysis.summary}</p>
            </div>
          </div>

          {analysis.thumbnail && (
            <div className="relative mt-5 overflow-hidden rounded-xl border border-line">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={analysis.thumbnail}
                alt={`Still frame from ${analysis.fileName}`}
                className="max-h-[320px] w-full object-cover"
              />
              <span className="absolute top-3 left-3 rounded-md bg-ink/85 px-2.5 py-1 text-[10px] font-bold tracking-[0.1em] text-lime uppercase backdrop-blur">
                Frame sampled for analysis
              </span>
            </div>
          )}
        </Card>

        {/* ----------------------------------------------------- scorecard */}
        <Card>
          <SectionTitle title="Technique scorecard" hint="Scored against the level on your profile" />
          <ul className="space-y-4">
            {analysis.strokes.map((stroke) =>
              stroke.score === 0 ? (
                <li key={stroke.key} className="flex items-center justify-between gap-3">
                  <p className="text-sm text-faint">{stroke.label}</p>
                  <span className="shrink-0 text-xs text-faint">Not in this clip</span>
                </li>
              ) : (
              <li key={stroke.key}>
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm font-medium text-text">{stroke.label}</p>
                  <div className="flex shrink-0 items-center gap-2">
                    <span
                      className="text-sm font-semibold tabular-nums"
                      style={{ color: bandColor(stroke.score) }}
                    >
                      {stroke.score}
                    </span>
                    <BandBadge band={stroke.band} />
                  </div>
                </div>
                <Meter value={stroke.score} color={bandColor(stroke.score)} className="mt-2" />
                <p className="mt-2 text-[13px] leading-relaxed text-faint">{stroke.note}</p>
              </li>
              ),
            )}
          </ul>
        </Card>
      </div>

      {/* ------------------------------------------------- strengths / fixes */}
      <div className="mt-5 grid gap-5 md:grid-cols-2">
        <Card>
          <SectionTitle title="What's already working" />
          {analysis.strengths.length ? (
            <ul className="space-y-3">
              {analysis.strengths.map((item) => (
                <li key={item} className="flex items-start gap-3 text-sm leading-relaxed text-muted">
                  <IconCheck className="mt-0.5 h-4 w-4 shrink-0 text-mint" />
                  {item}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-faint">Nothing flagged in this clip.</p>
          )}
        </Card>

        <Card>
          <SectionTitle title="What needs work" hint="Most important first" />
          {analysis.improvements.length ? (
            <ol className="space-y-3">
              {analysis.improvements.map((item, i) => (
                <li key={item} className="flex items-start gap-3 text-sm leading-relaxed text-muted">
                  <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-amber/15 text-[11px] font-bold text-amber">
                    {i + 1}
                  </span>
                  {item}
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-faint">Nothing flagged in this clip.</p>
          )}
        </Card>
      </div>

      {/* --------------------------------------------------- phase breakdown */}
      {analysis.phases && analysis.phases.length > 0 && (
        <div className="mt-5">
          <Card>
            <SectionTitle
              title="Phase-by-phase breakdown"
              hint={
                strokeMeta
                  ? `How your ${strokeMeta.label.toLowerCase()} moves through the swing`
                  : "How the swing develops from preparation to finish"
              }
            />
            <div className="mb-7">
              <SwingPlayer key={analysis.id} analysis={analysis} ref={player} onAvailable={setHasVideo} />
            </div>
            <ol className="relative space-y-5 border-l border-line pl-6">
              {analysis.phases.map((phase) => {
                const tone = PHASE_TONE[phase.rating];
                return (
                  <li key={phase.key} className="relative">
                    <span
                      className="absolute top-1.5 -left-[1.9rem] h-3 w-3 rounded-full ring-4 ring-panel"
                      style={{ backgroundColor: tone.dot }}
                      aria-hidden="true"
                    />
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                      {phase.frame && (
                        <figure className="relative w-full shrink-0 overflow-hidden rounded-lg border border-line bg-black sm:order-last sm:w-44">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={phase.frame}
                            alt={`${phase.label} frame from your clip`}
                            className="aspect-video w-full object-contain"
                          />
                          {typeof phase.frameTimeSec === "number" && (
                            <figcaption className="absolute right-1.5 bottom-1.5 rounded bg-ink/85 px-1.5 py-0.5 text-[10px] font-semibold text-lime tabular-nums">
                              {phase.frameTimeSec.toFixed(1)}s
                            </figcaption>
                          )}
                          {hasVideo && typeof phase.frameTimeSec === "number" && (
                            <button
                              type="button"
                              onClick={() => player.current?.jumpTo(phase.frameTimeSec!)}
                              className="absolute inset-0 flex items-end justify-start p-1.5 focus-ring"
                              aria-label={`Show ${phase.label.toLowerCase()} in the video`}
                            >
                              <span className="rounded bg-lime px-1.5 py-0.5 text-[10px] font-bold text-ink">
                                ▶ Watch
                              </span>
                            </button>
                          )}
                        </figure>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-semibold text-text">{phase.label}</h3>
                          <span
                            className={`rounded-md border px-2 py-0.5 text-[10px] font-bold tracking-[0.08em] uppercase ${tone.chip}`}
                          >
                            {tone.label}
                          </span>
                        </div>
                        <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
                          {phase.observation}
                        </p>
                        {phase.fix?.trim() && (
                          <p className="mt-2 flex items-start gap-2 rounded-lg border border-line bg-panel-2 px-3 py-2 text-[13px] leading-relaxed text-text">
                            <IconTarget className="mt-0.5 h-3.5 w-3.5 shrink-0 text-lime" />
                            {phase.fix}
                          </p>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          </Card>
        </div>
      )}

      {/* ------------------------------------------------------ pro comparison */}
      {analysis.proComparisons && analysis.proComparisons.length > 0 && (
        <div className="mt-5">
          <Card>
            <SectionTitle
              title="Compared with the professionals"
              hint="The clearest difference between your swing and theirs"
            />
            <ul className="grid gap-3 md:grid-cols-3">
              {analysis.proComparisons.map((entry) => (
                <li
                  key={entry.pro}
                  className="rounded-xl border border-line bg-panel-2 p-4 transition-colors hover:border-lime/40"
                >
                  <p className="text-sm font-semibold text-lime">{entry.pro}</p>
                  <p className="mt-2 text-[13px] leading-relaxed text-muted">{entry.difference}</p>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      )}

      {/* ---------------------------------------------------------- drills */}
      {analysis.drills.length > 0 && (
        <div className="mt-5">
          <Card>
            <SectionTitle
              title="Prescribed drills"
              hint="Matched to the corrections above"
              action={
                <ButtonLink href="/performance" variant="ghost" size="sm">
                  All drills
                  <IconArrowRight className="h-3.5 w-3.5" />
                </ButtonLink>
              }
            />
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {analysis.drills.map((drill) => (
                <li
                  key={drill.name}
                  className="rounded-xl border border-line bg-panel-2 p-4 transition-colors hover:border-lime/40"
                >
                  <span className="mb-3 grid h-9 w-9 place-items-center rounded-lg bg-lime/10 text-lime">
                    <IconTarget className="h-4.5 w-4.5" />
                  </span>
                  <p className="text-sm font-semibold text-text">{drill.name}</p>
                  <p className="mt-1 text-xs text-faint">
                    {drill.duration} · {drill.focus}
                  </p>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      )}

      {/* ------------------------------------------------------- ask coach */}
      <div className="mt-5">
        <Card className="border-lime/25 bg-lime/[0.04]">
          <div className="flex flex-wrap items-start gap-5">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-lime text-ink">
              <IconChat className="h-5.5 w-5.5" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-lg font-semibold text-text">Talk this through with the coach</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">
                Coach CompX has this report in front of it. Ask why a score came out where it did, or
                how to practise the fix on your own.
              </p>

              <div className="mt-4 flex flex-wrap gap-2">
                {[
                  `Why did my ${weakest.label.toLowerCase()} score ${weakest.score}?`,
                  "What can I practise alone against a wall?",
                  "Which of these fixes should I do first?",
                ].map((question) => (
                  <Link
                    key={question}
                    href={`/coach?report=${analysis.id}&q=${encodeURIComponent(question)}`}
                    className="rounded-full border border-line bg-panel px-3.5 py-1.5 text-xs text-muted transition-colors hover:border-lime hover:text-lime focus-ring"
                  >
                    {question}
                  </Link>
                ))}
              </div>

              <ButtonLink href={`/coach?report=${analysis.id}`} size="md" className="mt-5">
                Open coach chat
                <IconArrowRight className="h-4 w-4" />
              </ButtonLink>
            </div>
          </div>
        </Card>
      </div>

      {store.analyses.length > 1 && (
        <div className="mt-8">
          <SectionTitle title="Other reports" />
          <ul className="flex flex-wrap gap-2">
            {store.analyses
              .filter((a) => a.id !== analysis.id)
              .slice(0, 8)
              .map((a) => (
                <li key={a.id}>
                  <Link
                    href={`/analysis?id=${a.id}`}
                    className="flex items-center gap-2.5 rounded-xl border border-line bg-panel px-3.5 py-2 text-xs transition-colors hover:border-lime focus-ring"
                  >
                    <span className="max-w-[10rem] truncate text-muted">{a.fileName}</span>
                    <span className="font-semibold text-lime">{a.overall}</span>
                  </Link>
                </li>
              ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export default function AnalysisPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl px-5 pt-7 sm:px-8">
          <div className="h-64 animate-pulse rounded-2xl bg-panel" />
        </div>
      }
    >
      <AnalysisView />
    </Suspense>
  );
}
