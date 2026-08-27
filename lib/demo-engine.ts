import { PHASES, STROKE_TYPES } from "./types";
import type {
  Analysis,
  Band,
  Drill,
  PhaseNote,
  ProComparison,
  StrokeKey,
  StrokeScore,
  StrokeType,
} from "./types";

/** Deterministic 32-bit hash so the same clip always yields the same demo report. */
function hash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function makeRandom(seed: number) {
  let state = seed || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 4294967296;
  };
}

function pick<T>(rand: () => number, items: readonly T[]): T {
  return items[Math.floor(rand() * items.length) % items.length];
}

export function bandFor(score: number): Band {
  if (score >= 88) return "elite";
  if (score >= 74) return "good";
  if (score >= 58) return "developing";
  return "needs-work";
}

const STROKE_META: { key: StrokeKey; label: string }[] = [
  { key: "forehand", label: "Forehand Drive" },
  { key: "backhand", label: "Backhand" },
  { key: "serve", label: "Serve Mechanics" },
  { key: "footwork", label: "Footwork & Recovery" },
];

const NOTES: Record<StrokeKey, readonly string[]> = {
  forehand: [
    "Topspin trajectory and contact point are consistent across the rally.",
    "Racquet drop is compact, though the follow-through cuts off early.",
    "Good hip rotation, but the non-dominant arm drops before contact.",
  ],
  backhand: [
    "Wrist stays stable through contact; shoulder turn could start sooner.",
    "Slice depth is reliable; the drive backhand loses height over the net.",
    "Preparation is late on balls hit to the outside third of the court.",
  ],
  serve: [
    "Ball toss is repeatable; the trophy position collapses under pressure.",
    "Leg drive is under-used — the body lands short of the baseline.",
    "Racquet face closes early, sending first serves into the net tape.",
  ],
  footwork: [
    "Split step timing is consistent, recovery to centre is a step slow.",
    "Wide balls are reached with a lunge instead of an adjustment step.",
    "Good lateral coverage; forward movement to short balls is hesitant.",
  ],
};

const STRENGTHS = [
  "Consistent contact point out in front on the forehand side.",
  "Racquet head speed is well above level average through the hitting zone.",
  "Balanced finish — you hold your posture after each stroke.",
  "Good court awareness; you recover toward the middle after most shots.",
  "Ball toss on the serve is repeatable within a tight window.",
];

const IMPROVEMENTS = [
  "Start the shoulder turn earlier — preparation is roughly half a beat late.",
  "Extend through contact rather than pulling the racquet across your body.",
  "Bend the knees deeper on low balls instead of dropping the racquet head.",
  "Use your legs on the serve; there is very little upward drive off the ground.",
  "Recover a step further behind the baseline after deep returns.",
];

const DRILL_POOL: Drill[] = [
  { name: "Wall rally control", duration: "12 min", focus: "Contact point consistency" },
  { name: "Shadow swings with pause", duration: "8 min", focus: "Early preparation" },
  { name: "Service box targeting", duration: "15 min", focus: "First serve placement" },
  { name: "Cross-court depth ladder", duration: "20 min", focus: "Rally depth control" },
  { name: "Split-step reaction drill", duration: "10 min", focus: "Footwork timing" },
  { name: "Closed stance backhands", duration: "20 reps", focus: "Core and shoulder rotation" },
  { name: "Toss-and-catch serve reset", duration: "5 min", focus: "Ball toss repeatability" },
];

