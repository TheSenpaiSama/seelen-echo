// Setzt die gesamte Spielwelt zusammen und verwaltet ihre Laufzeit (Türen, zerstörbare Objekte, Lichter, Animationen).
import * as THREE from 'three';
import { Heightfield } from './heightfield';
import { CollisionWorld, type Box } from './collision';
import { BuildCtx, type DoorSpec, type BreakableSpec } from './buildctx';
import { buildAllPois } from './pois';
import { buildTerrain, buildWater, buildVegetation, GrassField, type Vegetation } from './terrain';
import { Sky, SUN_DIR } from './sky';
import { Weather } from './weather';
import { MAP_SEED } from './mapdata';
import { windUniforms, objectMaterial } from '../render/materials';
import { GeoBuilder } from '../render/builder';

export interface WorldStats { boxes: number; ramps: number; cyls: number; buildings: number; chests: number; loot: number; trees: number; doors: number; breakables: number; buildMs: number }

export class World {
  readonly hf: Heightfield;
  readonly col: CollisionWorld;
  readonly ctx: BuildCtx;
  readonly root = new THREE.Group();
  readonly sky: Sky;
  readonly weather: Weather;
  readonly grass: GrassField;
  readonly waterUniforms: Record<string, THREE.IUniform>;
  readonly stats: WorldStats;
  private lightPool: THREE.PointLight[] = [];
  private vegetation!: Vegetation;
  private breakIndex = new Map<number, { mesh: THREE.InstancedMesh | THREE.Object3D; i: number; m: THREE.Matrix4 }>();
  private breakHp = new Map<number, number>();
  private doorsAnimating = new Set<DoorSpec>();

  constructor(readonly scene: THREE.Scene, quality: 'low' | 'medium' | 'high') {
    const t0 = performance.now();
    this.hf = new Heightfield();
    this.col = new CollisionWorld(this.hf);
    this.ctx = new BuildCtx(this.col, this.hf, MAP_SEED);
    buildAllPois(this.ctx);

    const sunDir = SUN_DIR;
    const vis = (x: number, y: number, z: number) => {
      const hit = this.col.raycast(x, y, z, sunDir.x, sunDir.y, sunDir.z, 70, { ignoreWater: true });
      return hit && hit.kind !== 'terrain' ? 0.22 : hit ? 0.45 : 1;
    };
    // Nur dort teure Strahlen schießen, wo überhaupt Gebäude in Sonnenrichtung stehen
    const anyBoxes = (x: number, z: number) => {
      let found = false;
      const ex = x + sunDir.x * 55, ez = z + sunDir.z * 55;
      this.col.query(Math.min(x, ex) - 2, Math.min(z, ez) - 2, Math.max(x, ex) + 2, Math.max(z, ez) + 2, (t) => { if (t === 0 || t === 1) found = true; });
      return found;
    };
    const terrain = buildTerrain(this.hf, (x, z, y) => (anyBoxes(x, z) ? vis(x, y + 0.4, z) : 1));
    this.root.add(terrain.group);
    this.ctx.batch.build(this.root, (geo) => {
      const pos = geo.attributes.position, nor = geo.attributes.normal;
      const bake = new Float32Array(pos.count);
      // Gleiche Ecken (gleiche Position+Normale) nur einmal berechnen
      const cache = new Map<string, number>();
      for (let i = 0; i < pos.count; i++) {
        const nx = nor.getX(i), ny = nor.getY(i), nz = nor.getZ(i);
        if (nx * sunDir.x + ny * sunDir.y + nz * sunDir.z <= 0.02) { bake[i] = 1; continue; }
        const x = pos.getX(i) + nx * 0.12, y = pos.getY(i) + ny * 0.12, z = pos.getZ(i) + nz * 0.12;
        const key = `${x.toFixed(1)},${y.toFixed(1)},${z.toFixed(1)}`;
        let v = cache.get(key);
        if (v === undefined) { v = vis(x, y, z); cache.set(key, v); }
        bake[i] = v;
      }
      geo.setAttribute('bake', new THREE.BufferAttribute(bake, 1));
    });
    const water = buildWater(this.hf);
    this.waterUniforms = water.uniforms;
    this.root.add(water.mesh);
    const veg = buildVegetation(this.hf, this.col, MAP_SEED + 3, sunDir);
    this.vegetation = veg;
    this.root.add(veg.group);
    this.grass = new GrassField(this.hf, quality === 'high' ? 6000 : quality === 'medium' ? 3800 : 0, terrain.colorAt);
    if (quality !== 'low') this.root.add(this.grass.mesh);
    this.root.add(this.ctx.dynamic);
    this.buildDoors();
    this.buildBreakables();
    for (let i = 0; i < (quality === 'low' ? 0 : 2); i++) {
      const l = new THREE.PointLight('#ffd9a0', 0, 22, 1.6);
      this.lightPool.push(l);
      this.root.add(l);
    }
    scene.add(this.root);
    this.sky = new Sky(scene);
    this.weather = new Weather(scene, this.sky, MAP_SEED);
    if (quality === 'low') this.sky.sun.castShadow = false;

    this.stats = {
      boxes: this.col.boxes.length, ramps: this.col.ramps.length, cyls: this.col.cyls.length, buildings: this.ctx.buildings.length,
      chests: this.ctx.chests.length, loot: this.ctx.loot.length, trees: veg.count, doors: this.ctx.doors.length, breakables: this.ctx.breakables.length,
      buildMs: Math.round(performance.now() - t0),
    };
  }

