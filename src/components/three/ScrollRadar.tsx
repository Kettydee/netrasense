import { useEffect, useRef } from "react";
import * as THREE from "three";

import { STORY_INTRO, smoothstep, storyDistanceCm, zoneFor } from "@/lib/scrollStory";
import type { ThreatLevel } from "@/lib/netrasense";

/**
 * The landing page's pinned scene, driven entirely by scroll progress.
 *
 * First the sensor draws its four range rings, outermost first. Then an
 * obstacle walks in from beyond the outer ring while a ping travels out to it
 * in cyan and returns in brass — sound goes out, something comes back. The
 * band the obstacle is standing in lights up in its zone colour.
 */

const WORLD_RADIUS = 10;
const toWorld = (cm: number) => (cm / 400) * WORLD_RADIUS;

const ZONE_RINGS: Array<{ cm: number; colour: number; level: ThreatLevel }> = [
  { cm: 400, colour: 0x10b981, level: "Normal" },
  { cm: 300, colour: 0xf59e0b, level: "Warning" },
  { cm: 100, colour: 0xf97316, level: "Alarming" },
  { cm: 50, colour: 0xef4444, level: "Collision" },
];

const ZONE_COLOUR: Record<ThreatLevel, number> = {
  Normal: 0x10b981,
  Warning: 0xf59e0b,
  Alarming: 0xf97316,
  Collision: 0xef4444,
};

const ECHO = 0x5ee7ff;
const BRASS = 0xe8b44c;
const PING_PERIOD_S = 1.5;

