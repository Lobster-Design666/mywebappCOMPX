"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Silently loops the chosen part of a clip, so there's something to watch
 * while the analysis runs.
 */
export function SegmentLoop({ file, start, end }: { file: File; start: number; end: number }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [url] = useState(() => URL.createObjectURL(file));

  // Revoke a tick after unmount so React's dev double-mount can't kill the URL.
  const revokeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    clearTimeout(revokeTimer.current);
    return () => {
      revokeTimer.current = setTimeout(() => URL.revokeObjectURL(url), 0);
    };
  }, [url]);

  const stop = Number.isFinite(end) && end > start ? end : null;

  return (
    <video
      ref={ref}
      src={`${url}#t=${start.toFixed(2)}`}
      muted
      playsInline
      autoPlay
      preload="auto"
      aria-label="Your selected clip, looping"
      onLoadedMetadata={(e) => {
        e.currentTarget.currentTime = start;
        void e.currentTarget.play().catch(() => {});
      }}
      onTimeUpdate={(e) => {
        const video = e.currentTarget;
        if (stop !== null && video.currentTime >= stop) video.currentTime = start;
      }}
      onEnded={(e) => {
        e.currentTarget.currentTime = start;
        void e.currentTarget.play().catch(() => {});
      }}
      className="aspect-video w-full rounded-xl border border-line bg-black object-contain"
    />
  );
}
