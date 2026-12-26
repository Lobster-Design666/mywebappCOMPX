import { NextResponse } from "next/server";
import { bandFor, buildDemoAnalysis } from "@/lib/demo-engine";
import { GeminiError, geminiJson, geminiKey, type Part } from "@/lib/gemini";
import { rateLimit, tooManyRequests, waitPhrase } from "@/lib/rate-limit";
import { LEVELS, PHASES, STROKE_TYPES } from "@/lib/types";
import type {
  Analysis,
  PhaseNote,
  ProComparison,
  StrokeKey,
  StrokeScore,
  StrokeType,
} from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 300;

const STROKE_KEYS: StrokeKey[] = ["forehand", "backhand", "serve", "footwork"];

/** Analyses allowed per visitor per window. Each one is a vision call on the Gemini quota. */
const ANALYZE_LIMIT = 8;
const ANALYZE_WINDOW_MS = 60 * 60_000;

/** A 1024px JPEG frame is a few hundred KB of base64; anything far bigger is not ours. */
const MAX_FRAME_CHARS = 1_500_000;
const MAX_THUMB_CHARS = 300_000;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

/**
 * Gemini's structured-output dialect: uppercase type names, no
 * `additionalProperties`, and `propertyOrdering` to pin field order.
 */
const SCHEMA = {
  type: "OBJECT",
  properties: {
    overall: { type: "INTEGER", description: "Overall technique score 0-100 for the whole clip." },
    summary: {
      type: "STRING",
      description:
        "Two or three sentences addressed to the player, naming their single biggest strength and the single highest-leverage fix.",
    },
    strokes: {
      type: "ARRAY",
      description: "Exactly four items, in the order forehand, backhand, serve, footwork.",
      items: {
        type: "OBJECT",
        properties: {
          key: { type: "STRING", enum: STROKE_KEYS },
          label: { type: "STRING", description: "Short display name, e.g. 'Forehand Drive'." },
          score: { type: "INTEGER", description: "0-100 for this stroke. Use 0 if not shown." },
          note: {
            type: "STRING",
            description:
              "One specific sentence about what the frames show for this stroke. If it never appears, say so plainly.",
          },
        },
        required: ["key", "label", "score", "note"],
        propertyOrdering: ["key", "label", "score", "note"],
      },
    },
    strengths: {
      type: "ARRAY",
      description: "Two to four things the player already does well. One sentence each.",
      items: { type: "STRING" },
    },
    improvements: {
      type: "ARRAY",
      description: "Two to four specific corrections, most important first. One sentence each.",
      items: { type: "STRING" },
    },
    phases: {
      type: "ARRAY",
      description:
        "Exactly four items breaking the swing into its phases, in order: preparation, backswing, contact, follow-through.",
      items: {
        type: "OBJECT",
        properties: {
          key: { type: "STRING", enum: PHASES.map((p) => p.key) },
          label: { type: "STRING" },
          observation: {
            type: "STRING",
            description: "What the frames actually show during this phase. One or two sentences.",
          },
          fix: {
            type: "STRING",
            description:
              "The single most useful adjustment for this phase, or an empty string if nothing needs changing.",
          },
          rating: { type: "STRING", enum: ["strong", "solid", "work-on"] },
        },
        required: ["key", "label", "observation", "fix", "rating"],
        propertyOrdering: ["key", "label", "observation", "fix", "rating"],
      },
    },
    proComparisons: {
      type: "ARRAY",
      description:
        "One entry per professional named in the prompt, describing the single clearest difference between their technique and this player's, phrased as something actionable.",
      items: {
        type: "OBJECT",
        properties: {
          pro: { type: "STRING" },
          difference: { type: "STRING" },
        },
        required: ["pro", "difference"],
        propertyOrdering: ["pro", "difference"],
      },
    },
    drills: {
      type: "ARRAY",
      description: "Two to four drills targeting those corrections.",
      items: {
        type: "OBJECT",
        properties: {
          name: { type: "STRING" },
          duration: { type: "STRING", description: "e.g. '15 min' or '20 reps'." },
          focus: { type: "STRING", description: "The specific fault this drill addresses." },
        },
        required: ["name", "duration", "focus"],
        propertyOrdering: ["name", "duration", "focus"],
      },
    },
  },
  required: [
    "overall",
    "summary",
    "strokes",
    "phases",
    "strengths",
    "improvements",
    "drills",
  ],
  propertyOrdering: [
    "overall",
    "summary",
    "strokes",
    "phases",
    "proComparisons",
    "strengths",
    "improvements",
    "drills",
  ],
};

