// Kampfsystem: Waffen-Logik für alle Akteure, Treffererkennung (Hitscan + Projektile), Schaden,
// Explosionen, Verbrauchsgegenstände, Wurfgegenstände und Nahkampf. Serverseitig portierbar:
// Es gibt keine Abhängigkeit zur Kamera – der Spieler liefert nur einen Zielpunkt.
import * as THREE from 'three';
import type { Actor } from '../entities/actor';
import type { World } from '../world/world';
import type { Effects } from '../render/effects';
import type { LootManager } from '../entities/loot';
import { getWeapon, getWeaponStats, type WeaponDef } from '../data/weapons';
import { CONSUMABLE_BY_ID, THROWABLE_BY_ID, type ThrowableDef } from '../data/items';
import { clamp, invLerp, lerp, Rng } from '../core/math';
import { bus } from '../core/events';
import type { SurfaceMat } from '../world/collision';

export interface CombatHooks {
  actors(): Actor[];
  isEnemy(a: Actor, b: Actor): boolean;
  onZeroHealth(victim: Actor, attacker: Actor | null, weaponId: string | null, headshot: boolean): void;
  time(): number;
}

interface Projectile {
  kind: 'bullet' | 'rocket' | 'grenade' | 'orb' | 'thrown';
  pos: THREE.Vector3; vel: THREE.Vector3; owner: Actor; weapon: WeaponDef | null; throwable: ThrowableDef | null;
  damage: number; gravity: number; bounces: number; fuse: number; age: number; mesh: THREE.Object3D | null; trailAcc: number; color: string;
}

export interface ActorHit { actor: Actor; t: number; head: boolean; point: THREE.Vector3 }

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _o = new THREE.Vector3(), _p = new THREE.Vector3();

/** Abstand Strahl–Segment: liefert Strahlparameter t der nächsten Annäherung und den Abstand. */
function raySegment(o: THREE.Vector3, d: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3): { t: number; dist: number } {
  const u = _p.subVectors(b, a);
  const w0x = o.x - a.x, w0y = o.y - a.y, w0z = o.z - a.z;
  const A = d.dot(d), B = d.dot(u), C = u.dot(u);
  const D = d.x * w0x + d.y * w0y + d.z * w0z, E = u.x * w0x + u.y * w0y + u.z * w0z;
  const den = A * C - B * B;
  let sc = den > 1e-8 ? (B * E - C * D) / den : 0;
  let tc = den > 1e-8 ? (A * E - B * D) / den : E / C;
  tc = clamp(tc, 0, 1);
  sc = Math.max(0, (B * tc - D) / A);
  const px = o.x + d.x * sc - (a.x + u.x * tc), py = o.y + d.y * sc - (a.y + u.y * tc), pz = o.z + d.z * sc - (a.z + u.z * tc);
  return { t: sc, dist: Math.hypot(px, py, pz) };
}

export class CombatSystem {
  projectiles: Projectile[] = [];
  smokes: { x: number; y: number; z: number; r: number; until: number }[] = [];
  private rng = new Rng(5150);
  readonly group = new THREE.Group();
  private projGeo = { rocket: new THREE.ConeGeometry(0.09, 0.45, 8).rotateX(Math.PI / 2), grenade: new THREE.SphereGeometry(0.09, 10, 8), orb: new THREE.SphereGeometry(0.16, 12, 10), bullet: new THREE.SphereGeometry(0.05, 6, 4) };
  private projMat = {
    rocket: new THREE.MeshStandardMaterial({ color: 0xe23b3b, emissive: 0x551111 }), grenade: new THREE.MeshStandardMaterial({ color: 0x5d7a3a, roughness: 0.6 }),
    orb: new THREE.MeshBasicMaterial({ color: 0xffffff }), bullet: new THREE.MeshBasicMaterial({ color: 0xffe9a8 }),
  };
  infiniteAmmo = false;

  constructor(private world: World, private fx: Effects, private loot: LootManager, private hooks: CombatHooks) {}

