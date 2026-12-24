import { useEffect, useRef } from "react";
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

/**
 * The NetraSense hardware as it really is (Arduino Uno, HC-SR04, piezo
 * buzzer, jumper wires, USB cable) in a glass shell, drawn in neon. It sits
 * closed beside the headline, pinging from the sensor's two "eyes", and comes
 * apart into a labelled exploded view as the page scrolls.
 *
 * Units are roughly millimetres / 25, so the Uno is 2.74 × 2.14.
 */

export interface DeviceState {
  /** 0 = beside the headline, 1 = centred for the exploded view. */
  focus: number;
  /** Brighter edges and pings just before it opens. */
  glow: number;
  /** 0 = closed, 1 = fully exploded. */
  explode: number;
}

export interface ScreenPoint {
  x: number;
  y: number;
}

/** The labelled parts, in the order the hero's labels list them. */
export const DEVICE_PART_IDS = ["sensor", "board", "buzzer", "wires", "usb"] as const;

interface DeviceSceneProps {
  stateRef: { current: DeviceState };
  onFrame?: (points: ScreenPoint[], size: { width: number; height: number }) => void;
  still?: boolean;
  className?: string;
}

const CYAN = new THREE.Color(0x5ee7ff);
const BRASS = new THREE.Color(0xffb547);
const VOID = 0x05080d;

