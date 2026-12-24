import type { Database } from "@/integrations/supabase/types";

export type ThreatLevel = Database["public"]["Enums"]["threat_level"];
export type ImpairmentLevel = Database["public"]["Enums"]["impairment_level"];
export type Profile = Database["public"]["Tables"]["profiles"]["Row"];
export type Contact = Database["public"]["Tables"]["emergency_contacts"]["Row"];
export type Telemetry = Database["public"]["Tables"]["telemetry_stream"]["Row"];
export type DailyStats = Database["public"]["Tables"]["daily_stats"]["Row"];

export const THREAT_LEVELS: ThreatLevel[] = ["Normal", "Warning", "Alarming", "Collision"];

/** Sentinel values for when hardware is disconnected / no data available. */
export const NO_DATA_SENTINEL = "NO DATA" as const;
export const NOT_ACTIVE_SENTINEL = "NOT ACTIVE" as const;
export const DISCONNECTED_SENTINEL = "DISCONNECTED" as const;
export const NOT_READY_SENTINEL = "NOT READY" as const;
export const NO_HARDWARE_SENTINEL = "NO HARDWARE" as const;

/** Distance value shown when sensor is unavailable. */
export const NO_DISTANCE_PLACEHOLDER = "--";

export const IMPAIRMENT_LEVELS: ImpairmentLevel[] = ["Partial", "Legal Blindness", "Total"];

export const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];

export const MAX_DISTANCE_CM = 400;

/** Semantic token classes per threat level (high-contrast, valid Tailwind v4 classes). */
export const threatStyles: Record<
  ThreatLevel,
  { badge: string; text: string; bar: string; ring: string }
> = {
  Normal: {
    badge: "bg-emerald-500/20 text-emerald-400 border border-emerald-500/40",
    text: "text-emerald-400",
    bar: "bg-emerald-400",
    ring: "stroke-emerald-400",
  },
  Warning: {
    badge: "bg-amber-500/20 text-amber-400 border border-amber-500/40",
    text: "text-amber-400",
    bar: "bg-amber-400",
    ring: "stroke-amber-400",
  },
  Alarming: {
    badge: "bg-orange-500/20 text-orange-400 border border-orange-500/40",
    text: "text-orange-400",
    bar: "bg-orange-400",
    ring: "stroke-orange-400",
  },
  Collision: {
    badge: "bg-rose-500/20 text-rose-400 border border-rose-500/40",
    text: "text-rose-400",
    bar: "bg-rose-500",
    ring: "stroke-rose-500",
  },
};

export function classifyDistance(distanceCm: number): ThreatLevel {
  if (distanceCm < 50) return "Collision";
  if (distanceCm < 100) return "Alarming";
  if (distanceCm <= 300) return "Warning";
  return "Normal";
}

