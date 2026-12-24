import * as THREE from "three";

/**
 * A faceted crystal split into chunks for the hero's exploded view.
 *
 * The gem is a jittered, stretched icosphere. Its faces are grouped into
 * chunks by direction, and each chunk becomes a solid shard: its outer facets
 * plus "cut" faces running to the centre. The neon cracks are exactly the
 * edges where two chunks meet, so they glow on the whole crystal and then
 * become the rims of the shards when it comes apart.
 */

export interface Shard {
  geometry: THREE.BufferGeometry;
  /** Where the shard sits when the crystal is whole. */
  pivot: THREE.Vector3;
  /** Unit vector it flies out along. */
  dir: THREE.Vector3;
  /** Crack edges on this shard's rim, as line-segment positions (local). */
  cracks: Float32Array;
  /** Facet edges inside the shard, for a faint wireframe (local). */
  facets: Float32Array;
}

const STRETCH = 1.55;

function seeded(seed: number) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const keyOf = (v: THREE.Vector3) => `${v.x.toFixed(4)},${v.y.toFixed(4)},${v.z.toFixed(4)}`;

export function buildShards(chunkCount = 9, seed = 11): Shard[] {
  const rand = seeded(seed);
  const ico = new THREE.IcosahedronGeometry(1, 1);
  const raw = ico.getAttribute("position");

  // Jitter each unique corner once so neighbouring faces still meet.
  const moved = new Map<string, THREE.Vector3>();
  const corners: { p: THREE.Vector3; k: string }[] = [];
  for (let i = 0; i < raw.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(raw, i);
    const k = keyOf(v);
    if (!moved.has(k)) {
      const p = v.clone().multiplyScalar(0.84 + rand() * 0.32);
      p.y *= STRETCH;
      moved.set(k, p);
    }
    corners.push({ p: moved.get(k)!, k });
  }
  ico.dispose();

  // Chunk directions spread evenly over the sphere, with a little wobble.
  const dirs: THREE.Vector3[] = [];
  for (let i = 0; i < chunkCount; i++) {
    const y = 1 - ((i + 0.5) / chunkCount) * 2;
    const r = Math.sqrt(1 - y * y);
    const t = i * 2.399963 + rand() * 0.6;
    dirs.push(new THREE.Vector3(Math.cos(t) * r, y, Math.sin(t) * r).normalize());
  }

  type Face = { a: number; b: number; c: number; chunk: number };
  const faces: Face[] = [];
  for (let f = 0; f < corners.length / 3; f++) {
    const [a, b, c] = [f * 3, f * 3 + 1, f * 3 + 2];
    const centroid = new THREE.Vector3()
      .add(corners[a]!.p)
      .add(corners[b]!.p)
      .add(corners[c]!.p)
      .divideScalar(3);
    centroid.y /= STRETCH;
    centroid.normalize();
    let best = 0;
    let bestDot = -Infinity;
    dirs.forEach((d, i) => {
      const dot = d.dot(centroid);
      if (dot > bestDot) {
        bestDot = dot;
        best = i;
      }
    });
    faces.push({ a, b, c, chunk: best });
  }

  // Which chunks touch each edge.
  const edgeChunks = new Map<string, Set<number>>();
  const edgeKey = (i: number, j: number) => [corners[i]!.k, corners[j]!.k].sort().join("|");
  for (const face of faces) {
    for (const [i, j] of [
      [face.a, face.b],
      [face.b, face.c],
      [face.c, face.a],
    ] as const) {
      const k = edgeKey(i, j);
      if (!edgeChunks.has(k)) edgeChunks.set(k, new Set());
      edgeChunks.get(k)!.add(face.chunk);
    }
  }

  const shards: Shard[] = [];
  for (let chunk = 0; chunk < chunkCount; chunk++) {
    const own = faces.filter((f) => f.chunk === chunk);
    if (own.length === 0) continue;

    // Pivot: halfway between the centre and the middle of the outer facets.
    const pivot = new THREE.Vector3();
    for (const f of own) pivot.add(corners[f.a]!.p).add(corners[f.b]!.p).add(corners[f.c]!.p);
    pivot.divideScalar(own.length * 3).multiplyScalar(0.5);

    const outer: number[] = [];
    const cut: number[] = [];
    const cracks: number[] = [];
    const facets: number[] = [];
    const push = (list: number[], v: THREE.Vector3) =>
      list.push(v.x - pivot.x, v.y - pivot.y, v.z - pivot.z);
    const origin = new THREE.Vector3();

    for (const f of own) {
      const [pa, pb, pc] = [corners[f.a]!.p, corners[f.b]!.p, corners[f.c]!.p];
      push(outer, pa);
      push(outer, pb);
      push(outer, pc);
      for (const [i, j] of [
        [f.a, f.b],
        [f.b, f.c],
        [f.c, f.a],
      ] as const) {
        const [pi, pj] = [corners[i]!.p, corners[j]!.p];
        const isRim = edgeChunks.get(edgeKey(i, j))!.size > 1;
        if (isRim) {
          // The cut face from this rim edge down to the centre.
          push(cut, origin);
          push(cut, pj);
          push(cut, pi);
          push(cracks, pi);
          push(cracks, pj);
        } else {
          push(facets, pi);
          push(facets, pj);
        }
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute([...outer, ...cut], 3));
    geometry.addGroup(0, outer.length / 3, 0);
    geometry.addGroup(outer.length / 3, cut.length / 3, 1);
    geometry.computeVertexNormals();

    shards.push({
      geometry,
      pivot,
      dir: pivot.clone().normalize(),
      cracks: new Float32Array(cracks),
      facets: new Float32Array(facets),
    });
  }
  return shards;
}