function systemPrompt(level: string, strokeType: StrokeType) {
  const meta = STROKE_TYPES.find((s) => s.id === strokeType) ?? STROKE_TYPES[0];
  const pros = meta.pros.length
    ? [
        "",
        `Compare this player against these professionals, one entry each in proComparisons: ${meta.pros.join(", ")}.`,
        "For each, give the single clearest difference you can actually see in the frames, phrased as something the player could act on. Never claim the pro is in the footage.",
      ]
    : ["", "No professional comparison is expected for a general rally clip — return an empty proComparisons array."];

  return [
    "You are CompX, a tennis technique analyst. You are given still frames sampled in order from a single video of one player hitting.",
    `The player says this clip shows their ${meta.label.toLowerCase()}. Focus your analysis there.`,
    `The player describes their level as: ${level}. Calibrate scores against that level, not against tour professionals.`,
    "",
    "Break the swing into four phases — preparation, backswing, contact, follow-through — and for each say what the frames show and the single most useful adjustment. If a phase looks good, say so and leave its fix as an empty string.",
    "The frames are ordered in time, so use their sequence to judge phases: early frames are preparation, the middle is contact.",
    ...pros,
    "",
    "Judge only what the frames actually show. They are sampled seconds apart, so treat them as separate moments rather than one continuous swing.",
    "If a stroke never appears in the footage, score it 0 and say in its note that the clip does not show it. Do not invent an assessment.",
    "If the frames are too dark, too distant, or do not show tennis at all, say so plainly in the summary and score conservatively.",
    "",
    "Be concrete and physical: reference body parts, timing and positions you can see — shoulder turn, contact point height, knee bend, racquet face, balance at the finish.",
    "Avoid generic advice that would fit any player. Write to the player as 'you'.",
    "Keep every sentence short enough to read on a phone.",
    "",
    "For the strokes array: score the stroke named above from what you can see. Score the other three only if they genuinely appear in the frames; otherwise give them 0 and say the clip does not show them.",
  ].join("\n");
}

const clamp = (v: unknown) => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : 0;
};

const strings = (v: unknown, max: number) =>
  Array.isArray(v) ? v.filter((s): s is string => typeof s === "string" && !!s.trim()).slice(0, max) : [];

