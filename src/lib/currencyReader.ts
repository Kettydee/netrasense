/**
 * Reading banknotes, coins and printed text for a blind user.
 *
 * Gemini is asked for a fixed JSON shape instead of free text, and the app
 * writes the sentence it speaks. That keeps the answer short and the same
 * every time ("500 rupee note"), and lets the app say "I can't read it" when
 * the value printed on the note isn't actually visible, rather than guessing.
 */

export type MoneyForm = "note" | "coin";

export interface MoneyItem {
  /** ISO 4217 code, e.g. "INR", "USD". */
  code: string;
  /** Full name, e.g. "Indian Rupee". */
  currency: string;
  value: number;
  form: MoneyForm;
  count: number;
}

export interface ReaderAnswer {
  kind: "money" | "text" | "nothing";
  /** True only if the value printed on every note or coin is clearly visible. */
  readable: boolean;
  items: MoneyItem[];
  /** Main printed text when it is not money (medicine name, sign, label). */
  text: string;
}

export const READER_SCHEMA = {
  type: "OBJECT",
  properties: {
    kind: { type: "STRING", enum: ["money", "text", "nothing"] },
    readable: { type: "BOOLEAN" },
    items: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          code: { type: "STRING" },
          currency: { type: "STRING" },
          value: { type: "NUMBER" },
          form: { type: "STRING", enum: ["note", "coin"] },
          count: { type: "INTEGER" },
        },
        required: ["code", "currency", "value", "form", "count"],
      },
    },
    text: { type: "STRING" },
  },
  required: ["kind", "readable", "items", "text"],
};

export const READER_PROMPT = `You are the money and label reader in an app for blind and low-vision people. The photo is from their phone or laptop camera.

If there are banknotes or coins:
- kind = "money".
- One entry in items per denomination, with how many of it you see in count.
- Identify the denomination from the printed numerals, the colour, the size and the portrait or motif. Indian rupee notes in circulation: 10 (chocolate brown), 20 (greenish yellow), 50 (fluorescent blue), 100 (lavender), 200 (bright yellow), 500 (stone grey), 2000 (magenta, withdrawn but still legal tender). Indian coins: 1, 2, 5, 10, 20.
- readable = true only if you can actually see the value of every note or coin. If a note is folded, blurred, too far away, cut off by the frame or only partly visible, readable = false and leave out the ones you cannot see.
- Never say whether money is real or fake.

If there is no money but there is printed text (a medicine strip or bottle, a label, a sign, a letter):
- kind = "text", items = [], readable = true if you can read it.
- text = the most important words only, at most 30 words: for medicine the name, strength and expiry date; for a sign its message.

If there is neither: kind = "nothing", items = [], text = "".`;

const NUMBER_WORDS = [
  "",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
];

const UNIT: Record<string, [string, string]> = {
  INR: ["rupee", "rupees"],
  USD: ["dollar", "dollars"],
  EUR: ["euro", "euros"],
  GBP: ["pound", "pounds"],
  AED: ["dirham", "dirhams"],
  JPY: ["yen", "yen"],
};

function unit(item: Pick<MoneyItem, "code" | "currency">, plural: boolean): string {
  const known = UNIT[item.code.toUpperCase()];
  if (known) return plural ? known[1] : known[0];
  return item.currency || item.code;
}

function amount(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

/** "500 rupee note", "two 10 rupee coins" */
function describe(item: MoneyItem): string {
  const count = Math.max(1, Math.round(item.count));
  const what = `${amount(item.value)} ${unit(item, false)} ${item.form}${count > 1 ? "s" : ""}`;
  return count > 1 ? `${NUMBER_WORDS[count] ?? count} ${what}` : what;
}

function joinWords(parts: string[]): string {
  if (parts.length <= 1) return parts.join("");
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

export const HOLD_ADVICE =
  "Hold it flat, about 20 to 30 centimetres from the camera, in good light, and try again.";

/** Accept only well-formed answers; anything else is treated as unreadable. */
export function parseAnswer(raw: string | undefined): ReaderAnswer | null {
  if (!raw) return null;
  const json = raw.replace(/^```(?:json)?\s*|\s*```$/g, "").trim();
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return null;
  }
  if (typeof data !== "object" || data === null) return null;
  const d = data as Record<string, unknown>;
  const kind = d["kind"] === "money" || d["kind"] === "text" ? d["kind"] : "nothing";
  const items = Array.isArray(d["items"])
    ? d["items"].flatMap((i): MoneyItem[] => {
        if (typeof i !== "object" || i === null) return [];
        const r = i as Record<string, unknown>;
        const value = Number(r["value"]);
        if (!Number.isFinite(value) || value <= 0) return [];
        return [
          {
            code: typeof r["code"] === "string" ? r["code"].toUpperCase().slice(0, 3) : "",
            currency: typeof r["currency"] === "string" ? r["currency"] : "",
            value,
            form: r["form"] === "coin" ? "coin" : "note",
            count: Math.max(1, Math.min(50, Math.round(Number(r["count"]) || 1))),
          },
        ];
      })
    : [];
  return {
    kind,
    readable: d["readable"] === true,
    items,
    text: typeof d["text"] === "string" ? d["text"].trim().slice(0, 300) : "",
  };
}

/** The sentence the app speaks. */
export function speechFor(answer: ReaderAnswer | null): string {
  if (!answer) return `I couldn't read that. ${HOLD_ADVICE}`;

  if (answer.kind === "money") {
    if (answer.items.length === 0) {
      return `I can see money, but not its value. ${HOLD_ADVICE}`;
    }
    const listed = joinWords(answer.items.map(describe));
    const sentence = listed[0]!.toUpperCase() + listed.slice(1) + ".";
    const codes = new Set(answer.items.map((i) => i.code));
    const many = answer.items.reduce((n, i) => n + i.count, 0) > 1;
    let total = "";
    if (many && codes.size === 1) {
      const sum = answer.items.reduce((n, i) => n + i.value * i.count, 0);
      total = ` Total ${amount(sum)} ${unit(answer.items[0]!, sum !== 1)}.`;
    }
    const partial = answer.readable ? "" : " Some of it is not clear, so this may be incomplete.";
    return sentence + total + partial;
  }

  if (answer.kind === "text") {
    if (!answer.text || !answer.readable)
      return `There is text, but I can't read it. ${HOLD_ADVICE}`;
    return answer.text;
  }

  return `I don't see any money or printed text. ${HOLD_ADVICE}`;
}
