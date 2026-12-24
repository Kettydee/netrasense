import { Suspense, lazy, useEffect, useRef, useState } from "react";

import { STORY_INTRO, ZONES, clamp01, storyDistanceCm, zoneFor } from "@/lib/scrollStory";
import type { ThreatLevel } from "@/lib/netrasense";

const ScrollRadar = lazy(() =>
  import("@/components/three/ScrollRadar").then((module) => ({ default: module.ScrollRadar })),
);

const RANGE_CM = 400;

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(query.matches);
    const onChange = () => setReduced(query.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);
  return reduced;
}

/**
 * A pinned section that tells the product's story as you scroll: the sensor
 * draws its range, then an obstacle approaches and each zone takes over in
 * turn. With reduced motion it falls back to the same content as a list.
 */
export function ScrollStory() {
  const reduced = usePrefersReducedMotion();
  return reduced ? <StaticZones /> : <PinnedStory />;
}

function PinnedStory() {
  const sectionRef = useRef<HTMLElement | null>(null);
  const progressRef = useRef(0);
  const readoutRef = useRef<HTMLSpanElement | null>(null);
  const spokenRef = useRef<HTMLSpanElement | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);
  const [phase, setPhase] = useState<"intro" | ThreatLevel>("intro");

  useEffect(() => {
    let frame = 0;
    let lastPhase: "intro" | ThreatLevel = "intro";

    const update = () => {
      frame = 0;
      const section = sectionRef.current;
      if (!section) return;
      const bounds = section.getBoundingClientRect();
      const scrollable = bounds.height - window.innerHeight;
      const progress = clamp01(scrollable > 0 ? -bounds.top / scrollable : 0);
      progressRef.current = progress;

      // Text that changes every frame is written straight to the DOM, so
      // scrolling never re-renders React.
      const distance = Math.round(storyDistanceCm(progress));
      if (readoutRef.current) readoutRef.current.textContent = String(distance);
      if (spokenRef.current) {
        spokenRef.current.textContent = `Spoken aloud: \u201cWarning: wall at ${distance} centimetres\u201d`;
      }
      if (barRef.current) barRef.current.style.transform = `scaleX(${progress})`;

      const next = progress < STORY_INTRO ? "intro" : zoneFor(distance);
      if (next !== lastPhase) {
        lastPhase = next;
        setPhase(next);
      }
    };

    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  const zone = phase === "intro" ? null : ZONES.find((z) => z.level === phase)!;
  const speaks = phase === "Alarming" || phase === "Collision";

  return (
    <section
      ref={sectionRef}
      aria-labelledby="story-heading"
      className="relative"
      style={{ height: "460vh" }}
    >
      {/* Screen readers get the whole story at once rather than a scroll-driven one. */}
      <div className="sr-only">
        <h2 id="story-heading">What happens, and how far away</h2>
        <ZoneList />
      </div>

      <div aria-hidden="true" className="sticky top-0 h-[100svh] overflow-hidden">
        <Suspense fallback={null}>
          <ScrollRadar progressRef={progressRef} className="absolute inset-0" />
        </Suspense>

        <div className="story-veil pointer-events-none absolute inset-0" />

        <div className="relative z-10 mx-auto flex h-full max-w-6xl flex-col justify-end px-4 pb-24 pt-24 lg:justify-center lg:px-8 lg:pb-0">
          <div className="max-w-md">
            <p className="text-sm text-muted-foreground">
              {phase === "intro" ? "Before anything moves" : "An obstacle ahead, getting closer"}
            </p>

            <h3 className="display mt-3 text-[clamp(2rem,5vw,3.5rem)]">
              {zone ? (
                <span key={zone.label} className={`story-swap block ${zone.tone}`}>
                  {zone.label}
                </span>
              ) : (
                <span key="intro" className="story-swap block">
                  The sensor maps its range
                </span>
              )}
            </h3>

            <div
              className={`mt-6 flex items-baseline gap-2 transition-opacity duration-500 ${zone ? "opacity-100" : "opacity-0"}`}
            >
              <span
                ref={readoutRef}
                className={`readout text-[clamp(3.25rem,9vw,5.5rem)] font-bold leading-none ${zone?.tone ?? ""}`}
              >
                420
              </span>
              <span className="readout text-xl text-muted-foreground">cm</span>
            </div>

            <p
              key={zone?.label ?? "intro"}
              className="story-swap mt-5 text-base leading-relaxed text-muted-foreground"
            >
              {zone
                ? zone.body
                : "Four boundaries, drawn at the distances the system acts on: 400, 300, 100 and 50 centimetres."}
            </p>

            <p
              className={`mt-5 inline-flex items-center gap-2 rounded-full border border-border bg-card/70 px-3.5 py-1.5 text-sm transition-all duration-500 ${
                speaks ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0"
              }`}
            >
              <span className="echo-dot size-2 rounded-full bg-brass" />
              <span ref={spokenRef} />
            </p>
          </div>
        </div>

        <div className="absolute inset-x-0 bottom-0 h-1 bg-border/50">
          <div
            ref={barRef}
            className="h-full origin-left bg-primary"
            style={{ transform: "scaleX(0)" }}
          />
        </div>
      </div>
    </section>
  );
}

function ZoneList() {
  return (
    <div>
      {ZONES.map((zone) => (
        <article key={zone.label} className="zone-row">
          <p className="zone-measure text-xl lg:text-2xl">{zone.measure}</p>
          <div className="grid gap-x-10 gap-y-5 lg:grid-cols-[minmax(0,1fr)_14rem]">
            <div className="max-w-xl">
              <h3 className={`display-sm text-xl lg:text-2xl ${zone.tone}`}>{zone.label}</h3>
              <p className="mt-2.5 text-base leading-relaxed text-muted-foreground">{zone.body}</p>
            </div>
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
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}

function StaticZones() {
  return (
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
          zones, and the zone decides whether NetraSense stays quiet, writes a record, or speaks.
        </p>
      </div>
      <hr className="rule-brass mt-12" />
      <div className="mt-2">
        <ZoneList />
      </div>
    </section>
  );
}
