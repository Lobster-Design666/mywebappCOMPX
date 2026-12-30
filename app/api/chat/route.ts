import { NextResponse } from "next/server";
import { GeminiError, geminiKey, geminiStream } from "@/lib/gemini";
import { rateLimit, tooManyRequests, waitPhrase } from "@/lib/rate-limit";
import { CAMERA_VIEWS, LEVELS, PHASES, STROKE_TYPES } from "@/lib/types";
import type { Analysis, ChatMessage, StrokeKey } from "@/lib/types";
import type { HistoryPoint } from "@/lib/coach";

export const runtime = "nodejs";
export const maxDuration = 300;

/** Coach messages allowed per visitor per window. */
const CHAT_LIMIT = 30;
const CHAT_WINDOW_MS = 10 * 60_000;

const MAX_MESSAGE_CHARS = 2000;
const MAX_FIELD_CHARS = 600;

const text = (v: unknown, max = MAX_FIELD_CHARS) => (typeof v === "string" ? v.slice(0, max) : "");
const score = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : 0;
};

/**
 * The client sends its latest report so replies are grounded in it. Rebuild it
 * from scratch with only the fields the prompt uses, each length-capped, so a
 * crafted request cannot stuff the system prompt.
 */
function sanitizeAnalysis(raw: unknown): Analysis | null {
  if (!raw || typeof raw !== "object") return null;
  const a = raw as Record<string, unknown>;
  const list = (v: unknown, max: number) => (Array.isArray(v) ? v.slice(0, max) : []);
  const createdAt = new Date(text(a.createdAt, 40));

  return {
    id: text(a.id, 60),
    fileName: text(a.fileName, 120) || "clip",
    fileSizeBytes: 0,
    durationSec: 0,
    createdAt: Number.isNaN(createdAt.getTime()) ? new Date().toISOString() : createdAt.toISOString(),
    thumbnail: null,
    overall: score(a.overall),
    strokes: list(a.strokes, 4).map((s) => {
      const r = (s ?? {}) as Record<string, unknown>;
      const key = (["forehand", "backhand", "serve", "footwork"] as StrokeKey[]).find((k) => k === r.key);
      return {
        key: key ?? "forehand",
        label: text(r.label, 40) || "Stroke",
        score: score(r.score),
        band: "developing",
        note: text(r.note),
      };
    }),
    summary: text(a.summary, 1200),
    strengths: list(a.strengths, 4).map((s) => text(s)).filter(Boolean),
    improvements: list(a.improvements, 4).map((i) => text(i)).filter(Boolean),
    drills: list(a.drills, 4).map((d) => {
      const r = (d ?? {}) as Record<string, unknown>;
      return {
        name: text(r.name, 80) || "Drill",
        duration: text(r.duration, 30) || "10 min",
        focus: text(r.focus, 200) || "technique",
      };
    }),
    source: a.source === "ai" ? "ai" : "demo",
    strokeType: STROKE_TYPES.find((s) => s.id === a.strokeType)?.id,
    cameraView: CAMERA_VIEWS.find((v) => v.id === a.cameraView)?.id,
    phases: list(a.phases, 4).flatMap((p) => {
      const r = (p ?? {}) as Record<string, unknown>;
      const phase = PHASES.find((ph) => ph.key === r.key);
      if (!phase) return [];
      const rating = r.rating === "strong" || r.rating === "work-on" ? r.rating : "solid";
      return [{ key: phase.key, label: phase.label, observation: text(r.observation), fix: text(r.fix), rating }];
    }),
    proComparisons: list(a.proComparisons, 3).flatMap((p) => {
      const r = (p ?? {}) as Record<string, unknown>;
      const pro = text(r.pro, 60);
      const difference = text(r.difference);
      return pro && difference ? [{ pro, difference }] : [];
    }),
  };
}

