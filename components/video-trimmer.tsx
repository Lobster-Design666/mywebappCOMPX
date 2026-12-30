"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button, Notice, Pill } from "./ui";
import { IconAlert, IconCheck, IconClose, IconInfo, IconPlay, IconSpinner, IconTarget } from "./icons";
import { formatDuration } from "@/lib/format";

/** Twelve frames across this span land roughly 0.4 s apart: close enough to follow one swing. */
const IDEAL_MAX = 5;
const MIN_SPAN = 0.6;
const STRIP_COUNT = 12;

interface Props {
  file: File;
  onConfirm: (startSec: number, endSec: number) => void;
  onCancel: () => void;
}

type Handle = "start" | "end" | "playhead";

export function VideoTrimmer({ file, onConfirm, onCancel }: Props) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const dragging = useRef<Handle | null>(null);

  /** Seek coalescing: browsers drop rapid currentTime writes, which is why the
   *  preview froze while dragging. We keep only the newest target and issue it
   *  once the in-flight seek reports back. */
  const pendingSeek = useRef<number | null>(null);
  const seekInFlight = useRef(false);
  /** Where the current drag last put the playhead, for the exact seek on release. */
  const dragTarget = useRef<number | null>(null);
  const seekWatchdog = useRef<number | null>(null);
  /** Suppresses the auto-stop check while we rewind, so the rAF loop cannot
   *  immediately re-pause playback that has just been restarted. */
  const stopping = useRef(false);

  const [url] = useState(() => URL.createObjectURL(file));
  const [duration, setDuration] = useState(0);
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(0);
  const [playhead, setPlayhead] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [strip, setStrip] = useState<string[]>([]);
  /** True once the preview has painted a frame. */
  const [frameReady, setFrameReady] = useState(false);
  /** Set if no frame has painted after a few seconds, to explain the black box. */
  const [slowPreview, setSlowPreview] = useState(false);

  // Revoke one tick after unmount rather than immediately. React's dev-mode
  // double mount (mount → cleanup → mount) cancels the pending revoke, so the
  // <video> is never left pointing at a dead URL; a real unmount still frees it.
  const revokeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    clearTimeout(revokeTimer.current);
    return () => {
      revokeTimer.current = setTimeout(() => URL.revokeObjectURL(url), 0);
    };
  }, [url]);

  /* ------------------------------------------------------- seek coalescing */

  const flushSeek = useCallback(() => {
    const video = videoRef.current;
    if (!video || seekInFlight.current) return;
    const target = pendingSeek.current;
    if (target === null) return;
    pendingSeek.current = null;
    seekInFlight.current = true;

    // Watchdog: some files never fire `seeked`. Without this the in-flight flag
    // stays set forever and every later scrub is silently dropped — which looks
    // exactly like a frozen preview.
    if (seekWatchdog.current !== null) window.clearTimeout(seekWatchdog.current);
    seekWatchdog.current = window.setTimeout(() => {
      // Retry inline rather than recursing into flushSeek, which would be a
      // self-reference the React compiler rejects.
      seekInFlight.current = false;
      const next = pendingSeek.current;
      const el = videoRef.current;
      if (el && next !== null) {
        pendingSeek.current = null;
        seekInFlight.current = true;
        try {
          el.currentTime = next;
        } catch {
          seekInFlight.current = false;
        }
      }
    }, 1200);

    try {
      // While a handle is being dragged, jump to the nearest keyframe where the
      // browser offers it (Safari): phone recordings take a long time to seek
      // exactly, so exact seeks lag far behind the finger. Letting go issues an
      // exact seek (see the pointerup handler).
      if (dragging.current !== null && typeof video.fastSeek === "function") video.fastSeek(target);
      else video.currentTime = target;
    } catch {
      seekInFlight.current = false;
    }
  }, []);

  const requestSeek = useCallback(
    (time: number) => {
      pendingSeek.current = Math.max(0, Math.min(time, Math.max(0, duration - 0.02)));
      flushSeek();
    },
    [duration, flushSeek],
  );

  const onSeeked = useCallback(() => {
    if (seekWatchdog.current !== null) {
      window.clearTimeout(seekWatchdog.current);
      seekWatchdog.current = null;
    }
    seekInFlight.current = false;
    flushSeek(); // a newer target may have arrived mid-seek
    const video = videoRef.current;
    if (video) setPlayhead(video.currentTime);
  }, [flushSeek]);

  /** Seeks and resolves once the frame has actually landed (or we give up). */
  const seekAndSettle = useCallback(
    (time: number) =>
      new Promise<void>((resolve) => {
        const video = videoRef.current;
        if (!video) return resolve();
        const timer = window.setTimeout(finish, 1500);
        function finish() {
          window.clearTimeout(timer);
          video?.removeEventListener("seeked", finish);
          resolve();
        }
        video.addEventListener("seeked", finish);
        seekInFlight.current = false;
        pendingSeek.current = time;
        flushSeek();
      }),
    [flushSeek],
  );

  /* ------------------------------------------------------------- metadata */

  const onLoaded = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    const d = Number.isFinite(video.duration) ? video.duration : 0;
    if (!d) {
      setError("Your browser could not read this clip's length. You can still analyse the whole thing.");
      return;
    }
    setDuration(d);
    const span = Math.min(d, IDEAL_MAX * 0.8);
    const s = Math.max(0, d / 2 - span / 2);
    setStart(s);
    setEnd(Math.min(d, s + span));
    setPlayhead(s);
    pendingSeek.current = s;
    flushSeek();

    // iPhone Safari won't decode or paint frames of a just-recorded clip until it
    // has played once: the preview stays black, and later seeks while paused don't
    // repaint either, so scrubbing shows a stale frame. A muted play-then-pause
    // wakes the decoder (muted inline play is allowed); harmless elsewhere.
    video
      .play()
      .then(() => {
        video.pause();
        // Playing nudged the position; put it back on the in-point.
        pendingSeek.current = s;
        flushSeek();
      })
      .catch(() => {});
  }, [flushSeek]);

  useEffect(() => {
    if (frameReady) return;
    const timer = window.setTimeout(() => setSlowPreview(true), 6000);
    return () => window.clearTimeout(timer);
  }, [frameReady]);

  /* --------------------------------------------------------- filmstrip ---- */
  /* Built on a second, hidden video element so it never competes with the
     preview's currentTime. Best effort: if the file will not scrub, we simply
     show no strip and the timeline still works. */

  useEffect(() => {
    if (!duration) return;
    let cancelled = false;
    const scratch = document.createElement("video");
    scratch.src = url;
    scratch.muted = true;
    scratch.playsInline = true;
    scratch.preload = "auto";

    const seekScratch = (t: number) =>
      new Promise<boolean>((resolve) => {
        const timer = setTimeout(() => resolve(false), 2500);
        const done = () => {
          clearTimeout(timer);
          scratch.removeEventListener("seeked", done);
          resolve(true);
        };
        scratch.addEventListener("seeked", done);
        try {
          scratch.currentTime = t;
        } catch {
          clearTimeout(timer);
          resolve(false);
        }
      });

    (async () => {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 8000);
        scratch.addEventListener(
          "loadeddata",
          () => {
            clearTimeout(timer);
            resolve();
          },
          { once: true },
        );
        scratch.addEventListener("error", () => {
          clearTimeout(timer);
          resolve();
        });
      });
      if (cancelled || !scratch.videoWidth) return;

      const canvas = document.createElement("canvas");
      const h = 64;
      canvas.height = h;
      canvas.width = Math.max(1, Math.round((scratch.videoWidth / scratch.videoHeight) * h));
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const shots: string[] = [];
      for (let i = 0; i < STRIP_COUNT; i++) {
        if (cancelled) return;
        const t = (duration * (i + 0.5)) / STRIP_COUNT;
        const ok = await seekScratch(t);
        if (!ok) break;
        try {
          ctx.drawImage(scratch, 0, 0, canvas.width, canvas.height);
          shots.push(canvas.toDataURL("image/jpeg", 0.5));
          if (!cancelled) setStrip([...shots]);
        } catch {
          break;
        }
      }
    })();

    return () => {
      cancelled = true;
      scratch.removeAttribute("src");
      scratch.load();
    };
  }, [duration, url]);

  /* --------------------------------------------------------- drag handling */

  const ratioFromEvent = useCallback((clientX: number) => {
    const track = trackRef.current;
    if (!track) return 0;
    const rect = track.getBoundingClientRect();
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  }, []);

  const applyDrag = useCallback(
    (handle: Handle, time: number) => {
      if (handle === "start") {
        const next = Math.max(0, Math.min(time, end - MIN_SPAN));
        dragTarget.current = next;
        setStart(next);
        setPlayhead(next);
        requestSeek(next);
      } else if (handle === "end") {
        const next = Math.min(duration, Math.max(time, start + MIN_SPAN));
        dragTarget.current = next;
        setEnd(next);
        setPlayhead(next);
        requestSeek(next);
      } else {
        const next = Math.max(0, Math.min(duration, time));
        dragTarget.current = next;
        setPlayhead(next);
        requestSeek(next);
      }
    },
    [duration, end, requestSeek, start],
  );

  useEffect(() => {
    const move = (e: PointerEvent) => {
      if (!dragging.current) return;
      e.preventDefault();
      // Dragging always pauses, otherwise playback fights the scrub.
      const video = videoRef.current;
      if (video && !video.paused) video.pause();
      applyDrag(dragging.current, ratioFromEvent(e.clientX) * duration);
    };
    const up = () => {
      if (dragging.current === null) return;
      dragging.current = null;
      // Land exactly where the finger stopped (the drag may have used keyframe seeks).
      if (dragTarget.current !== null) {
        pendingSeek.current = dragTarget.current;
        dragTarget.current = null;
        flushSeek();
      }
    };
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [applyDrag, duration, flushSeek, ratioFromEvent]);

  /**
   * Returns the playhead to the in-point. Some containers (notably anything
   * MediaRecorder produced, and a few phone exports) simply refuse to seek —
   * `seeking` stays true forever. Reloading the element is the one reliable way
   * back to the start, so fall back to that when the seek plainly did not take.
   */
  const rewind = useCallback(async () => {
    const video = videoRef.current;
    if (!video) return;

    await seekAndSettle(start);
    if (Math.abs(video.currentTime - start) > 0.35) {
      video.load();
      await new Promise<void>((resolve) => {
        const timer = window.setTimeout(resolve, 1500);
        video.addEventListener(
          "loadeddata",
          () => {
            window.clearTimeout(timer);
            resolve();
          },
          { once: true },
        );
      });
      if (start > 0.05) await seekAndSettle(start);
    }
    setPlayhead(videoRef.current?.currentTime ?? start);
  }, [seekAndSettle, start]);

  /** The browser auto-pauses at the natural end of the file, so the rAF check
   *  above never sees it. Rewind here too, or a whole-clip selection plays once
   *  and then refuses to play again. */
  const onEnded = useCallback(() => {
    stopping.current = true;
    void rewind().then(() => {
      stopping.current = false;
    });
  }, [rewind]);

  /**
   * Backup for the out-point check. requestAnimationFrame is throttled in
   * background tabs (and suppressed entirely under some automation clocks),
   * whereas `timeupdate` keeps firing. The shared `stopping` guard means
   * whichever gets there first wins and the other is a no-op.
   */
  const onTimeUpdate = useCallback(() => {
    const video = videoRef.current;
    if (!video || video.paused || stopping.current) return;
    setPlayhead(video.currentTime);
    if (video.currentTime >= end - 0.02) {
      stopping.current = true;
      video.pause();
      void rewind().then(() => {
        stopping.current = false;
      });
    }
  }, [end, rewind]);

  /* ---------------------------------------------------------- play control */
  /* A rAF loop drives the playhead instead of `timeupdate`. The old code
     paused on a stale timeupdate whose currentTime was still past the out
     point, which is why playback stuck after one pass. Checking `paused` and
     `seeking` here makes that race impossible. */

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const video = videoRef.current;
      if (video && !video.paused && !stopping.current) {
        if (!video.seeking) setPlayhead(video.currentTime);
        // Deliberately not gated on `seeking`: a file stuck mid-seek must still
        // be stoppable at the out-point.
        if (video.currentTime >= end - 0.02) {
          stopping.current = true;
          video.pause();
          void rewind().then(() => {
            stopping.current = false;
          });
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [end, rewind]);


  async function togglePlay() {
    const video = videoRef.current;
    if (!video) return;

    if (!video.paused) {
      video.pause();
      return;
    }

    // Rewind to the in-point whenever we're outside the selection, and wait for
    // the seek to land before calling play() — playing mid-seek, or playing
    // while still parked past the out-point, is what made it appear stuck.
    if (playhead < start - 0.05 || playhead >= end - 0.05) {
      stopping.current = true;
      await rewind();
    } else if (video.seeking || Math.abs(video.currentTime - playhead) > 0.1) {
      // A slow seek (phone recordings) may still be on its way to where the
      // playhead was dragged; playing now would start from the old spot.
      stopping.current = true;
      await seekAndSettle(playhead);
    }

    try {
      await video.play();
    } catch {
      setPlaying(false);
    } finally {
      stopping.current = false;
    }
  }

  const span = Math.max(0, end - start);
  const pct = (t: number) => (duration ? (t / duration) * 100 : 0);
  const tooLong = span > IDEAL_MAX;
  const inSelection = playhead >= start - 0.05 && playhead <= end + 0.05;

  return (
    <div className="space-y-4">
      {/* ---------------------------------------------------------- preview */}
      <div className="relative overflow-hidden rounded-2xl border border-line bg-black">
        <video
          ref={videoRef}
          // The #t fragment nudges Safari into decoding a first frame to show.
          src={`${url}#t=0.001`}
          playsInline
          muted
          preload="auto"
          onLoadedMetadata={onLoaded}
          onLoadedData={() => setFrameReady(true)}
          onSeeked={(e) => {
            if (e.currentTarget.readyState >= 2) setFrameReady(true);
            onSeeked();
          }}
          onEnded={onEnded}
          onTimeUpdate={onTimeUpdate}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onClick={() => void togglePlay()}
          onError={() =>
            setError(
              "Your browser cannot preview this file, but analysis uses a different code path, so it may still work.",
            )
          }
          className="max-h-[46vh] w-full cursor-pointer bg-black object-contain"
        />

        {!frameReady && !error && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center p-6 text-center">
            {slowPreview ? (
              <p className="max-w-xs text-sm leading-relaxed text-muted">
                The preview isn&apos;t showing on this device, but the clip can still be analysed. Set
                your selection below and tap <span className="text-text">Analyse this segment</span>.
              </p>
            ) : (
              <span className="flex items-center gap-2 text-sm text-muted">
                <IconSpinner className="h-4 w-4" />
                Loading preview…
              </span>
            )}
          </div>
        )}

        {/* live position readout, so you always know where the frame sits */}
        <div className="pointer-events-none absolute top-3 left-3 flex items-center gap-2">
          <span className="rounded-md bg-ink/85 px-2.5 py-1 font-mono text-xs text-text backdrop-blur">
            {formatDuration(playhead)} / {formatDuration(duration)}
          </span>
          <span
            className={`rounded-md px-2.5 py-1 text-[10px] font-bold tracking-[0.08em] uppercase backdrop-blur ${
              inSelection ? "bg-lime/90 text-ink" : "bg-ink/85 text-faint"
            }`}
          >
            {inSelection ? "In selection" : "Outside selection"}
          </span>
        </div>

        {!playing && (
          <button
            type="button"
            onClick={() => void togglePlay()}
            aria-label="Play selection"
            className="absolute inset-0 grid place-items-center bg-ink/25 transition-colors hover:bg-ink/10 focus-ring"
          >
            <span className="grid h-14 w-14 place-items-center rounded-full bg-lime text-ink shadow-xl">
              <IconPlay className="h-6 w-6" />
            </span>
          </button>
        )}
      </div>

      {error && (
        <Notice tone="warn" icon={<IconAlert className="h-4 w-4" />}>
          {error}
        </Notice>
      )}

      {/* --------------------------------------------------------- timeline */}
      <div className="rounded-2xl border border-line bg-panel p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void togglePlay()}
              aria-label={playing ? "Pause" : "Play selection"}
            >
              {playing ? <IconClose className="h-4 w-4" /> : <IconPlay className="h-4 w-4" />}
              {playing ? "Pause" : "Play selection"}
            </Button>
            <Pill tone={tooLong ? "muted" : "lime"}>{formatDuration(span)} selected</Pill>
          </div>
          <span className="font-mono text-xs text-faint">
            {formatDuration(start)} → {formatDuration(end)}
          </span>
        </div>

        <div
          ref={trackRef}
          className="relative h-16 touch-none overflow-hidden rounded-xl bg-panel-2 select-none"
          onPointerDown={(e) => {
            dragging.current = "playhead";
            const video = videoRef.current;
            if (video && !video.paused) video.pause();
            applyDrag("playhead", ratioFromEvent(e.clientX) * duration);
          }}
        >
          {/* filmstrip — see the whole clip at a glance */}
          {strip.length > 0 && (
            <div className="absolute inset-0 flex opacity-70" aria-hidden="true">
              {strip.map((src, i) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={i}
                  src={src}
                  alt=""
                  className="h-full flex-1 object-cover"
                  style={{ minWidth: 0 }}
                  draggable={false}
                />
              ))}
            </div>
          )}

          {/* dim what falls outside the selection */}
          <div className="absolute inset-y-0 left-0 bg-ink/75" style={{ width: `${pct(start)}%` }} />
          <div className="absolute inset-y-0 right-0 bg-ink/75" style={{ width: `${100 - pct(end)}%` }} />
          <div
            className="pointer-events-none absolute inset-y-0 border-y-2 border-lime"
            style={{ left: `${pct(start)}%`, width: `${Math.max(0, pct(end) - pct(start))}%` }}
          />

          {/* playhead */}
          <div
            className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-white shadow-[0_0_6px_rgba(255,255,255,0.9)]"
            style={{ left: `${pct(playhead)}%` }}
          />

          {/* handles */}
          {(["start", "end"] as const).map((which) => (
            <button
              key={which}
              type="button"
              aria-label={which === "start" ? "Selection start" : "Selection end"}
              onPointerDown={(e) => {
                e.stopPropagation();
                dragging.current = which;
                const video = videoRef.current;
                if (video && !video.paused) video.pause();
              }}
              className="absolute top-0 bottom-0 z-20 flex w-8 -translate-x-1/2 cursor-ew-resize items-center justify-center focus-ring"
              style={{ left: `${pct(which === "start" ? start : end)}%` }}
            >
              <span className="h-full w-1.5 rounded-full bg-lime shadow-[0_0_10px_rgba(195,255,0,0.6)]" />
            </button>
          ))}
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => applyDrag("start", playhead)} disabled={playhead >= end - MIN_SPAN}>
            Set start here
          </Button>
          <Button variant="secondary" size="sm" onClick={() => applyDrag("end", playhead)} disabled={playhead <= start + MIN_SPAN}>
            Set end here
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setStart(0);
              setEnd(duration);
              setPlayhead(0);
              requestSeek(0);
            }}
          >
            Whole clip
          </Button>
        </div>
      </div>

      {tooLong ? (
        <Notice icon={<IconInfo className="h-4 w-4" />}>
          {formatDuration(span)} is a long selection, so the 12 frames get spread thin and can miss
          the moment of contact. Trim to a single swing (about {IDEAL_MAX} seconds or less) for the
          sharpest read.
        </Notice>
      ) : (
        <Notice icon={<IconTarget className="h-4 w-4" />}>
          Drag the timeline to scrub, then drag the lime handles to set the in and out points. Trim
          to the swing and drop the walk-up.
        </Notice>
      )}

      <div className="flex flex-wrap gap-2">
        <Button size="lg" onClick={() => onConfirm(start, end > start ? end : Number.POSITIVE_INFINITY)}>
          <IconCheck className="h-4 w-4" />
          Analyse this segment
        </Button>
        <Button variant="ghost" size="lg" onClick={onCancel}>
          Choose a different clip
        </Button>
      </div>
    </div>
  );
}