  // ------------------------------------------------ Türen
  private doorInst = new Map<DoorSpec, { im: THREE.InstancedMesh; i: number }>();
  private buildDoors() {
    // Türen gleicher Farbe/Größe teilen sich ein InstancedMesh (ein Draw Call je Variante)
    const groups = new Map<string, DoorSpec[]>();
    for (const d of this.ctx.doors) {
      const key = `${d.color}|${d.width.toFixed(2)}|${d.height.toFixed(2)}`;
      let a = groups.get(key);
      if (!a) groups.set(key, (a = []));
      a.push(d);
    }
    const mat = objectMaterial();
    for (const list of groups.values()) {
      const d0 = list[0];
      const b = new GeoBuilder();
      const W = d0.width, H = d0.height;
      b.box(W - 0.04, H - 0.04, 0.08, d0.color, { pos: [W / 2, H / 2, 0], r: 0.025, mat: 'wood' });
      b.box(W * 0.66, H * 0.3, 0.11, d0.color, { pos: [W / 2, H * 0.7, 0], r: 0.03, mat: 'paint' });
      b.box(W * 0.66, H * 0.3, 0.11, d0.color, { pos: [W / 2, H * 0.3, 0], r: 0.03, mat: 'paint' });
      b.cyl(0.05, 0.05, 0.26, '#e2b33c', { pos: [W - 0.18, 1.05, 0], rot: [Math.PI / 2, 0, 0], seg: 8, mat: 'metal' });
      const im = new THREE.InstancedMesh(b.buildGeometry()!, mat, list.length);
      im.receiveShadow = true;
      list.forEach((d, i) => {
        const o = new THREE.Object3D();
        o.position.set(d.hx, d.y, d.hz);
        o.rotation.y = d.axis === 'x' ? 0 : -Math.PI / 2;
        o.userData.baseRot = o.rotation.y;
        o.updateMatrix();
        im.setMatrixAt(i, o.matrix);
        d.mesh = o;
        this.doorInst.set(d, { im, i });
      });
      im.computeBoundingSphere();
      this.root.add(im);
    }
  }

  private syncDoor(d: DoorSpec) {
    const e = this.doorInst.get(d);
    if (!e || !d.mesh) return;
    d.mesh.updateMatrix();
    e.im.setMatrixAt(e.i, d.mesh.matrix);
    e.im.instanceMatrix.needsUpdate = true;
  }

