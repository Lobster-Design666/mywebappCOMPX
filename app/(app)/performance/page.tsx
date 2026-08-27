"use client";

import { useMemo } from "react";
import { PageHeader } from "@/components/app-shell";
import { LineChart } from "@/components/charts";
import {
  BandBadge,
  Button,
  ButtonLink,
  Card,
  EmptyState,
  Meter,
  SectionTitle,
} from "@/components/ui";
import { IconDownload, IconTarget, IconTrend, IconUpload } from "@/components/icons";
import { computeStreak, useStore } from "@/lib/storage";
import { buildSummaryDocument, strokeAverages, trendSeries } from "@/lib/derive";
import { bandFor } from "@/lib/demo-engine";
import { BRAND } from "@/lib/viz";
import { relativeDay } from "@/lib/format";

export default function PerformancePage() {
  const { store } = useStore();

  const analyses = store.analyses;
  const profile = store.profile;

  const trend = useMemo(() => trendSeries(analyses, 6), [analyses]);
  const averages = useMemo(() => strokeAverages(analyses), [analyses]);
  const streak = useMemo(() => computeStreak(analyses), [analyses]);

  const allDrills = useMemo(() => {
    const seen = new Map<string, { name: string; duration: string; focus: string; count: number }>();
    for (const analysis of analyses) {
      for (const drill of analysis.drills) {
        const existing = seen.get(drill.name);
        if (existing) existing.count += 1;
        else seen.set(drill.name, { ...drill, count: 1 });
      }
    }
    return [...seen.values()].sort((a, b) => b.count - a.count).slice(0, 8);
  }, [analyses]);

  function exportSummary() {
    const text = buildSummaryDocument(analyses, profile?.name ?? "Guest player");
    const blob = new Blob([text], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `compx-summary-${new Date().toISOString().slice(0, 10)}.md`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  if (analyses.length === 0) {
    return (
      <div className="mx-auto max-w-6xl px-5 pt-7 sm:px-8">
        <PageHeader title="Deep Analytics Report" subtitle="Stroke progression and drill output." />
        <EmptyState
          icon={<IconTrend className="h-6 w-6" />}
          title="Nothing to chart yet"
          body="Once you've analysed a couple of clips, this page tracks how each stroke moves week to week and collects the drills you've been given."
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
        title="Deep Analytics Report"
        subtitle="Stroke progression, week-by-week improvement and the drills you've been prescribed."
        action={
          <Button variant="secondary" size="md" onClick={exportSummary} disabled={!analyses.length}>
            <IconDownload className="h-4 w-4" />
            <span className="hidden sm:inline">Export summary</span>
          </Button>
        }
      />

      <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr] lg:items-start">
        <Card>
          <SectionTitle
            title="Weekly overall trend"
            hint="Average score per week. Flat stretches are weeks with no sessions."
          />
          <LineChart
            series={[
              { key: "overall", label: "Overall score", color: BRAND.lime, values: trend.overall },
            ]}
            labels={trend.labels}
            height={230}
            tableCaption="Weekly average overall technique score"
          />
        </Card>

        <Card>
          <SectionTitle title="Stroke averages" hint="Across every clip analysed" />
          <ul className="space-y-4">
            {averages.map((stroke) => (
              <li key={stroke.key}>
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm text-muted">{stroke.label}</p>
                  {stroke.samples ? (
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-sm font-semibold text-text tabular-nums">
                        {stroke.score}
                      </span>
                      <BandBadge band={bandFor(stroke.score)} />
                    </div>
                  ) : (
                    <span className="text-xs text-faint">Not seen yet</span>
                  )}
                </div>
                <Meter
                  value={stroke.score}
                  className="mt-2"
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
                {stroke.samples > 0 && (
                  <p className="mt-1.5 text-xs text-faint">
                    {stroke.samples} session{stroke.samples === 1 ? "" : "s"}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_1.5fr] lg:items-start">
        <Card>
          <SectionTitle title="At a glance" />
          <dl className="grid grid-cols-2 gap-4">
            {[
              { label: "Sessions", value: `${streak.total}` },
              { label: "This month", value: `${streak.thisMonth}` },
              { label: "Current streak", value: `${streak.current}d` },
              { label: "Longest streak", value: `${streak.longest}d` },
            ].map((item) => (
              <div key={item.label} className="rounded-xl border border-line bg-panel-2 p-3.5">
                <dt className="text-xs text-faint">{item.label}</dt>
                <dd className="mt-1 text-xl font-semibold text-text">{item.value}</dd>
              </div>
            ))}
          </dl>
          {analyses[0] && (
            <p className="mt-4 text-xs text-faint">
              Last analysed: {relativeDay(analyses[0].createdAt)}
            </p>
          )}
        </Card>

        <Card>
          <SectionTitle
            title="Prescribed drills"
            hint={
              allDrills.length
                ? "Ordered by how often they've come up in your reports"
                : "Drills appear here once you've been given some"
            }
          />
          {allDrills.length ? (
            <ul className="grid gap-3 sm:grid-cols-2">
              {allDrills.map((drill) => (
                <li
                  key={drill.name}
                  className="flex items-start gap-3 rounded-xl border border-line bg-panel-2 p-3.5 transition-colors hover:border-lime/40"
                >
                  <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-lime/10 text-lime">
                    <IconTarget className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-text">{drill.name}</p>
                    <p className="mt-0.5 text-xs text-faint">
                      {drill.duration} · {drill.focus}
                    </p>
                    {drill.count > 1 && (
                      <p className="mt-1 text-[11px] text-lime">
                        Flagged in {drill.count} reports
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-faint">No drills yet.</p>
          )}
        </Card>
      </div>
    </div>
  );
}
