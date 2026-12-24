import { useEffect, useRef, type ReactNode } from "react";

/**
 * A soft blob panel with goo dripping off its bottom edge. The drips grow as
 * the panel scrolls up the screen and sway gently while it sits still.
 */

interface Drip {
  left: number; // % across the panel
  width: number; // px
  length: number; // px at full stretch
  sway: number; // seconds per sway
}

// Fixed layouts so the server and the browser render the same drips.
const LAYOUTS: Record<"a" | "b", Drip[]> = {
  a: [
    { left: 16, width: 40, length: 150, sway: 3.1 },
    { left: 25, width: 54, length: 70, sway: 2.6 },
    { left: 31, width: 46, length: 90, sway: 3.6 },
    { left: 47, width: 58, length: 140, sway: 2.9 },
    { left: 56, width: 44, length: 120, sway: 3.3 },
    { left: 71, width: 56, length: 80, sway: 2.7 },
    { left: 78, width: 62, length: 95, sway: 3.8 },
  ],
  b: [
    { left: 16, width: 52, length: 90, sway: 3.4 },
    { left: 26, width: 40, length: 130, sway: 2.8 },
    { left: 42, width: 60, length: 60, sway: 3.2 },
    { left: 63, width: 46, length: 150, sway: 2.5 },
    { left: 76, width: 54, length: 100, sway: 3.7 },
  ],
};

export function GooPanel({
  tone,
  layout = "a",
  className = "",
  children,
}: {
  tone: "cyan" | "brass";
  layout?: "a" | "b";
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const panel = ref.current;
    if (!panel) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      panel.style.setProperty("--drip", "1");
      return;
    }
    let frame = 0;
    const update = () => {
      frame = 0;
      const box = panel.getBoundingClientRect();
      const vh = window.innerHeight;
      // 0 when the panel's bottom edge enters the screen, 1 when it reaches 35% from the top.
      const progress = (vh - box.bottom) / (vh * 0.65);
      panel.style.setProperty("--drip", Math.min(1, Math.max(0, progress)).toFixed(3));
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

  return (
    <div ref={ref} className={`goo-panel goo-${tone} ${className}`}>
      <div className="goo-body">{children}</div>
      <div className="goo-drips" aria-hidden="true">
        {LAYOUTS[layout].map((drip, i) => (
          <span
            key={i}
            className="goo-drip"
            style={{
              left: `${drip.left}%`,
              ["--w" as string]: `${drip.width}px`,
              ["--len" as string]: `${drip.length}px`,
              ["--sway" as string]: `${drip.sway}s`,
            }}
          />
        ))}
      </div>
    </div>
  );
}