  toggleDoor(d: DoorSpec, forceOpen?: boolean, fromX?: number, fromZ?: number) {
    const open = forceOpen ?? !d.open;
    if (open === d.open) return;
    d.open = open;
    // Tür öffnet vom Nutzer weg
    if (open && fromX !== undefined && fromZ !== undefined) {
      const side = d.axis === 'x' ? Math.sign(fromZ - d.hz) : Math.sign(fromX - d.hx);
      d.openSign = side >= 0 ? -1 : 1;
    }
    d.box.enabled = !open;
    this.doorsAnimating.add(d);
  }

  doorNear(x: number, y: number, z: number, r: number): DoorSpec | null {
    let best: DoorSpec | null = null, bd = r;
    for (const d of this.ctx.doors) {
      if (Math.abs(d.y - y) > 2.5) continue;
      const cx = d.axis === 'x' ? d.hx + d.width / 2 : d.hx, cz = d.axis === 'x' ? d.hz : d.hz + d.width / 2;
      const dist = Math.hypot(cx - x, cz - z);
      if (dist < bd) { bd = dist; best = d; }
    }
    return best;
  }

  // ------------------------------------------------ Zerstörbare Objekte
  private buildBreakables() {
    const crates = this.ctx.breakables.filter((b) => b.kind === 'crate');
    const barrels = this.ctx.breakables.filter((b) => b.kind === 'barrel');
    const cb = new GeoBuilder();
    cb.box(1, 1, 1, '#b58552', { pos: [0, 0.5, 0], r: 0.05, mat: 'wood' });
    // Bänder rundum (je zwei flache Rahmen)
    for (const y of [0.12, 0.88]) {
      cb.box(1.03, 0.11, 1.03, '#7a5530', { pos: [0, y, 0], r: 0 });
    }
    cb.box(1.03, 0.11, 0.1, '#7a5530', { pos: [0, 0.5, 0.47], rot: [0, 0, Math.PI / 4], scale: [1.25, 1, 1], r: 0 });
    cb.box(1.03, 0.11, 0.1, '#7a5530', { pos: [0, 0.5, -0.47], rot: [0, 0, -Math.PI / 4], scale: [1.25, 1, 1], r: 0 });
    const cg = cb.buildGeometry()!;
    const bb = new GeoBuilder();
    bb.cyl(0.4, 0.4, 1.2, '#ffffff', { pos: [0, 0.6, 0], seg: 12, mat: 'metal' });
    for (const y of [0.3, 0.9]) bb.cyl(0.425, 0.425, 0.07, '#d8d8d8', { pos: [0, y, 0], seg: 12, mat: 'metal' });
    bb.cyl(0.34, 0.34, 0.02, '#9a9a9a', { pos: [0, 1.205, 0], seg: 12, mat: 'metal' });
    const bg = bb.buildGeometry()!;
    const mk = (geo: THREE.BufferGeometry, mat: THREE.Material, list: BreakableSpec[]) => {
      const im = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
      im.castShadow = false; im.receiveShadow = true;
      im.count = list.length;
      const m = new THREE.Matrix4(), c = new THREE.Color();
      list.forEach((b, i) => {
        const bx = b.box;
        const sx = bx.maxX - bx.minX, sy = bx.maxY - bx.minY, sz = bx.maxZ - bx.minZ;
        m.compose(new THREE.Vector3((bx.minX + bx.maxX) / 2, bx.minY, (bx.minZ + bx.maxZ) / 2), new THREE.Quaternion(), new THREE.Vector3(b.kind === 'barrel' ? sx / 0.8 : sx, b.kind === 'barrel' ? sy / 1.2 : sy, b.kind === 'barrel' ? sz / 0.8 : sz));
        im.setMatrixAt(i, m);
        im.setColorAt(i, c.set(b.kind === 'barrel' ? b.color : '#ffffff'));
        this.breakIndex.set(b.id, { mesh: im, i, m: m.clone() });
        this.breakHp.set(b.id, b.hp);
      });
      im.computeBoundingSphere();
      this.root.add(im);
      return im;
    };
    const mat = objectMaterial();
    mk(cg, mat, crates);
    mk(bg, mat, barrels);
  }

