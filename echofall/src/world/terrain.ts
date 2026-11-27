// Terrain in Kacheln mit Detailstufen, Wasser-Shader, stilisierte Vegetation (flauschige Kronen, LOD, Distanz-Culling,
// weiche Bodenschatten) und Gras. Ausgelegt auf Handys: wenige Draw Calls, wenige Dreiecke.
import * as THREE from 'three';
import { Heightfield, GRID, CELL } from './heightfield';
import { HALF, POIS, type Biome } from './mapdata';
import { makeStylized } from '../render/stylized';
import { prep } from '../render/builder';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng, smoothstep } from '../core/math';
import type { CollisionWorld } from './collision';

const BIOME_COLORS: Record<Biome, [string, string]> = {
  ocean: ['#c9b98a', '#b19c70'], beach: ['#f3dfae', '#ead19a'], plains: ['#86c552', '#a5d35e'], forest: ['#4f9a3c', '#64ac44'],
  farm: ['#a9cc5c', '#c9d670'], mountain: ['#958e82', '#aaa293'], snow: ['#f4f7fb', '#e8eef6'], desert: ['#ecc88e', '#f3d6a2'],
  swamp: ['#5e7c46', '#728653'], city: ['#a3a6aa', '#b3b5b8'], river: ['#bfae84', '#a8966d'],
};

export interface TerrainResult { group: THREE.Group; chunks: THREE.LOD[]; colorAt(x: number, z: number, out: THREE.Color): THREE.Color }

/**
 * Terrain als 8×8 Kacheln mit drei Detailstufen (volle, halbe, viertel Auflösung) und Schürzen gegen Ritzen.
 * sunVis(x, z) liefert die vorberechnete Sonnensichtbarkeit (Gebäudeschatten) je Rasterpunkt.
 */
