// Loot in der Welt: Bodengegenstände (3D-Modelle, Seltenheitsstrahl, Schweben), Truhen (Animation, Funkeln),
// Munitionskisten, Versorgungslieferungen. Modelle werden nur in Spielernähe erzeugt (Distanz-Culling, Caching).
import * as THREE from 'three';
import { rollLoot, type LootItem, type LootSource } from '../data/loot';
import { RARITIES, Rarity } from '../data/rarity';
import { getWeapon, AMMO_COLORS } from '../data/weapons';
import { CONSUMABLE_BY_ID, THROWABLE_BY_ID } from '../data/items';
import { buildWeaponModel, buildItemModel, buildAmmoModel } from '../render/weaponModels';
import { GeoBuilder } from '../render/builder';
import { objectMaterial } from '../render/materials';
import { Tex } from '../render/textures';
import { Rng } from '../core/math';
import { bus } from '../core/events';
import type { World } from '../world/world';
import type { ChestSpawn } from '../world/buildctx';
import type { Actor } from './actor';
import { itemRarity, lootToSlot } from './inventory';
import type { Effects } from '../render/effects';

export interface Pickup {
  id: number; item: LootItem; pos: THREE.Vector3; vel: THREE.Vector3; settled: boolean; alive: boolean;
  model: THREE.Object3D | null; spawnT: number; poi: string | null; rar?: number;
}
export interface Chest {
  id: number; spawn: ChestSpawn; kind: ChestSpawn['kind'] | 'supply'; opened: boolean; openT: number;
  model: THREE.Group | null; lid: THREE.Object3D | null; pos: THREE.Vector3; rotY: number; fallVel: number; landed: boolean; balloon?: THREE.Object3D;
}

let PID = 1;

/** Vertikaler Verlauf: unten kräftig, oben ausgeblendet. */
let _beamAlpha: THREE.Texture | null = null;
function beamAlpha(): THREE.Texture {
  if (_beamAlpha) return _beamAlpha;
  const c = document.createElement('canvas');
  c.width = 4; c.height = 64;
  const g = c.getContext('2d')!;
  const gr = g.createLinearGradient(0, 0, 0, 64);
  gr.addColorStop(0, '#000'); gr.addColorStop(0.6, '#555'); gr.addColorStop(1, '#fff');
  g.fillStyle = gr; g.fillRect(0, 0, 4, 64);
  _beamAlpha = new THREE.CanvasTexture(c);
  return _beamAlpha;
}

export function lootLabel(l: LootItem): string {
  switch (l.type) {
    case 'weapon': return getWeapon(l.id).name;
    case 'consumable': return `${CONSUMABLE_BY_ID.get(l.id)!.name}${l.count > 1 ? ` ×${l.count}` : ''}`;
    case 'throwable': return `${THROWABLE_BY_ID.get(l.id)!.name}${l.count > 1 ? ` ×${l.count}` : ''}`;
    case 'ammo': return `Munition ×${l.count}`;
  }
}
export function lootRarity(l: LootItem): Rarity {
  if (l.type === 'ammo') return Rarity.Common;
  const s = lootToSlot(l)!;
  return itemRarity(s);
}

export class LootManager {
  readonly group = new THREE.Group();
  pickups: Pickup[] = [];
  chests: Chest[] = [];
  private rng: Rng;
  private modelCache = new Map<string, THREE.Object3D>();
  /** Truhen: je Art ein InstancedMesh für Körper und Deckel (Matrizen aus unsichtbaren Platzhaltern) */
  private chestInst: Record<string, { body: THREE.InstancedMesh; lid: THREE.InstancedMesh }> = {};
  private rings!: THREE.InstancedMesh;
  private beams!: THREE.InstancedMesh;
  private rarColors = RARITIES.map((r) => new THREE.Color(r.color));
  private visTimer = 0;
  private sparkleT = 0;
  infiniteAmmo = false;