  // ------------------------------------------------------------------ Waffen-Logik pro Akteur
  /** aimPoint: Zielpunkt in der Welt (Spieler: aus Kamera; Bots: null -> aus Blickrichtung). */
  updateActor(a: Actor, dt: number, aimPoint: THREE.Vector3 | null) {
    const w = a.w, inp = a.input, inv = a.inv;
    w.fireCd = Math.max(0, w.fireCd - dt);
    w.kick = Math.max(0, w.kick - dt * 7);
    w.equipT = Math.min(1, w.equipT + dt / Math.max(0.05, w.equipDur));
    if (a.speedBoostT > 0) { a.speedBoostT -= dt; if (a.speedBoostT <= 0) a.speedBoostMul = 1; }
    if (a.healOverTime > 0) {
      const amt = Math.min(a.healOverTime, 15 * dt);
      a.healOverTime -= amt;
      const toHp = Math.min(amt, 100 - a.hp);
      a.hp += toHp;
      a.shield = Math.min(100, a.shield + (amt - toHp));
    }
    if (!a.alive || a.downed) { this.cancelActions(a); return; }
    const canAct = a.mode === 'ground' || a.mode === 'slide' || a.mode === 'swim' || a.mode === 'emote' || a.mode === 'mantle' || a.mode === 'climb';
    if (!canAct) { this.cancelActions(a); if (a.mode === 'freefall' || a.mode === 'glide' || a.mode === 'bus') return; }

    // Slotwechsel
    if (inp.slot !== null && inp.slot !== inv.selected && (inp.slot === -1 || inv.slots[inp.slot])) {
      inv.selected = inp.slot;
    }
    if (inv.selected >= 0 && !inv.slots[inv.selected]) inv.selected = -1;
    if (w.lastSlot !== inv.selected) {
      this.cancelActions(a);
      w.lastSlot = inv.selected;
      const cur = inv.current;
      w.equipDur = cur?.kind === 'weapon' ? getWeapon(cur.id).equipTime : 0.25;
      w.equipT = 0;
      w.bloom = 0; w.burstLeft = 0; w.chargeT = 0; w.cycleT = -1;
      if (cur?.kind === 'weapon') w.fireCd = Math.max(w.fireCd, w.equipDur * 0.9);
    }
    if (!canAct || a.mode === 'climb' || a.mode === 'mantle') return;
    const cur = inv.current;

    // Ablegen
    if (inp.drop && inv.selected >= 0) {
      const l = inv.dropSlot(inv.selected);
      if (l) this.loot.spawn(l, a.pos.x + Math.sin(a.yaw) * 1.2, a.pos.y, a.pos.z + Math.cos(a.yaw) * 1.2, new THREE.Vector3(Math.sin(a.yaw) * 2, 2.5, Math.cos(a.yaw) * 2));
      inv.selected = -1;
      return;
    }

    if (!cur) { this.updateMelee(a, dt); return; }
    if (cur.kind === 'consumable') { this.updateConsumable(a, dt); return; }
    if (cur.kind === 'throwable') { this.updateThrow(a, dt, aimPoint); return; }

    // ------------------- Waffe
    const def = getWeapon(cur.id);
    const st = getWeaponStats(def, cur.rarity);
    w.bloom = Math.max(0, w.bloom - def.bloomRecover * dt);
    // Repetieren
    if (w.cycleT >= 0) { w.cycleT += dt / w.cycleDur; if (w.cycleT >= 1) w.cycleT = -1; }
    // Nachladen
    const reserve = this.infiniteAmmo || inv.infiniteAmmo ? 9999 : inv.ammo[def.ammo];
    const wantReload = (inp.reload || (cur.ammo === 0 && (inp.firePressed || inp.fire))) && cur.ammo < st.mag && reserve > 0 && w.reloadT < 0;
    if (wantReload && w.equipT >= 1) {
      w.reloadT = 0;
      w.shellReload = !!def.reloadPerShell;
      w.reloadDur = def.reloadPerShell ? def.reloadPerShell * (st.reloadTime / def.reloadTime) : st.reloadTime;
      w.chargeT = 0;
      bus.emit('weapon:reload', { actorId: a.id, weaponId: def.id });
    }
    if (w.reloadT >= 0) {
      w.reloadT += dt / w.reloadDur;
      // Schrotflinte: Feuern unterbricht das Nachladen, wenn eine Patrone drin ist
      if (w.shellReload && inp.firePressed && cur.ammo > 0) { w.reloadT = -1; }
      else if (w.reloadT >= 1) {
        const pool = this.infiniteAmmo || inv.infiniteAmmo ? 9999 : inv.ammo[def.ammo];
        if (w.shellReload) {
          if (pool > 0) { cur.ammo++; if (!(this.infiniteAmmo || inv.infiniteAmmo)) inv.ammo[def.ammo]--; }
          w.reloadT = cur.ammo < st.mag && (this.infiniteAmmo || inv.infiniteAmmo || inv.ammo[def.ammo] > 0) ? 0 : -1;
          if (w.reloadT === 0) bus.emit('weapon:reload', { actorId: a.id, weaponId: def.id });
        } else {
          const need = st.mag - cur.ammo;
          const take = Math.min(need, pool);
          cur.ammo += take;
          if (!(this.infiniteAmmo || inv.infiniteAmmo)) inv.ammo[def.ammo] -= take;
          w.reloadT = -1;
        }
      }
      if (w.reloadT >= 0) return;
    }
    if (w.equipT < 1) return;
    if (cur.ammo <= 0) { if (inp.firePressed) bus.emit('weapon:empty', { actorId: a.id }); w.chargeT = 0; return; }

    // Feuern je nach Modus
    let shoot = false;
    switch (def.fireMode) {
      case 'auto': shoot = inp.fire && w.fireCd <= 0; break;
      case 'semi': shoot = inp.firePressed && w.fireCd <= 0; break;
      case 'pump': case 'bolt': shoot = inp.firePressed && w.fireCd <= 0 && w.cycleT < 0; break;
      case 'burst':
        if (inp.firePressed && w.fireCd <= 0 && w.burstLeft <= 0) { w.burstLeft = def.burstCount ?? 3; w.burstCd = 0; }
        if (w.burstLeft > 0) {
          w.burstCd -= dt;
          if (w.burstCd <= 0) { shoot = true; w.burstLeft--; w.burstCd = def.burstInterval ?? 0.08; if (w.burstLeft === 0) w.fireCd = 1 / st.fireRate; }
        }
        break;
      case 'charge':
        if (inp.fire && w.fireCd <= 0) { w.chargeT = Math.min(1, w.chargeT + dt / (def.chargeTime ?? 0.7)); }
        else if (!inp.fire && w.chargeT >= 1) { shoot = true; }
        else if (!inp.fire) w.chargeT = Math.max(0, w.chargeT - dt * 3);
        break;
    }
    if (!shoot) return;
    if (def.fireMode !== 'burst') w.fireCd = 1 / st.fireRate;
    if (def.fireMode === 'pump' || def.fireMode === 'bolt') { w.cycleT = 0; w.cycleDur = Math.max(0.3, 1 / st.fireRate - 0.1); }
    cur.ammo--;
    w.chargeT = 0;
    this.fireWeapon(a, def, def.projectile?.explosive ? st.explosive : st.damage, st.spreadHip, st.spreadAds, aimPoint);
    // Rückstoß (Spieler-Kamera und Bot-Zielen lesen recoilPitch/Yaw aus)
    w.recoilPitch += st.recoilPitch * (inp.ads ? 0.75 : 1) * (a.crouch ? 0.85 : 1);
    w.recoilYaw += (this.rng.next() - 0.5) * 2 * st.recoilYaw;
    w.bloom = Math.min(def.bloomMax, w.bloom + def.bloomPerShot);
    w.kick = 1;
    a.lastShotT = this.hooks.time();
    a.noise = Math.max(a.noise, def.sound.body > 0.3 ? 1.6 : 0.6);
    if (a.mode === 'emote') { a.mode = 'ground'; a.emote = null; }
  }

