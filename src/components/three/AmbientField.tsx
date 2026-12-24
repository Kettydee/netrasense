import { useEffect, useRef } from "react";
import * as THREE from "three";

/**
 * A quiet 3D backdrop for the app pages: a perspective grid drifting towards
 * the viewer with a scatter of depth points over it. Deliberately cheap — it
 * sits behind real content and must never compete with camera detection.
 *
 * Pass `paused` while the camera is running to hand the GPU back to it.
 */

/** Light theme needs darker ink: cyan on white reads as nothing. */
const PALETTE = {
  dark: { echo: new THREE.Color("#5EE7FF"), brass: new THREE.Color("#E8B44C"), opacity: 0.38 },
  light: { echo: new THREE.Color("#1E6F8C"), brass: new THREE.Color("#8A5E12"), opacity: 0.3 },
};

const isDarkTheme = () => document.documentElement.classList.contains("dark");

/** PointsMaterial draws square sprites, so give it a soft round mask. */
function makeDotTexture(): THREE.Texture {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.35, "rgba(255,255,255,0.75)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

const GRID_DEPTH = 120;
const GRID_HALF_WIDTH = 60;
const LINE_SPACING = 6;

export function AmbientField({
  className,
  paused = false,
}: {
  className?: string | undefined;
  paused?: boolean | undefined;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: false,
        powerPreference: "low-power",
      });
    } catch {
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.setSize(host.clientWidth, host.clientHeight);
    renderer.domElement.style.display = "block";
    host.appendChild(renderer.domElement);

    let palette = isDarkTheme() ? PALETTE.dark : PALETTE.light;
    const ECHO = palette.echo;
    const BRASS = palette.brass;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(60, host.clientWidth / host.clientHeight, 0.1, 220);
    camera.position.set(0, 7, 24);
    camera.lookAt(0, 0, -30);

    // ── Perspective grid, faded by depth ───────────────────────────
    const vertices: number[] = [];
    const colours: number[] = [];

    const pushLine = (ax: number, az: number, bx: number, bz: number) => {
      const fade = (z: number) => Math.max(0, 1 - Math.abs(z + 40) / 90) * 0.5;
      vertices.push(ax, 0, az, bx, 0, bz);
      const a = fade(az);
      const b = fade(bz);
      colours.push(ECHO.r * a, ECHO.g * a, ECHO.b * a, ECHO.r * b, ECHO.g * b, ECHO.b * b);
    };

    for (let z = -GRID_DEPTH; z <= 10; z += LINE_SPACING) {
      pushLine(-GRID_HALF_WIDTH, z, GRID_HALF_WIDTH, z);
    }
    for (let x = -GRID_HALF_WIDTH; x <= GRID_HALF_WIDTH; x += LINE_SPACING) {
      pushLine(x, -GRID_DEPTH, x, 10);
    }

    const gridGeometry = new THREE.BufferGeometry();
    gridGeometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
    gridGeometry.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
    const gridMaterial = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: palette.opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const grid = new THREE.LineSegments(gridGeometry, gridMaterial);
    grid.position.y = -6;
    scene.add(grid);

    // ── Sparse depth points ────────────────────────────────────────
    const count = 420;
    const pointPositions = new Float32Array(count * 3);
    const pointColours = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pointPositions[i * 3] = (Math.random() - 0.5) * 110;
      pointPositions[i * 3 + 1] = Math.random() * 26 - 4;
      pointPositions[i * 3 + 2] = -GRID_DEPTH + Math.random() * (GRID_DEPTH + 14);
      const tint = Math.random() > 0.82 ? BRASS : ECHO;
      pointColours[i * 3] = tint.r;
      pointColours[i * 3 + 1] = tint.g;
      pointColours[i * 3 + 2] = tint.b;
    }
    const pointGeometry = new THREE.BufferGeometry();
    pointGeometry.setAttribute("position", new THREE.Float32BufferAttribute(pointPositions, 3));
    pointGeometry.setAttribute("color", new THREE.Float32BufferAttribute(pointColours, 3));
    const dotTexture = makeDotTexture();
    const pointMaterial = new THREE.PointsMaterial({
      size: 0.85,
      sizeAttenuation: true,
      vertexColors: true,
      map: dotTexture,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const motes = new THREE.Points(pointGeometry, pointMaterial);
    scene.add(motes);

    const themeObserver = new MutationObserver(() => {
      const next = isDarkTheme() ? PALETTE.dark : PALETTE.light;
      if (next === palette) return;
      palette = next;
      gridMaterial.opacity = palette.opacity;

      const gridColours = gridGeometry.getAttribute("color") as THREE.BufferAttribute;
      for (let i = 0; i < gridColours.count; i++) {
        const scale = gridColours.getX(i) / (ECHO.r || 1);
        gridColours.setXYZ(
          i,
          palette.echo.r * scale,
          palette.echo.g * scale,
          palette.echo.b * scale,
        );
      }
      gridColours.needsUpdate = true;

      const dotColours = pointGeometry.getAttribute("color") as THREE.BufferAttribute;
      for (let i = 0; i < dotColours.count; i++) {
        const warm = dotColours.getZ(i) < dotColours.getX(i);
        const tint = warm ? palette.brass : palette.echo;
        dotColours.setXYZ(i, tint.r, tint.g, tint.b);
      }
      dotColours.needsUpdate = true;
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });

    const onResize = () => {
      if (!host.clientWidth || !host.clientHeight) return;
      camera.aspect = host.clientWidth / host.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(host.clientWidth, host.clientHeight);
    };
    const resizeObserver = new ResizeObserver(onResize);
    resizeObserver.observe(host);

    const clock = new THREE.Clock();
    let frame = 0;
    let wasPaused = false;

    const draw = (elapsed: number) => {
      // Drift the grid forward and wrap, so the motion never ends or jumps.
      grid.position.z = (elapsed * 1.6) % LINE_SPACING;
      motes.rotation.y = elapsed * 0.012;
      renderer.render(scene, camera);
    };

    if (reduceMotion) {
      draw(0);
    } else {
      const loop = () => {
        frame = requestAnimationFrame(loop);
        if (document.hidden) return;
        if (pausedRef.current) {
          // Leave the last frame on screen rather than clearing to black.
          wasPaused = true;
          return;
        }
        if (wasPaused) wasPaused = false;
        draw(clock.getElapsedTime());
      };
      frame = requestAnimationFrame(loop);
    }

    return () => {
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      themeObserver.disconnect();
      gridGeometry.dispose();
      gridMaterial.dispose();
      pointGeometry.dispose();
      pointMaterial.dispose();
      dotTexture.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return <div ref={hostRef} aria-hidden="true" className={className} />;
}
