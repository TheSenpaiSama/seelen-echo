// Geometrie-Baukasten: sammelt Teile mit Farbe und Material und führt sie zu wenigen Meshes zusammen.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { materials, TILE, type MatKey } from './materials';

const _c = new THREE.Color();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();

/** Normalisiert eine Geometrie auf position/normal/uv/color, nicht-indiziert. */
export function prep(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation | THREE.Color, gradient?: { top: THREE.ColorRepresentation; bottom?: number }): THREE.BufferGeometry {
  let g = geo.index ? geo.toNonIndexed() : geo;
  for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(name)) g.deleteAttribute(name);
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  _c.set(color as THREE.ColorRepresentation);
  if (gradient) {
    g.computeBoundingBox();
    const bb = g.boundingBox!;
    const top = new THREE.Color(gradient.top);
    const pos = g.attributes.position;
    for (let i = 0; i < n; i++) {
      const t = (pos.getY(i) - bb.min.y) / Math.max(1e-4, bb.max.y - bb.min.y);
      const c = _c.clone().lerp(top, t);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
  } else {
    for (let i = 0; i < n; i++) { col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b; }
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

export interface PartOpts {
  pos?: [number, number, number];
  rot?: [number, number, number];
  scale?: [number, number, number] | number;
  mat?: MatKey;
  gradient?: THREE.ColorRepresentation;
}

export class GeoBuilder {
  private parts = new Map<MatKey, THREE.BufferGeometry[]>();

  add(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, o: PartOpts = {}): this {
    const g = prep(geo, color, o.gradient !== undefined ? { top: o.gradient } : undefined);
    _e.set(...(o.rot ?? [0, 0, 0]));
    _q.setFromEuler(_e);
    const sc = o.scale ?? 1;
    if (typeof sc === 'number') _s.set(sc, sc, sc); else _s.set(...sc);
    _p.set(...(o.pos ?? [0, 0, 0]));
    _m.compose(_p, _q, _s);
    g.applyMatrix4(_m);
    const key = o.mat ?? 'paint';
    let arr = this.parts.get(key);
    if (!arr) this.parts.set(key, (arr = []));
    arr.push(g);
    return this;
  }
  /** Bereits transformierte Geometrie direkt übernehmen. */
  addRaw(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, mat: MatKey = 'paint'): this {
    const g = prep(geo, color);
    let arr = this.parts.get(mat);
    if (!arr) this.parts.set(mat, (arr = []));
    arr.push(g);
    return this;
  }
  box(w: number, h: number, d: number, color: THREE.ColorRepresentation, o: PartOpts & { r?: number } = {}) {
    const r = o.r ?? Math.min(w, h, d) * 0.12;
    const geo = r > 0.001 ? new RoundedBoxGeometry(w, h, d, 2, Math.min(r, Math.min(w, h, d) / 2 - 1e-4)) : new THREE.BoxGeometry(w, h, d);
    return this.add(geo, color, o);
  }
  cyl(rt: number, rb: number, h: number, color: THREE.ColorRepresentation, o: PartOpts & { seg?: number; open?: boolean } = {}) {
    return this.add(new THREE.CylinderGeometry(rt, rb, h, o.seg ?? 12, 1, o.open ?? false), color, o);
  }
  sphere(r: number, color: THREE.ColorRepresentation, o: PartOpts & { w?: number; h?: number; phiLen?: number; thetaLen?: number } = {}) {
    return this.add(new THREE.SphereGeometry(r, o.w ?? 16, o.h ?? 12, 0, o.phiLen ?? Math.PI * 2, 0, o.thetaLen ?? Math.PI), color, o);
  }
  capsule(r: number, len: number, color: THREE.ColorRepresentation, o: PartOpts = {}) {
    return this.add(new THREE.CapsuleGeometry(r, len, 6, 12), color, o);
  }
  cone(r: number, h: number, color: THREE.ColorRepresentation, o: PartOpts & { seg?: number } = {}) {
    return this.add(new THREE.ConeGeometry(r, h, o.seg ?? 12), color, o);
  }
  torus(r: number, tube: number, color: THREE.ColorRepresentation, o: PartOpts & { arc?: number; seg?: number } = {}) {
    return this.add(new THREE.TorusGeometry(r, tube, 8, o.seg ?? 20, o.arc ?? Math.PI * 2), color, o);
  }
  lathe(points: [number, number][], color: THREE.ColorRepresentation, o: PartOpts & { seg?: number } = {}) {
    return this.add(new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), o.seg ?? 16), color, o);
  }

  isEmpty() { return this.parts.size === 0; }

  /** Erzeugt eine Gruppe mit einem Mesh pro Material. */
  build(opts: { castShadow?: boolean; receiveShadow?: boolean; materialOverride?: Partial<Record<MatKey, THREE.Material>> } = {}): THREE.Group {
    const group = new THREE.Group();
    const mats = materials();
    for (const [key, geos] of this.parts) {
      const merged = mergeGeometries(geos, false);
      if (!merged) continue;
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, opts.materialOverride?.[key] ?? mats[key]);
      mesh.castShadow = opts.castShadow ?? true;
      mesh.receiveShadow = opts.receiveShadow ?? true;
      mesh.name = key;
      group.add(mesh);
      for (const g of geos) g.dispose();
    }
    this.parts.clear();
    return group;
  }

  /** Liefert die zusammengeführte Geometrie für ein Material (für InstancedMesh). */
  buildGeometry(key: MatKey = 'paint'): THREE.BufferGeometry | null {
    const geos = this.parts.get(key);
    if (!geos) return null;
    const merged = mergeGeometries(geos, false);
    this.parts.delete(key);
    return merged;
  }
  geometryKeys() { return [...this.parts.keys()]; }
}

