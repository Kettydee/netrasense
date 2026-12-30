import { useEffect, useRef } from "react";
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { create as createQr } from "qrcode";
import { encodeCard } from "@/lib/nameCards";
import { createPersonFigure } from "@/components/three/personFigure";
import {
  ANALOG_PINS,
  BOARD,
  DIGITAL_PINS,
  MORSE_WORD,
  POWER_PINS,
  SENSOR_PINS,
  WIRING,
  findPin,
  headerPinX,
  isDigitalPin,
  morseTimeline,
} from "@/lib/deviceLayout";

/**
 * First Netra, with her phone in a bag on her chest: the phone camera is
 * NetraSense's main eye, and the view zooms in on it and through its lens as
 * the page scrolls. Inside is the NetraSense hardware as it really is (Arduino Uno, HC-SR04, piezo
 * buzzer, Dupont jumper wires, USB cable) in a glass shell, drawn in neon. It
 * sits closed beside the headline, pinging from the sensor's two "eyes", and
 * comes apart into a labelled exploded view as the page scrolls. Opened, it
 * also shows a Who's Here QR name card and, as a ghost, the planned Morse
 * vibration module.
 *
 * Units are millimetres / 25, so the Uno is 2.74 × 2.14 and header pins sit
 * 2.54 mm (0.1016) apart. Seen from above with the USB port on the left, the
 * digital header is the far edge (−z) and the power/analog header the near
 * edge (+z), as on the real board.
 */

export interface DeviceState {
  /** 0 = Netra whole beside the headline, 1 = head and shoulders, being introduced. */
  meet: number;
  /** 0 = all of Netra beside the headline, 1 = close on her phone. */
  zoom: number;
  /** 0 = looking at the phone, 1 = through its lens and in with the hardware. */
  reveal: number;
  /** 0 = beside the headline, 1 = centred for the exploded view. */
  focus: number;
  /** Brighter edges and pings just before it opens. */
  glow: number;
  /** 0 = closed, 1 = fully exploded. */
  explode: number;
}

const STATE_KEYS = ["meet", "zoom", "reveal", "focus", "glow", "explode"] as const;

export interface ScreenPoint {
  x: number;
  y: number;
}

/** The labelled parts, in the order the hero's labels list them. */
export const DEVICE_PART_IDS = [
  "sensor",
  "board",
  "buzzer",
  "wires",
  "usb",
  "qr",
  "morse",
] as const;
type PartId = (typeof DEVICE_PART_IDS)[number];

interface DeviceSceneProps {
  stateRef: { current: DeviceState };
  onFrame?: (points: ScreenPoint[], size: { width: number; height: number }) => void;
  still?: boolean;
  className?: string;
}

const CYAN = new THREE.Color(0x5ee7ff);
const BRASS = new THREE.Color(0xffb547);
const VOID = 0x05080d;

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// ── Printed textures ─────────────────────────────────────────────────────────

