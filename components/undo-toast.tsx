"use client";

import { useEffect, useRef } from "react";
import { IconTrash } from "./icons";

/**
 * A bottom-of-screen "Deleted · Undo" bar that gives up after `durationMs`.
 * Key it by the thing it's about so a new deletion restarts the countdown.
 */
export function UndoToast({
  message,
  onUndo,
  onExpire,
  durationMs = 8000,
}: {
  message: string;
  onUndo: () => void;
  onExpire: () => void;
  durationMs?: number;
}) {
  // The latest callback, so re-renders don't restart the countdown.
  const expire = useRef(onExpire);
  useEffect(() => {
    expire.current = onExpire;
  }, [onExpire]);

  useEffect(() => {
    const timer = window.setTimeout(() => expire.current(), durationMs);
    return () => window.clearTimeout(timer);
  }, [durationMs]);

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center px-4">
      <div
        role="status"
        className="pointer-events-auto relative flex w-full max-w-md items-center gap-3 overflow-hidden rounded-xl border border-line bg-panel px-4 py-3 shadow-[0_10px_40px_rgba(0,0,0,0.5)]"
      >
        <IconTrash className="h-4 w-4 shrink-0 text-faint" />
        <p className="min-w-0 flex-1 truncate text-sm text-text">{message}</p>
        <button
          type="button"
          onClick={onUndo}
          className="shrink-0 rounded-lg px-3 py-1.5 text-sm font-semibold text-lime hover:bg-lime/10 focus-ring"
        >
          Undo
        </button>
        <span
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-0.5 origin-left bg-lime/60"
          style={{ animation: `countdown ${durationMs}ms linear forwards` }}
        />
      </div>
    </div>
  );
}
