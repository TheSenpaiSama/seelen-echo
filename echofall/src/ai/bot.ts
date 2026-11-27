// Bot-KI. Bots spielen mit exakt denselben Regeln wie der Spieler (gleiche Bewegung, Streuung, Rückstoß, Inventar).
// Sie kennen Gegnerpositionen NUR über Sichtlinie (Raycast, Rauch blockiert), Geräusche (Schüsse, Schritte – ungenau)
// und erlittenen Schaden (grobe Richtung). Kein Wallhack, keine globale Positionskenntnis.
import * as THREE from 'three';
import type { Actor } from '../entities/actor';
import type { World } from '../world/world';
import type { LootManager, Pickup, Chest } from '../entities/loot';
import type { CombatSystem } from '../combat/combat';
import { STORM_PHASES, type Storm } from '../match/storm';
import type { BuildingNav } from '../world/buildctx';
import { getWeapon, weaponDps, type WeaponCategory } from '../data/weapons';
import { CONSUMABLE_BY_ID } from '../data/items';
import { POIS } from '../world/mapdata';
import { Rng, clamp, wrapAngle, lerp } from '../core/math';
import { bus } from '../core/events';
import { itemRarity } from '../entities/inventory';

export type Personality = 'aggressive' | 'cautious' | 'looter' | 'tactical' | 'defensive' | 'evasive';
export type Difficulty = 'easy' | 'normal' | 'hard' | 'expert';

export const PERSONALITY_NAMES: Record<Personality, string> = {
  aggressive: 'Aggressiv', cautious: 'Vorsichtig', looter: 'Sammler', tactical: 'Taktiker', defensive: 'Verteidiger', evasive: 'Ausweicher',
};

interface DiffCfg { reaction: number; aimErr: number; turn: number; recoilComp: number; view: number; strafe: number; burstPause: number; headChance: number; leadSkill: number; think: number }
export const DIFFICULTY: Record<Difficulty, DiffCfg> = {
  easy:   { reaction: 0.95, aimErr: 5.5, turn: 3.0, recoilComp: 0.25, view: 105, strafe: 0.2, burstPause: 0.7, headChance: 0.05, leadSkill: 0.3, think: 0.35 },
  normal: { reaction: 0.6,  aimErr: 3.2, turn: 5.0, recoilComp: 0.55, view: 150, strafe: 0.55, burstPause: 0.45, headChance: 0.15, leadSkill: 0.6, think: 0.25 },
  hard:   { reaction: 0.38, aimErr: 1.9, turn: 8.0, recoilComp: 0.75, view: 190, strafe: 0.8, burstPause: 0.3, headChance: 0.3, leadSkill: 0.85, think: 0.18 },
  expert: { reaction: 0.24, aimErr: 1.1, turn: 12,  recoilComp: 0.9,  view: 230, strafe: 1.0, burstPause: 0.2, headChance: 0.45, leadSkill: 1.0, think: 0.12 },
};

interface PersCfg { aggression: number; loot: number; caution: number; heal: number; flank: number; avoid: number; dropRisk: number }
const PERS: Record<Personality, PersCfg> = {
  aggressive: { aggression: 1.0, loot: 0.4, caution: 0.2, heal: 0.35, flank: 0.3, avoid: 0, dropRisk: 1.0 },
  cautious:   { aggression: 0.4, loot: 0.6, caution: 0.9, heal: 0.75, flank: 0.2, avoid: 0.3, dropRisk: 0.3 },
  looter:     { aggression: 0.5, loot: 1.0, caution: 0.5, heal: 0.6, flank: 0.2, avoid: 0.2, dropRisk: 0.6 },
  tactical:   { aggression: 0.7, loot: 0.6, caution: 0.6, heal: 0.6, flank: 0.9, avoid: 0.1, dropRisk: 0.6 },
  defensive:  { aggression: 0.5, loot: 0.6, caution: 0.7, heal: 0.7, flank: 0.1, avoid: 0.2, dropRisk: 0.4 },
  evasive:    { aggression: 0.2, loot: 0.5, caution: 1.0, heal: 0.8, flank: 0.0, avoid: 0.9, dropRisk: 0.1 },
};

export interface BotContext {
  world: World; loot: LootManager; combat: CombatSystem; storm: Storm;
  actors(): Actor[]; isEnemy(a: Actor, b: Actor): boolean; time(): number;
  teammates(a: Actor): Actor[];
  leader(a: Actor): Actor | null;   // Teamführer (Spieler) für Teambots
  bus: { pos: THREE.Vector3; dir: THREE.Vector3; active: boolean; progress: number };
  sight(): number; hearing(): number;
  openChestHold: number;
}

type Goal =
  | { type: 'none' }
  | { type: 'loot'; pickup?: Pickup; chest?: Chest; x: number; y: number; z: number }
  | { type: 'move'; x: number; y: number; z: number; why: string }
  | { type: 'revive'; who: Actor };

interface Memory { actor: Actor; x: number; y: number; z: number; t: number; seen: boolean; spottedAt: number }

const _v = new THREE.Vector3(), _w = new THREE.Vector3();

export class BotBrain {
  readonly p: PersCfg;
  readonly d: DiffCfg;
  private rng: Rng;
  state: 'bus' | 'drop' | 'loot' | 'roam' | 'combat' | 'heal' | 'storm' | 'revive' | 'follow' = 'bus';
  private goal: Goal = { type: 'none' };
  private path: { x: number; y: number; z: number }[] = [];
  private thinkT = 0;
  private perceiveT = 0;
  private mem = new Map<number, Memory>();
  private target: Memory | null = null;
  private landing = { x: 0, z: 0 };
  private jumpAt = 0.5;
  private stuckT = 0;
  private stuckRef = new THREE.Vector3();
  private unstickT = 0;
  private unstickDir = 1;
  private strafeT = 0;
  private strafeDir = 1;
  private fireHoldT = 0;
  private firePauseT = 0;
  private aimOffX = 0;
  private aimOffY = 0;
  private aimSettle = 0;
  private interactT = 0;
  private heard: { x: number; y: number; z: number; t: number } | null = null;
  private coverPos: THREE.Vector3 | null = null;
  private coverT = 0;
  private flankSide = 1;
  private lastPoi: string | null = null;
  private visited = new Set<string>();
  private wantCrouch = false;
  private semiTap = 0;
  private emoteCd = 10;
  private unsubs: (() => void)[] = [];
  private goalStart = 0;
  private goalBest = Infinity;
  private goalProgressT = 0;
  private blacklist = new Map<number, number>();
  /** Wächter-NPC: bleibt in der Nähe seines Postens */
  guardHome: { x: number; y: number; z: number } | null = null;
  debug = '';

