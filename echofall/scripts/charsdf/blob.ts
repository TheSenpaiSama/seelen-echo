// Modelliert die Jelly-Blobs als Distanzfelder (Weltkoordinaten der Bindepose; Prims tragen nur die Knochenzuordnung).
// Körper (eine weiche Masse, gewichtet über Hüfte → Kopf), schwebende Händchen/Füßchen, Gesicht, Emblem, Muster, Aufsatz.
import * as THREE from 'three';
import { createRig, setBindPose, BONE_INDEX, type BoneName, type Rig } from '../../src/render/rig';
import type { BlobDesign } from '../../src/data/blobs';
import { sd, op, Prim, Part, rgb, mix, mul, smoothstep, clamp01, type SdfFn, type PaintFn, type RGB, type Mat, type V3, type ExtraMesh } from './sdf';

const I4 = new THREE.Matrix4();
const lighten = (c: RGB, f: number): RGB => mix(c, [1, 1, 1], f);

class BlobCtx {
  rig: Rig;
  constructor(readonly b: BlobDesign) {
    this.rig = createRig({ height: b.size, build: 1, blob: true });
    setBindPose(this.rig, true);
  }
  bonePos(n: BoneName): THREE.Vector3 { return new THREE.Vector3().setFromMatrixPosition(this.rig.bones[n].matrixWorld); }
  prim(bone: BoneName, f: SdfFn, paint: PaintFn, center: V3, radius: number, bias = 0) {
    const p = new Prim(BONE_INDEX[bone], I4, f, paint, center, radius);
    p.bias = bias;
    return p;
  }
}

// ------------------------------------------------------------------ 2D-Formen für Embleme (Koordinaten in Emblem-Radien)
const len2 = (x: number, y: number) => Math.hypot(x, y);
function emblemSdf(kind: string, x: number, y: number): number {
  switch (kind) {
    case 'drop': { const q = len2(x, y + 0.15) - 0.45; const tip = Math.max(Math.abs(x) * 1.3 + (y - 0.15) * 0.75 - 0.32, -(y + 0.1)); return Math.min(q, tip); }
    case 'leaf': { const a = len2(x - 0.32, y) - 0.55, b = len2(x + 0.32, y) - 0.55; return Math.max(a, b, -0.0) + (Math.abs(x) < 0.04 && Math.abs(y) < 0.45 ? 0.08 : 0); }
    case 'flame': { const base = len2(x, y + 0.2) - 0.38; const tip = Math.max(Math.abs(x) * 1.6 + (y - 0.05) * 0.8 - 0.25, -(y + 0.2)); const inner = len2(x, y + 0.25) - 0.16; return Math.max(Math.min(base, tip), -inner); }
    case 'star': { const a = Math.atan2(x, y), r = len2(x, y); const k = Math.cos(Math.floor(0.5 + a / (Math.PI * 0.4)) * Math.PI * 0.4 - a); return r * (0.55 + 0.45 * k) - 0.38; }
    case 'moon': return Math.max(len2(x, y) - 0.55, -(len2(x - 0.28, y + 0.12) - 0.45));
    case 'anchor': {
      const shaft = Math.max(Math.abs(x) - 0.07, Math.abs(y) - 0.5);
      const ring = Math.abs(len2(x, y - 0.55) - 0.13) - 0.05;
      const bar = Math.max(Math.abs(x) - 0.28, Math.abs(y - 0.25) - 0.06);
      const hook = Math.max(Math.abs(len2(x, y + 0.05) - 0.45) - 0.07, y + 0.05);
      return Math.min(shaft, ring, bar, hook);
    }
    case 'bolt': { const p1 = Math.max(Math.abs(x + y * 0.5 - 0.05) - 0.1, Math.abs(y - 0.25) - 0.35); const p2 = Math.max(Math.abs(x + y * 0.5 + 0.02) - 0.1, Math.abs(y + 0.3) - 0.3); const mid = Math.max(Math.abs(x) - 0.25, Math.abs(y) - 0.07); return Math.min(p1, p2, mid); }
    case 'heart': { const a = len2(x - 0.22, y - 0.15) - 0.28, b = len2(x + 0.22, y - 0.15) - 0.28; const tip = Math.abs(x) * 0.9 - (y + 0.55) * 0.75; return Math.min(a, b, Math.max(tip, y - 0.2)); }
    case 'gear': { const a = Math.atan2(x, y), r = len2(x, y); return Math.max(r - 0.48 - 0.1 * Math.sign(Math.sin(a * 8)), -(r - 0.18)); }
    case 'skull': { const head = len2(x, y + 0.08 - 0.1) - 0.42; const jaw = Math.max(Math.abs(x) - 0.22, Math.abs(y + 0.4) - 0.12); const eyes = Math.min(len2(x - 0.17, y - 0.02) - 0.11, len2(x + 0.17, y - 0.02) - 0.11); return Math.max(Math.min(head, jaw), -eyes); }
    default: return 1;
  }
}

