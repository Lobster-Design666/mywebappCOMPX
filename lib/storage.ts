"use client";

import { useCallback, useSyncExternalStore } from "react";
import type { Analysis, ChatMessage, Profile, StoreShape, StreakSummary } from "./types";
import { dayKey, startOfDay } from "./format";

const KEY = "compx.store.v1";

const EMPTY: StoreShape = { version: 1, profile: null, analyses: [], chat: [] };

let memory: StoreShape = EMPTY;
let hydrated = false;
const listeners = new Set<() => void>();

function read(): StoreShape {
  if (typeof window === "undefined") return EMPTY;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return EMPTY;
    const parsed = JSON.parse(raw) as StoreShape;
    if (!parsed || typeof parsed !== "object") return EMPTY;
    return {
      version: 1,
      profile: parsed.profile ?? null,
      analyses: Array.isArray(parsed.analyses) ? parsed.analyses : [],
      chat: Array.isArray(parsed.chat) ? parsed.chat : [],
    };
  } catch {
    return EMPTY;
  }
}

function persist(next: StoreShape) {
  memory = next;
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
        /* give up silently — in-memory state still works for this session */
      }
    }
  }
  listeners.forEach((l) => l());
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
    persist({ ...s, analyses: [analysis, ...s.analyses].slice(0, 60) });
  }, []);

  const removeAnalysis = useCallback((id: string) => {
    const s = getSnapshot();
    persist({ ...s, analyses: s.analyses.filter((a) => a.id !== id) });
  }, []);

  const setChat = useCallback((chat: ChatMessage[]) => {
    persist({ ...getSnapshot(), chat: chat.slice(-40) });
  }, []);

  const reset = useCallback(() => {
    persist({ ...EMPTY });
  }, []);

  return { store, saveProfile, addAnalysis, removeAnalysis, setChat, reset };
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
