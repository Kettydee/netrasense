/**
 * Loads the in-browser object detector once per page session and shares it.
 *
 * Where the time goes, and what this file does about each part:
 *
 * 1. Weights (~5 MB for the small model). Downloaded once from Google's model
 *    host, then saved in IndexedDB so later visits read them from disk.
 * 2. Shader compilation. WebGL compiles a separate set of GPU programs for
 *    every input size the model sees, and on Firefox-based browsers each set
 *    can take many seconds. coco-ssd already warms up on a 300×300 frame, so
 *    the camera feeds exactly 300×300 frames too (see DETECTOR_INPUT_SIZE)
 *    and the programs are compiled once, during preload, not on the user's
 *    first real frame. The graph resizes every input to 300×300 internally,
 *    so this costs no accuracy.
 * 3. Starting late. The download begins while the dashboard is idle, before
 *    anyone presses Open Camera.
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

/** Side of the square frame the detector is always fed. Matches coco-ssd's own warm-up. */
export const DETECTOR_INPUT_SIZE = 300;

type Base = "lite_mobilenet_v2" | "mobilenet_v2";

export type LoadPhase = "runtime" | "download" | "disk" | "ready";

export interface LoadReport {
  base: Base;
  fromDisk: boolean;
  /** Milliseconds per phase, for the console and for deciding on the upgrade. */
  runtimeMs: number;
  weightsAndCompileMs: number;
  totalMs: number;
}

const cache = new Map<Base, Promise<DetectorModel>>();
const reports = new Map<Base, LoadReport>();
const listeners = new Set<(phase: LoadPhase) => void>();
let lastPhase: LoadPhase | null = null;

function setPhase(phase: LoadPhase) {
  lastPhase = phase;
  listeners.forEach((listener) => listener(phase));
}

/** Follow the small model's loading phase. Returns an unsubscribe function. */
export function onDetectorPhase(listener: (phase: LoadPhase) => void): () => void {
  listeners.add(listener);
  if (lastPhase) listener(lastPhase);
  return () => listeners.delete(listener);
}

export function getLoadReport(base: Base = "lite_mobilenet_v2"): LoadReport | undefined {
  return reports.get(base);
}

const diskKey = (base: Base) => `indexeddb://netrasense-coco-${base}`;

async function loadBase(base: Base): Promise<DetectorModel> {
  const isFast = base === "lite_mobilenet_v2";
  const report = (phase: LoadPhase) => {
    if (isFast) setPhase(phase);
  };
  const started = performance.now();

  report("runtime");
  const tf = await import("@tensorflow/tfjs");
  try {
    await tf.setBackend("webgl");
  } catch {
    // Fall back to whatever backend tfjs picks; slower, but still works.
  }
  await tf.ready();
  const cocoSsd = await import("@tensorflow-models/coco-ssd");
  const runtimeDone = performance.now();

  // coco-ssd's load() fetches the weights and then runs one 300×300 inference,
  // which is the shader compile. Try the copy on disk first.
  let model: DetectorModel | null = null;
  let fromDisk = false;
  try {
    report("disk");
    model = (await cocoSsd.load({ base, modelUrl: diskKey(base) })) as unknown as DetectorModel;
    fromDisk = true;
  } catch {
    report("download");
    model = (await cocoSsd.load({ base })) as unknown as DetectorModel;
    // Keep a copy for next time. Failing to save (private mode, full disk) is harmless.
    const graph = (model as unknown as { model?: { save?: (url: string) => Promise<unknown> } })
      .model;
    graph?.save?.(diskKey(base)).catch(() => undefined);
  }
  const done = performance.now();

  const result: LoadReport = {
    base,
    fromDisk,
    runtimeMs: Math.round(runtimeDone - started),
    weightsAndCompileMs: Math.round(done - runtimeDone),
    totalMs: Math.round(done - started),
  };
  reports.set(base, result);
  console.info(
    `[NetraSense] ${base} ready in ${result.totalMs} ms ` +
      `(runtime ${result.runtimeMs} ms, weights ${fromDisk ? "from disk" : "downloaded"} + ` +
      `shader compile ${result.weightsAndCompileMs} ms)`,
  );
  report("ready");
  return model;
}

function load(base: Base): Promise<DetectorModel> {
  const existing = cache.get(base);
  if (existing) return existing;
  const pending = loadBase(base).catch((error: unknown) => {
    // Allow a retry after a network failure instead of caching the error.
    cache.delete(base);
    if (base === "lite_mobilenet_v2") lastPhase = null;
    throw error;
  });
  cache.set(base, pending);
  return pending;
}

/** The small model: fast to download and fast enough for any laptop. */
export function loadFastDetector(): Promise<DetectorModel> {
  return load("lite_mobilenet_v2");
}

/** The larger model: misses fewer objects, but only worth it on a quick device. */
export function loadAccurateDetector(): Promise<DetectorModel> {
  return load("mobilenet_v2");
}

/** Start loading the small model when the browser is idle. Safe to call repeatedly. */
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
  if (idle) idle(start, { timeout: 1500 });
  else window.setTimeout(start, 300);
}