  constructor(readonly a: Actor, readonly personality: Personality, readonly difficulty: Difficulty, private ctx: BotContext, seed: number) {
    this.p = PERS[personality];
    this.d = DIFFICULTY[difficulty];
    this.rng = new Rng(seed);
    this.flankSide = this.rng.chance(0.5) ? 1 : -1;
    this.chooseLanding();
    // Hören
    this.unsubs.push(bus.on('weapon:fired', (e) => {
      if (e.actorId === this.a.id || !this.a.alive) return;
      const src = this.ctx.actors().find((x) => x.id === e.actorId);
      if (!src || !this.ctx.isEnemy(this.a, src)) return;
      const quiet = e.weaponId === 'smg_daemmer' ? 0.35 : e.weaponId === 'melee' ? 0.1 : 1;
      const r = 170 * this.ctx.hearing() * quiet;
      const d = Math.hypot(e.x - a.pos.x, e.z - a.pos.z);
      if (d < r) {
        const err = d * 0.12;
        this.heard = { x: e.x + this.rng.range(-err, err), y: e.y, z: e.z + this.rng.range(-err, err), t: this.ctx.time() };
      }
    }));
    this.unsubs.push(bus.on('footstep', (e) => {
      if (e.actorId === this.a.id || !this.a.alive) return;
      const d = Math.hypot(e.x - a.pos.x, e.y - a.pos.y, e.z - a.pos.z);
      if (d < 22 * e.loud * this.ctx.hearing()) {
        const src = this.ctx.actors().find((x) => x.id === e.actorId);
        if (src && this.ctx.isEnemy(this.a, src)) this.heard = { x: e.x + this.rng.range(-3, 3), y: e.y, z: e.z + this.rng.range(-3, 3), t: this.ctx.time() };
      }
    }));
    this.unsubs.push(bus.on('actor:damaged', (e) => {
      if (e.victimId !== this.a.id || e.attackerId < 0) return;
      const src = this.ctx.actors().find((x) => x.id === e.attackerId);
      if (!src) return;
      // Ungefähre Richtung des Angreifers
      const err = 6;
      const m = this.mem.get(src.id);
      if (!m || !m.seen) this.heard = { x: src.pos.x + this.rng.range(-err, err), y: src.pos.y, z: src.pos.z + this.rng.range(-err, err), t: this.ctx.time() };
    }));
  }

  dispose() { for (const u of this.unsubs) u(); this.unsubs = []; }

  private chooseLanding() {
    const leader = this.ctx.leader(this.a);
    if (leader) { this.landing = { x: 0, z: 0 }; return; }
    const pois = POIS.filter((p) => p.style !== 'lake');
    const w = pois.map((p) => ({ w: Math.pow(p.lootValue, 0.5 + this.p.dropRisk) * (p.major ? 1 : 0.6) + 0.5, v: p }));
    const poi = this.rng.weighted(w);
    // Landepunkt muss an Land liegen (nicht im Hafenbecken, in der Bucht oder neben der Leuchtturminsel)
    this.landing = { x: poi.x, z: poi.z };
    for (let i = 0; i < 25; i++) {
      const a = this.rng.range(0, Math.PI * 2), r = this.rng.range(0, poi.r * 0.8);
      const x = poi.x + Math.cos(a) * r, z = poi.z + Math.sin(a) * r;
      if (this.ctx.world.hf.heightAt(x, z) > 1) { this.landing = { x, z }; break; }
    }
    // Wildnis-Landung für Ausweicher
    if (this.personality === 'evasive' && this.rng.chance(0.5)) {
      for (let i = 0; i < 20; i++) {
        const x = this.rng.range(-650, 650), z = this.rng.range(-650, 650);
        if (this.ctx.world.hf.heightAt(x, z) > 2) { this.landing = { x, z }; break; }
      }
    }
  }

  /** Teambots springen mit dem Spieler ab und landen in seiner Nähe. */
  followJump(x: number, z: number) {
    this.landing = { x: x + this.rng.range(-25, 25), z: z + this.rng.range(-25, 25) };
    this.jumpAt = -1;
  }

  update(dt: number) {
    const a = this.a;
    const inp = a.input;
    // Eingaben pro Frame zurücksetzen
    inp.moveX = 0; inp.moveZ = 0; inp.jump = false; inp.crouchPressed = false; inp.firePressed = false; inp.reload = false;
    inp.interact = false; inp.drop = false; inp.slot = null; inp.emote = null; inp.deployGlider = false; inp.dive = false; inp.climb = false;
    const prevFire = inp.fire;
    inp.fire = false;
    if (!a.alive) return;
    const t = this.ctx.time();

    // ----------------------------- Absprung
    if (a.mode === 'bus') {
      this.state = 'bus';
      const b = this.ctx.bus;
      const leader = this.ctx.leader(a);
      if (this.jumpAt < 0) { inp.jump = true; return; } // Teamleiter ist abgesprungen (followJump)
      if (leader) return; // Teambots warten auf den Spieler
      // Absprung, wenn die Route dem Landeziel am nächsten ist
      const toX = this.landing.x - b.pos.x, toZ = this.landing.z - b.pos.z;
      const along = toX * b.dir.x + toZ * b.dir.z;
      if (along < 40 && b.progress > 0.05 && this.rng.chance(dt * 2)) inp.jump = true;
      return;
    }
    if (a.mode === 'freefall' || a.mode === 'glide') {
      this.state = 'drop';
      this.steerTo(this.landing.x, a.pos.y, this.landing.z, dt, true);
      const d = Math.hypot(this.landing.x - a.pos.x, this.landing.z - a.pos.z);
      if (a.mode === 'freefall') inp.dive = d < (a.pos.y - 60) * 1.2;
      return;
    }
    if (a.downed) {
      // Kriechen zu Deckung/Teamkameraden
      const mates = this.ctx.teammates(a).filter((m) => m.alive && !m.downed);
      if (mates.length) this.steerTo(mates[0].pos.x, mates[0].pos.y, mates[0].pos.z, dt);
      return;
    }

    // ----------------------------- Wahrnehmung (gestaffelt)
    this.perceiveT -= dt;
    if (this.perceiveT <= 0) { this.perceiveT = 0.18 + this.rng.range(0, 0.08); this.perceive(t); }
    // ----------------------------- Entscheidungen
    this.thinkT -= dt;
    if (this.thinkT <= 0) { this.thinkT = this.d.think + this.rng.range(0, 0.1); this.think(t); }

    // ----------------------------- Ausführung
    switch (this.state) {
      case 'combat': this.doCombat(dt, t, prevFire); break;
      case 'heal': this.doHeal(dt); break;
      default: this.doNavigate(dt);
    }
    // Rückstoßkompensation (unvollständig, abhängig von Schwierigkeit)
    a.w.recoilPitch *= 1 - this.d.recoilComp;
    a.w.recoilYaw *= 1 - this.d.recoilComp;
  }

