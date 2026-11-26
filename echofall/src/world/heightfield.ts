// Höhenfeld der Insel: wird einmal beim Laden berechnet und dient Rendering, Kollision,
// Vegetationsverteilung, Minimap und KI gleichermaßen (eine Quelle der Wahrheit).
import { Noise2D, smoothstep, clamp, lerp, distToPolyline } from '../core/math';
import {
  HALF, WORLD_SIZE, MAP_SEED, POIS, RIVER, RIVER_WIDTH, LAKE, ROADS, ROAD_WIDTH, MOUNTAIN_CENTER, DESERT_CENTER, SWAMP_CENTER,
  FOREST_ZONES, FARM_CENTER, type Biome, type PoiDef,
} from './mapdata';

export const GRID = 385;                       // Stützstellen pro Achse
export const CELL = WORLD_SIZE / (GRID - 1);   // ~5.33 m

export class Heightfield {
  readonly heights = new Float32Array(GRID * GRID);
  readonly biomes: Biome[] = new Array(GRID * GRID);
  readonly road = new Float32Array(GRID * GRID);    // 0..1 Straßenanteil
  readonly moist = new Float32Array(GRID * GRID);   // für Vegetationsdichte
  readonly noise = new Noise2D(MAP_SEED);
  private noise2 = new Noise2D(MAP_SEED + 7);
  readonly poiHeights = new Map<string, number>();

  constructor() {
    // 1. Natürliche Höhe in den POI-Zentren bestimmen (für das Einebnen)
    for (const p of POIS) {
      const h = this.naturalHeight(p.x, p.z);
      this.poiHeights.set(p.id, p.height ?? Math.max(2.5, h));
    }
    // 2. Raster berechnen
    for (let iz = 0; iz < GRID; iz++) {
      for (let ix = 0; ix < GRID; ix++) {
        const x = -HALF + ix * CELL, z = -HALF + iz * CELL;
        const i = iz * GRID + ix;
        const { h, road } = this.finalHeight(x, z);
        this.heights[i] = h;
        this.road[i] = road;
        this.moist[i] = this.noise2.fbm(x / 180, z / 180, 3) * 0.5 + 0.5;
      }
    }
    for (let iz = 0; iz < GRID; iz++) {
      for (let ix = 0; ix < GRID; ix++) {
        const x = -HALF + ix * CELL, z = -HALF + iz * CELL;
        this.biomes[iz * GRID + ix] = this.classify(x, z, this.heights[iz * GRID + ix]);
      }
    }
  }

  /** Landmaske 0..1 (Hauptinsel + Leuchtturminsel) */
  landMask(x: number, z: number): number {
    const ang = Math.atan2(z, x);
    const r = Math.hypot(x, z);
    const edge = 830 + 55 * this.noise.noise(Math.cos(ang) * 2.2, Math.sin(ang) * 2.2) + 30 * this.noise.noise(Math.cos(ang) * 6, Math.sin(ang) * 6);
    let m = smoothstep(edge + 30, edge - 70, r);
    // Kieselbucht: Bucht einschneiden
    m *= 1 - 0.85 * smoothstep(120, 40, Math.hypot(x + 330, z - 760));
    // Leuchtturminsel
    const li = smoothstep(80, 35, Math.hypot(x - 765, z - 650));
    m = Math.max(m, li);
    return m;
  }

  private naturalHeight(x: number, z: number): number {
    const n = this.noise;
    const land = this.landMask(x, z);
    let h = lerp(-22, 9, land);
    h += land * (n.fbm(x / 420, z / 420, 4) * 12 + n.fbm(x / 90, z / 90, 3) * 2.2);
    // Gebirge im Nordosten
    const md = Math.hypot(x - MOUNTAIN_CENTER.x, z - MOUNTAIN_CENTER.z);
    const mm = smoothstep(MOUNTAIN_CENTER.r, 90, md) * land;
    h += mm * (n.ridge(x / 260, z / 260, 5) * 125 + 15);
    // Sanfte Dünen in der Wüste
    const dd = Math.hypot(x - DESERT_CENTER.x, z - DESERT_CENTER.z);
    const dm = smoothstep(DESERT_CENTER.r, 120, dd) * land;
    h += dm * (Math.sin(x / 23 + n.noise(x / 120, z / 120) * 3) * 1.6 + n.fbm(x / 70, z / 70, 2) * 2);
    // Sumpf: flach und knapp über dem Wasser, mit Tümpeln
    const sd = Math.hypot(x - SWAMP_CENTER.x, z - SWAMP_CENTER.z);
    const sm = smoothstep(SWAMP_CENTER.r, 100, sd) * land;
    h = lerp(h, 0.9 + n.fbm(x / 40, z / 40, 3) * 1.9, sm);
    // Sanfte Hügel im Wald
    for (const f of FOREST_ZONES) {
      const fm = smoothstep(f.r, f.r * 0.4, Math.hypot(x - f.x, z - f.z)) * land;
      h += fm * n.fbm(x / 150 + 40, z / 150, 3) * 9;
    }
    // Felder: eher flach
    const fa = smoothstep(FARM_CENTER.r, 60, Math.hypot(x - FARM_CENTER.x, z - FARM_CENTER.z));
    h = lerp(h, 6 + n.fbm(x / 300, z / 300, 2) * 3, fa * 0.7);
    return h;
  }

