import { createFileRoute, Link } from "@tanstack/react-router";
import { Mail, Heart, Github, Sun, Moon } from "lucide-react";
import { useState, useEffect, useRef } from "react";

import { Button } from "@/components/ui/button";
import { BrandMark } from "@/components/BrandMark";
import { SonarScene } from "@/components/three/Scene";
import { ScrollStory } from "@/components/ScrollStory";
import { GooEye } from "@/components/goo/GooEye";
import { BouncyText } from "@/components/goo/BouncyText";
import { GooPanel } from "@/components/goo/GooPanel";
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

  const heroRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const hero = heroRef.current;
      if (!hero) return;
      const progress = Math.min(Math.max(window.scrollY / Math.max(hero.offsetHeight, 1), 0), 1);
      hero.style.setProperty("--hero-p", progress.toFixed(3));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  const destination = session ? "/dashboard" : "/auth";

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* ── Hero: content sits over the live sonar field ───────────── */}
      <div ref={heroRef} className="relative isolate grain overflow-hidden">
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

          <section className="hero-lift mx-auto grid min-h-[clamp(28rem,68vh,40rem)] max-w-6xl items-center gap-x-10 px-4 pb-20 pt-10 lg:grid-cols-[minmax(0,1fr)_auto] lg:px-8 lg:pb-28">
            <GooEye className="mb-6 w-28 sm:w-36 lg:order-2 lg:mb-0 lg:w-[clamp(15rem,24vw,21rem)]" />
            <div className="lg:order-1">
              <h1 className="display max-w-4xl text-[clamp(2.75rem,8.5vw,6.5rem)]">
                <BouncyText className="block text-foreground/45" text="Sound goes out." />
                <BouncyText
                  className="block text-foreground"
                  text="Something comes back."
                  start={15}
                />
              </h1>

              <p className="mt-8 max-w-xl text-lg leading-relaxed text-muted-foreground">
                NetraSense measures what stands ahead of you, says it out loud, and keeps the people
                who care about you in the loop — for anyone navigating with little or no sight.
              </p>

              <div className="mt-10 flex flex-wrap items-center gap-3">
                <Button asChild size="lg" className="text-base">
                  <Link to={destination}>
                    {session ? "Go to dashboard" : "Create your account"}
                  </Link>
                </Button>
                <Button asChild size="lg" variant="outline" className="text-base">
                  <Link to="/auth">Caregiver sign in</Link>
                </Button>
              </div>

              <p className="readout mt-12 flex items-center gap-2.5 text-sm text-muted-foreground">
                <span className="echo-dot size-2 rounded-full bg-primary" aria-hidden="true" />
                Ultrasonic range 2–400 cm, paired with in-browser object detection
              </p>
            </div>
          </section>
        </div>
      </div>

      <main id="main-content">
        <ScrollStory />

        {/* ── Capabilities ─────────────────────────────────────────── */}
        <section
          aria-labelledby="capabilities-heading"
          className="mx-auto max-w-6xl px-4 pb-48 lg:px-8"
        >
          <GooPanel tone="cyan" layout="a">
            <div className="px-7 py-12 sm:px-12 sm:py-16">
              <h2 id="capabilities-heading" className="display text-[clamp(1.9rem,4.5vw,3.25rem)]">
                How it holds together
              </h2>
              <div className="mt-10 grid gap-10 md:grid-cols-3">
                {CAPABILITIES.map((capability) => (
                  <article key={capability.title} className="rise-in">
                    <h3 className="display-sm text-xl">{capability.title}</h3>
                    <p className="mt-3 text-[0.95rem] leading-relaxed text-muted-foreground">
                      {capability.body}
                    </p>
                  </article>
                ))}
              </div>
            </div>
          </GooPanel>
        </section>

        {/* ── Contact and support ──────────────────────────────────── */}
        <section aria-labelledby="connect-heading" className="mx-auto max-w-6xl px-4 pb-48 lg:px-8">
          <GooPanel tone="brass" layout="b">
            <div className="px-7 py-12 sm:px-12 sm:py-16">
              <h2 id="connect-heading" className="display text-[clamp(1.6rem,3.5vw,2.5rem)]">
                Get in touch
              </h2>

              <div className="mt-10 grid gap-10 md:grid-cols-2">
                <article id="contact" className="rise-in flex scroll-mt-24 flex-col">
                  <div className="flex-1">
                    <Mail className="mb-4 size-7" aria-hidden="true" />
                    <h3 className="display-sm text-xl">Ask a question</h3>
                    <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
                      Questions about wiring the ultrasonic sensor, pairing a caregiver account, or
                      the accessibility work? Write to us directly.
                    </p>
                  </div>
                  <Button asChild className="goo-button mt-6 w-full sm:w-auto">
                    <a href="mailto:contact@netrasense.org">Send an email</a>
                  </Button>
                </article>

                <article id="support" className="rise-in flex scroll-mt-24 flex-col">
                  <div className="flex-1">
                    <Heart className="mb-4 size-7" aria-hidden="true" />
                    <h3 className="display-sm text-xl">Help build it</h3>
                    <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
                      NetraSense is open source. The project needs testing on more hardware, more
                      obstacle classes, and people willing to try it and say what broke.
                    </p>
                  </div>
                  <Button asChild className="goo-button mt-6 w-full gap-2 sm:w-auto">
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
            </div>
          </GooPanel>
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
