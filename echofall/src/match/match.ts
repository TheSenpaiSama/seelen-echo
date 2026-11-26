// Ablauf einer Runde: Teams, Luftschiff, Absprung, Sturm, Ereignisse, Eliminierungen, Sieg und Auswertung.
// Spielmodi sind reine Daten (data/modes.ts); Battle-Royale-Regeln und Training sind hier gekapselt.
import * as THREE from 'three';
import { Actor } from '../entities/actor';
import { BotBrain, type Personality, type Difficulty } from '../ai/bot';
import { CombatSystem } from '../combat/combat';
import { LootManager } from '../entities/loot';
import { Storm } from './storm';
import { updateMovement } from '../entities/movement';
import type { World } from '../world/world';
import type { Effects } from '../render/effects';
import type { ModeDef } from '../data/modes';
import { CHARACTERS, BACKPACKS, GLIDERS, TOOLS, WRAPS, type Loadout } from '../data/cosmetics';
import { rollLoot } from '../data/loot';
import { WEAPONS, getWeapon, getWeaponStats } from '../data/weapons';
import { POIS, HALF } from '../world/mapdata';
import { Rng, clamp } from '../core/math';
import { bus } from '../core/events';
import { buildAirship } from '../render/airship';
import { Rarity } from '../data/rarity';

const BOT_NAMES = [
  'Funkenflug', 'Nebelfuchs', 'Kiesel', 'Sturmhase', 'Mondlicht', 'Grimmbart', 'Pixelpilot', 'Sonnenkind', 'Echolot', 'Wolkenbruch', 'Lavendel', 'Zackig',
  'Ruhepol', 'Blitzbirne', 'Waldgeist', 'Glühwurm', 'Kompass', 'Ankerherz', 'Dünenwolf', 'Fliederfee', 'Rostbart', 'Klippe', 'Gipfelsturm', 'Moorläufer',
  'Kristall', 'Brise', 'Lotse', 'Flinkfuß', 'Steinwurf', 'Feuerfalter', 'Morgentau', 'Schattenspiel', 'Nordlicht', 'Kupferkopf', 'Hagelkorn', 'Seidenwind',
];

export interface MatchResult {
  mode: ModeDef; victory: boolean; placement: number; totalTeams: number; kills: number; damage: number; survival: number; chests: number;
  headshots: number; distance: number; pois: number; revives: number; landedAt: string | null; xp: { label: string; amount: number }[]; shards: number;
  killsByCategory: Record<string, number>; supplyDrops: number; heals: number; glide: number; shieldUsed: number; emotes: number;
}

export interface KillFeedEntry { killer: string; victim: string; weapon: string; head: boolean; t: number; mine: boolean; team: boolean }

export class Match {
  readonly actors: Actor[] = [];
  readonly brains = new Map<Actor, BotBrain>();
  readonly player: Actor;
  readonly combat: CombatSystem;
  readonly loot: LootManager;
  readonly storm: Storm;
  readonly group = new THREE.Group();
  phase: 'bus' | 'play' | 'ended' = 'bus';
  time = 0;
  readonly bus = { pos: new THREE.Vector3(), dir: new THREE.Vector3(), start: new THREE.Vector3(), end: new THREE.Vector3(), progress: 0, speed: 48, active: true, doorsOpen: false };
  private airship: { group: THREE.Group; props: THREE.Object3D[] };
  private rng: Rng;
  readonly killFeed: KillFeedEntry[] = [];
  teamsAlive = 0;
  readonly totalTeams: number;
  result: MatchResult | null = null;
  private supplyPhases = new Set<number>();
  hotPoi: string | null = null;
  private stormTick = 0;
  readonly training: boolean;
  private dummySpots: THREE.Vector3[] = [];
  spectateId = -1;
  playerEliminatedAt = -1;
  private placements = new Map<number, number>();

