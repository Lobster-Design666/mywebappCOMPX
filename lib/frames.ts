"use client";

export interface FrameResult {
  frames: string[];
  thumbnail: string | null;
  durationSec: number;
  width: number;
  height: number;
  /** Which extraction strategy produced the frames — useful when reporting bugs. */
  strategy?: "seek" | "playback";
  error?: string;
}

export interface ExtractOptions {
  count?: number;
  /** Restrict extraction to a segment of the clip (seconds). */
  startSec?: number;
  endSec?: number;
  onProgress?: (ratio: number) => void;
  onStage?: (stage: string) => void;
}

const MAX_EDGE = 1024;
const THUMB_EDGE = 320;
const SEEK_TIMEOUT_MS = 4000;
const META_TIMEOUT_MS = 20000;

const UNREADABLE =
  "Your browser could not read this video. If it was filmed on an iPhone set to " +
  "“High Efficiency”, switch Camera settings to “Most Compatible” and " +
  "re-record, or export the clip as an MP4 (H.264).";

/* --------------------------------------------------------------- rVFC types */

interface VideoFrameMetadata {
  mediaTime: number;
  presentedFrames: number;
}
type FrameCallback = (now: number, metadata: VideoFrameMetadata) => void;
type VideoWithRVFC = HTMLVideoElement & {
  requestVideoFrameCallback?: (cb: FrameCallback) => number;
  cancelVideoFrameCallback?: (handle: number) => void;
};

function hasRVFC(video: HTMLVideoElement): boolean {
  return typeof (video as VideoWithRVFC).requestVideoFrameCallback === "function";
}

function requestFrame(video: HTMLVideoElement, cb: FrameCallback): void {
  (video as VideoWithRVFC).requestVideoFrameCallback?.(cb);
}

/* ------------------------------------------------------------------ drawing */

function drawTo(video: HTMLVideoElement, maxEdge: number, quality: number): string | null {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return null;

  const scale = Math.min(1, maxEdge / Math.max(vw, vh));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(vw * scale));
  canvas.height = Math.max(1, Math.round(vh * scale));

  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

  // A decoder that failed silently paints a uniform (usually black) frame.
  // Sending eight identical black images to the model is worse than failing.
  try {
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let min = 255;
    let max = 0;
    const stride = Math.max(4, Math.floor(data.length / 4 / 900) * 4);
    for (let i = 0; i < data.length; i += stride) {
      const luma = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      if (luma < min) min = luma;
      if (luma > max) max = luma;
    }
    if (max - min < 6) return null; // flat frame — treat as no frame
  } catch {
    /* tainted canvas shouldn't happen with an object URL; fall through */
  }

  try {
    return canvas.toDataURL("image/jpeg", quality);
  } catch {
    return null;
  }
}

const asBase64 = (dataUrl: string | null) => (dataUrl ? (dataUrl.split(",")[1] ?? null) : null);

/* ------------------------------------------------------------------ loading */

function loadMetadata(video: HTMLVideoElement): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(UNREADABLE)), META_TIMEOUT_MS);
    const done = () => {
      clearTimeout(timer);
      resolve();
    };
    if (video.readyState >= 1) return done();
    video.addEventListener("loadedmetadata", done, { once: true });
    video.addEventListener("error", () => {
      clearTimeout(timer);
      reject(new Error(UNREADABLE));
    });
  });
}

/** Waits for actual decoded pixels, not just container metadata. */
function loadData(video: HTMLVideoElement): Promise<void> {
  return new Promise((resolve) => {
    if (video.readyState >= 2) return resolve();
    const timer = setTimeout(resolve, 8000); // best effort; carry on regardless
    const done = () => {
      clearTimeout(timer);
      resolve();
    };
    video.addEventListener("loadeddata", done, { once: true });
    video.addEventListener("canplay", done, { once: true });
  });
}