// Zelluläres Rauschen (für Risse und Adern)
function hash3(x: number, y: number, z: number) { const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return h - Math.floor(h); }
function voronoiEdge(x: number, y: number, z: number): number {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  let d1 = 9, d2 = 9;
  for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = ix + i + hash3(ix + i, iy + j, iz + k), cy = iy + j + hash3(iy + j, iz + k, ix + i), cz = iz + k + hash3(iz + k, ix + i, iy + j);
    const d = (x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2;
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
  }
  return Math.sqrt(d2) - Math.sqrt(d1);
}

export interface BlobParts { parts: Part[]; rig: Rig; faceZ: number }

export function modelBlob(b: BlobDesign): BlobParts {
  const c = new BlobCtx(b);
  const S = b.size;
  const top = rgb(b.top), bot = rgb(b.bottom), acc = rgb(b.accent), glow = rgb(b.glow ?? b.accent);
  const body = new Part('body', 0.006, 9000, 1400);
  body.weightFalloff = 0.09;

  // ---------------- Körperform
  const H = 1.16 * S;
  let hx = 0.37 * S, hz = 0.3 * S, round = 0.22 * S, taper = 0.06;
  let hy = H / 2;
  if (b.shape === 'tall') { hx = 0.33 * S; hy = 0.62 * S; }
  if (b.shape === 'bean') { round = 0.3 * S; taper = -0.08; }
  if (b.shape === 'tub') { taper = 0.16; round = 0.17 * S; }
  if (b.shape === 'crystal') round = 0.09 * S;
  const cyy = 0.1 * S + hy;
  const box = sd.box(hx, hy, hz, round);
  let core: SdfFn = (x, y, z) => {
    const k = 1 + taper * ((y - cyy) / hy);
    return box(x / k, y - cyy, z / k) * Math.min(1, k);
  };
  // weicher Bauch
  const belly = op.at(sd.ell(hx * 0.92, hy * 0.6, hz * 0.95), 0, cyy - hy * 0.25, 0.02 * S);
  core = op.union(core, belly, 0.08 * S);
  if (b.shape === 'crystal') {
    const planes: [number, number, number, number][] = [];
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + 0.3; planes.push([Math.cos(a), (i % 2 ? 0.35 : -0.25), Math.sin(a), 0]); }
    const base = core;
    core = (x, y, z) => {
      let d = base(x, y, z);
      for (const [px, py, pz] of planes) {
        const l = Math.hypot(px, py, pz);
        d = Math.max(d, (x * px + (y - cyy) * py + z * pz) / l - (hx * 0.98 + Math.abs(py) * hy * 0.5));
      }
      return d;
    };
  }
  if (b.shape === 'tub') {
    const rim = op.at(sd.torus(hx * (1 + taper) * 0.98, 0.035 * S), 0, cyy + hy - 0.05 * S, 0);
    core = op.union(core, (x, y, z) => rim(x, y, z / (hz / hx)), 0.03 * S);
  }
  if (b.shape === 'ghost') {
    const base = core;
    core = (x, y, z) => {
      const a = Math.atan2(x, z);
      const hem = 0.1 * S + 0.06 * S * Math.sin(a * 5) ** 2;
      // Saum aufweiten und wellig abschneiden
      const flare = 1 + 0.12 * smoothstep(0.45 * S, 0.1 * S, y);
      return Math.max(base(x / flare, y, z / flare) * flare, hem - y);
    };
  }
  const yTop = cyy + hy, yBot = 0.1 * S;
  const faceY = cyy + hy * 0.42, bellyY = cyy - hy * 0.3;
  // Vorderseite finden (für Gesicht und Emblem)
  const frontZ = (x: number, y: number) => { let z = 0.6; for (let i = 0; i < 90; i++) { const d = core(x, y, z); if (d < 0.0003) break; z -= Math.max(d, 0.0006); } return z; };
  const fz = frontZ(0, faceY);

  // ---------------- Bemalung
  const eyeXs = [0.142 * S, -0.142 * S];
  const emR = 0.1 * S;
  const bodyPaint: PaintFn = (x, y, z) => {
    const t = smoothstep(yBot + 0.05, yTop - 0.05, y);
    let col = mix(bot, top, t);
    let m: Mat = 'jelly';
    // Muster
    switch (b.pattern) {
      case 'speckle': { const gx = Math.round(x / 0.028), gy = Math.round(y / 0.028), gz = Math.round(z / 0.028); const h = hash3(gx, gy, gz); if (h > 0.86 && Math.hypot(x - gx * 0.028, y - gy * 0.028, z - gz * 0.028) < 0.004 + 0.004 * h) col = lighten(col, 0.45); break; }
      case 'cracks': { const e = voronoiEdge(x * 9, y * 9, z * 9); if (e < 0.07) col = mix(mul(col, 0.45), acc, 0.4); else col = mul(col, 0.92 + 0.12 * hash3(Math.floor(x * 9), Math.floor(y * 9), Math.floor(z * 9))); break; }
      case 'veins': { const e = voronoiEdge(x * 6, y * 6, z * 6); if (e < 0.045) { col = glow; m = 'glow'; } else if (e < 0.11) col = mix(col, glow, 0.35); break; }
      case 'stars': { const g = 0.045; const gx = Math.round(x / g), gy = Math.round(y / g), gz = Math.round(z / g); const h = hash3(gx, gy, gz); const dd = Math.hypot(x - gx * g, y - gy * g, z - gz * g); if (h > 0.72 && dd < 0.003 + 0.006 * (h - 0.72) / 0.28) { col = lighten(glow, 0.35); m = 'glow'; } else if (h > 0.72 && dd < 0.014) col = mix(col, glow, 0.25 * (1 - dd / 0.014)); break; }
      case 'drips': { const a = Math.atan2(x, z); const dl = 0.42 * S + 0.09 * S * Math.sin(a * 4) + 0.06 * S * Math.sin(a * 9 + 1); if (y < dl) col = mix(bot, lighten(bot, 0.2), smoothstep(dl - 0.2, dl, y)); else col = mix(top, lighten(top, 0.25), smoothstep(yTop - 0.3, yTop, y)); break; }
      case 'stripes': { const w = Math.sin((y + 0.02 * Math.sin(x * 20)) * 34); if (w > 0.55) col = mix(col, acc, 0.75); break; }
      case 'spots': { const sx = Math.round(x / 0.11), sy = Math.round(y / 0.11), sz = Math.round(z / 0.11); const h = hash3(sx, sy, sz); if (h > 0.62 && Math.hypot(x - sx * 0.11, y - sy * 0.11, z - sz * 0.11) < 0.022 + h * 0.018) col = mix(col, acc, 0.85); break; }
    }
    if (z > 0) {
      // Bäckchen
      if (b.blush) for (const ex of eyeXs) { const dd = Math.hypot((x - ex * 1.35) / 1.6, y - (faceY - 0.075 * S)); if (dd < 0.03 * S) col = mix(col, [1, 0.42, 0.5], 0.6 * smoothstep(0.03 * S, 0.012 * S, dd)); }
      // Spiralaugen (aufgemalt)
      if (b.eyes === 'spiral') for (const ex of eyeXs) {
        const dx = x - ex, dy = y - faceY, r = Math.hypot(dx, dy);
        if (r < 0.06 * S) { const ang = Math.atan2(dy, dx); const s2 = Math.sin(r / S * 210 - ang * 1 * Math.sign(ex)); col = s2 > 0.1 ? rgb(b.eyeColor) : [0.98, 0.95, 1]; m = 'eye'; }
      }
      // Emblem: helleres Abzeichen mit Symbol
      if (b.emblem !== 'none') {
        const dx = (x) / emR, dy = (y - bellyY) / emR, r = Math.hypot(dx, dy);
        if (r < 1.0) {
          const s = emblemSdf(b.emblem, dx, dy);
          if (s < 0) { col = lighten(acc, 0.15); m = b.glow ? 'glow' : 'paint'; }
          else if (r > 0.84) col = mix(col, lighten(acc, 0.1), 0.8);
          else col = mul(mix(col, bot, 0.6), 0.72);
        }
      }
    }
    return { c: col, m };
  };
  const pBody = c.prim('chest', core, bodyPaint, [0, cyy, 0], Math.hypot(hx, hy, hz) * 1.3);
  pBody.det = (x, y, z) => {
    // Gelee: ganz leichte Unebenheiten, Rissrillen, Emblem-Prägung
    let v = 0.0004 * Math.sin(x * 60 + y * 40) * Math.sin(z * 55 - y * 30);
    if (b.pattern === 'cracks') { const e = voronoiEdge(x * 9, y * 9, z * 9); if (e < 0.07) v += 0.003 * (1 - e / 0.07); }
    if (b.pattern === 'veins') { const e = voronoiEdge(x * 6, y * 6, z * 6); if (e < 0.05) v += 0.0018 * (1 - e / 0.05); }
    if (z > 0 && b.emblem !== 'none') { const s = emblemSdf(b.emblem, x / emR, (y - bellyY) / emR); if (s < 0) v -= 0.0018; const r = Math.hypot(x / emR, (y - bellyY) / emR); if (Math.abs(r - 0.93) < 0.06) v -= 0.0012; }
    return v;
  };
  body.add(pBody, 0);

  // Gewichtung des Körpers: entlang der Mittelachse Hüfte → Kopf
  const wp = (bone: BoneName, y: number) => c.prim(bone, (x, yy, z) => Math.hypot(x * 0.6, yy - y, z * 0.6), bodyPaint, [0, y, 0], 0.01);
  body.weightPrims = [wp('hips', yBot + 0.12 * S), wp('spine', cyy - hy * 0.2), wp('chest', cyy + hy * 0.25), wp('head', yTop - 0.06 * S)];

  // ---------------- Aufsatz (am Kopf)
  const tp: Prim[] = [];
  const P = (f: SdfFn, paint: PaintFn, cc: V3, r: number, bias = 0.002) => tp.push(c.prim('head', f, paint, cc, r, bias));
  const solid = (col: RGB, m: Mat): PaintFn => () => ({ c: col, m });
  const tx = 0.12 * S, ty = yTop;
  switch (b.topper) {
    case 'bubbles':
      P(op.at(sd.sphere(0.06 * S), tx, ty + 0.03 * S, 0.02), solid(lighten(top, 0.2), 'jelly'), [tx, ty, 0], 0.08);
      P(op.at(sd.sphere(0.042 * S), tx + 0.05 * S, ty + 0.12 * S, 0.0), solid(lighten(top, 0.3), 'jelly'), [tx, ty + 0.1, 0], 0.06);
      P(op.at(sd.sphere(0.03 * S), tx - 0.01, ty + 0.2 * S, -0.01), solid(lighten(top, 0.4), 'jelly'), [tx, ty + 0.2, 0], 0.05);
      P(op.at(sd.sphere(0.022 * S), tx + 0.06 * S, ty + 0.26 * S, 0.01), solid(lighten(top, 0.5), 'jelly'), [tx, ty + 0.26, 0], 0.04);
      break;
    case 'sprout':
      P(sd.cone([0, ty - 0.02, 0], 0.012 * S, [0.02, ty + 0.12 * S, 0], 0.007 * S), solid(rgb('#5c8a2a'), 'paint'), [0, ty + 0.06, 0], 0.1);
      P(op.at(op.rot(sd.ell(0.07 * S, 0.012 * S, 0.035 * S), 0, 0.3, 0.45), 0.07 * S, ty + 0.15 * S, 0), (x) => ({ c: mix(rgb('#9ad04a'), rgb('#4f8a2a'), clamp01(x * 6)), m: 'paint' }), [0.07, ty + 0.15, 0], 0.08);
      break;
    case 'flame': {
      const fl: [number, number, number, number][] = [[0, 0.2, 0, 0.07], [0.07, 0.14, 0.02, 0.05], [-0.06, 0.12, -0.02, 0.045], [0.02, 0.1, -0.06, 0.04]];
      for (const [x0, h0, z0, r0] of fl) P(sd.cone([x0 * S, ty - 0.02, z0 * S], r0 * S, [x0 * S * 1.3, ty + h0 * S, z0 * S], 0.008 * S), (x, y) => ({ c: mix(glow, [1, 0.8, 0.9], smoothstep(ty + 0.08 * S, ty + 0.22 * S, y)), m: 'jelly' }), [x0, ty + 0.1, z0], 0.15);
      break;
    }
    case 'shards':
      for (const [x0, z0, h0, a0] of [[0, 0, 0.22, 0], [0.12, 0.05, 0.15, 0.4], [-0.11, -0.04, 0.17, -0.35], [0.04, -0.12, 0.12, 0.2]] as const) {
        const f = op.at(op.rot(sd.box(0.035 * S, h0 * S * 0.5, 0.035 * S, 0.004), 0.1, 0.78, a0), x0 * S, ty + h0 * S * 0.3, z0 * S);
        P(f, (x, y) => ({ c: mix(top, lighten(acc, 0.3), smoothstep(ty, ty + 0.2 * S, y)), m: 'glass' }), [x0, ty + 0.1, z0], 0.15);
      }
      break;
    case 'zzz': {
      const Z = (x0: number, y0: number, s: number) => {
        const a: V3 = [x0 - s, y0 + s, 0], bb: V3 = [x0 + s, y0 + s, 0], cc: V3 = [x0 - s, y0 - s, 0], dd: V3 = [x0 + s, y0 - s, 0];
        for (const [p, q] of [[a, bb], [bb, cc], [cc, dd]] as [V3, V3][]) P(sd.cap(p, q, s * 0.22), solid(lighten(glow, 0.2), 'glow'), [x0, y0, 0], s * 2);
      };
      Z(0.16 * S, ty + 0.12 * S, 0.035 * S);
      Z(0.24 * S, ty + 0.25 * S, 0.025 * S);
      break;
    }
    case 'ears':
      for (const s of [1, -1]) {
        P(sd.cone([s * 0.2 * S, ty - 0.03, -0.02], 0.07 * S, [s * 0.27 * S, ty + 0.17 * S, -0.03], 0.012 * S), solid(top, 'jelly'), [s * 0.23, ty + 0.06, 0], 0.15);
        P(sd.cone([s * 0.205 * S, ty - 0.0, 0.03 * S], 0.04 * S, [s * 0.255 * S, ty + 0.13 * S, 0.01 * S], 0.008 * S), solid(acc, 'paint'), [s * 0.23, ty + 0.06, 0.03], 0.12, 0.004);
      }
      break;
    case 'horns':
      for (const s of [1, -1]) {
        const p0: V3 = [s * 0.22 * S, ty - 0.03, 0], p1: V3 = [s * 0.3 * S, ty + 0.1 * S, -0.02], p2: V3 = [s * 0.26 * S, ty + 0.2 * S, -0.05];
        P(sd.cone(p0, 0.055 * S, p1, 0.035 * S), solid(acc, 'paint'), [s * 0.26, ty + 0.08, 0], 0.15);
        P(sd.cone(p1, 0.035 * S, p2, 0.008 * S), solid(lighten(acc, 0.3), 'paint'), [s * 0.28, ty + 0.16, 0], 0.12);
      }
      break;
    case 'halo':
      P(op.at(sd.torus(0.16 * S, 0.016 * S), 0, ty + 0.12 * S, 0), solid(lighten(glow, 0.3), 'glow'), [0, ty + 0.12, 0], 0.2);
      break;
    case 'sail':
      P(sd.cone([0.02, ty - 0.03, 0], 0.11 * S, [0.05 * S, ty + 0.2 * S, -0.02], 0.004 * S), (x, y) => ({ c: Math.sin(y * 70) > 0.3 ? acc : rgb('#e8553a'), m: 'cloth' }), [0.03, ty + 0.08, 0], 0.15);
      P(op.at(sd.sphere(0.03 * S), 0.05 * S, ty + 0.21 * S, -0.02), solid(rgb('#fff3d6'), 'cloth'), [0.05, ty + 0.21, 0], 0.05);
      break;
    case 'mushroom': {
      const cap = op.inter(op.at(sd.ell(0.16 * S, 0.1 * S, 0.16 * S), 0.02, ty + 0.05 * S, 0), (x, y) => ty + 0.04 * S - y, 0.01);
      P(cap, (x, y, z) => { const h = hash3(Math.round(x * 30), Math.round(y * 30), Math.round(z * 30)); return { c: h > 0.7 ? [1, 0.98, 0.94] : acc, m: 'paint' }; }, [0, ty + 0.08, 0], 0.2);
      break;
    }
  }
  if (tp.length) body.add(tp, 0.025 * S);

  // ---------------- Händchen & Füßchen (schweben, je 100 % an ihrem Knochen)
  const nubs = new Part('nubs', 0.004, 1600, 240);
  nubs.weightFalloff = 0.01;
  const nubCol = mix(bot, top, 0.35);
  for (const s of ['L', 'R'] as const) {
    const hb = `hand${s}` as BoneName, fb = `foot${s}` as BoneName;
    const sx = s === 'L' ? 1 : -1;
    const hp = c.bonePos(hb), fp = c.bonePos(fb);
    // Händchen: kleine, leicht spitze Gummiärmchen, nach außen-unten
    // Ärmchen stehen in Ruhe schräg nach außen-unten ab (Bindepose: Arm um 0,62 rad abgespreizt)
    const dir = new THREE.Vector3(sx * Math.sin(0.62 + 1.0), -Math.cos(0.62 + 1.0), 0.08).normalize();
    const a: V3 = [hp.x - dir.x * 0.05 * S, hp.y - dir.y * 0.05 * S, hp.z], e: V3 = [hp.x + dir.x * 0.13 * S, hp.y + dir.y * 0.13 * S, hp.z + 0.012];
    const hand = c.prim(hb, sd.cone(a, 0.07 * S, e, 0.036 * S), () => ({ c: nubCol, m: 'jelly' }), [hp.x, hp.y, hp.z], 0.12);
    // Füßchen: runde Stummel, vorne etwas länger
    const fy = 0.07 * S;
    const foot = c.prim(fb, op.at(sd.ell(0.095 * S, 0.072 * S, 0.11 * S), fp.x, fy, fp.z + 0.03 * S), () => ({ c: mul(bot, 0.9), m: 'jelly' }), [fp.x, fy, fp.z], 0.13);
    nubs.add([hand, foot], 0);
  }

  // ---------------- Gesicht (scharfe Zusatzgeometrie, am Kopf)
  const eyeCol = rgb(b.eyeColor);
  for (const ex of eyeXs) {
    const ez = frontZ(ex, faceY);
    // Oberflächennormale an der Augenstelle (Augen sitzen wie Aufkleber auf der Haut)
    const e = 0.002;
    const n = new THREE.Vector3(core(ex + e, faceY, ez) - core(ex - e, faceY, ez), core(ex, faceY + e, ez) - core(ex, faceY - e, ez), core(ex, faceY, ez + e) - core(ex, faceY, ez - e)).normalize();
    const C = new THREE.Vector3(ex, faceY, ez).addScaledVector(n, -0.003);
    switch (b.eyes) {
      case 'cute': case 'star':
        body.extras.push(dome(C, n, 0.06 * S, 0.076 * S, 0.018 * S, () => eyeCol, 'eye'));
        body.extras.push(dome(C.clone().add(new THREE.Vector3(-0.02 * S, 0.028 * S, 0.0)), n, 0.021 * S, 0.021 * S, 0.0225 * S, () => [1, 1, 1], 'glow'));
        body.extras.push(dome(C.clone().add(new THREE.Vector3(0.02 * S, -0.026 * S, 0)), n, 0.009 * S, 0.009 * S, 0.0215 * S, () => [1, 1, 1], 'glow'));
        if (b.eyes === 'star') body.extras.push(dome(C.clone().add(new THREE.Vector3(0, -0.005 * S, 0)), n, 0.024 * S, 0.024 * S, 0.0185 * S, () => rgb('#ffe17a'), 'glow', 5));
        break;
      case 'glow':
        body.extras.push(dome(C, n, 0.066 * S, 0.072 * S, 0.016 * S, (u, v) => { const r = Math.hypot(u, v); return r < 0.22 ? [0.12, 0.04, 0.2] : r < 0.34 ? lighten(eyeCol, 0.6) : r < 0.7 ? eyeCol : r < 0.82 ? mul(eyeCol, 0.3) : mul(eyeCol, 0.75); }, 'glow'));
        break;
      case 'angry':
        body.extras.push(dome(C, n, 0.045 * S, 0.05 * S, 0.014 * S, () => eyeCol, 'eye'));
        body.extras.push(dome(C.clone().add(new THREE.Vector3(0.012 * S, 0.018 * S, 0)), n, 0.011 * S, 0.011 * S, 0.016 * S, () => [1, 1, 1], 'glow'));
        // Zornige Brauen
        body.extras.push(tubeW([[ex + Math.sign(ex) * 0.06 * S, faceY + 0.085 * S, frontZ(ex + Math.sign(ex) * 0.06 * S, faceY + 0.085 * S)], [ex - Math.sign(ex) * 0.045 * S, faceY + 0.045 * S, frontZ(ex - Math.sign(ex) * 0.045 * S, faceY + 0.045 * S)]], 0.011 * S, 0.008 * S, eyeCol, 'paint'));
        break;
      case 'sleepy': {
        const pts: V3[] = [];
        for (let i = 0; i < 9; i++) { const t = (i / 8) * 2 - 1; const x = ex + t * 0.045 * S, y = faceY - 0.012 * S * (1 - t * t); pts.push([x, y, frontZ(x, y) + 0.002]); }
        body.extras.push(tubeW(pts, 0.008 * S, 0.006 * S, eyeCol, 'glow'));
        break;
      }
      case 'happy': {
        const pts: V3[] = [];
        for (let i = 0; i < 9; i++) { const t = (i / 8) * 2 - 1; const x = ex + t * 0.04 * S, y = faceY + 0.018 * S * (1 - t * t) - 0.008 * S; pts.push([x, y, frontZ(x, y) + 0.002]); }
        body.extras.push(tubeW(pts, 0.01 * S, 0.007 * S, eyeCol, 'paint'));
        break;
      }
      case 'spiral': break; // aufgemalt
    }
  }
  // Mund
  const my = faceY - 0.085 * S;
  const arcPts = (w: number, curve: number, n = 9): V3[] => Array.from({ length: n }, (_, i) => { const t = (i / (n - 1)) * 2 - 1; const x = t * w, y = my + curve * t * t; return [x, y, frontZ(x, y) + 0.0015] as V3; });
  const mouthC: RGB = mix(eyeCol, [0.25, 0.05, 0.1], b.eyes === 'glow' ? 1 : 0.3);
  switch (b.mouth) {
    case 'dot': body.extras.push(dome(new THREE.Vector3(0, my, frontZ(0, my) - 0.003), new THREE.Vector3(0, 0, 1), 0.01 * S, 0.009 * S, 0.006 * S, () => mouthC, 'eye')); break;
    case 'smile': body.extras.push(tubeW(arcPts(0.035 * S, 0.014 * S), 0.0065 * S, 0.005 * S, mouthC, 'paint')); break;
    case 'flat': body.extras.push(tubeW(arcPts(0.022 * S, 0.0), 0.006 * S, 0.0045 * S, mouthC, 'paint')); break;
    case 'grin':
      body.extras.push(dome(new THREE.Vector3(0, my - 0.004 * S, frontZ(0, my) - 0.006), new THREE.Vector3(0, 0, 1), 0.035 * S, 0.022 * S, 0.008 * S, (u, v) => (v > 0.25 ? [0.97, 0.95, 0.92] : v < -0.35 ? [0.95, 0.45, 0.5] : [0.35, 0.06, 0.12]), 'eye', 0, true));
      break;
    case 'o': body.extras.push(tubeW(Array.from({ length: 13 }, (_, i) => { const a = (i / 12) * Math.PI * 2; const x = Math.cos(a) * 0.014 * S, y = my + Math.sin(a) * 0.017 * S; return [x, y, frontZ(x, y) + 0.0015] as V3; }), 0.005 * S, 0.004 * S, mouthC, 'paint')); break;
    case 'cat': {
      const pts: V3[] = [];
      for (let i = 0; i < 13; i++) { const t = (i / 12) * 2 - 1; const x = t * 0.035 * S, y = my - 0.012 * S * Math.abs(Math.sin(t * Math.PI)); pts.push([x, y, frontZ(x, y) + 0.0015]); }
      body.extras.push(tubeW(pts, 0.006 * S, 0.0045 * S, mouthC, 'paint'));
      break;
    }
  }
  return { parts: [body, nubs], rig: c.rig, faceZ: fz };
}

