"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useStore } from "@/lib/storage";
import {
  IconArrowRight,
  IconChat,
  IconClose,
  IconCompare,
  IconGrid,
  IconMenu,
  IconPlus,
  IconSpark,
  IconTrend,
  IconUpload,
  IconUser,
  IconVideo,
  Logo,
} from "./icons";
import { ButtonLink } from "./ui";

const NAV = [
  { href: "/dashboard", label: "Dashboard", Icon: IconGrid },
  { href: "/upload", label: "Upload Video", Icon: IconUpload },
  { href: "/analysis", label: "Video Analysis", Icon: IconVideo },
  { href: "/coach", label: "AI Coach Chat", Icon: IconChat },
  { href: "/performance", label: "Performance", Icon: IconTrend },
  { href: "/compare", label: "Compare Reports", Icon: IconCompare },
  { href: "/streaks", label: "Streaks & Progress", Icon: IconSpark },
] as const;

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="flex flex-col gap-1">
      {NAV.map(({ href, label, Icon }) => {
        const active = pathname === href;
        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={`group flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm transition-all duration-200 focus-ring ${
              active
                ? "bg-lime/10 font-semibold text-lime"
                : "text-muted hover:bg-panel hover:text-text"
            }`}
          >
            <Icon
              className={`h-[18px] w-[18px] shrink-0 transition-transform duration-200 ${
                active ? "text-lime" : "text-faint group-hover:text-text group-hover:scale-110"
              }`}
            />
            <span className="truncate">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

function UserCard({ onNavigate }: { onNavigate?: () => void }) {
  const { store } = useStore();
  const profile = store.profile;

  return (
    <div className="rounded-2xl border border-line bg-panel p-3">
      <div className="flex items-center gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-panel-2 text-faint">
          <IconUser className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-text">
            {profile ? profile.name : "Guest player"}
          </p>
          <p className="truncate text-[11px] text-faint">
            {profile ? profile.level : "Progress not saved"}
          </p>
        </div>
      </div>
      <Link
        href="/dashboard#profile"
        onClick={onNavigate}
        className="mt-3 flex items-center justify-between rounded-lg bg-lime/10 px-3 py-2 text-xs font-semibold text-lime transition-colors hover:bg-lime hover:text-ink focus-ring"
      >
        {profile ? "Manage profile" : "Save my progress"}
        <IconArrowRight className="h-3.5 w-3.5" />
      </Link>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  // Every link inside the drawer closes it via onNavigate, so no
  // close-on-route-change effect is needed here.
  const [open, setOpen] = useState(false);

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <div className="min-h-dvh lg:flex">
      {/* desktop sidebar */}
      <aside className="sticky top-0 hidden h-dvh w-[260px] shrink-0 flex-col justify-between border-r border-line bg-panel-2 p-5 lg:flex">
        <div>
          <Link href="/" className="mb-8 inline-flex focus-ring">
            <Logo />
          </Link>
          <NavList />
        </div>
        <UserCard />
      </aside>

      {/* mobile header */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-ink/90 px-4 py-3 backdrop-blur lg:hidden">
        <Link href="/" className="focus-ring">
          <Logo compact />
        </Link>
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open menu"
          aria-expanded={open}
          className="grid h-10 w-10 place-items-center rounded-lg border border-line text-muted transition-colors hover:border-lime hover:text-lime focus-ring"
        >
          <IconMenu />
        </button>
      </header>

      {/* mobile drawer */}
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            aria-label="Close menu"
            onClick={() => setOpen(false)}
            className="absolute inset-0 bg-ink/80 backdrop-blur-sm"
          />
          <div className="animate-rise absolute inset-y-0 left-0 flex w-[82%] max-w-[300px] flex-col justify-between border-r border-line bg-panel-2 p-5">
            <div>
              <div className="mb-7 flex items-center justify-between">
                <Logo />
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close menu"
                  className="grid h-9 w-9 place-items-center rounded-lg text-muted transition-colors hover:text-lime focus-ring"
                >
                  <IconClose />
                </button>
              </div>
              <NavList onNavigate={() => setOpen(false)} />
            </div>
            <UserCard onNavigate={() => setOpen(false)} />
          </div>
        </div>
      )}

      <main className="min-w-0 flex-1 pb-16">{children}</main>
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-7 border-b border-line pb-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight text-text sm:text-[28px]">{title}</h1>
          {subtitle && <p className="mt-1.5 text-sm text-muted">{subtitle}</p>}
        </div>
        {/* The wrappers carry the responsive display switch: `hidden` on the
            button itself would lose to `inline-flex` in its own base class. */}
        <div className="flex shrink-0 items-center gap-2">
          {action}
          <div className="hidden sm:block">
            <ButtonLink href="/upload" size="md">
              <IconPlus className="h-4 w-4" />
              Analyze New Footage
            </ButtonLink>
          </div>
        </div>
      </div>
      <div className="mt-4 sm:hidden">
        <ButtonLink href="/upload" size="md" className="w-full">
          <IconPlus className="h-4 w-4" />
          Analyze New Footage
        </ButtonLink>
      </div>
    </div>
  );
}