/**
 * MediaRecorder output and some phone exports report `Infinity` until the whole
 * stream has been walked. Seeking far past the end forces a real duration.
 */
function resolveDuration(video: HTMLVideoElement): Promise<number> {
  if (Number.isFinite(video.duration) && video.duration > 0) {
    return Promise.resolve(video.duration);
  }
  return new Promise((resolve) => {
    const timer = setTimeout(finish, SEEK_TIMEOUT_MS);
    function finish() {
      clearTimeout(timer);
      video.removeEventListener("durationchange", onChange);
      try {
        video.currentTime = 0;
      } catch {
        /* ignore */
      }
      resolve(Number.isFinite(video.duration) ? video.duration : 0);
    }
    function onChange() {
      if (Number.isFinite(video.duration) && video.duration > 0) finish();
    }
    video.addEventListener("durationchange", onChange);
    try {
      video.currentTime = 1e101;
    } catch {
      finish();
    }
  });
}

/* ---------------------------------------------------------- strategy: seek */

function seekTo(video: HTMLVideoElement, time: number): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("error", onError);
      if (ok) resolve();
      else reject(new Error("seek-stalled"));
    };
    const timer = setTimeout(() => finish(false), SEEK_TIMEOUT_MS);
    const onSeeked = () => {
      // `seeked` can fire before the new frame is painted. When the browser
      // exposes rVFC, wait for an actual presented frame.
      if (hasRVFC(video)) {
        const guard = setTimeout(() => finish(true), 400);
        requestFrame(video, () => {
          clearTimeout(guard);
          finish(true);
        });
      } else {
        requestAnimationFrame(() => finish(true));
      }
    };
    const onError = () => finish(false);

    video.addEventListener("seeked", onSeeked);
    video.addEventListener("error", onError);
    try {
      video.currentTime = time;
    } catch {
      finish(false);
    }
  });
}

async function seekStrategy(
  video: HTMLVideoElement,
  targets: number[],
  onProgress?: (r: number) => void,
): Promise<(string | null)[]> {
  const shots: (string | null)[] = [];
  for (let i = 0; i < targets.length; i++) {
    await seekTo(video, targets[i]); // throws on stall -> caller falls back
    shots.push(drawTo(video, MAX_EDGE, 0.72));
    onProgress?.((i + 1) / targets.length);
  }
  return shots;
}

/* ------------------------------------------------------ strategy: playback */

/**
 * Plays the segment through and grabs frames as they are presented. Linear
 * decode succeeds on plenty of files where random-access seeking stalls —
 * notably long iPhone recordings straight out of the Photos library.
 */
function playbackStrategy(
  video: HTMLVideoElement,
  targets: number[],
  onProgress?: (r: number) => void,
): Promise<(string | null)[]> {
  return new Promise((resolve, reject) => {
    const shots: (string | null)[] = [];
    let next = 0;
    let done = false;

    const start = targets[0];
    const end = targets[targets.length - 1];

    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      clearTimeout(guard);
      video.pause();
      video.removeEventListener("ended", onEnded);
      video.removeEventListener("timeupdate", onTimeUpdate);
      if (ok) resolve(shots);
      else reject(new Error("playback-failed"));
    };

    // Generous ceiling: segment length at 1x plus decode overhead.
    const guard = setTimeout(
      () => finish(shots.filter(Boolean).length > 0),
      Math.min(90_000, (end - start) * 1000 + 25_000),
    );

    const capture = (mediaTime: number) => {
      while (next < targets.length && mediaTime + 0.06 >= targets[next]) {
        shots.push(drawTo(video, MAX_EDGE, 0.72));
        next++;
        onProgress?.(next / targets.length);
      }
      if (next >= targets.length) finish(true);
    };

    const onEnded = () => {
      capture(video.currentTime);
      finish(shots.filter(Boolean).length > 0);
    };
    // Fallback ticker for browsers without rVFC.
    const onTimeUpdate = () => {
      if (!hasRVFC(video)) capture(video.currentTime);
    };

    video.addEventListener("ended", onEnded);
    video.addEventListener("timeupdate", onTimeUpdate);

    const pump = () => {
      if (done) return;
      requestFrame(video, (_now, meta) => {
        capture(meta.mediaTime);
        if (!done) pump();
      });
    };

    const begin = () => {
      video.playbackRate = 1;
      if (hasRVFC(video)) pump();
      video
        .play()
        .catch(() => finish(shots.filter(Boolean).length > 0));
    };

    // Nudge to the segment start; if that seek stalls, just play from wherever.
    seekTo(video, start).then(begin, begin);
  });
}

