import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { DeviceState, ScreenPoint } from "@/components/three/DeviceScene";
import { clamp01, smoothstep } from "@/lib/scrollStory";

const DeviceScene = lazy(() => import("@/components/three/DeviceScene"));

/** The first shot introduces Netra, whose phone is the main eye. */
export const PHONE_SHOT = {
  title: ["This is Netra.", "Her name means eye."],
  body: "She can't see what's ahead, so her phone looks for her. NetraSense names what's there and how far away it is, and says it out loud.",
};

/** The real parts, in the same order as DEVICE_PART_IDS in DeviceScene. */
export const DEVICE_PARTS: ReadonlyArray<{ title: string; body: string; planned?: boolean }> = [
  {
    title: "HC-SR04 ultrasonic sensor",
    body: "One eye sends a 40 kHz ping, the other hears the echo. Reads 2 to 400 cm.",
  },
  {
    title: "Arduino Uno",
    body: "Its ATmega328P times each echo, turns it into centimetres and sends it to the app over USB.",
  },
  {
    title: "Piezo buzzer",
    body: "Beeps slow, moderate or rapid as things get closer, right on the device.",
  },
  {
    title: "Jumper wires",
    body: "VCC to 5V, GND to GND, TRIG to pin 9, ECHO to pin 10. Buzzer to pin 11 and GND.",
  },
  {
    title: "USB cable",
    body: "Power in, readings out to the laptop that runs the camera AI and the voice.",
  },
  {
    title: "Who's Here name card",
    body: "A sighted person shows their QR card. The camera reads it and says who it is.",
  },
  {
    title: "Morse vibration module",
    body: "Taps words in Morse code on the wrist, so deafblind users can feel alerts.",
    planned: true,
  },
];

/** The phone shot's title, one sentence to a line. */
function PhoneTitle() {
  return PHONE_SHOT.title.map((sentence) => (
    <span key={sentence} className="block">
      {sentence}{" "}
    </span>
  ));
}

function PlannedTag() {
  return (
    <span className="ml-2 inline-block rounded-sm border border-dashed border-primary/60 px-1.5 py-px align-middle text-[0.65rem] font-medium text-primary/90">
      Planned
    </span>
  );
}

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

interface DeviceHeroProps {
  /** Site header, shown over the device and faded out with the headline. */
  header: ReactNode;
  /** Headline, intro and buttons. */
  children: ReactNode;
}