  cancelActions(a: Actor) {
    a.use = null;
    if (a.throwing && !a.throwing.released) a.throwing = null;
    a.w.reloadT = -1; a.w.chargeT = 0; a.w.burstLeft = 0;
  }

  private spreadDir(base: THREE.Vector3, deg: number, out: THREE.Vector3) {
    const rad = (deg * Math.PI) / 180;
    const r = Math.sqrt(this.rng.next()) * Math.tan(rad);
    const th = this.rng.next() * Math.PI * 2;
    const up = Math.abs(base.y) > 0.95 ? _a.set(1, 0, 0) : _a.set(0, 1, 0);
    const right = _b.crossVectors(base, up).normalize();
    const up2 = up.crossVectors(right, base).normalize();
    return out.copy(base).addScaledVector(right, Math.cos(th) * r).addScaledVector(up2, Math.sin(th) * r).normalize();
  }

  /** Mündungsposition in Weltkoordinaten (Modell, sonst Schätzung). */
  muzzleWorld(a: Actor, out: THREE.Vector3) {
    const wm = a.animator.weapon;
    if (wm && a.model.detailed.visible && a.model.weaponSocket.visible) { wm.muzzle.getWorldPosition(out); return out; }
    a.eye(out);
    out.x += Math.sin(a.yaw) * 0.7 - Math.cos(a.yaw) * 0.25;
    out.z += Math.cos(a.yaw) * 0.7 + Math.sin(a.yaw) * 0.25;
    out.y -= 0.15;
    return out;
  }

