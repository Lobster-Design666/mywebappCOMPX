"use client";

import { useCallback, useSyncExternalStore } from "react";
import { clearVideos, deleteVideo } from "./video-store";
import type {
  Analysis,
  Band,
  ChatMessage,
  PhaseNote,
  Profile,
  StoreShape,
  StreakSummary,
  StrokeKey,
} from "./types";
import { CAMERA_VIEWS, LEVELS, PHASES, STROKE_TYPES } from "./types";
import { tidyAnalysisText } from "./text";
import { dayKey, startOfDay } from "./format";

const KEY = "compx.store.v1";
/** Most reports kept in history; older ones fall off. */
const MAX_ANALYSES = 60;

const EMPTY: StoreShape = { version: 1, profile: null, analyses: [], chat: [] };

let memory: StoreShape = EMPTY;
let hydrated = false;
const listeners = new Set<() => void>();

function read(): StoreShape {
  if (typeof window === "undefined") return EMPTY;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return EMPTY;
    const parsed = obj(JSON.parse(raw));
    if (!parsed) return EMPTY;
    // Same field-by-field check as backup imports: one damaged report (an old
    // format, a hand edit, a half-written save) is skipped instead of crashing
    // every screen that reads the history.
    const { skipped, ...clean } = cleanData(parsed);
    if (skipped) console.warn(`[storage] skipped ${skipped} unreadable report(s)`);
    return { version: 1, ...clean };
  } catch {
    return EMPTY;
  }
}

/** Returns false if the browser refused to save (the change then lasts only this session). */
function persist(next: StoreShape): boolean {
  memory = next;
  let saved = true;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // Quota exceeded — drop stored thumbnails and phase stills (the only large payloads) and retry once.
      try {
        const slim: StoreShape = {
          ...next,
          analyses: next.analyses.map((a) => ({
            ...a,
            thumbnail: null,
            phases: a.phases?.map((phase) => ({ ...phase, frame: undefined })),
          })),
        };
        window.localStorage.setItem(KEY, JSON.stringify(slim));
        memory = slim;
      } catch {
        // Give up — in-memory state still works for this session.
        saved = false;
      }
    }
  }
  listeners.forEach((l) => l());
  return saved;
}

function subscribe(listener: () => void) {
  if (!hydrated) {
    memory = read();
    hydrated = true;
  }
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      memory = read();
      listeners.forEach((l) => l());
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function getSnapshot(): StoreShape {
  if (!hydrated && typeof window !== "undefined") {
    memory = read();
    hydrated = true;
  }
  return memory;
}

/**
 * Server render (and the first client render during hydration) both read this,
 * so markup always matches. React then re-renders with the real localStorage
 * snapshot — no separate "have we hydrated yet" flag is needed.
 */
function getServerSnapshot(): StoreShape {
  return EMPTY;
}

export function useStore() {
  const store = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const saveProfile = useCallback((profile: Profile | null) => {
    persist({ ...getSnapshot(), profile });
  }, []);

  const addAnalysis = useCallback((analysis: Analysis) => {
    const s = getSnapshot();
    persist({ ...s, analyses: [analysis, ...s.analyses].slice(0, MAX_ANALYSES) });
  }, []);

  /**
   * Removes a report and returns it. With `keepVideo`, its saved clip is left in
   * place so an undo can bring both back; the caller deletes it later.
   */
  const removeAnalysis = useCallback((id: string, options?: { keepVideo?: boolean }): Analysis | null => {
    const s = getSnapshot();
    const removed = s.analyses.find((a) => a.id === id) ?? null;
    persist({ ...s, analyses: s.analyses.filter((a) => a.id !== id) });
    if (!options?.keepVideo) void deleteVideo(id);
    return removed;
  }, []);

  /** Puts a just-deleted report back in date order (the undo for removeAnalysis). */
  const restoreAnalysis = useCallback((analysis: Analysis) => {
    const s = getSnapshot();
    if (s.analyses.some((a) => a.id === analysis.id)) return;
    const analyses = [...s.analyses, analysis]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, MAX_ANALYSES);
    persist({ ...s, analyses });
  }, []);

  const setChat = useCallback((chat: ChatMessage[]) => {
    persist({ ...getSnapshot(), chat: chat.slice(-40) });
  }, []);

  const reset = useCallback(() => {
    persist({ ...EMPTY });
    void clearVideos();
  }, []);

  /** Returns false if the restored data was too big for this browser to save. */
  const restoreBackup = useCallback((backup: StoreShape, mode: "merge" | "replace"): boolean => {
    const current = getSnapshot();
    if (mode === "replace") {
      return persist({ ...backup, analyses: backup.analyses.slice(0, MAX_ANALYSES) });
    }
    const byId = new Map<string, Analysis>();
    for (const a of [...current.analyses, ...backup.analyses]) if (!byId.has(a.id)) byId.set(a.id, a);
    return persist({
      version: 1,
      profile: current.profile ?? backup.profile,
      analyses: [...byId.values()]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, MAX_ANALYSES),
      chat: current.chat.length ? current.chat : backup.chat,
    });
  }, []);

  return { store, saveProfile, addAnalysis, removeAnalysis, restoreAnalysis, setChat, reset, restoreBackup };
}

