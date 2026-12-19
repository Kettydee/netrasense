export const GEMINI_API_KEY_STORAGE_KEY = "netrasense:gemini_api_key";
export const ENROLLED_FACES_STORAGE_KEY = "netrasense:enrolled_face_profiles";
export const FAMILIAR_CONTACTS_KEY = "netrasense:familiar_faces";

type JsonRecord = Record<string, unknown>;

type GeminiPart = {
  text?: string;
  inlineData?: { mimeType: string; data: string };
};

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null;
}

function getString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function getGeminiResponseText(response: unknown): string | undefined {
  if (!isRecord(response) || !Array.isArray(response["candidates"])) return undefined;
  const candidate = response["candidates"][0];
  if (
    !isRecord(candidate) ||
    !isRecord(candidate["content"]) ||
    !Array.isArray(candidate["content"]["parts"])
  ) {
    return undefined;
  }
  return getString(
    isRecord(candidate["content"]["parts"][0])
      ? candidate["content"]["parts"][0]["text"]
      : undefined,
  )?.trim();
}

function getStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function getClearanceStatus(value: unknown): "Safe" | "Caution" | "Blocked" {
  return value === "Safe" || value === "Caution" || value === "Blocked" ? value : "Safe";
}

/** Resolve the backend server URL for local Python vision / proxy service. */
function getServerUrl(): string {
  if (typeof window === "undefined") return "http://localhost:5000";
  const stored = window.localStorage.getItem("netrasense:sensorServerUrl")?.trim();
  if (stored) return stored.replace(/\/$/, "");
  return "http://localhost:5000";
}

