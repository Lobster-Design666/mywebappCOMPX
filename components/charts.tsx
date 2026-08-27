"use client";

import { useId, useMemo, useRef, useState } from "react";
import { HEAT_RAMP, heatStep } from "@/lib/viz";

/* ============================================================== line chart */

export interface Series {
  key: string;
  label: string;
  color: string;
  values: number[];
}

interface LineChartProps {
  series: Series[];
  labels: string[];
  height?: number;
  yMax?: number;
  yMin?: number;
  unit?: string;
  /** Renders an accessible table alternative under the plot. */
  tableCaption?: string;
}

export function LineChart({
  series,
  labels,
  height = 240,
  yMax = 100,
  yMin = 0,
  unit = "",
  tableCaption,
}: LineChartProps) {
  const gradId = useId();
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);

  const W = 720;
  const H = height;
  const PAD = { top: 18, right: 64, bottom: 34, left: 40 };
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;

  const n = labels.length;
  const x = (i: number) => PAD.left + (n <= 1 ? plotW / 2 : (i / (n - 1)) * plotW);
  const y = (v: number) =>
    PAD.top + plotH - ((Math.max(yMin, Math.min(yMax, v)) - yMin) / (yMax - yMin)) * plotH;

  const ticks = useMemo(() => {
    const count = 4;
    return Array.from({ length: count + 1 }, (_, i) => yMin + ((yMax - yMin) * i) / count);
  }, [yMin, yMax]);

  function handleMove(event: React.PointerEvent<SVGSVGElement>) {
    const svg = svgRef.current;
    if (!svg || n === 0) return;
    const rect = svg.getBoundingClientRect();
    const px = ((event.clientX - rect.left) / rect.width) * W;
    const ratio = (px - PAD.left) / plotW;
    const index = Math.round(ratio * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, index)));
  }

  const single = series.length === 1;

  return (
    <div className="w-full">
      <div className="relative">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          className="w-full touch-none"
          style={{ height }}
          onPointerMove={handleMove}
          onPointerLeave={() => setHover(null)}
          role="img"
          aria-label={tableCaption ?? "Trend chart"}
        >
          <defs>
            {series.map((s) => (
              <linearGradient key={s.key} id={`${gradId}-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={s.color} stopOpacity={single ? 0.22 : 0.14} />
                <stop offset="100%" stopColor={s.color} stopOpacity="0" />
              </linearGradient>
            ))}
          </defs>

          {/* recessive grid */}
          {ticks.map((t) => (
            <g key={t}>
              <line
                x1={PAD.left}
                x2={W - PAD.right}
                y1={y(t)}
                y2={y(t)}
                stroke="var(--color-line)"
                strokeWidth="1"
                strokeDasharray="3 5"
              />
              <text
                x={PAD.left - 10}
                y={y(t) + 4}
                textAnchor="end"
                className="fill-[var(--color-faint)] text-[11px]"
              >
                {Math.round(t)}
              </text>
            </g>
          ))}

          {/* x labels */}
          {labels.map((label, i) => (
            <text
              key={label + i}
              x={x(i)}
              y={H - 10}
              textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"}
              className="fill-[var(--color-faint)] text-[11px]"
            >
              {label}
            </text>
          ))}

          {/* hover crosshair */}
          {hover !== null && (
            <line
              x1={x(hover)}
              x2={x(hover)}
              y1={PAD.top}
              y2={PAD.top + plotH}
              stroke="var(--color-muted)"
              strokeWidth="1"
              strokeDasharray="2 4"
            />
          )}

          {series.map((s) => {
            const pts = s.values.map((v, i) => `${x(i)},${y(v)}`).join(" ");
            const area = `${PAD.left},${PAD.top + plotH} ${pts} ${x(n - 1)},${PAD.top + plotH}`;
            return (
              <g key={s.key}>
                <polygon points={area} fill={`url(#${gradId}-${s.key})`} />
                <polyline
                  points={pts}
                  fill="none"
                  stroke={s.color}
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {/* end marker + direct label (secondary encoding alongside colour) */}
                <circle
                  cx={x(n - 1)}
                  cy={y(s.values[n - 1])}
                  r="4.5"
                  fill={s.color}
                  stroke="var(--color-panel)"
                  strokeWidth="2"
                />
                <text
                  x={x(n - 1) + 10}
                  y={y(s.values[n - 1]) + 4}
                  className="fill-[var(--color-muted)] text-[11px] font-medium"
                >
                  {Math.round(s.values[n - 1])}
                  {unit}
                </text>
                {hover !== null && (
                  <circle
                    cx={x(hover)}
                    cy={y(s.values[hover])}
                    r="5"
                    fill={s.color}
                    stroke="var(--color-panel)"
                    strokeWidth="2"
                  />
                )}
              </g>
            );
          })}
        </svg>

        {hover !== null && (
          <div
            className="pointer-events-none absolute z-10 min-w-[9rem] -translate-x-1/2 rounded-lg border border-line bg-ink/95 px-3 py-2 shadow-xl backdrop-blur"
            style={{
              left: `${((x(hover) / W) * 100).toFixed(2)}%`,
              top: 6,
            }}
          >
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-faint">
              {labels[hover]}
            </p>
            {series.map((s) => (
              <p key={s.key} className="flex items-center gap-2 text-xs text-muted">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: s.color }}
                />
                <span className="flex-1">{s.label}</span>
                <span className="font-semibold text-text">
                  {Math.round(s.values[hover])}
                  {unit}
                </span>
              </p>
            ))}
          </div>
        )}
      </div>

      {/* legend — always present for 2+ series */}
      {!single && (
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
          {series.map((s) => (
            <span key={s.key} className="flex items-center gap-2 text-xs text-muted">
              <span className="h-0.5 w-5 rounded-full" style={{ backgroundColor: s.color }} />
              {s.label}
            </span>
          ))}
        </div>
      )}

      {tableCaption && (
        <div className="mt-3">
          <button
            type="button"
            onClick={() => setShowTable((v) => !v)}
            className="text-xs font-medium text-faint underline decoration-dotted underline-offset-4 transition-colors hover:text-lime focus-ring"
          >
            {showTable ? "Hide data table" : "View as table"}
          </button>
          {showTable && (
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[26rem] text-left text-xs">
                <caption className="sr-only">{tableCaption}</caption>
                <thead>
                  <tr className="border-b border-line text-faint">
                    <th scope="col" className="py-2 pr-3 font-medium">
                      Period
                    </th>
                    {series.map((s) => (
                      <th key={s.key} scope="col" className="py-2 pr-3 font-medium">
                        {s.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {labels.map((label, i) => (
                    <tr key={label + i} className="border-b border-line/60">
                      <th scope="row" className="py-2 pr-3 font-normal text-muted">
                        {label}
                      </th>
                      {series.map((s) => (
                        <td key={s.key} className="py-2 pr-3 text-text">
                          {Math.round(s.values[i])}
                          {unit}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ================================================================= heatmap */

export interface HeatCell {
  date: Date;
  count: number;
}

export function ActivityHeatmap({ cells, weeks = 18 }: { cells: HeatCell[]; weeks?: number }) {
  const [hover, setHover] = useState<{ cell: HeatCell; x: number; y: number } | null>(null);

  const max = Math.max(1, ...cells.map((c) => c.count));
  const columns: HeatCell[][] = [];
  for (let i = 0; i < cells.length; i += 7) columns.push(cells.slice(i, i + 7));

  const dayLabels = ["Mon", "", "Wed", "", "Fri", "", "Sun"];

  return (
    <div className="w-full">
      <div className="relative w-full max-w-full overflow-x-auto pb-1">
        <div className="flex min-w-max items-start gap-2">
          <div className="flex flex-col gap-[3px] pt-0.5">
            {dayLabels.map((d, i) => (
              <span
                key={i}
                className="flex h-3.5 items-center text-[9px] leading-none text-faint"
                style={{ minWidth: 22 }}
              >
                {d}
              </span>
            ))}
          </div>
          <div className="flex gap-[3px]">
            {columns.slice(-weeks).map((week, wi) => (
              <div key={wi} className="flex flex-col gap-[3px]">
                {week.map((cell) => (
                  <button
                    key={cell.date.toISOString()}
                    type="button"
                    aria-label={`${cell.count} session${cell.count === 1 ? "" : "s"} on ${cell.date.toDateString()}`}
                    onMouseEnter={(e) => {
                      const r = e.currentTarget.getBoundingClientRect();
                      const parent = e.currentTarget.closest(".relative")?.getBoundingClientRect();
                      setHover({
                        cell,
                        x: r.left - (parent?.left ?? 0) + r.width / 2,
                        y: r.top - (parent?.top ?? 0),
                      });
                    }}
                    onMouseLeave={() => setHover(null)}
                    onFocus={(e) => {
                      const r = e.currentTarget.getBoundingClientRect();
                      const parent = e.currentTarget.closest(".relative")?.getBoundingClientRect();
                      setHover({
                        cell,
                        x: r.left - (parent?.left ?? 0) + r.width / 2,
                        y: r.top - (parent?.top ?? 0),
                      });
                    }}
                    onBlur={() => setHover(null)}
                    className="h-3.5 w-3.5 rounded-[3px] outline-offset-2 transition-transform hover:scale-125 focus-visible:outline-2 focus-visible:outline-lime"
                    style={{ backgroundColor: heatStep(cell.count, max) }}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>

        {hover && (
          <div
            className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-lg border border-line bg-ink/95 px-2.5 py-1.5 text-[11px] whitespace-nowrap shadow-xl"
            style={{ left: hover.x, top: hover.y - 6 }}
          >
            <span className="font-semibold text-text">
              {hover.cell.count} session{hover.cell.count === 1 ? "" : "s"}
            </span>
            <span className="text-faint">
              {" · "}
              {hover.cell.date.toLocaleDateString(undefined, {
                month: "short",
                day: "numeric",
              })}
            </span>
          </div>
        )}
      </div>

      <div className="mt-3 flex items-center justify-end gap-2 text-[11px] text-faint">
        <span>Less</span>
        {HEAT_RAMP.map((c) => (
          <span
            key={c}
            className="h-3 w-3 rounded-[3px]"
            style={{ backgroundColor: c }}
            aria-hidden="true"
          />
        ))}
        <span>More</span>
      </div>
    </div>
  );
}
