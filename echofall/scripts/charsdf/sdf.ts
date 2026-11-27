// Signierte Distanzfelder für die Charakter-Modellierung (offline). Alle Formen sind Funktionen im lokalen Raum
// eines Knochens; ein Prim kennt die Transformation Welt → lokal und eine Bemalung.
import * as THREE from 'three';

export type V3 = [number, number, number];
export type RGB = [number, number, number];
export type Mat = 'jelly' | 'skin' | 'cloth' | 'leather' | 'metal' | 'glow' | 'hair' | 'rubber' | 'glass' | 'paint' | 'eye' | 'lip';
export type SdfFn = (x: number, y: number, z: number) => number;
export interface PaintOut { c: RGB; m: Mat }
export type PaintFn = (lx: number, ly: number, lz: number) => PaintOut;

export function rgb(hex: string): RGB {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
}
export const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const mul = (a: RGB, f: number): RGB => [a[0] * f, a[1] * f, a[2] * f];
export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const smoothstep = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// ------------------------------------------------------------------ Grundformen (lokal)
export const sd = {
  sphere: (r: number): SdfFn => (x, y, z) => Math.sqrt(x * x + y * y + z * z) - r,
  ell: (rx: number, ry: number, rz: number): SdfFn => (x, y, z) => {
    const a = x / rx, b = y / ry, c = z / rz;
    const k0 = Math.sqrt(a * a + b * b + c * c);
    const a2 = x / (rx * rx), b2 = y / (ry * ry), c2 = z / (rz * rz);
    const k1 = Math.sqrt(a2 * a2 + b2 * b2 + c2 * c2);
    if (k1 < 1e-9) return -Math.min(rx, ry, rz);
    return (k0 * (k0 - 1)) / k1;
  },
  /** Kegel mit runden Enden zwischen a (Radius ra) und b (Radius rb). */
  cone: (a: V3, ra: number, b: V3, rb: number): SdfFn => {
    const bax = b[0] - a[0], bay = b[1] - a[1], baz = b[2] - a[2];
    const l2 = bax * bax + bay * bay + baz * baz;
    const rr = ra - rb, a2 = l2 - rr * rr, il2 = 1 / l2;
    return (x, y, z) => {
      const pax = x - a[0], pay = y - a[1], paz = z - a[2];
      const yy = pax * bax + pay * bay + paz * baz;
      const zz = yy - l2;
      const qx = pax * l2 - bax * yy, qy = pay * l2 - bay * yy, qz = paz * l2 - baz * yy;
      const x2 = qx * qx + qy * qy + qz * qz;
      const y2 = yy * yy * l2, z2 = zz * zz * l2;
      const k = Math.sign(rr) * rr * rr * x2;
      if (Math.sign(zz) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - rb;
      if (Math.sign(yy) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - ra;
      return (Math.sqrt(x2 * a2 * il2) + yy * rr) * il2 - ra;
    };
  },
  cap: (a: V3, b: V3, r: number): SdfFn => sd.cone(a, r, b, r),
  box: (hx: number, hy: number, hz: number, r = 0): SdfFn => (x, y, z) => {
    const qx = Math.abs(x) - hx + r, qy = Math.abs(y) - hy + r, qz = Math.abs(z) - hz + r;
    const ox = Math.max(qx, 0), oy = Math.max(qy, 0), oz = Math.max(qz, 0);
    return Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.min(Math.max(qx, qy, qz), 0) - r;
  },
  /** Torus in der xz-Ebene. */
  torus: (R: number, r: number): SdfFn => (x, y, z) => { const q = Math.sqrt(x * x + z * z) - R; return Math.sqrt(q * q + y * y) - r; },
  /** Zylinder entlang y, halbe Höhe h, Kantenrundung rr. */
  cyl: (r: number, h: number, rr = 0): SdfFn => (x, y, z) => {
    const dx = Math.sqrt(x * x + z * z) - r + rr, dy = Math.abs(y) - h + rr;
    return Math.min(Math.max(dx, dy), 0) + Math.sqrt(Math.max(dx, 0) ** 2 + Math.max(dy, 0) ** 2) - rr;
  },
  /** Ring um eine elliptische Taille (Gürtel, Bündchen): Radien ex/ez, halbe Höhe h, Dicke t. */
  band: (ex: number, ez: number, h: number, t: number, round = 0.004): SdfFn => (x, y, z) => {
    const e = (Math.sqrt((x / ex) ** 2 + (z / ez) ** 2) - 1) * Math.min(ex, ez);
    const a = Math.abs(e) - t + round, b = Math.abs(y) - h + round;
    return Math.min(Math.max(a, b), 0) + Math.sqrt(Math.max(a, 0) ** 2 + Math.max(b, 0) ** 2) - round;
  },
  plane: (nx: number, ny: number, nz: number, off: number): SdfFn => { const l = Math.hypot(nx, ny, nz); return (x, y, z) => (x * nx + y * ny + z * nz) / l - off; },
};

export const op = {
  smin: (a: number, b: number, k: number) => { if (k <= 0) return Math.min(a, b); const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; },
  smax: (a: number, b: number, k: number) => -op.smin(-a, -b, k),
  union: (f: SdfFn, g: SdfFn, k = 0): SdfFn => (x, y, z) => op.smin(f(x, y, z), g(x, y, z), k),
  inter: (f: SdfFn, g: SdfFn, k = 0): SdfFn => (x, y, z) => op.smax(f(x, y, z), g(x, y, z), k),
  sub: (f: SdfFn, g: SdfFn, k = 0): SdfFn => (x, y, z) => op.smax(f(x, y, z), -g(x, y, z), k),
  shell: (f: SdfFn, t: number): SdfFn => (x, y, z) => Math.abs(f(x, y, z)) - t,
  inflate: (f: SdfFn, t: number): SdfFn => (x, y, z) => f(x, y, z) - t,
  /** Verschiebt die Form (Translation im lokalen Raum). */
  at: (f: SdfFn, cx: number, cy: number, cz: number): SdfFn => (x, y, z) => f(x - cx, y - cy, z - cz),
  /** Rotation (Euler XYZ) um den lokalen Ursprung. */
  rot: (f: SdfFn, rx: number, ry: number, rz: number): SdfFn => {
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).invert().elements;
    return (x, y, z) => f(m[0] * x + m[4] * y + m[8] * z, m[1] * x + m[5] * y + m[9] * z, m[2] * x + m[6] * y + m[10] * z);
  },
};

// ------------------------------------------------------------------ Prims
/** Feindetails (Falten, Nähte, Strähnen) nur beim Texturbacken einrechnen – nicht beim Vernetzen. */
export const DETAIL = { on: false };
export type DetailFn = (x: number, y: number, z: number) => number;
let PRIM_ID = 0;
export class Prim {
  readonly id = PRIM_ID++;
  /** Welt → lokaler Knochenraum (3×4, inkl. 1/Skalierung) */
  private m: Float64Array;
  /** Skalierung lokal → Welt */
  readonly s: number;
  bbMin: V3; bbMax: V3;
  bias = 0;
  /** Feine Verschiebung der Oberfläche (lokal, Meter) – nur für die Normal-Map */
  det: DetailFn | null = null;
  constructor(readonly bone: number, boneWorld: THREE.Matrix4, readonly f: SdfFn, readonly paint: PaintFn, center: V3, radius: number) {
    const inv = boneWorld.clone().invert().elements;
    this.m = new Float64Array([inv[0], inv[4], inv[8], inv[12], inv[1], inv[5], inv[9], inv[13], inv[2], inv[6], inv[10], inv[14]]);
    const sv = new THREE.Vector3().setFromMatrixScale(boneWorld);
    this.s = sv.x;
    const c = new THREE.Vector3(...center).applyMatrix4(boneWorld);
    const r = radius * this.s;
    this.bbMin = [c.x - r, c.y - r, c.z - r];
    this.bbMax = [c.x + r, c.y + r, c.z + r];
  }
  local(wx: number, wy: number, wz: number, out: V3): V3 {
    const m = this.m;
    out[0] = m[0] * wx + m[1] * wy + m[2] * wz + m[3];
    out[1] = m[4] * wx + m[5] * wy + m[6] * wz + m[7];
    out[2] = m[8] * wx + m[9] * wy + m[10] * wz + m[11];
    return out;
  }
  /** Untere Schranke der Distanz (Abstand zur Hüllbox). */
  lb(x: number, y: number, z: number): number {
    const dx = Math.max(this.bbMin[0] - x, 0, x - this.bbMax[0]);
    const dy = Math.max(this.bbMin[1] - y, 0, y - this.bbMax[1]);
    const dz = Math.max(this.bbMin[2] - z, 0, z - this.bbMax[2]);
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }
  d(wx: number, wy: number, wz: number): number {
    const m = this.m;
    const x = m[0] * wx + m[1] * wy + m[2] * wz + m[3], y = m[4] * wx + m[5] * wy + m[6] * wz + m[7], z = m[8] * wx + m[9] * wy + m[10] * wz + m[11];
    let v = this.f(x, y, z);
    if (DETAIL.on && this.det && v < 0.02) v += this.det(x, y, z);
    return v * this.s;
  }
}

// ------------------------------------------------------------------ Teile (Parts)
export type Step =
  | { op: 'add'; prims: Prim[]; k: number }
  | { op: 'sub'; prims: Prim[]; k: number }
  | { op: 'limbs'; limbs: { prims: Prim[]; k: number; attach: number }[] };

export interface ExtraMesh { positions: number[]; normals: number[]; colors: number[]; mats: Mat[]; indices: number[]; bone: number }

export class Part {
  steps: Step[] = [];
  extras: ExtraMesh[] = [];
  /** Nur für Knochengewichte (nicht sichtbar, nicht bemalt); leer = alle Prims */
  weightPrims: Prim[] = [];
  /** Abfall der Gewichtung in Metern (größer = weichere Übergänge) */
  weightFalloff = 0.022;
  constructor(readonly name: string, readonly res: number, readonly targetTris: number, readonly lodTris: number) {}
  add(prims: Prim | Prim[], k = 0) { this.steps.push({ op: 'add', prims: Array.isArray(prims) ? prims : [prims], k }); return this; }
  sub(prims: Prim | Prim[], k = 0) { this.steps.push({ op: 'sub', prims: Array.isArray(prims) ? prims : [prims], k }); return this; }
  limbs(limbs: { prims: Prim[]; k: number; attach: number }[]) { this.steps.push({ op: 'limbs', limbs }); return this; }

  allPrims(): Prim[] {
    const out: Prim[] = [];
    for (const s of this.steps) {
      if (s.op === 'limbs') for (const l of s.limbs) out.push(...l.prims);
      else out.push(...s.prims);
    }
    return out;
  }
  /** Prims, die zur Bemalung/Gewichtung zählen (abgezogene nur, wenn sie eine echte Farbe tragen). */
  bounds(): { min: V3; max: V3 } {
    const min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity];
    for (const s of this.steps) {
      if (s.op === 'sub') continue;
      const ps = s.op === 'limbs' ? s.limbs.flatMap((l) => l.prims) : s.prims;
      for (const p of ps) for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], p.bbMin[i]); max[i] = Math.max(max[i], p.bbMax[i]); }
    }
    return { min, max };
  }

  d(x: number, y: number, z: number): number {
    let d = 1e9;
    for (const s of this.steps) {
      if (s.op === 'add') { for (const p of s.prims) if (p.lb(x, y, z) < d + s.k) d = op.smin(d, p.d(x, y, z), s.k); }
      else if (s.op === 'sub') { for (const p of s.prims) if (p.lb(x, y, z) < s.k - d + 1e-4) d = op.smax(d, -p.d(x, y, z), s.k); }
      else {
        const core = d;
        let acc = core;
        for (const l of s.limbs) {
          let L = 1e9;
          for (const p of l.prims) if (p.lb(x, y, z) < Math.min(L + l.k, acc + l.attach + l.k)) L = op.smin(L, p.d(x, y, z), l.k);
          acc = Math.min(acc, op.smin(core, L, l.attach));
        }
        d = acc;
      }
    }
    return d;
  }
}
