"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/app-shell";
import { VideoTrimmer } from "@/components/video-trimmer";
import { Button, ButtonLink, Card, Meter, Notice, Pill, SectionTitle } from "@/components/ui";
import {
  IconAlert,
  IconCheck,
  IconClock,
  IconInfo,
  IconSpinner,
  IconTrash,
  IconUpload,
  IconVideo,
} from "@/components/icons";
import { extractFrames, type FrameResult } from "@/lib/frames";
import { deleteVideo, saveVideo } from "@/lib/video-store";
import { UndoToast } from "@/components/undo-toast";
import { SegmentLoop } from "@/components/segment-loop";
import { useStore } from "@/lib/storage";
import { formatBytes, formatDuration, relativeDay } from "@/lib/format";
import {
  CAMERA_VIEWS,
  STROKE_TYPES,
  type Analysis,
  type CameraView,
  type PhaseNote,
  type StrokeType,
} from "@/lib/types";

/** Thrown when the server says this visitor has hit a usage limit. */
class RateLimitError extends Error {}
/** Thrown when the analysis failed on the server's side and is worth retrying. */
class RetryableError extends Error {}

interface Run {
  /** Report id, fixed per clip so a retry reuses the video already being saved. */
  id: string;
  file: File;
  result: FrameResult;
  startSec: number;
  endSec: number;
  /** Saving the clip for playback, started alongside the analysis request. */
  saving?: Promise<boolean>;
}

/** Give up on an analysis request after this long, so the screen never spins forever. */
const ANALYZE_TIMEOUT_MS = 120_000;
/** Longest we'll hold the report back waiting for the clip to finish saving. */
const SAVE_WAIT_MS = 5_000;

const newId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `a_${Date.now()}`;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Pin a small still to each phase so the report shows what the notes are based
 * on. Uses the frame the model chose; demo reports (no choice) get frames
 * spread evenly across the clip. Only these few previews are stored.
 */
function attachPhaseFrames(
  phases: PhaseNote[] | undefined,
  previews: string[],
  times: number[],
): PhaseNote[] | undefined {
  if (!phases?.length || !previews.length) return phases;
  return phases.map((phase, i) => {
    const fallback = Math.round((i * (previews.length - 1)) / Math.max(phases.length - 1, 1));
    const index = phase.frameIndex ? phase.frameIndex - 1 : fallback;
    const frame = previews[index];
    return frame ? { ...phase, frame, frameTimeSec: times[index] } : phase;
  });
}

const MAX_BYTES = 500 * 1024 * 1024;
const FRAME_COUNT = 12;

type Step = "idle" | "configure" | "working" | "error";