/* --------------------------------------------------------------- entrypoint */

export async function extractFrames(
  file: File,
  options: ExtractOptions = {},
): Promise<FrameResult> {
  const { count = 12, onProgress, onStage } = options;

  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.preload = "auto";
  video.muted = true;
  video.defaultMuted = true;
  video.playsInline = true;
  video.setAttribute("playsinline", "");
  video.setAttribute("muted", "");
  video.src = url;

  const empty: FrameResult = { frames: [], thumbnail: null, durationSec: 0, width: 0, height: 0 };

  try {
    onStage?.("Reading the file…");
    await loadMetadata(video);
    const duration = await resolveDuration(video);
    if (!duration || duration < 0.15) {
      return { ...empty, error: "That clip is too short to analyse." };
    }
    await loadData(video);

    if (!video.videoWidth || !video.videoHeight) {
      return { ...empty, durationSec: duration, error: UNREADABLE };
    }

    // Clamp the requested segment into the clip.
    const from = Math.max(0, Math.min(options.startSec ?? 0, duration - 0.1));
    const to = Math.min(duration, Math.max(options.endSec ?? duration, from + 0.2));
    const span = to - from;

    // Inset slightly so we never land exactly on the first/last frame.
    const inset = Math.min(0.08, span * 0.04);
    const first = from + inset;
    const last = Math.max(first + 0.05, to - inset);
    const targets = Array.from({ length: count }, (_, i) =>
      count === 1 ? (first + last) / 2 : first + ((last - first) * i) / (count - 1),
    );

    let shots: (string | null)[] = [];
    let strategy: "seek" | "playback" = "seek";

    try {
      onStage?.("Sampling frames…");
      shots = await seekStrategy(video, targets, onProgress);
      if (shots.filter(Boolean).length < Math.min(3, count)) {
        throw new Error("seek-produced-too-few");
      }
    } catch {
      // Seeking stalled or produced blank frames — play it through instead.
      onStage?.("Scrubbing failed, playing the clip through instead…");
      strategy = "playback";
      try {
        shots = await playbackStrategy(video, targets, onProgress);
      } catch {
        return {
          ...empty,
          durationSec: duration,
          error:
            "Your browser could not read frames from this clip, even playing it through. " +
            "Trimming to a shorter section often fixes it. If not, export it as an MP4 (H.264).",
        };
      }
    }

    const frames = shots.filter((s): s is string => Boolean(s)).map(asBase64).filter(
      (s): s is string => Boolean(s),
    );

    if (frames.length < 3) {
      return {
        ...empty,
        durationSec: duration,
        error:
          "Only a couple of usable frames came out of that clip — it may be very dark or corrupted. " +
          "Try a brighter, longer segment.",
      };
    }

    const thumbnail = drawTo(video, THUMB_EDGE, 0.6);
    onProgress?.(1);

    return {
      frames,
      thumbnail,
      durationSec: duration,
      width: video.videoWidth,
      height: video.videoHeight,
      strategy,
    };
  } catch (error) {
    return { ...empty, error: error instanceof Error ? error.message : UNREADABLE };
  } finally {
    try {
      video.pause();
    } catch {
      /* ignore */
    }
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}
