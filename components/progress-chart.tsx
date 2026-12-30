"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Card, SectionTitle } from "./ui";
import { IconArrowRight } from "./icons";
import { BRAND } from "@/lib/viz";
import { STROKE_TYPES, type Analysis, type StrokeType } from "@/lib/types";

/**
 * One dot per report, oldest to newest, so players can watch their overall
 * score move session by session. Tap a dot to see that session and open it.
 *
 * Demo reports (made up when no AI key is set) are left out — they'd draw a
 * fake trend. Different strokes score differently, so when someone has
 * analysed more than one kind there are chips to look at one at a time.
 */

const MAX_POINTS = 20;

type Filter = "all" | StrokeType;

const H = 210;
const PAD = { top: 16, right: 14, bottom: 30, left: 32 };
const plotH = H - PAD.top - PAD.bottom;

const typeLabel = (t?: StrokeType) => STROKE_TYPES.find((s) => s.id === t)?.label ?? "Clip";
const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });

export function ProgressChart({ analyses }: { analyses: Analysis[] }) {
  const real = useMemo(() => analyses.filter((a) => a.source !== "demo"), [analyses]);
  const types = useMemo(() => {
    const seen = new Set(real.map((a) => a.strokeType).filter(Boolean) as StrokeType[]);
    return STROKE_TYPES.filter((t) => seen.has(t.id));
  }, [real]);

  const [filter, setFilter] = useState<Filter>("all");
  const active: Filter = filter !== "all" && !types.some((t) => t.id === filter) ? "all" : filter;

  // Oldest first, most recent MAX_POINTS.
  const points = useMemo(
    () =>
      real
        .filter((a) => active === "all" || a.strokeType === active)
        .slice(0, MAX_POINTS)
        .reverse(),
    [real, active],
  );

  // The tapped report, or the latest one by default.
  const [picked, setPicked] = useState<string | null>(null);
  const pickedIdx = points.findIndex((p) => p.id === picked);
  const selIdx = pickedIdx >= 0 ? pickedIdx : points.length - 1;
  const sel = selIdx >= 0 ? points[selIdx] : null;

  // Draw at the real on-screen width so labels stay readable on a phone.
  const svgRef = useRef<SVGSVGElement>(null);
  const [W, setW] = useState(720);
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const observer = new ResizeObserver(([entry]) => {
      const width = Math.round(entry.contentRect.width);
      if (width > 0) setW(width);
    });
    observer.observe(svg);
    return () => observer.disconnect();
  }, [real.length]);

  if (!real.length) return null;
  const plotW = W - PAD.left - PAD.right;

  const n = points.length;
  const scores = points.map((p) => p.overall);
  // Zoom the y axis to the scores (in steps of 10) so real changes are visible.
  const lo = Math.max(0, Math.floor((Math.min(...scores) - 8) / 10) * 10);
  const hi = Math.min(100, Math.ceil((Math.max(...scores) + 8) / 10) * 10);
  const ticks = Array.from({ length: (hi - lo) / 10 + 1 }, (_, i) => lo + i * 10).filter(
    (_, i, all) => all.length <= 6 || i % 2 === 0 || i === all.length - 1,
  );

  const x = (i: number) => PAD.left + (n <= 1 ? plotW / 2 : (i / (n - 1)) * plotW);
  const y = (v: number) => PAD.top + plotH - ((v - lo) / (hi - lo || 1)) * plotH;

  // Least-squares trend line, once there's enough to mean something.
  let trendLine: { y0: number; y1: number; slope: number } | null = null;
  if (n >= 3) {
    const mx = (n - 1) / 2;
    const my = scores.reduce((s, v) => s + v, 0) / n;
    let num = 0;
    let den = 0;
    scores.forEach((v, i) => {
      num += (i - mx) * (v - my);
      den += (i - mx) ** 2;
    });
    const slope = den ? num / den : 0;
    trendLine = { y0: my - slope * mx, y1: my + slope * (n - 1 - mx), slope };
  }

  const first = points[0];
  const latest = points[n - 1];
  const change = latest.overall - first.overall;
  const best = Math.max(...scores);
  const prev = selIdx > 0 ? points[selIdx - 1] : null;

  function pickAt(clientX: number) {
    const svg = svgRef.current;
    if (!svg || n === 0) return;
    const rect = svg.getBoundingClientRect();
    const px = ((clientX - rect.left) / rect.width) * W;
    const i = n <= 1 ? 0 : Math.round(((px - PAD.left) / plotW) * (n - 1));
    setPicked(points[Math.max(0, Math.min(n - 1, i))].id);
  }

  const direction =
    n < 2 ? null : change > 0 ? `up ${change}` : change < 0 ? `down ${-change}` : "level";

  return (
    <Card className="mt-5">
      <SectionTitle
        title="Your progress"
        hint={
          n < 2
            ? "Every report adds a dot. Analyse another clip to start your line."
            : `Overall score, report by report${n === MAX_POINTS ? ` · last ${MAX_POINTS}` : ""}`
        }
      />

      {types.length > 1 && (
        <div className="-mt-1 mb-4 flex flex-wrap gap-2" role="group" aria-label="Show strokes">
          {[{ id: "all" as Filter, label: "All strokes" }, ...types.map((t) => ({ id: t.id as Filter, label: t.label }))].map(
            (chip) => (
              <button
                key={chip.id}
                type="button"
                aria-pressed={active === chip.id}
                onClick={() => {
                  setFilter(chip.id);
                  setPicked(null);
                }}
                className={`h-8 rounded-full border px-3 text-xs font-medium transition-colors focus-ring ${
                  active === chip.id
                    ? "border-lime/60 bg-lime/15 text-lime"
                    : "border-line text-muted hover:border-lime/40 hover:text-text"
                }`}
              >
                {chip.label}
              </button>
            ),
          )}
        </div>
      )}

      {n >= 2 && (
        <dl className="mb-3 grid grid-cols-3 gap-3">
          <Stat label="Latest" value={`${latest.overall}`} />
          <Stat
            label="Since first"
            value={`${change > 0 ? "+" : ""}${change}`}
            color={change > 0 ? BRAND.mint : change < 0 ? BRAND.amber : undefined}
          />
          <Stat label="Best" value={`${best}`} />
        </dl>
      )}

      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className="w-full touch-pan-y select-none"
        style={{ height: H }}
        onPointerDown={(e) => pickAt(e.clientX)}
        onPointerMove={(e) => {
          if (e.pointerType === "mouse" || e.buttons) pickAt(e.clientX);
        }}
        role="img"
        aria-label={
          n < 2
            ? `One report so far, scored ${latest.overall}.`
            : `Overall score across ${n} reports, from ${first.overall} to ${latest.overall} (${direction}). Best ${best}.`
        }
      >
        {ticks.map((t) => (
          <g key={t}>
            <line
              x1={PAD.left}
              x2={W - PAD.right}
              y1={y(t)}
              y2={y(t)}
              stroke="var(--color-line)"
              strokeDasharray="3 5"
            />
            <text x={PAD.left - 8} y={y(t) + 4} textAnchor="end" className="fill-[var(--color-faint)] text-[11px]">
              {t}
            </text>
          </g>
        ))}

        {n >= 2 && (
          <>
            <text x={x(0)} y={H - 8} textAnchor="start" className="fill-[var(--color-faint)] text-[11px]">
              {shortDate(first.createdAt)}
            </text>
            <text x={x(n - 1)} y={H - 8} textAnchor="end" className="fill-[var(--color-faint)] text-[11px]">
              {shortDate(latest.createdAt)}
            </text>
          </>
        )}

        {trendLine && (
          <line
            x1={x(0)}
            x2={x(n - 1)}
            y1={y(Math.max(lo, Math.min(hi, trendLine.y0)))}
            y2={y(Math.max(lo, Math.min(hi, trendLine.y1)))}
            stroke="var(--color-muted)"
            strokeWidth="1.5"
            strokeDasharray="6 6"
            opacity="0.7"
          />
        )}

        {sel && (
          <line
            x1={x(selIdx)}
            x2={x(selIdx)}
            y1={PAD.top}
            y2={PAD.top + plotH}
            stroke="var(--color-line)"
            strokeWidth="1"
          />
        )}

        {n >= 2 && (
          <polyline
            points={points.map((p, i) => `${x(i)},${y(p.overall)}`).join(" ")}
            fill="none"
            stroke={BRAND.lime}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {points.map((p, i) => (
          <circle
            key={p.id}
            cx={x(i)}
            cy={y(p.overall)}
            r={i === selIdx ? 6.5 : n > 12 ? 3.5 : 4.5}
            fill={i === selIdx ? BRAND.lime : "var(--color-panel)"}
            stroke={BRAND.lime}
            strokeWidth={i === selIdx ? 3 : 2}
          />
        ))}
      </svg>

      {trendLine && (
        <p className="mt-1 flex items-center gap-2 text-[11px] text-faint">
          <span className="inline-block w-5 border-t-[1.5px] border-dashed border-muted" aria-hidden="true" />
          Trend: {Math.abs(trendLine.slope) < 0.25 ? "holding steady" : trendLine.slope > 0 ? "improving" : "dipping lately"}
        </p>
      )}

      {sel && (
        <Link
          href={`/analysis?id=${sel.id}`}
          className="mt-3 flex items-center gap-3 rounded-xl border border-line bg-panel-2 px-3.5 py-3 transition-colors hover:border-lime/50 focus-ring"
        >
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-lime/10 text-lg font-semibold text-lime tabular-nums">
            {sel.overall}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm text-text">
              {typeLabel(sel.strokeType)} · {shortDate(sel.createdAt)}
            </span>
            <span className="mt-0.5 block text-xs text-faint">
              {prev
                ? sel.overall === prev.overall
                  ? "Same as the session before"
                  : `${sel.overall > prev.overall ? "+" : ""}${sel.overall - prev.overall} vs the session before`
                : n > 1
                  ? "Your first report here"
                  : "Your first report"}
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-lime">
            Open
            <IconArrowRight className="h-3.5 w-3.5" />
          </span>
        </Link>
      )}
    </Card>
  );
}

function Stat({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div className="rounded-xl border border-line bg-panel-2 px-3 py-2">
      <dt className="text-[11px] text-faint">{label}</dt>
      <dd className="mt-0.5 text-xl font-semibold tracking-tight text-text tabular-nums" style={color ? { color } : undefined}>
        {value}
      </dd>
    </div>
  );
}
