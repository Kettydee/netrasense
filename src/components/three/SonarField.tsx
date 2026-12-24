import { useEffect, useRef } from "react";
import * as THREE from "three";

/**
 * The landing-page hero: a dark field of points with sonar pulses travelling
 * outward through it. Points brighten as a wavefront passes, so the picture
 * shows what the product actually does — send a pulse, wait for the return.
 *
 * Renders nothing on the server, draws a single still frame when the visitor
 * prefers reduced motion, and stops animating when scrolled out of view.
 */

const VERTEX = /* glsl */ `
  attribute float aSeed;
  attribute float aObstacle;

  uniform float uTime;
  uniform vec3 uPulses;
  uniform float uScale;

  varying float vIntensity;
  varying float vObstacle;

  void main() {
    vec3 pos = position;
    pos.y += sin(uTime * 0.5 + aSeed * 6.283) * 0.09;

    float d = length(pos.xz);
    float intensity = 0.0;

    for (int i = 0; i < 3; i++) {
      float r = uPulses[i];
      if (r <= 0.0) continue;
      // Narrow band of light at the wavefront, fading as the pulse travels.
      float band = 1.0 - smoothstep(0.0, 2.2, abs(d - r));
      float life = 1.0 - smoothstep(6.0, 42.0, r);
      intensity = max(intensity, band * life);
    }

    vIntensity = intensity;
    vObstacle = aObstacle;

    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    float size = mix(2.1, 5.4, aObstacle) * (1.0 + intensity * 3.4);
    gl_PointSize = size * uScale * (13.0 / -mv.z);
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAGMENT = /* glsl */ `
  uniform vec3 uEcho;
  uniform vec3 uBrass;

  varying float vIntensity;
  varying float vObstacle;

  void main() {
    vec2 offset = gl_PointCoord - 0.5;
    float r = length(offset);
    if (r > 0.5) discard;

    float falloff = 1.0 - smoothstep(0.08, 0.5, r);
    vec3 base = mix(uEcho, uBrass, vObstacle);
    vec3 colour = mix(base * 0.4, mix(base, vec3(1.0), 0.5), vIntensity);
    float alpha = falloff * (0.2 + vObstacle * 0.16 + vIntensity * 0.9);

    gl_FragColor = vec4(colour, alpha);
  }