/* ----------------------------------------------------------- backup files */

const BACKUP_APP = "compx";

export interface BackupFile {
  app: typeof BACKUP_APP;
  version: 1;
  exportedAt: string;
  data: StoreShape;
}

/** Everything in this browser, as a JSON file the player can keep. */
export function exportBackup(): string {
  const file: BackupFile = {
    app: BACKUP_APP,
    version: 1,
    exportedAt: new Date().toISOString(),
    data: getSnapshot(),
  };
  return JSON.stringify(file);
}

export type ParsedBackup =
  | { ok: true; data: StoreShape; exportedAt: string | null; skipped: number }
  | { ok: false; error: string };

/**
 * Read a backup file back in. The file may have been hand-edited or come from
 * anywhere, so every field is checked and coerced; reports that can't be
 * repaired are skipped rather than allowed to break the app.
 */
export function parseBackup(text: string): ParsedBackup {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: "That file isn't a CompX backup (it couldn't be read as JSON)." };
  }
  const file = obj(raw);
  const data = obj(file?.data);
  if (!file || file.app !== BACKUP_APP || !data) {
    return { ok: false, error: "That file isn't a CompX backup." };
  }
  if (typeof file.version === "number" && file.version > 1) {
    return { ok: false, error: "This backup was made by a newer version of CompX. Refresh the page and try again." };
  }

  const { profile, analyses, chat, skipped } = cleanData(data);

  if (!analyses.length && !profile && !chat.length) {
    return { ok: false, error: "That backup is empty — there's nothing in it to restore." };
  }

  return {
    ok: true,
    data: { version: 1, profile, analyses, chat },
    exportedAt: isoDate(file.exportedAt),
    skipped,
  };
}

/** Validates stored or imported data, dropping anything malformed. */
function cleanData(data: Record<string, unknown>): Omit<StoreShape, "version"> & { skipped: number } {
  const rawAnalyses = Array.isArray(data.analyses) ? data.analyses : [];
  const analyses = rawAnalyses.map(cleanAnalysis).filter((a): a is Analysis => a !== null);

  const p = obj(data.profile);
  const profile: Profile | null =
    p && str(p.name)
      ? {
          name: str(p.name).slice(0, 40),
          level: LEVELS.find((l) => l === p.level) ?? LEVELS[2],
          createdAt: isoDate(p.createdAt) ?? new Date().toISOString(),
        }
      : null;

  const chat: ChatMessage[] = (Array.isArray(data.chat) ? data.chat : [])
    .map(obj)
    .filter((m): m is Record<string, unknown> => !!m && (m.role === "user" || m.role === "assistant"))
    .map((m) => ({ role: m.role as ChatMessage["role"], content: str(m.content).slice(0, 8000) }))
    .filter((m) => m.content)
    .slice(-40);

  return { profile, analyses, chat, skipped: rawAnalyses.length - analyses.length };
}

const obj = (v: unknown) =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
const str = (v: unknown) => (typeof v === "string" ? v : "");
const strList = (v: unknown, max: number) =>
  (Array.isArray(v) ? v : []).filter((s): s is string => typeof s === "string").slice(0, max);
const num = (v: unknown, fallback = 0) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
const score = (v: unknown) => Math.max(0, Math.min(100, Math.round(num(v))));
const isoDate = (v: unknown) => {
  const d = new Date(str(v));
  return str(v) && !Number.isNaN(d.getTime()) ? d.toISOString() : null;
};
const image = (v: unknown) => (str(v).startsWith("data:image/") ? str(v) : undefined);

const STROKE_KEYS: StrokeKey[] = ["forehand", "backhand", "serve", "footwork"];
const BANDS: Band[] = ["elite", "good", "developing", "needs-work"];

