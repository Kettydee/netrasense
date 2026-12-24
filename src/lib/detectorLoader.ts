/**
 * Loads the in-browser object detector once per page session and shares it.
 *
 * The slow part of "Open Camera" used to be everything happening at once: the
 * tfjs runtime, the model weights and the first inference (which compiles the
 * WebGL shaders) all waited until the camera was already on. Now the small
 * model starts downloading while the dashboard is idle, a throwaway inference
 * compiles the shaders in the background, and the larger model is fetched only
 * once a device has shown it can run it without lag.
 */

export interface Detection {
  bbox: [number, number, number, number];
  class: string;
  score: number;
}

export interface DetectorModel {
  detect: (
    input: HTMLCanvasElement | HTMLVideoElement | HTMLImageElement,
    maxNumBoxes?: number,
    minScore?: number,
  ) => Promise<Detection[]>;
}

type Base = "lite_mobilenet_v2" | "mobilenet_v2";

const cache = new Map<Base, Promise<DetectorModel>>();

async function loadBase(base: Base): Promise<DetectorModel> {
  const tf = await import("@tensorflow/tfjs");
  try {
    await tf.setBackend("webgl");
  } catch {
    // Fall back to whatever backend tfjs picks; slower, but still works.
  }
  await tf.ready();

  const cocoSsd = await import("@tensorflow-models/coco-ssd");
  const model = (await cocoSsd.load({ base })) as unknown as DetectorModel;

  // The first detect compiles the WebGL programs, which can take a second or
  // more. Pay that now on a blank frame, not on the user's first real one.
  const warmUp = document.createElement("canvas");
  warmUp.width = 96;
  warmUp.height = 96;
  await model.detect(warmUp, 1, 0.9);

  return model;
}

function load(base: Base): Promise<DetectorModel> {
  const existing = cache.get(base);
  if (existing) return existing;
  const pending = loadBase(base).catch((error: unknown) => {
    // Allow a retry after a network failure instead of caching the error.
    cache.delete(base);
    throw error;
  });
  cache.set(base, pending);
  return pending;
}

/** The small model: a few seconds to download, fast enough for any laptop. */
export function loadFastDetector(): Promise<DetectorModel> {
  return load("lite_mobilenet_v2");
}

/** The larger model: misses fewer objects, but only worth it on a quick device. */
export function loadAccurateDetector(): Promise<DetectorModel> {
  return load("mobilenet_v2");
}

/** Start fetching the small model when the browser is idle. Safe to call repeatedly. */
export function preloadDetector(): void {
  if (typeof window === "undefined" || cache.has("lite_mobilenet_v2")) return;
  const start = () => {
    loadFastDetector().catch(() => {
      // Surface nothing here; the camera path reports errors when it needs the model.
    });
  };
  const idle = (
    window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => void;
    }
  ).requestIdleCallback;
  if (idle) idle(start, { timeout: 2500 });
  else window.setTimeout(start, 600);
}