export default function UploadPage() {
  const router = useRouter();
  const { store, addAnalysis, removeAnalysis, restoreAnalysis } = useStore();
  const inputRef = useRef<HTMLInputElement | null>(null);
  /** Same as inputRef but with `capture`, so phones open the camera straight away. */
  const cameraRef = useRef<HTMLInputElement | null>(null);

  const [dragging, setDragging] = useState(false);
  const [step, setStep] = useState<Step>("idle");
  const [file, setFile] = useState<File | null>(null);
  const [strokeType, setStrokeType] = useState<StrokeType>("forehand");
  const [cameraView, setCameraView] = useState<CameraView>("side");
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [retryable, setRetryable] = useState(false);
  /** A report deleted in the last few seconds, which can still be undone. */
  const [deleted, setDeleted] = useState<Analysis | null>(null);
  const deletedRef = useRef<Analysis | null>(null);
  /** The part of the clip being analysed, looped on the waiting screen. */
  const [segment, setSegment] = useState<{ start: number; end: number } | null>(null);
  /** The last extraction, kept so "Try again" can resend it without re-reading the video. */
  const lastRun = useRef<Run | null>(null);

  const analyses = store.analyses;

  function choose(picked: File) {
    setNotice(null);
    setMessage(null);

    if (!picked.type.startsWith("video/") && !/\.(mp4|mov|m4v|webm|avi)$/i.test(picked.name)) {
      setStep("error");
      setMessage("That is not a video file. Choose an MP4, MOV, WebM or AVI clip.");
      return;
    }
    if (picked.size > MAX_BYTES) {
      setStep("error");
      setMessage(
        `That file is ${formatBytes(picked.size)}. Keep it under ${formatBytes(MAX_BYTES)}. A few seconds of swing is all that's needed.`,
      );
      return;
    }
    setFile(picked);
    setStep("configure");
  }

  async function analyse(startSec: number, endSec: number) {
    if (!file) return;
    lastRun.current = null;
    setRetryable(false);
    // No looping preview yet: phones can only decode so many videos at once, and
    // a second one playing can stall frame extraction.
    setSegment(null);
    setStep("working");
    setProgress(0);
    setStage("Reading the file…");

    const result = await extractFrames(file, {
      count: FRAME_COUNT,
      startSec,
      endSec,
      onProgress: (r) => setProgress(r * 0.55),
      onStage: setStage,
    });

    if (result.error || result.frames.length === 0) {
      setStep("error");
      setMessage(result.error ?? "No frames could be read from that clip.");
      return;
    }

    lastRun.current = { id: newId(), file, result, startSec, endSec };
    await send(lastRun.current);
  }

  /** Upload already-extracted frames. Split out so a retry skips re-reading the video. */
  async function send(run: Run) {
    const { id, file, result, startSec, endSec } = run;
    setRetryable(false);
    setMessage(null);
    setStep("working");
    setStage("Analysing your technique…");
    setSegment({ start: startSec, end: endSec });
    setProgress(0.62);

    // Save the clip for playback while the server works, rather than after.
    run.saving ??= saveVideo(id, file);

    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), ANALYZE_TIMEOUT_MS);
    // Normal is 15–40s. Past that the AI is overloaded and the server is retrying,
    // so say so rather than leave a silent spinner.
    const slowNotes = [
      setTimeout(() => setStage("The AI is busier than usual. Still working on it…"), 45_000),
      setTimeout(() => setStage("Still trying. The AI service is overloaded right now…"), 80_000),
    ];

    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        signal: abort.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileName: file.name,
          fileSizeBytes: file.size,
          durationSec: result.durationSec,
          clipStartSec: startSec,
          clipEndSec: endSec,
          thumbnail: result.thumbnail,
          frames: result.frames,
          times: result.times,
          strokeType,
          cameraView,
          level: store.profile?.level ?? "Intermediate",
        }),
      });
      setProgress(0.9);
      if (!response.ok) {
        const detail = (await response.json().catch(() => null)) as
          | { error?: string; retryable?: boolean }
          | null;
        if (response.status === 429 && detail?.error) throw new RateLimitError(detail.error);
        if (detail?.retryable && detail.error) throw new RetryableError(detail.error);
        throw new Error(detail?.error ?? `Analysis failed (${response.status})`);
      }

      const payload = (await response.json()) as {
        analysis: Omit<Analysis, "id" | "createdAt">;
        notice?: string;
      };

      const analysis: Analysis = {
        ...payload.analysis,
        phases: attachPhaseFrames(payload.analysis.phases, result.previews, result.times),
        id,
        createdAt: new Date().toISOString(),
      };

      addAnalysis(analysis);
      // Usually finished by now; never hold the report back for long over it.
      setStage("Opening your report…");
      await Promise.race([run.saving, sleep(SAVE_WAIT_MS)]);
      setProgress(1);
      lastRun.current = null;
      if (payload.notice) setNotice(payload.notice);
      router.push(`/analysis?id=${analysis.id}`);
    } catch (rawError) {
      const error =
        rawError instanceof DOMException && rawError.name === "AbortError"
          ? new RetryableError(
              "The analysis is taking far longer than usual, so it was stopped. Try again. It usually goes through on a second attempt.",
            )
          : rawError;
      setStep("error");
      // Server-side failures (Gemini busy, timeouts) and dropped connections can be
      // retried with the same frames; a usage limit can't.
      setRetryable(!(error instanceof RateLimitError));
      setMessage(
        error instanceof RateLimitError || error instanceof RetryableError
          ? error.message
          : error instanceof Error
          ? `${error.message}. Check your connection and try again.`
          : "Something went wrong analysing that clip.",
      );
    } finally {
      clearTimeout(timer);
      slowNotes.forEach(clearTimeout);
    }
  }

  /* ------------------------------------------------------- undoable delete */

  // The video is kept until the undo window closes, so undo restores it too.
  function finalizeDelete() {
    if (deletedRef.current) void deleteVideo(deletedRef.current.id);
    deletedRef.current = null;
    setDeleted(null);
  }

  function remove(id: string) {
    finalizeDelete(); // only the latest deletion is undoable
    const removed = removeAnalysis(id, { keepVideo: true });
    deletedRef.current = removed;
    setDeleted(removed);
  }

  function undoDelete() {
    if (deletedRef.current) restoreAnalysis(deletedRef.current);
    deletedRef.current = null;
    setDeleted(null);
  }

  // Leaving the page closes the undo window.
  useEffect(
    () => () => {
      if (deletedRef.current) void deleteVideo(deletedRef.current.id);
    },
    [],
  );

  function reset() {
    lastRun.current = null;
    setRetryable(false);
    setFile(null);
    setStep("idle");
    setMessage(null);
    setProgress(0);
  }

  /* ------------------------------------------------------------------ views */

  const pros = STROKE_TYPES.find((s) => s.id === strokeType)?.pros ?? [];
  const view = CAMERA_VIEWS.find((v) => v.id === cameraView) ?? CAMERA_VIEWS[0];

  // Asked before the clip goes in, and kept in view above the trimmer, so it
  // gets checked before Analyse rather than forgotten below the fold.
  const settings = (
    <Card className="mb-5">
      <SectionTitle
        title={step === "configure" ? "Check before you analyse" : "Before you upload"}
        hint="Telling CompX what it's looking at makes the report far more accurate."
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <p className="mb-2 text-sm font-medium text-text">1. Which stroke does this clip show?</p>
          <div className="flex flex-wrap gap-2">
            {STROKE_TYPES.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setStrokeType(s.id)}
                aria-pressed={strokeType === s.id}
                className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors focus-ring ${
                  strokeType === s.id
                    ? "border-lime bg-lime text-ink"
                    : "border-line bg-panel-2 text-muted hover:border-lime hover:text-lime"
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
          {pros.length > 0 && (
            <p className="mt-3 text-xs text-faint">
              Compared against <span className="text-muted">{pros.join(", ")}</span>.
            </p>
          )}
        </div>

        <div>
          <p className="mb-2 text-sm font-medium text-text">2. Where was the camera?</p>
          <div className="grid grid-cols-3 gap-2" role="group" aria-label="Camera angle">
            {CAMERA_VIEWS.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => setCameraView(v.id)}
                aria-pressed={cameraView === v.id}
                className={`flex flex-col items-center gap-1.5 rounded-xl border px-2 py-2.5 text-xs font-medium transition-colors focus-ring ${
                  cameraView === v.id
                    ? "border-lime bg-lime/10 text-lime"
                    : "border-line bg-panel-2 text-muted hover:border-lime/60 hover:text-text"
                }`}
              >
                <ViewDiagram view={v.id} />
                {v.label}
              </button>
            ))}
          </div>
          <p className="mt-3 text-xs text-faint">{view.hint}</p>
        </div>
      </div>
    </Card>
  );

  return (
    <div className={`mx-auto max-w-5xl px-5 pt-7 sm:px-8 ${deleted ? "pb-24" : ""}`}>
      <PageHeader
        title="Footage Upload Center"
        subtitle="Pick a clip, trim it to the swing, and get a technique breakdown."
      />

      {(step === "idle" || step === "error" || step === "configure") && settings}

      {/* ------------------------------------------------------- step 1 */}
      {step === "idle" || step === "error" ? (
        <>
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              const dropped = e.dataTransfer.files?.[0];
              if (dropped) choose(dropped);
            }}
            className={`group rounded-2xl border-2 border-dashed transition-all duration-200 ${
              dragging
                ? "scale-[1.01] border-lime bg-lime/10"
                : "border-line bg-panel hover:border-lime hover:bg-lime/[0.04]"
            }`}
          >
            <input
              ref={inputRef}
              type="file"
              accept="video/*,.mov,.mp4,.m4v,.webm"
              className="sr-only"
              onChange={(e) => {
                const picked = e.target.files?.[0];
                if (picked) choose(picked);
                e.target.value = "";
              }}
            />
            <input
              ref={cameraRef}
              type="file"
              accept="video/*"
              capture="environment"
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(e) => {
                const picked = e.target.files?.[0];
                if (picked) choose(picked);
                e.target.value = "";
              }}
            />
            <div className="flex flex-col items-center px-6 py-14 text-center sm:py-20">
              <span className="mb-5 grid h-16 w-16 place-items-center rounded-full bg-lime/10 text-lime transition-all duration-200 group-hover:scale-110 group-hover:bg-lime group-hover:text-ink">
                <IconUpload className="h-7 w-7" />
              </span>
              <h2 className="text-lg font-semibold text-text sm:text-xl">
                Drag &amp; drop your tennis footage
              </h2>
              <p className="mt-1.5 text-sm text-muted">
                or browse from this device
                <span className="hidden pointer-coarse:inline">, or film one right now</span>
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <Button type="button" size="lg" onClick={() => inputRef.current?.click()}>
                  <IconUpload className="h-4 w-4" />
                  Choose a video
                </Button>
                {/* Phones and tablets only: on a laptop `capture` is ignored and this would
                    just open the same file picker. */}
                <span className="hidden pointer-coarse:contents">
                  <Button type="button" variant="secondary" size="lg" onClick={() => cameraRef.current?.click()}>
                    <IconVideo className="h-4 w-4" />
                    Record a video
                  </Button>
                </span>
              </div>
              <p className="mt-6 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-faint">
                <span>MP4, MOV, WebM, AVI</span>
                <span aria-hidden="true">·</span>
                <span>Up to {formatBytes(MAX_BYTES)}</span>
                <span aria-hidden="true">·</span>
                <span>You&rsquo;ll trim it in the next step</span>
              </p>
            </div>
          </div>

          {step === "error" && message && (
            <div className="mt-4">
              <Notice tone="warn" icon={<IconAlert className="h-4 w-4" />}>
                {message}
              </Notice>
              {retryable && lastRun.current && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Button size="md" onClick={() => lastRun.current && void send(lastRun.current)}>
                    Try again
                  </Button>
                  <span className="text-xs text-faint">
                    Resends the same {lastRun.current.result.frames.length} frames, so there&rsquo;s no need to pick the clip again.
                  </span>
                </div>
              )}
            </div>
          )}
        </>
      ) : null}

      {/* ------------------------------------------------------- step 2 */}
      {step === "configure" && file && (
        <div className="space-y-5">
          <Card>
            <SectionTitle title="Trim to the swing" hint={file.name} />
            <VideoTrimmer file={file} onConfirm={(s, e) => void analyse(s, e)} onCancel={reset} />
          </Card>
        </div>
      )}

      {/* ------------------------------------------------------- step 3 */}
      {step === "working" && (
        <Card>
          <div className={`flex flex-col items-center px-4 text-center ${file && segment ? "py-6" : "py-14"}`}>
            {file && segment ? (
              <div className="mb-6 w-full max-w-xl">
                <SegmentLoop file={file} start={segment.start} end={segment.end} />
                <p className="mt-2 text-xs text-faint">The part of your clip being analysed, on repeat</p>
              </div>
            ) : (
              <span className="mb-5 grid h-16 w-16 place-items-center rounded-full bg-lime/10 text-lime">
                <IconSpinner className="h-7 w-7" />
              </span>
            )}
            <h2 className="flex items-center gap-2 text-lg font-semibold text-text">
              {file && segment && <IconSpinner className="h-5 w-5 text-lime" />}
              {stage}
            </h2>
            <p className="mt-1.5 max-w-md text-sm text-muted">
              Frames are pulled from the clip on this device. The video itself is never uploaded.
              Analysis usually takes 15–40 seconds.
            </p>
            <div className="mt-6 w-full max-w-sm">
              <Meter value={progress * 100} />
              <p className="mt-2 truncate text-xs text-faint">{file?.name}</p>
            </div>
          </div>
        </Card>
      )}

      {notice && (
        <div className="mt-4">
          <Notice icon={<IconInfo className="h-4 w-4" />}>{notice}</Notice>
        </div>
      )}

      {/* ---------------------------------------------------------- tips */}
      {step !== "working" && (
        <Card className="mt-6">
          <SectionTitle
            title="Getting a clip CompX can actually read"
            hint="A minute of setup is the difference between a vague report and a useful one."
          />
          <ul className="grid gap-3 sm:grid-cols-2">
            {[
              "Side view is the best all-rounder. Front and behind work too; just pick the matching angle above.",
              "Get your whole body in frame, head to feet.",
              "Daylight or a well-lit indoor court. Dusk loses the racquet.",
              "One or two clean swings beats a full rally.",
              "Recording on your phone? Hold it sideways and prop it up. A steady shot reads best.",
            ].map((tip) => (
              <li key={tip} className="flex items-start gap-3 text-sm text-muted">
                <IconCheck className="mt-0.5 h-4 w-4 shrink-0 text-mint" />
                {tip}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* -------------------------------------------------------- history */}
      {step !== "working" && (
        <div className="mt-10">
          <SectionTitle
            title="Your video queue"
            hint={
              analyses.length
                ? `${analyses.length} clip${analyses.length === 1 ? "" : "s"} analysed in this browser`
                : "Analysed clips appear here"
            }
          />
          {analyses.length === 0 ? (
            <Card className="border-dashed">
              <div className="flex flex-col items-center py-8 text-center">
                <IconVideo className="mb-3 h-7 w-7 text-faint" />
                <p className="text-sm text-muted">Nothing analysed yet.</p>
              </div>
            </Card>
          ) : (
            <ul className="space-y-2.5">
              {analyses.map((analysis) => (
                <Card as="li" key={analysis.id} className="flex flex-wrap items-center gap-4 py-3.5">
                  <span className="grid h-11 w-16 shrink-0 place-items-center overflow-hidden rounded-lg bg-panel-2">
                    {analysis.thumbnail ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={analysis.thumbnail} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <IconVideo className="h-5 w-5 text-faint" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-text">{analysis.fileName}</p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-faint">
                      <span>{relativeDay(analysis.createdAt)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <IconClock className="h-3 w-3" />
                        {formatDuration(analysis.durationSec)}
                      </span>
                    </p>
                  </div>
                  <Pill tone={analysis.overall >= 74 ? "mint" : "muted"}>{analysis.overall}/100</Pill>
                  <div className="flex items-center gap-1.5">
                    <ButtonLink href={`/analysis?id=${analysis.id}`} variant="secondary" size="sm">
                      Details
                    </ButtonLink>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Delete analysis of ${analysis.fileName}`}
                      onClick={() => remove(analysis.id)}
                    >
                      <IconTrash className="h-4 w-4" />
                    </Button>
                  </div>
                </Card>
              ))}
            </ul>
          )}
        </div>
      )}

      {deleted && (
        <UndoToast
          key={deleted.id}
          message={`Deleted ${deleted.fileName}`}
          onUndo={undoDelete}
          onExpire={finalizeDelete}
        />
      )}
    </div>
  );
}

/** Top-down sketch: the net at the top, the player (lime) facing it, and where the camera stood. */
function ViewDiagram({ view }: { view: CameraView }) {
  const camera = { side: { x: 9, y: 25 }, front: { x: 30, y: 10.5 }, back: { x: 30, y: 38 } }[view];
  return (
    <svg viewBox="0 0 60 46" className="h-12 w-16" aria-hidden="true">
      <line x1="6" y1="4" x2="54" y2="4" stroke="currentColor" strokeOpacity="0.55" strokeWidth="2" strokeDasharray="3 2.5" />
      <line x1={camera.x} y1={camera.y} x2="30" y2="25" stroke="currentColor" strokeOpacity="0.5" strokeWidth="1.2" strokeDasharray="2 2" />
      <circle cx="30" cy="25" r="5.5" fill="#C3FF00" />
      <path d="M30 16 L26.5 20 H33.5 Z" fill="#C3FF00" />
      <rect x={camera.x - 6} y={camera.y - 4.5} width="12" height="9" rx="2" fill="currentColor" />
      <circle cx={camera.x} cy={camera.y} r="2.4" fill="var(--color-panel)" />
    </svg>
  );
}