  constructor(private world: World, private fx: Effects, seed: number) {
    this.rng = new Rng(seed);
    const beamGeo = new THREE.CylinderGeometry(0.035, 0.09, 1, 8, 1, true);
    beamGeo.translate(0, 0.5, 0);
    const ringGeo = new THREE.PlaneGeometry(1.4, 1.4);
    ringGeo.rotateX(-Math.PI / 2);
    this.beams = new THREE.InstancedMesh(beamGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, alphaMap: beamAlpha(), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), 400);
    this.rings = new THREE.InstancedMesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, map: Tex.softDot(), transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }), 600);
    for (const im of [this.beams, this.rings]) { im.count = 0; im.frustumCulled = false; im.setColorAt(0, new THREE.Color()); this.group.add(im); }
    this.rings.renderOrder = 2; this.beams.renderOrder = 3;
    this.buildChestProtos();
    this.group.name = 'loot';
  }

  private buildChestProtos() {
    const mk = (kind: string) => {
      const body = new GeoBuilder(), lid = new GeoBuilder();
      if (kind === 'ammoBox') {
        body.box(0.9, 0.45, 0.5, '#5a6340', { pos: [0, 0.225, 0], r: 0.04, mat: 'metal' });
        body.box(0.92, 0.06, 0.52, '#3e4433', { pos: [0, 0.1, 0], r: 0.02, mat: 'metal' });
        body.box(0.2, 0.1, 0.02, '#e2b33c', { pos: [0, 0.28, 0.26], mat: 'paint' });
        lid.box(0.92, 0.08, 0.52, '#4f5838', { pos: [0, 0.04, 0.25], r: 0.03, mat: 'metal' });
      } else {
        const rare = kind === 'rareChest', supply = kind === 'supply';
        const wood = supply ? '#2f6fbf' : rare ? '#4a2f6b' : '#8a5a32', trim = supply ? '#eef2f5' : rare ? '#ffe14d' : '#e2b33c';
        body.box(1.0, 0.5, 0.62, wood, { pos: [0, 0.25, 0], r: 0.04, mat: supply ? 'paint' : 'wood' });
        for (const x of [-0.42, 0.42]) body.box(0.07, 0.52, 0.64, trim, { pos: [x, 0.26, 0], r: 0.015, mat: 'metal' });
        body.box(1.02, 0.06, 0.64, trim, { pos: [0, 0.05, 0], r: 0.015, mat: 'metal' });
        body.box(0.14, 0.16, 0.04, trim, { pos: [0, 0.4, 0.32], r: 0.02, mat: 'metal' });
        body.box(0.7, 0.04, 0.5, '#ffe9a8', { pos: [0, 0.48, 0], mat: 'glow' });
        lid.box(1.02, 0.24, 0.64, wood, { pos: [0, 0.12, 0.32], r: 0.08, mat: supply ? 'paint' : 'wood' });
        for (const x of [-0.42, 0.42]) lid.box(0.08, 0.26, 0.66, trim, { pos: [x, 0.12, 0.32], r: 0.03, mat: 'metal' });
        if (rare) lid.add(new THREE.OctahedronGeometry(0.08, 0), '#b37bff', { pos: [0, 0.27, 0.32], mat: 'glow' });
        if (supply) lid.box(0.5, 0.02, 0.3, '#ffe14d', { pos: [0, 0.245, 0.32], mat: 'glow' });
      }
      const mat = objectMaterial();
      const cap = kind === 'supply' ? 16 : 220;
      const bi = new THREE.InstancedMesh(body.buildGeometry()!, mat, cap), li = new THREE.InstancedMesh(lid.buildGeometry()!, mat, cap);
      for (const im of [bi, li]) { im.count = 0; im.frustumCulled = false; im.receiveShadow = true; this.group.add(im); }
      this.chestInst[kind] = { body: bi, lid: li };
    };
    for (const k of ['chest', 'rareChest', 'ammoBox', 'supply']) mk(k);
  }

  /** Initialer Loot für eine neue Runde. */
  populate(chestRate = 0.75) {
    this.clear();
    const ctx = this.world.ctx;
    for (const c of ctx.chests) {
      if (c.kind === 'chest' && !this.rng.chance(chestRate)) continue;
      this.chests.push({ id: PID++, spawn: c, kind: c.kind, opened: false, openT: 0, model: null, lid: null, pos: new THREE.Vector3(c.x, c.y, c.z), rotY: c.rotY, fallVel: 0, landed: true });
    }
    for (const l of ctx.loot) {
      if (l.source === 'floor' && !this.rng.chance(0.85)) continue;
      const items = rollLoot(this.rng, l.source);
      items.forEach((it, i) => this.spawn(it, l.x + (i % 2) * 0.6 - 0.3, l.y, l.z + Math.floor(i / 2) * 0.6, null, l.poi));
    }
  }

  clear() {
    for (const p of this.pickups) if (p.model) this.group.remove(p.model);
    for (const c of this.chests) if (c.model) this.group.remove(c.model);
    this.pickups = [];
    this.chests = [];
  }

  spawn(item: LootItem, x: number, y: number, z: number, vel: THREE.Vector3 | null = null, poi: string | null = null): Pickup {
    const p: Pickup = { id: PID++, item, pos: new THREE.Vector3(x, y + 0.02, z), vel: vel ?? new THREE.Vector3(), settled: !vel, alive: true, model: null, spawnT: performance.now() / 1000, poi };
    this.pickups.push(p);
    return p;
  }

  /** Lässt Gegenstände im Bogen herausfliegen. */
  burst(items: LootItem[], x: number, y: number, z: number, dirYaw: number) {
    items.forEach((it, i) => {
      const a = dirYaw + (i - (items.length - 1) / 2) * 0.55 + this.rng.range(-0.15, 0.15);
      const s = this.rng.range(2.2, 3.4);
      this.spawn(it, x, y + 0.5, z, new THREE.Vector3(Math.sin(a) * s, this.rng.range(4, 5.5), Math.cos(a) * s));
    });
  }

  dropFromActor(a: Actor, items: LootItem[]) {
    this.burst(items, a.pos.x, a.pos.y, a.pos.z, a.yaw);
  }

  openChest(c: Chest, a: Actor) {
    if (c.opened) return;
    c.opened = true;
    const src: LootSource = c.kind === 'supply' ? 'supply' : c.kind === 'rareChest' ? 'rareChest' : c.kind === 'ammoBox' ? 'ammoBox' : 'chest';
    const items = rollLoot(this.rng, src);
    const frontYaw = c.rotY;
    this.burst(items, c.pos.x + Math.sin(frontYaw) * 0.5, c.pos.y + 0.2, c.pos.z + Math.cos(frontYaw) * 0.5, frontYaw);
    if (c.kind !== 'ammoBox') a.stats.chests++;
    if (c.kind === 'supply') a.stats.supplyDrops++;
    bus.emit('chest:opened', { actorId: a.id, chestId: c.id, kind: c.kind, x: c.pos.x, y: c.pos.y, z: c.pos.z });
    for (let i = 0; i < 16; i++) this.fx.spark(c.pos.x, c.pos.y + 0.6, c.pos.z, this.rng.range(-2, 2), this.rng.range(2, 5), this.rng.range(-2, 2), c.kind === 'rareChest' ? '#d59bff' : '#ffe14d', 0.14, 0.8, 6, 1);
  }

  /** Versorgungslieferung: fällt am Ballon vom Himmel. */
  spawnSupplyDrop(x: number, z: number) {
    const g = this.world.col.groundAt(x, z, 500).y;
    const spawn: ChestSpawn = { x, y: g, z, rotY: 0, kind: 'rareChest', poi: null, indoor: false, buildingId: -1, floor: 0 };
    const c: Chest = { id: PID++, spawn, kind: 'supply', opened: false, openT: 0, model: null, lid: null, pos: new THREE.Vector3(x, g + 180, z), rotY: 0, fallVel: 0, landed: false };
    this.chests.push(c);
    bus.emit('supplydrop:spawn', { x, z });
    return c;
  }

  /** Nimmt Gegenstand auf; überzählige/ausgetauschte Gegenstände landen wieder am Boden. */
  take(a: Actor, p: Pickup, allowSwap = true): boolean {
    if (!p.alive) return false;
    const r = a.inv.pickup(p.item, allowSwap);
    if (!r.taken) return false;
    p.alive = false;
    if (p.model) { this.group.remove(p.model); p.model = null; }
    for (const d of r.dropped) this.spawn(d, a.pos.x + Math.sin(a.yaw) * 0.8, a.pos.y, a.pos.z + Math.cos(a.yaw) * 0.8, new THREE.Vector3(Math.sin(a.yaw) * 1.5, 2.5, Math.cos(a.yaw) * 1.5));
    if (r.leftover) this.spawn(r.leftover, p.pos.x, p.pos.y, p.pos.z);
    const amount = p.item.type === 'ammo' ? p.item.count - (r.leftover?.type === 'ammo' ? r.leftover.count : 0) : 1;
    bus.emit('item:pickup', { actorId: a.id, itemId: p.item.type === 'ammo' ? `ammo_${p.item.ammo}` : p.item.id, rarity: lootRarity(p.item), amount });
    return true;
  }

  private modelFor(item: LootItem): THREE.Object3D {
    const key = item.type === 'weapon' ? `w:${item.id}:${item.rarity}` : item.type === 'ammo' ? `a:${item.ammo}` : `i:${item.id}`;
    let proto = this.modelCache.get(key);
    if (!proto) {
      if (item.type === 'weapon') {
        const m = buildWeaponModel(getWeapon(item.id), item.rarity);
        proto = m.root;
        proto.rotation.set(0, 0, Math.PI / 2 * 0.0);
        proto.scale.setScalar(1.25);
      } else if (item.type === 'ammo') proto = buildAmmoModel(AMMO_COLORS[item.ammo]);
      else { proto = buildItemModel(item.id); proto.scale.setScalar(1.8); }
      this.modelCache.set(key, proto);
    }
    const holder = new THREE.Group();
    const inst = proto.clone();
    holder.add(inst);
    holder.userData.inst = inst;
    return holder;
  }

  private chestModel(c: Chest): THREE.Group {
    // Unsichtbare Platzhalter: gezeichnet wird über die InstancedMeshes
    const g = new THREE.Group();
    const lidPivot = new THREE.Group();
    lidPivot.position.set(0, c.kind === 'ammoBox' ? 0.45 : 0.5, -0.32 + (c.kind === 'ammoBox' ? 0.07 : 0));
    const lid = new THREE.Object3D();
    lid.position.z = c.kind === 'ammoBox' ? -0.25 : -0.32;
    lidPivot.add(lid);
    g.add(lidPivot);
    g.userData.lidObj = lid;
    c.lid = lidPivot;
    if (c.kind === 'supply') {
      const b = new GeoBuilder();
      b.sphere(1.6, '#e23b3b', { pos: [0, 6, 0], scale: [1, 1.15, 1] });
      b.sphere(1.0, '#ffffff', { pos: [0, 6.6, 0.9] });
      for (const [x, z] of [[-0.45, -0.28], [0.45, -0.28], [-0.45, 0.28], [0.45, 0.28]]) b.cyl(0.01, 0.01, 4.8, '#eeeeee', { pos: [x * 0.5, 3.0, z * 0.5] });
      const balloon = b.build();
      g.add(balloon);
      c.balloon = balloon;
    }
    g.position.copy(c.pos);
    g.rotation.y = c.rotY;
    return g;
  }

  update(dt: number, t: number, cam: THREE.Vector3) {
    // Physik fallender/geworfener Gegenstände
    for (const p of this.pickups) {
      if (!p.alive || p.settled) continue;
      p.vel.y -= 20 * dt;
      p.pos.addScaledVector(p.vel, dt);
      this.world.col.resolveHorizontal(p.pos, 0.2, 0.3, 0.1);
      const g = this.world.col.groundAt(p.pos.x, p.pos.z, p.pos.y + 0.3).y;
      if (p.pos.y <= g) {
        p.pos.y = g;
        if (Math.abs(p.vel.y) < 2.5) { p.settled = true; p.vel.set(0, 0, 0); }
        else { p.vel.y = -p.vel.y * 0.3; p.vel.x *= 0.5; p.vel.z *= 0.5; }
      }
    }
    // Versorgungslieferungen sinken
    for (const c of this.chests) {
      if (c.landed) continue;
      c.fallVel = 6;
      c.pos.y -= c.fallVel * dt;
      if (c.model) c.model.position.copy(c.pos);
      if (c.pos.y <= c.spawn.y) {
        c.pos.y = c.spawn.y; c.landed = true;
        if (c.balloon) c.balloon.visible = false;
        for (let i = 0; i < 20; i++) this.fx.puff(c.pos.x, c.pos.y + 0.2, c.pos.z, this.rng.range(-3, 3), this.rng.range(0, 1), this.rng.range(-3, 3), '#cdb890', 0.8, 1.5, 1.2, 0.5);
      }
      if (this.rng.chance(dt * 8)) this.fx.puff(c.pos.x, c.pos.y + 0.6, c.pos.z, 0, 2.5, 0, '#ff5a5a', 0.6, 2.5, 0.8, 0.55, -0.6);
    }
    // Sichtbarkeit (nur alle 0,25 s)
    this.visTimer -= dt;
    if (this.visTimer <= 0) {
      this.visTimer = 0.25;
      const R2 = 130 * 130, CR2 = 150 * 150;
      for (const p of this.pickups) {
        const near = p.alive && (p.pos.x - cam.x) ** 2 + (p.pos.z - cam.z) ** 2 < R2;
        if (near && !p.model) { p.model = this.modelFor(p.item); this.group.add(p.model); }
        else if (!near && p.model) { this.group.remove(p.model); p.model = null; }
        // Modelle nur aus der Nähe; aus der Ferne reichen Ring und Lichtstrahl
        if (p.model) (p.model.userData.inst as THREE.Object3D).visible = (p.pos.x - cam.x) ** 2 + (p.pos.z - cam.z) ** 2 < 55 * 55;
      }
      for (const c of this.chests) {
        const near = (c.pos.x - cam.x) ** 2 + (c.pos.z - cam.z) ** 2 < (c.kind === 'supply' ? 1e9 : CR2);
        if (near && !c.model) { c.model = this.chestModel(c); this.group.add(c.model); if (c.opened && c.lid) c.lid.rotation.x = -1.9; }
        else if (!near && c.model) { this.group.remove(c.model); c.model = null; c.lid = null; }
      }
      this.pickups = this.pickups.filter((p) => p.alive || p.model);
    }
    // Animation
    for (const p of this.pickups) {
      if (!p.model) continue;
      p.model.position.copy(p.pos);
      const inst = p.model.userData.inst as THREE.Object3D;
      inst.position.y = 0.35 + Math.sin(t * 2 + p.id) * 0.06;
      inst.rotation.y = t * 0.8 + p.id;
    }
    this.sparkleT += dt;
    const sparkle = this.sparkleT > 0.12;
    if (sparkle) this.sparkleT = 0;
    for (const c of this.chests) {
      if (!c.model) continue;
      if (c.lid) {
        const target = c.opened ? -1.9 : 0;
        c.lid.rotation.x += (target - c.lid.rotation.x) * (1 - Math.exp(-dt * 10));
      }
      // Funkeln ungeöffneter Truhen in der Nähe
      if (!c.opened && sparkle && c.kind !== 'ammoBox' && (c.pos.x - cam.x) ** 2 + (c.pos.z - cam.z) ** 2 < 40 * 40) {
        this.fx.spark(c.pos.x + this.rng.range(-0.5, 0.5), c.pos.y + this.rng.range(0.3, 0.9), c.pos.z + this.rng.range(-0.4, 0.4), 0, 0.6, 0, c.kind === 'rareChest' || c.kind === 'supply' ? '#d59bff' : '#ffe14d', 0.09, 0.6, -0.5, 0);
      }
    }
    this.writeInstances(t);
  }

  private _m = new THREE.Matrix4();
  private _q = new THREE.Quaternion();
  private _p = new THREE.Vector3();
  private _s = new THREE.Vector3();
  private writeInstances(t: number) {
    // Truhen
    for (const k in this.chestInst) { this.chestInst[k].body.count = 0; this.chestInst[k].lid.count = 0; }
    for (const c of this.chests) {
      if (!c.model) continue;
      const ci = this.chestInst[c.kind === 'supply' ? 'supply' : c.kind];
      const n = ci.body.count;
      if (n >= ci.body.instanceMatrix.count) continue;
      c.model.updateMatrixWorld(true);
      ci.body.setMatrixAt(n, c.model.matrixWorld);
      ci.lid.setMatrixAt(n, (c.model.userData.lidObj as THREE.Object3D).matrixWorld);
      ci.body.count = ci.lid.count = n + 1;
    }
    for (const k in this.chestInst) { this.chestInst[k].body.instanceMatrix.needsUpdate = true; this.chestInst[k].lid.instanceMatrix.needsUpdate = true; }
    // Seltenheitsringe & Lichtstrahlen
    let ri = 0, bi = 0;
    const m = this._m, q = this._q.identity(), p = this._p, s = this._s;
    for (const pk of this.pickups) {
      if (!pk.model || pk.item.type === 'ammo') continue;
      const r = pk.rar ?? (pk.rar = lootRarity(pk.item));
      const rd = RARITIES[r];
      if (ri < this.rings.instanceMatrix.count) {
        const sc = (0.8 + rd.glow * 0.6) * (1 + Math.sin(t * 3 + pk.id) * 0.05);
        m.compose(p.set(pk.pos.x, pk.pos.y + 0.03, pk.pos.z), q, s.set(sc, 1, sc));
        this.rings.setMatrixAt(ri, m); this.rings.setColorAt(ri, this.rarColors[r]); ri++;
      }
      if (rd.beam > 0 && bi < this.beams.instanceMatrix.count) {
        m.compose(p.set(pk.pos.x, pk.pos.y, pk.pos.z), q, s.set(1 + r * 0.15, rd.beam, 1 + r * 0.15));
        this.beams.setMatrixAt(bi, m); this.beams.setColorAt(bi, this.rarColors[r]); bi++;
      }
    }
    this.rings.count = ri; this.beams.count = bi;
    for (const im of [this.rings, this.beams]) { im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; }
  }

  // ---------------- Abfragen für Spieler & KI
  nearestPickup(x: number, y: number, z: number, r: number, filter?: (p: Pickup) => boolean): Pickup | null {
    let best: Pickup | null = null, bd = r * r;
    for (const p of this.pickups) {
      if (!p.alive || !p.settled || Math.abs(p.pos.y - y) > 2.2) continue;
      const d = (p.pos.x - x) ** 2 + (p.pos.z - z) ** 2;
      if (d < bd && (!filter || filter(p))) { bd = d; best = p; }
    }
    return best;
  }
  nearestChest(x: number, y: number, z: number, r: number): Chest | null {
    let best: Chest | null = null, bd = r * r;
    for (const c of this.chests) {
      if (c.opened || !c.landed || Math.abs(c.pos.y - y) > 2.2) continue;
      const d = (c.pos.x - x) ** 2 + (c.pos.z - z) ** 2;
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }
  pickupsWithin(x: number, z: number, r: number): Pickup[] {
    const r2 = r * r;
    return this.pickups.filter((p) => p.alive && p.settled && (p.pos.x - x) ** 2 + (p.pos.z - z) ** 2 < r2);
  }
  chestsWithin(x: number, z: number, r: number): Chest[] {
    const r2 = r * r;
    return this.chests.filter((c) => !c.opened && c.landed && (c.pos.x - x) ** 2 + (c.pos.z - z) ** 2 < r2);
  }
}
