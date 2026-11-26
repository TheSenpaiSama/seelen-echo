// Terrain-Mesh (exakt passend zur Kollision), Wasser-Shader, Vegetation (instanziert, windanimiert) und Gras.
import * as THREE from 'three';
import { Heightfield, GRID, CELL } from './heightfield';
import { HALF, POIS, type Biome } from './mapdata';
import { Tex } from '../render/textures';
import { GeoBuilder } from '../render/builder';
import { addWind, materials } from '../render/materials';
import { Rng, smoothstep } from '../core/math';
import type { CollisionWorld } from './collision';

const BIOME_COLORS: Record<Biome, [string, string]> = {
  ocean: ['#c9b98a', '#a8956a'], beach: ['#f1dca7', '#e6c98d'], plains: ['#7fbf4d', '#9fcf5a'], forest: ['#4f9a3a', '#5fae3a'],
  farm: ['#a6c95a', '#c5d46b'], mountain: ['#8d877c', '#a29b8e'], snow: ['#f4f7fb', '#e6edf5'], desert: ['#e8c48a', '#f0d29c'],
  swamp: ['#5f7a45', '#6f8250'], city: ['#9aa0a6', '#a9aeb3'], river: ['#b9a67a', '#a08f68'],
};

export function buildTerrain(hf: Heightfield): THREE.Mesh {
  const n = GRID;
  const pos = new Float32Array(n * n * 3);
  const col = new Float32Array(n * n * 3);
  const uv = new Float32Array(n * n * 2);
  const c = new THREE.Color(), c2 = new THREE.Color(), rock = new THREE.Color('#8a8378'), road = new THREE.Color('#6d6a66'), sand = new THREE.Color('#efd9a3'), wet = new THREE.Color('#6b6a52');
  const nrm = { x: 0, y: 1, z: 0 };
  for (let iz = 0; iz < n; iz++) for (let ix = 0; ix < n; ix++) {
    const i = iz * n + ix;
    const x = -HALF + ix * CELL, z = -HALF + iz * CELL, h = hf.heights[i];
    pos[i * 3] = x; pos[i * 3 + 1] = h; pos[i * 3 + 2] = z;
    uv[i * 2] = x / 8; uv[i * 2 + 1] = z / 8;
    const b = hf.biomes[i];
    const [a, bb] = BIOME_COLORS[b];
    const v = hf.noise.fbm(x / 40, z / 40, 3) * 0.5 + 0.5;
    c.set(a).lerp(c2.set(bb), v);
    // Felder: Streifenmuster
    if (b === 'farm') {
      const stripe = Math.sin((x * 0.7 + z * 0.25) * 0.35) > 0.2 ? 1 : 0;
      const patch = hf.noise.noise(x / 70, z / 70);
      if (patch > 0.1) c.lerp(c2.set(stripe ? '#d8c060' : '#b9a24a'), 0.6);
    }
    hf.normalAt(x, z, nrm);
    const slope = 1 - nrm.y;
    if (b !== 'snow' && b !== 'city') c.lerp(rock, smoothstep(0.18, 0.4, slope));
    if (h < 1.2 && h > -0.5 && b !== 'swamp') c.lerp(sand, smoothstep(1.2, 0.2, h) * 0.8);
    if (h <= -0.5) c.lerp(wet, 0.3);
    const r = hf.road[i];
    if (r > 0) c.lerp(road, r * (b === 'city' ? 1 : 0.85));
    // Leichter Höhennebel für Tiefe
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  const idx: number[] = [];
  for (let iz = 0; iz < n - 1; iz++) for (let ix = 0; ix < n - 1; ix++) {
    const a = iz * n + ix, b = (iz + 1) * n + ix, cc = (iz + 1) * n + ix + 1, d = iz * n + ix + 1;
    idx.push(a, b, d, b, cc, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  const tex = Tex.ground();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: tex, roughness: 0.95, metalness: 0 });
  const mesh = new THREE.Mesh(g, mat);
  mesh.receiveShadow = true;
  mesh.name = 'terrain';
  mesh.matrixAutoUpdate = false;
  return mesh;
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
  const geo = new THREE.PlaneGeometry(HALF * 2 + 4000, HALF * 2 + 4000, 120, 120);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0;
  mesh.renderOrder = 2;
  mesh.name = 'water';
  return { mesh, uniforms: mat.uniforms };
}

// ---------------------------------------------------------------- Vegetation
type TreeKind = 'oak' | 'pine' | 'palm' | 'cactus' | 'dead' | 'birch' | 'bush' | 'snowpine';

function treeGeometry(kind: TreeKind): { wood: THREE.BufferGeometry; leaf: THREE.BufferGeometry | null; height: number; trunkR: number } {
  const wood = new GeoBuilder(), leaf = new GeoBuilder();
  let height = 8, trunkR = 0.35;
  switch (kind) {
    case 'oak':
      wood.cyl(0.28, 0.45, 4.2, '#6b4426', { pos: [0, 2.1, 0], seg: 8 });
      wood.cyl(0.12, 0.18, 2, '#6b4426', { pos: [0.6, 3.8, 0], rot: [0, 0, -0.7], seg: 6 });
      leaf.add(new THREE.IcosahedronGeometry(2.6, 1), '#4f9a3a', { pos: [0, 5.8, 0], gradient: '#7cc24f' });
      leaf.add(new THREE.IcosahedronGeometry(1.9, 1), '#4f9a3a', { pos: [1.5, 5.0, 0.6], gradient: '#7cc24f' });
      leaf.add(new THREE.IcosahedronGeometry(1.8, 1), '#468a33', { pos: [-1.3, 5.2, -0.7], gradient: '#6fb648' });
      leaf.add(new THREE.IcosahedronGeometry(1.6, 1), '#5aa840', { pos: [0.2, 7.0, 0.3], gradient: '#86cc57' });
      height = 8.5; break;
    case 'birch':
      wood.cyl(0.16, 0.24, 6, '#efeae0', { pos: [0, 3, 0], seg: 8 });
      for (let i = 0; i < 4; i++) wood.cyl(0.17, 0.17, 0.12, '#2a2a2a', { pos: [0, 1 + i * 1.3, 0], seg: 8 });
      leaf.add(new THREE.IcosahedronGeometry(1.8, 1), '#8fc94a', { pos: [0, 6.6, 0], scale: [1, 1.5, 1], gradient: '#b8e06a' });
      leaf.add(new THREE.IcosahedronGeometry(1.2, 1), '#8fc94a', { pos: [0.7, 5.4, 0.3], gradient: '#b8e06a' });
      height = 9; trunkR = 0.22; break;
    case 'pine':
    case 'snowpine': {
      wood.cyl(0.22, 0.38, 3, '#5a3a22', { pos: [0, 1.5, 0], seg: 7 });
      const c1 = kind === 'pine' ? '#2f6b3a' : '#3d6b4a', c2 = kind === 'pine' ? '#3f8a48' : '#e8eef4';
      leaf.cone(2.6, 3.4, c1, { pos: [0, 3.6, 0], seg: 9, gradient: c2 });
      leaf.cone(2.1, 3.0, c1, { pos: [0, 5.4, 0], seg: 9, gradient: c2 });
      leaf.cone(1.5, 2.6, c1, { pos: [0, 7.1, 0], seg: 9, gradient: c2 });
      leaf.cone(0.9, 2.0, c1, { pos: [0, 8.5, 0], seg: 9, gradient: c2 });
      height = 9.5; trunkR = 0.3; break;
    }
    case 'palm': {
      for (let i = 0; i < 6; i++) wood.cyl(0.24 - i * 0.015, 0.27 - i * 0.015, 1.3, i % 2 ? '#a07a4a' : '#8a6a40', { pos: [i * 0.12, 0.65 + i * 1.25, 0], rot: [0, 0, -0.08], seg: 7 });
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        const g = new THREE.PlaneGeometry(1.0, 4.2, 1, 4);
        const p = g.attributes.position as THREE.BufferAttribute;
        for (let k = 0; k < p.count; k++) { const y = p.getY(k) + 2.1; p.setZ(k, -y * y * 0.07); p.setX(k, p.getX(k) * (1 - Math.abs(y - 2.1) / 2.6)); }
        g.translate(0, 2.1, 0); g.rotateX(-1.25); g.rotateY(a);
        leaf.add(g, '#4f9a3a', { pos: [0.7, 7.7, 0], gradient: '#7cc24f' });
      }
      leaf.sphere(0.35, '#6b4a26', { pos: [0.75, 7.5, 0.2] });
      height = 8.5; trunkR = 0.28; break;
    }
    case 'cactus':
      leaf.capsule(0.45, 3, '#4f8a3a', { pos: [0, 2, 0] });
      leaf.capsule(0.3, 1.2, '#4f8a3a', { pos: [0.75, 2.6, 0], rot: [0, 0, 0] });
      leaf.capsule(0.3, 0.6, '#4f8a3a', { pos: [0.5, 1.9, 0], rot: [0, 0, Math.PI / 2] });
      leaf.capsule(0.28, 1.0, '#4f8a3a', { pos: [-0.7, 3.0, 0] });
      leaf.capsule(0.28, 0.5, '#4f8a3a', { pos: [-0.45, 2.4, 0], rot: [0, 0, Math.PI / 2] });
      leaf.sphere(0.2, '#ff5fa2', { pos: [0, 3.95, 0] });
      height = 4; trunkR = 0.45; break;
    case 'dead':
      wood.cyl(0.2, 0.4, 5, '#5a5040', { pos: [0, 2.5, 0], seg: 7 });
      wood.cyl(0.08, 0.14, 2.6, '#5a5040', { pos: [0.8, 4.2, 0], rot: [0, 0, -0.9], seg: 5 });
      wood.cyl(0.07, 0.12, 2.2, '#5a5040', { pos: [-0.7, 3.6, 0.3], rot: [0.3, 0, 0.9], seg: 5 });
      wood.cyl(0.06, 0.1, 1.6, '#5a5040', { pos: [0.1, 5.4, -0.5], rot: [-0.6, 0, 0.2], seg: 5 });
      leaf.add(new THREE.IcosahedronGeometry(0.8, 0), '#6f7a4a', { pos: [1.6, 5.0, 0], scale: [1, 0.5, 1] });
      height = 6; trunkR = 0.3; break;
    case 'bush':
      leaf.add(new THREE.IcosahedronGeometry(1.1, 1), '#4f9a3a', { pos: [0, 0.7, 0], gradient: '#7cc24f', scale: [1.2, 0.8, 1.1] });
      leaf.add(new THREE.IcosahedronGeometry(0.8, 1), '#5aa840', { pos: [0.7, 0.6, 0.3], gradient: '#86cc57' });
      leaf.add(new THREE.IcosahedronGeometry(0.7, 1), '#468a33', { pos: [-0.6, 0.5, -0.3], gradient: '#6fb648' });
      height = 1.6; trunkR = 0; break;
  }
  return { wood: wood.buildGeometry('paint') ?? new THREE.BufferGeometry(), leaf: leaf.buildGeometry('paint'), height, trunkR };
}

