import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { CrystalState, ScreenPoint } from "@/components/three/CrystalScene";
import { clamp01, smoothstep } from "@/lib/scrollStory";

const CrystalScene = lazy(() => import("@/components/three/CrystalScene"));

/** What the exploded view labels: five shards, then the core. */
export const CRYSTAL_PARTS = [
  {
    title: "Ultrasonic sensor",
    body: "Measures distance from 2 to 400 cm, walls and glass included.",
  },
  {
    title: "Camera detection",
    body: "Names people, vehicles and furniture, right in the browser.",
  },
  { title: "Spoken alerts", body: "Says what is ahead and how close, in a voice you choose." },
  { title: "Who's Here", body: "Recognises name cards and familiar faces." },
  { title: "Money and label reader", body: "Reads notes, coins, medicine strips and signs." },
  { title: "Caregiver link", body: "Logs every encounter and keeps SOS one tap away." },
] as const;

const SHARD_LABELS = CRYSTAL_PARTS.length - 1;
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

interface CrystalHeroProps {
  /** Site header, shown over the crystal and faded out with the headline. */
  header: ReactNode;
  /** Headline, intro and buttons. */
  children: ReactNode;
}

export function CrystalHero({ header, children }: CrystalHeroProps) {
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

function ExplodingHero({ header, children }: CrystalHeroProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const copyRef = useRef<HTMLDivElement | null>(null);
  const insideRef = useRef<HTMLDivElement | null>(null);
  const hintRef = useRef<HTMLDivElement | null>(null);
  const labelRefs = useRef<Array<HTMLDivElement | null>>([]);
  const lineRefs = useRef<Array<SVGLineElement | null>>([]);
  const listRef = useRef<HTMLOListElement | null>(null);
  const stateRef = useRef<CrystalState>({ focus: 0, glow: 0, explode: 0 });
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

      // Before: whole crystal beside the headline. After: centred and exploded.
      const copyOut = smoothstep(0.04, 0.2, p);
      stateRef.current.focus = smoothstep(0.08, 0.32, p);
      stateRef.current.glow = smoothstep(0.16, 0.36, p);
      stateRef.current.explode = easeOut(smoothstep(0.3, 0.7, p));
      labelAlpha.current = smoothstep(0.58, 0.74, p);

      const copy = copyRef.current;
      if (copy) {
        copy.style.opacity = String(1 - copyOut);
        copy.style.transform = `translateY(${-copyOut * 48}px)`;
        copy.style.visibility = copyOut > 0.98 ? "hidden" : "visible";
      }
      if (hintRef.current) hintRef.current.style.opacity = String(1 - smoothstep(0.0, 0.06, p));
      if (insideRef.current) {
        const t = smoothstep(0.5, 0.66, p);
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
      const coreIndex = points.length - 1;
      const shardPoints = points.slice(0, -1);
      // Shards reach well past their centres, so the columns sit further out.
      const reach = Math.max(...shardPoints.map((p) => Math.abs(p.x - cx))) + size.width * 0.14;
      const top = size.height * 0.2;
      const bottom = size.height - 70;
      const gap = 74;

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
      // The core joins the left column, which keeps both columns at three.
      const left = [...shardPoints.flatMap((p, i) => (p.x < cx ? [i] : [])), coreIndex];
      const right = shardPoints.flatMap((p, i) => (p.x >= cx ? [i] : []));
      layout(left);
      layout(right);

      points.forEach((point, i) => {
        const label = labelRefs.current[i];
        const line = lineRefs.current[i];
        if (!label || !line) return;
        const onLeft = i === coreIndex || point.x < cx;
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
      className="dark relative h-[300vh] bg-[#05080d] text-foreground"
    >
      <div className="sticky top-0 h-[100svh] overflow-hidden">
        <Suspense fallback={null}>
          <CrystalScene
            className="absolute inset-0"
            stateRef={stateRef}
            labelCount={SHARD_LABELS}
            onFrame={placeLabels}
          />
        </Suspense>

        {/* Exploded-view labels (visual only; the list below is what screen readers get). */}
        <svg
          className="crystal-lines pointer-events-none absolute inset-0 size-full"
          aria-hidden="true"
        >
          {CRYSTAL_PARTS.map((part, i) => (
            <line
              key={part.title}
              ref={(el) => {
                lineRefs.current[i] = el;
              }}
              className={i === SHARD_LABELS ? "stroke-brass" : "stroke-primary"}
              strokeWidth="1"
              style={{ opacity: 0 }}
            />
          ))}
        </svg>
        {CRYSTAL_PARTS.map((part, i) => (
          <div
            key={part.title}
            ref={(el) => {
              labelRefs.current[i] = el;
            }}
            aria-hidden="true"
            className="crystal-label pointer-events-none absolute left-0 top-0 w-56"
            style={{ opacity: 0 }}
          >
            <p
              className={`text-sm font-semibold ${i === SHARD_LABELS ? "text-brass" : "text-primary"}`}
            >
              {part.title}
            </p>
            <p className="mt-1 text-[0.8rem] leading-snug text-muted-foreground">{part.body}</p>
          </div>
        ))}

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

        {/* On phones the labels become a list under the crystal. */}
        <ol
          ref={listRef}
          aria-hidden="true"
          className="crystal-list pointer-events-none absolute inset-x-4 bottom-6 grid grid-cols-2 gap-x-4 gap-y-2 text-xs"
          style={{ opacity: 0 }}
        >
          {CRYSTAL_PARTS.map((part, i) => (
            <li key={part.title} className={i === SHARD_LABELS ? "text-brass" : "text-primary"}>
              <span className="font-semibold">{part.title}</span>
            </li>
          ))}
        </ol>

        <div ref={copyRef} className="relative z-10 flex h-full flex-col">
          <div className="w-full">{header}</div>
          <div className="flex flex-1 items-end pb-[12vh] md:items-center md:pb-0">{children}</div>
        </div>

        <div
          ref={hintRef}
          aria-hidden="true"
          className="readout pointer-events-none absolute inset-x-0 bottom-5 text-center text-xs text-muted-foreground"
        >
          Scroll to open it up
        </div>
      </div>

      <div className="sr-only">
        <h2>What&apos;s inside NetraSense</h2>
        <ul>
          {CRYSTAL_PARTS.map((part) => (
            <li key={part.title}>
              {part.title}: {part.body}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** Reduced motion: the whole crystal, still, and the parts as a plain list. */
function StillHero({ header, children }: CrystalHeroProps) {
  const stateRef = useRef<CrystalState>({ focus: 0, glow: 0.4, explode: 0 });
  return (
    <section aria-label="Introduction" className="dark relative bg-[#05080d] text-foreground">
      <div className="relative min-h-[100svh] overflow-hidden">
        <Suspense fallback={null}>
          <CrystalScene className="absolute inset-0" stateRef={stateRef} labelCount={0} still />
        </Suspense>
        <div className="relative z-10 flex min-h-[100svh] flex-col">
          <div className="w-full">{header}</div>
          <div className="flex flex-1 items-end pb-[12vh] md:items-center md:pb-0">{children}</div>
        </div>
      </div>
      <div className="mx-auto max-w-6xl px-4 py-16 lg:px-8">
        <h2 className="display text-[clamp(1.6rem,3.5vw,2.5rem)]">What&apos;s inside NetraSense</h2>
        <ul className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {CRYSTAL_PARTS.map((part) => (
            <li key={part.title}>
              <p className="font-semibold text-primary">{part.title}</p>
              <p className="mt-1 text-sm text-muted-foreground">{part.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
