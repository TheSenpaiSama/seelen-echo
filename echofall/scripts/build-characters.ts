// Baut alle Spielfiguren offline:
//   Distanzfeld-Modell → Surface Nets (glatt) → meshoptimizer (LOD0 ≈ 12k, LOD1 ≈ 3k, LOD2 ≈ 0,8k Dreiecke)
//   → xatlas-UVs für LOD0 → Texturbacken je Texel aus dem detaillierten Distanzfeld
//     (Farbe + Umgebungsverdeckung + Glanz; Normal-Map + Leuchten + Haut) → Knochengewichte
//   → public/chars/<id>.json (gzip, Base64), <id>_c.webp, <id>_n.webp und src/render/charManifest.gen.ts.
// Aufruf: npx vite-node scripts/build-characters.ts [id ...]
import { writeFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { MeshoptSimplifier } from 'meshoptimizer';
import { CHARACTERS, NPC_CHARACTERS, type CharacterDesign } from '../src/data/cosmetics';
import { modelBlob } from './charsdf/blob';
import { BLOBS } from '../src/data/blobs';
import { surfaceNets } from './charsdf/mesher';
import { unwrap } from './charsdf/atlas';
import { DETAIL, type Part, type Mat, type ExtraMesh, type Prim } from './charsdf/sdf';
import { CHAR_FORMAT_VERSION, MAT_SURF } from '../src/render/charFormat';

const ROOT = new URL('../', import.meta.url).pathname;
const OUTDIR = ROOT + 'public/chars/';
const TEX = 1024, NTEX = 512;

interface LodMesh { pos: number[]; nor: number[]; uv: number[] | null; col: number[] | null; surf: number[] | null; skinI: number[]; skinW: number[]; idx: number[] }
const newLod = (uv: boolean): LodMesh => ({ pos: [], nor: [], uv: uv ? [] : null, col: uv ? null : [], surf: uv ? null : [], skinI: [], skinW: [], idx: [] });

const surfOf = (m: Mat) => MAT_SURF[m];

// ------------------------------------------------------------------ Hilfen
function orient(P: Float32Array | number[], N: Float32Array | number[], I: Uint32Array | number[]) {
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
    const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    const nx = N[a * 3] + N[b * 3] + N[c * 3], ny = N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1], nz = N[a * 3 + 2] + N[b * 3 + 2] + N[c * 3 + 2];
    if (fx * nx + fy * ny + fz * nz < 0) { I[t + 1] = c; I[t + 2] = b; }
  }
}

/** Kompakte Teilmesh-Kopie nach Vereinfachung. */
function compact(ind: Uint32Array, P: Float32Array, N: Float32Array) {
  const map = new Map<number, number>();
  const pos: number[] = [], nor: number[] = [], idx: number[] = [];
  for (const v of ind) {
    let r = map.get(v);
    if (r === undefined) { r = map.size; map.set(v, r); pos.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); nor.push(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]); }
    idx.push(r);
  }
  return { pos, nor, idx };
}

function paintAt(prims: Prim[], x: number, y: number, z: number) {
  let best = prims[0], bd = Infinity;
  for (const p of prims) {
    if (p.lb(x, y, z) > bd + 0.01) continue;
    const e = Math.abs(p.d(x, y, z)) - p.bias;
    if (e < bd) { bd = e; best = p; }
  }
  const lp: [number, number, number] = [0, 0, 0];
  best.local(x, y, z, lp);
  return best.paint(lp[0], lp[1], lp[2]);
}