  constructor(readonly world: World, readonly fx: Effects, readonly mode: ModeDef, loadout: Loadout, playerName: string, readonly difficulty: Difficulty, botCount: number, seed: number) {
    this.rng = new Rng(seed);
    this.training = !mode.battleRoyale;
    this.loot = new LootManager(world, fx, seed + 1);
    this.storm = new Storm(world.hf, seed + 2);
    this.combat = new CombatSystem(world, fx, this.loot, {
      actors: () => this.actors,
      isEnemy: (a, b) => a.team !== b.team,
      onZeroHealth: (v, at, w, h) => this.onZeroHealth(v, at, w, h),
      time: () => this.time,
    });
    this.group.add(this.loot.group, this.combat.group);
    if (!this.training) this.group.add(this.storm.mesh);

    // ------------------------------------------------ Teilnehmer
    const total = this.training ? 1 : Math.max(2, Math.min(60, botCount + 1));
    const teamSize = mode.teamSize;
    this.player = new Actor({ name: playerName, team: 0, isPlayer: true, ...loadout });
    this.actors.push(this.player);
    const names = this.rng.shuffle([...BOT_NAMES]);
    const pers: Personality[] = ['aggressive', 'cautious', 'looter', 'tactical', 'defensive', 'evasive'];
    for (let i = 1; i < total; i++) {
      const team = Math.floor(i / teamSize);
      const ch = this.rng.pick(CHARACTERS);
      const a = new Actor({
        name: names[i % names.length] + (i >= names.length ? ` ${Math.floor(i / names.length) + 1}` : ''), team, isPlayer: false,
        character: ch.id, backpack: this.rng.pick(BACKPACKS).id, glider: this.rng.pick(GLIDERS).id, tool: this.rng.pick(TOOLS).id, wrap: this.rng.pick(WRAPS).id,
      });
      this.actors.push(a);
      const brain = new BotBrain(a, this.rng.pick(pers), difficulty, {
        world, loot: this.loot, combat: this.combat, storm: this.storm,
        actors: () => this.actors, isEnemy: (x, y) => x.team !== y.team, time: () => this.time,
        teammates: (x) => this.actors.filter((o) => o !== x && o.team === x.team),
        leader: (x) => (x.team === this.player.team && this.player.alive ? this.player : null),
        bus: this.bus, sight: () => world.weather.sight, hearing: () => world.weather.hearing, openChestHold: 0.5,
      }, seed * 31 + i);
      this.brains.set(a, brain);
    }
    for (const a of this.actors) { this.group.add(a.model.root); a.stats.spawnTime = 0; }
    this.totalTeams = new Set(this.actors.map((a) => a.team)).size;
    if (!this.training) this.spawnGuards(difficulty, seed);
    this.teamsAlive = this.totalTeams;

    // ------------------------------------------------ Luftschiff-Route
    this.airship = buildAirship();
    this.group.add(this.airship.group);
    const ang = this.rng.range(0, Math.PI * 2);
    const off = this.rng.range(-250, 250);
    const nx = -Math.sin(ang), nz = Math.cos(ang);
    const L = HALF * 1.05;
    this.bus.start.set(-Math.cos(ang) * L + nx * off, 260, -Math.sin(ang) * L + nz * off);
    this.bus.end.set(Math.cos(ang) * L + nx * off, 260, Math.sin(ang) * L + nz * off);
    this.bus.dir.subVectors(this.bus.end, this.bus.start).normalize();
    this.bus.pos.copy(this.bus.start);

    // ------------------------------------------------ Ereignis: Goldrausch-Ort
    if (!this.training) {
      const majors = POIS.filter((p) => p.major);
      const hot = this.rng.pick(majors);
      this.hotPoi = hot.id;
      this.loot.populate(0.75);
      for (const c of this.loot.chests) if (c.spawn.poi === hot.id && c.kind === 'chest' && this.rng.chance(0.45)) c.kind = 'rareChest';
      for (const sp of world.ctx.chests) if (sp.poi === hot.id && sp.kind === 'chest' && !this.loot.chests.some((c) => c.spawn === sp)) {
        this.loot.chests.push({ id: 900000 + this.loot.chests.length, spawn: sp, kind: 'chest', opened: false, openT: 0, model: null, lid: null, pos: new THREE.Vector3(sp.x, sp.y, sp.z), rotY: sp.rotY, fallVel: 0, landed: true });
      }
      for (const a of this.actors) { if (a.npc) continue; a.mode = 'bus'; a.pos.copy(this.bus.pos); a.model.root.visible = false; }
    } else {
      this.setupTraining();
    }
  }