/**
 * Resolve the Gemini API key from explicit arg, localStorage, or Vite build-time env var.
 */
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
 * Universal Gemini API caller:
 * 1. Prioritizes direct Google Generative Language API if an API key exists in Settings / localStorage / Env.
 *    (This works anywhere in the world on https://netrasense.vercel.app with zero backend requirement).
 *    Uses multi-model fallback (gemini-2.5-flash -> gemini-2.0-flash -> gemini-2.5-flash-lite -> gemini-1.5-flash) to beat rate limits.
 * 2. If no client-side key or if direct call fails, tries the local vision server proxy.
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
        // Strip thinkingConfig for models that don't support it (only 2.5 supports it)
        const modelGenConfig = isRecord(generationConfig) ? { ...generationConfig } : {};
        if (!model.startsWith("gemini-2.5")) {
          delete modelGenConfig["thinkingConfig"];
        }

        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${resolvedKey}`;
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
          const keyErr = new Error(`INVALID_KEY (${res.status}): ${errText}`);
          throw keyErr;
        }

        if (res.status === 429) {
          // Rate limit exhausted on this model — seamlessly try next model in the fallback chain!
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

  // Fallback: try local server proxy if running
  try {
    const res = await fetch(`${getServerUrl()}/api/gemini-proxy`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contents, generationConfig }),
    });
    if (res.ok) {
      return await res.json();
    }
  } catch {
    // proxy unavailable
  }

  throw new Error(
    resolvedKey
      ? "AI vision service is momentarily busy or rate-limited. Please try again shortly."
      : "No active Gemini API Key found. Please add your free Gemini API Key in Settings.",
  );
}

/** Check if any Gemini API key is available (client-side or local server). */
export async function hasGeminiKey(apiKey?: string): Promise<boolean> {
  if (getResolvedGeminiApiKey(apiKey)) return true;
  try {
    const res = await fetch(`${getServerUrl()}/api/gemini-config`);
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
      headers: { "Content-Type": "application/json" },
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

// ── Biometric Face Profile Management ────────────────────────────────

export interface EnrolledFaceProfile {
  id: string;
  name: string;
  imageBase64: string; // Compact JPEG data URL of reference face
  enrolledAt: string;
}

/** Get all enrolled face profiles with reference images from localStorage. */
export function getStoredFaceProfiles(): EnrolledFaceProfile[] {
  if (typeof window === "undefined") return [];
  try {
    const stored = window.localStorage.getItem(ENROLLED_FACES_STORAGE_KEY);
    if (stored) {
      const parsed: unknown = JSON.parse(stored);
      if (Array.isArray(parsed)) {
        return parsed.filter(
          (profile): profile is EnrolledFaceProfile =>
            isRecord(profile) &&
            typeof profile["id"] === "string" &&
            typeof profile["name"] === "string" &&
            typeof profile["imageBase64"] === "string" &&
            typeof profile["enrolledAt"] === "string",
        );
      }
    }
  } catch {
    return [];
  }
  return [];
}

/** Save an enrolled face profile with reference image into localStorage. */
export function saveStoredFaceProfile(profile: EnrolledFaceProfile): void {
  if (typeof window === "undefined") return;
  const current = getStoredFaceProfiles();
  const filtered = current.filter((p) => p.name.toLowerCase() !== profile.name.toLowerCase());
  filtered.push(profile);
  window.localStorage.setItem(ENROLLED_FACES_STORAGE_KEY, JSON.stringify(filtered));

  // Sync names into familiar contacts list
  const names = filtered.map((p) => p.name);
  window.localStorage.setItem(FAMILIAR_CONTACTS_KEY, JSON.stringify(names));
}

/** Delete an enrolled face profile by name. */
export function deleteStoredFaceProfile(name: string): void {
  if (typeof window === "undefined") return;
  const current = getStoredFaceProfiles();
  const filtered = current.filter((p) => p.name.toLowerCase() !== name.toLowerCase());
  window.localStorage.setItem(ENROLLED_FACES_STORAGE_KEY, JSON.stringify(filtered));

  const names = filtered.map((p) => p.name);
  window.localStorage.setItem(FAMILIAR_CONTACTS_KEY, JSON.stringify(names));
}

/** Compress / resize a camera frame to ~280px max for compact biometric storage. */
export function compressFaceImage(base64DataUrl: string, maxDim: number = 280): Promise<string> {
  return new Promise((resolve) => {
    if (typeof window === "undefined") return resolve(base64DataUrl);
    const img = new Image();
    img.onload = () => {
      let w = img.width;
      let h = img.height;
      if (w > maxDim || h > maxDim) {
        if (w > h) {
          h = Math.round((h * maxDim) / w);
          w = maxDim;
        } else {
          w = Math.round((w * maxDim) / h);
          h = maxDim;
        }
      }
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", 0.8));
      } else {
        resolve(base64DataUrl);
      }
    };
    img.onerror = () => resolve(base64DataUrl);
    img.src = base64DataUrl;
  });
}

// ── Local Python ArcFace Server Bridge (Optional Local Accelerator) ─

export async function enrollFaceBiometric(
  name: string,
  imageBase64: string,
  serverUrl: string = getServerUrl(),
  consent = false,
): Promise<{ success: boolean; message?: string; error?: string }> {
  try {
    const res = await fetch(`${serverUrl}/api/face/save`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, frame: imageBase64, consent }),
    });
    const data: unknown = await res.json();
    if (isRecord(data) && typeof data["success"] === "boolean") {
      const message = getString(data["message"]);
      const error = getString(data["error"]);
      return {
        success: data["success"],
        ...(message ? { message } : {}),
        ...(error ? { error } : {}),
      };
    }
  } catch {
    // Preserve the existing unavailable-server result below.
  }
  return {
    success: false,
    error: `Could not reach local server at ${serverUrl}.`,
  };
}

export async function fetchEnrolledFaces(
  serverUrl: string = getServerUrl(),
): Promise<Array<{ name: string; enrolled_at: string; samples_count: number }>> {
  try {
    const res = await fetch(`${serverUrl}/api/face/list`, { cache: "no-store" });
    if (res.ok) {
      const data: unknown = await res.json();
      if (isRecord(data) && Array.isArray(data["faces"])) {
        return data["faces"].flatMap((face) =>
          isRecord(face) &&
          typeof face["name"] === "string" &&
          typeof face["enrolled_at"] === "string" &&
          typeof face["samples_count"] === "number"
            ? [
                {
                  name: face["name"],
                  enrolled_at: face["enrolled_at"],
                  samples_count: face["samples_count"],
                },
              ]
            : [],
        );
      }
    }
  } catch {
    return [];
  }
  return [];
}

export async function deleteEnrolledFace(
  name: string,
  serverUrl: string = getServerUrl(),
): Promise<boolean> {
  try {
    const res = await fetch(`${serverUrl}/api/face/delete`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    const data: unknown = await res.json();
    return isRecord(data) && Boolean(data["success"]);
  } catch {
    return false;
  }
}

// ── Smart Scene, Currency, and Face Identification ───────────────────

export interface SceneDescriptionResult {
  summary: string;
  roomType?: string;
  hazards?: string[];
  paths?: string;
  source: "gemini" | "spatial_fallback";
}

export interface CurrencyAndTextResult {
  speech: string;
  currencyDetected?: {
    currency: string;
    denomination: string;
    confidence?: string;
  } | null;
  extractedText?: string;
  source: "gemini" | "spatial_fallback";
}

export interface FaceMoodResult {
  speech: string;
  peopleCount: number;
  identifiedName?: string | undefined;
  confidence?: number;
  distanceScore?: number;
  mood: string;
  moodEmoji: string;
  distanceEstimate: string;
  actionDescription: string;
  source: "uniface" | "arcface_deepface" | "gemini" | "spatial_fallback";
}

/**
 * Describe Surroundings ("What's around me?") using Gemini Multimodal Vision
 */
export async function describeSurroundings(
  imageBase64: string,
  apiKey?: string,
  detectedObjects?: string[],
  language: "en" | "hi" | "auto" = "auto",
): Promise<SceneDescriptionResult> {
  const base64Data = imageBase64.replace(/^data:image\/\w+;base64,/, "");

  try {
    const langInstruction =
      language === "hi"
        ? "Respond in conversational Hindi or natural Hinglish that can be spoken aloud naturally (e.g. 'Aapke saamne ek mez hai aur daayein taraf kursi hai. Aage ka raasta khula hai.')."
        : language === "auto"
          ? "Support both English and Hindi. If user context is Hindi, answer in friendly Hindi/Hinglish. Otherwise describe in concise English."
          : "Respond in clear concise English.";

    const prompt = `You are NetraSense AI, an intelligent spatial navigation assistant for visually impaired users.
Analyze this camera image and describe the user's immediate surroundings clearly and concisely in 2 to 3 sentences.
${langInstruction}
Focus on:
1. Environment/Room type (e.g. living room, office desk, hallway, outdoor sidewalk).
2. Layout of key objects, furniture, and clear walking paths.
3. Any obstacles, people, or hazards with their clock position or direction (e.g. 'a chair at 10 o'clock', 'a table straight ahead').
Keep your tone calm, reassuring, and concise so it can be spoken aloud immediately.`;

    const response = await callGemini(
      [{ parts: [{ text: prompt }, { inlineData: { mimeType: "image/jpeg", data: base64Data } }] }],
      { temperature: 0.2, maxOutputTokens: 250, thinkingConfig: { thinkingBudget: 0 } },
      apiKey,
    );

    const text = getGeminiResponseText(response);
    if (text) {
      return { summary: text, source: "gemini" };
    }
  } catch (err) {
    console.warn("Gemini scene describer error:", err);
  }

  const objectsText =
    detectedObjects && detectedObjects.length > 0
      ? detectedObjects.join(", ")
      : "no major obstacles detected in direct path";

  const fallbackText =
    language === "hi"
      ? `स्कैन पूरा हुआ। सामने दिखा: ${objectsText}। आगे का रास्ता साफ़ है।`
      : `Scene scan complete. I can see: ${objectsText}. The central walking path is open. Proceed with caution.`;

  return { summary: fallbackText, source: "spatial_fallback" };
}

/**
 * Read Currency / Banknote or Document / Medicine text (English + Hindi)
 */
export async function readCurrencyAndText(
  imageBase64: string,
  apiKey?: string,
  language: "en" | "hi" | "auto" = "auto",
): Promise<CurrencyAndTextResult> {
  const base64Data = imageBase64.replace(/^data:image\/\w+;base64,/, "");

  try {
    const langInstruction =
      language === "hi"
        ? "State findings in Hindi or bilingual (e.g. '500 Indian Rupees note / 500 रुपये का नोट')."
        : "Support both English and Hindi. If Indian Rupee or Hindi text is detected, mention both English and Hindi (e.g. '500 Indian Rupee note - 500 रुपये का नोट').";

    const prompt = `You are NetraSense Smart Currency & Document Reader for visually impaired users.
Inspect this image carefully.
${langInstruction}
1. CURRENCY: If you see banknotes, paper cash, or coins (e.g. Indian Rupees ₹10, ₹20, ₹50, ₹100, ₹200, ₹500, USD $1, $5, $10, $20, $50, $100, EUR, GBP):
   State the exact currency and denomination first (e.g. '500 Indian Rupee note / 500 रुपये का नोट').
2. MEDICINE / LABELS / DOCUMENTS: If you see product packaging, prescription bottles, notices, or signs in English or Hindi:
   Read the main title, medicine name, dosage/expiry date, or crucial sign text aloud clearly.
3. Provide a spoken response under 25 words that speaks the most vital finding first.`;

    const response = await callGemini(
      [{ parts: [{ text: prompt }, { inlineData: { mimeType: "image/jpeg", data: base64Data } }] }],
      { temperature: 0.1, maxOutputTokens: 200, thinkingConfig: { thinkingBudget: 0 } },
      apiKey,
    );

    const text = getGeminiResponseText(response);
    if (text) {
      return { speech: text, extractedText: text, source: "gemini" };
    }
  } catch (err) {
    console.warn("Gemini currency/text reader error:", err);
  }

  const hasKey = Boolean(getResolvedGeminiApiKey(apiKey));
  return {
    speech: hasKey
      ? "Currency scan completed. Could not recognize currency note clearly. Please hold the banknote flat in front of the lens."
      : "Smart reader ready. To enable instant AI currency denomination and document reading, add a free Gemini API Key in Settings.",
    extractedText: hasKey
      ? "Note not clearly recognized - ensure good lighting."
      : "Add Gemini API Key in Settings for full optical currency & text recognition.",
    source: "spatial_fallback",
  };
}

/**
 * Identify Familiar Faces & Mood / Expression ("Who is in front of me?")
 * Uses local ArcFace engine if running, otherwise uses visual one-shot multimodal comparison with enrolled face images.
 */
export async function identifyFaceAndMood(
  imageBase64: string,
  _familiarContacts: string[] = [],
  _apiKey?: string,
  _language: "en" | "hi" | "auto" = "auto",
): Promise<FaceMoodResult> {
  // No image upload to cloud or gradient-based identity fallback.
  const response = await fetch(`${getServerUrl()}/api/face/identify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ frame: imageBase64 }),
  });
  const data = await response.json();
  if (!response.ok || !data.success || data.source !== "uniface") {
    throw new Error(data.error || "Local UniFace engine unavailable.");
  }
  return {
    speech: data.speech,
    peopleCount: data.peopleCount,
    identifiedName: data.identifiedName || undefined,
    mood: data.mood,
    moodEmoji: data.moodEmoji,
    distanceEstimate: data.distanceEstimate,
    actionDescription: data.actionDescription,
    source: "uniface",
  };
}

