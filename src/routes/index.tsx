import { createFileRoute, Link } from "@tanstack/react-router";
import { Mail, Heart, Github, Sun, Moon } from "lucide-react";
import { useState, useEffect } from "react";

import { Button } from "@/components/ui/button";
import { BrandMark } from "@/components/BrandMark";
import { SonarScene } from "@/components/three/Scene";
import { useAuth } from "@/lib/auth";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "NetraSense — Assistive Navigation & Telemetry" },
      {
        name: "description",
        content:
          "NetraSense pairs live obstacle telemetry with medical ID and caregiver alerts for visually impaired navigation.",
      },
      { property: "og:title", content: "NetraSense — Assistive Navigation & Telemetry" },
      {
        property: "og:description",
        content: "Live proximity radar, voice alerts, medical ID and one-tap SOS for caregivers.",
      },
    ],
  }),
  component: Index,
});

/**
 * The four threat zones, far to near — the same boundaries the sensor pipeline
 * uses in `classifyDistance`. The page is structured around them because
 * distance is the thing this product measures.
 */
const RANGE_CM = 400;

const ZONES = [
  {
    measure: "300+ cm",
    label: "Clear",
    tone: "text-normal",
    track: "bg-normal",
    from: 300,
    to: 400,
    body: "Nothing within range. The dashboard stays quiet and the voice stays silent — the system only speaks when it has something worth saying.",
  },
  {
    measure: "100–300 cm",
    label: "Warning",
    tone: "text-warning",
    track: "bg-warning",
    from: 100,
    to: 300,
    body: "An obstacle enters range. The proximity meter moves, the reading is written to your incident history, and a caregiver watching the dashboard sees it immediately.",
  },
  {
    measure: "50–100 cm",
    label: "Alarming",
    tone: "text-alarming",
    track: "bg-alarming",
    from: 50,
    to: 100,
    body: "Close enough to matter. The browser speaks the object and its distance out loud, and the threat badge shifts colour and pulse.",
  },
  {
    measure: "0–50 cm",
    label: "Collision",
    tone: "text-collision",
    track: "bg-collision",
    from: 0,
    to: 50,
    body: "Immediate. The warning is spoken at once and your emergency contacts sit one tap from a phone call, with blood group and medical notes on a printable card.",
  },
];

const CAPABILITIES = [
  {
    title: "Two senses, not one",
    body: "An ultrasonic sensor measures distance; a camera names what is there. The sensor sees walls and glass the camera cannot label, and the camera recognises people and vehicles the sensor reads as one flat surface.",
  },
  {
    title: "Built to be heard, not seen",
    body: "Every alert is spoken through the browser. The interface works end to end by keyboard, carries live regions for screen readers, and holds its contrast in both light and dark.",
  },
  {
    title: "A record a caregiver can read",
    body: "Each encounter is stored with its distance, classification and time. Filter the history, export it as CSV, and keep an emergency medical card ready to print.",
  },
];