  // ================================================================= Wächter-NPCs
  /** Feindliche NPCs bewachen wertvolle Orte (je 2). Sie zählen nicht als Teilnehmer. */
  private spawnGuards(difficulty: Difficulty, seed: number) {
    const posts = ['gipfelstation', 'eisenzahn', 'grauburg'];
    const weapons = ['ar_fernwind', 'smg_wespe', 'ar_brecher', 'sg_taktik'];
    let n = 0;
    for (const id of posts) {
      const poi = POIS.find((p) => p.id === id)!;
      for (let k = 0; k < 2; k++) {
        const g = new Actor({ name: 'Schleier-Wächter', team: 999, isPlayer: false, character: 'npc_waechter', backpack: 'bp_none', glider: 'gl_standard', tool: 'tl_klinge', wrap: 'wr_none' });
        g.npc = true;
        const ang = this.rng.range(0, Math.PI * 2), r = this.rng.range(4, 14);
        const x = poi.x + Math.cos(ang) * r, z = poi.z + Math.sin(ang) * r;
        g.pos.set(x, this.world.col.groundAt(x, z, this.world.hf.heightAt(x, z) + 3).y, z);
        g.mode = 'ground'; g.grounded = true; g.shield = 100;
        const wid = weapons[(n + k) % weapons.length];
        g.inv.pickup({ type: 'weapon', id: wid, rarity: 2 });
        g.inv.ammo[getWeapon(wid).ammo] = 120;
        g.inv.pickup({ type: 'consumable', id: 'c_schild_klein', count: 2 });
        this.actors.push(g);
        this.group.add(g.model.root);
        const brain = new BotBrain(g, 'defensive', difficulty === 'easy' ? 'easy' : 'normal', {
          world: this.world, loot: this.loot, combat: this.combat, storm: this.storm,
          actors: () => this.actors, isEnemy: (x, y) => x.team !== y.team, time: () => this.time,
          teammates: () => [], leader: () => null, bus: this.bus, sight: () => this.world.weather.sight * 0.8, hearing: () => this.world.weather.hearing, openChestHold: 0.5,
        }, seed * 7 + 900 + n);
        brain.guardHome = g.pos.clone();
        brain.state = 'roam';
        this.brains.set(g, brain);
        n++;
      }
    }
  }

  // ================================================================= Training
  private setupTraining() {
    this.phase = 'play';
    this.bus.active = false;
    this.airship.group.visible = false;
    this.combat.infiniteAmmo = true;
    this.player.inv.infiniteAmmo = true;
    const base = new THREE.Vector3(560, 0, -60); // Rostwerk-Gelände
    base.y = this.world.col.groundAt(base.x, base.z, 200).y;
    const p = this.player;
    p.mode = 'ground';
    p.pos.set(base.x - 20, 0, base.z - 3);
    p.pos.y = this.world.col.groundAt(p.pos.x, p.pos.z, 200).y;
    p.shield = 100;
    p.input.yaw = Math.PI / 2; // Blick nach +X
    // Waffenreihe
    WEAPONS.forEach((w, i) => {
      const r = w.rarities[w.rarities.length - 1];
      const x = base.x - 30 + (i % 10) * 2.6, z = base.z - 12 - Math.floor(i / 10) * 3;
      const y = this.world.col.groundAt(x, z, 200).y;
      this.loot.spawn({ type: 'weapon', id: w.id, rarity: r, ammoInMag: getWeaponStats(w, r).mag }, x, y, z);
    });
    const items = ['c_verband', 'c_medkit', 'c_schild_klein', 'c_schild', 'c_quellwasser', 'c_sprintkraut', 't_splitter', 't_rauch', 't_impuls'];
    items.forEach((id, i) => {
      const x = base.x - 30 + i * 2.6, z = base.z - 20, y = this.world.col.groundAt(x, z, 200).y;
      this.loot.spawn(id.startsWith('t_') ? { type: 'throwable', id, count: 6 } : { type: 'consumable', id, count: 5 }, x, y, z);
    });
    // Zielscheiben-Bots
    for (let i = 0; i < 6; i++) {
      const d = new Actor({ name: `Zielscheibe ${i + 1}`, team: 100 + i, isPlayer: false, character: CHARACTERS[i % CHARACTERS.length].id, backpack: 'bp_none', glider: 'gl_standard', tool: 'tl_pickel', wrap: 'wr_none' });
      const x = base.x + 5 + (i % 3) * 18, z = base.z - 10 + Math.floor(i / 3) * 25;
      d.pos.set(x, this.world.col.groundAt(x, z, 200).y, z);
      d.mode = 'ground';
      d.shield = 50;
      d.input.yaw = -Math.PI / 2;
      this.actors.push(d);
      this.group.add(d.model.root);
      this.dummySpots.push(d.pos.clone());
    }
    this.world.weather.set('clear', true);
    this.world.weather.enabled = false;
  }

