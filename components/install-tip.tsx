"use client";

import { useState, useSyncExternalStore } from "react";
import { IconClose, IconDownload } from "./icons";

/**
 * Suggests adding CompX to the home screen, on phones only.
 *
 * iPhones never offer to install a web app, so they get the Share → Add to
 * Home Screen steps. Android Chrome fires `beforeinstallprompt`, which we hold
 * on to and replay from an Install button. Apps like Instagram open links in
 * their own browser, which can't install anything, so those get "open in
 * Safari/Chrome first". Nothing shows once installed (running standalone) or
 * on a computer.
 *
 * `InstallTip` is the small dismissible card on the dashboard; `InstallCta` is
 * the bigger call to action on the home page.
 */

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

type Platform = "hidden" | "ios" | "android" | "inapp";

const DISMISSED_KEY = "compx.installTip.dismissed";
const listeners = new Set<() => void>();
let deferred: InstallPromptEvent | null = null;
const notify = () => listeners.forEach((l) => l());

if (typeof window !== "undefined") {
  // Chrome can fire this before any component mounts, so listen from the start.
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as InstallPromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    notify();
  });
}

function dismissed(): boolean {
  try {
    return localStorage.getItem(DISMISSED_KEY) === "1";
  } catch {
    return false;
  }
}

/** Which install path this device has, ignoring whether the tip was dismissed. */
function platform(): Platform {
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (standalone || !window.matchMedia("(pointer: coarse)").matches) return "hidden";
  const ua = navigator.userAgent;
  if (/Instagram|FBAN|FBAV|FB_IAB|Snapchat|musical_ly|TikTok|BytedanceWebview|Line\/|LinkedInApp|Twitter/i.test(ua)) {
    return "inapp";
  }
  const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1); // iPadOS reports as a Mac
  return ios ? "ios" : "android";
}

const isIos = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

function tipSnapshot(): Platform {
  const p = platform();
  if (p === "hidden" || dismissed()) return "hidden";
  // The small tip only offers Android a one-tap install; the home-page CTA covers the rest.
  if (p === "android" && !deferred) return "hidden";
  return p;
}

/** Changes whenever the Android prompt arrives or is used, so the CTA re-renders. */
const ctaSnapshot = () => `${platform()}:${deferred ? 1 : 0}`;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

async function install() {
  if (!deferred) return;
  await deferred.prompt();
  await deferred.userChoice.catch(() => null);
  deferred = null;
  notify();
}

/* -------------------------------------------------------------- dashboard */

export function InstallTip() {
  const current = useSyncExternalStore(subscribe, tipSnapshot, () => "hidden" as Platform);
  if (current === "hidden") return null;

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISSED_KEY, "1");
    } catch {
      /* private mode: it just comes back next visit */
    }
    notify();
  };

  return (
    <div className="relative mb-5 flex items-start gap-3 rounded-2xl border border-lime/25 bg-lime/[0.05] p-4 pr-11">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icon-192.png" alt="" className="h-11 w-11 shrink-0 rounded-xl" />
      <div className="min-w-0 text-sm">
        <p className="font-semibold text-text">Add CompX to your home screen</p>
        {current === "ios" && (
          <>
            <p className="mt-1 leading-relaxed text-muted">
              In Safari, tap <span className="font-medium text-text">Share</span> <ShareGlyph /> (it may be under{" "}
              <span className="font-medium text-text">⋯</span>) then{" "}
              <span className="font-medium text-text">Add to Home Screen</span>. It opens full-screen like an app,
              ready to film at the court.
            </p>
            <StorageNote />
          </>
        )}
        {current === "inapp" && <InAppNote />}
        {current === "android" && (
          <>
            <p className="mt-1 leading-relaxed text-muted">
              Install it to open full-screen like an app, ready to film at the court.
            </p>
            <button
              type="button"
              onClick={() => void install()}
              className="mt-3 inline-flex h-9 items-center gap-2 rounded-lg bg-lime px-3.5 text-xs font-semibold text-ink focus-ring"
            >
              <IconDownload className="h-3.5 w-3.5" />
              Install app
            </button>
          </>
        )}
      </div>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss install tip"
        className="absolute top-3 right-3 grid h-7 w-7 place-items-center rounded-md text-faint hover:text-text focus-ring"
      >
        <IconClose className="h-4 w-4" />
      </button>
    </div>
  );
}

/* -------------------------------------------------------------- home page */

