import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

/**
 * Netra, NetraSense's own character: a cheerful student with long, open, wavy
 * black hair, jhumkas, a short embroidered marigold kurti, wide-leg jeans and
 * white sneakers. Her phone stands in a patchwork jhola worn high on her chest,
 * camera peeking out: it is NetraSense's main eye, so a detection cone sweeps
 * forward from its lens.
 *
 * She is sculpted by tools/netra/netra.py, which writes public/models/netra.glb
 * (shape, colours, soft shadows and bones). This file loads her, gives her felt,
 * skin and hair materials, and moves her.
 *
 * Local units: feet at y = 0, about 7 units tall, facing +z.
 */

export const NETRA_MODEL_URL = "/models/netra.glb";
const CYAN = new THREE.Color(0x5ee7ff);
/** Where the phone stands in the jhola; the model carries the same spot as a "phone" node. */
const PHONE_REST = new THREE.Vector3(-0.185, 4.505, 0.394);
/** The phone is drawn a little larger than she holds it. */
const PHONE_SCALE = 0.85;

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

/** Coated camera glass: deep in the middle, a coloured sheen, one soft highlight. */
function lensTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const g = canvas.getContext("2d")!;
  const glass = g.createRadialGradient(128, 128, 8, 128, 128, 128);
  glass.addColorStop(0, "#20303c");
  glass.addColorStop(0.34, "#0d1820");
  glass.addColorStop(0.4, "#7fa3b4");
  glass.addColorStop(0.46, "#22343f");
  glass.addColorStop(0.82, "#5d7f90");
  glass.addColorStop(1, "#c8dde6");
  g.fillStyle = glass;
  g.fillRect(0, 0, 256, 256);
  const shine = g.createRadialGradient(88, 78, 2, 88, 78, 44);
  shine.addColorStop(0, "rgba(255,255,255,0.95)");
  shine.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = shine;
  g.fillRect(0, 0, 256, 256);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export interface PersonFigure {
  group: THREE.Group;
  /** Her studio lights. They fade with her, so the hardware keeps its own look. */
  lights: THREE.Group;
  /** The phone, in the figure's local space: what the zoom flies into. */
  phonePoint: THREE.Vector3;
  /** The middle of the phone's main lens, in the figure's local space, exact every frame. */
  lensPoint: THREE.Vector3;
  /** That lens's radius, in the figure's local units. */
  lensRadius: number;
  /**
   * A round window through her, in drawing-buffer pixels (x, y, radius). The
   * hardware is seen through it as the view dives into the lens.
   */
  portal: THREE.Vector3;
  update: (args: {
    dt: number;
    t: number;
    walk: number;
    opacity: number;
    scan: number;
    /** 0 = looking at the phone, 1 = through its lens. */
    dive?: number;
  }) => void;
  dispose: () => void;
}

/**
 * Give a material a fibrous surface, computed from the resting shape so it
 * stays put as she moves. `scale` is fibres per unit, `depth` how rough it feels.
 */
function fibrous(material: THREE.Material, scale: [number, number, number], depth: number) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vRest;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvRest = position;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vRest;
        float fibreHash(vec3 p) {
          p = fract(p * vec3(0.1031, 0.1030, 0.0973));
          p += dot(p, p.yxz + 33.33);
          return fract((p.x + p.y) * p.z);
        }
        float fibreNoise(vec3 p) {
          vec3 i = floor(p);
          vec3 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mix(fibreHash(i), fibreHash(i + vec3(1, 0, 0)), f.x),
                mix(fibreHash(i + vec3(0, 1, 0)), fibreHash(i + vec3(1, 1, 0)), f.x), f.y),
            mix(mix(fibreHash(i + vec3(0, 0, 1)), fibreHash(i + vec3(1, 0, 1)), f.x),
                mix(fibreHash(i + vec3(0, 1, 1)), fibreHash(i + vec3(1, 1, 1)), f.x), f.y),
            f.z);
        }`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        {
          vec3 q = vRest * vec3(${scale.map((n) => n.toFixed(1)).join(", ")});
          // Fade the fibres out when they get smaller than a pixel.
          float seen = 1.0 - smoothstep(0.35, 1.1, length(fwidth(q)));
          float h = (fibreNoise(q + 2.0 * fibreNoise(q * 0.31)) + 0.5 * fibreNoise(q * 2.3)) * ${depth.toFixed(4)} * seen;
          vec3 dx = dFdx(-vViewPosition);
          vec3 dy = dFdy(-vViewPosition);
          vec3 r1 = cross(dy, normal);
          vec3 r2 = cross(normal, dx);
          float det = dot(dx, r1);
          // How much bigger she is drawn than sculpted. Both this and the tilt are
          // capped: at triangle edges the derivatives can blow up into black specks.
          float drawn = clamp(length(dx) / max(length(dFdx(vRest)), 1e-6), 0.0, 6.0);
          vec3 tilt = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2) * drawn / max(abs(det), 1e-9);
          float steep = length(tilt);
          if (steep < 1e4) normal = normalize(normal - tilt * min(1.0, 0.9 / max(steep, 1e-6)));
          diffuseColor.rgb *= 1.0 - 0.10 * seen * (fibreNoise(q * 1.7) - 0.3);
        }`,
      );
  };
  material.customProgramCacheKey = () => `fibrous-${scale.join("-")}-${depth}`;
}