const PHASE_NOTES: Record<string, readonly string[]> = {
  preparation: [
    "Unit turn starts as the ball crosses the net, which is good timing.",
    "Shoulders begin turning a beat after the bounce — earlier would buy you time.",
    "Racquet take-back is compact and repeatable across the frames.",
  ],
  backswing: [
    "Racquet drops below the ball height, setting up a clean low-to-high path.",
    "The loop is a little wide, which costs you time on faster balls.",
    "Wrist stays laid back through the drop — exactly what you want.",
  ],
  contact: [
    "Contact is out in front of the lead hip with a stable head position.",
    "Contact drifts slightly behind the body, which is where the depth is being lost.",
    "Racquet face looks square at impact with the elbow comfortably extended.",
  ],
  "follow-through": [
    "Finish is high across the body and you hold your balance afterwards.",
    "The follow-through cuts off early rather than wrapping around the shoulder.",
    "Weight transfers forward and you recover toward the middle straight away.",
  ],
};

const PHASE_FIXES: Record<string, readonly string[]> = {
  preparation: ["Start the shoulder turn as the ball bounces, not after.", ""],
  backswing: ["Keep the loop tighter so the racquet is ready sooner.", ""],
  contact: ["Meet the ball a foot further in front of your lead hip.", ""],
  "follow-through": ["Finish over the opposite shoulder and hold it for a beat.", ""],
};

export function buildDemoAnalysis(input: {
  fileName: string;
  fileSizeBytes: number;
  durationSec: number;
  thumbnail?: string | null;
  strokeType?: StrokeType;
  clipStartSec?: number;
  clipEndSec?: number;
}): Omit<Analysis, "id" | "createdAt"> {
  const rand = makeRandom(hash(`${input.fileName}:${input.fileSizeBytes}`));

  const strokes: StrokeScore[] = STROKE_META.map((meta) => {
    const score = Math.round(52 + rand() * 43);
    return {
      key: meta.key,
      label: meta.label,
      score,
      band: bandFor(score),
      note: pick(rand, NOTES[meta.key]),
    };
  });

  const overall = Math.round(strokes.reduce((sum, s) => sum + s.score, 0) / strokes.length);
  const weakest = [...strokes].sort((a, b) => a.score - b.score)[0];
  const strongest = [...strokes].sort((a, b) => b.score - a.score)[0];

  const drills = [...DRILL_POOL].sort(() => rand() - 0.5).slice(0, 3);

  const strengths = [...STRENGTHS].sort(() => rand() - 0.5).slice(0, 3);
  const improvements = [...IMPROVEMENTS].sort(() => rand() - 0.5).slice(0, 3);

  const meta = STROKE_TYPES.find((s) => s.id === input.strokeType) ?? STROKE_TYPES[0];

  const phases: PhaseNote[] = PHASES.map(({ key, label }) => {
    const score = rand();
    return {
      key,
      label,
      observation: pick(rand, PHASE_NOTES[key] ?? ["Nothing notable in these frames."]),
      fix: pick(rand, PHASE_FIXES[key] ?? [""]),
      rating: score > 0.66 ? "strong" : score > 0.33 ? "solid" : "work-on",
    };
  });

  const proComparisons: ProComparison[] = meta.pros.map((pro) => ({
    pro,
    difference: pick(rand, [
      `${pro} turns the shoulders noticeably earlier, which is why the swing never looks rushed.`,
      `${pro} makes contact further in front, giving the ball a longer runway through the strings.`,
      `${pro} keeps the head still through contact where yours starts tracking the ball early.`,
      `${pro} drives up through the legs rather than swinging with the arm alone.`,
    ]),
  }));

  return {
    fileName: input.fileName,
    fileSizeBytes: input.fileSizeBytes,
    durationSec: input.durationSec,
    thumbnail: input.thumbnail ?? null,
    overall,
    strokes,
    summary:
      `Your ${strongest.label.toLowerCase()} is the strongest part of this clip, scoring ${strongest.score}. ` +
      `The clearest gain available is on your ${weakest.label.toLowerCase()} at ${weakest.score} — ` +
      `${weakest.note.charAt(0).toLowerCase()}${weakest.note.slice(1)}`,
    strengths,
    improvements,
    drills,
    source: "demo",
    strokeType: meta.id,
    phases,
    proComparisons,
    clipStartSec: input.clipStartSec,
    clipEndSec: input.clipEndSec,
  };
}
