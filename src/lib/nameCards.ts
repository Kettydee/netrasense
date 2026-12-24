/**
 * Name cards: a QR code a sighted person carries so a blind user can scan it
 * and hear who they are ("This is Dr Jose, your doctor").
 *
 * Anyone can print a QR code that says "Dr Jose", so a card on its own proves
 * nothing. Each card has a random id, and a card only counts as known when its
 * id is saved on this device. Unknown cards are read out as "This card says…",
 * never as "This is…".
 */

export const NAME_CARDS_STORAGE_KEY = "netrasense:name_cards";
export const AUTO_SCAN_STORAGE_KEY = "netrasense:name_card_auto_scan";

const PREFIX = "NETRASENSE-CARD:1:";
export const MAX_FIELD = 40;

export interface NameCard {
  id: string;
  /** "Dr", "Ms", "Mr"… or empty. */
  title: string;
  name: string;
  /** How they relate to the user, e.g. "your doctor". Optional. */
  role: string;
}

export interface SavedNameCard extends NameCard {
  savedAt: string;
}

const clean = (value: unknown) =>
  typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, MAX_FIELD) : "";

export function newCardId(): string {
  const bytes = new Uint8Array(9);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function createCard(input: { title?: string; name: string; role?: string }): NameCard {
  const name = clean(input.name);
  if (!name) throw new Error("A name is required");
  return { id: newCardId(), title: clean(input.title), name, role: clean(input.role) };
}

/** Text stored inside the QR code. */
export function encodeCard(card: NameCard): string {
  return PREFIX + JSON.stringify({ i: card.id, t: card.title, n: card.name, r: card.role });
}

/** Read a scanned QR code. Returns null for anything that isn't a NetraSense card. */
export function decodeCard(text: string): NameCard | null {
  if (!text.startsWith(PREFIX)) return null;
  try {
    const raw = JSON.parse(text.slice(PREFIX.length)) as Record<string, unknown>;
    const id = typeof raw["i"] === "string" && /^[0-9a-f]{8,64}$/.test(raw["i"]) ? raw["i"] : "";
    const name = clean(raw["n"]);
    if (!id || !name) return null;
    return { id, title: clean(raw["t"]), name, role: clean(raw["r"]) };
  } catch {
    return null;
  }
}

/** "Dr Jose" */
export function displayName(card: Pick<NameCard, "title" | "name">): string {
  return [card.title, card.name].filter(Boolean).join(" ");
}

/** What the app says out loud after a scan. */
export function announcement(card: NameCard | null, saved: SavedNameCard | undefined): string {
  if (!card) return "This QR code is not a NetraSense name card.";
  if (saved) {
    const who = displayName(saved);
    return saved.role ? `This is ${who}, ${saved.role}.` : `This is ${who}.`;
  }
  const who = displayName(card);
  return `This card says ${who}${card.role ? `, ${card.role}` : ""}. It is not saved on this device.`;
}

// ---- Saved cards (this device) ----

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function getSavedCards(): SavedNameCard[] {
  const raw = storage()?.getItem(NAME_CARDS_STORAGE_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter(
          (c): c is SavedNameCard =>
            typeof c === "object" && c !== null && typeof (c as SavedNameCard).id === "string",
        )
      : [];
  } catch {
    return [];
  }
}

export function saveCard(card: NameCard): SavedNameCard[] {
  const next = [
    { ...card, savedAt: new Date().toISOString() },
    ...getSavedCards().filter((c) => c.id !== card.id),
  ];
  storage()?.setItem(NAME_CARDS_STORAGE_KEY, JSON.stringify(next));
  return next;
}

export function removeCard(id: string): SavedNameCard[] {
  const next = getSavedCards().filter((c) => c.id !== id);
  storage()?.setItem(NAME_CARDS_STORAGE_KEY, JSON.stringify(next));
  return next;
}

export function findSavedCard(id: string): SavedNameCard | undefined {
  return getSavedCards().find((c) => c.id === id);
}

export function getAutoScan(): boolean {
  return storage()?.getItem(AUTO_SCAN_STORAGE_KEY) !== "off";
}

export function setAutoScan(on: boolean): void {
  storage()?.setItem(AUTO_SCAN_STORAGE_KEY, on ? "on" : "off");
}