export interface VegetationResult { group: THREE.Group; count: number }

export function buildVegetation(hf: Heightfield, col: CollisionWorld, seed: number): VegetationResult {
  const rng = new Rng(seed);
  const group = new THREE.Group();
  group.name = 'vegetation';
  const kinds: TreeKind[] = ['oak', 'pine', 'palm', 'cactus', 'dead', 'birch', 'bush', 'snowpine'];
  const instances: Record<TreeKind, THREE.Matrix4[]> = { oak: [], pine: [], palm: [], cactus: [], dead: [], birch: [], bush: [], snowpine: [] };
  const geos = Object.fromEntries(kinds.map((k) => [k, treeGeometry(k)])) as Record<TreeKind, ReturnType<typeof treeGeometry>>;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);

  const pick = (b: Biome, x: number, z: number, h: number): TreeKind | null => {
    const moist = hf.moistAt(x, z);
    switch (b) {
      case 'forest': return rng.chance(0.65) ? (rng.chance(0.55) ? 'pine' : 'oak') : rng.chance(0.4) ? 'birch' : rng.chance(0.5) ? 'bush' : null;
      case 'plains': return moist > 0.55 && rng.chance(0.25) ? (rng.chance(0.6) ? 'oak' : 'birch') : rng.chance(0.06) ? 'bush' : null;
      case 'farm': return rng.chance(0.05) ? 'oak' : rng.chance(0.04) ? 'bush' : null;
      case 'mountain': return h < 60 && rng.chance(0.25) ? 'pine' : null;
      case 'snow': return rng.chance(0.08) ? 'snowpine' : null;
      case 'desert': return rng.chance(0.07) ? 'cactus' : rng.chance(0.015) ? 'dead' : null;
      case 'swamp': return rng.chance(0.3) ? 'dead' : rng.chance(0.2) ? 'bush' : rng.chance(0.15) ? 'oak' : null;
      case 'beach': return h > 0.8 && rng.chance(0.12) ? 'palm' : null;
      default: return null;
    }
  };

  const cell = 9;
  for (let z = -HALF + 10; z < HALF - 10; z += cell) {
    for (let x = -HALF + 10; x < HALF - 10; x += cell) {
      const px = x + rng.range(-cell * 0.45, cell * 0.45), pz = z + rng.range(-cell * 0.45, cell * 0.45);
      const h = hf.heightAt(px, pz);
      if (h < 0.4) continue;
      if (hf.roadAt(px, pz) > 0.1) continue;
      if (POIS.some((pp) => pp.style !== 'swamp' && pp.style !== 'lake' && Math.hypot(px - pp.x, pz - pp.z) < pp.r * (pp.style === 'village' ? 0.7 : 1.0))) continue;
      const b = hf.biomeAt(px, pz);
      if (b === 'city' || b === 'river' || b === 'ocean') continue;
      const kind = pick(b, px, pz, h);
      if (!kind) continue;
      // Nicht in Gebäude pflanzen
      if (!col.isFree(px, h, pz, 1.2, 3)) continue;
      const sc = rng.range(0.8, 1.25) * (kind === 'bush' ? rng.range(0.7, 1.3) : 1);
      q.setFromAxisAngle(up, rng.range(0, Math.PI * 2));
      s.set(sc, sc * rng.range(0.9, 1.15), sc);
      p.set(px, h - 0.2, pz);
      m.compose(p, q, s);
      instances[kind].push(m.clone());
      const g = geos[kind];
      if (g.trunkR > 0) col.addCyl(px, pz, g.trunkR * sc, h - 1, h + g.height * sc * 0.6, 'wood');
    }
  }

  // Pro Chunk ein InstancedMesh pro Art -> Frustum Culling greift
  const CH = 256;
  const woodMat = (materials().paint as THREE.MeshStandardMaterial).clone();
  const leafMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0 });
  addWind(leafMat, 1, 8);
  addWind(woodMat, 0.4, 8);
  let total = 0;
  for (const kind of kinds) {
    const list = instances[kind];
    total += list.length;
    const byChunk = new Map<string, THREE.Matrix4[]>();
    for (const mm of list) {
      p.setFromMatrixPosition(mm);
      const key = `${Math.floor(p.x / CH)},${Math.floor(p.z / CH)}`;
      let arr = byChunk.get(key);
      if (!arr) byChunk.set(key, (arr = []));
      arr.push(mm);
    }
    const g = geos[kind];
    for (const [, arr] of byChunk) {
      for (const [geo, mat] of [[g.wood, woodMat], [g.leaf, leafMat]] as const) {
        if (!geo || !geo.attributes.position) continue;
        const im = new THREE.InstancedMesh(geo, mat, arr.length);
        arr.forEach((mm, i) => im.setMatrixAt(i, mm));
        im.instanceMatrix.needsUpdate = true;
        im.castShadow = true;
        im.receiveShadow = true;
        im.computeBoundingSphere();
        group.add(im);
      }
    }
  }
  return { group, count: total };
}

