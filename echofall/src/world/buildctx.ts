// Gemeinsamer Kontext für alle Weltbau-Funktionen: Kollision, Geometrie-Batching und Registrierung
// interaktiver Objekte (Türen, Truhen, Lootpunkte, zerstörbare Objekte, Leitern, KI-Navigation).
import * as THREE from 'three';
import type { CollisionWorld, SurfaceMat, Box } from './collision';
import type { Heightfield } from './heightfield';
import { ChunkBatcher, worldBox } from '../render/builder';
import type { MatKey } from '../render/materials';
import { Rng } from '../core/math';
import type { LootSource } from '../data/loot';

export interface DoorSpec { id: number; hx: number; hz: number; y: number; axis: 'x' | 'z'; width: number; height: number; color: string; box: Box; open: boolean; openSign: number; angle: number; mesh?: THREE.Object3D }
export interface ChestSpawn { x: number; y: number; z: number; rotY: number; kind: 'chest' | 'rareChest' | 'ammoBox'; poi: string | null; indoor: boolean; buildingId: number; floor: number }
export interface LootSpawn { x: number; y: number; z: number; poi: string | null; source: LootSource }
export interface BreakableSpec { id: number; box: Box; hp: number; kind: 'crate' | 'barrel' | 'wallPanel' | 'fence'; color: string; mesh?: THREE.Object3D; loot: LootSource | null }
export interface Ladder { id: number; x: number; z: number; minY: number; maxY: number; nx: number; nz: number; width: number }
export interface NavPoint { x: number; y: number; z: number }
export interface BuildingNav {
  id: number; poi: string | null;
  minX: number; minZ: number; maxX: number; maxZ: number; baseY: number; floorH: number; floors: number;
  doors: { out: NavPoint; in: NavPoint }[];
  stairs: { bottom: NavPoint; top: NavPoint }[];
  /** Durchgänge in Innenwänden (pro Etage gleich), für die KI-Wegfindung */
  passages: { x: number; z: number }[];
}
export interface Animated { update(dt: number, t: number): void }

export class BuildCtx {
  readonly batch = new ChunkBatcher(256);
  readonly doors: DoorSpec[] = [];
  readonly chests: ChestSpawn[] = [];
  readonly loot: LootSpawn[] = [];
  readonly breakables: BreakableSpec[] = [];
  readonly ladders: Ladder[] = [];
  readonly buildings: BuildingNav[] = [];
  readonly animated: Animated[] = [];
  readonly dynamic = new THREE.Group();
  readonly lights: { x: number; y: number; z: number; color: string }[] = [];
  readonly smokeEmitters: { x: number; y: number; z: number; rate: number; color: string }[] = [];
  /** Aktueller POI (wird von den POI-Composern gesetzt) */
  poi: string | null = null;
  readonly rng: Rng;
  constructor(readonly col: CollisionWorld, readonly hf: Heightfield, seed: number) {
    this.rng = new Rng(seed);
  }

  /** Sichtbare Box (Weltkoordinaten), optional mit Kollision. */
  solid(minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number, mat: MatKey, color: THREE.ColorRepresentation, surface: SurfaceMat | null = 'concrete', faces = 0b111111): Box | null {
    if (maxX - minX < 1e-3 || maxY - minY < 1e-3 || maxZ - minZ < 1e-3) return null;
    // Kollidierende Teile bleiben immer sichtbar; reine Zierteile (Rahmen, Leisten) sind Details
    const detail = !surface && Math.max(maxX - minX, maxY - minY, maxZ - minZ) < 5;
    this.batch.add(worldBox(minX, minY, minZ, maxX, maxY, maxZ, mat, faces), color, mat, (minX + maxX) / 2, (minZ + maxZ) / 2, undefined, detail);
    return surface ? this.col.addBox(minX, minY, minZ, maxX, maxY, maxZ, surface) : null;
  }
  /** Nur Kollision (unsichtbar). */
  blocker(minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number, surface: SurfaceMat = 'stone'): Box {
    return this.col.addBox(minX, minY, minZ, maxX, maxY, maxZ, surface);
  }
  /** Beliebige transformierte Geometrie (nur Optik) in den statischen Batch. */
  visual(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, mat: MatKey, x: number, z: number) {
    this.batch.add(geo, color, mat, x, z);
  }

  ground(x: number, z: number) { return this.hf.heightAt(x, z); }
  /** Maximale Terrainhöhe unter einem Rechteck (für Fundamente) */
  groundMax(minX: number, minZ: number, maxX: number, maxZ: number) {
    let m = -Infinity;
    for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) m = Math.max(m, this.hf.heightAt(minX + ((maxX - minX) * i) / 4, minZ + ((maxZ - minZ) * j) / 4));
    return m;
  }
  groundMin(minX: number, minZ: number, maxX: number, maxZ: number) {
    let m = Infinity;
    for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) m = Math.min(m, this.hf.heightAt(minX + ((maxX - minX) * i) / 4, minZ + ((maxZ - minZ) * j) / 4));
    return m;
  }

  addChest(x: number, y: number, z: number, rotY: number, kind: ChestSpawn['kind'], indoor = false, buildingId = -1, floor = 0) {
    this.chests.push({ x, y, z, rotY, kind, poi: this.poi, indoor, buildingId, floor });
  }
  addLoot(x: number, y: number, z: number, source: LootSource = 'floor') {
    this.loot.push({ x, y, z, poi: this.poi, source });
  }
  addLadder(x: number, z: number, minY: number, maxY: number, nx: number, nz: number, width = 0.9) {
    const l: Ladder = { id: this.ladders.length, x, z, minY, maxY, nx, nz, width };
    this.ladders.push(l);
    // Optik: zwei Holme + Sprossen
    const px = -nz, pz = nx; // seitlich
    for (const s of [-1, 1]) {
      const cx = x + px * s * width * 0.5, cz = z + pz * s * width * 0.5;
      this.solid(cx - 0.05, minY, cz - 0.05, cx + 0.05, maxY + 0.8, cz + 0.05, 'metalWall', '#7d858f', null);
    }
    for (let y = minY + 0.3; y < maxY + 0.5; y += 0.4) {
      const ax = x - px * width * 0.5, az = z - pz * width * 0.5, bx = x + px * width * 0.5, bz = z + pz * width * 0.5;
      this.solid(Math.min(ax, bx) - 0.03, y, Math.min(az, bz) - 0.03, Math.max(ax, bx) + 0.03, y + 0.05, Math.max(az, bz) + 0.03, 'metalWall', '#9aa3ad', null);
    }
    return l;
  }
  addBreakable(minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number, kind: BreakableSpec['kind'], color: string, hp: number, loot: LootSource | null = null) {
    const box = this.col.addBox(minX, minY, minZ, maxX, maxY, maxZ, kind === 'barrel' ? 'metal' : kind === 'wallPanel' ? 'concrete' : 'wood', 'breakable');
    const b: BreakableSpec = { id: this.breakables.length, box, hp, kind, color, loot };
    box.ref = b;
    this.breakables.push(b);
    return b;
  }
}