  private fireWeapon(a: Actor, def: WeaponDef, damage: number, spreadHip: number, spreadAds: number, aimPoint: THREE.Vector3 | null) {
    const inp = a.input;
    const origin = a.eye(new THREE.Vector3());
    // Schulterversatz (Schütze sitzt rechts)
    origin.x -= Math.cos(a.yaw) * 0.3; origin.z += Math.sin(a.yaw) * 0.3;
    const dir = new THREE.Vector3();
    if (aimPoint) dir.subVectors(aimPoint, origin).normalize(); else a.aimDir(dir);
    const moving = Math.hypot(a.vel.x, a.vel.z) > 1.5;
    let spread = (inp.ads ? spreadAds : spreadHip) * (moving ? def.spreadMoveMul : 1) * (a.crouch ? 0.8 : 1) * (a.grounded ? 1 : 1.6) + a.w.bloom;
    if (def.category === 'sniper' && !inp.ads) spread = spreadHip * (moving ? 1.5 : 1);
    const muzzle = this.muzzleWorld(a, new THREE.Vector3());
    const right = new THREE.Vector3(-Math.cos(a.yaw), 0, Math.sin(a.yaw));
    bus.emit('weapon:fired', { actorId: a.id, weaponId: def.id, x: muzzle.x, y: muzzle.y, z: muzzle.z });
    const flashColor = def.id === 'my_echolanze' ? '#d59bff' : def.id === 'my_sturmbringer' ? '#9ff0ff' : def.id === 'sp_prisma' ? '#ffffff' : '#ffcf6b';
    this.fx.muzzle(muzzle, dir, flashColor, def.category === 'shotgun' || def.category === 'explosive' ? 1.5 : def.id === 'smg_daemmer' ? 0.4 : 1);
    if (def.shell !== 'none' && a.model.detailed.visible) {
      const ej = a.animator.weapon ? a.animator.weapon.eject.getWorldPosition(new THREE.Vector3()) : muzzle;
      this.fx.shell(ej, right.clone().negate(), def.shell === 'shotgun' ? 1.8 : def.shell === 'rifle' ? 1.2 : 0.9);
    }

    // Projektilwaffen
    if (def.projectile) {
      const p = def.projectile;
      const pd = this.spreadDir(dir, spread, new THREE.Vector3());
      const vis = p.visual === 'bullet' ? 'bullet' : p.visual === 'rocket' ? 'rocket' : p.visual === 'grenade' ? 'grenade' : 'orb';
      const start = p.visual === 'bullet' ? origin.clone() : muzzle.clone();
      this.spawnProjectile({ kind: vis === 'bullet' ? 'bullet' : vis, pos: start, vel: pd.multiplyScalar(p.speed), owner: a, weapon: def, throwable: null, damage, gravity: p.gravity, bounces: p.bounces ?? 0, fuse: p.fuse ?? 6, color: def.id === 'sp_prisma' ? '#9ff0ff' : '#ffd27a' });
      if (p.visual === 'bullet') this.fx.tracer(muzzle, muzzle.clone().addScaledVector(dir, 30), '#ffe9a8', 0.1);
      return;
    }
    // Hitscan
    const pellets = def.pellets ?? 1;
    const hitActors = new Map<Actor, { dmg: number; head: boolean; point: THREE.Vector3 }>();
    for (let i = 0; i < pellets; i++) {
      const sd = this.spreadDir(dir, spread, new THREE.Vector3());
      if (def.pierce) {
        const hits = this.traceAll(origin, sd, def.range, a, def.pierce);
        const end = hits.world ? hits.world.point : origin.clone().addScaledVector(sd, def.range);
        this.fx.bolt(muzzle, end, '#d59bff', 14, 0.12, 0.35);
        this.fx.tracer(muzzle, end, '#ffffff', 0.25);
        for (const h of hits.actors) this.damage(h.actor, damage * (h.head ? def.headMul : 1), a, h.head, def.id, h.point);
        if (hits.world) this.surfaceHit(hits.world.point, hits.world.normal, hits.world.mat, hits.world.box, damage);
        continue;
      }
      const r = this.trace(origin, sd, def.range, a);
      const end = r.point;
      if (pellets === 1 || i % 2 === 0) this.fx.tracer(muzzle, end, def.id === 'my_sturmbringer' ? '#9ff0ff' : '#ffe2a0', pellets > 1 ? 0.05 : 0.07);
      if (r.actor) {
        const dist = r.t;
        const fall = lerp(1, def.falloffMin, invLerp(def.falloffStart, def.falloffEnd, dist));
        const dmg = damage * fall * (r.head ? def.headMul : 1);
        const prev = hitActors.get(r.actor);
        if (prev) { prev.dmg += dmg; prev.head = prev.head || r.head; } else hitActors.set(r.actor, { dmg, head: r.head, point: end.clone() });
        this.fx.impact(end.x, end.y, end.z, -sd.x, -sd.y, -sd.z, 'flesh', false);
      } else if (r.hit) {
        this.surfaceHit(end, new THREE.Vector3(r.hit.nx, r.hit.ny, r.hit.nz), r.hit.mat, r.hit.box, damage * pellets);
      }
    }
    for (const [victim, h] of hitActors) {
      this.damage(victim, h.dmg, a, h.head, def.id, h.point);
      if (def.chain) this.chainLightning(victim, a, def);
    }
  }

  private surfaceHit(p: THREE.Vector3, n: THREE.Vector3, mat: SurfaceMat, box: unknown, dmg: number) {
    this.fx.impact(p.x, p.y, p.z, n.x, n.y, n.z, mat);
    const b = box as { kind?: string } | undefined;
    if (b && b.kind === 'breakable') {
      const broke = this.world.damageBreakable(box as never, dmg);
      if (broke) this.onBreak(broke as never);
    }
  }

  private onBreak(b: { box: { minX: number; minY: number; minZ: number; maxX: number; maxY: number; maxZ: number }; kind: string; color: string; loot: string | null }) {
    const x = (b.box.minX + b.box.maxX) / 2, y = (b.box.minY + b.box.maxY) / 2, z = (b.box.minZ + b.box.maxZ) / 2;
    for (let i = 0; i < 18; i++) this.fx.spark(x, y, z, this.rng.range(-4, 4), this.rng.range(1, 6), this.rng.range(-4, 4), b.kind === 'barrel' ? b.color : '#b58552', 0.18, 0.9, 14, 1);
    for (let i = 0; i < 6; i++) this.fx.puff(x, y, z, this.rng.range(-1, 1), this.rng.range(0, 1), this.rng.range(-1, 1), '#c8b89a', 0.6, 1.2, 1, 0.5);
    if (b.kind === 'barrel') this.explode(x, y, z, 4, 40, null, null);
    if (b.loot) this.loot.burst([{ type: 'ammo', ammo: this.rng.pick(['light', 'medium', 'heavy', 'shells'] as const), count: 20 }], x, b.box.minY, z, this.rng.range(0, 6));
  }

