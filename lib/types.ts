export type Band = "elite" | "good" | "developing" | "needs-work";

export type StrokeKey = "forehand" | "backhand" | "serve" | "footwork";

export interface StrokeScore {
  key: StrokeKey;
  label: string;
  score: number;
  band: Band;
  note: string;
}

export type StrokeType =
  | "forehand"
  | "backhand-2h"
  | "backhand-1h"
  | "serve"
  | "volley"
  | "overhead"
  | "rally";

export interface StrokeTypeMeta {
  id: StrokeType;
  label: string;
  short: string;
  /** Professionals the model is asked to compare the player against. */
  pros: string[];
}

export const STROKE_TYPES: StrokeTypeMeta[] = [
  { id: "forehand", label: "Forehand", short: "FH", pros: ["Carlos Alcaraz", "Roger Federer", "Iga Swiatek"] },
  { id: "backhand-2h", label: "Two-handed backhand", short: "2HBH", pros: ["Novak Djokovic", "Jannik Sinner", "Aryna Sabalenka"] },
  { id: "backhand-1h", label: "One-handed backhand", short: "1HBH", pros: ["Stan Wawrinka", "Roger Federer", "Lorenzo Musetti"] },
  { id: "serve", label: "Serve", short: "Serve", pros: ["Pete Sampras", "Roger Federer", "Serena Williams"] },
  { id: "volley", label: "Volley", short: "Volley", pros: ["Roger Federer", "Stefan Edberg", "Martina Navratilova"] },
  { id: "overhead", label: "Overhead / smash", short: "Smash", pros: ["Pete Sampras", "Roger Federer", "Aryna Sabalenka"] },
  { id: "rally", label: "General rally", short: "Rally", pros: [] },
];

/** The four phases every swing is broken into. */
export type PhaseKey = "preparation" | "backswing" | "contact" | "follow-through";

export interface PhaseNote {
  key: PhaseKey;
  label: string;
  observation: string;
  fix: string;
  rating: "strong" | "solid" | "work-on";
  /** 1-based index of the analysed frame that best shows this phase. */
  frameIndex?: number;
  /** Small data-URL still of that frame, attached by the client. */
  frame?: string;
  /** Where in the clip that frame was taken, in seconds. */
  frameTimeSec?: number;
}

export const PHASES: { key: PhaseKey; label: string }[] = [
  { key: "preparation", label: "Preparation" },
  { key: "backswing", label: "Backswing" },
  { key: "contact", label: "Contact" },
  { key: "follow-through", label: "Follow-through" },
];

export interface ProComparison {
  pro: string;
  difference: string;
}

export interface Drill {
  name: string;
  duration: string;
  focus: string;
}

export interface Analysis {
  id: string;
  fileName: string;
  fileSizeBytes: number;
  durationSec: number;
  createdAt: string;
  thumbnail: string | null;
  overall: number;
  strokes: StrokeScore[];
  summary: string;
  strengths: string[];
  improvements: string[];
  drills: Drill[];
  source: "ai" | "demo";
  /** Which stroke the player said the clip shows. */
  strokeType?: StrokeType;
  /** Phase-by-phase swing breakdown. */
  phases?: PhaseNote[];
  /** How the swing differs from named professionals. */
  proComparisons?: ProComparison[];
  /** Segment of the original clip that was analysed. */
  clipStartSec?: number;
  clipEndSec?: number;
}

export interface Profile {
  name: string;
  level: string;
  createdAt: string;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface StoreShape {
  version: number;
  profile: Profile | null;
  analyses: Analysis[];
  chat: ChatMessage[];
}

export interface StreakSummary {
  current: number;
  longest: number;
  total: number;
  thisMonth: number;
  activeDays: string[];
  analysedToday: boolean;
}

export const LEVELS = [
  "Beginner",
  "Improver",
  "Intermediate",
  "Advanced",
  "Competitive / ITF",
] as const;

export const BAND_LABEL: Record<Band, string> = {
  elite: "Elite",
  good: "Good",
  developing: "Developing",
  "needs-work": "Needs work",
};
