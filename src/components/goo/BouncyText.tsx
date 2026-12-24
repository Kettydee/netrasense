import type { PointerEvent } from "react";

/**
 * Text whose letters drop in on load and wobble like jelly when the pointer
 * touches them. Screen readers get the plain text; the letters are hidden.
 */
export function BouncyText({
  text,
  className = "",
  start = 0,
}: {
  text: string;
  className?: string;
  /** Index offset, so several lines can share one entrance wave. */
  start?: number;
}) {
  const wobble = (event: PointerEvent<HTMLSpanElement>) => {
    const letter = (event.target as HTMLElement).closest<HTMLElement>(".jelly-letter");
    if (!letter || letter.classList.contains("is-wobbling")) return;
    letter.classList.add("is-wobbling");
  };

  let index = start;
  return (
    <span className={className}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true" onPointerOver={wobble}>
        {text.split(" ").map((word, w) => (
          <span key={w} className="inline-block whitespace-nowrap">
            {Array.from(word).map((char, c) => (
              <span
                key={c}
                className="jelly-letter"
                style={{ ["--i" as string]: index++ }}
                onAnimationEnd={(event) => {
                  const letter = event.currentTarget;
                  // Once landed, the drop-in must not replay when a wobble ends.
                  if (event.animationName === "letter-drop") letter.classList.add("is-landed");
                  if (event.animationName === "jelly") letter.classList.remove("is-wobbling");
                }}
              >
                {char}
              </span>
            ))}
            {w < text.split(" ").length - 1 && <span className="inline-block w-[0.28em]" />}
          </span>
        ))}
      </span>
    </span>
  );
}