/** Past sessions for progress questions: dates, strokes and overall scores only. */
function sanitizeHistory(raw: unknown): HistoryPoint[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(-8).flatMap((h) => {
    const r = (h ?? {}) as Record<string, unknown>;
    const date = new Date(text(r.createdAt, 40));
    if (Number.isNaN(date.getTime())) return [];
    return [
      {
        createdAt: date.toISOString(),
        strokeType: STROKE_TYPES.find((s) => s.id === r.strokeType)?.id,
        overall: score(r.overall),
        demo: r.demo === true,
        open: r.open === true,
      },
    ];
  });
}

const strokeName = (id?: string) => STROKE_TYPES.find((s) => s.id === id)?.label.toLowerCase();
const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

function historyContext(history: HistoryPoint[]): string {
  if (history.length < 2) return "";
  const lines = history.map(
    (h) => `- ${shortDate(h.createdAt)}: ${strokeName(h.strokeType) ?? "clip"} ${h.overall}/100${h.demo ? " (demo, not real)" : ""}${h.open ? " ← the report open now" : ""}`,
  );
  return [
    "",
    "Their sessions so far, oldest first (overall score per clip). Use this for questions about progress, and only compare like strokes:",
    ...lines,
  ].join("\n");
}

function analysisContext(analysis: Analysis | null, olderReport: boolean, history: HistoryPoint[]): string {
  if (!analysis) {
    return "The player has not analysed any footage yet. If they ask about their own technique, tell them to upload a clip first, then answer the general question as best you can.";
  }
  const stroke = strokeName(analysis.strokeType);
  const view = CAMERA_VIEWS.find((v) => v.id === analysis.cameraView)?.label.toLowerCase();
  const phases = analysis.phases ?? [];
  const pros = analysis.proComparisons ?? [];
  return [
    `${olderReport ? "The report the player has open — an older one, not their latest" : "Their most recent analysis"} (${analysis.fileName}, uploaded ${new Date(
      analysis.createdAt,
    ).toDateString()}${stroke ? `, a ${stroke} clip` : ""}${view ? ` filmed from a ${view === "behind" ? "view behind the player" : view}` : ""}) scored ${analysis.overall}/100 overall.`,
    olderReport ? "Talk about this report. If they ask about recent form, use the session history below." : "",
    "",
    "Per-stroke results:",
    analysis.strokes.map((s) => `- ${s.label}: ${s.score}/100 — ${s.note}`).join("\n"),
    "",
    `Summary given to them: ${analysis.summary}`,
    analysis.strengths.length
      ? `\nStrengths noted:\n${analysis.strengths.map((s) => `- ${s}`).join("\n")}`
      : "",
    analysis.improvements.length
      ? `\nCorrections already flagged:\n${analysis.improvements.map((i) => `- ${i}`).join("\n")}`
      : "",
    phases.length
      ? `\nPhase by phase:\n${phases
          .map((p) => `- ${p.label} (${p.rating}): ${p.observation}${p.fix ? ` Fix: ${p.fix}` : ""}`)
          .join("\n")}`
      : "",
    pros.length ? `\nCompared with pros:\n${pros.map((p) => `- ${p.pro}: ${p.difference}`).join("\n")}` : "",
    analysis.drills.length
      ? `\nDrills prescribed:\n${analysis.drills.map((d) => `- ${d.name} (${d.duration}): ${d.focus}`).join("\n")}`
      : "",
    analysis.source === "demo"
      ? "\nNote: this report was simulated in demo mode, not derived from real footage. Do not present its specifics as observed fact — if the player asks about details, say the numbers are placeholders."
      : "",
    historyContext(history),
  ]
    .filter(Boolean)
    .join("\n");
}

function systemPrompt(analysis: Analysis | null, olderReport: boolean, history: HistoryPoint[], level: string) {
  return [
    "You are Coach CompX, a tennis coach talking to a player through a chat window.",
    `The player describes their level as: ${level}.`,
    "",
    analysisContext(analysis, olderReport, history),
    "",
    "How to reply:",
    "- Answer in two or three short paragraphs at most. This is a chat, not an article.",
    "- Be specific and physical. Name the body part, the timing, and what it should feel like.",
    "- When you prescribe a drill, say how long to do it and what to watch for.",
    "- Tennis, technique, tactics, practice planning, fitness and injury-prevention basics are all in scope. For medical questions beyond general prevention, tell them to see a physio.",
    "- Never invent details about footage you were not given. If you do not know, say so and ask what they noticed.",
    "- Write plain text only. No markdown at all — no headers, no asterisks for bold or italic, no backticks. If you list steps or drills, start each line with a dash.",
  ].join("\n");
}