  private chainLightning(first: Actor, owner: Actor, def: WeaponDef) {
    if (!def.chain) return;
    let from = first;
    const hit = new Set<Actor>([first]);
    for (let j = 0; j < def.chain.jumps; j++) {
      let best: Actor | null = null, bd = def.chain.radius;
      for (const o of this.hooks.actors()) {
        if (!o.alive || hit.has(o) || o === owner || !this.hooks.isEnemy(owner, o)) continue;
        const d = o.pos.distanceTo(from.pos);
        if (d < bd && this.world.col.lineOfSight(from.pos.x, from.pos.y + 0.7, from.pos.z, o.pos.x, o.pos.y + 0.7, o.pos.z)) { bd = d; best = o; }
      }
      if (!best) break;
      hit.add(best);
      this.fx.bolt(_a.set(from.pos.x, from.pos.y + 0.7, from.pos.z).clone(), _b.set(best.pos.x, best.pos.y + 0.7, best.pos.z).clone(), '#9ff0ff', 7, 0.5, 0.2);
      this.damage(best, def.chain.damage, owner, false, def.id, best.pos.clone().setY(best.pos.y + 0.7));
      from = best;
    }
  }

  // ------------------------------------------------------------------ Treffererkennung
  hitActor(o: THREE.Vector3, d: THREE.Vector3, maxT: number, shooter: Actor | null, exclude?: Set<Actor>): ActorHit | null {
    let best: ActorHit | null = null;
    for (const v of this.hooks.actors()) {
      if (!v.alive || v === shooter || v.mode === 'bus' || exclude?.has(v)) continue;
      // Grober Vorab-Test
      const cx = v.pos.x - o.x, cy = v.pos.y + 0.6 - o.y, cz = v.pos.z - o.z;
      const along = cx * d.x + cy * d.y + cz * d.z;
      if (along < -1 || along > maxT + 1) continue;
      const perp2 = cx * cx + cy * cy + cz * cz - along * along;
      if (perp2 > 4) continue;
      const lying = v.downed || v.mode === 'swim' || v.mode === 'freefall';
      const crouch = v.crouch || v.slideT > 0;
      // Blob-Trefferzonen: oberes Drittel = Kopftreffer
      const headY = lying ? 0.35 : crouch ? 0.72 : 0.98;
      const head = _a.set(v.pos.x, v.pos.y + headY, v.pos.z);
      if (lying) { head.x += Math.sin(v.yaw) * 0.7; head.z += Math.cos(v.yaw) * 0.7; }
      const hs = raySegment(o, d, head, head);
      if (hs.dist < 0.3 && hs.t < maxT && (!best || hs.t < best.t)) { best = { actor: v, t: hs.t - Math.sqrt(Math.max(0, 0.09 - hs.dist * hs.dist)), head: true, point: o.clone().addScaledVector(d, hs.t) }; }
      const a0 = _o.set(v.pos.x, v.pos.y + (lying ? 0.2 : 0.3), v.pos.z);
      const a1 = _b.set(v.pos.x, v.pos.y + (lying ? 0.3 : crouch ? 0.5 : 0.72), v.pos.z);
      if (lying) { a1.x -= Math.sin(v.yaw) * 0.7; a1.z -= Math.cos(v.yaw) * 0.7; }
      const bs = raySegment(o, d, a0, a1);
      const rr = 0.42;
      if (bs.dist < rr && bs.t < maxT) {
        const t = bs.t - Math.sqrt(Math.max(0, rr * rr - bs.dist * bs.dist));
        if (!best || t < best.t - 0.01) best = { actor: v, t, head: false, point: o.clone().addScaledVector(d, t) };
      }
    }
    return best;
  }

  /** Einzelstrahl gegen Welt und Akteure. */
  trace(o: THREE.Vector3, d: THREE.Vector3, range: number, shooter: Actor | null) {
    const wh = this.world.col.raycast(o.x, o.y, o.z, d.x, d.y, d.z, range);
    const wt = wh ? wh.t : range;
    const ah = this.hitActor(o, d, wt, shooter);
    if (ah && ah.t < wt) return { t: ah.t, point: ah.point, actor: ah.actor, head: ah.head, hit: null as typeof wh };
    return { t: wt, point: o.clone().addScaledVector(d, wt), actor: null as Actor | null, head: false, hit: wh };
  }

  /** Durchschlagender Strahl: trifft bis zu n Akteure bis zur ersten Wand. */
  traceAll(o: THREE.Vector3, d: THREE.Vector3, range: number, shooter: Actor, n: number) {
    const wh = this.world.col.raycast(o.x, o.y, o.z, d.x, d.y, d.z, range);
    const wt = wh ? wh.t : range;
    const ex = new Set<Actor>();
    const actors: ActorHit[] = [];
    for (let i = 0; i < n; i++) {
      const h = this.hitActor(o, d, wt, shooter, ex);
      if (!h) break;
      ex.add(h.actor); actors.push(h);
    }
    return { actors, world: wh ? { point: new THREE.Vector3(wh.x, wh.y, wh.z), normal: new THREE.Vector3(wh.nx, wh.ny, wh.nz), mat: wh.mat, box: wh.box } : null };
  }