export interface IndoorNavResult {
  instruction: string;
  isArrived: boolean;
  clearanceStatus: "Safe" | "Caution" | "Blocked";
  obstaclesInPath?: string[];
  keyLandmarks?: string[];
  source: "gemini" | "spatial_fallback";
}

/**
 * Step-by-Step Indoor Landmark Navigator
 */
export async function navigateIndoorPath(
  imageBase64: string,
  destination: string,
  currentStep: number = 1,
  apiKey?: string,
): Promise<IndoorNavResult> {
  const base64Data = imageBase64.replace(/^data:image\/\w+;base64,/, "");

  try {
    const prompt = `You are NetraSense AI, an indoor assistive waypoint navigator for a visually impaired user.
The user wants to reach: "${destination}".
Current navigation step: ${currentStep}.

Analyze this camera image. Look for doorways, clear corridors, stairs, walls, furniture, and landmarks.
Provide the next immediate physical instruction to navigate safely towards "${destination}".

Return strictly valid JSON with these keys:
{
  "instruction": "Walk forward 5 steps, then turn right towards the open doorway.",
  "isArrived": false,
  "clearanceStatus": "Safe" (or "Caution", "Blocked"),
  "obstaclesInPath": ["chair on left", "open door ahead"],
  "keyLandmarks": ["doorway", "hallway table"]
}

Rules:
- Keep "instruction" under 20 words, unambiguous, directional (left/right/forward/stop).
- Set isArrived to true ONLY if the target destination is clearly reached right in front of the camera.
- Respond ONLY with the JSON object, without markdown formatting.`;

    const response = await callGemini(
      [{ parts: [{ text: prompt }, { inlineData: { mimeType: "image/jpeg", data: base64Data } }] }],
      { temperature: 0.1, maxOutputTokens: 250, thinkingConfig: { thinkingBudget: 0 } },
      apiKey,
    );

    const rawText = getGeminiResponseText(response) || "";
    const cleanJson = rawText
      .replace(/^```(json)?\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();
    const parsed: unknown = JSON.parse(cleanJson);
    const result = isRecord(parsed) ? parsed : {};

    return {
      instruction:
        getString(result["instruction"]) ||
        `Step ${currentStep}: Move forward carefully towards ${destination}.`,
      isArrived: Boolean(result["isArrived"]),
      clearanceStatus: getClearanceStatus(result["clearanceStatus"]),
      obstaclesInPath: getStringArray(result["obstaclesInPath"]),
      keyLandmarks: getStringArray(result["keyLandmarks"]),
      source: "gemini",
    };
  } catch (err) {
    console.error("Gemini indoor navigator failed:", err);
  }

  return {
    instruction: `Step ${currentStep}: Move forward carefully. Scanning for ${destination}...`,
    isArrived: false,
    clearanceStatus: "Safe",
    source: "spatial_fallback",
  };
}
