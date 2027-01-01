"use client";

import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";
import { IconPlay, IconVideo } from "./icons";
import { loadVideo } from "@/lib/video-store";
import { BRAND } from "@/lib/viz";
import type { Analysis, PhaseNote } from "@/lib/types";

export interface SwingPlayerHandle {
  /** Pause on a moment in the clip and bring the player into view. */
  jumpTo: (timeSec: number) => void;
}

const RATING = {
  strong: { chip: "bg-mint/15 text-mint border-mint/30", dot: BRAND.mint, label: "Strong" },
  solid: { chip: "bg-lime/15 text-lime border-lime/30", dot: BRAND.lime, label: "Solid" },
  "work-on": { chip: "bg-amber/15 text-amber border-amber/30", dot: BRAND.amber, label: "Work on" },
} as const;

const SPEEDS = [0.25, 0.5, 1] as const;
const speedLabel = (s: number) => (s === 0.25 ? "¼×" : s === 0.5 ? "½×" : "1×");

type Mark = PhaseNote & { frameTimeSec: number };

/**
 * Replays the analysed part of the clip with each swing phase marked on the
 * timeline. The video comes from this device's IndexedDB; if it isn't there
 * (older report, another device, or evicted) the player explains and the
 * report's stills still tell the story.
 */
export function SwingPlayer({
  analysis,
  ref,
  onAvailable,
}: {
  analysis: Analysis;
  ref?: Ref<SwingPlayerHandle>;
  onAvailable?: (available: boolean) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const [duration, setDuration] = useState(0);
  const [time, setTime] = useState(analysis.clipStartSec ?? 0);
  const [playing, setPlaying] = useState(false);
  // Once it has played, pausing only flashes an icon instead of covering the swing.
  const [hasPlayed, setHasPlayed] = useState(false);
  const [pauseFlash, setPauseFlash] = useState(0);
  const priming = useRef(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(0.5);
  const [loop, setLoop] = useState(true);

  useEffect(() => {
    let cancelled = false;
    let created: string | null = null;
    void loadVideo(analysis.id).then((blob) => {
      if (cancelled) return;
      if (!blob) {
        setMissing(true);
        onAvailable?.(false);
        return;
      }
      created = URL.createObjectURL(blob);
      setUrl(created);
      onAvailable?.(true);
    });
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
    };
    // onAvailable is a notification only; re-running for a new callback would reload the video.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analysis.id]);

  const start = Math.max(0, analysis.clipStartSec ?? 0);
  const end =
    typeof analysis.clipEndSec === "number" && analysis.clipEndSec > start
      ? Math.min(analysis.clipEndSec, duration || analysis.clipEndSec)
      : duration;
  const span = Math.max(0.01, end - start);
  const pct = (t: number) => Math.max(0, Math.min(100, ((t - start) / span) * 100));

  const marks: Mark[] = useMemo(
    () =>
      (analysis.phases ?? [])
        .filter((p): p is Mark => typeof p.frameTimeSec === "number")
        .sort((a, b) => a.frameTimeSec - b.frameTimeSec),
    [analysis.phases],
  );

  // The phase on screen: the last one whose moment has been reached.
  let active = 0;
  marks.forEach((m, i) => {
    if (time + 0.04 >= m.frameTimeSec) active = i;
  });
  const current = marks[active];

  /* ------------------------------------------------------------ playback */

  const seek = useCallback((t: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = t;
    setTime(t);
  }, []);

  const pauseAt = useCallback(
    (t: number) => {
      videoRef.current?.pause();
      seek(t);
    },
    [seek],
  );

  useImperativeHandle(
    ref,
    () => ({
      jumpTo: (t: number) => {
        pauseAt(t);
        boxRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      },
    }),
    [pauseAt],
  );

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (!video.paused) return video.pause();
    if (video.currentTime < start || video.currentTime >= end - 0.03) video.currentTime = start;
    video.playbackRate = speed;
    void video.play().catch(() => {});
  };

  // While playing, track the playhead every frame (timeupdate is too coarse to
  // follow a swing) and wrap or stop at the end of the analysed segment.
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      const video = videoRef.current;
      if (!video) return;
      if (end && video.currentTime >= end) {
        if (loop) video.currentTime = start;
        else {
          video.pause();
          video.currentTime = end;
        }
      }
      setTime(video.currentTime);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, loop, start, end]);

  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = speed;
  }, [speed]);

  const step = (dir: 1 | -1) => {
    if (!marks.length) return;
    // From the current phase's own moment, step to its neighbour; otherwise snap to it.
    const onMark = Math.abs(time - marks[active].frameTimeSec) < 0.05;
    const target = onMark ? active + dir : dir === 1 ? active + 1 : active;
    const next = marks[Math.max(0, Math.min(marks.length - 1, target))];
    pauseAt(next.frameTimeSec);
  };

  /* --------------------------------------------------------------- views */

  if (missing) {
    return (
      <div className="flex items-start gap-3 rounded-xl border border-dashed border-line px-4 py-3 text-xs leading-relaxed text-faint">
        <IconVideo className="mt-0.5 h-4 w-4 shrink-0" />
        <p>
          The video for this report isn&apos;t on this device, so here are the frames it was based on.
          Clips are kept only on the device that analysed them (the 5 most recent), and never uploaded.
        </p>
      </div>
    );
  }

  if (!url) {
    return <div className="aspect-video w-full animate-pulse rounded-xl bg-panel-2" aria-label="Loading your clip" />;
  }

  return (
    <div ref={boxRef} className="space-y-3">
      <div className="relative overflow-hidden rounded-xl border border-line bg-black">
        <video
          ref={videoRef}
          src={`${url}#t=${start.toFixed(2)}`}
          playsInline
          muted
          preload="auto"
          onLoadedMetadata={(e) => {
            const video = e.currentTarget;
            if (Number.isFinite(video.duration)) setDuration(video.duration);
            video.currentTime = start;
            video.playbackRate = speed;
            // iPhone Safari won't paint a frame until the clip has played once.
            if (video.readyState < 2) {
              priming.current = true; // not the player's own play/pause: don't show it
              void video
                .play()
                .then(() => video.pause())
                .catch(() => {})
                .finally(() => {
                  priming.current = false;
                });
            }
          }}
          onSeeked={(e) => setTime(e.currentTarget.currentTime)}
          onPlay={() => {
            if (priming.current) return;
            setPlaying(true);
            setHasPlayed(true);
          }}
          onPause={() => {
            if (priming.current) return;
            setPlaying(false);
            if (hasPlayed) setPauseFlash((n) => n + 1);
          }}
          onClick={togglePlay}
          className="max-h-[60vh] w-full cursor-pointer object-contain"
        />
        {current && (
          <span className="pointer-events-none absolute top-3 left-3 rounded-md bg-ink/85 px-2.5 py-1 text-[11px] font-bold tracking-[0.08em] text-lime uppercase backdrop-blur">
            {current.label}
          </span>
        )}
        {!playing && !hasPlayed && (
          <span className="pointer-events-none absolute inset-0 grid place-items-center">
            <span className="grid h-14 w-14 place-items-center rounded-full bg-ink/70 text-lime backdrop-blur">
              <IconPlay className="h-6 w-6" />
            </span>
          </span>
        )}
        {!playing && hasPlayed && (
          <>
            {pauseFlash > 0 && (
              <span
                key={pauseFlash}
                className="pointer-events-none absolute inset-0 grid place-items-center [animation:flash-out_0.8s_ease-out_forwards]"
                aria-hidden="true"
              >
                <span className="grid h-14 w-14 place-items-center rounded-full bg-ink/70 text-lime backdrop-blur">
                  <PauseGlyph />
                </span>
              </span>
            )}
            <span className="pointer-events-none absolute top-3 right-3 flex items-center gap-1.5 rounded-md bg-ink/85 px-2.5 py-1 text-[11px] font-bold tracking-[0.08em] text-muted uppercase backdrop-blur">
              <PauseGlyph small />
              Paused
            </span>
          </>
        )}
      </div>

      {/* timeline: the analysed segment, with a dot for each phase */}
      <div
        role="slider"
        tabIndex={0}
        aria-label="Position in the analysed segment"
        aria-valuemin={Number(start.toFixed(2))}
        aria-valuemax={Number(end.toFixed(2))}
        aria-valuenow={Number(time.toFixed(2))}
        aria-valuetext={`${time.toFixed(1)} seconds${current ? `, ${current.label}` : ""}`}
        onPointerDown={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          pauseAt(start + ((e.clientX - box.left) / box.width) * span);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") pauseAt(Math.min(end, time + 0.05));
          if (e.key === "ArrowLeft") pauseAt(Math.max(start, time - 0.05));
        }}
        className="relative h-8 cursor-pointer touch-none focus-ring rounded-md"
      >
        <div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-panel-2" />
        <div
          className="absolute top-1/2 left-0 h-1.5 -translate-y-1/2 rounded-full bg-lime/40"
          style={{ width: `${pct(time)}%` }}
        />
        {marks.map((m) => (
          <span
            key={m.key}
            className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-panel"
            style={{ left: `${pct(m.frameTimeSec)}%`, backgroundColor: RATING[m.rating].dot }}
            aria-hidden="true"
          />
        ))}
        <span
          className="absolute top-0 bottom-0 w-0.5 -translate-x-1/2 bg-text"
          style={{ left: `${pct(time)}%` }}
          aria-hidden="true"
        />
      </div>

      {/* controls */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={togglePlay}
          className="h-9 rounded-lg bg-lime px-3.5 text-xs font-semibold text-ink focus-ring"
        >
          {playing ? "Pause" : "Play"}
        </button>
        {marks.length > 0 && (
          <>
            <button
              type="button"
              onClick={() => step(-1)}
              aria-label="Previous phase"
              className="h-9 rounded-lg border border-line bg-panel-2 px-3 text-xs text-muted hover:text-lime focus-ring"
            >
              ◀ Phase
            </button>
            <button
              type="button"
              onClick={() => step(1)}
              aria-label="Next phase"
              className="h-9 rounded-lg border border-line bg-panel-2 px-3 text-xs text-muted hover:text-lime focus-ring"
            >
              Phase ▶
            </button>
          </>
        )}
        <div className="flex overflow-hidden rounded-lg border border-line" role="group" aria-label="Playback speed">
          {SPEEDS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSpeed(s)}
              aria-pressed={speed === s}
              className={`h-9 px-3 text-xs font-medium focus-ring ${
                speed === s ? "bg-lime text-ink" : "bg-panel-2 text-muted hover:text-lime"
              }`}
            >
              {speedLabel(s)}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setLoop((l) => !l)}
          aria-pressed={loop}
          className={`h-9 rounded-lg border px-3 text-xs font-medium focus-ring ${
            loop ? "border-lime/50 bg-lime/10 text-lime" : "border-line bg-panel-2 text-muted"
          }`}
        >
          Loop
        </button>
        <span className="ml-auto font-mono text-xs text-faint tabular-nums">
          {time.toFixed(1)}s · clip {start.toFixed(1)}–{end.toFixed(1)}s
        </span>
      </div>

      {/* jump straight to a phase */}
      {marks.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {marks.map((m, i) => (
            <button
              key={m.key}
              type="button"
              onClick={() => pauseAt(m.frameTimeSec)}
              aria-pressed={i === active}
              className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs transition-colors focus-ring ${
                i === active ? "border-lime bg-lime/10 text-text" : "border-line bg-panel text-muted hover:border-lime"
              }`}
            >
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: RATING[m.rating].dot }} aria-hidden="true" />
              {m.label}
              <span className="text-faint tabular-nums">{m.frameTimeSec.toFixed(1)}s</span>
            </button>
          ))}
        </div>
      )}

      {/* what the coach said about the phase on screen */}
      {current && (
        <div className="rounded-xl border border-line bg-panel-2 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-semibold text-text">{current.label}</p>
            <span
              className={`rounded-md border px-2 py-0.5 text-[10px] font-bold tracking-[0.08em] uppercase ${RATING[current.rating].chip}`}
            >
              {RATING[current.rating].label}
            </span>
          </div>
          <p className="mt-1 text-[13px] leading-relaxed text-muted">{current.observation}</p>
          {current.fix?.trim() && <p className="mt-1.5 text-[13px] leading-relaxed text-text">Fix: {current.fix}</p>}
        </div>
      )}
    </div>
  );
}

function PauseGlyph({ small = false }: { small?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className={small ? "h-3 w-3" : "h-6 w-6"} fill="currentColor" aria-hidden="true">
      <rect x="6" y="5" width="4" height="14" rx="1" />
      <rect x="14" y="5" width="4" height="14" rx="1" />
    </svg>
  );
}