  // ------------------------------------------------------------------ Schaden
  damage(v: Actor, amount: number, attacker: Actor | null, head: boolean, weaponId: string | null, point: THREE.Vector3, ignoreShield = false) {
    if (!v.alive || amount <= 0) return;
    if (attacker && attacker !== v && !this.hooks.isEnemy(attacker, v)) return; // kein Teambeschuss
    amount = Math.round(amount);
    let shieldDmg = 0;
    const hadShield = v.shield > 0;
    if (v.downed) {
      v.downedHp -= amount;
    } else {
      if (!ignoreShield) { shieldDmg = Math.min(v.shield, amount); v.shield -= shieldDmg; }
      v.hp -= amount - shieldDmg;
    }
    v.lastAttacker = attacker?.id ?? -1;
    v.lastDamageT = this.hooks.time();
    if (attacker && attacker !== v) { attacker.stats.damage += amount; }
    bus.emit('actor:damaged', { victimId: v.id, attackerId: attacker?.id ?? -1, amount, shieldDamage: shieldDmg, headshot: head, x: point.x, y: point.y, z: point.z, broke: hadShield && v.shield <= 0 });
    if (v.use) v.use = null; // Heilung wird unterbrochen
    if ((!v.downed && v.hp <= 0) || (v.downed && v.downedHp <= 0)) {
      v.hp = Math.max(0, v.hp);
      this.hooks.onZeroHealth(v, attacker, weaponId, head);
    }
  }

  explode(x: number, y: number, z: number, radius: number, dmg: number, owner: Actor | null, weaponId: string | null, selfMul = 0.5) {
    this.fx.explosion(x, y, z, radius);
    bus.emit('explosion', { x, y, z, radius, ownerId: owner?.id ?? -1 });
    for (const v of this.hooks.actors()) {
      if (!v.alive || v.mode === 'bus') continue;
      const d = Math.hypot(v.pos.x - x, v.pos.y + 0.9 - y, v.pos.z - z);
      if (d > radius) continue;
      if (!this.world.col.lineOfSight(x, y + 0.3, z, v.pos.x, v.pos.y + 0.6, v.pos.z)) continue;
      const f = 1 - (d / radius) * 0.6;
      const mul = v === owner ? selfMul : 1;
      if (v !== owner && owner && !this.hooks.isEnemy(owner, v)) continue;
      this.damage(v, dmg * f * mul, owner, false, weaponId, v.pos.clone().setY(v.pos.y + 1));
      // Rückstoß
      const kx = (v.pos.x - x) / (d + 0.1), kz = (v.pos.z - z) / (d + 0.1);
      v.vel.x += kx * 6 * f; v.vel.z += kz * 6 * f; v.vel.y += 4 * f;
    }
    // Zerstörbares in Reichweite
    this.world.col.query(x - radius, z - radius, x + radius, z + radius, (type, idx) => {
      if (type !== 0) return;
      const b = this.world.col.boxes[idx];
      if (b.kind !== 'breakable' || !b.enabled) return;
      const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2, cz = (b.minZ + b.maxZ) / 2;
      if (Math.hypot(cx - x, cy - y, cz - z) < radius) {
        const broke = this.world.damageBreakable(b, dmg * 2);
        if (broke) this.onBreak(broke as never);
      }
    });
  }

  // ------------------------------------------------------------------ Verbrauchsgegenstände
  private updateConsumable(a: Actor, dt: number) {
    const cur = a.inv.current;
    if (!cur || cur.kind !== 'consumable') return;
    const def = CONSUMABLE_BY_ID.get(cur.id)!;
    if (!a.use && a.input.fire && a.w.equipT >= 1) {
      // Nur benutzen, wenn es etwas bewirkt
      const useful = (def.heal && a.hp < (def.healCap ?? 100)) || (def.shield && a.shield < (def.shieldCap ?? 100)) || (def.combo && (a.hp < 100 || a.shield < 100)) || def.speedBoost;
      if (useful) a.use = { def, slot: a.inv.selected, t: 0 };
      else if (a.input.firePressed) bus.emit('ui:toast', { text: a.isPlayer ? 'Das bringt gerade nichts.' : '', kind: 'warn' });
    }
    if (a.use) {
      a.use.t += dt;
      if (a.inv.selected !== a.use.slot) { a.use = null; return; }
      if (a.use.t >= def.useTime) {
        if (def.heal) a.hp = Math.min(def.healCap ?? 100, a.hp + def.heal);
        if (def.shield) { const before = a.shield; a.shield = Math.min(def.shieldCap ?? 100, a.shield + def.shield); a.stats.shieldUsed += a.shield - before; }
        if (def.combo) a.healOverTime += def.combo;
        if (def.speedBoost) { a.speedBoostMul = def.speedBoost.mul; a.speedBoostT = def.speedBoost.duration; }
        a.stats.heals++;
        bus.emit('item:used', { actorId: a.id, itemId: def.id });
        a.inv.consumeOne(a.use.slot);
        a.use = null;
      }
    }
  }

  // ------------------------------------------------------------------ Wurfgegenstände
  private updateThrow(a: Actor, dt: number, aimPoint: THREE.Vector3 | null) {
    const cur = a.inv.current;
    if (!cur || cur.kind !== 'throwable') return;
    const def = THROWABLE_BY_ID.get(cur.id)!;
    if (!a.throwing && a.input.firePressed && a.w.equipT >= 1) a.throwing = { def, slot: a.inv.selected, t: 0, released: false };
    if (!a.throwing) return;
    a.throwing.t += dt / 0.55;
    if (!a.throwing.released && a.throwing.t >= 0.6) {
      a.throwing.released = true;
      const origin = a.eye(new THREE.Vector3());
      origin.x += Math.sin(a.yaw) * 0.4; origin.z += Math.cos(a.yaw) * 0.4;
      const dir = new THREE.Vector3();
      if (aimPoint) dir.subVectors(aimPoint, origin).normalize(); else a.aimDir(dir);
      dir.y += 0.18; dir.normalize();
      this.spawnProjectile({ kind: 'thrown', pos: origin, vel: dir.multiplyScalar(22).add(new THREE.Vector3(a.vel.x * 0.5, 0, a.vel.z * 0.5)), owner: a, weapon: null, throwable: def, damage: def.damage, gravity: 18, bounces: 5, fuse: def.fuse, color: def.color });
      a.inv.consumeOne(a.throwing.slot);
    }
    if (a.throwing.t >= 1) a.throwing = null;
  }

