"use client";

import { useMemo } from "react";
import { PageHeader } from "@/components/app-shell";
import { ActivityHeatmap, LineChart } from "@/components/charts";
import { ButtonLink, Card, EmptyState, Meter, Pill, SectionTitle } from "@/components/ui";
import {
  IconArrowRight,
  IconAward,
  IconBolt,
  IconCheck,
  IconSpark,
  IconTarget,
  IconTrend,
  IconUpload,
} from "@/components/icons";
import { computeStreak, useStore } from "@/lib/storage";
import { heatmapCells, trendSeries } from "@/lib/derive";
import { SERIES } from "@/lib/viz";

export default function StreaksPage() {
  const { store } = useStore();

  const analyses = store.analyses;
  const profile = store.profile;

  const streak = useMemo(() => computeStreak(analyses), [analyses]);
  const cells = useMemo(() => heatmapCells(analyses, 18), [analyses]);
  const trend = useMemo(() => trendSeries(analyses, 6), [analyses]);

  const goals = useMemo(
    () => [
      {
        label: "Analyse 3 clips this week",
        done: Math.min(streak.thisMonth, 3),
        target: 3,
      },
      {
        label: "Build a 7-day streak",
        done: Math.min(streak.current, 7),
        target: 7,
      },
      {
        label: "Reach 10 total sessions",
        done: Math.min(streak.total, 10),
        target: 10,
      },
    ],
    [streak],
  );

  const badges = useMemo(
    () => [
      { label: "First upload", Icon: IconUpload, earned: streak.total >= 1, hint: "1 session" },
      { label: "7-day streak", Icon: IconBolt, earned: streak.longest >= 7, hint: "7 days running" },
      { label: "10 sessions", Icon: IconTrend, earned: streak.total >= 10, hint: "10 analysed" },
      {
        label: "Serve master",
        Icon: IconTarget,
        earned: analyses.some((a) => (a.strokes.find((s) => s.key === "serve")?.score ?? 0) >= 80),
        hint: "Serve 80+",
      },
    ],
    [analyses, streak],
  );

  if (analyses.length === 0) {
    return (
      <div className="mx-auto max-w-6xl px-5 pt-7 sm:px-8">
        <PageHeader title="Streaks & Progress" subtitle="Consistency is what actually moves scores." />
        <EmptyState
          icon={<IconSpark className="h-6 w-6" />}
          title="Your streak starts with one clip"
          body="Analyse footage on consecutive days to build a streak. Every session you run shows up on the activity map below."
          action={
            <ButtonLink href="/upload" size="md">
              <IconUpload className="h-4 w-4" />
              Analyse a clip
            </ButtonLink>
          }
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-5 pt-7 sm:px-8">
      <PageHeader
        title="Streaks & Progress"
        subtitle={
          profile
            ? `${profile.name} · consistency and milestones`
            : "Consistency and milestones. Create a profile to keep these across visits."
        }
        action={
          streak.current > 0 ? (
            <Pill tone="lime">
              <IconBolt className="h-3.5 w-3.5" />
              {streak.current} day streak
            </Pill>
          ) : undefined
        }
      />

      {/* --------------------------------------------------------- tiles */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: "Current streak",
            value: `${streak.current}`,
            unit: streak.current === 1 ? "day" : "days",
            hint: streak.analysedToday ? "Analysed today" : "Analyse today to extend it",
          },
          {
            label: "Longest streak",
            value: `${streak.longest}`,
            unit: streak.longest === 1 ? "day" : "days",
            hint: "Personal best",
          },
          {
            label: "Total sessions",
            value: `${streak.total}`,
            unit: "",
            hint: `${streak.activeDays.length} active day${streak.activeDays.length === 1 ? "" : "s"}`,
          },
          {
            label: "This month",
            value: `${streak.thisMonth}`,
            unit: "",
            hint: "Sessions since the 1st",
          },
        ].map((tile) => (
          <Card key={tile.label} className="transition-colors hover:border-lime/40">
            <p className="text-[13px] text-muted">{tile.label}</p>
            <p className="mt-3 flex items-baseline gap-1.5">
              <span className="text-3xl font-semibold tracking-tight text-lime">{tile.value}</span>
              {tile.unit && <span className="text-sm text-faint">{tile.unit}</span>}
            </p>
            <p className="mt-1.5 text-xs text-faint">{tile.hint}</p>
          </Card>
        ))}
      </div>

      {/* ------------------------------------------------------- heatmap */}
      <div className="mt-5 grid gap-5 lg:grid-cols-[1.5fr_1fr] lg:items-start">
        {/* min-w-0: a grid item defaults to min-width:auto, which would let the
            heatmap's intrinsic width widen the whole page instead of scrolling
            inside its own container on narrow phones. */}
        <Card className="min-w-0">
          <SectionTitle
            title="Daily activity"
            hint="Each square is a day. Brighter squares are days with more sessions."
          />
          <ActivityHeatmap cells={cells} weeks={18} />
        </Card>

        <Card>
          <SectionTitle title="Weekly goals" hint="Resets every Monday" />
          <ul className="space-y-5">
            {goals.map((goal) => {
              const complete = goal.done >= goal.target;
              return (
                <li key={goal.label}>
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="text-muted">{goal.label}</span>
                    <span
                      className={`shrink-0 font-semibold tabular-nums ${complete ? "text-mint" : "text-text"}`}
                    >
                      {complete ? (
                        <span className="flex items-center gap-1">
                          <IconCheck className="h-3.5 w-3.5" />
                          Done
                        </span>
                      ) : (
                        `${goal.done}/${goal.target}`
                      )}
                    </span>
                  </div>
                  <Meter
                    value={goal.done}
                    max={goal.target}
                    className="mt-2"
                    color={complete ? "var(--color-mint)" : "var(--color-lime)"}
                  />
                </li>
              );
            })}
          </ul>
        </Card>
      </div>

      {/* --------------------------------------------------------- trend */}
      <div className="mt-5 grid gap-5 lg:grid-cols-[1.5fr_1fr] lg:items-start">
        <Card className="min-w-0">
          <SectionTitle
            title="Improvement scores trend"
            hint="Overall, serve accuracy and footwork across the last six weeks"
          />
          <LineChart
            series={[
              { ...SERIES[0], values: trend.overall },
              { ...SERIES[1], values: trend.serve },
              { ...SERIES[2], values: trend.footwork },
            ]}
            labels={trend.labels}
            height={250}
            tableCaption="Weekly average score for overall technique, serve accuracy and footwork"
          />
        </Card>

        <Card>
          <SectionTitle title="Milestones & badges" />
          <ul className="grid grid-cols-2 gap-3">
            {badges.map(({ label, Icon, earned, hint }) => (
              <li
                key={label}
                className={`rounded-xl border p-4 text-center transition-colors ${
                  earned ? "border-lime/40 bg-lime/[0.06]" : "border-line bg-panel-2 opacity-60"
                }`}
              >
                <span
                  className={`mx-auto mb-2.5 grid h-10 w-10 place-items-center rounded-full ${
                    earned ? "bg-lime text-ink" : "bg-panel text-faint"
                  }`}
                >
                  <Icon className="h-5 w-5" />
                </span>
                <p className="text-xs font-semibold text-text">{label}</p>
                <p className={`mt-0.5 text-[11px] ${earned ? "text-lime" : "text-faint"}`}>
                  {earned ? "Earned" : hint}
                </p>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      {/* ----------------------------------------------------------- cta */}
      <Card className="mt-5 border-lime/25 bg-lime/[0.04]">
        <div className="flex flex-wrap items-center gap-5">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-lime text-ink">
            <IconAward className="h-5.5 w-5.5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold text-text">
              {streak.analysedToday ? "Streak is safe for today" : "Keep your streak alive"}
            </h2>
            <p className="mt-1 text-sm text-muted">
              {streak.analysedToday
                ? "You've already analysed a session today. Come back tomorrow to extend the run."
                : "Analyse a session today to extend your run and stay on track for the next milestone."}
            </p>
          </div>
          <ButtonLink href="/upload" size="md" className="w-full sm:w-auto">
            Analyse session
            <IconArrowRight className="h-4 w-4" />
          </ButtonLink>
        </div>
      </Card>
    </div>
  );
}
