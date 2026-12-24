import { Suspense, lazy } from "react";

import type { RadarTarget } from "./Radar3D";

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

const Radar3DImpl = lazy(() =>
  import("./Radar3D").then((module) => ({ default: module.Radar3D })),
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

export function RadarScene({
  targets,
  className,
  paused,
}: {
  targets: RadarTarget[];
  className?: string | undefined;
  paused?: boolean | undefined;
}) {
  return (
    <Suspense fallback={null}>
      <Radar3DImpl targets={targets} className={className} paused={paused} />
    </Suspense>
  );
}
