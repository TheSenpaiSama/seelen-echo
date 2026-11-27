// Geometrie-Baukasten: sammelt Teile mit Farbe und Oberflächenart und führt sie zu EINEM Mesh zusammen.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { objectMaterial, worldMaterial, SURFACE, type MatKey } from './materials';

const _c = new THREE.Color();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();

/** Normalisiert eine Geometrie auf position/normal/color/surf/pat (nicht indiziert). */
export function prep(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation | THREE.Color, mat: MatKey = 'paint', gradient?: { top: THREE.ColorRepresentation }): THREE.BufferGeometry {
  let g = geo.index ? geo.toNonIndexed() : geo;
  for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(name)) g.deleteAttribute(name);
  if (!g.attributes.normal) g.computeVertexNormals();
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  _c.set(color as THREE.ColorRepresentation);
  if (gradient) {
    g.computeBoundingBox();
    const bb = g.boundingBox!;
    const top = new THREE.Color(gradient.top);
    const pos = g.attributes.position;
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const t = (pos.getY(i) - bb.min.y) / Math.max(1e-4, bb.max.y - bb.min.y);
      c.copy(_c).lerp(top, t);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
  } else {
    for (let i = 0; i < n; i++) { col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b; }
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const sf = SURFACE[mat];
  const surf = new Float32Array(n * 3), pat = new Float32Array(n);
  for (let i = 0; i < n; i++) { surf[i * 3] = sf.gloss; surf[i * 3 + 1] = sf.emit; surf[i * 3 + 2] = sf.skin; pat[i] = sf.pat; }
  g.setAttribute('surf', new THREE.BufferAttribute(surf, 3));
  g.setAttribute('pat', new THREE.BufferAttribute(pat, 1));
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
  private parts: THREE.BufferGeometry[] = [];

  add(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, o: PartOpts = {}): this {
    const g = prep(geo, color, o.mat ?? 'paint', o.gradient !== undefined ? { top: o.gradient } : undefined);
    _e.set(...(o.rot ?? [0, 0, 0]));
    _q.setFromEuler(_e);
    const sc = o.scale ?? 1;
    if (typeof sc === 'number') _s.set(sc, sc, sc); else _s.set(...sc);
    _p.set(...(o.pos ?? [0, 0, 0]));
    _m.compose(_p, _q, _s);
    g.applyMatrix4(_m);
    this.parts.push(g);
    return this;
  }
  addRaw(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, mat: MatKey = 'paint'): this {
    this.parts.push(prep(geo, color, mat));
    return this;
  }
  box(w: number, h: number, d: number, color: THREE.ColorRepresentation, o: PartOpts & { r?: number } = {}) {
    const r = o.r ?? Math.min(w, h, d) * 0.12;
    const geo = r > 0.001 ? chamferBox(w, h, d, Math.min(r, Math.min(w, h, d) / 2 - 1e-4)) : new THREE.BoxGeometry(w, h, d);
    return this.add(geo, color, o);
  }
  cyl(rt: number, rb: number, h: number, color: THREE.ColorRepresentation, o: PartOpts & { seg?: number; open?: boolean } = {}) {
    return this.add(new THREE.CylinderGeometry(rt, rb, h, o.seg ?? 12, 1, o.open ?? false), color, o);
  }
  sphere(r: number, color: THREE.ColorRepresentation, o: PartOpts & { w?: number; h?: number; phiLen?: number; thetaLen?: number } = {}) {
    return this.add(new THREE.SphereGeometry(r, o.w ?? 14, o.h ?? 10, 0, o.phiLen ?? Math.PI * 2, 0, o.thetaLen ?? Math.PI), color, o);
  }
  capsule(r: number, len: number, color: THREE.ColorRepresentation, o: PartOpts = {}) {
    return this.add(new THREE.CapsuleGeometry(r, len, 4, 10), color, o);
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

  isEmpty() { return this.parts.length === 0; }

  /** Ein Mesh mit allen Teilen (ein Draw Call). */
  build(opts: { castShadow?: boolean; receiveShadow?: boolean; material?: THREE.Material } = {}): THREE.Group {
    const group = new THREE.Group();
    const geo = this.buildGeometry();
    if (geo) {
      const mesh = new THREE.Mesh(geo, opts.material ?? objectMaterial());
      mesh.castShadow = opts.castShadow ?? false;
      mesh.receiveShadow = opts.receiveShadow ?? true;
      group.add(mesh);
    }
    return group;
  }

  /** Zusammengeführte Geometrie (für InstancedMesh, Skinning usw.). Das Argument ist veraltet und wird ignoriert. */
  buildGeometry(_key?: MatKey): THREE.BufferGeometry | null {
    if (!this.parts.length) return null;
    const merged = mergeGeometries(this.parts, false);
    for (const g of this.parts) g.dispose();
    this.parts = [];
    merged?.computeBoundingSphere();
    return merged;
  }
  geometryKeys(): MatKey[] { return this.parts.length ? ['paint'] : []; }
}

/**
 * Box mit gefasten Kanten: 44 Dreiecke. Die Normalen der Fasen laufen weich von einer Seite zur anderen,
 * dadurch wirken die Kanten rund (wie eine Rundbox mit über 300 Dreiecken).
 */
export function chamferBox(w: number, h: number, d: number, r: number): THREE.BufferGeometry {
  const H = [w / 2, h / 2, d / 2];
  // Vertex je Ecke (sx,sy,sz) und Seite a: Koordinate a = ±H[a], andere = ±(H - r); Normale = Achse a
  const vert = (sx: number, sy: number, sz: number, a: number) => {
    const s = [sx, sy, sz];
    const p = s.map((v, i) => v * (i === a ? H[i] : H[i] - r));
    const n = [0, 0, 0]; n[a] = s[a];
    return { p, n };
  };
  const pos: number[] = [], nor: number[] = [];
  const tri = (vs: { p: number[]; n: number[] }[]) => {
    const [a, b, c] = vs;
    const e1 = b.p.map((v, i) => v - a.p[i]), e2 = c.p.map((v, i) => v - a.p[i]);
    const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const avg = [0, 1, 2].map((i) => a.n[i] + b.n[i] + c.n[i]);
    const order = cr[0] * avg[0] + cr[1] * avg[1] + cr[2] * avg[2] < 0 ? [a, c, b] : [a, b, c];
    for (const v of order) { pos.push(...v.p); nor.push(...v.n); }
  };
  const quad = (q: { p: number[]; n: number[] }[]) => { tri([q[0], q[1], q[2]]); tri([q[0], q[2], q[3]]); };
  const S = [-1, 1];
  // Hauptflächen
  for (let a = 0; a < 3; a++) for (const sa of S) {
    const b = (a + 1) % 3, c = (a + 2) % 3;
    const mk = (sb: number, sc: number) => { const s = [0, 0, 0]; s[a] = sa; s[b] = sb; s[c] = sc; return vert(s[0], s[1], s[2], a); };
    quad([mk(-1, -1), mk(1, -1), mk(1, 1), mk(-1, 1)]);
  }
  // Kantenfasen zwischen Seite a und b
  for (let a = 0; a < 3; a++) {
    const b = (a + 1) % 3, c = (a + 2) % 3;
    for (const sa of S) for (const sb of S) {
      const mk = (sc: number, ax: number) => { const s = [0, 0, 0]; s[a] = sa; s[b] = sb; s[c] = sc; return vert(s[0], s[1], s[2], ax); };
      quad([mk(-1, a), mk(1, a), mk(1, b), mk(-1, b)]);
    }
  }
  // Eckdreiecke
  for (const sx of S) for (const sy of S) for (const sz of S) tri([vert(sx, sy, sz, 0), vert(sx, sy, sz, 1), vert(sx, sy, sz, 2)]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

/** Achsenparallele Box (Weltkoordinaten). Muster entstehen im Shader aus Weltposition und Normale. */
export function worldBox(minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number, _mat?: MatKey, faces = 0b111111): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [];
  const quad = (p: number[][], n: number[]) => { for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(...p[i]); nor.push(...n); } };
  const x0 = minX, x1 = maxX, y0 = minY, y1 = maxY, z0 = minZ, z1 = maxZ;
  if (faces & 1) quad([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0]);
  if (faces & 2) quad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0]);
  if (faces & 4) quad([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0]);
  if (faces & 8) quad([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0]);
  if (faces & 16) quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1]);
  if (faces & 32) quad([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

/**
 * Sammelt statische Weltgeometrie pro Chunk und führt sie zu EINEM Mesh pro Chunk zusammen.
 * Vertexfarben bekommen eine Bodenverdunkelung (Kontaktschatten); `bake` wird später von der Welt berechnet.
 */
export class ChunkBatcher {
  private chunks = new Map<string, THREE.BufferGeometry[]>();
  private details = new Map<string, THREE.BufferGeometry[]>();
  /** Detail-Meshes (kleine Objekte) mit Mittelpunkt – die Welt blendet sie nach Entfernung aus. */
  readonly detailMeshes: { mesh: THREE.Mesh; x: number; z: number }[] = [];
  constructor(private chunkSize = 192, private detailSize = 96) {}

  /** detail: kleine Zierteile, die aus der Ferne ausgeblendet werden dürfen (Standard: Ausdehnung < 5 m). */
  add(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, mat: MatKey, cx: number, cz: number, groundY?: number, detail?: boolean) {
    if (detail === undefined) {
      geo.computeBoundingBox();
      const bb = geo.boundingBox!;
      detail = Math.max(bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z) < 5;
    }
    const size = detail ? this.detailSize : this.chunkSize;
    const map = detail ? this.details : this.chunks;
    const key = `${Math.floor(cx / size)},${Math.floor(cz / size)}`;
    let arr = map.get(key);
    if (!arr) map.set(key, (arr = []));
    const g = prep(geo, color, mat);
    if (groundY !== undefined) {
      // Kontaktschatten: Vertices nahe am Boden etwas dunkler
      const p = g.attributes.position, c = g.attributes.color;
      for (let i = 0; i < p.count; i++) {
        const k = 0.72 + 0.28 * Math.min(1, Math.max(0, (p.getY(i) - groundY) / 2.2));
        c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
      }
    }
    arr.push(g);
  }

  build(parent: THREE.Object3D, bakeFn?: (geo: THREE.BufferGeometry) => void): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    const mat = worldMaterial();
    for (const [map, detail] of [[this.chunks, false], [this.details, true]] as const) {
      for (const [key, geos] of map) {
        const merged = mergeGeometries(geos, false);
        for (const g of geos) g.dispose();
        if (!merged) continue;
        if (bakeFn) bakeFn(merged);
        else merged.setAttribute('bake', new THREE.BufferAttribute(new Float32Array(merged.attributes.position.count).fill(1), 1));
        merged.computeBoundingSphere();
        const mesh = new THREE.Mesh(merged, mat);
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        mesh.matrixAutoUpdate = false;
        mesh.updateMatrix();
        mesh.name = detail ? 'detail' : 'static';
        parent.add(mesh);
        out.push(mesh);
        if (detail) {
          const [ix, iz] = key.split(',').map(Number);
          this.detailMeshes.push({ mesh, x: (ix + 0.5) * this.detailSize, z: (iz + 0.5) * this.detailSize });
        }
      }
      map.clear();
    }
    return out;
  }

  /** Kleine Objekte nur in der Nähe zeigen. */
  updateDetail(cx: number, cz: number, range: number) {
    const r2 = (range + this.detailSize * 0.7) ** 2;
    for (const d of this.detailMeshes) d.mesh.visible = (d.x - cx) ** 2 + (d.z - cz) ** 2 < r2;
  }
}
