import { useEffect, useRef } from "react";
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { buildShards } from "./crystalGeometry";

export interface CrystalState {
  /** 0 = beside the headline, 1 = centred for the exploded view. */
  focus: number;
  /** Crack brightness boost before it breaks. */
  glow: number;
  /** 0 = whole, 1 = fully exploded. */
  explode: number;
}

export interface ScreenPoint {
  x: number;
  y: number;
}

interface CrystalSceneProps {
  stateRef: { current: CrystalState };
  /** How many shard anchors to report (the brass core is always reported last). */
  labelCount: number;
  /** Called every frame with the on-screen position of each labelled part. */
  onFrame?: (points: ScreenPoint[], size: { width: number; height: number }) => void;
  still?: boolean;
  className?: string;
}

const CYAN = new THREE.Color(0x5ee7ff);
const BRASS = new THREE.Color(0xffb547);
const VOID = 0x05080d;
const SPREAD = 1.05;

/** Pick the shards whose directions point towards evenly spaced screen slots. */
function pickLabelShards(dirs: THREE.Vector3[], count: number): number[] {
  const slots = [
    [-1, 0.75],
    [1, 0.75],
    [-1, -0.15],
    [1, -0.15],
    [-0.4, -1],
    [0.6, -1],
  ].slice(0, count);
  const used = new Set<number>();
  return slots.map(([sx, sy]) => {
    let best = -1;
    let bestScore = -Infinity;
    dirs.forEach((d, i) => {
      if (used.has(i)) return;
      const len = Math.hypot(sx!, sy!);
      const score = (d.x * sx! + d.y * sy!) / len - Math.abs(d.z) * 0.35;
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    });
    used.add(best);
    return best;
  });
}