  // ================================================================= Aktualisierung
  update(dt: number, playerAim: THREE.Vector3 | null) {
    this.time += dt;
    const t = this.time;
    // Luftschiff
    if (this.bus.active) {
      this.bus.progress += (this.bus.speed * dt) / this.bus.start.distanceTo(this.bus.end);
      this.bus.pos.lerpVectors(this.bus.start, this.bus.end, clamp(this.bus.progress, 0, 1));
      this.airship.group.position.copy(this.bus.pos);
      this.airship.group.rotation.y = Math.atan2(this.bus.dir.x, this.bus.dir.z);
      this.airship.group.position.y += Math.sin(t * 0.8) * 1.5;
      for (const p of this.airship.props) p.rotation.z += dt * 12;
      if (t > 4) this.bus.doorsOpen = true;
      if (this.bus.progress >= 1) {
        // Zwangsabsprung
        for (const a of this.actors) if (a.mode === 'bus') this.jump(a);
        this.bus.active = false;
      }
    } else if (this.airship.group.visible && !this.training) {
      this.airship.group.position.addScaledVector(this.bus.dir, this.bus.speed * dt);
      this.airship.group.position.y += dt * 8;
      if (this.airship.group.position.length() > HALF * 2.2) this.airship.group.visible = false;
    }
    // Spieler im Luftschiff mitführen
    for (const a of this.actors) if (a.mode === 'bus') { a.pos.copy(this.bus.pos); a.pos.y -= 2; }

    // KI
    for (const b of this.brains.values()) b.update(dt);
    // Absprung-Eingaben
    if (this.bus.doorsOpen) for (const a of this.actors) if (a.mode === 'bus' && a.input.jump) this.jump(a);

    // Simulation
    for (const a of this.actors) {
      if (!a.alive) { a.deadT += dt; continue; }
      if (a.mode === 'emote' && !a.emote) a.mode = 'ground';
      if (a.input.emote && a.mode === 'ground' && a.grounded && a.use === null) { a.mode = 'emote'; a.emote = { anim: a.input.emote, t: 0 }; a.stats.emotes++; }
      updateMovement(a, this.world, dt, t);
      if (a.fallDamage > 0) { this.combat.damage(a, a.fallDamage, null, false, 'fall', a.pos.clone(), true); a.fallDamage = 0; }
      this.combat.updateActor(a, dt, a === this.player ? playerAim : null);
      // Rückstoß aufs Zielen anwenden (gleich für alle)
      if (!a.isPlayer && a.w.recoilPitch) { a.input.pitch += (a.w.recoilPitch * Math.PI) / 180; a.input.yaw += (a.w.recoilYaw * Math.PI) / 180; a.w.recoilPitch = 0; a.w.recoilYaw = 0; }
      a.noise = Math.max(0, a.noise - dt * 2);
      // Ort betreten
      if (a.onFoot && Math.floor(t * 2) % 2 === 0) {
        const poi = this.world.hf.poiAt(a.pos.x, a.pos.z);
        if (poi && !a.stats.pois.has(poi.id)) { a.stats.pois.add(poi.id); if (a.isPlayer) bus.emit('poi:enter', { actorId: a.id, poi: poi.name }); }
      }
      // Wiederbeleben
      this.updateRevive(a, dt);
      // Bluten (niedergeschlagen)
      if (a.downed) {
        a.downedHp -= dt * 4;
        if (a.downedHp <= 0) this.eliminate(a, this.actors.find((x) => x.id === a.lastAttacker) ?? null, null, false);
      }
    }
    this.combat.updateProjectiles(dt, t);

    // Sturm
    if (!this.training) {
      this.storm.update(dt, t);
      this.stormTick += dt;
      if (this.stormTick >= 1) {
        this.stormTick -= 1;
        for (const a of this.actors) {
          if (!a.alive || a.mode === 'bus' || a.mode === 'freefall') continue;
          if (!this.storm.isInside(a.pos.x, a.pos.z)) this.combat.damage(a, this.storm.damage, null, false, 'storm', a.pos.clone().setY(a.pos.y + 1), true);
        }
      }
      // Versorgungslieferungen
      for (const ph of [1, 3, 5]) {
        if (this.storm.phase === ph && this.storm.state === 'wait' && !this.supplyPhases.has(ph)) {
          this.supplyPhases.add(ph);
          for (let k = 0; k < (ph === 1 ? 2 : 1); k++) {
            const a = this.rng.range(0, Math.PI * 2), r = this.rng.range(0, this.storm.next.r * 0.7);
            const x = this.storm.next.x + Math.cos(a) * r, z = this.storm.next.z + Math.sin(a) * r;
            if (this.world.hf.heightAt(x, z) > 0.5) { this.loot.spawnSupplyDrop(x, z); bus.emit('ui:toast', { text: 'Versorgungslieferung im Anflug!', kind: 'info' }); }
          }
        }
      }
    } else {
      this.updateTraining(dt);
    }

    // Sichtbarkeit/LOD der Figuren
    for (const a of this.actors) a.model.root.visible = a.mode !== 'bus' && (a.alive || a.deadT < 4);
  }