// ------------------------------------------------------------------ Zusatzgeometrie (Weltkoordinaten, Kopfknochen)
/** Abgeflachte Halbkugel ("Aufkleber-Auge") um Mittelpunkt C mit Blickrichtung n. color(u, v) mit u,v ∈ [-1, 1]. */
function dome(C: THREE.Vector3, n: THREE.Vector3, rx: number, ry: number, depth: number, color: (u: number, v: number) => RGB, mat: Mat, star = 0, flatBack = false): ExtraMesh {
  const positions: number[] = [], normals: number[] = [], colors: number[] = [], mats: Mat[] = [], indices: number[] = [];
  const up = new THREE.Vector3(0, 1, 0), side = new THREE.Vector3().crossVectors(up, n).normalize(), u2 = new THREE.Vector3().crossVectors(n, side).normalize();
  const rings = 10, seg = 28;
  for (let r = 0; r <= rings; r++) {
    const t = r / rings; // 0 = Spitze, 1 = Rand
    const ang = t * Math.PI / 2;
    for (let k = 0; k < seg; k++) {
      const phi = (k / seg) * Math.PI * 2;
      let rad = Math.sin(ang);
      if (star) rad *= 0.6 + 0.4 * Math.abs(Math.cos((phi * star) / 2));
      const lu = Math.cos(phi) * rad, lv = Math.sin(phi) * rad;
      const h = Math.cos(ang) * depth;
      const p = C.clone().addScaledVector(side, lu * rx).addScaledVector(u2, lv * ry).addScaledVector(n, h);
      const nn = side.clone().multiplyScalar(lu / rx).addScaledVector(u2, lv / ry).addScaledVector(n, (Math.cos(ang) + 0.001) / depth).normalize();
      positions.push(p.x, p.y, p.z); normals.push(nn.x, nn.y, nn.z); colors.push(...color(lu, lv)); mats.push(mat);
    }
  }
  for (let r = 0; r < rings; r++) for (let k = 0; k < seg; k++) {
    const a = r * seg + k, b = r * seg + ((k + 1) % seg), c = (r + 1) * seg + k, d = (r + 1) * seg + ((k + 1) % seg);
    indices.push(a, c, b, b, c, d);
  }
  void flatBack;
  return { positions, normals, colors, mats, indices, bone: BONE_INDEX.head };
}