function cleanAnalysis(value: unknown): Analysis | null {
  const a = obj(value);
  const id = str(a?.id);
  const createdAt = isoDate(a?.createdAt);
  if (!a || !id || !createdAt || !Array.isArray(a.strokes)) return null;

  const strokes = a.strokes
    .map(obj)
    .filter((s): s is Record<string, unknown> => !!s && STROKE_KEYS.includes(s.key as StrokeKey))
    .map((s) => ({
      key: s.key as StrokeKey,
      label: str(s.label) || String(s.key),
      score: score(s.score),
      band: BANDS.find((b) => b === s.band) ?? "developing",
      note: str(s.note),
    }));
  if (!strokes.length) return null;

  const phases: PhaseNote[] | undefined = Array.isArray(a.phases)
    ? a.phases
        .map(obj)
        .filter((p): p is Record<string, unknown> => !!p && PHASES.some((ph) => ph.key === p.key))
        .map((p) => ({
          key: p.key as PhaseNote["key"],
          label: str(p.label) || String(p.key),
          observation: str(p.observation),
          fix: str(p.fix),
          rating: p.rating === "strong" || p.rating === "work-on" ? p.rating : "solid",
          frame: image(p.frame),
          frameTimeSec: typeof p.frameTimeSec === "number" ? p.frameTimeSec : undefined,
        }))
    : undefined;

  // Older reports were written before em dashes were banned; tidy them on load.
  return tidyAnalysisText<Analysis>({
    id: id.slice(0, 80),
    fileName: str(a.fileName).slice(0, 200) || "clip",
    fileSizeBytes: num(a.fileSizeBytes),
    durationSec: num(a.durationSec),
    createdAt,
    thumbnail: image(a.thumbnail) ?? null,
    overall: score(a.overall),
    strokes,
    summary: str(a.summary),
    strengths: strList(a.strengths, 6),
    improvements: strList(a.improvements, 6),
    drills: (Array.isArray(a.drills) ? a.drills : [])
      .map(obj)
      .filter((d): d is Record<string, unknown> => !!d && !!str(d.name))
      .map((d) => ({ name: str(d.name), duration: str(d.duration), focus: str(d.focus) }))
      .slice(0, 6),
    source: a.source === "ai" ? "ai" : "demo",
    strokeType: STROKE_TYPES.find((t) => t.id === a.strokeType)?.id,
    cameraView: CAMERA_VIEWS.find((v) => v.id === a.cameraView)?.id,
    phases,
    proComparisons: (Array.isArray(a.proComparisons) ? a.proComparisons : [])
      .map(obj)
      .filter((c): c is Record<string, unknown> => !!c && !!str(c.pro))
      .map((c) => ({ pro: str(c.pro), difference: str(c.difference) }))
      .slice(0, 3),
    clipStartSec: typeof a.clipStartSec === "number" ? a.clipStartSec : undefined,
    clipEndSec: typeof a.clipEndSec === "number" ? a.clipEndSec : undefined,
  });
}

export function computeStreak(analyses: Analysis[]): StreakSummary {
  const days = Array.from(new Set(analyses.map((a) => dayKey(a.createdAt)))).sort();
  const set = new Set(days);

  const today = startOfDay(new Date());
  const todayKey = dayKey(today);
  const yesterdayKey = dayKey(new Date(today.getTime() - 86_400_000));

  let current = 0;
  if (set.has(todayKey) || set.has(yesterdayKey)) {
    const cursor = new Date(set.has(todayKey) ? today : today.getTime() - 86_400_000);
    while (set.has(dayKey(cursor))) {
      current += 1;
      cursor.setDate(cursor.getDate() - 1);
    }
  }

  let longest = 0;
  let run = 0;
  let previous: Date | null = null;
  for (const key of days) {
    const [y, m, d] = key.split("-").map(Number);
    const date = new Date(y, m - 1, d);
    if (previous && Math.round((date.getTime() - previous.getTime()) / 86_400_000) === 1) {
      run += 1;
    } else {
      run = 1;
    }
    longest = Math.max(longest, run);
    previous = date;
  }

  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
  const thisMonth = analyses.filter((a) => new Date(a.createdAt) >= monthStart).length;

  return {
    current,
    longest,
    total: analyses.length,
    thisMonth,
    activeDays: days,
    analysedToday: set.has(todayKey),
  };
}
