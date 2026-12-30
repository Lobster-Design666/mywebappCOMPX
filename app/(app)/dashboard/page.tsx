"use client";

import { useMemo } from "react";
import Link from "next/link";
import { PageHeader } from "@/components/app-shell";
import { InstallTip } from "@/components/install-tip";
import { BackupCard } from "@/components/backup-card";
import { ProfileCard } from "@/components/profile-card";
import { ProgressChart } from "@/components/progress-chart";
import {
  ButtonLink,
  Card,
  EmptyState,
  Meter,
  Pill,
  ScoreRing,
  SectionTitle,
} from "@/components/ui";
import {
  IconArrowRight,
  IconBolt,
  IconClock,
  IconSpark,
  IconTarget,
  IconTrend,
  IconUpload,
  IconVideo,
} from "@/components/icons";
import { computeStreak, useStore } from "@/lib/storage";
import { formatDuration, relativeDay } from "@/lib/format";
import { BRAND } from "@/lib/viz";

function StatTile({
  label,
  value,
  hint,
  Icon,
  accent = BRAND.lime,
  empty = false,
}: {
  label: string;
  value: string;
  hint: string;
  Icon: React.ComponentType<{ className?: string }>;
  accent?: string;
  /** Renders a muted placeholder rather than an accent-coloured value. */
  empty?: boolean;
}) {
  return (
    <Card className="transition-colors duration-200 hover:border-lime/40">
      <div className="flex items-start justify-between gap-3">
        <p className="text-[13px] text-muted">{label}</p>
        <Icon className="h-4 w-4 shrink-0" />
      </div>
      {empty ? (
        <p className="mt-3 text-2xl font-semibold tracking-tight text-faint">No data yet</p>
      ) : (
        <p className="mt-3 text-3xl font-semibold tracking-tight" style={{ color: accent }}>
          {value}
        </p>
      )}
      <p className="mt-1.5 text-xs text-faint">{hint}</p>
    </Card>
  );
}