/** Grashalme um die Kamera herum (wandern mit), windanimiert. */
export class GrassField {
  readonly mesh: THREE.InstancedMesh;
  private hf: Heightfield;
  private radius = 55;
  private lastX = Infinity;
  private lastZ = Infinity;
  private offsets: { x: number; z: number; s: number; r: number }[] = [];
  private tint = new THREE.Color();

  constructor(hf: Heightfield, count = 9000) {
    this.hf = hf;
    const blade = new THREE.BufferGeometry();
    const w = 0.06, h = 0.42;
    const verts = [-w, 0, 0, w, 0, 0, 0, h, 0, -w * 0.9, 0, 0.02, w * 0.9, 0, -0.02, 0.02, h * 0.85, 0.12];
    blade.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    blade.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0.6, 1, 0, 0.6, 1, 0, 1, 0.3, 0, 0.6, 1, 0, 0.6, 1, 0, 1, 0.3], 3));
    blade.setAttribute('color', new THREE.Float32BufferAttribute([0.18, 0.35, 0.1, 0.18, 0.35, 0.1, 0.5, 0.8, 0.3, 0.18, 0.35, 0.1, 0.18, 0.35, 0.1, 0.5, 0.8, 0.3], 3));
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 });
    addWind(mat, 2.2, 0.8);
    this.mesh = new THREE.InstancedMesh(blade, mat, count);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
    const rng = new Rng(99);
    for (let i = 0; i < count; i++) {
      this.offsets.push({ x: rng.range(0, this.radius * 2), z: rng.range(0, this.radius * 2), s: rng.range(0.55, 1.25), r: rng.range(0, Math.PI * 2) });
    }
  }

  update(cx: number, cz: number) {
    // Nur neu verteilen, wenn sich die Kamera merklich bewegt hat
    if (Math.hypot(cx - this.lastX, cz - this.lastZ) < 2.5) return;
    this.lastX = cx; this.lastZ = cz;
    const T = this.radius * 2;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    let n = 0;
    for (const o of this.offsets) {
      // Weltverankert: Halme liegen auf einer sich wiederholenden Kachel und springen nur an den Rändern
      const wx = o.x + T * Math.round((cx - o.x) / T), wz = o.z + T * Math.round((cz - o.z) / T);
      const b = this.hf.biomeAt(wx, wz);
      if (b !== 'plains' && b !== 'forest' && b !== 'farm' && b !== 'swamp') continue;
      const h = this.hf.heightAt(wx, wz);
      if (h < 0.5 || this.hf.roadAt(wx, wz) > 0.2) continue;
      q.setFromAxisAngle(up, o.r);
      const sc = o.s * (b === 'farm' ? 1.5 : b === 'swamp' ? 1.3 : 1);
      s.set(sc, sc, sc);
      p.set(wx, h - 0.05, wz);
      m.compose(p, q, s);
      this.mesh.setMatrixAt(n, m);
      this.tint.set(b === 'farm' ? '#d8c060' : b === 'swamp' ? '#7a8a50' : b === 'forest' ? '#6fae4a' : '#9fd060');
      this.mesh.setColorAt(n, this.tint);
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