  private updateTraining(dt: number) {
    this.actors.forEach((d, i) => {
      if (d === this.player) return;
      const spot = this.dummySpots[i - 1];
      if (!d.alive) {
        if (d.deadT > 3) {
          d.alive = true; d.hp = 100; d.shield = 50; d.mode = 'ground'; d.deadT = 0; d.pos.copy(spot); d.downed = false;
          d.model.root.visible = true; d.model.bones.body.rotation.set(0, 0, 0);
        }
        return;
      }
      // Seitwärts hin und her
      d.input.moveX = Math.sin(this.time * 0.8 + i) > 0 ? 1 : -1;
      d.input.moveZ = 0;
      d.input.yaw = Math.atan2(this.player.pos.x - d.pos.x, this.player.pos.z - d.pos.z);
      if (d.pos.distanceTo(spot) > 6) { d.input.moveX = 0; d.input.moveZ = 1; d.input.yaw = Math.atan2(spot.x - d.pos.x, spot.z - d.pos.z); }
      d.input.crouchPressed = Math.random() < dt * 0.15;
    });
    if (this.player.hp < 100 && this.time - this.player.lastDamageT > 3) this.player.hp = Math.min(100, this.player.hp + dt * 20);
  }

  jump(a: Actor) {
    if (a.mode !== 'bus') return;
    a.mode = 'freefall';
    a.pos.copy(this.bus.pos); a.pos.y -= 4;
    a.vel.set(this.bus.dir.x * 12, -5, this.bus.dir.z * 12);
    a.model.root.visible = true;
    a.input.yaw = Math.atan2(this.bus.dir.x, this.bus.dir.z);
    if (a === this.player) {
      // Teambots folgen dem Spieler
      for (const [o, b] of this.brains) if (o.team === a.team && o.mode === 'bus') { b.followJump(a.pos.x + this.bus.dir.x * 120, a.pos.z + this.bus.dir.z * 120); }
    }
    if (this.phase === 'bus') { this.phase = 'play'; bus.emit('match:start', {}); }
  }