/**
 * Achsenparallele Box mit weltraumbezogenen UVs (Texturen kacheln in Metern, egal wie groß die Wand ist).
 */
export function worldBox(minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number, mat: MatKey, faces = 0b111111): THREE.BufferGeometry {
  const tile = TILE[mat] ?? 2;
  const pos: number[] = [], nor: number[] = [], uv: number[] = [];
  const quad = (p: number[][], n: number[], uvs: number[][]) => {
    const idx = [0, 1, 2, 0, 2, 3];
    for (const i of idx) { pos.push(...p[i]); nor.push(...n); uv.push(uvs[i][0] / tile, uvs[i][1] / tile); }
  };
  const x0 = minX, x1 = maxX, y0 = minY, y1 = maxY, z0 = minZ, z1 = maxZ;
  if (faces & 1) quad([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0], [[z1, y0], [z0, y0], [z0, y1], [z1, y1]].map(([u, v]) => [-u, v]));
  if (faces & 2) quad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], [[z0, y0], [z1, y0], [z1, y1], [z0, y1]]);
  if (faces & 4) quad([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0], [[x0, z1], [x1, z1], [x1, z0], [x0, z0]]);
  if (faces & 8) quad([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]);
  if (faces & 16) quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
  if (faces & 32) quad([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1], [[-x1, y0], [-x0, y0], [-x0, y1], [-x1, y1]]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

/** Sammelt statische Weltgeometrie pro Chunk und Material und erzeugt daraus gecullte Meshes. */
export class ChunkBatcher {
  private chunks = new Map<string, Map<MatKey, THREE.BufferGeometry[]>>();
  constructor(private chunkSize = 256) {}

  add(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, mat: MatKey, cx: number, cz: number) {
    const key = `${Math.floor(cx / this.chunkSize)},${Math.floor(cz / this.chunkSize)}`;
    let ch = this.chunks.get(key);
    if (!ch) this.chunks.set(key, (ch = new Map()));
    let arr = ch.get(mat);
    if (!arr) ch.set(mat, (arr = []));
    arr.push(prep(geo, color));
  }

  build(parent: THREE.Object3D, opts: { castShadow?: boolean } = {}): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    const mats = materials();
    for (const [, ch] of this.chunks) {
      for (const [mat, geos] of ch) {
        const merged = mergeGeometries(geos, false);
        for (const g of geos) g.dispose();
        if (!merged) continue;
        merged.computeBoundingSphere();
        const mesh = new THREE.Mesh(merged, mats[mat]);
        mesh.castShadow = opts.castShadow ?? mat !== 'glass';
        mesh.receiveShadow = true;
        mesh.matrixAutoUpdate = false;
        mesh.updateMatrix();
        parent.add(mesh);
        out.push(mesh);
      }
    }
    this.chunks.clear();
    return out;
  }
}