  // ===================================================================== Wahrnehmung
  private perceive(t: number) {
    const a = this.a;
    const eye = a.eye(_v);
    const view = this.d.view * this.ctx.sight();
    const fx = Math.sin(a.yaw), fz = Math.cos(a.yaw);
    for (const o of this.ctx.actors()) {
      if (o === a || !o.alive || o.mode === 'bus' || !this.ctx.isEnemy(a, o)) continue;
      const dx = o.pos.x - a.pos.x, dy = o.pos.y - a.pos.y, dz = o.pos.z - a.pos.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > view * (o.mode === 'glide' || o.mode === 'freefall' ? 1.5 : 1)) continue;
      const cos = (dx * fx + dz * fz) / (Math.hypot(dx, dz) + 1e-5);
      const inFov = cos > Math.cos((60 * Math.PI) / 180) || dist < 7;
      if (!inFov) continue;
      // Geduckte, ruhige Ziele sind schwerer zu sehen
      const stealth = (o.crouch && Math.hypot(o.vel.x, o.vel.z) < 1 ? 0.6 : 1) * (o.mode === 'glide' ? 1.3 : 1);
      if (dist > view * stealth) continue;
      const tx = o.pos.x, ty = o.pos.y + o.eyeHeight * 0.85, tz = o.pos.z;
      if (!this.ctx.world.col.lineOfSight(eye.x, eye.y, eye.z, tx, ty, tz)) continue;
      if (this.ctx.combat.smokeBlocks(eye.x, eye.y, eye.z, tx, ty, tz)) continue;
      let m = this.mem.get(o.id);
      if (!m) { m = { actor: o, x: tx, y: o.pos.y, z: tz, t, seen: true, spottedAt: t }; this.mem.set(o.id, m); }
      if (!m.seen || t - m.t > 3) m.spottedAt = t;
      m.x = tx; m.y = o.pos.y; m.z = tz; m.t = t; m.seen = true;
    }
    for (const m of this.mem.values()) {
      if (t - m.t > 0.3) m.seen = false;
      if (t - m.t > 20 || !m.actor.alive) this.mem.delete(m.actor.id);
    }
  }

  // ===================================================================== Entscheiden
  private think(t: number) {
    const a = this.a;
    const storm = this.ctx.storm;
    if (this.guardHome) { this.thinkGuard(t); return; }
    // Ziel wählen
    let best: Memory | null = null, bestScore = -Infinity;
    for (const m of this.mem.values()) {
      const age = t - m.t;
      if (age > 6) continue;
      const d = Math.hypot(m.x - a.pos.x, m.z - a.pos.z);
      const score = (m.seen ? 100 : 30) - d * 0.5 - age * 8 + (m.actor.downed ? -20 : 0) + (m.actor.totalHealth < 60 ? 15 * this.p.aggression : 0);
      if (score > bestScore) { bestScore = score; best = m; }
    }
    this.target = best;
    const health = a.hp + a.shield;
    const healItem = this.findHeal();
    const outside = storm.distOutside(a.pos.x, a.pos.z);
    const inDanger = best !== null && (t - best.t) < 2;

    // Ausweichen: Evasive Bots meiden Kämpfe, solange sie können
    const flee = best && this.p.avoid > 0.5 && !best.seen && health > 60;

    if (outside > -5 && (storm.state === 'shrink' || outside > 0) && !(best?.seen && Math.hypot(best.x - a.pos.x, best.z - a.pos.z) < 15)) {
      this.state = 'storm';
      this.setMoveGoal(storm.state === 'shrink' ? storm.next.x : storm.cur.x, storm.state === 'shrink' ? storm.next.z : storm.cur.z, 'Sturm');
      return;
    }
    const armed = this.armed();
    if (best && !armed) {
      // Unbewaffnet: Nahkampf nur, wenn der Gegner direkt vor uns steht und selbst unbewaffnet ist
      const d = Math.hypot(best.x - a.pos.x, best.z - a.pos.z);
      const enemyArmed = best.actor.inv.current?.kind === 'weapon';
      const lootNear = this.goal.type === 'loot' && Math.hypot(this.goal.x - a.pos.x, this.goal.z - a.pos.z) < 12;
      if (best.seen && d < 3.5 && !enemyArmed && !lootNear) { this.state = 'combat'; return; }
      // sonst: Loot suchen (weiter unten), bewaffneten Gegnern ausweichen
      if (best.seen && enemyArmed && d < 25 && this.goal.type !== 'loot') {
        this.state = 'roam';
        this.setMoveGoal(a.pos.x - (best.x - a.pos.x) * 2, a.pos.z - (best.z - a.pos.z) * 2, 'Flucht');
      }
    } else if (best && !flee && (best.seen || t - best.t < 4)) {
      // Heilen statt kämpfen?
      if (!best.seen && healItem >= 0 && health < 100 * this.p.heal) { this.state = 'heal'; return; }
      this.state = 'combat';
      return;
    }
    // Heilen
    if (healItem >= 0 && (a.hp < 70 || (a.shield < 50 && this.hasShieldItem())) && !inDanger) { this.state = 'heal'; return; }
    // Wiederbeleben
    const downedMate = this.ctx.teammates(a).find((m) => m.alive && m.downed && m.pos.distanceTo(a.pos) < 60);
    if (downedMate && !inDanger) { this.state = 'revive'; this.goal = { type: 'revive', who: downedMate }; this.planPath(downedMate.pos.x, downedMate.pos.y, downedMate.pos.z); return; }
    // Geräusch untersuchen (aggressive/taktische Bots)
    if (this.heard && t - this.heard.t < 6 && this.p.aggression > 0.55 && a.inv.weaponCount() > 0) {
      this.state = 'roam';
      this.setMoveGoal(this.heard.x, this.heard.z, 'Geräusch');
      this.heard = null;
      return;
    }
    // Sturm vorbereiten: in die nächste Zone, wenn es knapp wird
    const nextOut = Math.hypot(a.pos.x - storm.next.x, a.pos.z - storm.next.z) - storm.next.r;
    // Laufzeit bis zur Zone vs. verfügbare Zeit (Wartezeit + ein Teil der Schrumpfzeit)
    const shrinkDur = STORM_PHASES[Math.min(storm.phase, STORM_PHASES.length - 1)].shrink;
    if (storm.state === 'wait' && nextOut > 0 && nextOut / 6.5 > storm.timeLeft + shrinkDur * 0.6 - 12) {
      this.state = 'storm';
      this.setMoveGoal(storm.next.x, storm.next.z, 'nächste Zone');
      return;
    }
    // Teambots folgen dem Spieler
    const leader = this.ctx.leader(a);
    if (leader && leader.alive && leader.pos.distanceTo(a.pos) > 28 && this.goal.type !== 'loot') {
      this.state = 'follow';
      this.setMoveGoal(leader.pos.x + this.rng.range(-5, 5), leader.pos.z + this.rng.range(-5, 5), 'Team');
      return;
    }
    // Looten
    const needLoot = !armed || a.inv.weaponCount() < 2 || !this.hasGoodWeapon() || healItem < 0 || this.p.loot > 0.8;
    if (needLoot || this.rng.chance(this.p.loot * 0.5)) {
      if (this.goal.type === 'loot' && this.validLootGoal() && !this.goalTimedOut(t)) { this.state = 'loot'; return; }
      if (this.goal.type === 'loot' && this.goalTimedOut(t)) { this.blacklistGoal(t); this.goal = { type: 'none' }; }
      const g = this.findLoot();
      if (g && g.type === 'loot') { this.state = 'loot'; this.setGoal(g, t); return; }
    }
    // Erkunden
    if (this.state !== 'roam' || this.path.length === 0 || this.goal.type === 'none') {
      this.state = 'roam';
      this.pickRoamTarget();
    }
    // Ab und zu tanzen, wenn alles ruhig ist
    this.emoteCd -= this.d.think;
    if (this.emoteCd < 0 && this.rng.chance(0.02) && !best) { this.emoteCd = 40; a.input.emote = this.rng.pick(['wave', 'hop', 'cheer', 'robot'] as const); }
  }

  /** Wächter: verteidigt den Posten, verfolgt Gegner nur begrenzt, kehrt dann zurück. */
  private thinkGuard(t: number) {
    const a = this.a, home = this.guardHome!;
    let best: Memory | null = null, bd = Infinity;
    for (const m of this.mem.values()) {
      if (t - m.t > 5) continue;
      const dHome = Math.hypot(m.x - home.x, m.z - home.z);
      if (dHome > 70) continue;
      const d = Math.hypot(m.x - a.pos.x, m.z - a.pos.z);
      if (d < bd) { bd = d; best = m; }
    }
    this.target = best;
    if (best) { this.state = 'combat'; return; }
    if (this.findHeal() >= 0 && a.hp + a.shield < 120) { this.state = 'heal'; return; }
    const away = Math.hypot(a.pos.x - home.x, a.pos.z - home.z);
    if (away > 6) { this.state = 'roam'; this.setMoveGoal(home.x, home.z, 'Posten'); }
    else { this.state = 'roam'; this.goal = { type: 'none' }; this.path = []; a.input.yaw += 0.4; }
  }

  private setGoal(g: Goal, t: number) {
    this.goal = g;
    this.goalStart = t; this.goalBest = Infinity; this.goalProgressT = t;
    if (g.type !== 'none') this.planPath((g as { x: number }).x, (g as { y: number }).y, (g as { z: number }).z);
  }
  /** Ziel aufgeben, wenn lange kein Fortschritt erzielt wurde (unerreichbar). */
  private goalTimedOut(t: number): boolean {
    const g = this.goal;
    if (g.type !== 'loot') return false;
    const d = Math.hypot(g.x - this.a.pos.x, g.y - this.a.pos.y, g.z - this.a.pos.z);
    if (d < this.goalBest - 1) { this.goalBest = d; this.goalProgressT = t; }
    return t - this.goalProgressT > 7 || t - this.goalStart > 45;
  }
  private blacklistGoal(t: number) {
    const g = this.goal;
    if (g.type !== 'loot') return;
    const id = g.chest ? g.chest.id : g.pickup ? g.pickup.id : -1;
    if (id >= 0) this.blacklist.set(id, t + 90);
  }
  private isBlacklisted(id: number) { const u = this.blacklist.get(id); return u !== undefined && u > this.ctx.time(); }

  private setMoveGoal(x: number, z: number, why: string) {
    const y = this.ctx.world.hf.heightAt(x, z);
    if (this.goal.type === 'move' && Math.hypot(this.goal.x - x, this.goal.z - z) < 8 && this.path.length) return;
    this.goal = { type: 'move', x, y, z, why };
    this.planPath(x, y, z);
  }

  private pickRoamTarget() {
    const a = this.a;
    const storm = this.ctx.storm;
    // Nächsten unbesuchten Ort innerhalb der (nächsten) Zone wählen
    const cands = POIS.filter((p) => p.id !== this.lastPoi && !this.visited.has(p.id) && Math.hypot(p.x - storm.next.x, p.z - storm.next.z) < storm.next.r + 40 && p.style !== 'lake');
    if (cands.length && this.rng.chance(0.75)) {
      const p = cands.reduce((m, c) => (Math.hypot(c.x - a.pos.x, c.z - a.pos.z) < Math.hypot(m.x - a.pos.x, m.z - a.pos.z) ? c : m));
      this.visited.add(p.id);
      this.lastPoi = p.id;
      this.setMoveGoal(p.x + this.rng.range(-p.r * 0.5, p.r * 0.5), p.z + this.rng.range(-p.r * 0.5, p.r * 0.5), p.name);
    } else {
      const ang = this.rng.range(0, Math.PI * 2), r = this.rng.range(0, Math.max(10, storm.next.r * 0.8));
      this.setMoveGoal(storm.next.x + Math.cos(ang) * r, storm.next.z + Math.sin(ang) * r, 'Erkunden');
    }
  }

  // ===================================================================== Loot
  private findHeal(): number {
    const inv = this.a.inv;
    let best = -1, bestV = 0;
    inv.slots.forEach((s, i) => {
      if (!s || s.kind !== 'consumable') return;
      const c = CONSUMABLE_BY_ID.get(s.id)!;
      let v = 0;
      if (c.heal && this.a.hp < (c.healCap ?? 100) - 5) v = Math.min(c.heal, (c.healCap ?? 100) - this.a.hp);
      if (c.shield && this.a.shield < (c.shieldCap ?? 100) - 5) v = Math.max(v, Math.min(c.shield, (c.shieldCap ?? 100) - this.a.shield));
      if (c.combo && this.a.hp + this.a.shield < 190) v = Math.max(v, 60);
      if (v > bestV) { bestV = v; best = i; }
    });
    return best;
  }
  /** Hat der Bot eine Waffe mit Munition? */
  private armed(): boolean {
    return this.a.inv.slots.some((s) => s?.kind === 'weapon' && (s.ammo > 0 || this.a.inv.ammo[getWeapon(s.id).ammo] > 0));
  }
  private hasShieldItem() { return this.a.inv.slots.some((s) => s?.kind === 'consumable' && !!CONSUMABLE_BY_ID.get(s.id)!.shield); }
  private hasGoodWeapon() {
    return this.a.inv.slots.some((s) => s?.kind === 'weapon' && s.rarity >= 2 && (s.ammo > 0 || this.a.inv.ammo[getWeapon(s.id).ammo] > 0));
  }
  private weaponValue(id: string, rarity: number): number {
    const def = getWeapon(id);
    let v = weaponDps(def, rarity as never) * 0.5 + rarity * 15;
    if (def.category === 'explosive') v *= this.p.aggression > 0.7 ? 0.9 : 0.5;
    return v;
  }
  private worstWeaponSlot(): { slot: number; value: number } {
    let slot = -1, value = Infinity;
    this.a.inv.slots.forEach((s, i) => {
      if (!s) { if (value > -1) { slot = i; value = -1; } return; }
      if (s.kind !== 'weapon') return;
      const v = this.weaponValue(s.id, s.rarity);
      if (v < value) { value = v; slot = i; }
    });
    return { slot, value };
  }
  private wantsPickup(p: Pickup): number {
    const inv = this.a.inv;
    const it = p.item;
    if (it.type === 'ammo') {
      const uses = inv.slots.some((s) => s?.kind === 'weapon' && getWeapon(s.id).ammo === it.ammo);
      return uses && inv.ammo[it.ammo] < 120 ? 2 : 0;
    }
    if (it.type === 'weapon') {
      const v = this.weaponValue(it.id, it.rarity);
      const free = inv.freeSlot() >= 0;
      // Kategorie schon vorhanden? Dann nur, wenn deutlich besser
      const same = inv.slots.find((s) => s?.kind === 'weapon' && getWeapon(s.id).category === getWeapon(it.id).category);
      if (same && same.kind === 'weapon' && this.weaponValue(same.id, same.rarity) >= v - 10) return 0;
      if (free && inv.weaponCount() < 3) return 3 + v / 50;
      const worst = this.worstWeaponSlot();
      return v > worst.value + 20 ? 2 + (v - worst.value) / 50 : 0;
    }
    // Verbrauchs-/Wurfgegenstände
    if (inv.freeSlot() >= 0) return it.type === 'consumable' ? 2.5 : 1.2;
    const stack = inv.slots.find((s) => s && s.kind === it.type && s.id === it.id && s.count < 99);
    return stack ? 1.5 : 0;
  }
  private validLootGoal(): boolean {
    const g = this.goal;
    if (g.type !== 'loot') return false;
    if (g.pickup) return g.pickup.alive;
    if (g.chest) return !g.chest.opened;
    return false;
  }
  private findLoot(): Goal | null {
    const a = this.a;
    const R = 45;
    let best: Goal | null = null, bestS = 0;
    const eye = a.eye(_v);
    for (const c of this.ctx.loot.chestsWithin(a.pos.x, a.pos.z, R)) {
      if (this.isBlacklisted(c.id)) continue;
      const d = c.pos.distanceTo(a.pos);
      if (Math.abs(c.pos.y - a.pos.y) > 4 && d > 8 && !this.reachableFloor(c.pos)) continue;
      // Truhen summen hörbar durch Wände (wie für den Spieler) – ohne Sichtlinie bis ~25 m
      if (d > 25 && !this.ctx.world.col.lineOfSight(eye.x, eye.y, eye.z, c.pos.x, c.pos.y + 0.5, c.pos.z) && !this.sameBuilding(c)) continue;
      const s = (c.kind === 'rareChest' || c.kind === 'supply' ? 6 : c.kind === 'ammoBox' ? 1.5 : 4) * (0.5 + this.p.loot) - d * 0.06;
      if (s > bestS) { bestS = s; best = { type: 'loot', chest: c, x: c.pos.x, y: c.pos.y, z: c.pos.z }; }
    }
    for (const p of this.ctx.loot.pickupsWithin(a.pos.x, a.pos.z, R)) {
      if (this.isBlacklisted(p.id)) continue;
      const want = this.wantsPickup(p);
      if (want <= 0) continue;
      const d = p.pos.distanceTo(a.pos);
      if (d > 12 && !this.ctx.world.col.lineOfSight(eye.x, eye.y, eye.z, p.pos.x, p.pos.y + 0.4, p.pos.z)) continue;
      const s = want * (0.5 + this.p.loot) - d * 0.06;
      if (s > bestS) { bestS = s; best = { type: 'loot', pickup: p, x: p.pos.x, y: p.pos.y, z: p.pos.z }; }
    }
    return best;
  }
  private sameBuilding(c: Chest): boolean {
    const b = this.buildingAt(c.pos.x, c.pos.z, c.pos.y);
    return !!b && b === this.buildingAt(this.a.pos.x, this.a.pos.z, this.a.pos.y);
  }
  private reachableFloor(p: THREE.Vector3) { return !!this.buildingAt(p.x, p.z, p.y); }

  // ===================================================================== Pfadplanung (Gebäude über Türen und Treppen)
  private buildingAt(x: number, z: number, y: number): BuildingNav | null {
    for (const b of this.ctx.world.ctx.buildings) {
      if (x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ && y >= b.baseY - 0.5 && y < b.baseY + b.floors * b.floorH - 0.6) return b;
    }
    return null;
  }
  private planPath(x: number, y: number, z: number) {
    const a = this.a;
    this.path = [];
    const tb = this.buildingAt(x, z, y);
    const ab = this.buildingAt(a.pos.x, a.pos.z, a.pos.y);
    const floorOf = (b: BuildingNav, yy: number) => clamp(Math.round((yy - b.baseY) / b.floorH), 0, b.floors);
    // Auf einem Dach gelandet? Zur nächsten Kante laufen und hinunterspringen
    const roof = this.roofUnder(a.pos.x, a.pos.z, a.pos.y);
    if (roof && (Math.abs(y - a.pos.y) > 1.5 || Math.hypot(x - a.pos.x, z - a.pos.z) > 3)) {
      const opts = [
        { x: roof.minX - 1.5, z: a.pos.z, d: a.pos.x - roof.minX }, { x: roof.maxX + 1.5, z: a.pos.z, d: roof.maxX - a.pos.x },
        { x: a.pos.x, z: roof.minZ - 1.5, d: a.pos.z - roof.minZ }, { x: a.pos.x, z: roof.maxZ + 1.5, d: roof.maxZ - a.pos.z },
      ].sort((p, q) => p.d - q.d);
      const e = opts[0];
      this.path.push({ x: e.x, y: this.ctx.world.hf.heightAt(e.x, e.z), z: e.z });
    }
    // Aus dem aktuellen Gebäude heraus (falls Ziel woanders)
    if (ab && ab !== tb) {
      const f = floorOf(ab, a.pos.y);
      for (let i = f - 1; i >= 0; i--) { const s = ab.stairs[i]; if (s) { this.path.push(s.top, s.bottom); } }
      const door = this.nearestDoor(ab, a.pos.x, a.pos.z);
      if (door) this.path.push(door.in, door.out);
    }
    if (tb && tb !== ab) {
      const door = this.nearestDoor(tb, a.pos.x, a.pos.z);
      if (door) this.path.push(door.out, door.in);
      const f = floorOf(tb, y);
      for (let i = 0; i < f; i++) { const s = tb.stairs[i]; if (s) this.path.push(s.bottom, s.top); }
    } else if (tb && tb === ab) {
      const fa = floorOf(tb, a.pos.y), ft = floorOf(tb, y);
      if (ft > fa) for (let i = fa; i < ft; i++) { const s = tb.stairs[i]; if (s) this.path.push(s.bottom, s.top); }
      if (ft < fa) for (let i = fa - 1; i >= ft; i--) { const s = tb.stairs[i]; if (s) this.path.push(s.top, s.bottom); }
    }
    this.path.push({ x, y, z });
    this.refinePath();
  }

  /** Fügt Durchgänge in Innenwänden ein, wenn ein Pfadabschnitt im Gebäude verdeckt ist. */
  private refinePath() {
    const col = this.ctx.world.col;
    const out: { x: number; y: number; z: number }[] = [];
    let prev = { x: this.a.pos.x, y: this.a.pos.y, z: this.a.pos.z };
    for (const wp of this.path) {
      const b = this.buildingAt(wp.x, wp.z, wp.y) ?? this.buildingAt(prev.x, prev.z, prev.y);
      if (b && b.passages.length && Math.abs(wp.y - prev.y) < 1.5 && !col.lineOfSight(prev.x, prev.y + 1.0, prev.z, wp.x, wp.y + 1.0, wp.z)) {
        let best: { x: number; z: number } | null = null, bd = Infinity;
        for (const ps of b.passages) {
          const d = Math.hypot(ps.x - prev.x, ps.z - prev.z) + Math.hypot(ps.x - wp.x, ps.z - wp.z);
          if (d < bd) { bd = d; best = ps; }
        }
        if (best) out.push({ x: best.x, y: prev.y, z: best.z });
      }
      out.push(wp);
      prev = wp;
    }
    this.path = out;
  }
  private roofUnder(x: number, z: number, y: number): BuildingNav | null {
    for (const b of this.ctx.world.ctx.buildings) {
      if (b.doors.length === 0) continue;
      const top = b.baseY + b.floors * b.floorH;
      if (x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ && y > top - 0.6) return b;
    }
    return null;
  }
  private nearestDoor(b: BuildingNav, x: number, z: number) {
    let best = null as BuildingNav['doors'][number] | null, bd = Infinity;
    for (const d of b.doors) { const dd = Math.hypot(d.out.x - x, d.out.z - z); if (dd < bd) { bd = dd; best = d; } }
    return best;
  }

  // ===================================================================== Ausführung: Navigation / Loot
  private doNavigate(dt: number) {
    const a = this.a;
    const inp = a.input;
    if (this.path.length === 0) {
      if (this.goal.type === 'loot') this.finishLoot(dt);
      else if (this.goal.type === 'revive') this.finishRevive(dt);
      return;
    }
    // Waffe in der Hand halten (bereit für Kämpfe)
    this.selectBestWeapon(50);
    const wp = this.path[0];
    const d = Math.hypot(wp.x - a.pos.x, wp.z - a.pos.z);
    const last = this.path.length === 1;
    const reach = last ? (this.goal.type === 'loot' ? 1.2 : this.goal.type === 'revive' ? 1.6 : 4) : 0.9;
    if (d < reach && (Math.abs(wp.y - a.pos.y) < 1.6 || !last)) {
      this.path.shift();
      if (this.path.length === 0) {
        if (this.goal.type === 'move') { this.goal = { type: 'none' }; }
      }
      return;
    }
    inp.sprint = d > 8 && this.state !== 'loot';
    this.steerTo(wp.x, wp.y, wp.z, dt);
    // Blick nach vorne, leicht schwenkend
    inp.pitch = lerp(inp.pitch, 0, 1 - Math.exp(-dt * 3));
  }

  private finishLoot(dt: number) {
    const a = this.a;
    const g = this.goal;
    if (g.type !== 'loot') return;
    if (g.pickup) {
      if (!g.pickup.alive) { this.goal = { type: 'none' }; return; }
      if (g.pickup.pos.distanceTo(a.pos) > 2.2) { this.planPath(g.x, g.y, g.z); return; }
      // Bei vollem Inventar: schlechteste Waffe auswählen, damit sie getauscht wird
      if (g.pickup.item.type === 'weapon' && a.inv.isFull()) { const w = this.worstWeaponSlot(); if (w.slot >= 0) a.inv.selected = w.slot; }
      else if (g.pickup.item.type !== 'weapon' && g.pickup.item.type !== 'ammo' && a.inv.isFull()) {
        // Unnützes ablegen? Nein – einfach liegen lassen
        this.goal = { type: 'none' }; return;
      }
      this.ctx.loot.take(a, g.pickup, true);
      this.goal = { type: 'none' };
      this.thinkT = 0;
    } else if (g.chest) {
      if (g.chest.opened) { this.goal = { type: 'none' }; return; }
      if (g.chest.pos.distanceTo(a.pos) > 2.2) { this.planPath(g.x, g.y, g.z); return; }
      this.lookAt(g.chest.pos.x, g.chest.pos.y + 0.4, g.chest.pos.z, dt, 6);
      this.interactT += dt;
      if (this.interactT >= this.ctx.openChestHold) { this.interactT = 0; this.ctx.loot.openChest(g.chest, a); this.goal = { type: 'none' }; this.thinkT = 0.3; }
    }
  }

  private finishRevive(dt: number) {
    const g = this.goal;
    if (g.type !== 'revive') return;
    const who = g.who;
    if (!who.alive || !who.downed) { this.goal = { type: 'none' }; return; }
    if (who.pos.distanceTo(this.a.pos) > 2.2) { this.planPath(who.pos.x, who.pos.y, who.pos.z); return; }
    this.lookAt(who.pos.x, who.pos.y + 0.3, who.pos.z, dt, 6);
    this.a.input.interactHeld = true;
    this.a.revivingId = who.id;
  }

  private doHeal(dt: number) {
    const a = this.a;
    const slot = this.findHeal();
    if (slot < 0) { this.state = 'roam'; return; }
    a.input.slot = slot;
    a.input.fire = a.inv.selected === slot;
    // Während des Heilens leicht geduckt und Augen offen
    if (!a.crouch && this.p.caution > 0.5) a.input.crouchPressed = true;
    void dt;
  }

  // ===================================================================== Kampf
  private doCombat(dt: number, t: number, prevFire: boolean) {
    const a = this.a;
    const inp = a.input;
    const m = this.target;
    if (!m) { this.state = 'roam'; return; }
    const tgt = m.actor;
    const dist = Math.hypot(m.x - a.pos.x, m.y - a.pos.y, m.z - a.pos.z);
    const sinceSpot = t - m.spottedAt;
    const health = a.hp + a.shield;
    // Waffenwahl
    if (!this.armed()) {
      // Nahkampf mit dem Werkzeug
      if (a.inv.selected !== -1) inp.slot = -1;
      this.steerTo(m.x, m.y, m.z, dt);
      this.lookAt(tgt.pos.x, tgt.pos.y + 0.75, tgt.pos.z, dt, 8);
      inp.fire = dist < 2.3 && m.seen;
      return;
    }
    const slot = this.selectBestWeapon(dist);
    const cur = a.inv.current;
    const def = cur?.kind === 'weapon' ? getWeapon(cur.id) : null;
    // Nachladen in Deckung / wenn leer
    if (cur?.kind === 'weapon' && cur.ammo === 0) inp.reload = true;
    if (cur?.kind === 'weapon' && !m.seen && cur.ammo < 0.5 * (def?.mag ?? 10)) inp.reload = true;

    // Bewegung: Abstand halten / annähern / flankieren / Deckung
    const pref = def ? preferredRange(def.category) : 10;
    const low = health < 70 * this.p.caution + 20;
    let mx = 0, mz = 0;
    const toX = m.x - a.pos.x, toZ = m.z - a.pos.z;
    const toL = Math.hypot(toX, toZ) + 1e-5;
    const fwdX = toX / toL, fwdZ = toZ / toL;
    const rightX = fwdZ, rightZ = -fwdX;
    if (!m.seen) {
      // Letzte bekannte Position ansteuern (aggressiv) oder halten
      if (this.p.aggression > 0.5 || t - m.t > 3) {
        const side = this.p.flank > 0.5 ? this.flankSide * 0.6 : 0;
        mx = fwdX + rightX * side; mz = fwdZ + rightZ * side;
      }
    } else if (low && this.p.caution > 0.4) {
      // Rückzug in Deckung
      if (!this.coverPos || t > this.coverT) { this.coverPos = this.findCover(m); this.coverT = t + 2.5; }
      if (this.coverPos) { const cx = this.coverPos.x - a.pos.x, cz = this.coverPos.z - a.pos.z, cl = Math.hypot(cx, cz) + 1e-5; if (cl > 0.8) { mx = cx / cl; mz = cz / cl; } }
      else { mx = -fwdX; mz = -fwdZ; }
    } else {
      const want = pref * (1.1 - this.p.aggression * 0.4);
      if (dist > want * 1.3) { mx = fwdX; mz = fwdZ; }
      else if (dist < want * 0.6) { mx = -fwdX * 0.8; mz = -fwdZ * 0.8; }
      if (this.p.flank > 0.5 && dist > 20) { mx += rightX * this.flankSide * 0.8; mz += rightZ * this.flankSide * 0.8; }
    }
    // Seitliches Ausweichen
    this.strafeT -= dt;
    if (this.strafeT <= 0) { this.strafeT = this.rng.range(0.4, 1.2); this.strafeDir = this.rng.chance(0.5) ? 1 : -1; this.wantCrouch = this.rng.chance(0.25 * this.d.strafe) && dist > 15; }
    if (m.seen) { mx += rightX * this.strafeDir * this.d.strafe * 0.8; mz += rightZ * this.strafeDir * this.d.strafe * 0.8; }
    // In lokale Eingabe umrechnen (Blickrichtung = Ziel)
    const yaw = a.yaw;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    inp.moveZ = clamp(mx * fx + mz * fz, -1, 1);
    inp.moveX = clamp(-(mx * fz - mz * fx), -1, 1);
    inp.sprint = !m.seen && dist > 25;
    if (this.wantCrouch !== a.crouch && a.grounded && !inp.sprint) inp.crouchPressed = true;
    // Hindernis vor uns -> springen
    if (Math.hypot(a.vel.x, a.vel.z) < 0.5 && (Math.abs(inp.moveZ) > 0.3 || Math.abs(inp.moveX) > 0.3)) { this.stuckT += dt; if (this.stuckT > 0.6) { inp.jump = true; this.stuckT = 0; } } else this.stuckT = 0;
    if (this.d.strafe > 0.7 && m.seen && this.rng.chance(dt * 0.4)) inp.jump = true;

    // Zielen
    const lead = def?.projectile ? (dist / def.projectile.speed) * this.d.leadSkill : 0;
    const head = this.rng.next() < this.d.headChance;
    const aimY = tgt.pos.y + (tgt.downed ? 0.4 : head ? (tgt.crouch ? 1.25 : 1.65) : tgt.crouch ? 0.85 : 1.15);
    let tx = (m.seen ? tgt.pos.x : m.x) + tgt.vel.x * lead, tz = (m.seen ? tgt.pos.z : m.z) + tgt.vel.z * lead;
    let ty = (m.seen ? aimY : m.y + 1.2) + (def?.projectile ? 0.5 * def.projectile.gravity * lead * lead * 0.9 : 0);
    // Zielfehler, der sich beim Verfolgen langsam verringert
    this.aimSettle = Math.min(1, this.aimSettle + dt * 0.8);
    const err = (this.d.aimErr * (1.4 - this.aimSettle * 0.6) * (a.grounded ? 1 : 1.6) * (Math.hypot(tgt.vel.x, tgt.vel.z) > 4 ? 1.3 : 1)) * Math.PI / 180;
    if (this.rng.chance(dt * 3)) { this.aimOffX = this.rng.range(-1, 1) * err; this.aimOffY = this.rng.range(-1, 1) * err; }
    tx += Math.cos(yaw) * this.aimOffX * dist; tz -= Math.sin(yaw) * this.aimOffX * dist; ty += this.aimOffY * dist;
    const eye = a.eye(_w);
    const desiredYaw = Math.atan2(tx - eye.x, tz - eye.z);
    const desiredPitch = Math.atan2(ty - eye.y, Math.hypot(tx - eye.x, tz - eye.z));
    const turn = this.d.turn * dt;
    const dy = wrapAngle(desiredYaw - inp.yaw);
    inp.yaw += clamp(dy, -turn, turn);
    inp.pitch += clamp(desiredPitch - inp.pitch, -turn, turn);
    inp.pitch += (a.w.recoilPitch * Math.PI) / 180 * 0.0; // Rückstoß wird global angewendet
    const aimedErr = Math.abs(wrapAngle(desiredYaw - inp.yaw)) + Math.abs(desiredPitch - inp.pitch);
    // Reaktionszeit bevor geschossen wird
    if (sinceSpot < this.d.reaction || !m.seen || !def || slot < 0) { this.fireHoldT = 0; return; }
    inp.ads = dist > 22 && def.category !== 'shotgun';
    const angSize = Math.atan2(0.5, dist);
    const onTarget = aimedErr < angSize * 2.5 + 0.02;
    if (!onTarget) return;
    if (def.category === 'shotgun' && dist > 22) return;
    if (def.category === 'explosive' && dist < 7) return;
    // Feuerverhalten je Modus
    this.firePauseT -= dt;
    if (this.firePauseT > 0) return;
    switch (def.fireMode) {
      case 'auto':
        inp.fire = true;
        this.fireHoldT += dt;
        if (this.fireHoldT > 0.5 + this.rng.range(0, 0.6) && dist > 20) { this.fireHoldT = 0; this.firePauseT = this.d.burstPause; }
        break;
      case 'charge':
        inp.fire = a.w.chargeT < 1;
        break;
      default:
        this.semiTap -= dt;
        if (this.semiTap <= 0 && !prevFire) { inp.fire = true; inp.firePressed = true; this.semiTap = Math.max(1 / def.fireRate, 0.12) + this.d.burstPause * 0.3 + (dist > 60 ? 0.3 : 0); }
    }
  }

  private findCover(m: Memory): THREE.Vector3 | null {
    const a = this.a;
    const col = this.ctx.world.col;
    let best: THREE.Vector3 | null = null, bd = Infinity;
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2, r = this.rng.range(4, 14);
      const x = a.pos.x + Math.cos(ang) * r, z = a.pos.z + Math.sin(ang) * r;
      const y = col.groundAt(x, z, a.pos.y + 1.5).y;
      if (Math.abs(y - a.pos.y) > 1.5) continue;
      if (col.lineOfSight(x, y + 1.3, z, m.x, m.y + 1.3, m.z)) continue; // nicht verdeckt
      if (!col.isFree(x, y, z, 0.4, 1.7)) continue;
      const d = Math.hypot(x - a.pos.x, z - a.pos.z);
      if (d < bd) { bd = d; best = new THREE.Vector3(x, y, z); }
    }
    return best;
  }

  /** Wählt die passende Waffe für die Distanz. */
  private selectBestWeapon(dist: number): number {
    const a = this.a;
    let best = -1, bs = -Infinity;
    a.inv.slots.forEach((s, i) => {
      if (!s || s.kind !== 'weapon') return;
      const def = getWeapon(s.id);
      const ammoLeft = s.ammo + a.inv.ammo[def.ammo];
      if (ammoLeft <= 0) return;
      const pref = preferredRange(def.category);
      let sc = 100 - Math.abs(Math.log((dist + 3) / (pref + 3))) * 60 + itemRarity(s) * 8;
      if (s.ammo === 0) sc -= 25;
      if (def.category === 'explosive' && this.p.aggression < 0.6) sc -= 30;
      if (sc > bs) { bs = sc; best = i; }
    });
    if (best >= 0 && a.inv.selected !== best && a.w.reloadT < 0 && a.use === null) a.input.slot = best;
    return best;
  }

  // ===================================================================== Lenkung mit Hindernisvermeidung
  private steerTo(x: number, y: number, z: number, dt: number, air = false) {
    const a = this.a;
    const inp = a.input;
    const dx = x - a.pos.x, dz = z - a.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.2) return;
    let dirX = dx / d, dirZ = dz / d;
    if (!air) {
      // Fühler: vorne blockiert? Dann seitlich ausweichen
      const col = this.ctx.world.col;
      const look = 2.2;
      const blocked = (ax: number, az: number) => !col.lineOfSight(a.pos.x, a.pos.y + 0.7, a.pos.z, a.pos.x + ax * look, a.pos.y + 0.7, a.pos.z + az * look);
      if (blocked(dirX, dirZ)) {
        // Tür?
        const door = this.ctx.world.doorNear(a.pos.x, a.pos.y, a.pos.z, 2.2);
        if (door && !door.open) this.ctx.world.toggleDoor(door, true, a.pos.x, a.pos.z);
        else {
          const c = Math.cos(0.8), s = Math.sin(0.8);
          const lX = dirX * c - dirZ * s, lZ = dirX * s + dirZ * c, rX = dirX * c + dirZ * s, rZ = -dirX * s + dirZ * c;
          const lb = blocked(lX, lZ), rb = blocked(rX, rZ);
          if (!lb && rb) { dirX = lX; dirZ = lZ; } else if (!rb && lb) { dirX = rX; dirZ = rZ; }
          else if (!lb && !rb) { if (this.unstickDir > 0) { dirX = lX; dirZ = lZ; } else { dirX = rX; dirZ = rZ; } }
          inp.jump = Math.hypot(a.vel.x, a.vel.z) < 1.5 && this.rng.chance(dt * 4);
        }
      }
      // Feststecken erkennen
      this.stuckT += dt;
      if (this.stuckT > 1.2) {
        if (a.pos.distanceTo(this.stuckRef) < 0.8) { this.unstickT = 1.0; this.unstickDir = -this.unstickDir; inp.jump = true; }
        this.stuckRef.copy(a.pos); this.stuckT = 0;
      }
      if (this.unstickT > 0) {
        this.unstickT -= dt;
        const px = -dirZ * this.unstickDir, pz = dirX * this.unstickDir;
        dirX = dirX * 0.3 + px; dirZ = dirZ * 0.3 + pz;
        const l = Math.hypot(dirX, dirZ); dirX /= l; dirZ /= l;
        if (this.unstickT <= 0 && this.path.length) this.planPath(this.path[this.path.length - 1].x, this.path[this.path.length - 1].y, this.path[this.path.length - 1].z);
      }
      // Leiter, wenn das Ziel hoch liegt
      if (y - a.pos.y > 2.5 && Math.hypot(x - a.pos.x, z - a.pos.z) < 14) {
        for (const l of this.ctx.world.ctx.ladders) {
          if (Math.hypot(l.x - a.pos.x, l.z - a.pos.z) < 8 && l.maxY > y - 2 && l.minY < a.pos.y + 1) { dirX = l.x + l.nx * 0.4 - a.pos.x; dirZ = l.z + l.nz * 0.4 - a.pos.z; const ll = Math.hypot(dirX, dirZ) + 1e-5; dirX /= ll; dirZ /= ll; inp.climb = true; break; }
        }
      }
    }
    const desiredYaw = Math.atan2(dirX, dirZ);
    inp.yaw += clamp(wrapAngle(desiredYaw - inp.yaw), -this.d.turn * dt * 1.5, this.d.turn * dt * 1.5);
    const yaw = inp.yaw;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    inp.moveZ = clamp(dirX * fx + dirZ * fz, -1, 1);
    inp.moveX = clamp(-(dirX * fz - dirZ * fx), -1, 1);
    if (a.mode === 'climb') { inp.moveZ = y > a.pos.y ? 1 : -1; inp.moveX = 0; }
  }

  private lookAt(x: number, y: number, z: number, dt: number, rate: number) {
    const inp = this.a.input;
    const eye = this.a.eye(_w);
    inp.yaw += wrapAngle(Math.atan2(x - eye.x, z - eye.z) - inp.yaw) * (1 - Math.exp(-dt * rate));
    inp.pitch += (Math.atan2(y - eye.y, Math.hypot(x - eye.x, z - eye.z)) - inp.pitch) * (1 - Math.exp(-dt * rate));
  }
}

export function preferredRange(c: WeaponCategory): number {
  switch (c) {
    case 'shotgun': return 6;
    case 'smg': return 12;
    case 'pistol': return 15;
    case 'ar': return 35;
    case 'lmg': return 30;
    case 'dmr': return 70;
    case 'sniper': return 120;
    case 'explosive': return 30;
    case 'special': return 40;
  }
}