  // ================================================================= Niederschlagen / Ausscheiden
  private onZeroHealth(v: Actor, attacker: Actor | null, weaponId: string | null, head: boolean) {
    if (this.training) { this.eliminate(v, attacker, weaponId, head); return; }
    if (v.downed) { this.eliminate(v, attacker, weaponId, head); return; }
    const mates = this.actors.filter((o) => o !== v && o.team === v.team && o.alive && !o.downed);
    if (this.mode.teamSize > 1 && mates.length > 0) {
      v.downed = true; v.downedHp = 100; v.mode = 'downed'; v.hp = 1; v.shield = 0; v.crouch = false;
      this.combat.cancelActions(v);
      v.inv.selected = -1;
      bus.emit('actor:downed', { victimId: v.id, attackerId: attacker?.id ?? -1 });
      if (attacker) this.pushFeed(attacker.name, v.name, 'niedergeschlagen', head, attacker === this.player, attacker.team === this.player.team);
    } else {
      this.eliminate(v, attacker, weaponId, head);
    }
  }

  eliminate(v: Actor, attacker: Actor | null, weaponId: string | null, head: boolean) {
    if (!v.alive) return;
    v.alive = false; v.downed = false; v.mode = 'dead'; v.deadT = 0; v.hp = 0; v.shield = 0;
    v.stats.deathTime = this.time;
    this.combat.cancelActions(v);
    if (!this.training) this.loot.dropFromActor(v, v.inv.dumpAll());
    if (v.npc) this.loot.burst(rollLoot(this.rng, 'rareChest'), v.pos.x, v.pos.y, v.pos.z, v.yaw + Math.PI);
    const killer = attacker && attacker !== v ? attacker : null;
    if (killer) {
      killer.stats.kills++;
      if (head) killer.stats.headshots++;
      if (weaponId && weaponId !== 'storm' && weaponId !== 'fall' && weaponId !== 'melee') {
        try { const c = getWeapon(weaponId).category; killer.stats.killsByCategory[c] = (killer.stats.killsByCategory[c] ?? 0) + 1; } catch { /* Granate */ }
      }
      if (weaponId && weaponId.startsWith('t_')) killer.stats.killsByCategory.explosive = (killer.stats.killsByCategory.explosive ?? 0) + 1;
    }
    const wname = weaponId === 'storm' ? 'Schleier' : weaponId === 'fall' ? 'Sturz' : weaponId === 'melee' ? 'Werkzeug' : weaponId ? (() => { try { return getWeapon(weaponId).name; } catch { return 'Granate'; } })() : '';
    this.pushFeed(killer?.name ?? (weaponId === 'storm' ? 'Der Schleier' : 'Die Natur'), v.name, wname, head, killer === this.player, (killer?.team ?? -1) === this.player.team);
    bus.emit('actor:eliminated', { victimId: v.id, attackerId: killer?.id ?? -1, weaponId, headshot: head });
    // Teamkameraden, die niedergeschlagen sind und keinen Retter mehr haben, scheiden aus
    const teamAlive = this.actors.filter((o) => o.team === v.team && o.alive);
    if (teamAlive.length > 0 && teamAlive.every((o) => o.downed)) for (const o of teamAlive) this.eliminate(o, killer, weaponId, false);
    if (this.training || v.npc) return;
    this.recountTeams(v.team);
    if (v === this.player) { this.playerEliminatedAt = this.time; this.spectateId = killer?.id ?? -1; }
  }

  private recountTeams(changedTeam: number) {
    const alive = new Set(this.actors.filter((a) => a.alive && !a.npc).map((a) => a.team));
    if (!alive.has(changedTeam) && !this.placements.has(changedTeam)) this.placements.set(changedTeam, alive.size + 1);
    this.teamsAlive = alive.size;
    if (alive.size <= 1 && this.phase !== 'ended') {
      const winner = [...alive][0];
      if (winner !== undefined) this.placements.set(winner, 1);
      this.finish(winner === this.player.team);
    }
  }