  private finalHeight(x: number, z: number): { h: number; road: number } {
    let h = this.naturalHeight(x, z);
    const land = this.landMask(x, z);
    // See
    const ld = Math.hypot(x - LAKE.x, z - LAKE.z) + this.noise.noise(x / 60, z / 60) * 18;
    h = lerp(h, -7, smoothstep(LAKE.r, LAKE.r - 45, ld));
    // Fluss
    const rv = distToPolyline(x, z, RIVER);
    const riverW = RIVER_WIDTH * (0.8 + rv.t * 0.7);
    const bank = smoothstep(riverW + 26, riverW, rv.d);
    h = lerp(h, Math.min(h, 1.2), bank * 0.9);
    h = lerp(h, -3.2, smoothstep(riverW, riverW * 0.35, rv.d));
    // POIs einebnen
    for (const p of POIS) h = this.flattenPoi(p, x, z, h);
    // Straßen: leicht einebnen
    let road = 0;
    for (const r of ROADS) {
      const d = distToPolyline(x, z, r).d;
      road = Math.max(road, smoothstep(ROAD_WIDTH, ROAD_WIDTH * 0.55, d));
    }
    if (land < 0.5) road = 0;
    // Unter Wasser keine Straße zeichnen (Brücken übernehmen)
    if (h < 0.4) road = 0;
    return { h, road };
  }

  private flattenPoi(p: PoiDef, x: number, z: number, h: number): number {
    if (p.flatten === undefined) return h;
    const d = Math.hypot(x - p.x, z - p.z);
    const t = smoothstep(p.r + 55, p.r * 0.9, d) * p.flatten;
    return t > 0 ? lerp(h, this.poiHeights.get(p.id)!, t) : h;
  }

  private classify(x: number, z: number, h: number): Biome {
    if (h < -0.4) {
      const rv = distToPolyline(x, z, RIVER).d;
      return (rv < RIVER_WIDTH * 2 && this.landMask(x, z) > 0.4) || Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r ? 'river' : 'ocean';
    }
    const land = this.landMask(x, z);
    if (h < 2.2 && land < 0.97) return 'beach';
    if (Math.hypot(x - POIS[0].x, z - POIS[0].z) < POIS[0].r + 10) return 'city';
    const md = Math.hypot(x - MOUNTAIN_CENTER.x, z - MOUNTAIN_CENTER.z);
    if (md < MOUNTAIN_CENTER.r * 0.95 && h > 28) return h > 95 ? 'snow' : 'mountain';
    if (Math.hypot(x - DESERT_CENTER.x, z - DESERT_CENTER.z) < DESERT_CENTER.r + this.noise.noise(x / 80, z / 80) * 40) return 'desert';
    if (Math.hypot(x - SWAMP_CENTER.x, z - SWAMP_CENTER.z) < SWAMP_CENTER.r + this.noise.noise(x / 70, z / 70) * 30) return 'swamp';
    if (Math.hypot(x - FARM_CENTER.x, z - FARM_CENTER.z) < FARM_CENTER.r + this.noise.noise(x / 90, z / 90) * 30) return 'farm';
    for (const f of FOREST_ZONES) if (Math.hypot(x - f.x, z - f.z) < f.r + this.noise.noise(x / 60, z / 60) * 35) return 'forest';
    return 'plains';
  }

  // ---- Abfragen ----
  private idx(x: number, z: number) {
    const fx = clamp((x + HALF) / CELL, 0, GRID - 1.001), fz = clamp((z + HALF) / CELL, 0, GRID - 1.001);
    return { ix: Math.floor(fx), iz: Math.floor(fz), fx: fx - Math.floor(fx), fz: fz - Math.floor(fz) };
  }

  /** Höhe exakt passend zur Triangulierung des Terrain-Meshes. */
  heightAt(x: number, z: number): number {
    const { ix, iz, fx, fz } = this.idx(x, z);
    const H = this.heights;
    const h00 = H[iz * GRID + ix], h10 = H[iz * GRID + ix + 1], h01 = H[(iz + 1) * GRID + ix], h11 = H[(iz + 1) * GRID + ix + 1];
    if (fx + fz <= 1) return h00 + (h10 - h00) * fx + (h01 - h00) * fz;
    return h11 + (h01 - h11) * (1 - fx) + (h10 - h11) * (1 - fz);
  }

  normalAt(x: number, z: number, out: { x: number; y: number; z: number }) {
    const e = CELL * 0.5;
    const hx = this.heightAt(x + e, z) - this.heightAt(x - e, z);
    const hz = this.heightAt(x, z + e) - this.heightAt(x, z - e);
    const l = Math.hypot(hx, 2 * e, hz);
    out.x = -hx / l; out.y = (2 * e) / l; out.z = -hz / l;
    return out;
  }

  biomeAt(x: number, z: number): Biome {
    const { ix, iz, fx, fz } = this.idx(x, z);
    return this.biomes[(iz + (fz > 0.5 ? 1 : 0)) * GRID + ix + (fx > 0.5 ? 1 : 0)];
  }
  roadAt(x: number, z: number): number {
    const { ix, iz } = this.idx(x, z);
    return this.road[iz * GRID + ix];
  }
  moistAt(x: number, z: number): number {
    const { ix, iz } = this.idx(x, z);
    return this.moist[iz * GRID + ix];
  }
  isLand(x: number, z: number) { return this.heightAt(x, z) > 0.3; }

  poiAt(x: number, z: number): PoiDef | null {
    for (const p of POIS) if (Math.hypot(x - p.x, z - p.z) < p.r) return p;
    return null;
  }
}
