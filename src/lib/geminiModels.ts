/**
 * Which Gemini model to call, and what to do when one refuses.
 *
 * Google retires Gemini models every few months, and it now also restricts
 * some models (the 2.5 family) to accounts that used them before. A fixed list
 * therefore breaks on its own over time, so the app asks the API which models
 * this key can use and picks from those, with a fixed list only as a fallback.
 */

/** Newest first. Used to order the live list, or on its own if the list can't be read. */
export const PREFERRED_MODELS = [
  "gemini-3.8-flash",
  "gemini-3.6-flash",
  "gemini-3.5-flash",
  "gemini-3.5-flash-lite",
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
];

/** Flash models that are not general text+image chat models. */
const UNSUITABLE = /image|tts|live|audio|embed|native|computer|transcribe|robotics|exp/;

const MAX_MODELS_TO_TRY = 4;

function version(model: string): number {
  const match = /gemini-(\d+)(?:\.(\d+))?/.exec(model);
  return match ? Number(match[1]) * 100 + Number(match[2] ?? 0) : 0;
}

/**
 * Turn the API's model list into the order to try them in.
 * `available` holds bare ids such as "gemini-3.8-flash", or null if the list
 * could not be fetched.
 */
export function pickModels(available: string[] | null): string[] {
  if (!available || available.length === 0) return PREFERRED_MODELS.slice(0, MAX_MODELS_TO_TRY);
  const usable = available.filter((m) => m.includes("flash") && !UNSUITABLE.test(m));
  const preferred = PREFERRED_MODELS.filter((m) => usable.includes(m));
  const others = usable
    .filter((m) => !preferred.includes(m))
    .sort(
      (a, b) => version(b) - version(a) || Number(a.includes("lite")) - Number(b.includes("lite")),
    );
  const picked = [...preferred, ...others].slice(0, MAX_MODELS_TO_TRY);
  return picked.length > 0 ? picked : PREFERRED_MODELS.slice(0, MAX_MODELS_TO_TRY);
}

/** Read the ids out of a `GET /v1beta/models` response. */
export function modelIdsFromList(body: unknown): string[] {
  if (typeof body !== "object" || body === null) return [];
  const models = (body as { models?: unknown }).models;
  if (!Array.isArray(models)) return [];
  return models.flatMap((m) => {
    if (typeof m !== "object" || m === null) return [];
    const { name, supportedGenerationMethods } = m as {
      name?: unknown;
      supportedGenerationMethods?: unknown;
    };
    if (typeof name !== "string") return [];
    if (
      Array.isArray(supportedGenerationMethods) &&
      !supportedGenerationMethods.includes("generateContent")
    )
      return [];
    return [name.replace(/^models\//, "")];
  });
}

/**
 * Only the 2.5 family takes `thinkingBudget: 0`. Newer models think by
 * default and count that against maxOutputTokens, so give them room or the
 * answer comes back empty.
 */
export function configForModel(model: string, generationConfig: unknown): Record<string, unknown> {
  const config =
    typeof generationConfig === "object" && generationConfig !== null
      ? { ...(generationConfig as Record<string, unknown>) }
      : {};
  if (!model.startsWith("gemini-2.5")) {
    delete config["thinkingConfig"];
    const max = typeof config["maxOutputTokens"] === "number" ? config["maxOutputTokens"] : 0;
    config["maxOutputTokens"] = Math.max(max, 2048);
  }
  return config;
}

export type Outcome = "ok" | "bad-key" | "try-next";

/**
 * Decide what a failed response means. Only an explicit "this key is invalid"
 * stops the chain: a 403 or 404 usually means this one model is retired or
 * closed to this account, and the next model may well work.
 */
export function classify(status: number, body: string): Outcome {
  if (status >= 200 && status < 300) return "ok";
  if (status === 401) return "bad-key";
  if (/API_KEY_INVALID|API key not valid|API_KEY_EXPIRED/i.test(body)) return "bad-key";
  return "try-next";
}

/** The answer text from a generateContent response, skipping "thought" parts. */
export function responseText(response: unknown): string | undefined {
  if (typeof response !== "object" || response === null) return undefined;
  const candidates = (response as { candidates?: unknown }).candidates;
  if (!Array.isArray(candidates) || candidates.length === 0) return undefined;
  const content = (candidates[0] as { content?: { parts?: unknown } }).content;
  const parts = Array.isArray(content?.parts) ? content.parts : [];
  const text = parts
    .filter(
      (p): p is { text: string } =>
        typeof p === "object" &&
        p !== null &&
        typeof (p as { text?: unknown }).text === "string" &&
        (p as { thought?: unknown }).thought !== true,
    )
    .map((p) => p.text)
    .join("")
    .trim();
  return text || undefined;
}