export function ScrollRadar({
  progressRef,
  className,
}: {
  progressRef: { current: number };
  className?: string | undefined;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: true,
        powerPreference: "low-power",
      });
    } catch {
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(host.clientWidth, host.clientHeight);
    renderer.domElement.style.display = "block";
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(44, host.clientWidth / host.clientHeight, 0.1, 120);

    const disposables: Array<{ dispose: () => void }> = [];
    const track = <T extends { dispose: () => void }>(item: T) => {
      disposables.push(item);
      return item;
    };
    const flat = (mesh: THREE.Object3D, y = 0) => {
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = y;
      scene.add(mesh);
      return mesh;
    };

    // ── Range rings that draw themselves, and the bands between them ──
    const rings: Array<{ geometry: THREE.RingGeometry; total: number }> = [];
    const bands: Array<{ material: THREE.MeshBasicMaterial; level: ThreatLevel }> = [];

    ZONE_RINGS.forEach(({ cm, colour, level }, index) => {
      const radius = toWorld(cm);
      const ringGeometry = track(new THREE.RingGeometry(radius - 0.05, radius, 160, 1, 0, Math.PI));
      const total = ringGeometry.index ? ringGeometry.index.count : 0;
      ringGeometry.setDrawRange(0, 0);
      const ringMaterial = track(
        new THREE.MeshBasicMaterial({
          color: colour,
          transparent: true,
          opacity: 0.9,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      flat(new THREE.Mesh(ringGeometry, ringMaterial), 0.01 + index * 0.002);
      rings.push({ geometry: ringGeometry, total });

      const inner = index === ZONE_RINGS.length - 1 ? 0 : toWorld(ZONE_RINGS[index + 1]!.cm);
      const bandGeometry = track(new THREE.RingGeometry(inner, radius, 160, 1, 0, Math.PI));
      const bandMaterial = track(
        new THREE.MeshBasicMaterial({
          color: colour,
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      flat(new THREE.Mesh(bandGeometry, bandMaterial), -0.01);
      bands.push({ material: bandMaterial, level });
    });

    // Faint bearing lines across the forward cone.
    const spokes: number[] = [];
    for (let i = 0; i <= 6; i++) {
      const angle = -Math.PI / 2 + (i / 6) * Math.PI;
      spokes.push(0, 0, 0, Math.sin(angle) * WORLD_RADIUS, 0, -Math.cos(angle) * WORLD_RADIUS);
    }
    const spokeGeometry = track(new THREE.BufferGeometry());
    spokeGeometry.setAttribute("position", new THREE.Float32BufferAttribute(spokes, 3));
    const spokeMaterial = track(
      new THREE.LineBasicMaterial({ color: ECHO, transparent: true, opacity: 0 }),
    );
    scene.add(new THREE.LineSegments(spokeGeometry, spokeMaterial));

    // ── The wearer ──
    const wearer = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.32, 24, 16)),
      track(new THREE.MeshBasicMaterial({ color: 0xffffff })),
    );
    wearer.position.y = 0.32;
    scene.add(wearer);
    const wearerRing = flat(
      new THREE.Mesh(
        track(new THREE.RingGeometry(0.48, 0.56, 48)),
        track(
          new THREE.MeshBasicMaterial({
            color: ECHO,
            transparent: true,
            opacity: 0.85,
            side: THREE.DoubleSide,
          }),
        ),
      ),
      0.02,
    );

    // ── The obstacle: a short wall walking in from the far edge ──
    const wallGeometry = track(new THREE.BoxGeometry(3.2, 1.5, 0.28));
    const wallMaterial = track(
      new THREE.MeshBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.28 }),
    );
    const wall = new THREE.Mesh(wallGeometry, wallMaterial);
    const edgeMaterial = track(new THREE.LineBasicMaterial({ color: 0x10b981 }));
    wall.add(new THREE.LineSegments(track(new THREE.EdgesGeometry(wallGeometry)), edgeMaterial));
    wall.position.y = 0.75;
    scene.add(wall);

    // ── The ping: out in cyan, back in brass ──
    const pingGeometry = track(new THREE.RingGeometry(0.94, 1, 64, 1, Math.PI / 2 - 0.42, 0.84));
    const pingMaterial = track(
      new THREE.MeshBasicMaterial({
        color: ECHO,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    const ping = flat(new THREE.Mesh(pingGeometry, pingMaterial), 0.05);

    // ── Sizing: on wide screens push the scene right of the copy ──
    const fit = () => {
      const width = host.clientWidth;
      const height = host.clientHeight;
      if (!width || !height) return;
      renderer.setSize(width, height);
      camera.aspect = width / height;
      // Wide screens: copy on the left, so push the scene right. Narrow
      // screens: copy along the bottom, so lift the scene into the top half.
      if (width >= 1024) camera.setViewOffset(width, height, -width * 0.2, 0, width, height);
      else camera.setViewOffset(width, height, 0, height * 0.3, width, height);
      camera.updateProjectionMatrix();
    };
    fit();
    const resizeObserver = new ResizeObserver(fit);
    resizeObserver.observe(host);

    let visible = true;
    const intersectionObserver = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? true;
    });
    intersectionObserver.observe(host);

    const overhead = new THREE.Vector3(0, 27, -4.6);
    const angled = new THREE.Vector3(0, 7.4, 6.2);
    const lookOverhead = new THREE.Vector3(0, 0, -4.7);
    const lookAngled = new THREE.Vector3(0, 0, -4.4);
    const look = new THREE.Vector3();

    const clock = new THREE.Clock();
    let frame = 0;

    const draw = () => {
      const progress = progressRef.current;
      const elapsed = clock.getElapsedTime();

      // Rings draw outermost first across the opening of the section.
      rings.forEach((ring, index) => {
        const start = 0.01 + index * 0.03;
        const fraction = smoothstep(start, start + 0.05, progress);
        const triangles = Math.floor((ring.total / 3) * fraction);
        ring.geometry.setDrawRange(0, triangles * 3);
      });
      spokeMaterial.opacity = 0.14 * smoothstep(0.1, STORY_INTRO, progress);

      // Camera swings from overhead to the wearer's shoulder.
      const swing = smoothstep(0, STORY_INTRO, progress);
      camera.position.lerpVectors(overhead, angled, swing);
      look.lerpVectors(lookOverhead, lookAngled, swing);
      camera.lookAt(look);

      // Obstacle approach.
      const distance = storyDistanceCm(progress);
      const level = zoneFor(distance);
      const approaching = smoothstep(STORY_INTRO - 0.01, STORY_INTRO + 0.03, progress);
      const wallZ = -toWorld(distance);
      wall.position.z = wallZ;
      wall.visible = approaching > 0.01;
      wallMaterial.opacity = 0.3 * approaching;
      wallMaterial.color.setHex(ZONE_COLOUR[level]);
      edgeMaterial.color.setHex(ZONE_COLOUR[level]);

      bands.forEach((band) => {
        const target = approaching > 0.5 && band.level === level ? 0.17 : 0.035;
        band.material.opacity += (target - band.material.opacity) * 0.12;
      });

      // Ping out to the wall, then the echo back.
      const range = Math.abs(wallZ);
      const phase = (elapsed % PING_PERIOD_S) / PING_PERIOD_S;
      const outbound = phase < 0.5;
      const travel = outbound ? phase / 0.5 : 1 - (phase - 0.5) / 0.5;
      ping.scale.setScalar(Math.max(travel * range, 0.05));
      pingMaterial.color.setHex(outbound ? ECHO : BRASS);
      pingMaterial.opacity = approaching * 0.85 * (0.35 + 0.65 * Math.sin(travel * Math.PI));

      wearerRing.scale.setScalar(1 + Math.sin(elapsed * 3) * 0.1);
      renderer.render(scene, camera);
    };

    draw();
    const loop = () => {
      frame = requestAnimationFrame(loop);
      if (!visible || document.hidden) return;
      draw();
    };
    frame = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      disposables.forEach((item) => item.dispose());
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [progressRef]);

  return <div ref={hostRef} aria-hidden="true" className={className} />;
}
