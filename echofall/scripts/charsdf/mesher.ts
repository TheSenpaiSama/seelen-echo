// Surface Nets über einem Distanzfeld – mit schmalem Band (nur nahe der Oberfläche fein ausgewertet),
// Projektion der Vertices auf die Oberfläche und Normalen aus dem Gradienten.
import type { V3 } from './sdf';

export interface RawMesh { positions: Float32Array; normals: Float32Array; indices: Uint32Array }

export function surfaceNets(f: (x: number, y: number, z: number) => number, min: V3, max: V3, h: number): RawMesh {
  const pad = 2 * h;
  const ox = min[0] - pad, oy = min[1] - pad, oz = min[2] - pad;
  const nx = Math.ceil((max[0] - min[0] + 2 * pad) / h) + 1;
  const ny = Math.ceil((max[1] - min[1] + 2 * pad) / h) + 1;
  const nz = Math.ceil((max[2] - min[2] + 2 * pad) / h) + 1;
  const N = nx * ny * nz;
  const grid = new Float32Array(N);
  const done = new Uint8Array(N);
  const idx = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  // Grobes Raster
  const C = 4;
  const cx = Math.ceil((nx - 1) / C) + 1, cy = Math.ceil((ny - 1) / C) + 1, cz = Math.ceil((nz - 1) / C) + 1;
  const coarse = new Float32Array(cx * cy * cz);
  for (let k = 0; k < cz; k++) for (let j = 0; j < cy; j++) for (let i = 0; i < cx; i++) {
    coarse[i + cx * (j + cy * k)] = f(ox + Math.min(i * C, nx - 1) * h, oy + Math.min(j * C, ny - 1) * h, oz + Math.min(k * C, nz - 1) * h);
  }
  const thresh = C * h * 1.75 * 1.6;
  for (let k = 0; k < cz - 1; k++) for (let j = 0; j < cy - 1; j++) for (let i = 0; i < cx - 1; i++) {
    let near = false, sgn = 0;
    for (let c = 0; c < 8; c++) {
      const v = coarse[(i + (c & 1)) + cx * ((j + ((c >> 1) & 1)) + cy * (k + ((c >> 2) & 1)))];
      if (Math.abs(v) < thresh) near = true;
      sgn = v;
    }
    const i0 = i * C, j0 = j * C, k0 = k * C;
    const i1 = Math.min(i0 + C, nx - 1), j1 = Math.min(j0 + C, ny - 1), k1 = Math.min(k0 + C, nz - 1);
    for (let kk = k0; kk <= k1; kk++) for (let jj = j0; jj <= j1; jj++) for (let ii = i0; ii <= i1; ii++) {
      const id = idx(ii, jj, kk);
      if (done[id] === 2) continue;
      if (near) { grid[id] = f(ox + ii * h, oy + jj * h, oz + kk * h); done[id] = 2; }
      else if (!done[id]) { grid[id] = sgn > 0 ? thresh : -thresh; done[id] = 1; }
    }
  }
  // Vertices je Zelle
  const cellVert = new Int32Array(N).fill(-1);
  const pos: number[] = [];
  const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const cv = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let mask = 0;
    for (let c = 0; c < 8; c++) {
      const v = grid[idx(i + (c & 1), j + ((c >> 1) & 1), k + ((c >> 2) & 1))];
      cv[c] = v;
      if (v < 0) mask |= 1 << c;
    }
    if (mask === 0 || mask === 255) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [a, b] of EDGES) {
      const va = cv[a], vb = cv[b];
      if ((va < 0) === (vb < 0)) continue;
      const t = va / (va - vb);
      sx += (a & 1) + (((b & 1) - (a & 1)) * t);
      sy += ((a >> 1) & 1) + ((((b >> 1) & 1) - ((a >> 1) & 1)) * t);
      sz += ((a >> 2) & 1) + ((((b >> 2) & 1) - ((a >> 2) & 1)) * t);
      n++;
    }
    cellVert[idx(i, j, k)] = pos.length / 3;
    pos.push(ox + (i + sx / n) * h, oy + (j + sy / n) * h, oz + (k + sz / n) * h);
  }
  // Flächen
  const tri: number[] = [];
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) { const t = b; b = d; d = t; }
    // kürzere Diagonale
    const d1 = dist2(pos, a, c), d2 = dist2(pos, b, d);
    if (d1 < d2) tri.push(a, b, c, a, c, d);
    else tri.push(a, b, d, b, c, d);
  };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const v0 = grid[idx(i, j, k)];
    const in0 = v0 < 0;
    // x-Kante
    if (i < nx - 1 && in0 !== grid[idx(i + 1, j, k)] < 0) quad(cellVert[idx(i, j - 1, k - 1)], cellVert[idx(i, j, k - 1)], cellVert[idx(i, j, k)], cellVert[idx(i, j - 1, k)], !in0);
    if (j < ny - 1 && in0 !== grid[idx(i, j + 1, k)] < 0) quad(cellVert[idx(i - 1, j, k - 1)], cellVert[idx(i - 1, j, k)], cellVert[idx(i, j, k)], cellVert[idx(i, j, k - 1)], !in0);
    if (k < nz - 1 && in0 !== grid[idx(i, j, k + 1)] < 0) quad(cellVert[idx(i - 1, j - 1, k)], cellVert[idx(i, j - 1, k)], cellVert[idx(i, j, k)], cellVert[idx(i - 1, j, k)], !in0);
  }
  const positions = new Float32Array(pos);
  const normals = new Float32Array(positions.length);
  // Auf die Oberfläche projizieren, Normalen aus dem Gradienten
  const e = h * 0.35;
  for (let v = 0; v < positions.length; v += 3) {
    let x = positions[v], y = positions[v + 1], z = positions[v + 2];
    let gx = 0, gy = 0, gz = 0;
    for (let it = 0; it < 2; it++) {
      const d = f(x, y, z);
      gx = f(x + e, y, z) - f(x - e, y, z); gy = f(x, y + e, z) - f(x, y - e, z); gz = f(x, y, z + e) - f(x, y, z - e);
      const gl = Math.hypot(gx, gy, gz) || 1;
      gx /= gl; gy /= gl; gz /= gl;
      const step = Math.max(-h * 0.5, Math.min(h * 0.5, d));
      x -= gx * step; y -= gy * step; z -= gz * step;
    }
    positions[v] = x; positions[v + 1] = y; positions[v + 2] = z;
    normals[v] = gx; normals[v + 1] = gy; normals[v + 2] = gz;
  }
  return { positions, normals, indices: new Uint32Array(tri) };
}

function dist2(p: number[], a: number, b: number) {
  const dx = p[a * 3] - p[b * 3], dy = p[a * 3 + 1] - p[b * 3 + 1], dz = p[a * 3 + 2] - p[b * 3 + 2];
  return dx * dx + dy * dy + dz * dz;
}