export default function DeviceScene({
  stateRef,
  onFrame,
  still = false,
  className,
}: DeviceSceneProps) {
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
    host.appendChild(renderer.domElement);
    renderer.domElement.style.display = "block";

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(VOID);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    scene.environment = pmrem.fromScene(room, 0.04).texture;

    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
    camera.position.set(0, 0, 9);

    const disposables: Array<{ dispose: () => void }> = [];
    const track = <T extends { dispose: () => void }>(item: T): T => {
      disposables.push(item);
      return item;
    };

    // ── Stars ──
    const starPositions = new Float32Array(700 * 3);
    for (let i = 0; i < 700; i++) {
      starPositions[i * 3] = (Math.random() - 0.5) * 30;
      starPositions[i * 3 + 1] = (Math.random() - 0.5) * 18;
      starPositions[i * 3 + 2] = -4 - Math.random() * 14;
    }
    const starGeometry = track(new THREE.BufferGeometry());
    starGeometry.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
    const stars = new THREE.Points(
      starGeometry,
      track(
        new THREE.PointsMaterial({ color: 0x9fdcff, size: 0.035, transparent: true, opacity: 0.5 }),
      ),
    );
    scene.add(stars);

    // ── Materials ──
    const mat = {
      uno: track(
        new THREE.MeshStandardMaterial({ color: 0x0a4250, roughness: 0.55, metalness: 0.15 }),
      ),
      sensorPcb: track(
        new THREE.MeshStandardMaterial({ color: 0x0c2a5e, roughness: 0.55, metalness: 0.15 }),
      ),
      metal: track(
        new THREE.MeshStandardMaterial({ color: 0xa9b6c2, roughness: 0.28, metalness: 1 }),
      ),
      black: track(
        new THREE.MeshStandardMaterial({ color: 0x0b0e14, roughness: 0.5, metalness: 0.2 }),
      ),
      mesh: track(
        new THREE.MeshStandardMaterial({ color: 0x1b2430, roughness: 0.8, metalness: 0.4 }),
      ),
      shell: track(
        new THREE.MeshPhysicalMaterial({
          color: 0x10233a,
          roughness: 0.08,
          metalness: 0,
          clearcoat: 1,
          transparent: true,
          opacity: 0.22,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      ),
      led: track(new THREE.MeshBasicMaterial({ color: BRASS.clone().multiplyScalar(2.2) })),
      wireA: track(new THREE.MeshBasicMaterial({ color: CYAN.clone().multiplyScalar(1.4) })),
      wireB: track(new THREE.MeshBasicMaterial({ color: BRASS.clone().multiplyScalar(1.3) })),
      wireC: track(new THREE.MeshBasicMaterial({ color: new THREE.Color(0xe8eef4) })),
      wireD: track(new THREE.MeshBasicMaterial({ color: new THREE.Color(0x3a4656) })),
      cable: track(
        new THREE.MeshStandardMaterial({ color: 0x2c3a4a, roughness: 0.45, metalness: 0.3 }),
      ),
    };
    const edgeBright = track(
      new THREE.LineBasicMaterial({ color: CYAN.clone(), transparent: true }),
    );
    const edgeSoft = track(
      new THREE.LineBasicMaterial({
        color: CYAN.clone().multiplyScalar(0.55),
        transparent: true,
        opacity: 0.7,
      }),
    );

    /** A box (or any geometry) with neon outline edges. */
    const part = (
      geometry: THREE.BufferGeometry,
      material: THREE.Material,
      edges: THREE.LineBasicMaterial | null = edgeSoft,
    ) => {
      track(geometry);
      const mesh = new THREE.Mesh(geometry, material);
      if (edges) {
        const lines = new THREE.LineSegments(track(new THREE.EdgesGeometry(geometry, 30)), edges);
        mesh.add(lines);
      }
      return mesh;
    };
    const at = <T extends THREE.Object3D>(obj: T, x: number, y: number, z: number) => {
      obj.position.set(x, y, z);
      return obj;
    };

    const device = new THREE.Group();
    scene.add(device);

    // ── Arduino Uno ──
    const board = new THREE.Group();
    board.add(part(new THREE.BoxGeometry(2.74, 0.065, 2.14), mat.uno, edgeBright));
    board.add(at(part(new THREE.BoxGeometry(0.64, 0.44, 0.48), mat.metal), -1.2, 0.25, 0.55)); // USB-B
    board.add(at(part(new THREE.BoxGeometry(0.56, 0.42, 0.36), mat.black), -1.22, 0.24, -0.62)); // DC jack
    board.add(at(part(new THREE.BoxGeometry(1.4, 0.16, 0.3), mat.black), 0.35, 0.11, -0.1)); // ATmega328P
    board.add(at(part(new THREE.BoxGeometry(1.95, 0.32, 0.1), mat.black), 0.3, 0.19, 0.98)); // digital header
    board.add(at(part(new THREE.BoxGeometry(1.45, 0.32, 0.1), mat.black), 0.45, 0.19, -0.98)); // power/analog header
    board.add(at(part(new THREE.BoxGeometry(0.22, 0.1, 0.14), mat.metal), -0.45, 0.08, 0.2)); // 16 MHz quartz crystal
    board.add(at(part(new THREE.BoxGeometry(0.2, 0.12, 0.2), mat.black), -0.95, 0.09, -0.15)); // reset button
    const powerLed = at(
      part(new THREE.BoxGeometry(0.08, 0.04, 0.05), mat.led, null),
      0.9,
      0.06,
      0.45,
    );
    board.add(powerLed);
    device.add(board);

    // ── HC-SR04, standing at the front edge, eyes facing forward ──
    const sensor = new THREE.Group();
    sensor.add(part(new THREE.BoxGeometry(1.8, 0.8, 0.06), mat.sensorPcb, edgeBright));
    const eyes: THREE.Object3D[] = [];
    for (const x of [-0.52, 0.52]) {
      const can = part(new THREE.CylinderGeometry(0.33, 0.33, 0.48, 40), mat.metal);
      can.rotation.x = Math.PI / 2;
      can.position.set(x, 0, 0.27);
      sensor.add(can);
      const grille = part(new THREE.CircleGeometry(0.29, 40), mat.mesh, null);
      grille.position.set(x, 0, 0.515);
      sensor.add(grille);
      const ring = new THREE.LineSegments(
        track(new THREE.EdgesGeometry(track(new THREE.RingGeometry(0.3, 0.33, 40)))),
        edgeBright,
      );
      ring.position.set(x, 0, 0.52);
      sensor.add(ring);
      const eye = new THREE.Object3D();
      eye.position.set(x, 0, 0.53);
      sensor.add(eye);
      eyes.push(eye);
    }
    sensor.add(at(part(new THREE.BoxGeometry(0.28, 0.12, 0.08), mat.metal), 0, 0.27, 0.06)); // quartz crystal
    sensor.add(at(part(new THREE.BoxGeometry(0.5, 0.1, 0.1), mat.black), 0, -0.36, -0.06)); // 4-pin header
    sensor.position.set(0.15, 0.62, 1.22);
    device.add(sensor);

    // Sonar pings leaving each eye.
    const pingGeometry = track(new THREE.RingGeometry(0.3, 0.34, 48));
    const pings = eyes.flatMap((eye) =>
      [0, 1, 2].map((n) => {
        const material = track(
          new THREE.MeshBasicMaterial({
            color: CYAN.clone().multiplyScalar(2),
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide,
          }),
        );
        const ring = new THREE.Mesh(pingGeometry, material);
        eye.add(ring);
        return { ring, material, offset: n / 3 };
      }),
    );

    // ── Piezo buzzer on the board ──
    const buzzer = new THREE.Group();
    buzzer.add(part(new THREE.CylinderGeometry(0.24, 0.24, 0.22, 36), mat.black, edgeBright));
    buzzer.add(
      at(part(new THREE.CylinderGeometry(0.05, 0.05, 0.02, 16), mat.mesh, null), 0, 0.12, 0),
    );
    buzzer.position.set(0.95, 0.2, -0.45);
    device.add(buzzer);

    // ── Jumper wires: sensor pins down to the board headers ──
    const wires = new THREE.Group();
    const wireMats = [mat.wireB, mat.wireA, mat.wireC, mat.wireD]; // VCC, TRIG, ECHO, GND
    wireMats.forEach((material, i) => {
      const x = 0.15 - 0.18 + i * 0.12;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(x, 0.26, 1.16),
        new THREE.Vector3(x, 0.5, 1.4),
        new THREE.Vector3(x - 0.2 + i * 0.25, 0.75, 1.15),
        new THREE.Vector3(-0.3 + i * 0.32, 0.36, 0.98),
      ]);
      wires.add(part(new THREE.TubeGeometry(curve, 24, 0.045, 8), material, null));
    });
    device.add(wires);

    // ── USB cable from the USB-B port ──
    const usb = new THREE.Group();
    usb.add(
      at(part(new THREE.BoxGeometry(0.5, 0.36, 0.4), mat.cable, edgeBright), -1.75, 0.25, 0.55),
    );
    const cableCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-2.0, 0.25, 0.55),
      new THREE.Vector3(-2.6, 0.1, 0.4),
      new THREE.Vector3(-2.9, -0.5, -0.3),
      new THREE.Vector3(-2.7, -1.1, -1.2),
    ]);
    usb.add(part(new THREE.TubeGeometry(cableCurve, 40, 0.08, 10), mat.cable, null));
    // A neon line along the cable so it reads against the dark.
    const cableGlow = track(new THREE.BufferGeometry().setFromPoints(cableCurve.getPoints(40)));
    usb.add(new THREE.Line(cableGlow, edgeBright));
    device.add(usb);

    // ── Glass shell, split at the seam ──
    const shellTop = part(new RoundedBoxGeometry(3.4, 0.95, 3.25, 4, 0.3), mat.shell, edgeBright);
    shellTop.position.set(0, 0.6, 0.25);
    const shellBottom = part(
      new RoundedBoxGeometry(3.4, 0.55, 3.25, 4, 0.3),
      mat.shell,
      edgeBright,
    );
    shellBottom.position.set(0, -0.15, 0.25);
    device.add(shellTop, shellBottom);

    const rim = new THREE.DirectionalLight(0x9fefff, 1.2);
    rim.position.set(-3, 5, 4);
    scene.add(rim);
    const warm = new THREE.PointLight(BRASS, 0, 8, 1.4);
    warm.position.set(0, 0.4, 0);
    device.add(warm);

    // Where every part rests, and how far it travels when the device opens.
    const moves: Array<{ obj: THREE.Object3D; rest: THREE.Vector3; out: THREE.Vector3 }> = [
      { obj: shellTop, rest: shellTop.position.clone(), out: new THREE.Vector3(0, 1.7, 0) },
      { obj: shellBottom, rest: shellBottom.position.clone(), out: new THREE.Vector3(0, -1.45, 0) },
      { obj: sensor, rest: sensor.position.clone(), out: new THREE.Vector3(0.2, 0.75, 1.5) },
      { obj: buzzer, rest: buzzer.position.clone(), out: new THREE.Vector3(0.9, 1.15, -0.4) },
      { obj: wires, rest: wires.position.clone(), out: new THREE.Vector3(0.35, 1.05, 0.2) },
      // The cable sits off the Uno's left edge; open, it moves to the clear space on the right.
      { obj: usb, rest: usb.position.clone(), out: new THREE.Vector3(4.6, -0.5, 0.1) },
      { obj: board, rest: board.position.clone(), out: new THREE.Vector3(0, -0.1, 0) },
    ];
    const anchors: Record<(typeof DEVICE_PART_IDS)[number], THREE.Object3D> = {
      sensor,
      board,
      buzzer,
      wires,
      usb,
    };
    // Each label points at a spot on its part, measured from the part's own origin.
    const anchorOffsets: Record<(typeof DEVICE_PART_IDS)[number], THREE.Vector3> = {
      sensor: new THREE.Vector3(-0.9, 0.2, 0.3),
      board: new THREE.Vector3(1.2, 0, -0.6),
      buzzer: new THREE.Vector3(0.2, 0.1, 0),
      wires: new THREE.Vector3(0.1, 0.6, 1.2),
      usb: new THREE.Vector3(-2.75, -0.7, -0.75),
    };

    // ── Post-processing: bloom on anything brighter than 1 (edges, pings, LED) ──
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

    const pointer = { x: 0, y: 0 };
    const onPointer = (event: PointerEvent) => {
      pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
      pointer.y = (event.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener("pointermove", onPointer, { passive: true });

    const tmp = new THREE.Vector3();
    const points: ScreenPoint[] = DEVICE_PART_IDS.map(() => ({ x: 0, y: 0 }));
    let spin = -0.6;
    let tiltX = 0;
    let tiltY = 0;
    let last = performance.now();
    const VIEW_YAW = -0.62; // the three-quarter view the diagram settles on

    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const { focus, glow, explode } = stateRef.current;
      const t = now / 1000;
      const portrait = width / height < 0.9;

      const restX = portrait ? 0 : 2.55;
      const restY = portrait ? 1.6 : -0.1;
      device.position.set(restX * (1 - focus), restY * (1 - focus) - focus * 0.25, 0);
      device.scale.setScalar((portrait ? 0.25 : 0.52) + focus * (portrait ? 0.04 : -0.02));

      if (!still) {
        spin += dt * 0.35 * (1 - focus);
        tiltX += (pointer.y * 0.2 - tiltX) * 0.05;
        tiltY += (pointer.x * 0.3 - tiltY) * 0.05;
        stars.rotation.y = t * 0.004;
      }
      // Spin freely beside the headline, settle into a fixed view for the diagram.
      const yaw = spin * (1 - focus) + VIEW_YAW * focus + tiltY * (1 - explode * 0.6);
      device.rotation.set(0.42 + tiltX * (1 - explode * 0.6), yaw, 0);

      for (const m of moves) m.obj.position.copy(m.rest).addScaledVector(m.out, explode);

      const edge = 2.2 + glow * 1.6 + (still ? 0 : Math.sin(t * 2.2) * 0.2);
      edgeBright.color.copy(CYAN).multiplyScalar(edge);
      mat.shell.opacity = 0.22 + glow * 0.08 - explode * 0.08;
      warm.intensity = explode * 3;
      mat.led.color
        .copy(BRASS)
        .multiplyScalar(still ? 2 : 1.6 + Math.max(0, Math.sin(t * 6)) * 1.4);

      // Pings: rings that grow and fade in front of each eye, faster as it charges.
      const speed = 0.7 + glow * 0.6;
      for (const p of pings) {
        const phase = still ? 0.35 : (t * speed + p.offset) % 1;
        p.ring.scale.setScalar(1 + phase * 2.2);
        p.ring.position.z = phase * 1.2;
        // Quieter once the device is open, so the pings don't cover the labels.
        p.material.opacity = (1 - phase) * (0.7 + glow * 0.3) * (1 - explode * 0.85);
      }

      composer.render();

      if (onFrameRef.current) {
        DEVICE_PART_IDS.forEach((id, i) => {
          // The part's current spot plus a point on it, in device space, then onto the screen.
          tmp.copy(anchors[id].position).add(anchorOffsets[id]);
          device.localToWorld(tmp);
          tmp.project(camera);
          points[i]!.x = (tmp.x * 0.5 + 0.5) * width;
          points[i]!.y = (-tmp.y * 0.5 + 0.5) * height;
        });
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
      disposables.forEach((d) => d.dispose());
      scene.environment?.dispose();
      pmrem.dispose();
      composer.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [still, stateRef]);

  return <div ref={hostRef} className={className} aria-hidden="true" />;
}