/** Röhre (Weltkoordinaten) mit elliptischem Querschnitt, Normale grob nach vorne. */
function tubeW(pts: V3[], rw: number, rd: number, color: RGB, mat: Mat, seg = 10): ExtraMesh {
  const positions: number[] = [], normals: number[] = [], colors: number[] = [], mats: Mat[] = [], indices: number[] = [];
  const P = pts.map((p) => new THREE.Vector3(...p));
  const n = P.length;
  const push = (v: THREE.Vector3, nn: THREE.Vector3) => { positions.push(v.x, v.y, v.z); normals.push(nn.x, nn.y, nn.z); colors.push(...color); mats.push(mat); };
  for (let i = 0; i < n; i++) {
    const tng = P[Math.min(n - 1, i + 1)].clone().sub(P[Math.max(0, i - 1)]).normalize();
    const up = new THREE.Vector3(0, 0, 1);
    up.sub(tng.clone().multiplyScalar(up.dot(tng))).normalize();
    const side = new THREE.Vector3().crossVectors(tng, up).normalize();
    for (let k = 0; k < seg; k++) {
      const a = (k / seg) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      push(P[i].clone().addScaledVector(side, ca * rw).addScaledVector(up, sa * rd), side.clone().multiplyScalar(ca / rw).addScaledVector(up, sa / rd).normalize());
    }
  }
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < seg; k++) {
    const a = i * seg + k, b = i * seg + ((k + 1) % seg), c = (i + 1) * seg + k, d = (i + 1) * seg + ((k + 1) % seg);
    indices.push(a, c, b, b, c, d);
  }
  for (const [i, dir] of [[0, -1], [n - 1, 1]] as const) {
    const tng = P[Math.min(n - 1, i + 1)].clone().sub(P[Math.max(0, i - 1)]).normalize().multiplyScalar(dir);
    const ti = positions.length / 3;
    push(P[i].clone().addScaledVector(tng, Math.min(rw, rd) * 0.9), tng);
    for (let k = 0; k < seg; k++) { const a = i * seg + k, b = i * seg + ((k + 1) % seg); if (dir > 0) indices.push(a, b, ti); else indices.push(b, a, ti); }
  }
  return { positions, normals, colors, mats, indices, bone: BONE_INDEX.head };
}
