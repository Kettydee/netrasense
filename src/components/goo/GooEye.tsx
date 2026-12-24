import { useEffect, useRef, useState } from "react";

/**
 * A soft, wobbling eye ("netra") that watches the pointer, blinks now and
 * then, and squishes when clicked. Decorative only: hidden from screen readers.
 */

// Three outlines for the white of the eye; SMIL morphs between them, which
// works in Firefox as well as Chrome (CSS `d` animation does not).
const SHAPES = [
  "M120 22C176 20 220 62 222 118C224 176 178 220 120 220C62 222 18 178 20 120C22 64 64 24 120 22Z",
  "M122 18C182 24 218 66 218 122C216 178 172 222 116 218C58 214 22 172 24 116C26 60 66 14 122 18Z",
  "M118 24C172 16 224 58 220 116C216 172 182 216 124 222C66 228 20 182 18 124C16 66 62 30 118 24Z",
];
const MAX_LOOK = 38;

export function GooEye({ className = "" }: { className?: string }) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const irisRef = useRef<SVGGElement | null>(null);
  const [blinking, setBlinking] = useState(false);
  const [squishing, setSquishing] = useState(false);
  const [still, setStill] = useState(false);

  useEffect(() => {
    setStill(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);

  // Follow the pointer, eased so the eye drifts rather than snaps.
  useEffect(() => {
    if (still) return;
    const target = { x: 0, y: 0 };
    const current = { x: 0, y: 0 };
    let frame = 0;
    let lastMove = performance.now();

    const onMove = (event: PointerEvent) => {
      const svg = svgRef.current;
      if (!svg) return;
      const box = svg.getBoundingClientRect();
      const dx = event.clientX - (box.left + box.width / 2);
      const dy = event.clientY - (box.top + box.height / 2);
      const distance = Math.hypot(dx, dy) || 1;
      const reach = Math.min(1, distance / 260) * MAX_LOOK;
      target.x = (dx / distance) * reach;
      target.y = (dy / distance) * reach;
      lastMove = performance.now();
    };

    const tick = (now: number) => {
      // No pointer for a while: glance around on its own.
      if (now - lastMove > 3500) {
        const t = now / 1000;
        target.x = Math.sin(t * 0.7) * MAX_LOOK * 0.7;
        target.y = Math.sin(t * 1.1 + 1) * MAX_LOOK * 0.35;
      }
      current.x += (target.x - current.x) * 0.12;
      current.y += (target.y - current.y) * 0.12;
      irisRef.current?.setAttribute(
        "transform",
        `translate(${current.x.toFixed(2)} ${current.y.toFixed(2)})`,
      );
      frame = requestAnimationFrame(tick);
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    frame = requestAnimationFrame(tick);
    return () => {
      window.removeEventListener("pointermove", onMove);
      cancelAnimationFrame(frame);
    };
  }, [still]);

  // Blink at uneven intervals, sometimes twice.
  useEffect(() => {
    if (still) return;
    let timer = 0;
    const blink = (times: number) => {
      setBlinking(true);
      timer = window.setTimeout(() => {
        setBlinking(false);
        timer = window.setTimeout(
          () => (times > 1 ? blink(times - 1) : schedule()),
          times > 1 ? 120 : 0,
        );
      }, 140);
    };
    const schedule = () => {
      timer = window.setTimeout(
        () => blink(Math.random() < 0.25 ? 2 : 1),
        2200 + Math.random() * 3800,
      );
    };
    schedule();
    return () => window.clearTimeout(timer);
  }, [still]);

  return (
    <svg
      ref={svgRef}
      viewBox="0 0 240 240"
      aria-hidden="true"
      focusable="false"
      className={`goo-eye ${squishing ? "is-squished" : ""} ${className}`}
      onPointerDown={() => {
        if (still) return;
        // Restart the squish even if it is already running.
        setSquishing(false);
        requestAnimationFrame(() => setSquishing(true));
      }}
      onAnimationEnd={(event) => event.animationName === "eye-squish" && setSquishing(false)}
    >
      <g className={`goo-eye-ball ${blinking ? "is-blinking" : ""}`}>
        <path className="goo-eye-white" d={SHAPES[0]}>
          {!still && (
            <animate
              attributeName="d"
              dur="5.5s"
              repeatCount="indefinite"
              values={[...SHAPES, SHAPES[0]].join(";")}
              calcMode="spline"
              keySplines="0.45 0 0.55 1;0.45 0 0.55 1;0.45 0 0.55 1"
            />
          )}
        </path>
        <g ref={irisRef}>
          <circle className="goo-eye-iris" cx="120" cy="120" r="50" />
          <circle className="goo-eye-ring" cx="120" cy="120" r="34" />
          <circle className="goo-eye-pupil" cx="120" cy="120" r="24" />
          <circle className="goo-eye-glint" cx="134" cy="104" r="8" />
        </g>
      </g>
    </svg>
  );
}