/**
 * Fade a solid material into the dark page behind it (real transparency would
 * show her insides and the layers of her clothes on the way out), and cut the
 * lens's round window through it, with a bright rim.
 */
function fadesToDark(
  material: THREE.Material,
  fade: { value: number },
  portal: { value: THREE.Vector3 },
) {
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.uniforms["uFade"] = fade;
    shader.uniforms["uPortal"] = portal;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform float uFade;\nuniform vec3 uPortal;",
      )
      .replace(
        "#include <clipping_planes_fragment>",
        `#include <clipping_planes_fragment>
        float rimAt = length(gl_FragCoord.xy - uPortal.xy) - uPortal.z;
        if (uPortal.z > 0.0 && rimAt < 0.0) discard;`,
      )
      // Along silhouettes, multisampling can push vertex colours out of range; the
      // bloom then turns one bad pixel into a flash. Keep colours physical.
      .replace(
        "#include <color_fragment>",
        "#include <color_fragment>\ndiffuseColor.rgb = clamp(diffuseColor.rgb, 0.0, 1.0);",
      )
      .replace(
        "#include <opaque_fragment>",
        `#include <opaque_fragment>
        gl_FragColor.rgb = min(max(gl_FragColor.rgb, vec3(0.0)), vec3(2.0));
        gl_FragColor.rgb = mix(vec3(0.0015, 0.0024, 0.0040), gl_FragColor.rgb, uFade);
        if (uPortal.z > 0.0) {
          float rim = exp(-rimAt / (1.5 + uPortal.z * 0.035));
          gl_FragColor.rgb += vec3(0.11, 0.8, 1.0) * rim * 0.9 * smoothstep(2.0, 14.0, uPortal.z);
        }`,
      );
  };
  material.customProgramCacheKey = () => `${key}-fades`;
}

/** The look of each part of the model, by the name it has in the file. */
function createLooks(envMap: THREE.Texture | null) {
  // three only applies envMapIntensity to a material's own map, not the scene's.
  const common = { vertexColors: true, envMap, envMapIntensity: 0.35 };
  const looks = {
    skin: new THREE.MeshPhysicalMaterial({
      ...common,
      roughness: 0.74,
      sheen: 0.12,
      sheenRoughness: 0.5,
      sheenColor: new THREE.Color(0xc96a4a),
    }),
    hair: new THREE.MeshPhysicalMaterial({
      ...common,
      color: 0xaaa2aa,
      roughness: 0.48,
      envMapIntensity: 0.2,
    }),
    felt: new THREE.MeshPhysicalMaterial({
      ...common,
      roughness: 1,
      sheen: 0.16,
      sheenRoughness: 0.75,
      sheenColor: new THREE.Color(0x8a7a68),
      envMapIntensity: 0.3,
    }),
    denim: new THREE.MeshPhysicalMaterial({
      ...common,
      roughness: 0.95,
      sheen: 0.1,
      sheenColor: new THREE.Color(0x7f93b0),
    }),
    smooth: new THREE.MeshStandardMaterial({ ...common, color: 0xd6d6d6, roughness: 0.6 }),
    metal: new THREE.MeshStandardMaterial({
      ...common,
      roughness: 0.42,
      metalness: 1,
      envMapIntensity: 0.4,
    }),
    eye: new THREE.MeshPhysicalMaterial({
      ...common,
      roughness: 0.25,
      specularIntensity: 0.25, // her catch-lights are modelled; keep the iris clear
      envMapIntensity: 0.25,
    }),
    shine: new THREE.MeshBasicMaterial({ color: 0xf2f2f2 }),
  };
  fibrous(looks.felt, [64, 64, 64], 0.0042);
  fibrous(looks.denim, [150, 70, 150], 0.003);
  fibrous(looks.hair, [60, 9, 26], 0.0022);
  return looks;
}

/** The bones she is moved by; netra.py names them the same way. */
const BONES = [
  "upper",
  "head",
  "armL",
  "foreL",
  "armR",
  "foreR",
  "legL",
  "legR",
  "lidL",
  "lidR",
] as const;
type Bones = Record<(typeof BONES)[number], THREE.Object3D>;