export default function DashboardPage() {
  const { store } = useStore();

  const analyses = store.analyses;
  const profile = store.profile;
  const streak = useMemo(() => computeStreak(analyses), [analyses]);

  const latest = analyses[0] ?? null;
  const average = analyses.length
    ? Math.round(analyses.reduce((sum, a) => sum + a.overall, 0) / analyses.length)
    : 0;

  const bestStroke = useMemo(() => {
    if (!latest) return null;
    return [...latest.strokes].sort((a, b) => b.score - a.score)[0];
  }, [latest]);

  const trend = useMemo(() => {
    if (analyses.length < 2) return null;
    const recent = analyses.slice(0, 3);
    const older = analyses.slice(3, 6);
    if (!older.length) return null;
    const avg = (list: typeof analyses) =>
      list.reduce((sum, a) => sum + a.overall, 0) / list.length;
    return Math.round(avg(recent) - avg(older));
  }, [analyses]);

  return (
    <div className="mx-auto max-w-6xl px-5 pt-7 sm:px-8">
      <PageHeader
        title={profile ? `Welcome back, ${profile.name}` : "Your player core"}
        subtitle={
          latest
            ? `Last session ${relativeDay(latest.createdAt).toLowerCase()} · ${analyses.length} report${analyses.length === 1 ? "" : "s"} saved`
            : "Upload your first clip to start building a picture of your game."
        }
      />

      <InstallTip />

      {/* --------------------------------------------------------- tiles */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          label="Average score"
          value={`${average}`}
          empty={!analyses.length}
          hint={
            trend !== null
              ? `${trend >= 0 ? "+" : ""}${trend} vs your earlier sessions`
              : "Across every clip you've analysed"
          }
          Icon={IconTrend}
        />
        <StatTile
          label="Strongest stroke"
          value={bestStroke ? `${bestStroke.score}` : ""}
          empty={!bestStroke}
          hint={bestStroke ? bestStroke.label : "Analyse a clip to find out"}
          Icon={IconTarget}
          accent={BRAND.mint}
        />
        <StatTile
          label="Current streak"
          value={`${streak.current} day${streak.current === 1 ? "" : "s"}`}
          empty={!streak.current}
          hint={
            streak.analysedToday
              ? "Analysed today — streak is safe"
              : streak.current
                ? "Analyse today to keep it alive"
                : "Analyse on consecutive days to build one"
          }
          Icon={IconBolt}
          accent={BRAND.cyan}
        />
        <StatTile
          label="Total sessions"
          value={`${streak.total}`}
          hint={`${streak.thisMonth} this month`}
          Icon={IconSpark}
        />
      </div>

      <ProgressChart analyses={analyses} />

      {/* ------------------------------------------------------- content */}
      <div className="mt-6 grid gap-5 lg:grid-cols-[1.5fr_1fr] lg:items-start">
        <div className="space-y-5">
          {latest ? (
            <Card>
              <SectionTitle
                title="Latest report"
                hint={latest.fileName}
                action={
                  <ButtonLink href={`/analysis?id=${latest.id}`} variant="secondary" size="sm">
                    Open
                    <IconArrowRight className="h-3.5 w-3.5" />
                  </ButtonLink>
                }
              />
              <div className="flex flex-wrap items-start gap-5">
                <ScoreRing value={latest.overall} size={92} label="Overall" />
                <div className="min-w-0 flex-1 space-y-3">
                  {latest.strokes.map((stroke) => (
                    <div key={stroke.key}>
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-muted">{stroke.label}</span>
                        <span className="font-semibold text-text tabular-nums">{stroke.score}</span>
                      </div>
                      <Meter
                        value={stroke.score}
                        className="mt-1.5"
                        color={
                          stroke.score >= 88
                            ? BRAND.mint
                            : stroke.score >= 74
                              ? BRAND.lime
                              : stroke.score >= 58
                                ? BRAND.cyan
                                : BRAND.amber
                        }
                      />
                    </div>
                  ))}
                </div>
              </div>
              <p className="mt-5 border-t border-line pt-4 text-sm leading-relaxed text-muted">
                {latest.summary}
              </p>
            </Card>
          ) : (
            <EmptyState
              icon={<IconVideo className="h-6 w-6" />}
              title="No sessions yet"
              body="Film 20–30 seconds of yourself hitting, drop it in, and CompX will tell you what to work on. No account needed."
              action={
                <ButtonLink href="/upload" size="md">
                  <IconUpload className="h-4 w-4" />
                  Analyse your first clip
                </ButtonLink>
              }
            />
          )}

          {analyses.length > 1 && (
            <Card>
              <SectionTitle title="Recent analysis history" />
              <ul className="space-y-2">
                {analyses.slice(0, 5).map((analysis) => (
                  <li key={analysis.id}>
                    <Link
                      href={`/analysis?id=${analysis.id}`}
                      className="flex items-center gap-3 rounded-xl border border-line bg-panel-2 px-3.5 py-3 transition-colors hover:border-lime/50 focus-ring"
                    >
                      <span className="grid h-10 w-14 shrink-0 place-items-center overflow-hidden rounded-lg bg-panel">
                        {analysis.thumbnail ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={analysis.thumbnail} alt="" className="h-full w-full object-cover" />
                        ) : (
                          <IconVideo className="h-4 w-4 text-faint" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm text-text">{analysis.fileName}</span>
                        <span className="mt-0.5 flex items-center gap-2 text-xs text-faint">
                          {relativeDay(analysis.createdAt)}
                          <span aria-hidden="true">·</span>
                          <IconClock className="h-3 w-3" />
                          {formatDuration(analysis.durationSec)}
                        </span>
                      </span>
                      <Pill tone={analysis.overall >= 74 ? "mint" : "muted"}>
                        {analysis.overall}
                      </Pill>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>

        <div className="space-y-5">
          <Card className="border-lime/25 bg-lime/[0.04]">
            <span className="mb-4 grid h-11 w-11 place-items-center rounded-xl bg-lime text-ink">
              <IconUpload className="h-5 w-5" />
            </span>
            <h2 className="text-lg font-semibold text-text">Analyse a new session</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-muted">
              Drop in court footage and get racquet path, contact point and recovery scored in about
              a minute.
            </p>
            <ButtonLink href="/upload" size="md" className="mt-5 w-full">
              Get uploading
              <IconArrowRight className="h-4 w-4" />
            </ButtonLink>
          </Card>

          <ProfileCard />
          <BackupCard />
        </div>
      </div>
    </div>
  );
}