  // ------------------------------------------------------------------ Nahkampf (Erntewerkzeug)
  private updateMelee(a: Actor, dt: number) {
    if (a.meleeT < 0 && a.input.fire && a.w.equipT >= 1) { a.meleeT = 0; a.meleeHit = false; }
    if (a.meleeT < 0) return;
    a.meleeT += dt / 0.55;
    if (!a.meleeHit && a.meleeT >= 0.4) {
      a.meleeHit = true;
      const o = a.eye(new THREE.Vector3());
      const d = a.aimDir(new THREE.Vector3());
      const h = this.hitActor(o, d, 2.4, a);
      if (h) { this.damage(h.actor, 20, a, false, 'melee', h.point); this.fx.impact(h.point.x, h.point.y, h.point.z, -d.x, -d.y, -d.z, 'flesh', false); }
      else {
        const wh = this.world.col.raycast(o.x, o.y, o.z, d.x, d.y, d.z, 2.4);
        if (wh) {
          this.fx.impact(wh.x, wh.y, wh.z, wh.nx, wh.ny, wh.nz, wh.mat);
          if (wh.box?.kind === 'breakable') { const broke = this.world.damageBreakable(wh.box, 34); if (broke) this.onBreak(broke as never); }
          if (wh.box?.kind === 'door') this.world.toggleDoor(wh.box.ref as never, true, a.pos.x, a.pos.z);
          bus.emit('weapon:fired', { actorId: a.id, weaponId: 'melee', x: wh.x, y: wh.y, z: wh.z });
        }
      }
    }
    if (a.meleeT >= 1) a.meleeT = -1;
  }

  // ------------------------------------------------------------------ Projektile
  private spawnProjectile(p: Omit<Projectile, 'age' | 'mesh' | 'trailAcc'>) {
    const proj: Projectile = { ...p, age: 0, mesh: null, trailAcc: 0 };
    const vis = p.kind === 'thrown' ? 'grenade' : p.kind;
    const mesh = new THREE.Mesh(this.projGeo[vis], p.kind === 'orb' ? new THREE.MeshBasicMaterial({ color: p.color }) : this.projMat[vis]);
    if (p.kind === 'thrown') { (mesh.material as THREE.MeshStandardMaterial) = new THREE.MeshStandardMaterial({ color: p.color, roughness: 0.5 }); }
    mesh.position.copy(p.pos);
    this.group.add(mesh);
    proj.mesh = mesh;
    this.projectiles.push(proj);
  }