function Index() {
  const { session, loading } = useAuth();
  const [theme, setTheme] = useState<"light" | "dark">("dark");

  useEffect(() => {
    const isDark = document.documentElement.classList.contains("dark");
    setTheme(isDark ? "dark" : "light");
  }, []);

  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.classList.toggle("dark", next === "dark");
    window.localStorage.setItem("netrasense:theme", next);
  };

  const destination = session ? "/dashboard" : "/auth";

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* ── Hero: content sits over the live sonar field ───────────── */}
      <div className="relative isolate grain overflow-hidden">
        <SonarScene className="scene-layer" />
        <div className="scene-veil" />

        <div className="relative z-10">
          <header className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-6 lg:px-8">
            <Link
              to="/"
              className="group flex items-center gap-3.5 rounded-xl transition-transform active:scale-95"
            >
              <BrandMark className="size-11 drop-shadow-[0_2px_16px_rgba(94,231,255,0.28)] sm:size-12" />
              <span className="display-sm text-2xl text-foreground sm:text-3xl">NetraSense</span>
            </Link>

            <div className="flex items-center gap-3 sm:gap-5">
              <button
                onClick={toggleTheme}
                aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
                className="flex size-9 items-center justify-center rounded-lg border border-border bg-card/60 text-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
              >
                {theme === "dark" ? (
                  <Sun className="size-4 text-brass" />
                ) : (
                  <Moon className="size-4" />
                )}
              </button>

              <nav
                className="hidden items-center gap-4 text-sm font-medium text-muted-foreground sm:flex"
                aria-label="Main"
              >
                <a
                  href="#contact"
                  className="rounded-md px-2 py-1 transition-colors hover:text-foreground"
                >
                  Contact
                </a>
                <a
                  href="#support"
                  className="rounded-md px-2 py-1 transition-colors hover:text-foreground"
                >
                  Support
                </a>
              </nav>

              {!loading && (
                <Button asChild>
                  <Link to={destination}>{session ? "Open dashboard" : "Sign in"}</Link>
                </Button>
              )}
            </div>
          </header>

          <section className="mx-auto flex min-h-[clamp(28rem,68vh,40rem)] max-w-6xl flex-col justify-center px-4 pb-20 pt-10 lg:px-8 lg:pb-28">
            <h1 className="display max-w-4xl text-[clamp(2.75rem,8.5vw,6.5rem)]">
              <span className="block text-foreground/45">Sound goes out.</span>
              <span className="block text-foreground">Something comes back.</span>
            </h1>

            <p className="mt-8 max-w-xl text-lg leading-relaxed text-muted-foreground">
              NetraSense measures what stands ahead of you, says it out loud, and keeps the people
              who care about you in the loop — for anyone navigating with little or no sight.
            </p>

            <div className="mt-10 flex flex-wrap items-center gap-3">
              <Button asChild size="lg" className="text-base">
                <Link to={destination}>{session ? "Go to dashboard" : "Create your account"}</Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="text-base">
                <Link to="/auth">Caregiver sign in</Link>
              </Button>
            </div>

            <p className="readout mt-12 flex items-center gap-2.5 text-sm text-muted-foreground">
              <span className="echo-dot size-2 rounded-full bg-primary" aria-hidden="true" />
              Ultrasonic range 2–400 cm, paired with in-browser object detection
            </p>
          </section>
        </div>
      </div>

      <main id="main-content">
        {/* ── The distance scale ───────────────────────────────────── */}
        <section
          aria-labelledby="zones-heading"
          className="mx-auto max-w-6xl px-4 py-20 lg:px-8 lg:py-28"
        >
          <div className="max-w-2xl">
            <h2 id="zones-heading" className="display text-[clamp(1.9rem,4.5vw,3.25rem)]">
              What happens, and how far away
            </h2>
            <p className="mt-5 text-base leading-relaxed text-muted-foreground">
              The sensor returns a distance many times a second. Each reading falls into one of four
              zones, and the zone decides whether NetraSense stays quiet, writes a record, or
              speaks.
            </p>
          </div>

          <hr className="rule-brass mt-12" />

          <div className="mt-2">
            {ZONES.map((zone) => (
              <article key={zone.label} className="zone-row">
                <p className="zone-measure text-xl lg:text-2xl">{zone.measure}</p>

                <div className="grid gap-x-10 gap-y-5 lg:grid-cols-[minmax(0,1fr)_14rem]">
                  <div className="max-w-xl">
                    <h3 className={`display-sm text-xl lg:text-2xl ${zone.tone}`}>{zone.label}</h3>
                    <p className="mt-2.5 text-base leading-relaxed text-muted-foreground">
                      {zone.body}
                    </p>
                  </div>

                  {/* Where this zone sits on the sensor's full 0–400 cm range */}
                  <div aria-hidden="true" className="self-start lg:pt-2">
                    <div className="relative h-1.5 w-full rounded-full bg-border/70">
                      <div
                        className={`absolute inset-y-0 rounded-full ${zone.track}`}
                        style={{
                          left: `${(zone.from / RANGE_CM) * 100}%`,
                          width: `${((zone.to - zone.from) / RANGE_CM) * 100}%`,
                        }}
                      />
                    </div>
                    {zone.label === "Clear" && (
                      <div className="readout mt-2 flex justify-between text-[0.7rem] text-muted-foreground">
                        <span>0</span>
                        <span>400 cm</span>
                      </div>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* ── Capabilities ─────────────────────────────────────────── */}
        <section
          aria-labelledby="capabilities-heading"
          className="mx-auto max-w-6xl px-4 pb-20 lg:px-8 lg:pb-28"
        >
          <h2 id="capabilities-heading" className="display text-[clamp(1.9rem,4.5vw,3.25rem)]">
            How it holds together
          </h2>

          <div className="mt-12 grid gap-5 md:grid-cols-3">
            {CAPABILITIES.map((capability) => (
              <article key={capability.title} className="surface-card card-brass p-7">
                <h3 className="display-sm text-lg">{capability.title}</h3>
                <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                  {capability.body}
                </p>
              </article>
            ))}
          </div>
        </section>

        {/* ── Contact and support ──────────────────────────────────── */}
        <section
          aria-labelledby="connect-heading"
          className="mx-auto max-w-6xl border-t border-border px-4 py-20 lg:px-8"
        >
          <h2 id="connect-heading" className="display text-[clamp(1.6rem,3.5vw,2.5rem)]">
            Get in touch
          </h2>

          <div className="mt-10 grid gap-5 md:grid-cols-2">
            <article id="contact" className="surface-card flex scroll-mt-24 flex-col p-7">
              <div className="flex-1">
                <div className="mb-5 flex size-10 items-center justify-center rounded-lg border border-primary/20 bg-primary/10 text-primary">
                  <Mail className="size-5" aria-hidden="true" />
                </div>
                <h3 className="display-sm text-xl">Ask a question</h3>
                <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
                  Questions about wiring the ultrasonic sensor, pairing a caregiver account, or the
                  accessibility work? Write to us directly.
                </p>
              </div>
              <Button asChild variant="outline" className="mt-6 w-full">
                <a href="mailto:contact@netrasense.org">Send an email</a>
              </Button>
            </article>

            <article id="support" className="surface-card flex scroll-mt-24 flex-col p-7">
              <div className="flex-1">
                <div className="mb-5 flex size-10 items-center justify-center rounded-lg border border-emerald-500/20 bg-emerald-500/10 text-emerald-400">
                  <Heart className="size-5" aria-hidden="true" />
                </div>
                <h3 className="display-sm text-xl">Help build it</h3>
                <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
                  NetraSense is open source. The project needs testing on more hardware, more
                  obstacle classes, and people willing to try it and say what broke.
                </p>
              </div>
              <Button asChild className="mt-6 w-full gap-2">
                <a
                  href="https://github.com/Kettydee/netrasense"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Github className="size-4" aria-hidden="true" />
                  View the repository
                </a>
              </Button>
            </article>
          </div>
        </section>

        <footer className="mx-auto max-w-6xl px-4 pb-14 lg:px-8">
          <hr className="rule-brass" />
          <p className="mt-6 text-sm text-muted-foreground">
            NetraSense is a student research project. It assists navigation — it does not replace a
            cane, a guide dog, or your own judgement.
          </p>
        </footer>
      </main>
    </div>
  );
}
