"use client";

import { useSyncExternalStore } from "react";
import { IconClose, IconDownload } from "./icons";

/**
 * Suggests adding CompX to the home screen, on phones only.
 *
 * iPhones never offer to install a web app, so they get the Share → Add to
 * Home Screen steps. Android Chrome fires `beforeinstallprompt`, which we hold
 * on to and replay from an Install button. Hidden once installed (running
 * standalone) or after the player dismisses it.
 */

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

type Mode = "hidden" | "ios" | "android";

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

function mode(): Mode {
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (standalone || dismissed() || !window.matchMedia("(pointer: coarse)").matches) return "hidden";
  const ios =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1); // iPadOS reports as a Mac
  if (ios) return "ios";
  return deferred ? "android" : "hidden";
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function InstallTip() {
  const current = useSyncExternalStore(subscribe, mode, () => "hidden" as Mode);
  if (current === "hidden") return null;

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISSED_KEY, "1");
    } catch {
      /* private mode: it just comes back next visit */
    }
    notify();
  };

  const install = async () => {
    if (!deferred) return;
    await deferred.prompt();
    await deferred.userChoice.catch(() => null);
    deferred = null;
    notify();
  };

  return (
    <div className="relative mb-5 flex items-start gap-3 rounded-2xl border border-lime/25 bg-lime/[0.05] p-4 pr-11">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icon-192.png" alt="" className="h-11 w-11 shrink-0 rounded-xl" />
      <div className="min-w-0 text-sm">
        <p className="font-semibold text-text">Add CompX to your home screen</p>
        {current === "ios" ? (
          <>
            <p className="mt-1 leading-relaxed text-muted">
              Tap <span className="font-medium text-text">Share</span>{" "}
              <ShareGlyph /> then <span className="font-medium text-text">Add to Home Screen</span>. It opens
              full-screen like an app, ready to film at the court.
            </p>
            <p className="mt-2 text-xs leading-relaxed text-faint">
              The home-screen app keeps its own storage, separate from Safari. To bring your reports over,
              download a backup here, then restore it in the app.
            </p>
          </>
        ) : (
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