export default function CrystalScene({
  stateRef,
  labelCount,
  onFrame,
  still = false,
  className,
}: CrystalSceneProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const onFrameRef = useRef(onFrame);
  onFrameRef.current = onFrame;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    host.appendChild(renderer.domElement);
    renderer.domElement.style.display = "block";

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(VOID);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    scene.environment = pmrem.fromScene(room, 0.04).texture;
    room.dispose?.();

    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
    camera.position.set(0, 0, 8.5);

    // Stars, drifting very slowly.
    const starCount = 700;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      starPositions[i * 3] = (Math.random() - 0.5) * 30;
      starPositions[i * 3 + 1] = (Math.random() - 0.5) * 18;
      starPositions[i * 3 + 2] = -4 - Math.random() * 14;
    }
    const starGeometry = new THREE.BufferGeometry();
    starGeometry.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
    const starMaterial = new THREE.PointsMaterial({
      color: 0x9fdcff,
      size: 0.035,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    const stars = new THREE.Points(starGeometry, starMaterial);
    scene.add(stars);

    // The crystal.
    const crystal = new THREE.Group();
    scene.add(crystal);

    const outerMaterial = new THREE.MeshPhysicalMaterial({
      color: 0x07101f,
      metalness: 0.55,
      roughness: 0.32,
      clearcoat: 0.25,
      clearcoatRoughness: 0.3,
      iridescence: 0.5,
      iridescenceIOR: 1.35,
      envMapIntensity: 0.22,
      emissive: 0x04212c,
      emissiveIntensity: 0.7,
      flatShading: true,
    });
    const cutMaterial = new THREE.MeshBasicMaterial({
      color: BRASS.clone(),
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.2,
    });
    const crackMaterial = new THREE.LineBasicMaterial({ color: CYAN.clone(), transparent: true });
    const facetMaterial = new THREE.LineBasicMaterial({
      color: CYAN.clone().multiplyScalar(0.35),
      transparent: true,
      opacity: 0.5,
    });

    const shards = buildShards(9, 11);
    const spin = shards.map((_, i) => ({
      axis: new THREE.Vector3(Math.sin(i * 1.7), Math.cos(i * 2.3), Math.sin(i * 0.9)).normalize(),
      angle: (i % 2 ? 1 : -1) * (0.35 + (i % 3) * 0.18),
      reach: 0.85 + (i % 3) * 0.17,
    }));
    const meshes = shards.map((shard) => {
      const mesh = new THREE.Mesh(shard.geometry, [outerMaterial, cutMaterial]);
      mesh.position.copy(shard.pivot);
      const crackGeometry = new THREE.BufferGeometry();
      crackGeometry.setAttribute("position", new THREE.BufferAttribute(shard.cracks, 3));
      mesh.add(new THREE.LineSegments(crackGeometry, crackMaterial));
      const facetGeometry = new THREE.BufferGeometry();
      facetGeometry.setAttribute("position", new THREE.BufferAttribute(shard.facets, 3));
      mesh.add(new THREE.LineSegments(facetGeometry, facetMaterial));
      crystal.add(mesh);
      return mesh;
    });

    // The warm core, revealed when the shards part.
    const coreMaterial = new THREE.MeshBasicMaterial({ color: BRASS.clone() });
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.26, 0), coreMaterial);
    crystal.add(core);
    const coreLight = new THREE.PointLight(BRASS, 0, 6, 1.5);
    crystal.add(coreLight);

    const rim = new THREE.DirectionalLight(0x7fe9ff, 0.9);
    rim.position.set(-3, 4, 2);
    scene.add(rim);

    const labelShards = pickLabelShards(
      shards.map((s) => s.dir),
      labelCount,
    );

    // Bloom makes anything brighter than ~1 glow: the cracks and the core.
    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.85, 0.5, 1.0);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());

    let width = 1;
    let height = 1;
    const resize = () => {
      width = Math.max(1, host.clientWidth);
      height = Math.max(1, host.clientHeight);
      renderer.setSize(width, height, false);
      renderer.domElement.style.width = "100%";
      renderer.domElement.style.height = "100%";
      composer.setSize(width, height);
      bloom.resolution.set(width / 2, height / 2);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    resize();
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(host);

    // Pointer tilt.
    const pointer = { x: 0, y: 0 };
    const onPointer = (event: PointerEvent) => {
      pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
      pointer.y = (event.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener("pointermove", onPointer, { passive: true });

    const tmp = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const points: ScreenPoint[] = Array.from({ length: labelCount + 1 }, () => ({ x: 0, y: 0 }));
    let yaw = 0.4;
    let tiltX = 0;
    let tiltY = 0;
    let last = performance.now();

    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const { focus, glow, explode } = stateRef.current;
      const t = now / 1000;
      const portrait = width / height < 0.9;

      // Position: beside the headline, then centred.
      const restX = portrait ? 0 : 2.35;
      const restY = portrait ? 1.74 : 0;
      // Settle slightly low when open, leaving room for the heading above.
      crystal.position.set(restX * (1 - focus), restY * (1 - focus) - focus * 0.22, 0);
      const scale = (portrait ? 0.27 : 0.78) + focus * (portrait ? 0.21 : 0.04);
      crystal.scale.setScalar(scale);

      if (!still) {
        yaw += dt * (0.22 - explode * 0.12);
        tiltX += (pointer.y * 0.25 - tiltX) * 0.05;
        tiltY += (pointer.x * 0.35 - tiltY) * 0.05;
        stars.rotation.y = t * 0.004;
      }
      crystal.rotation.set(0.18 + tiltX, yaw + tiltY, -0.08);

      const pulse = still ? 0 : Math.sin(t * 2.2) * 0.25;
      const crackBoost = 3.4 + glow * 1.4 + pulse - explode * 1.6;
      crackMaterial.color.copy(CYAN).multiplyScalar(Math.max(0.8, crackBoost));
      cutMaterial.opacity = 0.22 + explode * 0.33;
      cutMaterial.color.copy(BRASS).multiplyScalar(0.5 + glow * 0.25);

      const eased = explode;
      meshes.forEach((mesh, i) => {
        const shard = shards[i]!;
        const s = spin[i]!;
        mesh.position.copy(shard.pivot).addScaledVector(shard.dir, eased * SPREAD * s.reach);
        quat.setFromAxisAngle(s.axis, eased * s.angle);
        mesh.quaternion.copy(quat);
      });

      core.scale.setScalar(0.5 + explode * 0.6 + (still ? 0 : Math.sin(t * 3) * 0.04 * explode));
      core.rotation.set(t * 0.4, t * 0.6, 0);
      coreMaterial.color.copy(BRASS).multiplyScalar(0.8 + explode * 0.7);
      coreLight.intensity = explode * 2.5;

      composer.render();

      // Report where the labelled parts are on screen.
      if (onFrameRef.current) {
        labelShards.forEach((index, i) => {
          const mesh = meshes[index]!;
          mesh.getWorldPosition(tmp).project(camera);
          points[i]!.x = (tmp.x * 0.5 + 0.5) * width;
          points[i]!.y = (-tmp.y * 0.5 + 0.5) * height;
        });
        core.getWorldPosition(tmp).project(camera);
        points[labelCount]!.x = (tmp.x * 0.5 + 0.5) * width;
        points[labelCount]!.y = (-tmp.y * 0.5 + 0.5) * height;
        onFrameRef.current(points, { width, height });
      }
    };

    let frame = 0;
    let visible = true;
    const loop = (now: number) => {
      draw(now);
      frame = visible ? requestAnimationFrame(loop) : 0;
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = Boolean(entry?.isIntersecting);
      if (visible && !frame) {
        last = performance.now();
        frame = requestAnimationFrame(loop);
      }
    });
    observer.observe(host);
    frame = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      resizeObserver.disconnect();
      window.removeEventListener("pointermove", onPointer);
      shards.forEach((s) => s.geometry.dispose());
      meshes.forEach((m) =>
        m.children.forEach((c) => (c as THREE.LineSegments).geometry.dispose()),
      );
      core.geometry.dispose();
      [
        outerMaterial,
        cutMaterial,
        crackMaterial,
        facetMaterial,
        coreMaterial,
        starMaterial,
      ].forEach((m) => m.dispose());
      starGeometry.dispose();
      scene.environment?.dispose();
      pmrem.dispose();
      composer.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [labelCount, still, stateRef]);

  return <div ref={hostRef} className={className} aria-hidden="true" />;
}
