// Statische + dynamische Kollisionswelt: Terrain, achsenparallele Boxen, Rampen (Treppen, Dächer),
// vertikale Zylinder (Baumstämme, Säulen). Räumliches Gitter für schnelle Abfragen und Raycasts.
import type { Heightfield } from './heightfield';
import { HALF, SEA_LEVEL } from './mapdata';

export type SurfaceMat = 'grass' | 'dirt' | 'sand' | 'stone' | 'wood' | 'metal' | 'concrete' | 'water' | 'snow' | 'mud' | 'flesh';

export interface Box {
  id: number;
  minX: number; minY: number; minZ: number; maxX: number; maxY: number; maxZ: number;
  mat: SurfaceMat;
  enabled: boolean;
  kind: 'solid' | 'door' | 'breakable';
  /** Beliebige Rückreferenz (Tür, zerstörbares Objekt …) */
  ref?: unknown;
  /** Kugeln durchschlagen z. B. Zäune nicht – aber Sicht geht durch Gitter: */
  seeThrough?: boolean;
}
export interface Ramp {
  id: number; minX: number; minZ: number; maxX: number; maxZ: number; y0: number; y1: number;
  axis: 'x' | 'z'; dir: 1 | -1; mat: SurfaceMat;
}
export interface Cyl { id: number; x: number; z: number; r: number; y0: number; y1: number; mat: SurfaceMat }

export interface RayHit {
  t: number; x: number; y: number; z: number; nx: number; ny: number; nz: number;
  mat: SurfaceMat; box?: Box; kind: 'terrain' | 'box' | 'ramp' | 'cyl' | 'water';
}

const CS = 8; // Gitterzellengröße in Metern
const GN = Math.ceil((HALF * 2) / CS) + 2;

export class CollisionWorld {
  boxes: Box[] = [];
  ramps: Ramp[] = [];
  cyls: Cyl[] = [];
  private cells: number[][] = []; // codiert: typ * 2^24 + index
  private stamp = new Uint32Array(1 << 18);
  private stampId = 1;
  readonly hf: Heightfield;

  constructor(hf: Heightfield) {
    this.hf = hf;
    for (let i = 0; i < GN * GN; i++) this.cells.push([]);
  }

