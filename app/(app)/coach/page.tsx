"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { PageHeader } from "@/components/app-shell";
import { Button, ButtonLink, Notice, Pill } from "@/components/ui";
import {
  IconAlert,
  IconChat,
  IconSend,
  IconSpinner,
  IconTrash,
  IconUpload,
  IconUser,
} from "@/components/icons";
import { useStore } from "@/lib/storage";
import { coachContext, focusReport } from "@/lib/coach";
import { relativeDay } from "@/lib/format";
import type { ChatMessage } from "@/lib/types";

/** Thrown when the server says this visitor has hit a usage limit. */
class RateLimitError extends Error {}

const STARTERS = [
  "What should I work on first?",
  "How do I stop my backhand floating long?",
  "Give me a 30-minute solo practice plan.",
  "Why do I keep double faulting under pressure?",
  "How do I get more topspin on my forehand?",
];

function Bubble({ message, streaming }: { message: ChatMessage; streaming?: boolean }) {
  const isUser = message.role === "user";
  return (
    <div className={`flex gap-3 ${isUser ? "flex-row-reverse" : ""}`}>
      <span
        className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full text-[10px] font-bold ${
          isUser ? "bg-panel-2 text-muted" : "bg-lime text-ink"
        }`}
        aria-hidden="true"
      >
        {isUser ? <IconUser className="h-4 w-4" /> : "AI"}
      </span>

      <div className={`min-w-0 max-w-[min(38rem,80%)] ${isUser ? "text-right" : ""}`}>
        <p className="mb-1 text-[11px] font-semibold tracking-wide text-faint uppercase">
          {isUser ? "You" : "Coach CompX"}
        </p>
        <div
          className={`inline-block rounded-2xl px-4 py-3 text-left text-sm leading-relaxed whitespace-pre-wrap ${
            isUser
              ? "rounded-tr-sm bg-panel-2 text-text"
              : "rounded-tl-sm border border-line bg-panel text-muted"
          }`}
        >
          {message.content}
          {streaming && (
            <span className="animate-pulse-dot ml-0.5 inline-block h-4 w-[2px] translate-y-0.5 bg-lime" />
          )}
        </div>
      </div>
    </div>
  );
}

function CoachView() {
  const params = useSearchParams();
  const preset = params.get("q");
  const reportId = params.get("report");
  const { store, setChat } = useStore();

  const [draft, setDraft] = useState("");
  const [streamingText, setStreamingText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const presetSent = useRef(false);

  const messages = store.chat;
  const analysis = useMemo(() => focusReport(store.analyses, reportId), [store.analyses, reportId]);
  const context = useMemo(() => coachContext(store.analyses, analysis), [store.analyses, analysis]);
  const busy = streamingText !== null;

  const scrollToEnd = useCallback(() => {
    requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
    });
  }, []);

  const send = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || busy) return;

      setError(null);
      setDraft("");

      const next: ChatMessage[] = [...messages, { role: "user", content: trimmed }];
      setChat(next);
      setStreamingText("");
      scrollToEnd();

      try {
        const response = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messages: next,
            ...context,
            level: store.profile?.level ?? "Intermediate",
          }),
        });

        if (response.status === 429) {
          const detail = (await response.json().catch(() => null)) as { error?: string } | null;
          throw new RateLimitError(detail?.error ?? "Too many messages. Try again shortly.");
        }
        if (!response.ok || !response.body) throw new Error(`Coach unavailable (${response.status})`);

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let accumulated = "";

        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          accumulated += decoder.decode(value, { stream: true });
          setStreamingText(accumulated);
          scrollToEnd();
        }

        setChat([...next, { role: "assistant", content: accumulated }]);
      } catch (err) {
        setError(
          err instanceof RateLimitError
            ? err.message
            : err instanceof Error
            ? `${err.message}. Try again in a moment.`
            : "Could not reach the coach.",
        );
      } finally {
        setStreamingText(null);
        scrollToEnd();
      }
    },
    [context, busy, messages, scrollToEnd, setChat, store.profile?.level],
  );

  // A question handed over from the analysis page fires once on arrival.
  useEffect(() => {
    if (presetSent.current || !preset) return;
    presetSent.current = true;
    void send(preset);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset]);

  useEffect(() => {
    scrollToEnd();
  }, [messages.length, scrollToEnd]);

  return (
    <div className="mx-auto flex h-[calc(100dvh-3.5rem)] max-w-4xl flex-col px-5 pt-7 sm:px-8 lg:h-dvh">
      <PageHeader
        title="AI Coach Assistant"
        subtitle="Ask anything about your strokes, practice or match play."
        action={
          messages.length > 0 ? (
            <Button variant="ghost" size="md" onClick={() => setChat([])} aria-label="Clear chat">
              <IconTrash className="h-4 w-4" />
              <span className="hidden sm:inline">Clear</span>
            </Button>
          ) : undefined
        }
      />

      {analysis ? (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <Pill tone="mint">
            {context.olderReport ? `Using your report from ${relativeDay(analysis.createdAt).toLowerCase()}` : "Using your latest report"}
          </Pill>
          <span className="truncate text-xs text-faint">
            {analysis.fileName} · {analysis.overall}/100
          </span>
          {context.olderReport && (
            <Link href="/coach" replace className="text-xs text-muted underline hover:text-lime focus-ring">
              Use latest instead
            </Link>
          )}
        </div>
      ) : (
        <div className="mb-4">
          <Notice icon={<IconUpload className="h-4 w-4" />}>
            No footage analysed yet, so the coach can only answer in general terms.{" "}
            <ButtonLink href="/upload" variant="ghost" size="sm" className="!h-auto !px-1 underline">
              Upload a clip
            </ButtonLink>{" "}
            to make this specific to your swing.
          </Notice>
        </div>
      )}

      {/* --------------------------------------------------------- thread */}
      <div
        ref={scrollRef}
        className="min-h-0 flex-1 space-y-6 overflow-y-auto rounded-2xl border border-line bg-panel/40 p-4 sm:p-6"
      >
        {messages.length === 0 && !busy && (
          <div className="flex h-full flex-col items-center justify-center py-10 text-center">
            <span className="mb-4 grid h-14 w-14 place-items-center rounded-full bg-lime/10 text-lime">
              <IconChat className="h-6 w-6" />
            </span>
            <h2 className="text-base font-semibold text-text">Coach CompX is ready</h2>
            <p className="mt-1.5 max-w-sm text-sm text-faint">
              Ask about technique, tactics, practice planning or how to fix something specific.
            </p>
          </div>
        )}

        {messages.map((message, i) => (
          <Bubble key={i} message={message} />
        ))}

        {streamingText !== null && (
          <Bubble message={{ role: "assistant", content: streamingText }} streaming />
        )}
      </div>

      {error && (
        <div className="mt-3">
          <Notice tone="warn" icon={<IconAlert className="h-4 w-4" />}>
            {error}
          </Notice>
        </div>
      )}

      {/* ------------------------------------------------------- starters */}
      {messages.length === 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {STARTERS.map((starter) => (
            <button
              key={starter}
              type="button"
              onClick={() => void send(starter)}
              className="rounded-full border border-line bg-panel px-3.5 py-1.5 text-xs text-muted transition-colors hover:border-lime hover:text-lime focus-ring"
            >
              {starter}
            </button>
          ))}
        </div>
      )}

      {/* -------------------------------------------------------- composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send(draft);
        }}
        className="mt-3 mb-6 flex items-end gap-2 rounded-2xl border border-line bg-panel p-2 transition-colors focus-within:border-lime"
      >
        <label htmlFor="coach-input" className="sr-only">
          Message Coach CompX
        </label>
        <textarea
          id="coach-input"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send(draft);
            }
          }}
          rows={1}
          disabled={busy}
          placeholder="Ask about wrist angle, split steps, topspin…"
          className="max-h-40 min-h-[2.75rem] flex-1 resize-none bg-transparent px-3 py-3 text-sm text-text placeholder:text-faint focus:outline-none disabled:opacity-60"
        />
        <Button type="submit" size="md" disabled={busy || !draft.trim()} aria-label="Send message">
          {busy ? <IconSpinner className="h-4 w-4" /> : <IconSend className="h-4 w-4" />}
        </Button>
      </form>
    </div>
  );
}

export default function CoachPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-4xl px-5 pt-7 sm:px-8">
          <div className="h-96 animate-pulse rounded-2xl bg-panel" />
        </div>
      }
    >
      <CoachView />
    </Suspense>
  );
}