  private updateRevive(a: Actor, dt: number) {
    if (!a.input.interactHeld || a.downed || !a.alive) { if (a.revivingId >= 0 && !a.input.interactHeld) { a.revivingId = -1; a.reviveT = 0; } return; }
    const target = this.actors.find((o) => o.alive && o.downed && o.team === a.team && o.pos.distanceTo(a.pos) < 2.4);
    if (!target) { a.reviveT = 0; a.revivingId = -1; return; }
    a.revivingId = target.id;
    a.reviveT += dt;
    if (a.reviveT >= 4) {
      target.downed = false; target.mode = 'ground'; target.hp = 30; target.downedHp = 100;
      a.reviveT = 0; a.revivingId = -1;
      a.stats.revives++;
      bus.emit('actor:revived', { actorId: target.id, byId: a.id });
    }
  }

  private pushFeed(killer: string, victim: string, weapon: string, head: boolean, mine: boolean, team: boolean) {
    this.killFeed.push({ killer, victim, weapon, head, t: this.time, mine, team });
    if (this.killFeed.length > 8) this.killFeed.shift();
  }

  get aliveCount() { return this.actors.filter((a) => a.alive && !a.npc && !this.training).length; }
  placementOf(team: number) { return this.placements.get(team) ?? this.teamsAlive; }

  /** Spieler verlässt die Runde vorzeitig (nach Ausscheiden). */
  leave() { if (this.phase !== 'ended') this.finish(false); }

  finish(victory: boolean) {
    if (this.phase === 'ended') return;
    this.phase = 'ended';
    const p = this.player;
    const placement = victory ? 1 : this.placements.get(p.team) ?? this.teamsAlive + (p.alive ? 0 : 1);
    const survival = (p.alive ? this.time : p.stats.deathTime) - 0;
    const xp: { label: string; amount: number }[] = [];
    xp.push({ label: 'Überlebenszeit', amount: Math.round(survival * 3.5) });
    if (p.stats.kills) xp.push({ label: `Eliminierungen ×${p.stats.kills}`, amount: p.stats.kills * 150 });
    if (p.stats.chests) xp.push({ label: `Truhen ×${p.stats.chests}`, amount: p.stats.chests * 30 });
    if (p.stats.damage) xp.push({ label: 'Verursachter Schaden', amount: Math.round(p.stats.damage / 5) });
    if (placement <= 10 && this.totalTeams > 10) xp.push({ label: 'Top 10', amount: 300 });
    if (placement <= 5 && this.totalTeams > 5) xp.push({ label: 'Top 5', amount: 400 });
    if (victory) xp.push({ label: 'SIEG!', amount: 1500 });
    if (p.stats.revives) xp.push({ label: `Wiederbelebungen ×${p.stats.revives}`, amount: p.stats.revives * 100 });
    xp.push({ label: 'Teilnahme', amount: 150 });
    if (this.training) { xp.length = 0; xp.push({ label: 'Training (keine XP)', amount: 0 }); }
    const shards = this.training ? 0 : p.stats.kills * 10 + (victory ? 100 : placement <= 10 ? 30 : 10);
    this.result = {
      mode: this.mode, victory, placement, totalTeams: this.totalTeams, kills: p.stats.kills, damage: p.stats.damage, survival, chests: p.stats.chests,
      headshots: p.stats.headshots, distance: p.stats.distance, pois: p.stats.pois.size, revives: p.stats.revives, landedAt: p.stats.landedAt, xp, shards,
      killsByCategory: { ...p.stats.killsByCategory }, supplyDrops: p.stats.supplyDrops, heals: p.stats.heals, glide: p.stats.glideDistance, shieldUsed: p.stats.shieldUsed, emotes: p.stats.emotes,
    };
    bus.emit('match:end', { victory, placement });
  }

  dispose() {
    for (const b of this.brains.values()) b.dispose();
    this.world.weather.enabled = true;
    this.group.clear();
  }

  /** Bester sichtbarer Akteur für die Zuschauer-Kamera */
  spectateTarget(): Actor | null {
    const mate = this.actors.find((a) => a.alive && a.team === this.player.team && a !== this.player);
    if (mate) return mate;
    const k = this.actors.find((a) => a.id === this.spectateId && a.alive && !a.npc);
    if (k) return k;
    return this.actors.find((a) => a.alive && !a.npc) ?? null;
  }
}

export { Rarity };
