import { useCallback, useEffect, useRef, useState } from "react";
import { Download, QrCode, ScanLine, ShieldCheck, Trash2, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { speak } from "@/lib/netrasense";
import {
  announcement,
  createCard,
  decodeCard,
  displayName,
  encodeCard,
  findSavedCard,
  getAutoScan,
  getSavedCards,
  MAX_FIELD,
  removeCard,
  saveCard,
  setAutoScan,
  type NameCard,
  type SavedNameCard,
} from "@/lib/nameCards";

interface NameCardsProps {
  getFrameBase64: () => string | null;
}

const SCAN_EVERY_MS = 450;
/** Don't read the same card out again while it stays in view. */
const REPEAT_AFTER_MS = 8000;
const TITLES = ["", "Dr", "Ms", "Mrs", "Mr", "Mx", "Prof", "Nurse"];

type JsQR = (typeof import("jsqr"))["default"];

/** Decode one camera frame. Resolves to the QR text, or null if none is visible. */
async function readQr(dataUrl: string, jsQR: JsQR, canvas: HTMLCanvasElement) {
  const image = new Image();
  image.src = dataUrl;
  await image.decode();
  const scale = Math.min(1, 720 / Math.max(image.naturalWidth, image.naturalHeight));
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(image, 0, 0, width, height);
  const pixels = context.getImageData(0, 0, width, height);
  return jsQR(pixels.data, width, height, { inversionAttempts: "dontInvert" })?.data ?? null;
}

/** A printable card: the QR code with the person's name underneath. */
async function renderCardImage(card: NameCard): Promise<string> {
  const QRCode = await import("qrcode");
  const qr = await QRCode.toDataURL(encodeCard(card), {
    width: 560,
    margin: 2,
    errorCorrectionLevel: "M",
  });
  const qrImage = new Image();
  qrImage.src = qr;
  await qrImage.decode();

  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 820;
  const context = canvas.getContext("2d");
  if (!context) return qr;
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(qrImage, 40, 30, 560, 560);
  context.fillStyle = "#0f172a";
  context.textAlign = "center";
  context.font = "bold 46px Inter, system-ui, sans-serif";
  context.fillText(displayName(card), 320, 660, 580);
  if (card.role) {
    context.font = "32px Inter, system-ui, sans-serif";
    context.fillStyle = "#334155";
    context.fillText(card.role, 320, 712, 580);
  }
  context.font = "24px Inter, system-ui, sans-serif";
  context.fillStyle = "#64748b";
  context.fillText("Scan with NetraSense to hear who this is", 320, 782, 580);
  return canvas.toDataURL("image/png");
}

export function NameCards({ getFrameBase64 }: NameCardsProps) {
  const [autoScan, setAutoScanState] = useState(getAutoScan);
  const [scanning, setScanning] = useState(false);
  const [heard, setHeard] = useState("");
  const [pendingCard, setPendingCard] = useState<NameCard | null>(null);
  const [savedCards, setSavedCards] = useState<SavedNameCard[]>(getSavedCards);

  const [title, setTitle] = useState("Dr");
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [made, setMade] = useState<{ card: NameCard; image: string } | null>(null);
  const [making, setMaking] = useState(false);

  const lastSpokenRef = useRef<{ text: string; at: number }>({ text: "", at: 0 });
  const getFrameRef = useRef(getFrameBase64);
  getFrameRef.current = getFrameBase64;

  // Start scanning on open when the user has auto scan on.
  useEffect(() => {
    if (autoScan) setScanning(true);
    // Only on mount: turning the switch on later should not override a manual stop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!scanning) return;
    let stopped = false;
    let timer: number | undefined;
    const canvas = document.createElement("canvas");

    const tick = async (jsQR: JsQR) => {
      if (stopped) return;
      const frame = getFrameRef.current();
      if (frame) {
        try {
          const text = await readQr(frame, jsQR, canvas);
          if (text && !stopped) {
            const card = decodeCard(text);
            const saved = card ? findSavedCard(card.id) : undefined;
            const message = announcement(card, saved);
            const now = Date.now();
            const last = lastSpokenRef.current;
            if (message !== last.text || now - last.at > REPEAT_AFTER_MS) {
              lastSpokenRef.current = { text: message, at: now };
              setHeard(message);
              setPendingCard(card && !saved ? card : null);
              speak(message);
            }
          }
        } catch {
          // A frame that fails to decode is skipped; the next one usually works.
        }
      }
      if (!stopped) timer = window.setTimeout(() => void tick(jsQR), SCAN_EVERY_MS);
    };

    void import("jsqr").then(({ default: jsQR }) => tick(jsQR));
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [scanning]);

  const toggleAutoScan = () => {
    const next = !autoScan;
    setAutoScanState(next);
    setAutoScan(next);
  };

  const toggleScanning = () => {
    setScanning((on) => {
      const next = !on;
      if (next && !getFrameRef.current()) {
        speak("Open the camera first, then scan the card.");
      } else {
        speak(next ? "Scanner on. Hold the card in front of the camera." : "Scanner off.");
      }
      return next;
    });
  };

  const trustPending = () => {
    if (!pendingCard) return;
    setSavedCards(saveCard(pendingCard));
    const message = `Saved. ${displayName(pendingCard)} will be recognised from now on.`;
    setHeard(message);
    speak(message);
    setPendingCard(null);
  };

  const makeCard = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    setMaking(true);
    try {
      const card = createCard({ title, name, role });
      const image = await renderCardImage(card);
      // The person who makes a card on this device is vouching for it.
      setSavedCards(saveCard(card));
      setMade({ card, image });
      setName("");
      setRole("");
    } finally {
      setMaking(false);
    }
  };

  const fileName = (card: NameCard) =>
    `NetraSense card ${displayName(card)}`.replace(/[^\p{L}\p{N} _-]/gu, "").trim() + ".png";

  return (
    <div className="space-y-4">
      {/* Scan */}
      <section
        aria-labelledby="scan-card-heading"
        className="rounded-xl border border-border/80 bg-surface/80 p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ScanLine className="size-4 text-amber-400" aria-hidden="true" />
            <h4 id="scan-card-heading" className="text-sm font-bold text-foreground">
              Scan a name card
            </h4>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={toggleScanning}
            variant={scanning ? "destructive" : "default"}
            aria-pressed={scanning}
          >
            {scanning ? "Stop scanning" : "Start scanning"}
          </Button>
        </div>

        <label className="mt-3 flex cursor-pointer items-center gap-3 text-sm text-muted-foreground">
          <input
            type="checkbox"
            checked={autoScan}
            onChange={toggleAutoScan}
            className="size-4 accent-amber-500"
          />
          Start the scanner automatically when this tab opens
        </label>

        <div
          aria-live="polite"
          className="mt-3 min-h-[1.5rem] text-sm font-semibold text-foreground"
        >
          {heard ||
            (scanning
              ? "Looking for a card… hold it 20–40 cm from the camera."
              : "Scanner is off.")}
        </div>

        {pendingCard && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="mt-2 gap-2"
            onClick={trustPending}
          >
            <ShieldCheck className="size-4" aria-hidden="true" />
            Save {displayName(pendingCard)} as someone I know
          </Button>
        )}
      </section>

      {/* Make */}
      <section
        aria-labelledby="make-card-heading"
        className="rounded-xl border border-border/80 bg-surface/80 p-4"
      >
        <div className="flex items-center gap-2">
          <QrCode className="size-4 text-amber-400" aria-hidden="true" />
          <h4 id="make-card-heading" className="text-sm font-bold text-foreground">
            Make a name card
          </h4>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          For doctors, carers, family and friends. Print it or keep it on your phone; when the
          NetraSense user scans it, the app says who you are.
        </p>

        <form
          onSubmit={makeCard}
          className="mt-3 grid gap-2 sm:grid-cols-[6rem_minmax(0,1fr)_minmax(0,1fr)] lg:grid-cols-[6rem_minmax(0,1fr)_minmax(0,1fr)_auto]"
        >
          <label className="sr-only" htmlFor="card-title">
            Title
          </label>
          <select
            id="card-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="h-9 min-w-0 rounded-md border border-border bg-background px-2 text-sm"
          >
            {TITLES.map((t) => (
              <option key={t} value={t}>
                {t || "No title"}
              </option>
            ))}
          </select>
          <label className="sr-only" htmlFor="card-name">
            Name
          </label>
          <input
            id="card-name"
            required
            maxLength={MAX_FIELD}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Name, e.g. Jose"
            className="h-9 min-w-0 rounded-md border border-border bg-background px-3 text-sm"
          />
          <label className="sr-only" htmlFor="card-role">
            Who they are to the user
          </label>
          <input
            id="card-role"
            maxLength={MAX_FIELD}
            value={role}
            onChange={(e) => setRole(e.target.value)}
            placeholder="Optional, e.g. your eye doctor"
            className="h-9 min-w-0 rounded-md border border-border bg-background px-3 text-sm"
          />
          <Button type="submit" size="sm" className="h-9 gap-2" disabled={making || !name.trim()}>
            <UserPlus className="size-4" aria-hidden="true" />
            {making ? "Making…" : "Make card"}
          </Button>
        </form>

        {made && (
          <div className="mt-4 flex flex-col items-center gap-3 sm:flex-row sm:items-start">
            <img
              src={made.image}
              alt={`Name card QR code for ${displayName(made.card)}`}
              className="w-48 rounded-lg border border-border bg-white"
            />
            <div className="space-y-2 text-sm">
              <p className="font-semibold text-foreground">
                Card ready for {displayName(made.card)}
              </p>
              <p className="text-xs text-muted-foreground">
                It&apos;s saved on this device, so scanning it here says &ldquo;This is{" "}
                {displayName(made.card)}&rdquo;. On another device it&apos;s read out as unknown
                until that user saves it.
              </p>
              <Button asChild size="sm" variant="outline" className="gap-2">
                <a href={made.image} download={fileName(made.card)}>
                  <Download className="size-4" aria-hidden="true" />
                  Download card
                </a>
              </Button>
            </div>
          </div>
        )}

        {savedCards.length > 0 && (
          <div className="mt-4 border-t border-border/60 pt-3">
            <p className="text-xs font-semibold text-muted-foreground">
              People saved on this device
            </p>
            <ul className="mt-2 space-y-1.5">
              {savedCards.map((card) => (
                <li key={card.id} className="flex items-center justify-between gap-3 text-sm">
                  <span>
                    <span className="font-semibold text-foreground">{displayName(card)}</span>
                    {card.role && <span className="text-muted-foreground"> · {card.role}</span>}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setSavedCards(removeCard(card.id))}
                    aria-label={`Remove ${displayName(card)}`}
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}
