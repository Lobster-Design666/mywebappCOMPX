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

/** Where the camera was when the clip was filmed. */
export type CameraView = "side" | "front" | "back";

export interface CameraViewMeta {
  id: CameraView;
  label: string;
  /** Shown under the picker so players know what each angle is good for. */
  hint: string;
  /** Told to the model: what this angle shows well and what it hides. */
  guidance: string;
}

export const CAMERA_VIEWS: CameraViewMeta[] = [
  {
    id: "side",
    label: "Side view",
    hint: "Best all-round: contact point, swing path and weight transfer.",
    guidance:
      "The camera is side-on to the player. This angle shows contact point (in front of or beside the body), swing path low-to-high, racquet drop, knee bend, posture and forward weight transfer well. It hides shoulder and hip rotation depth and the direction the ball leaves.",
  },
  {
    id: "front",
    label: "Front view",
    hint: "Facing you: shoulder turn, racquet face and balance.",
    guidance:
      "The camera faces the player from in front (across the net or facing them). This angle shows unit turn and shoulder rotation, racquet face at contact, head stillness, width of stance and left-right balance well. It hides contact point depth (how far in front) and the low-to-high swing path.",
  },
  {
    id: "back",
    label: "Behind",
    hint: "From behind: footwork, recovery and serve toss.",
    guidance:
      "The camera is behind the player, looking the way they hit. This angle shows footwork, split step, spacing to the ball, recovery steps, swing direction toward the target and (for serves) toss placement and trunk alignment well. It hides the racquet face and contact point, which the body often blocks.",
  },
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
  /** Where the camera was. Older reports don't have it. */
  cameraView?: CameraView;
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