  /** Fügt einem zerstörbaren Objekt Schaden zu. Gibt true zurück, wenn es zerstört wurde. */
  damageBreakable(box: Box, dmg: number): BreakableSpec | null {
    const b = box.ref as BreakableSpec | undefined;
    if (!b || !box.enabled) return null;
    b.hp -= dmg;
    if (b.hp > 0) return null;
    box.enabled = false;
    const hide = (key: number) => {
      const e = this.breakIndex.get(key);
      if (!e) return;
      const im = e.mesh as THREE.InstancedMesh;
      const m = new THREE.Matrix4().makeScale(0, 0, 0);
      im.setMatrixAt(e.i, m);
      im.instanceMatrix.needsUpdate = true;
    };
    hide(b.id); hide(-1 - b.id);
    return b;
  }

  /** Setzt Türen und zerstörbare Objekte für eine neue Runde zurück. */
  resetDynamic() {
    for (const d of this.ctx.doors) { d.open = false; d.angle = 0; d.box.enabled = true; if (d.mesh) { d.mesh.rotation.y = d.mesh.userData.baseRot as number; this.syncDoor(d); } }
    this.doorsAnimating.clear();
    const touched = new Set<THREE.InstancedMesh>();
    for (const b of this.ctx.breakables) {
      b.hp = this.breakHp.get(b.id) ?? b.hp;
      b.box.enabled = true;
      for (const key of [b.id, -1 - b.id]) {
        const e = this.breakIndex.get(key);
        if (!e) continue;
        const im = e.mesh as THREE.InstancedMesh;
        im.setMatrixAt(e.i, e.m);
        touched.add(im);
      }
    }
    for (const im of touched) im.instanceMatrix.needsUpdate = true;
  }

  // ------------------------------------------------ Laufzeit
  update(dt: number, t: number, cam: THREE.Vector3, viewDistance: number) {
    windUniforms.uTime.value = t;
    this.waterUniforms.uTime.value = t;
    this.waterUniforms.uRain.value = this.weather.rainAmount;
    this.waterUniforms.uSunDir.value.copy(this.sky.sunDir);
    for (const a of this.ctx.animated) a.update(dt, t);
    this.grass.update(cam.x, cam.z);
    this.vegetation.update(cam);
    this.ctx.batch.updateDetail(cam.x, cam.z, 150);
    this.weather.update(dt, cam, viewDistance);
    this.sky.update(dt, t, cam, this.weather.wind);
    // Türanimation
    for (const d of this.doorsAnimating) {
      const target = d.open ? d.openSign * Math.PI * 0.5 : 0;
      d.angle += (target - d.angle) * (1 - Math.exp(-dt * 12));
      if (Math.abs(target - d.angle) < 0.01) { d.angle = target; this.doorsAnimating.delete(d); }
      if (d.mesh) { d.mesh.rotation.y = (d.mesh.userData.baseRot as number) + d.angle; this.syncDoor(d); }
    }
    // Die nächstgelegenen Lichtquellen werden zu echten Punktlichtern
    const lights = this.ctx.lights;
    const near = lights.map((l) => ({ l, d: (l.x - cam.x) ** 2 + (l.y - cam.y) ** 2 + (l.z - cam.z) ** 2 })).sort((a, b) => a.d - b.d);
    this.lightPool.forEach((pl, i) => {
      const e = near[i];
      if (e && e.d < 90 * 90) {
        pl.position.set(e.l.x, e.l.y, e.l.z);
        pl.color.set(e.l.color);
        pl.intensity = 18 * (1 - Math.sqrt(e.d) / 90);
      } else pl.intensity = 0;
    });
  }
}
