import { useEffect, useRef } from "react";
import * as THREE from "three";

import type { ThreatLevel } from "@/lib/netrasense";

/**
 * Live proximity radar. The wearer sits at the near edge looking forward, and
 * each detection is placed by its bearing and measured distance inside arcs
 * drawn at the same boundaries `classifyDistance` uses.
 *
 * Only the forward half is drawn, because that is all the sensor and camera
 * cover. A full circle would imply the wearer is watched from behind.
 */

export interface RadarTarget {
  id: string;
  label: string;
  distanceCm: number;
  direction: "left" | "center" | "right";
  threat: ThreatLevel;
  /**
   * False when the camera supplied the bearing but nothing measured the range.
   * Those markers are drawn hollow and sit at a nominal radius, so an estimate
   * is never mistaken for a measurement.
   */
  ranged: boolean;
}

const SWEEP_WIDTH = Math.PI / 5;
const MAX_CM = 400;
const WORLD_RADIUS = 10;
const cmToWorld = (cm: number) => (Math.min(Math.max(cm, 0), MAX_CM) / MAX_CM) * WORLD_RADIUS;

/** Forward is -Z. The sensor cone is roughly 70 degrees wide. */
const BEARING: Record<RadarTarget["direction"], number> = {
  left: -Math.PI / 5,
  center: 0,
  right: Math.PI / 5,
};

const THREAT_COLOUR: Record<ThreatLevel, number> = {
  Normal: 0x10b981,
  Warning: 0xf59e0b,
  Alarming: 0xf97316,
  Collision: 0xef4444,
};

/** Ring boundaries, outermost first, matching the threat zones. */
const ZONES: Array<{ cm: number; colour: number }> = [
  { cm: 400, colour: 0x10b981 },
  { cm: 300, colour: 0xf59e0b },
  { cm: 100, colour: 0xf97316 },
  { cm: 50, colour: 0xef4444 },
];

interface MarkerHandle {
  group: THREE.Group;
  orb: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  beam: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>;
  halo: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
}

