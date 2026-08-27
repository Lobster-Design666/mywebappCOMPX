"use client";

import Link, { type LinkProps } from "next/link";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import type { Band } from "@/lib/types";
import { BAND_LABEL } from "@/lib/types";

/* ---------------------------------------------------------------- buttons */

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md" | "lg";

const VARIANT: Record<Variant, string> = {
  primary:
    "bg-lime text-ink font-semibold hover:bg-white hover:shadow-[0_0_28px_-6px_var(--color-lime)] active:scale-[0.98]",
  secondary:
    "bg-panel-2 text-text border border-line hover:border-lime hover:text-lime active:scale-[0.98]",
  ghost: "text-muted hover:text-text hover:bg-panel-2 active:scale-[0.98]",
  danger:
    "bg-transparent text-amber border border-line hover:border-amber hover:bg-amber/10 active:scale-[0.98]",
};

const SIZE: Record<Size, string> = {
  sm: "h-9 px-3.5 text-[13px] gap-1.5 rounded-lg",
  md: "h-11 px-5 text-sm gap-2 rounded-xl",
  lg: "h-13 px-6 text-[15px] gap-2.5 rounded-xl",
};

const BASE =
  "inline-flex items-center justify-center whitespace-nowrap transition-all duration-200 focus-ring disabled:pointer-events-none disabled:opacity-45";

export function Button({
  variant = "primary",
  size = "md",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size }) {
  return <button className={`${BASE} ${VARIANT[variant]} ${SIZE[size]} ${className}`} {...props} />;
}

export function ButtonLink({
  variant = "primary",
  size = "md",
  className = "",
  children,
  ...props
}: LinkProps & { variant?: Variant; size?: Size; className?: string; children: ReactNode }) {
  return (
    <Link className={`${BASE} ${VARIANT[variant]} ${SIZE[size]} ${className}`} {...props}>
      {children}
    </Link>
  );
}

/* ------------------------------------------------------------------ cards */

export function Card({
  className = "",
  children,
  as: Tag = "div",
  id,
}: {
  className?: string;
  children: ReactNode;
  as?: "div" | "section" | "article" | "li";
  id?: string;
}) {
  return (
    <Tag id={id} className={`card p-5 sm:p-6 ${className}`}>
      {children}
    </Tag>
  );
}

export function SectionTitle({
  title,
  hint,
  action,
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="text-base font-semibold tracking-tight text-text sm:text-lg">{title}</h2>
        {hint && <p className="mt-0.5 text-[13px] text-faint">{hint}</p>}
      </div>
      {action}
    </div>
  );
}

/* ----------------------------------------------------------------- badges */

const BAND_STYLE: Record<Band, string> = {
  elite: "bg-mint/15 text-mint border-mint/30",
  good: "bg-lime/15 text-lime border-lime/30",
  developing: "bg-cyan/15 text-cyan border-cyan/30",
  "needs-work": "bg-amber/15 text-amber border-amber/30",
};

export function BandBadge({ band }: { band: Band }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.09em] ${BAND_STYLE[band]}`}
    >
      {BAND_LABEL[band]}
    </span>
  );
}

export function Pill({
  children,
  tone = "muted",
}: {
  children: ReactNode;
  tone?: "lime" | "mint" | "muted";
}) {
  const tones = {
    lime: "border-lime/35 bg-lime/10 text-lime",
    mint: "border-mint/35 bg-mint/10 text-mint",
    muted: "border-line bg-panel-2 text-muted",
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

/* ------------------------------------------------------------- score ring */

export function ScoreRing({
  value,
  size = 96,
  label,
}: {
  value: number;
  size?: number;
  label?: string;
}) {
  const stroke = size >= 80 ? 8 : 6;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, value));
  const offset = circumference * (1 - clamped / 100);
  const color =
    clamped >= 88 ? "var(--color-mint)" : clamped >= 74 ? "var(--color-lime)" : clamped >= 58 ? "var(--color-cyan)" : "var(--color-amber)";

  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" role="img" aria-label={`Score ${clamped} out of 100`}>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--color-line)"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{ transition: "stroke-dashoffset 900ms cubic-bezier(0.16,1,0.3,1)" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span
          className="font-semibold leading-none tracking-tight"
          style={{ color, fontSize: size * 0.3 }}
        >
          {clamped}
        </span>
        {label && (
          <span className="mt-1 text-[9px] font-semibold uppercase tracking-[0.12em] text-faint">
            {label}
          </span>
        )}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- meters */

export function Meter({
  value,
  max = 100,
  color = "var(--color-lime)",
  className = "",
}: {
  value: number;
  max?: number;
  color?: string;
  className?: string;
}) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div className={`h-2 w-full overflow-hidden rounded-full bg-line ${className}`}>
      <div
        className="h-full rounded-full"
        style={{
          width: `${pct}%`,
          backgroundColor: color,
          transition: "width 800ms cubic-bezier(0.16,1,0.3,1)",
        }}
      />
    </div>
  );
}

/* --------------------------------------------------------- empty & notice */

export function EmptyState({
  icon,
  title,
  body,
  action,
}: {
  icon: ReactNode;
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-line px-6 py-14 text-center">
      <div className="mb-4 grid h-14 w-14 place-items-center rounded-full bg-panel-2 text-faint">
        {icon}
      </div>
      <h3 className="text-base font-semibold text-text">{title}</h3>
      <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-faint">{body}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Notice({
  children,
  tone = "info",
  icon,
}: {
  children: ReactNode;
  tone?: "info" | "warn";
  icon?: ReactNode;
}) {
  const tones = {
    info: "border-cyan/30 bg-cyan/5 text-cyan",
    warn: "border-amber/30 bg-amber/5 text-amber",
  };
  return (
    <div className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-[13px] ${tones[tone]}`}>
      {icon && <span className="mt-px shrink-0">{icon}</span>}
      <p className="leading-relaxed">{children}</p>
    </div>
  );
}