function demoReply(analysis: Analysis | null, question: string): string {
  const weakest = analysis ? [...analysis.strokes].sort((a, b) => a.score - b.score)[0] : null;
  const drill = analysis?.drills[0];
  return [
    analysis
      ? `Looking at your last session, the clearest thing to work on is your ${weakest?.label.toLowerCase()} — it came back at ${weakest?.score}/100. ${weakest?.note}`
      : "I do not have any footage from you yet, so I can only answer this in general terms. Upload a clip from the Upload page and I can give you something specific to your own swing.",
    "",
    drill
      ? `A good place to start is "${drill.name}" — ${drill.duration}, focused on ${drill.focus.toLowerCase()}. Do it at the start of a session while you are fresh, and stop the moment the movement gets sloppy.`
      : "Start with slow shadow swings before you hit anything. Quality of movement first, speed second.",
    "",
    `(Demo mode: this reply is canned because no Gemini API key is configured. With one set, Coach CompX answers "${question.slice(0, 60)}${question.length > 60 ? "…" : ""}" for real.)`,
  ].join("\n");
}

function textStream(text: string): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const chunks = text.match(/\s*\S+/g) ?? [text];
  let i = 0;
  return new ReadableStream({
    async pull(controller) {
      if (i >= chunks.length) {
        controller.close();
        return;
      }
      controller.enqueue(encoder.encode(chunks[i++]));
      await new Promise((resolve) => setTimeout(resolve, 18));
    },
  });
}

export async function POST(request: Request) {
  let body: { messages?: ChatMessage[]; analysis?: unknown; olderReport?: unknown; history?: unknown; level?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const messages = (Array.isArray(body.messages) ? body.messages : [])
    .filter(
      (m): m is ChatMessage =>
        !!m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string",
    )
    .slice(-16)
    .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_MESSAGE_CHARS) }));

  if (messages.length === 0) {
    return NextResponse.json({ error: "No messages provided." }, { status: 400 });
  }

  // Gemini requires the conversation to open on a user turn.
  while (messages.length && messages[0].role === "assistant") messages.shift();

  const analysis = sanitizeAnalysis(body.analysis);
  const olderReport = !!analysis && body.olderReport === true;
  const history = analysis ? sanitizeHistory(body.history) : [];
  // Only accept a known level: this string goes straight into the prompt.
  const level = LEVELS.find((l) => l === body.level) ?? "Intermediate";
  const lastUser = [...messages].reverse().find((m) => m.role === "user")?.content ?? "";

  const headers = {
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Accel-Buffering": "no",
  };

  if (!geminiKey() || messages.length === 0) {
    return new Response(textStream(demoReply(analysis, lastUser)), { headers });
  }

  const limited = rateLimit("chat", request, CHAT_LIMIT, CHAT_WINDOW_MS);
  if (!limited.ok) {
    return tooManyRequests(
      `Coach CompX needs a breather — you've sent ${CHAT_LIMIT} messages in 10 minutes. Try again in ${waitPhrase(limited.retryAfterSec)}.`,
      limited.retryAfterSec,
    );
  }

  try {
    const stream = await geminiStream({ system: systemPrompt(analysis, olderReport, history, level), messages });
    return new Response(stream, { headers });
  } catch (error) {
    const busy =
      error instanceof GeminiError && (error.rateLimited || error.status === 503);
    console.error("[chat] falling back:", error);
    const message = busy
      ? "The free Gemini tier is busy right now — give it a minute and ask again.\n\n" +
        demoReply(analysis, lastUser)
      : demoReply(analysis, lastUser);
    return new Response(textStream(message), { headers });
  }
}
