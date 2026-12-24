export interface RawDetection {
  bbox: [number, number, number, number];
  class: string;
  score: number;
}

// Things that can hurt a walking user: accept them at a lower score and announce them first.
const HAZARDS = [
  "bus",
  "truck",
  "car",
  "motorcycle",
  "train",
  "bicycle",
  "person",
  "dog",
  "cow",
  "horse",
];
const HAZARD_MIN_SCORE = 0.4;
const OTHER_MIN_SCORE = 0.55;
const INSTANT_SCORE = 0.7;
const MIN_OVERLAP = 0.2;

const minScore = (label: string) => (HAZARDS.includes(label) ? HAZARD_MIN_SCORE : OTHER_MIN_SCORE);

function overlap(a: RawDetection["bbox"], b: RawDetection["bbox"]): number {
  const w = Math.max(0, Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]));
  const h = Math.max(0, Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]));
  const shared = w * h;
  const total = a[2] * a[3] + b[2] * b[3] - shared;
  return total > 0 ? shared / total : 0;
}

/**
 * Drops one-frame false alarms: a detection must be very confident, or also
 * appear in one of the previous two frames. Hazards come first, then bigger boxes.
 */
export function confirmDetections<T extends RawDetection>(
  current: T[],
  previousFrames: RawDetection[][],
): T[] {
  return current
    .filter((d) => d.score >= minScore(d.class))
    .filter(
      (d) =>
        d.score >= INSTANT_SCORE ||
        previousFrames.some((frame) =>
          frame.some(
            (p) =>
              p.class === d.class &&
              p.score >= minScore(p.class) &&
              overlap(p.bbox, d.bbox) >= MIN_OVERLAP,
          ),
        ),
    )
    .sort(
      (a, b) =>
        Number(HAZARDS.includes(b.class)) - Number(HAZARDS.includes(a.class)) ||
        b.bbox[2] * b.bbox[3] - a.bbox[2] * a.bbox[3],
    );
}