function weightsFor(part: Part, x: number, y: number, z: number): [number[], number[]] {
  const acc = new Map<number, number>();
  let dmin = Infinity;
  const ds: [number, number][] = [];
  for (const p of part.weightPrims.length ? part.weightPrims : part.allPrims()) {
    if (p.lb(x, y, z) > 0.12 + part.weightFalloff * 4) continue;
    const dd = p.d(x, y, z);
    ds.push([p.bone, dd]);
    if (dd < dmin) dmin = dd;
  }
  for (const [bone, dd] of ds) acc.set(bone, (acc.get(bone) ?? 0) + Math.exp(-Math.max(0, dd - dmin) / part.weightFalloff));
  const sorted = [...acc].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const total = sorted.reduce((s, e) => s + e[1], 0);
  const kept = sorted.filter((e) => e[1] / total > 0.04);
  const t2 = kept.reduce((s, e) => s + e[1], 0);
  const idx = [0, 0, 0, 0], wt = [0, 0, 0, 0];
  kept.forEach(([b, w], i) => { idx[i] = b; wt[i] = w / t2; });
  return [idx, wt];
}

function makeAO(parts: Part[]) {
  const bounds = parts.map((p) => p.bounds());
  const globalD = (x: number, y: number, z: number) => {
    let m = 1e9;
    for (let i = 0; i < parts.length; i++) {
      const b = bounds[i];
      const lb = Math.hypot(Math.max(b.min[0] - x, 0, x - b.max[0]), Math.max(b.min[1] - y, 0, y - b.max[1]), Math.max(b.min[2] - z, 0, z - b.max[2]));
      if (lb > m) continue;
      m = Math.min(m, parts[i].d(x, y, z));
    }
    return m;
  };
  return (x: number, y: number, z: number, nx: number, ny: number, nz: number) => {
    const was = DETAIL.on;
    DETAIL.on = false;
    let occ = 0, sca = 1;
    for (let i = 1; i <= 5; i++) {
      const h = 0.005 + 0.014 * i;
      occ += (h - globalD(x + nx * h, y + ny * h, z + nz * h)) * sca;
      sca *= 0.72;
    }
    DETAIL.on = was;
    return Math.max(0.38, Math.min(1, 1 - 2.4 * occ));
  };
}