export function Radar3D({
  targets,
  className,
  paused = false,
}: {
  targets: RadarTarget[];
  className?: string | undefined;
  paused?: boolean | undefined;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const targetsRef = useRef(targets);
  targetsRef.current = targets;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  // Let the running scene take new detections without being rebuilt.
  const syncRef = useRef<(() => void) | null>(null);
  const redrawRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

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
    renderer.setSize(host.clientWidth, host.clientHeight || 360);
    renderer.domElement.style.display = "block";
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      42,
      host.clientWidth / (host.clientHeight || 360),
      0.1,
      100,
    );
    camera.position.set(0, 7.2, 5.9);
    camera.lookAt(0, 0, -3.9);

    const disposables: Array<{ dispose: () => void }> = [];
    const track = <T extends { dispose: () => void }>(item: T) => {
      disposables.push(item);
      return item;
    };

    // ── Zone rings, outermost first so the near ones draw on top ──
    ZONES.forEach(({ cm, colour }, index) => {
      const radius = cmToWorld(cm);
      const ringGeometry = track(
        new THREE.RingGeometry(radius - 0.035, radius, 128, 1, 0, Math.PI),
      );
      const ringMaterial = track(
        new THREE.MeshBasicMaterial({
          color: colour,
          transparent: true,
          opacity: 0.55,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      const ring = new THREE.Mesh(ringGeometry, ringMaterial);
      ring.rotation.x = -Math.PI / 2;
      ring.renderOrder = index;
      scene.add(ring);

      // A faint wash inside each boundary so the zones read as bands.
      const innerRadius = index === ZONES.length - 1 ? 0 : cmToWorld(ZONES[index + 1]!.cm);
      const bandGeometry = track(new THREE.RingGeometry(innerRadius, radius, 128, 1, 0, Math.PI));
      const bandMaterial = track(
        new THREE.MeshBasicMaterial({
          color: colour,
          transparent: true,
          opacity: 0.05,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      const band = new THREE.Mesh(bandGeometry, bandMaterial);
      band.rotation.x = -Math.PI / 2;
      band.position.y = -0.01;
      scene.add(band);
    });

    // ── Radial spokes every 30 degrees ──
    const spokePoints: number[] = [];
    for (let i = 0; i <= 6; i++) {
      const angle = -Math.PI / 2 + (i / 6) * Math.PI;
      spokePoints.push(0, 0, 0, Math.sin(angle) * WORLD_RADIUS, 0, -Math.cos(angle) * WORLD_RADIUS);
    }
    const spokeGeometry = track(new THREE.BufferGeometry());
    spokeGeometry.setAttribute("position", new THREE.Float32BufferAttribute(spokePoints, 3));
    const spokeMaterial = track(
      new THREE.LineBasicMaterial({ color: 0x5ee7ff, transparent: true, opacity: 0.12 }),
    );
    scene.add(new THREE.LineSegments(spokeGeometry, spokeMaterial));

    // ── Rotating sweep ──
    const sweepGeometry = track(new THREE.CircleGeometry(WORLD_RADIUS, 48, 0, SWEEP_WIDTH));
    const sweepMaterial = track(
      new THREE.MeshBasicMaterial({
        color: 0x5ee7ff,
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    const sweep = new THREE.Mesh(sweepGeometry, sweepMaterial);
    sweep.rotation.x = -Math.PI / 2;
    sweep.position.y = 0.02;
    scene.add(sweep);

    // ── The wearer at the origin ──
    const selfGeometry = track(new THREE.SphereGeometry(0.3, 24, 16));
    const selfMaterial = track(new THREE.MeshBasicMaterial({ color: 0xffffff }));
    const self = new THREE.Mesh(selfGeometry, selfMaterial);
    self.position.y = 0.3;
    scene.add(self);

    const selfRingGeometry = track(new THREE.RingGeometry(0.45, 0.52, 48));
    const selfRingMaterial = track(
      new THREE.MeshBasicMaterial({
        color: 0x5ee7ff,
        transparent: true,
        opacity: 0.8,
        side: THREE.DoubleSide,
      }),
    );
    const selfRing = new THREE.Mesh(selfRingGeometry, selfRingMaterial);
    selfRing.rotation.x = -Math.PI / 2;
    scene.add(selfRing);

    // ── Marker pool, reused as detections come and go ──
    const markerGroup = new THREE.Group();
    scene.add(markerGroup);

    const orbGeometry = track(new THREE.SphereGeometry(0.26, 20, 14));
    const beamGeometry = track(new THREE.CylinderGeometry(0.045, 0.045, 1, 8));
    const haloGeometry = track(new THREE.RingGeometry(0.42, 0.5, 32));
    const markers: MarkerHandle[] = [];

    const acquireMarker = (index: number): MarkerHandle => {
      const existing = markers[index];
      if (existing) return existing;

      const group = new THREE.Group();
      const orb = new THREE.Mesh(
        orbGeometry,
        track(new THREE.MeshBasicMaterial({ transparent: true })),
      );
      orb.position.y = 0.75;
      const beam = new THREE.Mesh(
        beamGeometry,
        track(
          new THREE.MeshBasicMaterial({
            transparent: true,
            opacity: 0.45,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          }),
        ),
      );
      beam.position.y = 0.375;
      beam.scale.y = 0.75;
      const halo = new THREE.Mesh(
        haloGeometry,
        track(
          new THREE.MeshBasicMaterial({
            transparent: true,
            opacity: 0.7,
            side: THREE.DoubleSide,
            depthWrite: false,
          }),
        ),
      );
      halo.rotation.x = -Math.PI / 2;
      halo.position.y = 0.015;

      group.add(orb, beam, halo);
      markerGroup.add(group);
      const handle: MarkerHandle = { group, orb, beam, halo };
      markers[index] = handle;
      return handle;
    };

    const syncMarkers = () => {
      const list = targetsRef.current.slice(0, 12);
      list.forEach((item, index) => {
        const marker = acquireMarker(index);
        const radius = Math.max(cmToWorld(item.distanceCm), 0.9);
        const angle = BEARING[item.direction];
        marker.group.position.set(Math.sin(angle) * radius, 0, -Math.cos(angle) * radius);
        marker.group.visible = true;

        // Without a range there is no threat classification to show, so an
        // unranged contact stays neutral rather than borrowing a zone colour.
        const colour = item.ranged ? THREAT_COLOUR[item.threat] : 0x5ee7ff;
        marker.orb.material.color.setHex(colour);
        marker.beam.material.color.setHex(colour);
        marker.halo.material.color.setHex(colour);

        // Bearing-only contacts read as faint; measured ones are solid.
        marker.orb.material.opacity = item.ranged ? 1 : 0.35;
        marker.beam.visible = item.ranged;
        marker.halo.material.opacity = item.ranged ? 0.7 : 0.25;
      });
      for (let i = list.length; i < markers.length; i++) {
        markers[i]!.group.visible = false;
      }
    };
    syncMarkers();
    syncRef.current = syncMarkers;

    // ── Interaction: a small parallax tilt, never a full orbit ──
    const pointer = { x: 0, y: 0 };
    const eased = { x: 0, y: 0 };
    const onPointerMove = (event: PointerEvent) => {
      const bounds = host.getBoundingClientRect();
      pointer.x = ((event.clientX - bounds.left) / bounds.width - 0.5) * 2;
      pointer.y = ((event.clientY - bounds.top) / bounds.height - 0.5) * 2;
    };
    if (!reduceMotion) host.addEventListener("pointermove", onPointerMove, { passive: true });

    const onResize = () => {
      const width = host.clientWidth;
      const height = host.clientHeight || 360;
      if (!width || !height) return;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
    };
    const resizeObserver = new ResizeObserver(onResize);
    resizeObserver.observe(host);

    const clock = new THREE.Clock();
    let frame = 0;

    const draw = (elapsed: number) => {
      // Scan left and right across the forward cone, the way the wearer turns.
      sweep.rotation.z = Math.PI / 2 - SWEEP_WIDTH / 2 + Math.sin(elapsed * 0.7) * 1.15;

      const pulse = 1 + Math.sin(elapsed * 3.2) * 0.12;
      selfRing.scale.setScalar(pulse);
      markers.forEach((marker, index) => {
        if (!marker.group.visible) return;
        const offset = index * 0.7;
        marker.halo.scale.setScalar(1 + Math.sin(elapsed * 2.6 + offset) * 0.18);
        marker.orb.position.y = 0.75 + Math.sin(elapsed * 1.8 + offset) * 0.05;
      });

      eased.x += (pointer.x - eased.x) * 0.05;
      eased.y += (pointer.y - eased.y) * 0.05;
      camera.position.x = eased.x * 1.8;
      camera.position.y = 7.2 - eased.y * 1.1;
      camera.lookAt(0, 0, -3.9);

      renderer.render(scene, camera);
    };

    // Always paint once, so a paused or still radar still shows its rings
    // rather than an empty canvas.
    draw(0);
    redrawRef.current = () => draw(reduceMotion ? 0 : clock.getElapsedTime());

    if (!reduceMotion) {
      const loop = () => {
        frame = requestAnimationFrame(loop);
        if (document.hidden || pausedRef.current) return;
        draw(clock.getElapsedTime());
      };
      frame = requestAnimationFrame(loop);
    }

    return () => {
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      host.removeEventListener("pointermove", onPointerMove);
      syncRef.current = null;
      redrawRef.current = null;
      disposables.forEach((item) => item.dispose());
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  useEffect(() => {
    syncRef.current?.();
    redrawRef.current?.();
  }, [targets]);

  return <div ref={hostRef} aria-hidden="true" className={className} />;
}