export function DeviceHero({ header, children }: DeviceHeroProps) {
  const [still, setStill] = useState(false);
  useEffect(() => {
    setStill(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);
  return still ? (
    <StillHero header={header}>{children}</StillHero>
  ) : (
    <ExplodingHero header={header}>{children}</ExplodingHero>
  );
}

function ExplodingHero({ header, children }: DeviceHeroProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const copyRef = useRef<HTMLDivElement | null>(null);
  const insideRef = useRef<HTMLDivElement | null>(null);
  const hintRef = useRef<HTMLDivElement | null>(null);
  const labelRefs = useRef<Array<HTMLDivElement | null>>([]);
  const lineRefs = useRef<Array<SVGLineElement | null>>([]);
  const listRef = useRef<HTMLOListElement | null>(null);
  const phoneRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef<DeviceState>({
    meet: 0,
    zoom: 0,
    reveal: 0,
    focus: 1,
    glow: 0,
    explode: 0,
  });
  const labelAlpha = useRef(0);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const section = sectionRef.current;
      if (!section) return;
      const rect = section.getBoundingClientRect();
      const travel = Math.max(1, rect.height - window.innerHeight);
      const p = clamp01(-rect.top / travel);

      // Netra beside the headline → introduced → close on her phone → into its lens,
      // where the hardware is → the hardware explodes.
      const copyOut = smoothstep(0.03, 0.12, p);
      const state = stateRef.current;
      state.meet = smoothstep(0.03, 0.13, p);
      state.zoom = smoothstep(0.2, 0.34, p);
      state.reveal = clamp01((p - 0.37) / 0.25);
      state.focus = 1;
      state.glow = smoothstep(0.58, 0.66, p);
      state.explode = easeOut(smoothstep(0.63, 0.86, p));
      labelAlpha.current = smoothstep(0.82, 0.9, p);
      if (phoneRef.current) {
        const t = smoothstep(0.1, 0.14, p) * (1 - smoothstep(0.35, 0.4, p));
        phoneRef.current.style.opacity = String(t);
        phoneRef.current.style.transform = `translateY(${(1 - t) * 16}px)`;
      }

      const copy = copyRef.current;
      if (copy) {
        copy.style.opacity = String(1 - copyOut);
        copy.style.transform = `translateY(${-copyOut * 48}px)`;
        copy.style.visibility = copyOut > 0.98 ? "hidden" : "visible";
      }
      if (hintRef.current) hintRef.current.style.opacity = String(1 - smoothstep(0.0, 0.06, p));
      if (insideRef.current) {
        const t = smoothstep(0.78, 0.87, p);
        insideRef.current.style.opacity = String(t);
        insideRef.current.style.transform = `translateY(${(1 - t) * 24}px)`;
      }
      if (listRef.current) listRef.current.style.opacity = String(labelAlpha.current);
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

  // Each frame, lay the labels out like an exploded diagram: two columns just
  // outside the shards, each label level with its shard, never overlapping.
  const placeLabels = useCallback(
    (points: ScreenPoint[], size: { width: number; height: number }) => {
      const alpha = labelAlpha.current;
      const cx = size.width / 2;

      // Shards reach well past their centres, so the columns sit further out.
      const reach = Math.max(...points.map((p) => Math.abs(p.x - cx))) + size.width * 0.1;
      const top = size.height * 0.2;
      const bottom = size.height - 70;
      const gap = 84;

      const layout = (indices: number[]) => {
        const sorted = indices.sort((a, b) => points[a]!.y - points[b]!.y);
        let next = top;
        const ys = sorted.map((i) => {
          const y = Math.max(next, Math.min(bottom, points[i]!.y));
          next = y + gap;
          return y;
        });
        // If the column ran off the bottom, slide it back up.
        const overflow = Math.max(0, (ys[ys.length - 1] ?? 0) - bottom);
        sorted.forEach((i, n) => placed.set(i, ys[n]! - overflow));
      };
      const placed = new Map<number, number>();
      const left = points.flatMap((p, i) => (p.x < cx ? [i] : []));
      const right = points.flatMap((p, i) => (p.x >= cx ? [i] : []));
      layout(left);
      layout(right);

      points.forEach((point, i) => {
        const label = labelRefs.current[i];
        const line = lineRefs.current[i];
        if (!label || !line) return;
        const onLeft = point.x < cx;
        let lx = onLeft ? cx - reach : cx + reach;
        const ly = placed.get(i) ?? point.y;
        label.style.transform = `translate(${lx}px, ${ly}px) translate(${onLeft ? "-100%" : "0"}, -50%)`;
        label.style.textAlign = onLeft ? "right" : "left";
        lx += onLeft ? 10 : -10;
        label.style.opacity = String(alpha);
        line.setAttribute("x1", point.x.toFixed(1));
        line.setAttribute("y1", point.y.toFixed(1));
        line.setAttribute("x2", lx.toFixed(1));
        line.setAttribute("y2", ly.toFixed(1));
        line.style.opacity = String(alpha * 0.7);
      });
    },
    [],
  );

  return (
    <section
      ref={sectionRef}
      aria-label="Introduction"
      className="dark relative h-[560vh] bg-[#05080d] text-foreground"
    >
      {/* The scene fills the tall phone screen (address bar hidden); the words
          stay inside the short one, so nothing hides behind the bar. */}
      <div className="sticky top-0 h-[100lvh] overflow-hidden">
        <Suspense fallback={null}>
          <DeviceScene className="absolute inset-0" stateRef={stateRef} onFrame={placeLabels} />
        </Suspense>
        <div className="absolute inset-x-0 top-0 h-[100svh]">
          {/* Exploded-view labels (visual only; the list below is what screen readers get). */}
          <svg
            className="device-lines pointer-events-none absolute inset-0 size-full"
            aria-hidden="true"
          >
            {DEVICE_PARTS.map((part, i) => (
              <line
                key={part.title}
                ref={(el) => {
                  lineRefs.current[i] = el;
                }}
                className="stroke-primary"
                strokeWidth="1"
                style={{ opacity: 0 }}
              />
            ))}
          </svg>
          {DEVICE_PARTS.map((part, i) => (
            <div
              key={part.title}
              ref={(el) => {
                labelRefs.current[i] = el;
              }}
              aria-hidden="true"
              className="device-label pointer-events-none absolute left-0 top-0 w-56"
              style={{ opacity: 0 }}
            >
              <p className="text-sm font-semibold text-primary">
                {part.title}
                {part.planned && <PlannedTag />}
              </p>
              <p className="mt-1 text-[0.8rem] leading-snug text-muted-foreground">{part.body}</p>
            </div>
          ))}

          {/* The phone shot's caption, on a soft dark wash so it reads over the body. */}
          <div
            ref={phoneRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-[9vh] isolate px-6 md:inset-x-auto md:bottom-auto md:left-[8vw] md:top-1/2 md:max-w-sm md:-translate-y-1/2 md:px-0"
            style={{ opacity: 0 }}
          >
            <div
              aria-hidden="true"
              className="absolute -inset-x-[40vw] -inset-y-24 -z-10 bg-[radial-gradient(closest-side,rgba(5,8,13,0.92),rgba(5,8,13,0.7)_55%,transparent)] md:-inset-x-24 md:-inset-y-28"
            />
            <p className="display text-[clamp(1.5rem,3vw,2.4rem)] leading-tight">
              <PhoneTitle />
            </p>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground md:text-base">
              {PHONE_SHOT.body}
            </p>
          </div>

          <div
            ref={insideRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-[5vh] px-4 text-center"
            style={{ opacity: 0 }}
          >
            <p className="readout text-xs text-muted-foreground">Exploded view</p>
            <p className="display mt-2 text-[clamp(1.8rem,4vw,3rem)]">
              What&apos;s inside NetraSense
            </p>
          </div>

          {/* On phones the labels become a list under the device. */}
          <ol
            ref={listRef}
            aria-hidden="true"
            className="device-list pointer-events-none absolute inset-x-4 bottom-6 grid grid-cols-2 gap-x-4 gap-y-2 text-xs"
            style={{ opacity: 0 }}
          >
            {DEVICE_PARTS.map((part, i) => (
              <li key={part.title} className="text-primary">
                <span className="font-semibold">{part.title}</span>
                {part.planned && <PlannedTag />}
              </li>
            ))}
          </ol>

          <div ref={copyRef} className="relative z-10 flex h-full flex-col">
            <div className="w-full">{header}</div>
            <div className="flex flex-1 items-end pb-[12vh] md:items-center md:pb-0">
              {children}
            </div>
          </div>

          <div
            ref={hintRef}
            aria-hidden="true"
            className="readout pointer-events-none absolute inset-x-0 bottom-5 text-center text-xs text-muted-foreground"
          >
            Scroll to follow the camera
          </div>
        </div>
      </div>

      <div className="sr-only">
        <h2>{PHONE_SHOT.title.join(" ")}</h2>
        <p>{PHONE_SHOT.body}</p>
        <h2>What&apos;s inside NetraSense</h2>
        <ul>
          {DEVICE_PARTS.map((part) => (
            <li key={part.title}>
              {part.title}
              {part.planned ? " (planned)" : ""}: {part.body}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** Reduced motion: the closed device, still, and the parts as a plain list. */
function StillHero({ header, children }: DeviceHeroProps) {
  const stateRef = useRef<DeviceState>({
    meet: 0,
    zoom: 0,
    reveal: 0,
    focus: 0,
    glow: 0.4,
    explode: 0,
  });
  return (
    <section aria-label="Introduction" className="dark relative bg-[#05080d] text-foreground">
      <div className="relative min-h-[100svh] overflow-hidden">
        <Suspense fallback={null}>
          <DeviceScene className="absolute inset-0" stateRef={stateRef} still />
        </Suspense>
        <div className="relative z-10 flex min-h-[100svh] flex-col">
          <div className="w-full">{header}</div>
          <div className="flex flex-1 items-end pb-[12vh] md:items-center md:pb-0">{children}</div>
        </div>
      </div>
      <div className="mx-auto max-w-6xl px-4 py-16 lg:px-8">
        <h2 className="display text-[clamp(1.6rem,3.5vw,2.5rem)]">
          <PhoneTitle />
        </h2>
        <p className="mt-3 max-w-xl text-muted-foreground">{PHONE_SHOT.body}</p>
        <h2 className="display mt-14 text-[clamp(1.6rem,3.5vw,2.5rem)]">
          What&apos;s inside NetraSense
        </h2>
        <ul className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {DEVICE_PARTS.map((part) => (
            <li key={part.title}>
              <p className="font-semibold text-primary">
                {part.title}
                {part.planned && <PlannedTag />}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">{part.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