// ------------------------------------------------------------------ Eine Figur
async function buildOne(id: string, d: CharacterDesign) {
  const t0 = Date.now();
  const bd = BLOBS[id];
  if (!bd) throw new Error('Kein Blob-Design für ' + id);
  const { parts } = modelBlob(bd);
  const H = bd.size;
  const ao = makeAO(parts);
  DETAIL.on = false;
  const lod: LodMesh[] = [newLod(true), newLod(false), newLod(false)];
  interface Src { kind: 'part'; part: Part; pos: number[]; nor: number[]; idx: number[]; scale: number }
  interface SrcX { kind: 'extra'; ex: ExtraMesh; part: Part; scale: number }
  const atlasSrc: (Src | SrcX)[] = [];
  for (const part of parts) {
    const b = part.bounds();
    const raw = surfaceNets((x, y, z) => part.d(x, y, z), b.min, b.max, part.res * H);
    orient(raw.positions, raw.normals, raw.indices);
    const prims = part.allPrims();
    // LOD0: rein geometrisch vereinfacht (Details kommen aus den Texturen)
    const [s0] = MeshoptSimplifier.simplify(raw.indices, raw.positions, 3, part.targetTris * 3, 0.02, []);
    const c0 = compact(s0, raw.positions, raw.normals);
    atlasSrc.push({ kind: 'part', part, ...c0, scale: part.name === 'nubs' ? 1.4 : 1 });
    // LOD1/LOD2 mit Vertexfarben
    for (const [L, target] of [[1, part.lodTris], [2, Math.max(40, Math.round(part.lodTris * 0.3))]] as const) {
      const [s] = MeshoptSimplifier.simplify(raw.indices, raw.positions, 3, target * 3, 0.2, []);
      const c = compact(s, raw.positions, raw.normals);
      const m = lod[L], base = m.pos.length / 3;
      for (let v = 0; v < c.pos.length / 3; v++) {
        const x = c.pos[v * 3], y = c.pos[v * 3 + 1], z = c.pos[v * 3 + 2];
        const pt = paintAt(prims, x, y, z);
        const sf = surfOf(pt.m);
        const k = sf[1] > 0.5 ? 1 : ao(x, y, z, c.nor[v * 3], c.nor[v * 3 + 1], c.nor[v * 3 + 2]);
        m.pos.push(x, y, z); m.nor.push(c.nor[v * 3], c.nor[v * 3 + 1], c.nor[v * 3 + 2]);
        m.col!.push(pt.c[0] * k, pt.c[1] * k, pt.c[2] * k); m.surf!.push(...sf);
        const [i, w] = weightsFor(part, x, y, z);
        m.skinI.push(...i); m.skinW.push(...w);
      }
      for (const i of c.idx) m.idx.push(base + i);
    }
    process.stdout.write(`  ${part.name}: roh ${raw.indices.length / 3} T → ${c0.idx.length / 3} T\n`);
  }
  for (const part of parts) for (const ex of part.extras) {
    orient(ex.positions, ex.normals, ex.indices);
    atlasSrc.push({ kind: 'extra', ex, part, scale: 2.4 });
    const m = lod[1], base = m.pos.length / 3;
    m.pos.push(...ex.positions); m.nor.push(...ex.normals); m.col!.push(...ex.colors);
    for (const mt of ex.mats) m.surf!.push(...surfOf(mt));
    for (let i = 0; i < ex.positions.length / 3; i++) { const [si, sw] = weightsFor(part, ex.positions[i * 3], ex.positions[i * 3 + 1], ex.positions[i * 3 + 2]); m.skinI.push(...si); m.skinW.push(...sw); }
    for (const i of ex.indices) m.idx.push(base + i);
  }

  // ---------------- UV-Atlas
  const atlas = await unwrap(atlasSrc.map((s) => ({
    positions: new Float32Array(s.kind === 'part' ? s.pos : s.ex.positions),
    indices: new Uint16Array(s.kind === 'part' ? s.idx : s.ex.indices),
    scale: s.scale,
  })), TEX, 6);

  // ---------------- Backen
  const col = new Float32Array(TEX * TEX * 4), nrm = new Float32Array(TEX * TEX * 4), filled = new Uint8Array(TEX * TEX);
  const L0 = lod[0];
  atlas.meshes.forEach((am, mi) => {
    const src = atlasSrc[mi];
    const P = am.positions, U = am.uvs, I = am.indices;
    const nV = P.length / 3;
    const N = new Float32Array(nV * 3);
    const exCol = new Float32Array(nV * 3), exSurf = new Float32Array(nV * 3);
    for (let v = 0; v < nV; v++) {
      const o = am.oldIndex[v];
      if (src.kind === 'part') { N[v * 3] = src.nor[o * 3]; N[v * 3 + 1] = src.nor[o * 3 + 1]; N[v * 3 + 2] = src.nor[o * 3 + 2]; }
      else {
        N[v * 3] = src.ex.normals[o * 3]; N[v * 3 + 1] = src.ex.normals[o * 3 + 1]; N[v * 3 + 2] = src.ex.normals[o * 3 + 2];
        exCol.set(src.ex.colors.slice(o * 3, o * 3 + 3), v * 3);
        exSurf.set(surfOf(src.ex.mats[o]), v * 3);
      }
    }
    const base = L0.pos.length / 3;
    for (let v = 0; v < nV; v++) {
      L0.pos.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); L0.nor.push(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]); L0.uv!.push(U[v * 2], U[v * 2 + 1]);
      if (src.kind === 'part') { const [i, w] = weightsFor(src.part, P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); L0.skinI.push(...i); L0.skinW.push(...w); }
      else { const [si, sw] = weightsFor(src.part, P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); L0.skinI.push(...si); L0.skinW.push(...sw); }
    }
    for (const i of I) L0.idx.push(base + i);
    const prims = src.kind === 'part' ? src.part.allPrims() : [];
    for (let t = 0; t < I.length; t += 3) {
      const ia = I[t], ib = I[t + 1], ic = I[t + 2];
      const ax = U[ia * 2] * TEX, ay = U[ia * 2 + 1] * TEX, bx = U[ib * 2] * TEX, by = U[ib * 2 + 1] * TEX, cx = U[ic * 2] * TEX, cy = U[ic * 2 + 1] * TEX;
      const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      if (Math.abs(area) < 1e-9) continue;
      const e1 = [P[ib * 3] - P[ia * 3], P[ib * 3 + 1] - P[ia * 3 + 1], P[ib * 3 + 2] - P[ia * 3 + 2]];
      const e2 = [P[ic * 3] - P[ia * 3], P[ic * 3 + 1] - P[ia * 3 + 1], P[ic * 3 + 2] - P[ia * 3 + 2]];
      const du1 = U[ib * 2] - U[ia * 2], dv1 = U[ib * 2 + 1] - U[ia * 2 + 1], du2 = U[ic * 2] - U[ia * 2], dv2 = U[ic * 2 + 1] - U[ia * 2 + 1];
      const r = 1 / (du1 * dv2 - du2 * dv1 || 1e-12);
      const T = [0, 1, 2].map((k) => (e1[k] * dv2 - e2[k] * dv1) * r), B = [0, 1, 2].map((k) => (e2[k] * du1 - e1[k] * du2) * r);
      const tl = Math.hypot(...T) || 1, bl = Math.hypot(...B) || 1;
      for (let k = 0; k < 3; k++) { T[k] /= tl; B[k] /= bl; }
      const minX = Math.max(0, Math.floor(Math.min(ax, bx, cx) - 1)), maxX = Math.min(TEX - 1, Math.ceil(Math.max(ax, bx, cx) + 1));
      const minY = Math.max(0, Math.floor(Math.min(ay, by, cy) - 1)), maxY = Math.min(TEX - 1, Math.ceil(Math.max(ay, by, cy) + 1));
      for (let py = minY; py <= maxY; py++) for (let px = minX; px <= maxX; px++) {
        const qx = px + 0.5, qy = py + 0.5;
        let w1 = ((bx - qx) * (cy - qy) - (cx - qx) * (by - qy)) / area;
        let w2 = ((cx - qx) * (ay - qy) - (ax - qx) * (cy - qy)) / area;
        let w3 = 1 - w1 - w2;
        const inside = w1 >= -0.001 && w2 >= -0.001 && w3 >= -0.001;
        const ti = py * TEX + px;
        if (!inside) {
          if (filled[ti] || w1 < -0.15 || w2 < -0.15 || w3 < -0.15) continue;
          w1 = Math.max(0, w1); w2 = Math.max(0, w2); w3 = Math.max(0, w3);
          const s = w1 + w2 + w3; w1 /= s; w2 /= s; w3 /= s;
        } else if (filled[ti] === 2) continue;
        let x = P[ia * 3] * w1 + P[ib * 3] * w2 + P[ic * 3] * w3, y = P[ia * 3 + 1] * w1 + P[ib * 3 + 1] * w2 + P[ic * 3 + 1] * w3, z = P[ia * 3 + 2] * w1 + P[ib * 3 + 2] * w2 + P[ic * 3 + 2] * w3;
        let nx = N[ia * 3] * w1 + N[ib * 3] * w2 + N[ic * 3] * w3, ny = N[ia * 3 + 1] * w1 + N[ib * 3 + 1] * w2 + N[ic * 3 + 1] * w3, nz = N[ia * 3 + 2] * w1 + N[ib * 3 + 2] * w2 + N[ic * 3 + 2] * w3;
        const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
        let cr: number, cg: number, cb: number, gloss: number, emit: number, skin: number;
        let hx = nx, hy = ny, hz = nz;
        if (src.kind === 'part') {
          const part = src.part;
          DETAIL.on = true;
          for (let it = 0; it < 4; it++) {
            const dd = part.d(x, y, z);
            const st = Math.max(-0.012, Math.min(0.012, dd));
            x -= nx * st; y -= ny * st; z -= nz * st;
          }
          const e = 0.0005;
          hx = part.d(x + e, y, z) - part.d(x - e, y, z); hy = part.d(x, y + e, z) - part.d(x, y - e, z); hz = part.d(x, y, z + e) - part.d(x, y, z - e);
          const hl = Math.hypot(hx, hy, hz) || 1; hx /= hl; hy /= hl; hz /= hl;
          if (hx * nx + hy * ny + hz * nz < 0.2) { hx = nx; hy = ny; hz = nz; }
          const pt = paintAt(prims, x, y, z);
          DETAIL.on = false;
          const sf = surfOf(pt.m);
          const k = sf[1] > 0.5 ? 1 : ao(x, y, z, hx, hy, hz);
          cr = pt.c[0] * k; cg = pt.c[1] * k; cb = pt.c[2] * k;
          [gloss, emit, skin] = sf;
        } else {
          cr = exCol[ia * 3] * w1 + exCol[ib * 3] * w2 + exCol[ic * 3] * w3;
          cg = exCol[ia * 3 + 1] * w1 + exCol[ib * 3 + 1] * w2 + exCol[ic * 3 + 1] * w3;
          cb = exCol[ia * 3 + 2] * w1 + exCol[ib * 3 + 2] * w2 + exCol[ic * 3 + 2] * w3;
          gloss = exSurf[ia * 3] * w1 + exSurf[ib * 3] * w2 + exSurf[ic * 3] * w3;
          emit = exSurf[ia * 3 + 1] * w1 + exSurf[ib * 3 + 1] * w2 + exSurf[ic * 3 + 1] * w3;
          skin = exSurf[ia * 3 + 2] * w1 + exSurf[ib * 3 + 2] * w2 + exSurf[ic * 3 + 2] * w3;
        }
        const tx = hx * T[0] + hy * T[1] + hz * T[2], ty = hx * B[0] + hy * B[1] + hz * B[2];
        col[ti * 4] = cr; col[ti * 4 + 1] = cg; col[ti * 4 + 2] = cb; col[ti * 4 + 3] = gloss;
        nrm[ti * 4] = tx; nrm[ti * 4 + 1] = ty; nrm[ti * 4 + 2] = emit; nrm[ti * 4 + 3] = skin;
        filled[ti] = inside ? 2 : 1;
      }
    }
  });
  if (process.env.UVDEBUG) {
    let miss = 0, missHigh = 0;
    for (let v = 0; v < L0.uv!.length / 2; v++) {
      const px = Math.min(TEX - 1, Math.floor(L0.uv![v * 2] * TEX)), py = Math.min(TEX - 1, Math.floor(L0.uv![v * 2 + 1] * TEX));
      let ok = false;
      for (let dy = -2; dy <= 2 && !ok; dy++) for (let dx = -2; dx <= 2; dx++) { const x = px + dx, y = py + dy; if (x >= 0 && y >= 0 && x < TEX && y < TEX && filled[y * TEX + x]) { ok = true; break; } }
      if (!ok) { miss++; if (L0.pos[v * 3 + 1] > 1.28) missHigh++; }
    }
    console.log('UV-Debug: Vertices ohne Texel', miss, 'davon oben', missHigh, 'von', L0.uv!.length / 2, 'atlas', atlas.width, atlas.height);
  }
  dilate(col, nrm, filled, TEX, 12);

  // ---------------- Kodieren
  const cBytes = Buffer.alloc(TEX * TEX * 4);
  for (let i = 0; i < TEX * TEX; i++) {
    for (let k = 0; k < 3; k++) cBytes[i * 4 + k] = Math.round(Math.pow(Math.max(0, Math.min(1, col[i * 4 + k])), 1 / 2.2) * 255);
    cBytes[i * 4 + 3] = Math.round((0.5 + 0.5 * Math.max(0, Math.min(1, col[i * 4 + 3]))) * 255); // nie 0 (WebP verwirft sonst RGB)
  }
  const nBytes = Buffer.alloc(NTEX * NTEX * 4);
  const f = TEX / NTEX;
  for (let y = 0; y < NTEX; y++) for (let x = 0; x < NTEX; x++) {
    let sx = 0, sy = 0, se = 0, ss = 0, n = 0;
    for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) {
      const ti = (y * f + j) * TEX + (x * f + i);
      sx += nrm[ti * 4]; sy += nrm[ti * 4 + 1]; se += nrm[ti * 4 + 2]; ss += nrm[ti * 4 + 3]; n++;
    }
    const o = (y * NTEX + x) * 4;
    nBytes[o] = Math.round((sx / n * 0.5 + 0.5) * 255); nBytes[o + 1] = Math.round((sy / n * 0.5 + 0.5) * 255);
    nBytes[o + 2] = Math.round(Math.min(1, se / n) * 255); nBytes[o + 3] = Math.round((0.5 + 0.5 * Math.min(1, ss / n)) * 255);
  }
  mkdirSync(OUTDIR, { recursive: true });
  await sharp(cBytes, { raw: { width: TEX, height: TEX, channels: 4 } }).webp({ quality: 88, alphaQuality: 95, effort: 6 }).toFile(OUTDIR + `${id}_c.webp`);
  await sharp(nBytes, { raw: { width: NTEX, height: NTEX, channels: 4 } }).webp({ quality: 92, alphaQuality: 95, effort: 6 }).toFile(OUTDIR + `${id}_n.webp`);
  // Als JSON (Base64 von gzip): wird von jedem Webserver und Artifact-Hosting ausgeliefert
  writeFileSync(OUTDIR + `${id}.json`, JSON.stringify({ v: CHAR_FORMAT_VERSION, gz: gzipSync(encode(lod), { level: 9 }).toString('base64') }));
  const sz = (fn: string) => (readFileSync(OUTDIR + fn).length / 1024).toFixed(0);
  console.log(`${id}: LOD0 ${L0.idx.length / 3} T / ${L0.pos.length / 3} V, LOD1 ${lod[1].idx.length / 3} T, LOD2 ${lod[2].idx.length / 3} T | dat ${sz(id + '.json')} KB, Farbe ${sz(id + '_c.webp')} KB, Normal ${sz(id + '_n.webp')} KB | ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}

/** Leere Texel mit dem Mittel gefüllter Nachbarn auffüllen (gegen Nähte bei Mipmaps). */
function dilate(a: Float32Array, b: Float32Array, filled: Uint8Array, S: number, passes: number) {
  for (let p = 0; p < passes; p++) {
    const add: number[] = [];
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = y * S + x;
      if (filled[i]) continue;
      let n = 0;
      const acc = [0, 0, 0, 0, 0, 0, 0, 0];
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= S || yy >= S) continue;
        const j = yy * S + xx;
        if (!filled[j]) continue;
        for (let k = 0; k < 4; k++) { acc[k] += a[j * 4 + k]; acc[k + 4] += b[j * 4 + k]; }
        n++;
      }
      if (!n) continue;
      for (let k = 0; k < 4; k++) { a[i * 4 + k] = acc[k] / n; b[i * 4 + k] = acc[k + 4] / n; }
      add.push(i);
    }
    for (const i of add) filled[i] = 1;
  }
}

/** Binärformat v2 (siehe src/render/charFormat.ts). */
function encode(lods: LodMesh[]): Buffer {
  const out: Buffer[] = [];
  let len = 0;
  const push = (b: Buffer) => { out.push(b); len += b.length; };
  const align = (n: number) => { if (len % n) push(Buffer.alloc(n - (len % n))); };
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const m of lods) for (let i = 0; i < m.pos.length; i += 3) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], m.pos[i + k] - 0.001); max[k] = Math.max(max[k], m.pos[i + k] + 0.001); }
  const h = Buffer.alloc(64);
  h.writeUInt32LE(CHAR_FORMAT_VERSION, 0);
  for (let k = 0; k < 3; k++) { h.writeFloatLE(min[k], 4 + k * 4); h.writeFloatLE(max[k], 16 + k * 4); }
  lods.forEach((m, i) => { h.writeUInt32LE(m.pos.length / 3, 28 + i * 12); h.writeUInt32LE(m.idx.length, 32 + i * 12); h.writeUInt32LE(m.uv ? 1 : 0, 36 + i * 12); });
  push(h);
  for (const m of lods) {
    const n = m.pos.length / 3;
    const pos = Buffer.alloc(n * 6);
    for (let i = 0; i < n * 3; i++) { const k = i % 3; pos.writeUInt16LE(Math.round(((m.pos[i] - min[k]) / (max[k] - min[k])) * 65535), i * 2); }
    push(pos);
    const nor = Buffer.alloc(n * 3);
    for (let i = 0; i < n * 3; i++) nor.writeInt8(Math.max(-127, Math.min(127, Math.round(m.nor[i] * 127))), i);
    push(nor);
    if (m.uv) {
      align(2);
      const uv = Buffer.alloc(n * 4);
      for (let i = 0; i < n * 2; i++) uv.writeUInt16LE(Math.round(Math.max(0, Math.min(1, m.uv[i])) * 65535), i * 2);
      push(uv);
    } else {
      const c = Buffer.alloc(n * 3), s = Buffer.alloc(n * 3);
      for (let i = 0; i < n * 3; i++) { c[i] = Math.round(Math.pow(Math.max(0, Math.min(1, m.col![i])), 1 / 2.2) * 255); s[i] = Math.round(Math.max(0, Math.min(1, m.surf![i])) * 255); }
      push(c); push(s);
    }
    const si = Buffer.alloc(n * 4), sw = Buffer.alloc(n * 4);
    for (let i = 0; i < n; i++) {
      const w = m.skinW.slice(i * 4, i * 4 + 4).map((x) => Math.round(x * 255));
      w[0] += 255 - w.reduce((a, b) => a + b, 0);
      for (let k = 0; k < 4; k++) { si[i * 4 + k] = m.skinI[i * 4 + k]; sw[i * 4 + k] = Math.max(0, w[k]); }
    }
    push(si); push(sw);
    align(2);
    const idx = Buffer.alloc(m.idx.length * 2);
    m.idx.forEach((v, i) => idx.writeUInt16LE(v, i * 2));
    push(idx);
    align(4);
  }
  return Buffer.concat(out);
}

async function main() {
  await MeshoptSimplifier.ready;
  const only = process.argv.slice(2);
  const all = [...CHARACTERS, ...NPC_CHARACTERS];
  for (const c of all) {
    if (only.length && !only.includes(c.id)) continue;
    await buildOne(c.id, c.design);
  }
  // Manifest mit Inhalts-Prüfsumme (verhindert veraltete Daten im Browser-Cache)
  const hash = createHash('sha1');
  const ids = all.map((c) => c.id).filter((id) => existsSync(OUTDIR + id + '.json'));
  for (const id of ids) for (const f of [`${id}.json`, `${id}_c.webp`, `${id}_n.webp`]) hash.update(readFileSync(OUTDIR + f));
  writeFileSync(ROOT + 'src/render/charManifest.gen.ts', `// Automatisch erzeugt von scripts/build-characters.ts – nicht von Hand bearbeiten.\nexport const CHAR_IDS: readonly string[] = ${JSON.stringify(ids)};\nexport const CHAR_HASH = '${hash.digest('hex').slice(0, 10)}';\n`);
}
main();