  private cellRange(minX: number, minZ: number, maxX: number, maxZ: number, fn: (c: number[]) => void) {
    const x0 = Math.max(0, Math.floor((minX + HALF) / CS)), x1 = Math.min(GN - 1, Math.floor((maxX + HALF) / CS));
    const z0 = Math.max(0, Math.floor((minZ + HALF) / CS)), z1 = Math.min(GN - 1, Math.floor((maxZ + HALF) / CS));
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) fn(this.cells[z * GN + x]);
  }

  addBox(minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number, mat: SurfaceMat, kind: Box['kind'] = 'solid', ref?: unknown): Box {
    const b: Box = { id: this.boxes.length, minX, minY, minZ, maxX, maxY, maxZ, mat, enabled: true, kind, ref };
    this.boxes.push(b);
    const code = (0 << 24) | b.id;
    this.cellRange(minX, minZ, maxX, maxZ, (c) => c.push(code));
    return b;
  }
  addRamp(r: Omit<Ramp, 'id'>): Ramp {
    const ramp: Ramp = { ...r, id: this.ramps.length };
    this.ramps.push(ramp);
    const code = (1 << 24) | ramp.id;
    this.cellRange(r.minX, r.minZ, r.maxX, r.maxZ, (c) => c.push(code));
    return ramp;
  }
  addCyl(x: number, z: number, r: number, y0: number, y1: number, mat: SurfaceMat): Cyl {
    const c: Cyl = { id: this.cyls.length, x, z, r, y0, y1, mat };
    this.cyls.push(c);
    const code = (2 << 24) | c.id;
    this.cellRange(x - r, z - r, x + r, z + r, (cell) => cell.push(code));
    return c;
  }

  private nextStamp() {
    this.stampId++;
    if (this.stampId > 0xfffffff0) { this.stamp.fill(0); this.stampId = 1; }
    return this.stampId;
  }
  private seen(code: number, s: number) {
    // Hash über Typ und Index; Kollisionen sind harmlos (nur doppelte Prüfung entfällt nicht)
    const h = (code * 2654435761) >>> 14;
    const slot = h & (this.stamp.length - 1);
    if (this.stamp[slot] === s && this.lastCodes[slot] === code) return true;
    this.stamp[slot] = s; this.lastCodes[slot] = code;
    return false;
  }
  private lastCodes = new Int32Array(1 << 18);

  /** Ruft fn für jedes Objekt im Rechteck genau einmal auf. */
  query(minX: number, minZ: number, maxX: number, maxZ: number, fn: (type: number, idx: number) => void) {
    const s = this.nextStamp();
    this.cellRange(minX, minZ, maxX, maxZ, (c) => {
      for (const code of c) {
        if (this.seen(code, s)) continue;
        fn(code >>> 24, code & 0xffffff);
      }
    });
  }

  rampHeight(r: Ramp, x: number, z: number): number {
    const t = r.axis === 'x' ? (x - r.minX) / (r.maxX - r.minX) : (z - r.minZ) / (r.maxZ - r.minZ);
    const u = r.dir === 1 ? t : 1 - t;
    return r.y0 + (r.y1 - r.y0) * Math.min(1, Math.max(0, u));
  }

  /** Höchste begehbare Oberfläche unter maxY an Position (x,z). */
  groundAt(x: number, z: number, maxY: number, radius = 0.2): { y: number; mat: SurfaceMat; water: boolean } {
    let y = this.hf.heightAt(x, z);
    let mat: SurfaceMat = this.terrainMat(x, z, y);
    let water = false;
    this.query(x - radius, z - radius, x + radius, z + radius, (type, idx) => {
      if (type === 0) {
        const b = this.boxes[idx];
        if (!b.enabled) return;
        if (x + radius < b.minX || x - radius > b.maxX || z + radius < b.minZ || z - radius > b.maxZ) return;
        if (b.maxY <= maxY + 1e-3 && b.maxY > y) { y = b.maxY; mat = b.mat; }
      } else if (type === 1) {
        const r = this.ramps[idx];
        if (x < r.minX || x > r.maxX || z < r.minZ || z > r.maxZ) return;
        const h = this.rampHeight(r, x, z);
        if (h <= maxY + 1e-3 && h > y) { y = h; mat = r.mat; }
      } else {
        const c = this.cyls[idx];
        if (Math.hypot(x - c.x, z - c.z) < c.r * 0.95 && c.y1 <= maxY + 1e-3 && c.y1 > y) { y = c.y1; mat = c.mat; }
      }
    });
    if (y < SEA_LEVEL - 0.05) water = true;
    return { y, mat, water };
  }

  terrainMat(x: number, z: number, h: number): SurfaceMat {
    if (h < SEA_LEVEL) return 'water';
    if (this.hf.roadAt(x, z) > 0.5) return 'concrete';
    switch (this.hf.biomeAt(x, z)) {
      case 'beach': case 'desert': return 'sand';
      case 'mountain': return 'stone';
      case 'snow': return 'snow';
      case 'swamp': return 'mud';
      case 'city': return 'concrete';
      case 'farm': return 'dirt';
      default: return 'grass';
    }
  }

  /**
   * Schiebt einen Zylinder (Füße bei y, Höhe h) horizontal aus Hindernissen.
   * Hindernisse, deren Oberkante unter y+step liegt, gelten als begehbar (Stufe).
   */
  resolveHorizontal(p: { x: number; y: number; z: number }, radius: number, height: number, step: number): boolean {
    let hit = false;
    for (let iter = 0; iter < 3; iter++) {
      let moved = false;
      this.query(p.x - radius, p.z - radius, p.x + radius, p.z + radius, (type, idx) => {
        if (type === 0) {
          const b = this.boxes[idx];
          if (!b.enabled) return;
          if (b.maxY <= p.y + step || b.minY >= p.y + height) return;
          const cx = Math.max(b.minX, Math.min(p.x, b.maxX)), cz = Math.max(b.minZ, Math.min(p.z, b.maxZ));
          let dx = p.x - cx, dz = p.z - cz;
          const d2 = dx * dx + dz * dz;
          if (d2 >= radius * radius) return;
          if (d2 > 1e-8) {
            const d = Math.sqrt(d2);
            p.x += (dx / d) * (radius - d); p.z += (dz / d) * (radius - d);
          } else {
            // Mittelpunkt in der Box: kürzesten Ausweg wählen
            const pen = [p.x - b.minX, b.maxX - p.x, p.z - b.minZ, b.maxZ - p.z];
            const m = Math.min(...pen);
            if (m === pen[0]) p.x = b.minX - radius; else if (m === pen[1]) p.x = b.maxX + radius;
            else if (m === pen[2]) p.z = b.minZ - radius; else p.z = b.maxZ + radius;
          }
          moved = hit = true;
        } else if (type === 2) {
          const c = this.cyls[idx];
          if (c.y1 <= p.y + step || c.y0 >= p.y + height) return;
          const dx = p.x - c.x, dz = p.z - c.z;
          const d = Math.hypot(dx, dz), min = radius + c.r;
          if (d >= min || d < 1e-6) return;
          p.x = c.x + (dx / d) * min; p.z = c.z + (dz / d) * min;
          moved = hit = true;
        }
      });
      if (!moved) break;
    }
    return hit;
  }

  /** Niedrigste Decke über y (für Sprünge in Gebäuden). */
  ceilingAt(x: number, z: number, y: number, radius: number): number {
    let c = Infinity;
    this.query(x - radius, z - radius, x + radius, z + radius, (type, idx) => {
      if (type !== 0) return;
      const b = this.boxes[idx];
      if (!b.enabled) return;
      if (x + radius * 0.6 < b.minX || x - radius * 0.6 > b.maxX || z + radius * 0.6 < b.minZ || z - radius * 0.6 > b.maxZ) return;
      if (b.minY >= y && b.minY < c) c = b.minY;
    });
    return c;
  }

  /** Prüft, ob ein Zylinder an dieser Stelle frei ist. */
  isFree(x: number, y: number, z: number, radius: number, height: number): boolean {
    let free = true;
    this.query(x - radius, z - radius, x + radius, z + radius, (type, idx) => {
      if (!free) return;
      if (type === 0) {
        const b = this.boxes[idx];
        if (!b.enabled || b.maxY <= y + 0.05 || b.minY >= y + height) return;
        const cx = Math.max(b.minX, Math.min(x, b.maxX)), cz = Math.max(b.minZ, Math.min(z, b.maxZ));
        if ((x - cx) ** 2 + (z - cz) ** 2 < radius * radius) free = false;
      } else if (type === 2) {
        const c = this.cyls[idx];
        if (c.y1 <= y + 0.05 || c.y0 >= y + height) return;
        if (Math.hypot(x - c.x, z - c.z) < radius + c.r) free = false;
      }
    });
    if (free && this.hf.heightAt(x, z) > y + 0.6) free = false;
    return free;
  }

  // ---------------- Raycast ----------------
  raycast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxT: number, opts?: { ignoreWater?: boolean; sight?: boolean }): RayHit | null {
    if (dx === 0) dx = 1e-9;
    if (dy === 0) dy = 1e-9;
    if (dz === 0) dz = 1e-9;
    let best: RayHit | null = null;
    let bestT = maxT;
    const invX = 1 / dx, invY = 1 / dy, invZ = 1 / dz;
    const s = this.nextStamp();

    const testCell = (cell: number[]) => {
      for (const code of cell) {
        if (this.seen(code, s)) continue;
        const type = code >>> 24, idx = code & 0xffffff;
        if (type === 0) {
          const b = this.boxes[idx];
          if (!b.enabled) continue;
          if (opts?.sight && b.seeThrough) continue;
          let t1 = (b.minX - ox) * invX, t2 = (b.maxX - ox) * invX;
          let tmin = Math.min(t1, t2), tmax = Math.max(t1, t2);
          let axis = 0;
          t1 = (b.minY - oy) * invY; t2 = (b.maxY - oy) * invY;
          let ymin = Math.min(t1, t2), ymax = Math.max(t1, t2);
          if (ymin > tmin) { tmin = ymin; axis = 1; }
          tmax = Math.min(tmax, ymax);
          t1 = (b.minZ - oz) * invZ; t2 = (b.maxZ - oz) * invZ;
          ymin = Math.min(t1, t2); ymax = Math.max(t1, t2);
          if (ymin > tmin) { tmin = ymin; axis = 2; }
          tmax = Math.min(tmax, ymax);
          if (tmax < Math.max(tmin, 0) || tmin >= bestT) continue;
          if (tmin < 0) continue; // Ursprung in der Box: ignorieren (z. B. Kamera knapp in Wand)
          bestT = tmin;
          const nx = axis === 0 ? -Math.sign(dx) : 0, ny = axis === 1 ? -Math.sign(dy) : 0, nz = axis === 2 ? -Math.sign(dz) : 0;
          best = { t: tmin, x: ox + dx * tmin, y: oy + dy * tmin, z: oz + dz * tmin, nx, ny, nz, mat: b.mat, box: b, kind: 'box' };
        } else if (type === 1) {
          const r = this.ramps[idx];
          // Ebene durch die Rampe: y = y0 + k*(u - u0)
          const len = r.axis === 'x' ? r.maxX - r.minX : r.maxZ - r.minZ;
          const k = ((r.y1 - r.y0) / len) * r.dir;
          const u0 = r.dir === 1 ? (r.axis === 'x' ? r.minX : r.minZ) : (r.axis === 'x' ? r.maxX : r.maxZ);
          const ou = r.axis === 'x' ? ox : oz, du = r.axis === 'x' ? dx : dz;
          const denom = dy - k * du;
          if (Math.abs(denom) < 1e-6) continue;
          const t = (r.y0 + k * (ou - u0) - oy) / denom;
          if (t < 0 || t >= bestT) continue;
          const hx = ox + dx * t, hz = oz + dz * t;
          if (hx < r.minX || hx > r.maxX || hz < r.minZ || hz > r.maxZ) continue;
          bestT = t;
          const nl = Math.hypot(k, 1);
          best = { t, x: hx, y: oy + dy * t, z: hz, nx: r.axis === 'x' ? -k / nl : 0, ny: 1 / nl, nz: r.axis === 'z' ? -k / nl : 0, mat: r.mat, kind: 'ramp' };
        } else {
          const c = this.cyls[idx];
          const fx = ox - c.x, fz = oz - c.z;
          const a = dx * dx + dz * dz;
          if (a < 1e-9) continue;
          const bq = 2 * (fx * dx + fz * dz), cq = fx * fx + fz * fz - c.r * c.r;
          const disc = bq * bq - 4 * a * cq;
          if (disc < 0) continue;
          const t = (-bq - Math.sqrt(disc)) / (2 * a);
          if (t < 0 || t >= bestT) continue;
          const hy = oy + dy * t;
          if (hy < c.y0 || hy > c.y1) continue;
          bestT = t;
          const hx = ox + dx * t, hz = oz + dz * t;
          best = { t, x: hx, y: hy, z: hz, nx: (hx - c.x) / c.r, ny: 0, nz: (hz - c.z) / c.r, mat: c.mat, kind: 'cyl' };
        }
      }
    };

    // 2D-DDA durch das Gitter
    let cx = Math.floor((ox + HALF) / CS), cz = Math.floor((oz + HALF) / CS);
    const stepX = dx > 0 ? 1 : -1, stepZ = dz > 0 ? 1 : -1;
    const tDeltaX = Math.abs(CS / dx), tDeltaZ = Math.abs(CS / dz);
    let tMaxX = dx !== 0 ? ((dx > 0 ? (cx + 1) * CS - HALF - ox : ox - (cx * CS - HALF)) / Math.abs(dx)) : Infinity;
    let tMaxZ = dz !== 0 ? ((dz > 0 ? (cz + 1) * CS - HALF - oz : oz - (cz * CS - HALF)) / Math.abs(dz)) : Infinity;
    let tCur = 0;
    for (let n = 0; n < 512; n++) {
      if (cx >= 0 && cz >= 0 && cx < GN && cz < GN) testCell(this.cells[cz * GN + cx]);
      if (tCur > bestT) break;
      if (tMaxX < tMaxZ) { tCur = tMaxX; tMaxX += tDeltaX; cx += stepX; }
      else { tCur = tMaxZ; tMaxZ += tDeltaZ; cz += stepZ; }
      if (tCur > bestT) break;
    }

    // Terrain: Schrittweise abtasten, dann verfeinern
    const tt = this.rayTerrain(ox, oy, oz, dx, dy, dz, bestT);
    if (tt !== null && tt < bestT) {
      bestT = tt;
      const hx = ox + dx * tt, hz = oz + dz * tt;
      const n = this.hf.normalAt(hx, hz, { x: 0, y: 1, z: 0 });
      const hy = oy + dy * tt;
      best = { t: tt, x: hx, y: hy, z: hz, nx: n.x, ny: n.y, nz: n.z, mat: this.terrainMat(hx, hz, hy), kind: 'terrain' };
    }
    // Wasseroberfläche
    if (!opts?.ignoreWater && dy < 0 && oy > SEA_LEVEL) {
      const tw = (SEA_LEVEL - oy) / dy;
      if (tw < bestT && this.hf.heightAt(ox + dx * tw, oz + dz * tw) < SEA_LEVEL) {
        best = { t: tw, x: ox + dx * tw, y: SEA_LEVEL, z: oz + dz * tw, nx: 0, ny: 1, nz: 0, mat: 'water', kind: 'water' };
      }
    }
    return best;
  }

  private rayTerrain(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxT: number): number | null {
    const step = 1.5;
    let prevT = 0;
    if (oy - this.hf.heightAt(ox, oz) < 0) return null; // Ursprung unter Terrain
    for (let t = step; t <= maxT + step; t += step) {
      const tc = Math.min(t, maxT);
      const y = oy + dy * tc;
      const above = y - this.hf.heightAt(ox + dx * tc, oz + dz * tc);
      if (above < 0) {
        // Bisektion
        let a = prevT, b = tc;
        for (let i = 0; i < 8; i++) {
          const m = (a + b) / 2;
          const am = oy + dy * m - this.hf.heightAt(ox + dx * m, oz + dz * m);
          if (am > 0) a = m; else b = m;
        }
        return (a + b) / 2;
      }
      prevT = tc;
      if (tc >= maxT) break;
      // Große Schritte hoch über dem Terrain (konservativ, Hänge bis ~2:1)
      if (above > 12) t += Math.min(above * 0.3, 20);
    }
    return null;
  }

  /** Sichtlinie frei? */
  lineOfSight(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const len = Math.hypot(dx, dy, dz);
    if (len < 0.01) return true;
    const hit = this.raycast(ax, ay, az, dx / len, dy / len, dz / len, len, { ignoreWater: true, sight: true });
    return !hit || hit.t >= len - 0.05;
  }
}