function canvasTexture(width: number, height: number, draw: (g: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext("2d")!;
  draw(g);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** A tiny repeatable random, so the copper traces look the same every visit. */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

/** Top of the Uno: copper traces, silkscreen pin labels, mounting holes. */
function unoTexture() {
  const W = 1024;
  const H = 800;
  const px = (x: number) => ((x + BOARD.width / 2) / BOARD.width) * W;
  const py = (z: number) => ((z + BOARD.depth / 2) / BOARD.depth) * H;
  return canvasTexture(W, H, (g) => {
    g.fillStyle = "#0b4352";
    g.fillRect(0, 0, W, H);

    // Copper traces under the solder mask.
    const rand = seeded(7);
    g.strokeStyle = "rgba(120, 210, 225, 0.16)";
    g.lineWidth = 3;
    for (let i = 0; i < 46; i++) {
      let x = rand() * W;
      let y = rand() * H;
      g.beginPath();
      g.moveTo(x, y);
      for (let k = 0; k < 3; k++) {
        if (rand() < 0.5) x += (rand() - 0.5) * 260;
        else y += (rand() - 0.5) * 220;
        g.lineTo(x, y);
      }
      g.stroke();
      g.fillStyle = "rgba(170, 230, 240, 0.25)";
      g.beginPath();
      g.arc(x, y, 5, 0, Math.PI * 2);
      g.fill();
    }

    // Mounting holes: plated rings around a dark hole.
    for (const [x, z] of BOARD.holes) {
      g.fillStyle = "#c9d3dc";
      g.beginPath();
      g.arc(px(x), py(z), 26, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "#02060a";
      g.beginPath();
      g.arc(px(x), py(z), 16, 0, Math.PI * 2);
      g.fill();
    }

    g.fillStyle = "#e6f3f5";
    g.strokeStyle = "#e6f3f5";
    g.lineWidth = 2;
    g.textBaseline = "middle";

    // Pin labels, turned on their side like the real silkscreen.
    const pinLabel = (text: string, x: number, z: number, alignTowardEdge: "far" | "near") => {
      g.save();
      g.translate(px(x), py(z));
      g.rotate(-Math.PI / 2);
      g.font = "600 17px ui-sans-serif, system-ui, sans-serif";
      g.textAlign = alignTowardEdge === "far" ? "left" : "right";
      g.fillText(text, 0, 0);
      g.restore();
    };
    DIGITAL_PINS.forEach((p) => pinLabel(p.label, headerPinX(p), BOARD.digitalZ + 0.11, "near"));
    POWER_PINS.forEach((p) => pinLabel(p.label, headerPinX(p), BOARD.powerZ - 0.11, "far"));
    ANALOG_PINS.forEach((p) => pinLabel(p.label, headerPinX(p), BOARD.powerZ - 0.11, "far"));

    // Outlines round each header.
    const outline = (pins: readonly { x: number }[], z: number) => {
      const first = pins[0]!.x - 0.06;
      const last = pins[pins.length - 1]!.x + 0.06;
      g.strokeRect(px(first), py(z - 0.07), px(last) - px(first), py(z + 0.07) - py(z - 0.07));
    };
    outline(DIGITAL_PINS.slice(0, 10), BOARD.digitalZ);
    outline(DIGITAL_PINS.slice(10), BOARD.digitalZ);
    outline(POWER_PINS, BOARD.powerZ);
    outline(ANALOG_PINS, BOARD.powerZ);

    g.textAlign = "center";
    g.font = "700 22px ui-sans-serif, system-ui, sans-serif";
    g.fillText("DIGITAL (PWM ~)", px(0.25), py(BOARD.digitalZ + 0.36));
    g.fillText("POWER", px(0), py(BOARD.powerZ - 0.3));
    g.fillText("ANALOG IN", px(0.8), py(BOARD.powerZ - 0.3));
    g.font = "800 64px ui-sans-serif, system-ui, sans-serif";
    g.fillText("UNO", px(-0.02), py(0.02));
    g.font = "600 16px ui-sans-serif, system-ui, sans-serif";
    g.fillText("ICSP", px(1.26), py(0.24));
    g.fillText("RESET", px(-1.05), py(-0.76));
    g.fillText("ON", px(1.05), py(-0.4));
    g.fillText("L", px(-0.08), py(-0.55));
    g.fillText("TX", px(-0.08), py(-0.42));
    g.fillText("RX", px(-0.08), py(-0.3));
  });
}

/** Front of the HC-SR04: model name, T/R marks and pin names. */
function sensorTexture() {
  const W = 576;
  const H = 256;
  const px = (x: number) => ((x + 0.9) / 1.8) * W;
  const py = (y: number) => ((0.4 - y) / 0.8) * H;
  return canvasTexture(W, H, (g) => {
    g.fillStyle = "#0d2d63";
    g.fillRect(0, 0, W, H);
    g.fillStyle = "#e9f1ff";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = "700 20px ui-sans-serif, system-ui, sans-serif";
    g.fillText("HC-SR04", px(0), py(0.06));
    g.font = "700 22px ui-sans-serif, system-ui, sans-serif";
    g.fillText("T", px(-0.84), py(0.3));
    g.fillText("R", px(0.84), py(0.3));
    g.font = "600 13px ui-sans-serif, system-ui, sans-serif";
    SENSOR_PINS.forEach((p) => g.fillText(p.label, px(p.x), py(-0.27)));
  });
}

function chipTexture() {
  return canvasTexture(512, 104, (g) => {
    g.fillStyle = "#14171d";
    g.fillRect(0, 0, 512, 104);
    g.fillStyle = "#0a0c10";
    g.beginPath();
    g.arc(0, 52, 18, -Math.PI / 2, Math.PI / 2);
    g.fill();
    g.fillStyle = "#9aa6b2";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = "600 30px ui-monospace, monospace";
    g.fillText("ATMEGA328P-PU", 256, 52);
  });
}

/** A real Who's Here card: scanning it with NetraSense reads "Dr Jose". */
function nameCardTexture() {
  const W = 440;
  const H = 540;
  const card = { id: "netrasense-demo", title: "Dr", name: "Jose", role: "your doctor" };
  const qr = createQr(encodeCard(card), { errorCorrectionLevel: "M" }).modules;
  return canvasTexture(W, H, (g) => {
    g.fillStyle = "#f4f7fb";
    g.fillRect(0, 0, W, H);
    const quiet = 2;
    const cell = Math.floor(360 / (qr.size + quiet * 2));
    const ox = (W - cell * qr.size) / 2;
    const oy = 40 + cell * quiet;
    g.fillStyle = "#0b1220";
    for (let r = 0; r < qr.size; r++) {
      for (let c = 0; c < qr.size; c++) {
        if (qr.data[r * qr.size + c]) g.fillRect(ox + c * cell, oy + r * cell, cell, cell);
      }
    }
    g.textAlign = "center";
    g.font = "800 40px ui-sans-serif, system-ui, sans-serif";
    g.fillText("Dr Jose", W / 2, 452);
    g.fillStyle = "#4b5565";
    g.font = "500 22px ui-sans-serif, system-ui, sans-serif";
    g.fillText("your doctor", W / 2, 494);
  });
}

// ── Scene ────────────────────────────────────────────────────────────────────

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

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: "high-performance",
      });
    } catch {
      // No WebGL on this device: leave the hero's text on its dark background
      // rather than letting the error take down the whole page.
      return;
    }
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
    const std = (color: number, roughness: number, metalness: number) =>
      track(new THREE.MeshStandardMaterial({ color, roughness, metalness }));
    const unoTop = track(unoTexture());
    const sensorFront = track(sensorTexture());
    const chipTop = track(chipTexture());
    const cardFront = track(nameCardTexture());
    const mat = {
      uno: std(0x0a4250, 0.55, 0.15),
      unoTop: track(
        new THREE.MeshStandardMaterial({
          map: unoTop,
          emissiveMap: unoTop,
          emissive: new THREE.Color(0x3a8a9a),
          emissiveIntensity: 0.35,
          roughness: 0.55,
          metalness: 0.1,
        }),
      ),
      sensorPcb: std(0x0c2a5e, 0.55, 0.15),
      sensorFront: track(
        new THREE.MeshStandardMaterial({
          map: sensorFront,
          emissiveMap: sensorFront,
          emissive: new THREE.Color(0x4a6aa8),
          emissiveIntensity: 0.3,
          roughness: 0.55,
          metalness: 0.1,
        }),
      ),
      chip: std(0x14171d, 0.6, 0.1),
      chipTop: track(
        new THREE.MeshStandardMaterial({
          map: chipTop,
          emissiveMap: chipTop,
          emissive: new THREE.Color(0x6a7684),
          emissiveIntensity: 0.4,
          roughness: 0.6,
        }),
      ),
      metal: std(0xa9b6c2, 0.28, 1),
      gold: std(0xd9b25c, 0.3, 1),
      black: std(0x0b0e14, 0.5, 0.2),
      housing: std(0x16191f, 0.6, 0.05),
      mesh: std(0x1b2430, 0.8, 0.4),
      cap: std(0x1a2a44, 0.4, 0.3),
      shell: track(
        new THREE.MeshPhysicalMaterial({
          color: 0x10233a,
          roughness: 0.08,
          metalness: 0,
          clearcoat: 1,
          transparent: true,
          opacity: 0.2,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      ),
      led: track(new THREE.MeshBasicMaterial({ color: BRASS.clone().multiplyScalar(2.2) })),
      tx: track(new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd36b) })),
      rx: track(new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd36b) })),
      cable: std(0x2c3a4a, 0.45, 0.3),
      card: track(
        new THREE.MeshStandardMaterial({ color: 0xaeb8c4, roughness: 0.7, transparent: true }),
      ),
      // Unlit and a little below white, so the card reads without blooming.
      cardFront: track(
        new THREE.MeshBasicMaterial({
          map: cardFront,
          color: new THREE.Color(0.72, 0.74, 0.78),
          transparent: true,
        }),
      ),
      ghost: track(
        new THREE.MeshBasicMaterial({
          color: CYAN.clone().multiplyScalar(0.35),
          transparent: true,
          opacity: 0.18,
          depthWrite: false,
        }),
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
    const edgeCard = track(
      new THREE.LineBasicMaterial({ color: CYAN.clone(), transparent: true, opacity: 0 }),
    );
    const edgeGhost = track(
      new THREE.LineDashedMaterial({
        color: CYAN.clone().multiplyScalar(1.6),
        dashSize: 0.07,
        gapSize: 0.05,
        transparent: true,
        opacity: 0,
      }),
    );

    /** A mesh with neon outline edges. */
    const part = (
      geometry: THREE.BufferGeometry,
      material: THREE.Material | THREE.Material[],
      edges: THREE.LineBasicMaterial | null = edgeSoft,
    ) => {
      track(geometry);
      const mesh = new THREE.Mesh(geometry, material);
      if (edges) {
        const lines = new THREE.LineSegments(track(new THREE.EdgesGeometry(geometry, 30)), edges);
        if (edges instanceof THREE.LineDashedMaterial) lines.computeLineDistances();
        mesh.add(lines);
      }
      return mesh;
    };
    const at = <T extends THREE.Object3D>(obj: T, x: number, y: number, z: number) => {
      obj.position.set(x, y, z);
      return obj;
    };
    /** Many copies of one small part (pins, legs, holes) in a single draw call. */
    const instances = (
      geometry: THREE.BufferGeometry,
      material: THREE.Material,
      spots: Array<[number, number, number]>,
    ) => {
      track(geometry);
      const mesh = new THREE.InstancedMesh(geometry, material, spots.length);
      const m = new THREE.Matrix4();
      spots.forEach(([x, y, z], i) => mesh.setMatrixAt(i, m.makeTranslation(x, y, z)));
      return mesh;
    };

    const device = new THREE.Group();
    scene.add(device);

    // ── Netra and her phone ──
    const person = createPersonFigure(track, scene.environment);
    scene.add(person.group, person.lights);
    const Y_AXIS = new THREE.Vector3(0, 1, 0);
    const phoneWorld = new THREE.Vector3();
    const phoneRest = new THREE.Vector3();
    const phoneTarget = new THREE.Vector3();

    // ── Arduino Uno ──
    const board = new THREE.Group();
    const top = BOARD.thickness / 2;
    board.add(
      part(
        new THREE.BoxGeometry(BOARD.width, BOARD.thickness, BOARD.depth),
        [mat.uno, mat.uno, mat.unoTop, mat.uno, mat.uno, mat.uno],
        edgeBright,
      ),
    );
    // Ports, on the left edge.
    board.add(
      at(part(new THREE.BoxGeometry(0.64, 0.44, 0.48), mat.metal), -1.2, top + 0.22, -0.55),
    ); // USB-B
    board.add(
      at(part(new THREE.BoxGeometry(0.56, 0.42, 0.36), mat.black), -1.22, top + 0.21, 0.62),
    ); // DC jack
    // Female headers, with a gold contact showing in every hole.
    const headerH = 0.32;
    const headers: Array<{ pins: readonly { x: number }[]; z: number }> = [
      { pins: DIGITAL_PINS.slice(0, 10), z: BOARD.digitalZ },
      { pins: DIGITAL_PINS.slice(10), z: BOARD.digitalZ },
      { pins: POWER_PINS, z: BOARD.powerZ },
      { pins: ANALOG_PINS, z: BOARD.powerZ },
    ];
    const holeSpots: Array<[number, number, number]> = [];
    for (const h of headers) {
      const first = h.pins[0]!.x;
      const last = h.pins[h.pins.length - 1]!.x;
      const length = last - first + BOARD.pitch;
      board.add(
        at(
          part(new THREE.BoxGeometry(length, headerH, 0.1), mat.black),
          (first + last) / 2,
          top + headerH / 2,
          h.z,
        ),
      );
      for (const p of h.pins) holeSpots.push([p.x, top + headerH + 0.002, h.z]);
    }
    board.add(instances(new THREE.BoxGeometry(0.045, 0.006, 0.045), mat.gold, holeSpots));

    // ATmega328P in its socket, 14 legs a side.
    const chip = BOARD.chip;
    board.add(
      at(
        part(new THREE.BoxGeometry(chip.length + 0.06, 0.05, 0.36), mat.black, null),
        chip.x,
        top + 0.025,
        chip.z,
      ),
    );
    board.add(
      at(
        part(new THREE.BoxGeometry(chip.length, 0.12, 0.28), [
          mat.chip,
          mat.chip,
          mat.chipTop,
          mat.chip,
          mat.chip,
          mat.chip,
        ]),
        chip.x,
        top + 0.11,
        chip.z,
      ),
    );
    const legSpots: Array<[number, number, number]> = [];
    for (let i = 0; i < 14; i++) {
      const x = chip.x - (13 * BOARD.pitch) / 2 + i * BOARD.pitch;
      legSpots.push([x, top + 0.09, chip.z - 0.165], [x, top + 0.09, chip.z + 0.165]);
    }
    board.add(instances(new THREE.BoxGeometry(0.04, 0.1, 0.05), mat.metal, legSpots));

    // Smaller parts, where they sit on a real Uno.
    board.add(
      at(
        part(new RoundedBoxGeometry(0.4, 0.13, 0.15, 2, 0.06), mat.metal),
        -0.42,
        top + 0.065,
        0.42,
      ),
    ); // 16 MHz crystal
    board.add(
      at(part(new THREE.BoxGeometry(0.2, 0.04, 0.2), mat.chip, null), -0.62, top + 0.02, -0.42),
    ); // USB chip
    board.add(
      at(part(new THREE.BoxGeometry(0.26, 0.07, 0.2), mat.black), -0.55, top + 0.035, 0.78),
    ); // regulator
    board.add(
      at(part(new THREE.BoxGeometry(0.26, 0.02, 0.08), mat.metal, null), -0.55, top + 0.01, 0.92),
    );
    for (const z of [0.2, 0.42]) {
      board.add(
        at(part(new THREE.CylinderGeometry(0.1, 0.1, 0.26, 24), mat.cap), -0.74, top + 0.13, z),
      ); // capacitors
      board.add(
        at(
          part(new THREE.CylinderGeometry(0.085, 0.085, 0.01, 24), mat.metal, null),
          -0.74,
          top + 0.265,
          z,
        ),
      );
    }
    board.add(
      at(part(new THREE.BoxGeometry(0.22, 0.08, 0.22), mat.black), -1.05, top + 0.04, -0.92),
    ); // reset button
    board.add(
      at(
        part(new THREE.CylinderGeometry(0.06, 0.06, 0.06, 20), mat.mesh, null),
        -1.05,
        top + 0.1,
        -0.92,
      ),
    );
    // ICSP: 2 × 3 gold pins on a black base.
    board.add(at(part(new THREE.BoxGeometry(0.22, 0.09, 0.32), mat.black), 1.26, top + 0.045, 0));
    const icsp: Array<[number, number, number]> = [];
    for (const x of [1.21, 1.31]) for (const z of [-0.1, 0, 0.1]) icsp.push([x, top + 0.2, z]);
    board.add(instances(new THREE.BoxGeometry(0.025, 0.22, 0.025), mat.gold, icsp));
    // LEDs: ON stays lit, TX/RX flicker as readings go out, L next to them.
    const powerLed = at(
      part(new THREE.BoxGeometry(0.08, 0.04, 0.05), mat.led, null),
      1.05,
      top + 0.02,
      -0.3,
    );
    const txLed = at(
      part(new THREE.BoxGeometry(0.07, 0.035, 0.045), mat.tx, null),
      -0.2,
      top + 0.02,
      -0.42,
    );
    const rxLed = at(
      part(new THREE.BoxGeometry(0.07, 0.035, 0.045), mat.rx, null),
      -0.2,
      top + 0.02,
      -0.3,
    );
    board.add(powerLed, txLed, rxLed);
    board.add(
      at(part(new THREE.BoxGeometry(0.07, 0.035, 0.045), mat.led, null), -0.2, top + 0.02, -0.55),
    );
    device.add(board);

    // ── HC-SR04, standing at the front edge, eyes facing forward ──
    const sensor = new THREE.Group();
    sensor.add(
      part(
        new THREE.BoxGeometry(1.8, 0.8, 0.06),
        [
          mat.sensorPcb,
          mat.sensorPcb,
          mat.sensorPcb,
          mat.sensorPcb,
          mat.sensorFront,
          mat.sensorPcb,
        ],
        edgeBright,
      ),
    );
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
    sensor.add(
      at(part(new RoundedBoxGeometry(0.3, 0.12, 0.08, 2, 0.04), mat.metal), 0, 0.27, 0.06),
    ); // crystal
    // Driver chips on the back.
    for (const x of [-0.45, 0, 0.45]) {
      sensor.add(at(part(new THREE.BoxGeometry(0.26, 0.18, 0.04), mat.chip, null), x, 0.05, -0.05));
    }
    // Four male pins pointing down, through a black spacer.
    sensor.add(at(part(new THREE.BoxGeometry(0.42, 0.08, 0.09), mat.black), 0, -0.44, 0));
    sensor.add(
      instances(
        new THREE.BoxGeometry(0.025, 0.24, 0.025),
        mat.gold,
        SENSOR_PINS.map((p) => [p.x, -0.52, 0] as [number, number, number]),
      ),
    );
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

    // ── Piezo buzzer on the board, with red and black flying leads ──
    const buzzer = new THREE.Group();
    buzzer.add(part(new THREE.CylinderGeometry(0.24, 0.24, 0.22, 36), mat.black, edgeBright));
    buzzer.add(
      at(part(new THREE.CylinderGeometry(0.05, 0.05, 0.02, 16), mat.mesh, null), 0, 0.12, 0),
    );
    buzzer.add(at(part(new THREE.BoxGeometry(0.1, 0.012, 0.03), mat.black, null), 0.12, 0.115, 0)); // "+" mark
    buzzer.position.set(0.7, top + 0.11, -0.38);
    device.add(buzzer);

    // ── Dupont jumper wires ──
    // Each plug is fixed to the part it is pushed onto, so it travels with that
    // part; the wire between two plugs is rebuilt to follow them apart.
    const PLUG = 0.56; // 14 mm housing
    const plugGeometry = track(new THREE.BoxGeometry(0.095, PLUG, 0.095));
    const plugEdges = track(new THREE.EdgesGeometry(plugGeometry));
    const plug = () => {
      const mesh = new THREE.Mesh(plugGeometry, mat.housing);
      mesh.add(new THREE.LineSegments(plugEdges, edgeSoft));
      return mesh;
    };
    interface Wire {
      mesh: THREE.Mesh;
      radius: number;
      /** Where the wire leaves each plug, and the direction it leaves in. */
      from: () => { point: THREE.Vector3; dir: THREE.Vector3 };
      to: () => { point: THREE.Vector3; dir: THREE.Vector3 };
      sway: number;
    }
    const wiresList: Wire[] = [];
    const wireGroup = new THREE.Group();
    device.add(wireGroup);
    const down = new THREE.Vector3(0, -1, 0);
    const upDir = new THREE.Vector3(0, 1, 0);
    const boardPlugTop = top + headerH + PLUG;

    /** A plug standing in a board header hole, wire leaving from its top. */
    const boardPlug = (x: number, z: number) => {
      board.add(at(plug(), x, top + headerH + PLUG / 2, z));
      return () => ({
        point: new THREE.Vector3(x, boardPlugTop, z).add(board.position),
        dir: upDir,
      });
    };
    const wireMaterial = (hex: number) =>
      track(
        new THREE.MeshStandardMaterial({
          // Kept under the bloom threshold so each wire stays a crisp colour.
          color: new THREE.Color(hex).multiplyScalar(0.5),
          emissive: new THREE.Color(hex).multiplyScalar(0.12),
          roughness: 0.6,
          metalness: 0.05,
        }),
      );

    WIRING.sensor.forEach((w, i) => {
      const pin = SENSOR_PINS.find((p) => p.id === w.from)!;
      sensor.add(at(plug(), pin.x, -0.44 - 0.04 - PLUG / 2, 0));
      const target = findPin(w.to)!;
      const onDigital = isDigitalPin(w.to);
      wiresList.push({
        mesh: new THREE.Mesh(undefined, wireMaterial(w.color)),
        radius: 0.03,
        from: () => ({
          point: new THREE.Vector3(pin.x, -0.48 - PLUG, 0).add(sensor.position),
          dir: down,
        }),
        to: boardPlug(headerPinX(target), onDigital ? BOARD.digitalZ : BOARD.powerZ),
        sway: (i - 1.5) * 0.12,
      });
    });
    WIRING.buzzer.forEach((w, i) => {
      const target = findPin(w.to)!;
      const side = new THREE.Vector3(-0.2, -0.04, i === 0 ? -0.08 : 0.08);
      wiresList.push({
        mesh: new THREE.Mesh(undefined, wireMaterial(w.color)),
        radius: 0.02,
        from: () => ({
          point: side.clone().add(buzzer.position),
          dir: new THREE.Vector3(-1, 0.3, 0).normalize(),
        }),
        to: boardPlug(headerPinX(target), BOARD.digitalZ),
        sway: i === 0 ? 0.05 : -0.05,
      });
    });
    for (const w of wiresList) wireGroup.add(w.mesh);
    // Where the "Jumper wires" label points: halfway along the TRIG wire.
    const wiresAnchor = new THREE.Object3D();
    device.add(wiresAnchor);

    let builtFor = -1;
    const rebuildWires = (explode: number) => {
      if (Math.abs(explode - builtFor) < 0.002) return;
      builtFor = explode;
      for (const w of wiresList) {
        const a = w.from();
        const b = w.to();
        const span = a.point.distanceTo(b.point);
        const reach = 0.25 + span * 0.32;
        const curve = new THREE.CubicBezierCurve3(
          a.point,
          a.point
            .clone()
            .addScaledVector(a.dir, reach)
            .add(new THREE.Vector3(w.sway, 0, 0)),
          b.point
            .clone()
            .addScaledVector(b.dir, reach)
            .add(new THREE.Vector3(w.sway, 0, 0)),
          b.point,
        );
        w.mesh.geometry.dispose();
        w.mesh.geometry = new THREE.TubeGeometry(curve, 36, w.radius, 6);
        if (w === wiresList[1]) wiresAnchor.position.copy(curve.getPoint(0.5));
      }
    };

    // ── USB cable: B plug in the Uno, A plug at the far end ──
    const usb = new THREE.Group();
    usb.add(
      at(
        part(new THREE.BoxGeometry(0.5, 0.36, 0.4), mat.cable, edgeBright),
        -1.75,
        top + 0.22,
        -0.55,
      ),
    );
    const cableCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-2.0, top + 0.22, -0.55),
      new THREE.Vector3(-2.6, 0.1, -0.7),
      new THREE.Vector3(-2.95, -0.5, -0.2),
      new THREE.Vector3(-2.75, -1.05, 0.55),
    ]);
    usb.add(part(new THREE.TubeGeometry(cableCurve, 40, 0.08, 10), mat.cable, null));
    const cableGlow = track(new THREE.BufferGeometry().setFromPoints(cableCurve.getPoints(40)));
    usb.add(new THREE.Line(cableGlow, edgeBright));
    const plugA = new THREE.Group();
    plugA.add(part(new THREE.BoxGeometry(0.34, 0.2, 0.5), mat.cable, edgeBright));
    plugA.add(at(part(new THREE.BoxGeometry(0.3, 0.12, 0.34), mat.metal), 0, 0, 0.4));
    plugA.position.set(-2.72, -1.1, 0.85);
    plugA.lookAt(new THREE.Vector3(-2.68, -1.15, 1.6));
    usb.add(plugA);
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

    // ── Who's Here QR name card (only shown opened) ──
    const qr = new THREE.Group();
    qr.add(part(new RoundedBoxGeometry(1.1, 1.35, 0.03, 2, 0.012), mat.card, edgeCard));
    const cardFace = new THREE.Mesh(track(new THREE.PlaneGeometry(1.06, 1.3)), mat.cardFront);
    cardFace.position.z = 0.017;
    qr.add(cardFace);
    qr.rotation.set(-0.35, 0.75, 0.06);
    qr.position.set(-2.2, 0.9, 0.2);
    qr.visible = false;
    device.add(qr);

    // ── Planned: Morse vibration module (a ghost, only shown opened) ──
    const morse = new THREE.Group();
    morse.add(part(new THREE.BoxGeometry(1.0, 0.05, 0.62), mat.ghost, edgeGhost));
    const motor = part(new THREE.CylinderGeometry(0.2, 0.2, 0.08, 32), mat.ghost, edgeGhost);
    motor.position.set(-0.22, 0.07, 0);
    morse.add(motor);
    morse.add(
      at(part(new THREE.BoxGeometry(0.26, 0.04, 0.2), mat.ghost, edgeGhost), 0.25, 0.045, 0.05),
    );
    // Dots and dashes for MORSE_WORD, lit in time as it taps the word out.
    const timeline = morseTimeline(MORSE_WORD);
    const glyphs: Array<{
      mesh: THREE.Mesh;
      material: THREE.MeshBasicMaterial;
      start: number;
      end: number;
    }> = [];
    const UNIT_W = 0.06;
    let cursor = 0;
    for (const s of timeline.symbols) {
      const w = s.kind === "dash" ? UNIT_W * 3 : UNIT_W;
      const material = track(
        new THREE.MeshBasicMaterial({ color: CYAN.clone(), transparent: true, opacity: 0 }),
      );
      const mesh = new THREE.Mesh(track(new THREE.BoxGeometry(w, 0.05, 0.05)), material);
      mesh.position.set(cursor + w / 2, 0.42, 0);
      cursor += w + (s.letterEnd ? UNIT_W * 2.2 : UNIT_W * 0.8);
      morse.add(mesh);
      glyphs.push({ mesh, material, start: s.start, end: s.end });
    }
    for (const g of glyphs) g.mesh.position.x -= cursor / 2;
    morse.rotation.set(0.15, 0.55, 0);
    morse.position.set(-2.0, -1.3, 0.9);
    morse.visible = false;
    device.add(morse);

    const rim = new THREE.DirectionalLight(0x9fefff, 0.7);
    rim.position.set(-3, 5, 4);
    scene.add(rim);
    const fill = new THREE.DirectionalLight(0xffffff, 0.35);
    fill.position.set(2, 3, 6);
    scene.add(fill);
    // A soft key from the front and a cyan rim behind, for the hardware too.
    const key = new THREE.DirectionalLight(0xfff1e0, 0.6);
    key.position.set(3, 4, 6);
    scene.add(key);
    const backRim = new THREE.DirectionalLight(0x5ee7ff, 1.4);
    backRim.position.set(-2, 3, -6);
    scene.add(backRim);
    const warm = new THREE.PointLight(BRASS, 0, 8, 1.4);
    warm.position.set(0, 0.4, 0);
    device.add(warm);

    // Where every part rests, and how far it travels when the device opens.
    const moves: Array<{ obj: THREE.Object3D; rest: THREE.Vector3; out: THREE.Vector3 }> = [
      { obj: shellTop, rest: shellTop.position.clone(), out: new THREE.Vector3(0, 1.95, -0.6) },
      { obj: shellBottom, rest: shellBottom.position.clone(), out: new THREE.Vector3(0, -1.25, 0) },
      { obj: sensor, rest: sensor.position.clone(), out: new THREE.Vector3(0.1, 1.0, 1.25) },
      { obj: buzzer, rest: buzzer.position.clone(), out: new THREE.Vector3(0.9, 1.15, -0.4) },
      // The cable sits off the Uno's left edge; open, it moves to the clear space on the right.
      { obj: usb, rest: usb.position.clone(), out: new THREE.Vector3(4.6, -0.5, 0.6) },
      { obj: board, rest: board.position.clone(), out: new THREE.Vector3(0, -0.1, 0) },
      { obj: qr, rest: qr.position.clone(), out: new THREE.Vector3(-1.7, 0.75, -0.6) },
      { obj: morse, rest: morse.position.clone(), out: new THREE.Vector3(-1.1, -0.15, 0.2) },
    ];
    const anchors: Record<PartId, THREE.Object3D> = {
      sensor,
      board,
      buzzer,
      wires: wiresAnchor,
      usb,
      qr,
      morse,
    };
    // Each label points at a spot on its part, measured from the part's own origin.
    const anchorOffsets: Record<PartId, THREE.Vector3> = {
      sensor: new THREE.Vector3(-0.9, 0.2, 0.3),
      board: new THREE.Vector3(1.2, 0, 0.6),
      buzzer: new THREE.Vector3(0.2, 0.1, 0),
      wires: new THREE.Vector3(0, 0, 0),
      usb: new THREE.Vector3(-2.85, -0.7, 0.1),
      qr: new THREE.Vector3(-0.3, 0.4, 0),
      morse: new THREE.Vector3(-0.3, 0, 0),
    };

    // ── Post-processing: bloom on anything brighter than 1 (edges, pings, LEDs) ──
    // Multisampled, so thin wires and stitches keep clean edges through the bloom.
    const composer = new EffectComposer(
      renderer,
      new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }),
    );
    composer.setPixelRatio(renderer.getPixelRatio());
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
    const aim = new THREE.Vector3();
    let eased: DeviceState | null = null;
    const points: ScreenPoint[] = DEVICE_PART_IDS.map(() => ({ x: 0, y: 0 }));
    let spin = -0.6;
    let tiltX = 0;
    let tiltY = 0;
    let last = performance.now();
    const VIEW_YAW = -0.62; // the three-quarter view the diagram settles on
    const txColor = new THREE.Color(0xffd36b);

    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      // Glide to where the scroll is, so a flick or a wheel click never jumps.
      const ease = still || !eased ? 1 : 1 - Math.exp(-dt * 9);
      eased ??= { ...stateRef.current };
      for (const k of STATE_KEYS) eased[k] += (stateRef.current[k] - eased[k]) * ease;
      const { meet, zoom, reveal, focus, glow, explode } = eased;
      const t = now / 1000;
      const portrait = width / height < 0.9;

      // Netra: whole beside the headline, introduced face to face, then the view closes on her phone,
      // then dives into its lens, which opens onto the hardware.
      const dive = smooth(0, 1, reveal);
      const settle = smooth(0, 0.55, dive); // she turns square to us as the dive starts
      const yaw0 = -0.55;
      const manYaw = (yaw0 + meet * 0.35 + zoom * 0.8 + tiltY * 0.3 * (1 - zoom)) * (1 - settle);
      const s0 = portrait ? 0.3 : 0.6;
      const sMeet = portrait ? 0.92 : 1.1;
      const s1 = portrait ? 2.8 : 4.1;
      const feet = portrait ? [0.8, -0.15] : [2.7, -2.5];

      person.update({
        dt: still ? 0 : dt,
        t,
        walk: still ? 0 : 1 - smooth(0.2, 0.9, meet),
        // On a phone the headline sits over her, so she stays dim until it scrolls away.
        opacity: dive > 0.995 ? 0 : portrait ? 0.3 + 0.7 * smooth(0.1, 0.8, meet) : 1,
        scan: smooth(0.45, 0.9, zoom) * (1 - smooth(0, 0.14, dive)),
        dive,
      });

      // Where the hardware sits; the lens is brought to the same spot.
      const restX = portrait ? 0 : 2.55;
      const restY = portrait ? 1.6 : -0.1;
      // The card and Morse module open to the left, so a narrow screen shifts right to fit them.
      const openShift = portrait ? focus * 0.22 : 0;
      device.position.set(restX * (1 - focus) + openShift, restY * (1 - focus) - focus * 0.25, 0);

      phoneRest
        .copy(person.phonePoint)
        .multiplyScalar(s0)
        .applyAxisAngle(Y_AXIS, yaw0)
        .add(tmp.set(feet[0]!, feet[1]!, 0));
      phoneTarget
        .copy(phoneRest)
        .lerp(tmp.set(portrait ? 0.1 : 1.5, portrait ? 0.15 : -0.45, 0), meet)
        .lerp(tmp.set(portrait ? -0.5 : 0.7, portrait ? 0.75 : 0.25, 0), zoom)
        .lerp(device.position, settle);
      // The dive multiplies her size by the same amount each step, which reads as
      // one steady push, and ends when the lens is wider than the screen.
      const halfHeight = camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const cover = Math.hypot(halfHeight * camera.aspect, halfHeight) + 0.6;
      const near = s0 * Math.pow(sMeet / s0, meet) * Math.pow(s1 / sMeet, zoom);
      const scale = near * Math.pow(cover / person.lensRadius / near, dive);
      aim.copy(person.phonePoint).lerp(person.lensPoint, settle);
      phoneWorld.copy(aim).multiplyScalar(scale).applyAxisAngle(Y_AXIS, manYaw);
      person.group.scale.setScalar(scale);
      person.group.rotation.set(tiltX * 0.3 * (1 - zoom), manYaw, 0);
      person.group.position.copy(phoneTarget).sub(phoneWorld);

      // The window through the lens, on screen.
      const lensRadius = person.lensRadius * scale;
      const opening = smooth(0.02, 0.2, dive);
      if (opening > 0) {
        person.group.updateMatrixWorld(true);
        tmp.copy(person.lensPoint).applyMatrix4(person.group.matrixWorld);
        // The hardware stays in the middle of the lens while the lens moves into place.
        if (dive < 0.995) device.position.set(tmp.x, tmp.y, 0);
        tmp.project(camera);
        const ratio = renderer.getPixelRatio();
        person.portal.set(
          (tmp.x * 0.5 + 0.5) * width * ratio,
          (tmp.y * 0.5 + 0.5) * height * ratio,
          ((lensRadius * opening) / halfHeight) * (height / 2) * ratio,
        );
      } else person.portal.set(0, 0, 0);

      // Seen through the lens, the hardware grows with it and then eases to its own size.
      device.visible = opening > 0;
      const full = (portrait ? 0.25 : 0.52) + focus * (portrait ? 0.02 : 0.04);
      const through = lensRadius * opening * 0.27;
      device.scale.setScalar(
        full * Math.pow(1 + Math.pow(full / Math.max(through, 1e-4), 3), -1 / 3),
      );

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
      rebuildWires(explode);

      const edge = 2.2 + glow * 1.6 + (still ? 0 : Math.sin(t * 2.2) * 0.2);
      edgeBright.color.copy(CYAN).multiplyScalar(edge);
      mat.shell.opacity = 0.2 + glow * 0.08 - explode * 0.08;
      warm.intensity = explode * 1.1;
      mat.led.color
        .copy(BRASS)
        .multiplyScalar(still ? 2 : 1.6 + Math.max(0, Math.sin(t * 6)) * 1.4);
      // TX flickers with each reading sent; RX blinks now and then.
      const txOn = !still && Math.sin(t * 37) > 0.2 && Math.sin(t * 3.1) > -0.3;
      const rxOn = !still && Math.sin(t * 23 + 1) > 0.85;
      mat.tx.color.copy(txColor).multiplyScalar(txOn ? 2.4 : 0.25);
      mat.rx.color.copy(txColor).multiplyScalar(rxOn ? 2.4 : 0.25);

      // Extras appear only once the device is mostly open.
      const appear = smooth(0.45, 0.9, explode);
      qr.visible = morse.visible = appear > 0.01;
      mat.card.opacity = mat.cardFront.opacity = appear;
      edgeCard.opacity = appear * 0.9;
      edgeCard.color.copy(CYAN).multiplyScalar(edge * 0.8);
      mat.ghost.opacity = appear * 0.18;
      edgeGhost.opacity = appear * 0.9;
      qr.scale.setScalar(0.6 + appear * 0.4);
      morse.scale.setScalar((0.6 + appear * 0.4) * 1.6);
      const beat = still ? -1 : (t * 1000) % timeline.length;
      let buzzing = false;
      for (const g of glyphs) {
        const on = beat >= g.start && beat < g.end;
        buzzing ||= on;
        g.material.color.copy(CYAN).multiplyScalar(on ? 2.6 : 0.5);
        g.material.opacity = appear * (on ? 1 : 0.45);
      }
      motor.position.y = 0.07 + (buzzing ? Math.sin(t * 90) * 0.008 : 0);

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
      for (const w of wiresList) w.mesh.geometry.dispose();
      person.dispose();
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