`;

const ECHO = new THREE.Color("#5EE7FF");
const BRASS = new THREE.Color("#E8B44C");
const POINT_COUNT = 16000;
const PULSE_SPEED = 9.5;
const PULSE_GAP = 1.55;
const PULSE_MAX = 46;

export function SonarField({ className }: { className?: string | undefined }) {
  const hostRef = useRef<HTMLDivElement | null>(null);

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
      return; // No WebGL on this device; the CSS backdrop stands in.
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(host.clientWidth, host.clientHeight);
    renderer.domElement.style.display = "block";
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(58, host.clientWidth / host.clientHeight, 0.1, 160);
    camera.position.set(0, 4.6, 14);
    camera.lookAt(0, 0.4, -5);

    // ── Point field ────────────────────────────────────────────────
    const positions = new Float32Array(POINT_COUNT * 3);
    const seeds = new Float32Array(POINT_COUNT);
    const obstacles = new Float32Array(POINT_COUNT);

    // A few obstacle clusters, so the pulse has something to find.
    const clusters = [
      { x: -11, z: -14, spread: 1.7 },
      { x: 9, z: -24, spread: 2.1 },
      { x: 2, z: -34, spread: 1.5 },
      { x: -18, z: -31, spread: 1.9 },
      { x: 16, z: -9, spread: 1.4 },
    ];

    for (let i = 0; i < POINT_COUNT; i++) {
      const isObstacle = i % 17 === 0;
      let x: number;
      let z: number;
      let y: number;

      if (isObstacle) {
        const cluster = clusters[i % clusters.length]!;
        x = cluster.x + (Math.random() - 0.5) * cluster.spread * 2;
        z = cluster.z + (Math.random() - 0.5) * cluster.spread * 2;
        y = Math.random() * 2.6;
      } else {
        x = (Math.random() - 0.5) * 74;
        z = -46 + Math.random() * 58;
        y = (Math.random() - 0.5) * 0.7;
      }

      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
      seeds[i] = Math.random();
      obstacles[i] = isObstacle ? 1 : 0;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));
    geometry.setAttribute("aObstacle", new THREE.BufferAttribute(obstacles, 1));

    const material = new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uPulses: { value: new THREE.Vector3(6, -1, -1) },
        uScale: { value: renderer.getPixelRatio() },
        uEcho: { value: ECHO },
        uBrass: { value: BRASS },
      },
    });

    const points = new THREE.Points(geometry, material);
    scene.add(points);

    // ── Expanding rings on the ground plane ────────────────────────
    const ringGeometry = new THREE.RingGeometry(1, 1.06, 96);
    const rings = [0, 1, 2].map((index) => {
      const ringMaterial = new THREE.MeshBasicMaterial({
        color: ECHO,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(ringGeometry, ringMaterial);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = -0.3;
      mesh.renderOrder = index;
      scene.add(mesh);
      return mesh;
    });

    // ── Interaction and animation ──────────────────────────────────
    const pointer = { x: 0, y: 0 };
    const eased = { x: 0, y: 0 };

    const onPointerMove = (event: PointerEvent) => {
      const bounds = host.getBoundingClientRect();
      pointer.x = ((event.clientX - bounds.left) / bounds.width - 0.5) * 2;
      pointer.y = ((event.clientY - bounds.top) / bounds.height - 0.5) * 2;
    };
    if (!reduceMotion) window.addEventListener("pointermove", onPointerMove, { passive: true });

    const onResize = () => {
      if (!host.clientWidth || !host.clientHeight) return;
      camera.aspect = host.clientWidth / host.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(host.clientWidth, host.clientHeight);
      material.uniforms["uScale"]!.value = renderer.getPixelRatio();
    };
    const resizeObserver = new ResizeObserver(onResize);
    resizeObserver.observe(host);

    let visible = true;
    const intersectionObserver = new IntersectionObserver(
      ([entry]) => {
        visible = entry?.isIntersecting ?? true;
      },
      { threshold: 0 },
    );
    intersectionObserver.observe(host);

    const clock = new THREE.Clock();
    const pulseRadii = new THREE.Vector3();
    let frame = 0;

    const draw = (elapsed: number) => {
      material.uniforms["uTime"]!.value = elapsed;

      for (let i = 0; i < 3; i++) {
        const offset = i * PULSE_GAP;
        const travelled = elapsed * PULSE_SPEED - offset * PULSE_SPEED;
        const radius = travelled <= 0 ? -1 : (travelled % PULSE_MAX) + 4;
        pulseRadii.setComponent(i, radius);

        const ring = rings[i]!;
        const ringMaterial = ring.material as THREE.MeshBasicMaterial;
        if (radius < 0) {
          ringMaterial.opacity = 0;
        } else {
          ring.scale.setScalar(radius);
          ringMaterial.opacity = 0.62 * (1 - Math.min(radius / PULSE_MAX, 1)) ** 1.4;
        }
      }
      material.uniforms["uPulses"]!.value.copy(pulseRadii);

      eased.x += (pointer.x - eased.x) * 0.045;
      eased.y += (pointer.y - eased.y) * 0.045;

      // Scrolling past the hero carries the camera forward into the field.
      const scrolled = Math.min(Math.max(window.scrollY / Math.max(host.clientHeight, 1), 0), 1);
      const dive = scrolled * scrolled * (3 - 2 * scrolled);
      camera.position.x = eased.x * 2.4;
      camera.position.y = 4.6 - eased.y * 1.1 - dive * 2.6;
      camera.position.z = 14 - dive * 11;
      camera.lookAt(0, 0.4 - dive * 0.3, -5 - dive * 9);

      renderer.render(scene, camera);
    };

    if (reduceMotion) {
      draw(1.2);
    } else {
      const loop = () => {
        frame = requestAnimationFrame(loop);
        if (!visible || document.hidden) return;
        draw(clock.getElapsedTime());
      };
      frame = requestAnimationFrame(loop);
    }

    return () => {
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      window.removeEventListener("pointermove", onPointerMove);
      geometry.dispose();
      material.dispose();
      ringGeometry.dispose();
      rings.forEach((ring) => (ring.material as THREE.MeshBasicMaterial).dispose());
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return <div ref={hostRef} aria-hidden="true" className={className} />;
}
