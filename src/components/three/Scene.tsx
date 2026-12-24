import { Suspense, lazy } from "react";

/**
 * Lazy wrappers for the WebGL scenes. three.js is a large dependency, so it is
 * fetched only after the page itself is interactive and never on the server.
 * Until it arrives — or on a device without WebGL — the CSS gradient behind
 * each scene is what visitors see, so nothing looks broken.
 */

const SonarFieldImpl = lazy(() =>
  import("./SonarField").then((module) => ({ default: module.SonarField })),
);

const AmbientFieldImpl = lazy(() =>
  import("./AmbientField").then((module) => ({ default: module.AmbientField })),
);

export function SonarScene({ className }: { className?: string | undefined }) {
  return (
    <Suspense fallback={null}>
      <SonarFieldImpl className={className} />
    </Suspense>
  );
}

export function AmbientScene({
  className,
  paused,
}: {
  className?: string | undefined;
  paused?: boolean | undefined;
}) {
  return (
    <Suspense fallback={null}>
      <AmbientFieldImpl className={className} paused={paused} />
    </Suspense>
  );
}