export function buildTerrain(hf: Heightfield, sunVis: (x: number, z: number, y: number) => number): TerrainResult {
  const n = GRID;
  // Pro Rasterpunkt: Farbe, Materialanteile, Sonnensichtbarkeit
  const col = new Float32Array(n * n * 3), tmat = new Float32Array(n * n * 2), bake = new Float32Array(n * n), nor = new Float32Array(n * n * 3);
  const c = new THREE.Color(), c2 = new THREE.Color(), rock = new THREE.Color('#8f877b'), road = new THREE.Color('#77736c'), sand = new THREE.Color('#f0dba6'), wet = new THREE.Color('#5d6a55');
  const nrm = { x: 0, y: 1, z: 0 };
  for (let iz = 0; iz < n; iz++) for (let ix = 0; ix < n; ix++) {
    const i = iz * n + ix;
    const x = -HALF + ix * CELL, z = -HALF + iz * CELL, h = hf.heights[i];
    const b = hf.biomes[i];
    const [a, bb] = BIOME_COLORS[b];
    const v = hf.noise.fbm(x / 40, z / 40, 3) * 0.5 + 0.5;
    c.set(a).lerp(c2.set(bb), v);
    if (b === 'farm' && hf.noise.noise(x / 70, z / 70) > 0.1) c.lerp(c2.set(Math.sin((x * 0.7 + z * 0.25) * 0.35) > 0.2 ? '#dcc463' : '#b9a44c'), 0.6);
    hf.normalAt(x, z, nrm);
    nor[i * 3] = nrm.x; nor[i * 3 + 1] = nrm.y; nor[i * 3 + 2] = nrm.z;
    const slope = 1 - nrm.y;
    const rk = b === 'snow' || b === 'city' ? 0 : smoothstep(0.16, 0.38, slope) + (b === 'mountain' ? 0.25 : 0);
    c.lerp(rock, Math.min(1, rk));
    let sd = b === 'beach' || b === 'desert' ? 1 : 0;
    if (h < 1.2 && h > -0.5 && b !== 'swamp') { const t = smoothstep(1.2, 0.2, h) * 0.85; c.lerp(sand, t); sd = Math.max(sd, t); }
    if (h <= -0.5) c.lerp(wet, 0.35);
    const r = hf.road[i];
    if (r > 0) c.lerp(road, r * (b === 'city' ? 1 : 0.85));
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    tmat[i * 2] = Math.min(1, rk) * (1 - r); tmat[i * 2 + 1] = sd * (1 - r);
    bake[i] = sunVis(x, z, h);
  }
  const mat = makeStylized({ vertexColors: true, terrain: true, bake: true, rim: 0.25 });
  const group = new THREE.Group();
  group.name = 'terrain';
  const chunks: THREE.LOD[] = [];
  const CH = 8, cellsPer = (n - 1) / CH; // 48
  for (let cz = 0; cz < CH; cz++) for (let cx = 0; cx < CH; cx++) {
    const lod = new THREE.LOD();
    // Mittelpunkt der Kachel als LOD-Ursprung (Entfernung wird davon gemessen)
    const ox = -HALF + (cx + 0.5) * cellsPer * CELL, oz = -HALF + (cz + 0.5) * cellsPer * CELL;
    lod.position.set(ox, hf.heightAt(ox, oz), oz);
    lod.updateMatrix();
    for (const [step, dist] of [[1, 0], [2, 200], [4, 430]] as const) {
      lod.addLevel(chunkMesh(cx * cellsPer, cz * cellsPer, cellsPer, step, ox, lod.position.y, oz), dist);
    }
    lod.autoUpdate = true;
    group.add(lod);
    chunks.push(lod);
  }
  function chunkMesh(ox: number, oz: number, size: number, step: number, wx: number, wy: number, wz: number): THREE.Mesh {
    const m = size / step + 1;
    const verts = m * m + 4 * m; // + Schürze
    const P = new Float32Array(verts * 3), N = new Float32Array(verts * 3), C = new Float32Array(verts * 3), T = new Float32Array(verts * 2), B = new Float32Array(verts);
    const put = (k: number, gx: number, gz: number, drop: number) => {
      const i = gz * n + gx;
      P[k * 3] = -HALF + gx * CELL - wx; P[k * 3 + 1] = hf.heights[i] - drop - wy; P[k * 3 + 2] = -HALF + gz * CELL - wz;
      N[k * 3] = nor[i * 3]; N[k * 3 + 1] = nor[i * 3 + 1]; N[k * 3 + 2] = nor[i * 3 + 2];
      C[k * 3] = col[i * 3]; C[k * 3 + 1] = col[i * 3 + 1]; C[k * 3 + 2] = col[i * 3 + 2];
      T[k * 2] = tmat[i * 2]; T[k * 2 + 1] = tmat[i * 2 + 1]; B[k] = bake[i];
    };
    for (let z = 0; z < m; z++) for (let x = 0; x < m; x++) put(z * m + x, ox + x * step, oz + z * step, 0);
    const idx: number[] = [];
    for (let z = 0; z < m - 1; z++) for (let x = 0; x < m - 1; x++) {
      const a = z * m + x, b = (z + 1) * m + x, cc = (z + 1) * m + x + 1, d = z * m + x + 1;
      idx.push(a, b, d, b, cc, d);
    }
    // Schürzen an allen vier Rändern (verdecken Ritzen zwischen Detailstufen)
    let k = m * m;
    const edges: [number, number][][] = [[], [], [], []];
    for (let t = 0; t < m; t++) { edges[0].push([t, 0]); edges[1].push([t, m - 1]); edges[2].push([0, t]); edges[3].push([m - 1, t]); }
    for (let e = 0; e < 4; e++) {
      const start = k;
      for (const [x, z] of edges[e]) put(k++, ox + x * step, oz + z * step, 6);
      for (let t = 0; t < m - 1; t++) {
        const top0 = edges[e][t][1] * m + edges[e][t][0], top1 = edges[e][t + 1][1] * m + edges[e][t + 1][0];
        const b0 = start + t, b1 = start + t + 1;
        idx.push(top0, b0, top1, top1, b0, b1, top0, top1, b0, top1, b1, b0);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    g.setAttribute('color', new THREE.BufferAttribute(C, 3));
    g.setAttribute('tmat', new THREE.BufferAttribute(T, 2));
    g.setAttribute('bake', new THREE.BufferAttribute(B, 1));
    g.setIndex(idx);
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, mat);
    mesh.receiveShadow = true;
    return mesh;
  }
  const colorAt = (x: number, z: number, out: THREE.Color) => {
    const fx = Math.min(n - 1.001, Math.max(0, (x + HALF) / CELL)), fz = Math.min(n - 1.001, Math.max(0, (z + HALF) / CELL));
    const ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz;
    const i00 = (iz * n + ix) * 3, i10 = i00 + 3, i01 = i00 + n * 3, i11 = i01 + 3;
    const L = (k: number) => (col[i00 + k] * (1 - tx) + col[i10 + k] * tx) * (1 - tz) + (col[i01 + k] * (1 - tx) + col[i11 + k] * tx) * tz;
    return out.setRGB(L(0), L(1), L(2));
  };
  return { group, chunks, colorAt };
}

/** Höhen-Textur für Wasser-Shader (Tiefe -> Farbe, Schaum) und Minimap. */
export function heightTexture(hf: Heightfield): THREE.DataTexture {
  const data = new Float32Array(GRID * GRID);
  data.set(hf.heights);
  const t = new THREE.DataTexture(data, GRID, GRID, THREE.RedFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

export function buildWater(hf: Heightfield): { mesh: THREE.Mesh; uniforms: Record<string, THREE.IUniform> } {
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    uTime: { value: 0 }, uHeight: { value: heightTexture(hf) }, uHalf: { value: HALF },
    uSunDir: { value: new THREE.Vector3(0.4, 0.8, 0.3).normalize() }, uSunColor: { value: new THREE.Color('#fff4dd') },
    uDeep: { value: new THREE.Color('#1d6fa3') }, uShallow: { value: new THREE.Color('#3fd3c4') }, uSky: { value: new THREE.Color('#bfe3ff') },
    uRain: { value: 0 },
  }]);
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, fog: true, depthWrite: false,
    vertexShader: `
      uniform float uTime;
      varying vec3 vWorld;
      #include <fog_pars_vertex>
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        wp.y += sin(wp.x * 0.05 + uTime * 0.9) * 0.12 + cos(wp.z * 0.07 + uTime * 0.7) * 0.1;
        vWorld = wp.xyz;
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform float uTime; uniform sampler2D uHeight; uniform float uHalf; uniform vec3 uSunDir; uniform vec3 uSunColor;
      uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uSky; uniform float uRain;
      varying vec3 vWorld;
      #include <fog_pars_fragment>
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float noise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),u.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x), u.y); }
      void main() {
        vec2 uv = (vWorld.xz + uHalf) / (2.0 * uHalf);
        float ground = texture2D(uHeight, uv).r;
        float depth = max(0.0, -ground);
        vec2 p = vWorld.xz * 0.12;
        float n1 = noise(p + vec2(uTime * 0.35, uTime * 0.2));
        float n2 = noise(p * 2.3 - vec2(uTime * 0.25, -uTime * 0.31));
        vec3 nrm = normalize(vec3((n1 - 0.5) * 0.6 + (n2 - 0.5) * 0.4, 1.0, (n2 - 0.5) * 0.6 - (n1 - 0.5) * 0.3));
        if (uRain > 0.0) {
          vec2 rp = vWorld.xz * 1.6;
          float r = noise(rp + uTime * 4.0);
          nrm.xz += (r - 0.5) * 0.4 * uRain;
          nrm = normalize(nrm);
        }
        vec3 V = normalize(cameraPosition - vWorld);
        float fres = pow(1.0 - max(dot(V, nrm), 0.0), 3.0);
        vec3 col = mix(uShallow, uDeep, smoothstep(0.0, 9.0, depth));
        col = mix(col, uSky, fres * 0.55);
        vec3 H = normalize(uSunDir + V);
        float spec = pow(max(dot(nrm, H), 0.0), 140.0) * 1.6;
        col += uSunColor * spec;
        // Schaum am Ufer
        float foamBand = smoothstep(0.7, 0.05, depth);
        float wave = 0.5 + 0.5 * sin(depth * 9.0 - uTime * 2.2);
        float foam = foamBand * smoothstep(0.55, 0.85, noise(vWorld.xz * 0.9 + vec2(uTime * 0.5, 0.0)) * 0.7 + wave * 0.3);
        col = mix(col, vec3(1.0), clamp(foam, 0.0, 0.9));
        float alpha = mix(0.55, 0.92, smoothstep(0.0, 4.0, depth));
        alpha = max(alpha, foam * 0.9);
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const geo = new THREE.PlaneGeometry(HALF * 2 + 4000, HALF * 2 + 4000, 64, 64);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0;
  mesh.renderOrder = 2;
  mesh.name = 'water';
  return { mesh, uniforms: mat.uniforms };
}
// ---------------------------------------------------------------- Vegetation
type TreeKind = 'oak' | 'pine' | 'palm' | 'cactus' | 'dead' | 'birch' | 'bush' | 'snowpine';

/** Kleines Hilfswerkzeug zum Zusammensetzen einer Baumgeometrie mit Farben und surf (z = Laubanteil). */
class TreeKit {
  parts: THREE.BufferGeometry[] = [];
  private tmp = new THREE.Matrix4();
  add(g: THREE.BufferGeometry, color: THREE.ColorRepresentation, foliage: number, m?: THREE.Matrix4, top?: THREE.ColorRepresentation, fluffCenter?: THREE.Vector3, fluff = 0.75) {
    const p = prep(g, color, 'paint', top !== undefined ? { top } : undefined);
    if (m) p.applyMatrix4(m);
    const s = p.attributes.surf as THREE.BufferAttribute;
    for (let i = 0; i < s.count; i++) s.setXYZ(i, 0.04, 0, foliage);
    if (fluffCenter) {
      // Flauschige Normalen: von der Kronenmitte weg (weich wie Watte statt facettiert)
      const pos = p.attributes.position, nrm = p.attributes.normal;
      const v = new THREE.Vector3(), nn = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).sub(fluffCenter).normalize();
        nn.fromBufferAttribute(nrm, i).lerp(v, fluff).normalize();
        nrm.setXYZ(i, nn.x, nn.y, nn.z);
      }
    }
    this.parts.push(p);
    return this;
  }
  m(x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
    return this.tmp.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)).clone();
  }
  build(): THREE.BufferGeometry {
    const g = mergeGeometries(this.parts, false)!;
    g.deleteAttribute('pat');
    g.computeBoundingSphere();
    return g;
  }
}

function blob(r: number, detail = 1, seed = 1): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(r, detail);
  const p = g.attributes.position as THREE.BufferAttribute;
  const rng = new Rng(seed);
  const jit = new Map<string, number>();
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    let j = jit.get(key);
    if (j === undefined) { j = 1 + rng.range(-0.12, 0.1); jit.set(key, j); }
    p.setXYZ(i, p.getX(i) * j, p.getY(i) * j * 0.92, p.getZ(i) * j);
  }
  g.computeVertexNormals();
  return g;
}

/** Nahe (detailliert) und ferne (sehr einfache) Variante je Baumart. */
function treeGeometry(kind: TreeKind, far: boolean): { geo: THREE.BufferGeometry; height: number; trunkR: number; crownR: number; crownY: number } {
  const k = new TreeKit();
  const d = far ? 0 : 1;
  let height = 8, trunkR = 0.35, crownR = 3, crownY = 6;
  switch (kind) {
    case 'oak': {
      k.add(new THREE.CylinderGeometry(0.26, 0.48, 4.4, far ? 5 : 8), '#6e4a2c', 0, k.m(0, 2.2, 0), '#8a6040');
      if (!far) { k.add(new THREE.CylinderGeometry(0.09, 0.17, 2.2, 6), '#6e4a2c', 0, k.m(0.7, 3.9, 0.1, 0, 0, -0.75)); k.add(new THREE.CylinderGeometry(0.08, 0.15, 2.0, 6), '#6e4a2c', 0, k.m(-0.6, 4.1, -0.3, 0.3, 0, 0.8)); }
      const cc = new THREE.Vector3(0, 6.0, 0);
      const blobs: [number, number, number, number][] = far ? [[0, 6, 0, 3.1]] : [[0, 6.4, 0, 2.4], [1.5, 5.6, 0.6, 1.8], [-1.4, 5.7, -0.5, 1.9], [0.4, 5.3, -1.5, 1.7], [-0.4, 5.4, 1.5, 1.7], [0.2, 7.5, 0.2, 1.6], [1.1, 7.0, -0.8, 1.3]];
      blobs.forEach(([x, y, z, r], i) => k.add(blob(r, d, i + 3), '#3f8a34', 1, k.m(x, y, z), '#8fd05a', cc, 0.8));
      height = 8.5; crownR = 3; crownY = 6; break;
    }
    case 'birch': {
      const tg = new THREE.CylinderGeometry(0.15, 0.22, 6, far ? 5 : 8, far ? 1 : 6);
      k.add(tg, '#f1ede4', 0, k.m(0, 3, 0));
      if (!far) for (let i = 0; i < 5; i++) k.add(new THREE.CylinderGeometry(0.165, 0.165, 0.1, 8), '#2e2a26', 0, k.m(0, 0.8 + i * 1.1, 0));
      const cc = new THREE.Vector3(0, 6.3, 0);
      const blobs: [number, number, number, number][] = far ? [[0, 6.3, 0, 2]] : [[0, 6.8, 0, 1.5], [0.6, 5.8, 0.3, 1.2], [-0.5, 6.0, -0.3, 1.25], [0.1, 7.8, 0.1, 1.0], [-0.2, 5.2, 0.5, 1.0]];
      blobs.forEach(([x, y, z, r], i) => k.add(blob(r, d, i + 11), '#86c24a', 1, k.m(x, y, z, 0, 0, 0, 1, 1.25, 1), '#c6e77a', cc, 0.75));
      height = 9; trunkR = 0.2; crownR = 2; crownY = 6.3; break;
    }
    case 'pine': case 'snowpine': {
      const snow = kind === 'snowpine';
      k.add(new THREE.CylinderGeometry(0.2, 0.36, 3.2, far ? 5 : 7), '#5a3a22', 0, k.m(0, 1.6, 0));
      const tiers = far ? [[2.6, 5.6, 4.6]] : [[2.7, 3.2, 3.9], [2.2, 2.9, 5.6], [1.65, 2.6, 7.1], [1.0, 2.0, 8.5]];
      const cc = new THREE.Vector3(0, 6, 0);
      tiers.forEach(([r, h, y], i) => {
        const cone = new THREE.ConeGeometry(r, h, far ? 6 : 9, 1);
        // Hängender, gezackter Rand
        const p = cone.attributes.position as THREE.BufferAttribute;
        for (let j = 0; j < p.count; j++) if (p.getY(j) < -h / 2 + 0.01) { const a = Math.atan2(p.getZ(j), p.getX(j)); p.setY(j, p.getY(j) - 0.25 * (Math.sin(a * 9) * 0.5 + 0.5)); }
        cone.computeVertexNormals();
        k.add(cone, snow ? '#36594a' : '#2b6a3a', 1, k.m(0, y, 0, 0, i * 0.5, 0), snow ? '#eef4fa' : '#4f9a4c', cc, 0.45);
      });
      height = 9.5; trunkR = 0.3; crownR = 2.6; crownY = 5; break;
    }
    case 'palm': {
      for (let i = 0; i < (far ? 2 : 6); i++) {
        const segs = far ? 2 : 6, hseg = 7.6 / segs;
        k.add(new THREE.CylinderGeometry(0.22 - i * 0.012, 0.26 - i * 0.012, hseg, far ? 5 : 7), i % 2 ? '#b08a58' : '#957245', 0, k.m(i * 0.14, hseg / 2 + i * hseg, 0, 0, 0, -0.07));
      }
      const cc = new THREE.Vector3(0.8, 7.8, 0);
      const fronds = far ? 5 : 9;
      for (let i = 0; i < fronds; i++) {
        const a = (i / fronds) * Math.PI * 2;
        const g = new THREE.PlaneGeometry(1.1, 4.4, 1, far ? 2 : 6);
        const p = g.attributes.position as THREE.BufferAttribute;
        for (let j = 0; j < p.count; j++) { const y = p.getY(j) + 2.2; p.setZ(j, -y * y * 0.075); p.setX(j, p.getX(j) * Math.max(0.05, 1 - Math.abs(y - 1.9) / 2.6)); }
        g.translate(0, 2.2, 0); g.rotateX(-1.2); g.rotateY(a);
        k.add(g, '#3f8f35', 1, k.m(0.85, 7.8, 0), '#84cc52', cc, 0.3);
      }
      if (!far) for (let i = 0; i < 3; i++) k.add(new THREE.SphereGeometry(0.22, 8, 6), '#6b4a26', 0, k.m(0.85 + Math.cos(i * 2.1) * 0.25, 7.5, Math.sin(i * 2.1) * 0.25));
      height = 8.5; trunkR = 0.28; crownR = 3.5; crownY = 7.6; break;
    }
    case 'cactus': {
      const cc = new THREE.Vector3(0, 2, 0);
      k.add(new THREE.CapsuleGeometry(0.42, 3, far ? 2 : 4, far ? 6 : 10), '#4c8a3a', 0.3, k.m(0, 2, 0), '#6aa84a', cc, 0.1);
      if (!far) {
        k.add(new THREE.CapsuleGeometry(0.28, 1.1, 4, 8), '#4c8a3a', 0.3, k.m(0.78, 2.7, 0));
        k.add(new THREE.CapsuleGeometry(0.27, 0.6, 4, 8), '#4c8a3a', 0.3, k.m(0.5, 2.0, 0, 0, 0, Math.PI / 2));
        k.add(new THREE.CapsuleGeometry(0.26, 0.9, 4, 8), '#4c8a3a', 0.3, k.m(-0.72, 3.1, 0));
        k.add(new THREE.CapsuleGeometry(0.25, 0.5, 4, 8), '#4c8a3a', 0.3, k.m(-0.46, 2.5, 0, 0, 0, Math.PI / 2));
        k.add(new THREE.SphereGeometry(0.2, 8, 6), '#ff6fae', 0, k.m(0, 3.95, 0));
      }
      height = 4; trunkR = 0.45; crownR = 0.8; crownY = 2; break;
    }
    case 'dead': {
      k.add(new THREE.CylinderGeometry(0.18, 0.4, 5, far ? 5 : 7), '#5d5444', 0, k.m(0, 2.5, 0));
      if (!far) {
        k.add(new THREE.CylinderGeometry(0.07, 0.14, 2.6, 5), '#5d5444', 0, k.m(0.8, 4.2, 0, 0, 0, -0.9));
        k.add(new THREE.CylinderGeometry(0.06, 0.12, 2.2, 5), '#5d5444', 0, k.m(-0.7, 3.6, 0.3, 0.3, 0, 0.9));
        k.add(blob(0.7, 0, 5), '#6f7a4a', 1, k.m(1.6, 5, 0, 0, 0, 0, 1, 0.5, 1));
      }
      height = 6; trunkR = 0.3; crownR = 1.4; crownY = 4; break;
    }
    case 'bush': {
      const cc = new THREE.Vector3(0, 0.6, 0);
      const blobs: [number, number, number, number][] = far ? [[0, 0.7, 0, 1.2]] : [[0, 0.75, 0, 1.05], [0.75, 0.55, 0.3, 0.75], [-0.65, 0.5, -0.3, 0.7], [0.1, 0.5, 0.8, 0.6]];
      blobs.forEach(([x, y, z, r], i) => k.add(blob(r, d, 20 + i), '#3f8a34', 1, k.m(x, y, z, 0, 0, 0, 1.15, 0.85, 1.1), '#86c955', cc, 0.85));
      height = 1.6; trunkR = 0; crownR = 1.3; crownY = 0.6; break;
    }
  }
  return { geo: k.build(), height, trunkR, crownR, crownY };
}

export interface Vegetation {
  group: THREE.Group;
  count: number;
  update(cam: THREE.Vector3): void;
}

/** Bäume pro 128-m-Kachel und Art; nahe Kacheln detailliert, mittlere einfach, ferne gar nicht. */
export function buildVegetation(hf: Heightfield, col: CollisionWorld, seed: number, sunDir: THREE.Vector3): Vegetation {
  const rng = new Rng(seed);
  const group = new THREE.Group();
  group.name = 'vegetation';
  const kinds: TreeKind[] = ['oak', 'pine', 'palm', 'cactus', 'dead', 'birch', 'bush', 'snowpine'];
  const near = Object.fromEntries(kinds.map((k) => [k, treeGeometry(k, false)])) as Record<TreeKind, ReturnType<typeof treeGeometry>>;
  const far = Object.fromEntries(kinds.map((k) => [k, treeGeometry(k, true)])) as Record<TreeKind, ReturnType<typeof treeGeometry>>;
  const pick = (b: Biome, x: number, z: number, h: number): TreeKind | null => {
    const moist = hf.moistAt(x, z);
    switch (b) {
      case 'forest': return rng.chance(0.62) ? (rng.chance(0.5) ? 'pine' : 'oak') : rng.chance(0.4) ? 'birch' : rng.chance(0.55) ? 'bush' : null;
      case 'plains': return moist > 0.55 && rng.chance(0.25) ? (rng.chance(0.6) ? 'oak' : 'birch') : rng.chance(0.07) ? 'bush' : null;
      case 'farm': return rng.chance(0.05) ? 'oak' : rng.chance(0.05) ? 'bush' : null;
      case 'mountain': return h < 60 && rng.chance(0.25) ? 'pine' : null;
      case 'snow': return rng.chance(0.08) ? 'snowpine' : null;
      case 'desert': return rng.chance(0.07) ? 'cactus' : rng.chance(0.015) ? 'dead' : null;
      case 'swamp': return rng.chance(0.3) ? 'dead' : rng.chance(0.22) ? 'bush' : rng.chance(0.15) ? 'oak' : null;
      case 'beach': return h > 0.8 && rng.chance(0.12) ? 'palm' : null;
      default: return null;
    }
  };
  interface Inst { m: THREE.Matrix4; c: THREE.Color; x: number; z: number; y: number; s: number; kind: TreeKind }
  const all: Inst[] = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const cell = 9;
  for (let z = -HALF + 10; z < HALF - 10; z += cell) for (let x = -HALF + 10; x < HALF - 10; x += cell) {
    const px = x + rng.range(-cell * 0.45, cell * 0.45), pz = z + rng.range(-cell * 0.45, cell * 0.45);
    const h = hf.heightAt(px, pz);
    if (h < 0.4 || hf.roadAt(px, pz) > 0.1) continue;
    if (POIS.some((pp) => pp.style !== 'swamp' && pp.style !== 'lake' && Math.hypot(px - pp.x, pz - pp.z) < pp.r * (pp.style === 'village' ? 0.7 : 1.0))) continue;
    const b = hf.biomeAt(px, pz);
    if (b === 'city' || b === 'river' || b === 'ocean') continue;
    const kind = pick(b, px, pz, h);
    if (!kind || !col.isFree(px, h, pz, 1.2, 3)) continue;
    const sc = rng.range(0.8, 1.25) * (kind === 'bush' ? rng.range(0.7, 1.3) : 1);
    q.setFromAxisAngle(up, rng.range(0, Math.PI * 2));
    s.set(sc, sc * rng.range(0.9, 1.15), sc);
    p.set(px, h - 0.15, pz);
    m.compose(p, q, s);
    const hue = rng.range(-0.035, 0.035), lit = rng.range(0.88, 1.1);
    all.push({ m: m.clone(), c: new THREE.Color().setHSL(0, 0, lit).offsetHSL(hue, 0, 0), x: px, z: pz, y: h, s: sc, kind });
    const g = near[kind];
    if (g.trunkR > 0) col.addCyl(px, pz, g.trunkR * sc, h - 1, h + g.height * sc * 0.6, 'wood');
  }
  const mat = makeStylized({ vertexColors: true, surf: true, foliage: true, wind: 1, windRef: 8, side: THREE.DoubleSide, rim: 0.7 });
  // Kacheln
  const CH = 128;
  interface Chunk { cx: number; cz: number; nearMeshes: THREE.InstancedMesh[]; farMeshes: THREE.InstancedMesh[] }
  const chunkMap = new Map<string, Inst[]>();
  for (const it of all) {
    const key = `${Math.floor(it.x / CH)},${Math.floor(it.z / CH)}`;
    let a = chunkMap.get(key);
    if (!a) chunkMap.set(key, (a = []));
    a.push(it);
  }
  const chunks: Chunk[] = [];
  for (const [key, list] of chunkMap) {
    const [ix, iz] = key.split(',').map(Number);
    const ch: Chunk = { cx: (ix + 0.5) * CH, cz: (iz + 0.5) * CH, nearMeshes: [], farMeshes: [] };
    for (const kind of kinds) {
      const items = list.filter((i) => i.kind === kind);
      if (!items.length) continue;
      for (const [set, dst] of [[near, ch.nearMeshes], [far, ch.farMeshes]] as const) {
        const im = new THREE.InstancedMesh(set[kind].geo, mat, items.length);
        items.forEach((it, i) => { im.setMatrixAt(i, it.m); im.setColorAt(i, it.c); });
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
        im.castShadow = false; im.receiveShadow = true;
        im.computeBoundingSphere();
        im.visible = false;
        group.add(im);
        dst.push(im);
      }
    }
    chunks.push(ch);
  }
  // Weiche Bodenschatten unter den Kronen (ein einziges InstancedMesh)
  const shadowTex = (() => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const g = cv.getContext('2d')!;
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.32)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(cv);
  })();
  const sgeo = new THREE.PlaneGeometry(1, 1); sgeo.rotateX(-Math.PI / 2);
  const smat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, color: 0x1a2440, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const shadows = new THREE.InstancedMesh(sgeo, smat, all.length);
  const nrm = { x: 0, y: 1, z: 0 };
  all.forEach((it, i) => {
    const g = near[it.kind];
    const off = (g.crownY * it.s) / Math.max(0.3, sunDir.y);
    const sx = it.x - sunDir.x * off * 0.55, sz = it.z - sunDir.z * off * 0.55;
    const gy = hf.heightAt(sx, sz);
    hf.normalAt(sx, sz, nrm);
    const r = g.crownR * it.s * 2.1;
    q.setFromUnitVectors(up, new THREE.Vector3(nrm.x, nrm.y, nrm.z));
    m.compose(new THREE.Vector3(sx, gy + 0.08, sz), q, new THREE.Vector3(r * 1.25, 1, r));
    shadows.setMatrixAt(i, m);
  });
  shadows.instanceMatrix.needsUpdate = true;
  shadows.computeBoundingSphere();
  shadows.frustumCulled = false;
  shadows.renderOrder = 1;
  group.add(shadows);

  return {
    group, count: all.length,
    update(cam: THREE.Vector3) {
      for (const c of chunks) {
        const d = Math.hypot(c.cx - cam.x, c.cz - cam.z);
        const showNear = d < 170, showFar = !showNear && d < 520;
        for (const im of c.nearMeshes) im.visible = showNear;
        for (const im of c.farMeshes) im.visible = showFar;
      }
    },
  };
}

/** Grasbüschel um die Kamera herum (weltverankert), Farbe aus dem Boden, windanimiert, zum Rand hin kleiner. */
export class GrassField {
  readonly mesh: THREE.InstancedMesh;
  private hf: Heightfield;
  private radius = 30;
  private lastX = Infinity;
  private lastZ = Infinity;
  private offsets: { x: number; z: number; s: number; r: number }[] = [];
  private tint = new THREE.Color();

  constructor(hf: Heightfield, count: number, private colorAt: (x: number, z: number, out: THREE.Color) => THREE.Color) {
    this.hf = hf;
    // Ein Büschel = 5 gebogene Halme mit je 2 Segmenten
    const pos: number[] = [], col: number[] = [], nor: number[] = [];
    const rng = new Rng(7);
    for (let b = 0; b < 5; b++) {
      const a = (b / 5) * Math.PI * 2 + rng.range(-0.3, 0.3);
      const ox = Math.cos(a) * 0.09, oz = Math.sin(a) * 0.09;
      const h = rng.range(0.28, 0.5), w = rng.range(0.045, 0.07);
      const lean = rng.range(0.08, 0.2);
      const dx = Math.cos(a) * lean, dz = Math.sin(a) * lean;
      const px = -Math.sin(a), pz = Math.cos(a); // Breitenrichtung
      const P = (t: number, side: number) => {
        const ww = w * (1 - t) * side;
        return [ox + dx * t * t + px * ww, h * t, oz + dz * t * t + pz * ww];
      };
      const v = [P(0, -1), P(0, 1), P(0.55, -1), P(0.55, 1), P(1, 0)];
      const c = [0.78, 0.78, 1.0, 1.0, 1.32];
      for (const [i, j, k] of [[0, 1, 2], [1, 3, 2], [2, 3, 4]]) for (const q of [i, j, k]) {
        pos.push(...v[q]);
        const cc = c[q];
        col.push(cc, cc * 1.02, cc * (q === 4 ? 0.9 : 1));
        nor.push(0, 1, 0);
      }
    }
    const blade = new THREE.BufferGeometry();
    blade.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    blade.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    blade.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const mat = makeStylized({ vertexColors: true, foliage: true, wind: 2.2, windRef: 0.5, side: THREE.DoubleSide, rim: 0.15 });
    this.mesh = new THREE.InstancedMesh(blade, mat, Math.max(1, count));
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.count = 0;
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, count) * 3), 3);
    const r2 = new Rng(99);
    for (let i = 0; i < count; i++) this.offsets.push({ x: r2.range(0, this.radius * 2), z: r2.range(0, this.radius * 2), s: r2.range(0.7, 1.3), r: r2.range(0, Math.PI * 2) });
  }

  update(cx: number, cz: number) {
    if (!this.offsets.length || Math.hypot(cx - this.lastX, cz - this.lastZ) < 2.5) return;
    this.lastX = cx; this.lastZ = cz;
    const T = this.radius * 2;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    let n = 0;
    for (const o of this.offsets) {
      const wx = o.x + T * Math.round((cx - o.x) / T), wz = o.z + T * Math.round((cz - o.z) / T);
      const b = this.hf.biomeAt(wx, wz);
      if (b !== 'plains' && b !== 'forest' && b !== 'farm' && b !== 'swamp') continue;
      const h = this.hf.heightAt(wx, wz);
      if (h < 0.5 || this.hf.roadAt(wx, wz) > 0.2) continue;
      // Grasflecken statt gleichmäßiger Teppich
      const patch = this.hf.noise.noise(wx / 9, wz / 9);
      if (patch < -0.35) continue;
      const edge = 1 - smoothstep(this.radius * 0.6, this.radius, Math.hypot(wx - cx, wz - cz));
      if (edge <= 0.03) continue;
      q.setFromAxisAngle(up, o.r);
      const sc = o.s * (b === 'farm' ? 1.35 : b === 'swamp' ? 1.25 : 1) * (0.55 + 0.45 * edge) * (0.8 + patch * 0.35);
      s.set(sc, sc * edge, sc);
      p.set(wx, h - 0.03, wz);
      m.compose(p, q, s);
      this.mesh.setMatrixAt(n, m);
      this.colorAt(wx, wz, this.tint);
      this.mesh.setColorAt(n, this.tint);
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