  updateProjectiles(dt: number, t: number) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.age += dt;
      const sub = p.kind === 'bullet' ? 1 : 2;
      let dead = false;
      for (let s = 0; s < sub && !dead; s++) {
        const h = dt / sub;
        p.vel.y -= p.gravity * h;
        const step = p.vel.length() * h;
        if (step < 1e-5) continue;
        _d.copy(p.vel).normalize();
        const wh = this.world.col.raycast(p.pos.x, p.pos.y, p.pos.z, _d.x, _d.y, _d.z, step, { ignoreWater: p.kind !== 'bullet' });
        const wt = wh ? wh.t : step;
        const ah = (p.kind === 'thrown' && p.age < 0.15) ? null : this.hitActor(p.pos, _d, wt + (p.kind === 'rocket' || p.kind === 'grenade' ? 0.4 : 0), p.age < 0.08 ? p.owner : null);
        if (ah && ah.actor !== p.owner) {
          p.pos.copy(ah.point);
          if (p.kind === 'bullet' && p.weapon) {
            const def = p.weapon;
            const dist = p.age * def.projectile!.speed;
            const fall = lerp(1, def.falloffMin, invLerp(def.falloffStart, def.falloffEnd, dist));
            this.damage(ah.actor, p.damage * fall * (ah.head ? def.headMul : 1), p.owner, ah.head, def.id, ah.point);
            this.fx.impact(ah.point.x, ah.point.y, ah.point.z, -_d.x, -_d.y, -_d.z, 'flesh', false);
            dead = true;
          } else if (p.kind === 'orb') {
            this.damage(ah.actor, p.damage, p.owner, false, p.weapon?.id ?? null, ah.point);
            this.fx.pulse(p.pos.x, p.pos.y, p.pos.z, 1.2, '#9ff0ff');
            dead = true;
          } else if (p.kind === 'rocket' || p.kind === 'grenade') {
            this.detonate(p); dead = true;
          } else {
            p.vel.multiplyScalar(-0.3);
          }
          break;
        }
        if (wh) {
          p.pos.set(wh.x + wh.nx * 0.03, wh.y + wh.ny * 0.03, wh.z + wh.nz * 0.03);
          if (p.kind === 'bullet') {
            this.surfaceHit(p.pos, new THREE.Vector3(wh.nx, wh.ny, wh.nz), wh.mat, wh.box, p.damage);
            dead = true;
          } else if (p.kind === 'rocket') { this.detonate(p); dead = true; }
          else if (p.bounces > 0 || p.kind === 'thrown') {
            // Abprall
            const n = _a.set(wh.nx, wh.ny, wh.nz);
            const vn = p.vel.dot(n);
            p.vel.addScaledVector(n, -2 * vn);
            p.vel.multiplyScalar(p.kind === 'orb' ? 0.95 : 0.45);
            p.bounces--;
            if (p.kind === 'orb') this.fx.pulse(p.pos.x, p.pos.y, p.pos.z, 0.6, '#9ff0ff');
            if (p.kind === 'orb' && p.bounces < 0) dead = true;
            if (p.kind !== 'orb' && p.vel.length() < 1.5 && wh.ny > 0.5) { p.vel.set(0, 0, 0); p.gravity = 0; }
          } else if (p.kind === 'orb') { dead = true; this.fx.pulse(p.pos.x, p.pos.y, p.pos.z, 0.6, '#9ff0ff'); }
          else { this.detonate(p); dead = true; }
        } else {
          p.pos.addScaledVector(_d, step);
        }
      }
      // Zünder
      if (!dead && (p.kind === 'grenade' || p.kind === 'thrown') && p.age >= p.fuse) { this.detonate(p); dead = true; }
      if (!dead && (p.age > 8 || p.pos.y < -30)) dead = true;
      if (p.mesh) {
        p.mesh.position.copy(p.pos);
        if (p.kind === 'rocket') p.mesh.lookAt(p.pos.clone().add(p.vel));
        else p.mesh.rotation.x += dt * 10;
      }
      // Spur
      p.trailAcc += dt;
      if (!dead && p.trailAcc > 0.02) {
        p.trailAcc = 0;
        if (p.kind === 'rocket') { this.fx.puff(p.pos.x, p.pos.y, p.pos.z, 0, 0.3, 0, '#cfcfcf', 0.35, 1.2, 1.2, 0.6); this.fx.spark(p.pos.x, p.pos.y, p.pos.z, -p.vel.x * 0.05, 0, -p.vel.z * 0.05, '#ffb347', 0.3, 0.12, 0, 0); }
        if (p.kind === 'orb') this.fx.spark(p.pos.x, p.pos.y, p.pos.z, 0, 0, 0, p.color, 0.35, 0.25, 0, 0);
        if (p.kind === 'bullet') this.fx.spark(p.pos.x, p.pos.y, p.pos.z, 0, 0, 0, '#ffe9a8', 0.12, 0.1, 0, 0);
        if (p.kind === 'thrown' && p.throwable?.effect === 'impulse') this.fx.spark(p.pos.x, p.pos.y, p.pos.z, 0, 0, 0, '#5af2ff', 0.15, 0.2, 0, 0);
      }
      if (dead) {
        if (p.mesh) this.group.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }
    this.smokes = this.smokes.filter((s) => s.until > t);
  }

  private detonate(p: Projectile) {
    const { x, y, z } = p.pos;
    if (p.kind === 'thrown' && p.throwable) {
      const d = p.throwable;
      if (d.effect === 'frag') this.explode(x, y, z, d.radius, d.damage, p.owner, d.id, 0.5);
      else if (d.effect === 'smoke') {
        this.fx.smokeCloud(x, y, z, d.radius, 12);
        this.smokes.push({ x, y: y + 1.5, z, r: d.radius, until: this.hooks.time() + 12 });
        bus.emit('explosion', { x, y, z, radius: 1, ownerId: p.owner.id });
      } else {
        this.fx.pulse(x, y + 0.5, z, d.radius, '#5af2ff');
        bus.emit('explosion', { x, y, z, radius: 2, ownerId: p.owner.id });
        for (const v of this.hooks.actors()) {
          if (!v.alive) continue;
          const dist = Math.hypot(v.pos.x - x, v.pos.y - y, v.pos.z - z);
          if (dist > d.radius) continue;
          const f = 1 - dist / d.radius;
          const kx = (v.pos.x - x) / (dist + 0.3), kz = (v.pos.z - z) / (dist + 0.3);
          v.vel.x += kx * 16 * f; v.vel.z += kz * 16 * f; v.vel.y = Math.max(v.vel.y, 10 + 6 * f);
          v.grounded = false;
          if (v.mode === 'slide' || v.mode === 'emote') v.mode = 'ground';
        }
      }
      return;
    }
    const ex = p.weapon?.projectile?.explosive;
    if (ex) this.explode(x, y, z, ex.radius, p.damage, p.owner, p.weapon!.id, ex.selfDamage);
  }

  /** Blockiert Rauch die Sicht zwischen zwei Punkten? */
  smokeBlocks(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
    for (const s of this.smokes) {
      _o.set(ax, ay, az); _d.set(bx - ax, by - ay, bz - az);
      const len = _d.length(); _d.divideScalar(len);
      const r = raySegment(_o, _d, _a.set(s.x, s.y, s.z), _b.set(s.x, s.y, s.z));
      if (r.dist < s.r * 0.85 && r.t < len) return true;
    }
    return false;
  }
}