/** YYYY-MM-DD in the user's own time zone (toISOString would use UTC). */
export function localDate(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function relativeTime(iso: string): string {
  const diff = Math.max(0, Date.now() - new Date(iso).getTime());
  const s = Math.round(diff / 1000);
  if (s < 60) return `${s} second${s === 1 ? "" : "s"} ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} minute${m === 1 ? "" : "s"} ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hour${h === 1 ? "" : "s"} ago`;
  const d = Math.round(h / 24);
  return `${d} day${d === 1 ? "" : "s"} ago`;
}

export const AI_VOICE_STORAGE_KEY = "netrasense:ai_voice";

export interface AiVoiceProfile {
  id: string;
  name: string;
  vibe: string;
  lang: "EN" | "HIN";
  speechLang: string;
  gender: "female" | "male";
  pitch: number;
  rate: number;
  sampleText: string;
}

export const AI_VOICE_PROFILES: AiVoiceProfile[] = [
  {
    id: "nova",
    name: "Nova",
    vibe: "Female & Natural",
    lang: "EN",
    speechLang: "en-US",
    gender: "female",
    pitch: 1.05,
    rate: 1.0,
    sampleText: "Hello! I am Nova, calm and natural.",
  },
  {
    id: "echo",
    name: "Echo",
    vibe: "Male & Deep",
    lang: "EN",
    speechLang: "en-US",
    gender: "male",
    pitch: 0.75,
    rate: 0.98,
    sampleText: "Hello! I am Echo, deep and strong.",
  },
  {
    id: "swara",
    name: "Swara",
    vibe: "Hindi & Fluent",
    lang: "HIN",
    speechLang: "hi-IN",
    gender: "female",
    pitch: 1.05,
    rate: 0.98,
    sampleText: "नमस्ते! मैं स्वरा हूँ, हिंदी और इंग्लिश में।",
  },
  {
    id: "zephyr",
    name: "Zephyr",
    vibe: "Fast & Alert",
    lang: "EN",
    speechLang: "en-US",
    gender: "female",
    pitch: 1.25,
    rate: 1.32,
    sampleText: "Ready! I am Zephyr, fast and alert navigation.",
  },
];

// In-memory voices cache for reliable access across browser async lifecycles
let cachedSpeechVoices: SpeechSynthesisVoice[] = [];
if (typeof window !== "undefined" && "speechSynthesis" in window) {
  cachedSpeechVoices = window.speechSynthesis.getVoices();
  window.speechSynthesis.onvoiceschanged = () => {
    cachedSpeechVoices = window.speechSynthesis.getVoices();
  };
}

export function speak(text: string, overrideVoiceId?: string) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;

  const savedVoiceId =
    overrideVoiceId || window.localStorage.getItem(AI_VOICE_STORAGE_KEY) || "nova";
  const profile: AiVoiceProfile =
    AI_VOICE_PROFILES.find((p) => p.id === savedVoiceId) ?? AI_VOICE_PROFILES[0]!;

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.pitch = profile.pitch;
  utterance.rate = profile.rate;
  utterance.lang = profile.speechLang;

  // Retrieve current or cached voices
  let voices = window.speechSynthesis.getVoices();
  if (!voices || voices.length === 0) {
    voices = cachedSpeechVoices;
  }

  const hasHindiScript = /[\u0900-\u097F]/.test(text);

  if (voices && voices.length > 0) {
    // Discriminate between distinct female and male synthesizers
    const femaleVoice =
      voices.find((v) => /zira|samantha|jenny|female/i.test(v.name)) ||
      voices.find((v) => !/male|david|mark|alex|george/i.test(v.name) && v.lang.startsWith("en")) ||
      voices[0];

    const maleVoice =
      voices.find((v) => /david|alex|guy|mark|george|male/i.test(v.name)) ||
      voices.find((v) => v !== femaleVoice) ||
      voices[0];

    const hindiVoice =
      voices.find(
        (v) => v.lang.startsWith("hi") || /hindi|हिन्दी|swara|madhur|lekha/i.test(v.name),
      ) ||
      voices.find((v) => v.lang === "en-IN" || /neerja|heera|rishi/i.test(v.name)) ||
      null;

    let matchedVoice: SpeechSynthesisVoice | null = null;

    if (profile.id === "swara" || hasHindiScript) {
      matchedVoice = hindiVoice ?? femaleVoice ?? null;
    } else if (profile.id === "echo") {
      matchedVoice = maleVoice ?? null;
    } else {
      matchedVoice = femaleVoice ?? null;
    }

    if (matchedVoice) {
      utterance.voice = matchedVoice;
    }
  }

  // Cancel prior speech and queue immediately
  window.speechSynthesis.cancel();
  setTimeout(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.speak(utterance);
    }
  }, 25);
}

export const DETECTED_OBJECTS = [
  "Moving Vehicle",
  "Stairs",
  "Pole",
  "Pedestrian",
  "Low Wall",
  "Open Door",
  "Kerb Edge",
  "Parked Bicycle",
];

export function toCsv(rows: Telemetry[]): string {
  const header = ["Timestamp", "Detected Object", "Distance (cm)", "Threat Level", "Action Taken"];
  const body = rows.map((r) =>
    [
      new Date(r.created_at).toISOString(),
      r.detected_object,
      String(r.distance_cm),
      r.threat_level,
      r.action_taken ?? "Logged",
    ]
      .map((cell) => `"${cell.replace(/"/g, '""')}"`)
      .join(","),
  );
  return [header.join(","), ...body].join("\n");
}

/**
 * Status strings arrive SHOUTING from several sources. Lower-case them for
 * reading while keeping the acronyms people actually recognise.
 */
const KEEP_UPPERCASE = new Set([
  "USB",
  "AI",
  "FPS",
  "YOLO",
  "HC-SR04",
  "CM",
  "ID",
  "SOS",
  "GPU",
  "CPU",
]);

export function prettyStatus(value: string): string {
  const words = value.split(" ").map((word) => {
    const bare = word.replace(/[()·]/g, "");
    if (KEEP_UPPERCASE.has(bare)) return word;
    return word.toLowerCase();
  });
  const joined = words.join(" ");
  return joined.charAt(0).toUpperCase() + joined.slice(1);
}