export function InstallCta({ className = "" }: { className?: string }) {
  const snapshot = useSyncExternalStore(subscribe, ctaSnapshot, () => "hidden:0");
  const [open, setOpen] = useState(false);
  const current = snapshot.split(":")[0] as Platform;
  if (current === "hidden") return null;

  const oneTap = current === "android" && deferred !== null;
  const onClick = () => (oneTap ? void install() : setOpen((o) => !o));

  return (
    <div
      className={`relative overflow-hidden rounded-2xl border border-lime/40 bg-gradient-to-br from-lime/[0.14] via-lime/[0.05] to-transparent p-5 shadow-[0_0_40px_-12px] shadow-lime/40 ${className}`}
    >
      <div className="flex items-center gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icon-192.png" alt="" className="h-14 w-14 shrink-0 rounded-2xl ring-1 ring-lime/30" />
        <div className="min-w-0">
          <p className="text-[11px] font-bold tracking-[0.14em] text-lime uppercase">Free app · no App Store</p>
          <p className="mt-0.5 text-lg leading-snug font-semibold text-text">Put CompX on your home screen</p>
        </div>
      </div>
      <p className="mt-3 text-sm leading-relaxed text-muted">
        One tap from your lock screen to the camera — film a rally, get your report, all full-screen like a real
        app.
      </p>

      <button
        type="button"
        onClick={onClick}
        aria-expanded={oneTap ? undefined : open}
        className="mt-4 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-lime px-5 text-[15px] font-semibold text-ink transition-transform active:scale-[0.98] focus-ring"
      >
        <IconDownload className="h-4 w-4" />
        {current === "inapp" ? "How to install" : oneTap ? "Install the app" : "Add to Home Screen"}
      </button>

      {open && !oneTap && (
        <div className="mt-4 rounded-xl border border-line bg-ink/60 p-4 text-sm">
          {current === "ios" && <IosSteps />}
          {current === "android" && <AndroidSteps />}
          {current === "inapp" && <InAppNote />}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------ shared bits */

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-lime/15 text-xs font-bold text-lime">
        {n}
      </span>
      <span className="leading-relaxed text-muted">{children}</span>
    </li>
  );
}

function IosSteps() {
  return (
    <>
      <ol className="space-y-3">
        <Step n={1}>
          In <b className="font-medium text-text">Safari</b>, tap <b className="font-medium text-text">Share</b>{" "}
          <ShareGlyph /> in the toolbar. Can&rsquo;t see it? Scroll up a little to bring the toolbar back, or tap{" "}
          <b className="font-medium text-text">⋯</b> next to the address bar first.
        </Step>
        <Step n={2}>
          Scroll down the list and tap <b className="font-medium text-text">Add to Home Screen</b>.
        </Step>
        <Step n={3}>
          Tap <b className="font-medium text-text">Add</b>. CompX is now on your home screen.
        </Step>
      </ol>
      <StorageNote />
    </>
  );
}

function AndroidSteps() {
  return (
    <ol className="space-y-3">
      <Step n={1}>
        In <b className="font-medium text-text">Chrome</b>, tap the <b className="font-medium text-text">⋮</b> menu at
        the top right.
      </Step>
      <Step n={2}>
        Tap <b className="font-medium text-text">Install app</b> (or <b className="font-medium text-text">Add to Home
        screen</b>), then confirm.
      </Step>
    </ol>
  );
}

function InAppNote() {
  const browser = typeof navigator !== "undefined" && isIos() ? "Safari" : "Chrome";
  return (
    <p className="mt-1 leading-relaxed text-muted">
      You&rsquo;re in another app&rsquo;s built-in browser, which can&rsquo;t install apps. Tap its{" "}
      <b className="font-medium text-text">⋯</b> menu and choose{" "}
      <b className="font-medium text-text">Open in {browser}</b> (or open{" "}
      <b className="font-medium text-text">compx-xi.vercel.app</b> there yourself), then add it from there.
    </p>
  );
}

function StorageNote() {
  return (
    <p className="mt-3 text-xs leading-relaxed text-faint">
      The home-screen app keeps its own storage, separate from Safari. To bring existing reports over, download a
      backup from the dashboard here, then restore it in the app.
    </p>
  );
}

/** The iOS share icon (square with an up arrow), so the instruction is easy to match. */
function ShareGlyph() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="inline h-4 w-4 -translate-y-px text-text"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-label="share icon"
      role="img"
    >
      <path d="M12 3v12M8 7l4-4 4 4" />
      <path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" />
    </svg>
  );
}