/** How far the eyelids swing from tucked away to closed. */
const LID_CLOSED = 2.5;

export function createPersonFigure(
  track: <T extends { dispose: () => void }>(item: T) => T,
  envMap: THREE.Texture | null,
): PersonFigure {
  const group = new THREE.Group();
  const mesh = (geometry: THREE.BufferGeometry, material: THREE.Material) =>
    new THREE.Mesh(track(geometry), material);
  const at = <T extends THREE.Object3D>(obj: T, x: number, y: number, z: number) => {
    obj.position.set(x, y, z);
    return obj;
  };

  const looks = createLooks(envMap);
  Object.values(looks).forEach(track);
  const fading: THREE.Material[] = Object.values(looks);

  // Studio light: a warm key, a soft fill from the other side, a cyan rim behind.
  const lights = new THREE.Group();
  const studio = (
    [
      [0xfff2e8, 1.55, 2, 4, 7],
      [0xffeee8, 0.95, -4, -1.5, 6],
      [0x5ee7ff, 1.6, -3, 4, -6],
      [0xffb547, 0.3, 5, 2, -5],
    ] as const
  ).map(([color, intensity, x, y, z]) => {
    const light = at(new THREE.DirectionalLight(color, 0), x, y, z);
    lights.add(light);
    return { light, intensity };
  });

  // ── Phone in the jhola, and what its camera sees ──
  const edge = track(
    new THREE.LineBasicMaterial({ color: CYAN.clone().multiplyScalar(2.2), transparent: true }),
  );
  const rig = new THREE.Group(); // origin at the middle of the phone, +z out of the chest
  rig.position.copy(PHONE_REST);
  rig.scale.setScalar(PHONE_SCALE);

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
  // Two lenses in metal rings. The upper one is the one the view dives into.
  const LENS_RADIUS = 0.027;
  const lensGeometry = track(new THREE.CircleGeometry(LENS_RADIUS, 40));
  const ringGeometry = track(new THREE.TorusGeometry(LENS_RADIUS + 0.002, 0.0028, 10, 48));
  const ringMaterial = track(
    new THREE.MeshStandardMaterial({ color: 0x5d7488, roughness: 0.25, metalness: 0.9, envMap }),
  );
  const [lensMaterial, lowerLensMaterial] = [0.233, 0.167].map((y) => {
    const material = track(
      new THREE.MeshBasicMaterial({ color: CYAN.clone(), transparent: true, depthWrite: false }),
    );
    phone.add(at(new THREE.Mesh(lensGeometry, material), 0.09, y, 0.049));
    phone.add(at(new THREE.Mesh(ringGeometry, ringMaterial), 0.09, y, 0.049));
    return material;
  }) as [THREE.MeshBasicMaterial, THREE.MeshBasicMaterial];
  lowerLensMaterial.map = track(lensTexture());
  const lensSpot = at(new THREE.Object3D(), 0.09, 0.233, 0.049);
  phone.add(lensSpot);
  phone.rotation.z = 0.05; // standing a little crooked, as phones do
  rig.add(phone);
  fading.push(phoneMaterial, bumpMaterial, ringMaterial);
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

  const fade = { value: 0 };
  const portal = new THREE.Vector3(0, 0, 0);
  for (const material of fading) fadesToDark(material, fade, { value: portal });

  // ── Netra herself ──
  let bones: Bones | null = null;
  let hipHeight = 0;
  let disposed = false;
  let arrived = 0; // 0 → 1 as she fades in after loading
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  loader.load(
    NETRA_MODEL_URL,
    (gltf) => {
      gltf.scene.traverse((o) => {
        const part = o as THREE.Mesh;
        if (!part.isMesh) return;
        (part.material as THREE.Material).dispose(); // replaced by our own looks
        if (disposed) {
          part.geometry.dispose();
          return;
        }
        track(part.geometry);
        if (part instanceof THREE.SkinnedMesh) track(part.skeleton);
        part.material = looks[part.name as keyof typeof looks] ?? looks.felt;
        part.frustumCulled = false; // skinned bounds don't follow the walk
      });
      if (disposed) return;
      const found = {} as Bones;
      for (const name of BONES) {
        const bone = gltf.scene.getObjectByName(name);
        if (!bone) return;
        found[name] = bone;
      }
      bones = found;
      hipHeight = found.upper.position.y;
      group.add(gltf.scene);
      const spot = gltf.scene.getObjectByName("phone") ?? found.upper;
      rig.position.set(0, 0, 0);
      spot.add(rig);
    },
    undefined,
    () => {
      // She couldn't be downloaded: the headline and the hardware story still work.
    },
  );

  // Where the zoom aims: the phone, followed as she moves.
  const phonePoint = PHONE_REST.clone();
  const phoneNow = new THREE.Vector3();
  const lensPoint = PHONE_REST.clone();

  const update: PersonFigure["update"] = ({
    dt,
    t,
    walk,
    opacity: wanted,
    scan: scanOn,
    dive = 0,
  }) => {
    if (bones) arrived = dt === 0 ? 1 : Math.min(1, arrived + dt * 1.8);
    const opacity = wanted * arrived;
    for (const s of studio) {
      // They dim inside the lens, so the hardware ends up in its own light.
      const inside = THREE.MathUtils.smoothstep(dive, 0.45, 0.92);
      s.light.intensity = s.intensity * Math.min(1, opacity * 4) * (1 - inside);
    }
    group.visible = opacity > 0.005;
    if (!group.visible || !bones) return;

    // Walk in place: opposite arm and leg swing, elbows give, she bobs and sways.
    // Standing, she breathes and looks about a little.
    const rest = 1 - walk;
    const step = t * 4.4;
    const swing = Math.sin(step);
    bones.legL.rotation.x = -swing * 0.2 * walk;
    bones.legR.rotation.x = swing * 0.2 * walk;
    bones.armL.rotation.set(swing * 0.26 * walk, 0, 0.03 + Math.sin(t * 1.6) * 0.01 * rest);
    bones.armR.rotation.set(-swing * 0.26 * walk, 0, -0.03 - Math.sin(t * 1.6) * 0.01 * rest);
    bones.foreL.rotation.x = -0.12 - Math.max(0, -swing) * 0.32 * walk;
    bones.foreR.rotation.x = -0.12 - Math.max(0, swing) * 0.35 * walk;
    bones.upper.position.y =
      hipHeight + Math.abs(Math.cos(step)) * 0.05 * walk + Math.sin(t * 1.6) * 0.012 * rest;
    bones.upper.rotation.set(0.02 * walk, -swing * 0.05 * walk, Math.cos(step) * 0.02 * walk);
    bones.head.rotation.set(
      Math.sin(t * 0.7) * 0.03,
      swing * 0.03 * walk + Math.sin(t * 0.45) * 0.08 * rest,
      Math.sin(t * 0.9) * 0.045,
    );
    // Blink every few seconds, sometimes twice.
    const beat = t % 4.2;
    const blink = (from: number) => Math.max(0, 1 - Math.abs((beat - from) / 0.09));
    const shut =
      dt === 0 ? 0 : Math.max(blink(2.2), Math.floor(t / 4.2) % 3 === 1 ? blink(2.5) : 0);
    bones.lidL.rotation.x = bones.lidR.rotation.x = shut * LID_CLOSED;

    group.updateMatrixWorld(true);
    group.worldToLocal(rig.getWorldPosition(phoneNow));
    phonePoint.lerp(phoneNow, 0.15);
    group.worldToLocal(lensSpot.getWorldPosition(lensPoint));

    // Close up, the phone's metal sinks into shadow so the lens is the bright thing.
    fade.value = opacity * (1 - THREE.MathUtils.smoothstep(dive, 0.25, 0.85) * 0.78);
    edge.opacity = opacity * (1 - THREE.MathUtils.smoothstep(dive, 0, 0.3) * 0.75);

    // The camera wakes as the view reaches the jhola.
    const lit = 1 + scanOn * 1.6 + Math.sin(t * 5) * 0.3 * scanOn;
    const opening = THREE.MathUtils.smoothstep(dive, 0.02, 0.3);
    lensMaterial.color.copy(CYAN).multiplyScalar(lit);
    lensMaterial.opacity = opacity * (1 - opening); // clears to show what is inside
    lowerLensMaterial.color.copy(CYAN).multiplyScalar(lit * 1.5 * (1 - opening * 0.72));
    lowerLensMaterial.opacity = opacity;
    const show = scanOn * opacity;
    coneLines.opacity = show * 0.85;
    coneFill.opacity = show * 0.08;
    const phase = (t * 0.6) % 1;
    scan.position.set(lens.x, lens.y, lens.z + phase * depth);
    scan.scale.setScalar(Math.max(0.02, phase));
    scanMaterial.opacity = show * (1 - phase);
    calloutMaterial.opacity = show * (0.75 + 0.25 * Math.sin(t * 2));
  };

  // Everything else is released through `track` with the scene.
  const dispose = () => {
    disposed = true;
  };

  return {
    group,
    lights,
    phonePoint,
    lensPoint,
    lensRadius: LENS_RADIUS * PHONE_SCALE,
    portal,
    update,
    dispose,
  };
}
