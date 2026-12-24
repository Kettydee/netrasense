import type { ThreatLevel } from "@/lib/netrasense";

/**
 * Shared by the landing page's scroll story and its 3D scene, so the number on
 * screen and the obstacle in the scene always agree.
 */

/** Share of the scroll spent drawing the range rings before anything approaches. */
export const STORY_INTRO = 0.16;

/** The obstacle starts just outside the outer ring and stops at arm's length. */
export const STORY_START_CM = 420;
export const STORY_END_CM = 22;

export const clamp01 = (value: number) => Math.min(Math.max(value, 0), 1);

export const smoothstep = (edge0: number, edge1: number, value: number) => {
  const t = clamp01((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
};

/**
 * Each zone gets an equal share of the scroll, rather than a share in
 * proportion to its width in centimetres. A linear mapping spent most of the
 * scroll in Clear and rushed through Collision, the opposite of what matters.
 */
const STOPS = [STORY_START_CM, 300, 100, 50, STORY_END_CM];

/** Obstacle distance for a given scroll progress through the pinned section. */
export function storyDistanceCm(progress: number): number {
  const t = clamp01((progress - STORY_INTRO) / (1 - STORY_INTRO));
  const segments = STOPS.length - 1;
  const index = Math.min(Math.floor(t * segments), segments - 1);
  const local = t * segments - index;
  return STOPS[index]! + (STOPS[index + 1]! - STOPS[index]!) * local;
}

/** Mirrors classifyDistance in netrasense.ts; a test holds the two together. */
export function zoneFor(distanceCm: number): ThreatLevel {
  if (distanceCm < 50) return "Collision";
  if (distanceCm < 100) return "Alarming";
  if (distanceCm <= 300) return "Warning";
  return "Normal";
}

export interface ZoneCopy {
  level: ThreatLevel;
  label: string;
  measure: string;
  from: number;
  to: number;
  tone: string;
  track: string;
  body: string;
}

/** Far to near, as you would meet them walking towards something. */
export const ZONES: ZoneCopy[] = [
  {
    level: "Normal",
    label: "Clear",
    measure: "300+ cm",
    from: 300,
    to: 400,
    tone: "text-normal",
    track: "bg-normal",
    body: "Nothing within range. The dashboard stays quiet and the voice stays silent — the system only speaks when it has something worth saying.",
  },
  {
    level: "Warning",
    label: "Warning",
    measure: "100–300 cm",
    from: 100,
    to: 300,
    tone: "text-warning",
    track: "bg-warning",
    body: "An obstacle enters range. The proximity meter moves, the reading is written to the incident history, and a caregiver watching the dashboard sees it at once.",
  },
  {
    level: "Alarming",
    label: "Alarming",
    measure: "50–100 cm",
    from: 50,
    to: 100,
    tone: "text-alarming",
    track: "bg-alarming",
    body: "Close enough to matter. The browser speaks the object and its distance out loud, and the threat badge changes colour.",
  },
  {
    level: "Collision",
    label: "Collision",
    measure: "0–50 cm",
    from: 0,
    to: 50,
    tone: "text-collision",
    track: "bg-collision",
    body: "Immediate. The warning is spoken at once, and the emergency contacts are one tap from a phone call.",
  },
];
