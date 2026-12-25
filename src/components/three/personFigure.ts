import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

/**
 * A soft clay-and-felt style girl: brown bob with bangs, dot eyes and rosy
 * cheeks, a long neck, an oversized mustard ribbed sweater, denim dungarees
 * and brown loafers. Her phone rides in the dungarees' bib pocket, camera
 * peeking out: it is NetraSense's main eye, so a detection cone sweeps
 * forward from its lens.
 *
 * Built from simple shapes (no model file). Local units: feet at y = 0, about
 * 7 units tall, facing +z.
 */

const CYAN = new THREE.Color(0x5ee7ff);

// ── Textures: knit ribs, denim twill, hair strands ──

function canvasTexture(
  size: number,
  draw: (g: CanvasRenderingContext2D, s: number) => void,
  repeat: [number, number],
  srgb = false,
) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  draw(canvas.getContext("2d")!, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(...repeat);
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Vertical knit ribs, each made of little stacked "V" stitches. */
const knitBump = () =>
  canvasTexture(
    128,
    (g, s) => {
      g.fillStyle = "#808080";
      g.fillRect(0, 0, s, s);
      const cols = 8;
      const rows = 8;
      const w = s / cols;
      const h = s / rows;
      for (let c = 0; c < cols; c++) {
        for (let r = 0; r < rows; r++) {
          const x = c * w;
          const y = r * h;
          const grad = g.createLinearGradient(x, 0, x + w, 0);
          grad.addColorStop(0, "#3a3a3a");
          grad.addColorStop(0.5, "#e8e8e8");
          grad.addColorStop(1, "#3a3a3a");
          g.fillStyle = grad;
          g.beginPath();
          g.moveTo(x, y);
          g.lineTo(x + w / 2, y + h * 0.7);
          g.lineTo(x + w, y);
          g.lineTo(x + w, y + h * 0.35);
          g.lineTo(x + w / 2, y + h);
          g.lineTo(x, y + h * 0.35);
          g.closePath();
          g.fill();
        }
      }
    },
    [10, 6],
  );

const denimMap = () =>
  canvasTexture(
    128,
    (g, s) => {
      g.fillStyle = "#3f679a";
      g.fillRect(0, 0, s, s);
      g.strokeStyle = "rgba(255,255,255,0.12)";
      g.lineWidth = 2;
      for (let i = -s; i < s * 2; i += 6) {
        g.beginPath();
        g.moveTo(i, 0);
        g.lineTo(i + s, s);
        g.stroke();
      }
      g.strokeStyle = "rgba(10,30,60,0.18)";
      for (let i = -s; i < s * 2; i += 6) {
        g.beginPath();
        g.moveTo(i + 3, 0);
        g.lineTo(i + 3 + s, s);
        g.stroke();
      }
    },
    [4, 4],
    true,
  );

const strandBump = () =>
  canvasTexture(
    128,
    (g, s) => {
      g.fillStyle = "#808080";
      g.fillRect(0, 0, s, s);
      for (let i = 0; i < 90; i++) {
        const x = (i * 37) % s;
        g.strokeStyle = i % 2 ? "rgba(255,255,255,0.35)" : "rgba(0,0,0,0.35)";
        g.lineWidth = 1 + (i % 3);
        g.beginPath();
        g.moveTo(x, 0);
        g.lineTo(x + ((i % 5) - 2) * 2, s);
        g.stroke();
      }
    },
    [12, 1],
  );

function labelTexture(text: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const g = canvas.getContext("2d")!;
  g.strokeStyle = "#5ee7ff";
  g.lineWidth = 6;
  g.beginPath();
  g.roundRect(6, 6, 500, 116, 22);
  g.fillStyle = "rgba(5, 12, 20, 0.78)";
  g.fill();
  g.stroke();
  g.fillStyle = "#e9fbff";
  g.font = "700 52px ui-sans-serif, system-ui, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, 256, 66);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export interface PersonFigure {
  group: THREE.Group;
  /** The phone, in the figure's local space: what the zoom flies into. */
  phonePoint: THREE.Vector3;
  update: (args: { dt: number; t: number; walk: number; opacity: number; scan: number }) => void;
  dispose: () => void;
}

export function createPersonFigure(
  track: <T extends { dispose: () => void }>(item: T) => T,
): PersonFigure {
  const group = new THREE.Group();
  const v = (x: number, y: number) => new THREE.Vector2(x, y);
  const mesh = (geometry: THREE.BufferGeometry, material: THREE.Material) =>
    new THREE.Mesh(track(geometry), material);
  const at = <T extends THREE.Object3D>(obj: T, x: number, y: number, z: number) => {
    obj.position.set(x, y, z);
    return obj;
  };

  // ── Materials: matte, like clay and felt ──
  const knit = track(knitBump());
  const strands = track(strandBump());
  const denimTex = track(denimMap());
  const m = {
    skin: new THREE.MeshStandardMaterial({
      color: 0xd49d80,
      roughness: 0.92,
      emissive: new THREE.Color(0x4a1c10),
      emissiveIntensity: 0.06,
    }),
    sweater: new THREE.MeshStandardMaterial({
      color: 0xcf9232,
      roughness: 0.95,
      bumpMap: knit,
      bumpScale: 1.2,
    }),
    rib: new THREE.MeshStandardMaterial({
      color: 0xb87d26,
      roughness: 0.95,
      bumpMap: knit,
      bumpScale: 1.6,
    }),
    denim: new THREE.MeshStandardMaterial({ color: 0xffffff, map: denimTex, roughness: 0.9 }),
    hair: new THREE.MeshStandardMaterial({
      color: 0x3e2519,
      roughness: 0.75,
      bumpMap: strands,
      bumpScale: 1.5,
      side: THREE.DoubleSide,
    }),
    shoe: new THREE.MeshStandardMaterial({ color: 0x8a5230, roughness: 0.55 }),
    sole: new THREE.MeshStandardMaterial({ color: 0x3a2418, roughness: 0.7 }),
    eye: new THREE.MeshStandardMaterial({ color: 0x1b120e, roughness: 0.25 }),
    shine: new THREE.MeshBasicMaterial({ color: 0xffffff }),
    brow: new THREE.MeshStandardMaterial({ color: 0x4a2f22, roughness: 0.8 }),
    mouth: new THREE.MeshStandardMaterial({ color: 0xa8463f, roughness: 0.6 }),
    blush: new THREE.MeshBasicMaterial({
      color: 0xff8f87,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    }),
    brass: new THREE.MeshStandardMaterial({ color: 0xd8a64a, roughness: 0.35, metalness: 0.8 }),
  };
  Object.values(m).forEach(track);
  // The scene's reflections suit the metal hardware; on matte clay they wash her out.
  for (const mat of Object.values(m)) {
    if (mat instanceof THREE.MeshStandardMaterial) mat.envMapIntensity = 0.25;
  }
  const bodyMaterials: THREE.Material[] = Object.values(m);

  // Everything above the hips bobs together as she walks.
  const upper = new THREE.Group();
  group.add(upper);

  // ── Sweater (oversized, a little flared at the hem) ──
  const sweaterBody = mesh(
    new THREE.LatheGeometry(
      [
        v(0.001, 3.05),
        v(0.86, 3.05),
        v(0.9, 3.4),
        v(0.86, 4.2),
        v(0.8, 4.75),
        v(0.55, 5.05),
        v(0.24, 5.14),
        v(0.001, 5.14),
      ],
      48,
    ),
    m.sweater,
  );
  sweaterBody.scale.z = 0.72;
  upper.add(sweaterBody);
  const hem = at(mesh(new THREE.CylinderGeometry(0.88, 0.9, 0.28, 48, 1, true), m.rib), 0, 3.12, 0);
  hem.scale.z = 0.72;
  upper.add(hem);
  const collar = at(mesh(new THREE.TorusGeometry(0.24, 0.07, 12, 32), m.rib), 0, 5.13, 0);
  collar.rotation.x = Math.PI / 2;
  collar.scale.y = 0.75;
  upper.add(collar);

  // ── Dungarees: bib, straps and the pocket that holds the phone ──
  const bibZ = 0.66;
  const bib = at(
    mesh(new RoundedBoxGeometry(0.95, 1.3, 0.08, 3, 0.04), m.denim),
    0,
    3.78,
    bibZ - 0.02,
  );
  bib.rotation.x = -0.1;
  upper.add(bib);
  for (const side of [-1, 1]) {
    // Up from the bib's top corner, over the shoulder, down the back.
    const strapPath = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.34, 4.38, bibZ + 0.03),
      new THREE.Vector3(side * 0.38, 4.85, 0.42),
      new THREE.Vector3(side * 0.4, 5.05, 0.0),
      new THREE.Vector3(side * 0.37, 4.75, -0.48),
      new THREE.Vector3(side * 0.33, 4.1, -0.62),
    ]);
    const strap = mesh(new THREE.TubeGeometry(strapPath, 40, 0.055, 8), m.denim);
    strap.scale.x = 1.4;
    upper.add(strap);
    const button = at(
      mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.03, 16), m.brass),
      side * 0.36,
      4.36,
      bibZ + 0.05,
    );
    button.rotation.x = Math.PI / 2;
    upper.add(button);
  }

  // Waistband: the sweater tucks into the dungarees.
  const waist = at(mesh(new THREE.CylinderGeometry(0.93, 0.92, 0.32, 48), m.denim), 0, 3.15, 0);
  waist.scale.z = 0.74;
  upper.add(waist);

  // ── Neck and head ──
  upper.add(at(mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.75, 20), m.skin), 0, 5.45, 0));
  const head = new THREE.Group();
  head.position.set(0, 6.2, 0.02);
  upper.add(head);
  const R = 0.85;
  const SY = 1.05;
  const SZ = 0.95;
  const skull = mesh(new THREE.SphereGeometry(R, 48, 36), m.skin);
  skull.scale.set(1, SY, SZ);
  head.add(skull);
  /** A point on the face's surface, given x and y on the face. */
  const onFace = (x: number, y: number, lift = 0) => {
    const k = 1 - (x / R) ** 2 - (y / (R * SY)) ** 2;
    return new THREE.Vector3(x, y, SZ * R * Math.sqrt(Math.max(0, k)) + lift);
  };
  for (const side of [-1, 1]) {
    head.add(at(mesh(new THREE.SphereGeometry(0.13, 16, 12), m.skin), side * 0.83, -0.08, 0));
    // Dot eyes with a little shine.
    const eye = mesh(new THREE.SphereGeometry(0.075, 20, 16), m.eye);
    eye.scale.set(1, 1.25, 0.55);
    eye.position.copy(onFace(side * 0.3, -0.02, -0.01));
    head.add(eye);
    const shine = mesh(new THREE.SphereGeometry(0.02, 10, 8), m.shine);
    shine.position.copy(onFace(side * 0.3 + 0.025, 0.03, 0.03));
    head.add(shine);
    // Brows: soft arcs.
    const brow = mesh(new THREE.TorusGeometry(0.1, 0.018, 8, 20, Math.PI * 0.7), m.brow);
    brow.position.copy(onFace(side * 0.3, 0.2, 0.0));
    brow.rotation.z = Math.PI * 0.15;
    head.add(brow);
    // Rosy cheeks.
    const blush = mesh(new THREE.CircleGeometry(0.13, 24), m.blush);
    const cheek = onFace(side * 0.44, -0.22, 0.012);
    blush.position.copy(cheek);
    // Lie flat on the cheek: face along the head's surface normal there.
    const normal = new THREE.Vector3(
      cheek.x / R ** 2,
      cheek.y / (R * SY) ** 2,
      cheek.z / (R * SZ) ** 2,
    ).normalize();
    blush.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    head.add(blush);
  }
  const nose = mesh(new THREE.SphereGeometry(0.055, 16, 12), m.skin);
  nose.position.copy(onFace(0, -0.15, 0.02));
  head.add(nose);
  const mouth = mesh(new THREE.TorusGeometry(0.085, 0.016, 8, 20, Math.PI * 0.8), m.mouth);
  mouth.position.copy(onFace(0, -0.3, -0.005));
  mouth.rotation.z = Math.PI + Math.PI * 0.1;
  head.add(mouth);

  // ── Hair: a bob open at the face, bangs, and rolled ends for thickness ──
  const bobProfile = [
    v(0.001, 1.0),
    v(0.45, 0.93),
    v(0.8, 0.62),
    v(0.95, 0.2),
    v(1.0, -0.25),
    v(1.02, -0.62),
    v(0.97, -0.8),
  ].map((p) => v(p.x * R * 1.04, p.y * R * SY * 1.02));
  const bob = mesh(new THREE.LatheGeometry(bobProfile, 48, 0.95, Math.PI * 2 - 1.9), m.hair);
  bob.scale.z = 0.98;
  head.add(bob);
  const bangsProfile = [
    v(0.001, 1.0),
    v(0.45, 0.93),
    v(0.8, 0.62),
    v(0.93, 0.32),
    v(0.92, 0.26),
  ].map((p) => v(p.x * R * 1.05, p.y * R * SY * 1.02));
  const bangs = mesh(new THREE.LatheGeometry(bangsProfile, 40, -1.05, 2.1), m.hair);
  bangs.scale.z = 1.0;
  head.add(bangs);
  const rollArc = (radius: number, y: number, start: number, length: number, tube: number) => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 40; i++) {
      const a = start + (length * i) / 40;
      pts.push(new THREE.Vector3(Math.sin(a) * radius, y, Math.cos(a) * radius * 0.98));
    }
    return mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, tube, 8), m.hair);
  };
  head.add(rollArc(0.97 * R * 1.04, -0.8 * R * SY * 1.02, 0.95, Math.PI * 2 - 1.9, 0.07));
  head.add(rollArc(0.92 * R * 1.05, 0.26 * R * SY * 1.02, -1.05, 2.1, 0.05));

  // ── Arms: puffy sleeves with ribbed cuffs, swinging from the shoulders ──
  const limbs: Array<{ pivot: THREE.Group; phase: number; amount: number }> = [];
  for (const side of [-1, 1]) {
    upper.add(at(mesh(new THREE.SphereGeometry(0.34, 24, 16), m.sweater), side * 0.74, 4.74, 0));
    const arm = at(new THREE.Group(), side * 0.84, 4.82, 0);
    arm.rotation.z = side * 0.16;
    const sleeve = mesh(
      new THREE.LatheGeometry(
        [
          v(0.001, 0.1),
          v(0.24, 0.05),
          v(0.31, -0.4),
          v(0.33, -1.1),
          v(0.28, -1.55),
          v(0.2, -1.7),
          v(0.001, -1.72),
        ],
        28,
      ),
      m.sweater,
    );
    arm.add(sleeve);
    arm.add(at(mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.22, 24), m.rib), 0, -1.75, 0));
    const hand = at(mesh(new THREE.SphereGeometry(0.15, 20, 16), m.skin), 0, -2.0, 0.02);
    hand.scale.set(0.85, 1.25, 0.7);
    arm.add(hand);
    upper.add(arm);
    limbs.push({ pivot: arm, phase: side > 0 ? Math.PI : 0, amount: 0.26 });
  }

  // ── Legs: straight denim with cuffs, a peek of ankle, loafers ──
  // Seat of the dungarees: tapers from the waistband into the legs.
  const hips = at(mesh(new THREE.CylinderGeometry(0.9, 0.7, 0.6, 48), m.denim), 0, 2.78, 0);
  hips.scale.z = 0.72;
  group.add(hips);
  for (const side of [-1, 1]) {
    const leg = at(new THREE.Group(), side * 0.33, 3.0, 0);
    leg.add(at(mesh(new THREE.CylinderGeometry(0.3, 0.29, 2.35, 24), m.denim), 0, -1.25, 0));
    leg.add(at(mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.2, 24), m.denim), 0, -2.42, 0)); // cuff
    leg.add(at(mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.3, 16), m.skin), 0, -2.6, 0)); // ankle
    const shoe = at(mesh(new RoundedBoxGeometry(0.36, 0.22, 0.72, 3, 0.1), m.shoe), 0, -2.86, 0.12);
    leg.add(shoe);
    leg.add(at(mesh(new RoundedBoxGeometry(0.38, 0.06, 0.74, 2, 0.03), m.sole), 0, -2.97, 0.12));
    group.add(leg);
    limbs.push({ pivot: leg, phase: side > 0 ? 0 : Math.PI, amount: 0.3 });
  }

  // ── Phone in the bib pocket, and what its camera sees ──
  const edge = track(
    new THREE.LineBasicMaterial({ color: CYAN.clone().multiplyScalar(2.2), transparent: true }),
  );
  const rig = new THREE.Group(); // origin on the bib, +z out of the chest
  rig.position.set(-0.12, 3.98, bibZ + 0.04);
  rig.rotation.x = -0.1;
  upper.add(rig);
  const pocket = mesh(new RoundedBoxGeometry(0.46, 0.42, 0.04, 2, 0.02), m.denim);
  pocket.position.set(0, -0.08, 0.02);
  pocket.add(new THREE.LineSegments(track(new THREE.EdgesGeometry(pocket.geometry, 40)), edge));
  rig.add(pocket);

  const phone = new THREE.Group();
  const phoneMaterial = track(
    new THREE.MeshStandardMaterial({ color: 0x1a2330, roughness: 0.3, metalness: 0.7 }),
  );
  const body = mesh(new RoundedBoxGeometry(0.3, 0.62, 0.05, 3, 0.04), phoneMaterial);
  body.add(new THREE.LineSegments(track(new THREE.EdgesGeometry(body.geometry, 30)), edge));
  phone.add(body);
  const bumpMaterial = track(new THREE.MeshStandardMaterial({ color: 0x0c1118, roughness: 0.4 }));
  phone.add(
    at(mesh(new RoundedBoxGeometry(0.15, 0.15, 0.025, 2, 0.025), bumpMaterial), 0.06, 0.2, 0.035),
  );
  const lensMaterial = track(
    new THREE.MeshBasicMaterial({ color: CYAN.clone(), transparent: true }),
  );
  const lensGeometry = track(new THREE.CircleGeometry(0.03, 24));
  for (const y of [0.23, 0.17])
    phone.add(at(new THREE.Mesh(lensGeometry, lensMaterial), 0.09, y, 0.049));
  phone.position.set(0, 0.12, 0.05); // up out of the pocket, camera side out
  rig.add(phone);
  bodyMaterials.push(phoneMaterial, bumpMaterial);
  const lens = new THREE.Vector3(0.09, 0.2, 0.06).add(phone.position);

  const depth = 1.6;
  const far = [
    [-0.75, -0.6],
    [0.75, -0.6],
    [0.75, 0.45],
    [-0.75, 0.45],
  ].map(([x, y]) => new THREE.Vector3(lens.x + x!, lens.y + y!, lens.z + depth));
  const frustumPoints: THREE.Vector3[] = [];
  far.forEach((p, i) => frustumPoints.push(lens, p, p, far[(i + 1) % 4]!));
  const coneLines = track(
    new THREE.LineBasicMaterial({ color: CYAN.clone().multiplyScalar(1.6), transparent: true }),
  );
  rig.add(
    new THREE.LineSegments(
      track(new THREE.BufferGeometry().setFromPoints(frustumPoints)),
      coneLines,
    ),
  );
  const coneFill = track(
    new THREE.MeshBasicMaterial({
      color: CYAN.clone().multiplyScalar(0.5),
      transparent: true,
      opacity: 0.08,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  const coneGeometry = track(new THREE.BufferGeometry());
  const tri: number[] = [];
  far.forEach((p, i) => {
    const q = far[(i + 1) % 4]!;
    tri.push(lens.x, lens.y, lens.z, p.x, p.y, p.z, q.x, q.y, q.z);
  });
  coneGeometry.setAttribute("position", new THREE.Float32BufferAttribute(tri, 3));
  rig.add(new THREE.Mesh(coneGeometry, coneFill));
  const scanMaterial = track(
    new THREE.LineBasicMaterial({ color: CYAN.clone().multiplyScalar(2.4), transparent: true }),
  );
  const scan = new THREE.LineLoop(
    track(
      new THREE.BufferGeometry().setFromPoints(
        far.map((p) => new THREE.Vector3(p.x - lens.x, p.y - lens.y, 0)),
      ),
    ),
    scanMaterial,
  );
  rig.add(scan);
  const calloutMaterial = track(
    new THREE.SpriteMaterial({ map: track(labelTexture("chair · 2 m ahead")), transparent: true }),
  );
  const callout = new THREE.Sprite(calloutMaterial);
  callout.scale.set(0.42, 0.105, 1);
  callout.position.set(lens.x + 0.08, lens.y + 0.24, lens.z + 0.3);
  rig.add(callout);

  // Where the zoom aims: the phone, followed as she moves.
  const phonePoint = new THREE.Vector3();
  const phoneNow = new THREE.Vector3();
  group.updateMatrixWorld(true);
  group.worldToLocal(phone.getWorldPosition(phonePoint));

  const update: PersonFigure["update"] = ({ dt, t, walk, opacity, scan: scanOn }) => {
    group.visible = opacity > 0.005;
    if (!group.visible) return;
    void dt;

    // Walk in place: legs and arms swing, she bobs and sways; standing, she just breathes.
    const step = t * 4.2;
    for (const l of limbs) l.pivot.rotation.x = Math.sin(step + l.phase) * l.amount * walk;
    upper.position.y =
      Math.abs(Math.sin(step)) * 0.06 * walk + Math.sin(t * 1.6) * 0.015 * (1 - walk);
    upper.rotation.z = Math.sin(step) * 0.025 * walk;
    head.rotation.z = Math.sin(t * 0.9) * 0.05 * (1 - walk) - Math.sin(step) * 0.02 * walk;
    head.rotation.x = Math.sin(t * 0.7) * 0.03;

    group.updateMatrixWorld(true);
    group.worldToLocal(phone.getWorldPosition(phoneNow));
    phonePoint.lerp(phoneNow, 0.15);

    // Fade the whole figure; blend only while fading, so she draws cleanly otherwise.
    const blend = opacity < 0.995;
    for (const mat of bodyMaterials) {
      if (mat === m.blush) {
        mat.opacity = 0.45 * opacity;
        continue;
      }
      mat.opacity = opacity;
      if (mat.transparent !== blend) {
        mat.transparent = blend;
        mat.needsUpdate = true;
      }
    }
    edge.opacity = opacity;

    // The camera wakes as the view reaches the pocket.
    lensMaterial.color.copy(CYAN).multiplyScalar(1 + scanOn * 2.2 + Math.sin(t * 5) * 0.3 * scanOn);
    lensMaterial.opacity = opacity;
    const show = scanOn * opacity;
    coneLines.opacity = show * 0.85;
    coneFill.opacity = show * 0.08;
    const phase = (t * 0.6) % 1;
    scan.position.set(lens.x, lens.y, lens.z + phase * depth);
    scan.scale.setScalar(Math.max(0.02, phase));
    scanMaterial.opacity = show * (1 - phase);
    calloutMaterial.opacity = show * (0.75 + 0.25 * Math.sin(t * 2));
  };

  // Geometries and materials are released through `track` with the scene.
  const dispose = () => {};

  return { group, phonePoint, update, dispose };
}
