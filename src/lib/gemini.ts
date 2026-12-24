import { serverAuthHeaders } from "@/lib/sensor";

/**
 * Transport for the Gemini calls the assistive features make.
 *
 * Kept apart from the feature code in aiVision so there is exactly one place
 * that handles the key: it goes in the x-goog-api-key header and never in a
 * URL, where it would end up in browser history, proxy logs and referrers.
 */

export const GEMINI_API_KEY_STORAGE_KEY = "netrasense:gemini_api_key";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Resolve the backend server URL for the local Python vision / proxy service. */
function getServerUrl(): string {
  if (typeof window === "undefined") return "http://localhost:5000";
  const stored = window.localStorage.getItem("netrasense:sensorServerUrl")?.trim();
  if (stored) return stored.replace(/\/$/, "");
  return "http://localhost:5000";
}

/** Resolve the Gemini API key from an explicit argument, localStorage, or the build env. */
export function getResolvedGeminiApiKey(explicitKey?: string): string {
  const direct = explicitKey?.trim();
  if (direct) return direct;
  if (typeof window !== "undefined") {
    const fromStorage = window.localStorage.getItem(GEMINI_API_KEY_STORAGE_KEY)?.trim();
    if (fromStorage) return fromStorage;
  }
  const fromEnv = import.meta.env["VITE_GEMINI_API_KEY"]?.trim();
  if (fromEnv) return fromEnv;
  return "";
}

const GEMINI_MODELS = [
  "gemini-2.5-flash",
  "gemini-2.0-flash",
  "gemini-2.5-flash-lite",
  "gemini-1.5-flash",
];

/**
 * Call Gemini, preferring a key held in the browser so the hosted app works
 * with no backend, and falling back to the local vision server's proxy.
 *
 * Walks the model list on a 429 so a rate limit on one model does not fail the
 * whole request.
 */
export async function callGemini(
  contents: unknown[],
  generationConfig: unknown = { temperature: 0.1, maxOutputTokens: 600 },
  apiKey?: string,
): Promise<unknown> {
  const resolvedKey = getResolvedGeminiApiKey(apiKey);

  if (resolvedKey) {
    let lastError: Error | null = null;

    for (const model of GEMINI_MODELS) {
      try {
        // thinkingConfig only exists on 2.5; older models reject it.
        const modelGenConfig = isRecord(generationConfig) ? { ...generationConfig } : {};
        if (!model.startsWith("gemini-2.5")) {
          delete modelGenConfig["thinkingConfig"];
        }

        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
        const res = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": resolvedKey,
          },
          body: JSON.stringify({
            contents,
            generationConfig: modelGenConfig,
            safetySettings: [
              { category: "HARM_CATEGORY_HARASSMENT", threshold: "BLOCK_NONE" },
              { category: "HARM_CATEGORY_HATE_SPEECH", threshold: "BLOCK_NONE" },
              { category: "HARM_CATEGORY_SEXUALLY_EXPLICIT", threshold: "BLOCK_NONE" },
              { category: "HARM_CATEGORY_DANGEROUS_CONTENT", threshold: "BLOCK_NONE" },
            ],
          }),
        });

        if (res.ok) {
          return await res.json();
        }

        const errText = await res.text().catch(() => "");
        console.warn(`Direct Gemini model ${model} failed (${res.status}):`, errText);

        if (res.status === 401 || res.status === 403) {
          throw new Error(`INVALID_KEY (${res.status}): ${errText}`);
        }

        if (res.status === 429) {
          // Rate limited on this model; try the next one in the chain.
          lastError = new Error(`RATE_LIMIT (429) on ${model}`);
          continue;
        }

        lastError = new Error(`HTTP_${res.status}: ${errText}`);
        continue;
      } catch (directErr: unknown) {
        if (getErrorMessage(directErr).includes("INVALID_KEY")) {
          throw directErr;
        }
        lastError = directErr instanceof Error ? directErr : new Error(getErrorMessage(directErr));
      }
    }

    if (lastError?.message.includes("RATE_LIMIT")) {
      throw lastError;
    }
  }

  // Fallback: the local server proxy, if it is running.
  try {
    const res = await fetch(`${getServerUrl()}/api/gemini-proxy`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...serverAuthHeaders() },
      body: JSON.stringify({ contents, generationConfig }),
    });
    if (res.ok) {
      return await res.json();
    }
  } catch {
    // Proxy unavailable.
  }

  throw new Error(
    resolvedKey
      ? "AI vision service is momentarily busy or rate-limited. Please try again shortly."
      : "No active Gemini API Key found. Please add your free Gemini API Key in Settings.",
  );
}

/** True when a key is available either in this browser or on the local server. */
export async function hasGeminiKey(apiKey?: string): Promise<boolean> {
  if (getResolvedGeminiApiKey(apiKey)) return true;
  try {
    const res = await fetch(`${getServerUrl()}/api/gemini-config`, {
      headers: { ...serverAuthHeaders() },
    });
    if (res.ok) {
      const data = (await res.json()) as { has_key: boolean };
      return Boolean(data.has_key);
    }
  } catch {
    return false;
  }
  return false;
}

export async function setGeminiApiKeyOnServer(apiKey: string): Promise<boolean> {
  try {
    const res = await fetch(`${getServerUrl()}/api/gemini-config`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...serverAuthHeaders() },
      body: JSON.stringify({ api_key: apiKey }),
    });
    if (res.ok) {
      const data = (await res.json()) as { has_key: boolean };
      return data.has_key;
    }
  } catch {
    return false;
  }
  return false;
}

export async function hasGeminiApiKeyOnServer(): Promise<boolean> {
  return hasGeminiKey();
}