export async function POST(request: Request) {
  let body: {
    fileName?: string;
    fileSizeBytes?: number;
    durationSec?: number;
    frames?: string[];
    thumbnail?: string | null;
    level?: string;
    strokeType?: StrokeType;
    clipStartSec?: number;
    clipEndSec?: number;
  };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const fileName = typeof body.fileName === "string" ? body.fileName.slice(0, 200) : "clip.mp4";
  const fileSizeBytes = Number(body.fileSizeBytes) || 0;
  const durationSec = Number(body.durationSec) || 0;
  const thumbnail =
    typeof body.thumbnail === "string" &&
    body.thumbnail.startsWith("data:image/") &&
    body.thumbnail.length <= MAX_THUMB_CHARS
      ? body.thumbnail
      : null;
  // Only accept a known level: this string goes straight into the prompt.
  const level = LEVELS.find((l) => l === body.level) ?? "Intermediate";
  const strokeType: StrokeType =
    STROKE_TYPES.find((s) => s.id === body.strokeType)?.id ?? "forehand";
  const clipStartSec = Number(body.clipStartSec) || 0;
  const clipEndSec = Number(body.clipEndSec) || durationSec;
  const frames = Array.isArray(body.frames)
    ? body.frames
        .filter(
          (f): f is string =>
            typeof f === "string" && f.length > 0 && f.length <= MAX_FRAME_CHARS && BASE64.test(f),
        )
        .slice(0, 8)
    : [];

  const demo = () =>
    buildDemoAnalysis({
      fileName,
      fileSizeBytes,
      durationSec,
      thumbnail,
      strokeType,
      clipStartSec,
      clipEndSec,
    });

  if (!geminiKey()) {
    return NextResponse.json({
      analysis: demo(),
      notice:
        "Running in demo mode — no GOOGLE_GENERATIVE_AI_API_KEY is configured, so this report is simulated rather than read from your footage.",
    });
  }

  const limited = rateLimit("analyze", request, ANALYZE_LIMIT, ANALYZE_WINDOW_MS);
  if (!limited.ok) {
    return tooManyRequests(
      `You've hit the limit of ${ANALYZE_LIMIT} analyses per hour. Try again in ${waitPhrase(limited.retryAfterSec)}.`,
      limited.retryAfterSec,
    );
  }

  if (frames.length === 0) {
    return NextResponse.json({
      analysis: demo(),
      notice: "No frames could be read from that file, so a demo report was generated instead.",
    });
  }

  try {
    const parts: Part[] = [];
    frames.forEach((data, index) => {
      const at = durationSec
        ? ` (about ${Math.round((durationSec * index) / Math.max(frames.length - 1, 1))}s in)`
        : "";
      parts.push({ text: `Frame ${index + 1} of ${frames.length}${at}:` });
      parts.push({ inlineData: { mimeType: "image/jpeg", data } });
    });
    parts.push({
      text: `Analyse this player's technique from the ${frames.length} frames above and return the structured report.`,
    });

    const raw = await geminiJson({
      system: systemPrompt(level, strokeType),
      parts,
      schema: SCHEMA,
      maxOutputTokens: 8192,
    });
    const parsed = JSON.parse(raw) as Record<string, unknown>;

    const rawStrokes = Array.isArray(parsed.strokes) ? parsed.strokes : [];
    const strokes: StrokeScore[] = STROKE_KEYS.map((key, index) => {
      const match =
        (rawStrokes.find(
          (s): s is Record<string, unknown> =>
            typeof s === "object" && s !== null && (s as Record<string, unknown>).key === key,
        ) as Record<string, unknown> | undefined) ??
        (rawStrokes[index] as Record<string, unknown> | undefined);

      const score = clamp(match?.score);
      return {
        key,
        label:
          typeof match?.label === "string" && match.label.trim()
            ? match.label
            : key.charAt(0).toUpperCase() + key.slice(1),
        score,
        band: bandFor(score),
        note: typeof match?.note === "string" ? match.note : "Not visible in this clip.",
      };
    });

    const rawPhases = Array.isArray(parsed.phases) ? parsed.phases : [];
    const phases: PhaseNote[] = PHASES.map(({ key, label }) => {
      const match = rawPhases.find(
        (p): p is Record<string, unknown> =>
          typeof p === "object" && p !== null && (p as Record<string, unknown>).key === key,
      );
      const rating = match?.rating;
      return {
        key,
        label: typeof match?.label === "string" && match.label.trim() ? match.label : label,
        observation:
          typeof match?.observation === "string" ? match.observation : "Not clear from these frames.",
        fix: typeof match?.fix === "string" ? match.fix : "",
        rating: rating === "strong" || rating === "work-on" ? rating : "solid",
      };
    });

    const proComparisons: ProComparison[] = Array.isArray(parsed.proComparisons)
      ? parsed.proComparisons
          .filter(
            (p): p is { pro: string; difference: string } =>
              typeof p === "object" &&
              p !== null &&
              typeof (p as { pro?: unknown }).pro === "string" &&
              typeof (p as { difference?: unknown }).difference === "string",
          )
          .slice(0, 3)
      : [];

    const analysis: Omit<Analysis, "id" | "createdAt"> = {
      fileName,
      fileSizeBytes,
      durationSec,
      thumbnail,
      overall: clamp(parsed.overall),
      strokes,
      summary:
        typeof parsed.summary === "string" && parsed.summary.trim()
          ? parsed.summary
          : "Analysis complete.",
      strengths: strings(parsed.strengths, 4),
      improvements: strings(parsed.improvements, 4),
      drills: Array.isArray(parsed.drills)
        ? parsed.drills
            .filter(
              (d): d is { name: string; duration: string; focus: string } =>
                typeof d === "object" && d !== null && typeof (d as { name?: unknown }).name === "string",
            )
            .map((d) => ({
              name: d.name,
              duration: typeof d.duration === "string" ? d.duration : "10 min",
              focus: typeof d.focus === "string" ? d.focus : "General technique",
            }))
            .slice(0, 4)
        : [],
      source: "ai",
      strokeType,
      phases,
      proComparisons,
      clipStartSec,
      clipEndSec,
    };

    return NextResponse.json({ analysis });
  } catch (error) {
    const rateLimited =
      error instanceof GeminiError && (error.rateLimited || error.status === 503);
    console.error("[analyze] falling back to demo report:", error);
    return NextResponse.json({
      analysis: demo(),
      notice: rateLimited
        ? "The free Gemini tier is busy right now, so a demo report was generated instead. Wait a minute and upload again."
        : "The AI analysis could not be completed, so a demo report was generated instead.",
    });
  }
}
