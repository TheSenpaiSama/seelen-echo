// Zentrale Spielklasse: Zustände (Titel, Menü, Laden, Runde, Ergebnis), Render-Schleife,
// Verknüpfung von Simulation, Kamera, Animation, Audio, HUD und Fortschritt.
import * as THREE from 'three';
import { Input } from '../core/input';
import { profile, type Settings } from '../core/profile';
import { bus } from '../core/events';
import { World } from '../world/world';
import { Effects } from '../render/effects';
import { LobbyScene } from '../render/lobby';
import { CameraRig } from './camera';
import { PlayerController } from './controller';
import { Match } from '../match/match';
import { modeById, type ModeId } from '../data/modes';
import { getWeapon } from '../data/weapons';
import { CONSUMABLE_BY_ID } from '../data/items';
import { cosmetic, type EmoteCosmetic } from '../data/cosmetics';
import { buildWeaponModel, buildItemModel } from '../render/weaponModels';
import type { Actor } from '../entities/actor';
import type { HoldType } from '../render/animator';
import { audio } from '../audio/audio';
import { Hud, type Prompt } from '../ui/hud';
import { InventoryUI, BigMapUI, PauseUI } from '../ui/overlays';
import { MainMenu } from '../ui/menu';
import { showResults, type Progression } from '../ui/results';
import { renderMapBase } from '../ui/mapRender';
import { TouchControls } from '../ui/touch';
import { applyUiScale, uiView } from '../ui/scale';
import { h } from '../ui/dom';
import { lootLabel, lootRarity, type Pickup, type Chest } from '../entities/loot';
import { dampAngle, wrapAngle, clamp } from '../core/math';
import { SEA_LEVEL } from '../world/mapdata';
import type { QuestDef, QuestStat } from '../data/progression';
import type { Difficulty } from '../ai/bot';

type State = 'title' | 'menu' | 'loading' | 'match' | 'results';

const TIPS = [
  'Rutschen: Beim Sprinten C drücken – bergab wirst du sogar schneller.',
  'Bots sehen dich nur mit freier Sichtlinie. Ein Nebeltopf macht dich unsichtbar.',
  'Mythische Waffen wie die Echo-Lanze sind extrem selten – Versorgungslieferungen erhöhen die Chance.',
  'Leertaste an einer Kante: Du ziehst dich hoch oder springst über niedrige Zäune.',
  'Schilde schützen vor Waffenschaden – der Schleier schadet jedoch direkt deinen Lebenspunkten.',
  'Der goldene Ort auf der Karte ist das Goldrausch-Ereignis: mehr seltene Truhen.',
  'Truhen funkeln und summen. Folge dem Klang!',
  'Schulter wechseln mit V – hilfreich beim Spähen um Ecken.',
  'Bei Regen und Nebel hören und sehen Bots schlechter.',
];

export class Game {
  readonly renderer: THREE.WebGLRenderer;
  readonly input: Input;
  readonly ui: HTMLElement;
  state: State = 'title';
  world: World | null = null;
  fx: Effects | null = null;
  match: Match | null = null;
  readonly scene = new THREE.Scene();
  readonly rig: CameraRig;
  private controller: PlayerController;
  private lobby: LobbyScene;
  private menu!: MainMenu;
  private hud!: Hud;
  private inv!: InventoryUI;
  private bigmap!: BigMapUI;
  private pauseUI!: PauseUI;
  private mapBase: HTMLCanvasElement | null = null;
  private clock = new THREE.Timer();
  private time = 0;
  private fpsAcc = 0; private fpsFrames = 0; private fps = 60;
  private paused = false;
  private holdT = 0;
  private holdTarget: Chest | null = null;
  private bodyYaw = new Map<number, number>();
  private victoryT = -1;
  private clickOverlay: HTMLElement | null = null;
  private dragging = false;
  private settingsOverlay: HTMLElement | null = null;
  private unsub: (() => void)[] = [];
  private emoteAnims: import('../data/cosmetics').EmoteAnim[] = [];
  private loadingEl: HTMLElement | null = null;
  private prevPlayerAlive = true;
  private touch: TouchControls | null = null;
  readonly debug = { godMode: false, timeScale: 1 };

  constructor(canvas: HTMLCanvasElement, ui: HTMLElement) {
    this.ui = ui;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.input = new Input(canvas);
    this.rig = new CameraRig(innerWidth / innerHeight);
    this.controller = new PlayerController(this.input, this.rig);
    this.lobby = new LobbyScene(innerWidth / innerHeight);
    this.applySettings(profile.data.settings);
    addEventListener('resize', () => this.resize());
    this.resize();
    canvas.addEventListener('click', () => { if (this.state === 'match' && !this.anyOverlay()) this.input.requestLock(); });
    canvas.addEventListener('mousedown', (e) => { if (this.state === 'menu' && e.button === 0) this.dragging = true; });
    addEventListener('mouseup', () => (this.dragging = false));
    addEventListener('mousemove', (e) => { if (this.dragging && this.state === 'menu') this.lobby.drag(e.movementX); });
    document.addEventListener('pointerlockchange', () => this.onLockChange());
    applyUiScale(ui, this.input.touchMode);
    if (this.input.touchMode) {
      document.body.classList.add('touch-ui');
      this.touch = new TouchControls(ui, this.input);
      this.touch.onInventory = () => this.toggleInventory();
      this.touch.onMap = () => this.toggleMap();
      this.touch.onPause = () => this.openPause();
    }
    // App geht in den Hintergrund (Android): Runde pausieren
    (window as unknown as { __echofallPause: () => void }).__echofallPause = () => { if (this.state === 'match' && !this.paused && this.match?.phase !== 'ended') this.openPause(); };
    // Android-Zurück-Taste (aus der App-Hülle aufgerufen): true = verarbeitet
    (window as unknown as { __echofallBack: () => boolean }).__echofallBack = () => {
      if (this.state !== 'match') return false;
      if (this.settingsOverlay) { this.settingsOverlay.remove(); this.settingsOverlay = null; return true; }
      if (this.inv.open || this.bigmap.open) { this.inv.toggle(false); this.bigmap.toggle(false); this.touch?.setOverlay(false); this.input.requestLock(); return true; }
      if (this.pauseUI.open) this.pauseUI.onResume(); else this.openPause();
      return true;
    };
    addEventListener('keydown', (e) => this.onKey(e));
    this.showTitle();
    this.loop();
  }

  // =========================================================== Zustände
  private showTitle() {
    this.state = 'title';
    const el = h('div', { class: 'title-screen fade-in' },
      h('div', { class: 'logo' }, 'Echofall', h('small', null, 'Battle Royale')),
      h('div', { class: 'press' }, this.input.touchMode ? 'Tippen zum Starten' : 'Klicken zum Starten'),
      h('div', { class: 'legal' }, 'Ein eigenständiges Third-Person-Battle-Royale ohne Baumodus. Läuft offline gegen KI-Bots. Online-Multiplayer ist in Entwicklung.'));
    el.addEventListener('click', () => { audio.init(); this.applySettings(profile.data.settings); audio.uiConfirm(); el.remove(); this.showMenu(); });
    this.ui.append(el);
  }

  private showMenu() {
    this.state = 'menu';
    this.input.exitLock();
    if (!this.menu) {
      this.menu = new MainMenu(this.ui, this.lobby);
      this.menu.onPlay = (m) => this.startMatch(m);
      this.menu.onSettingsChanged = (s) => this.applySettings(s);
    } else { this.menu.setVisible(true); this.menu.show('play'); }
    audio.playMusic('menu');
    audio.stopAmbience();
  }

  private async startMatch(modeId: ModeId) {
    this.state = 'loading';
    this.menu.setVisible(false);
    audio.playMusic('none');
    const tip = h('div', { class: 'tip' }, TIPS[Math.floor(Math.random() * TIPS.length)]);
    const bar = h('i', { style: 'width:5%' });
    const status = h('div', { class: 'muted tiny' }, 'Insel wird erschaffen …');
    this.loadingEl = h('div', { class: 'loading fade-in' }, h('div', { class: 'spinner' }), h('div', { class: 'logo', style: 'font-size:64px' }, 'Echofall'), tip, h('div', { class: 'bar' }, bar), status);
    this.ui.append(this.loadingEl);
    const step = async (pct: number, text: string) => { bar.style.width = `${pct}%`; status.textContent = text; await new Promise((r) => setTimeout(r, 30)); };
    await step(10, 'Insel wird erschaffen …');
    const s = profile.data.settings;
    if (!this.world) {
      this.world = new World(this.scene, s.quality);
      await step(55, 'Karte wird gezeichnet …');
      this.mapBase = renderMapBase(this.world, 1024);
      this.fx = new Effects(this.world.col);
      this.scene.add(this.fx.group);
      for (const e of this.world.ctx.smokeEmitters) this.fx.emitters.push({ ...e, acc: 0 });
      this.buildHudOnce();
    } else {
      this.world.resetDynamic();
    }
    await step(70, 'Mitspieler betreten das Luftschiff …');
    const mode = modeById(modeId);
    const lo = profile.data.loadout;
    this.match = new Match(this.world, this.fx!, mode, { ...lo }, profile.data.name, s.botDifficulty as Difficulty, s.botCount, (Date.now() & 0xffff) + 1);
    this.scene.add(this.match.group);
    this.emoteAnims = lo.emotes.map((id) => cosmetic<EmoteCosmetic>(id).anim);
    this.world.weather.randomize(Date.now());
    this.world.sky.sun.castShadow = s.shadows && s.quality !== 'low';
    await step(90, 'Shader werden vorbereitet …');
    this.rig.yaw = this.match.player.input.yaw; this.rig.pitch = -0.15;
    this.renderer.compile(this.scene, this.rig.cam);
    await step(100, 'Bereit!');
    this.loadingEl.remove();
    this.loadingEl = null;
    this.state = 'match';
    this.paused = false;
    this.victoryT = -1;
    this.prevPlayerAlive = true;
    this.hud.show(true);
    this.hud.markers = [];
    this.bindEvents();
    audio.startAmbience();
    audio.playMusic('match');
    this.hud.showBanner(mode.battleRoyale ? 'Willkommen auf Aurelis' : 'Trainingsgelände', mode.battleRoyale ? `${mode.name} · ${this.match.actors.length} Teilnehmer · Wetter: ${this.weatherName()}` : 'Alle Waffen liegen bereit – unendlich Munition.', 4000);
    this.input.requestLock();
    this.showClickOverlay(!this.input.locked);
  }

  private weatherName() { const k = this.world!.weather.kind; return { clear: 'Sonnig', cloudy: 'Bewölkt', rain: 'Regen', heavyRain: 'Starkregen', fog: 'Nebel', storm: 'Gewitter' }[k]; }

  private buildHudOnce() {
    this.hud = new Hud(this.ui);
    this.hud.base = this.mapBase;
    this.hud.show(false);
    this.hud.onLeave = () => this.endMatchNow();
    this.hud.onSlotTap = (i) => this.touch?.tap(i === 0 ? 'KeyX' : `Digit${i}`);
    this.inv = new InventoryUI(this.ui);
    this.inv.onDrop = (slot) => {
      const p = this.match?.player; if (!p) return;
      const l = p.inv.dropSlot(slot);
      if (l) this.match!.loot.spawn(l, p.pos.x + Math.sin(p.yaw) * 1.2, p.pos.y, p.pos.z + Math.cos(p.yaw) * 1.2, new THREE.Vector3(Math.sin(p.yaw) * 2, 2.5, Math.cos(p.yaw) * 2));
      if (p.inv.selected === slot) p.inv.selected = -1;
      this.inv.render(p);
    };
    this.inv.onSelect = (slot) => { const p = this.match?.player; if (p) p.input.slot = slot; if (p) p.inv.selected = slot; };
    this.bigmap = new BigMapUI(this.ui);
    this.bigmap.base = this.mapBase;
    this.bigmap.onMark = (x, z) => { this.hud.markers = [{ x, z, color: '#7ef0ff', label: 'Wegpunkt' }]; };
    this.pauseUI = new PauseUI(this.ui);
    this.pauseUI.onResume = () => { this.pauseUI.toggle(false); this.paused = false; this.input.requestLock(); };
    this.pauseUI.onSettings = () => this.openSettingsOverlay();
    this.pauseUI.onLeave = () => { this.pauseUI.toggle(false); this.paused = false; this.endMatchNow(); };
  }

  private openSettingsOverlay() {
    if (this.settingsOverlay) return;
    const box = h('div', { class: 'panel', style: 'width:min(1200px,95vw);max-height:90vh;padding:10px 20px;position:relative' });
    const close = h('button', { class: 'btn small gold', style: 'position:absolute;right:20px;top:16px;z-index:2' }, h('span', null, 'Schließen'));
    box.append(close);
    this.menu.renderSettings(box);
    this.settingsOverlay = h('div', { class: 'modal-bg' }, box);
    close.addEventListener('click', () => { this.settingsOverlay?.remove(); this.settingsOverlay = null; });
    this.ui.append(this.settingsOverlay);
  }

  private endMatchNow() {
    const m = this.match;
    if (!m) return;
    if (m.phase !== 'ended') m.leave();
    this.showResultsScreen();
  }

  private showResultsScreen() {
    const m = this.match!;
    if (this.state === 'results') return;
    this.state = 'results';
    this.input.exitLock();
    this.hud.show(false);
    this.touch?.show(false);
    this.inv.toggle(false); this.bigmap.toggle(false);
    this.showClickOverlay(false);
    const prog = this.applyProgression();
    audio.jingle(!!m.result?.victory);
    audio.stopAmbience();
    showResults(this.ui, m.result!, prog, () => this.backToMenu());
  }

  private backToMenu() {
    for (const u of this.unsub) u();
    this.unsub = [];
    if (this.match) { this.scene.remove(this.match.group); this.match.dispose(); this.match = null; }
    this.showMenu();
  }

  private applyProgression(): Progression {
    const r = this.match!.result!;
    const p = profile.data;
    const st = p.stats;
    if (!r.mode.battleRoyale) return { levelsGained: 0, tiersGained: 0, unlocked: [], shards: 0, quests: [], achievements: [], totalXp: 0 };
    st.matches++; st.kills += r.kills; st.damage += r.damage; st.headshots += r.headshots; st.chests += r.chests; st.playSeconds += r.survival; st.distance += r.distance;
    st.pois += r.pois; st.revives += r.revives; st.bestKills = Math.max(st.bestKills, r.kills);
    if (r.victory) st.wins++; else st.deaths++;
    const top10 = r.placement <= 10 && r.totalTeams > 10;
    if (top10) st.top10++;
    const bm = st.byMode[r.mode.id] ?? { matches: 0, wins: 0, kills: 0 };
    bm.matches++; bm.kills += r.kills; if (r.victory) bm.wins++;
    st.byMode[r.mode.id] = bm;
    const q: QuestDef[] = [];
    const prog = (s: QuestStat, n: number) => q.push(...profile.progressQuests(s, n));
    prog('kills', r.kills); prog('headshots', r.headshots); prog('chests', r.chests); prog('damage', r.damage); prog('survive_seconds', r.survival);
    prog('top10', top10 ? 1 : 0); prog('wins', r.victory ? 1 : 0); prog('matches', 1); prog('distance', r.distance); prog('heals', r.heals); prog('shield_used', r.shieldUsed);
    prog('pois_visited', r.pois); prog('supply_drops', r.supplyDrops); prog('glide_distance', r.glide); prog('revives', r.revives); prog('emotes', r.emotes);
    for (const [cat, n] of Object.entries(r.killsByCategory)) {
      const key = `kills_${cat}` as QuestStat;
      if (['kills_ar', 'kills_smg', 'kills_shotgun', 'kills_sniper', 'kills_pistol', 'kills_explosive'].includes(key)) prog(key, n);
    }
    let xp = r.xp.reduce((a, b) => a + b.amount, 0);
    let shards = r.shards;
    const unlocked: string[] = [];
    for (const d of q) { xp += d.xp; shards += d.shards ?? 0; if (d.reward && !profile.owns(d.reward)) { profile.grant(d.reward); unlocked.push(d.reward); } }
    p.shards += shards;
    const res = profile.addXp(xp);
    const ach = profile.checkAchievements();
    profile.save();
    return { levelsGained: res.levelsGained, tiersGained: res.tiersGained, unlocked: [...unlocked, ...res.unlocked], shards: shards + res.shards, quests: q, achievements: ach, totalXp: xp };
  }

  // =========================================================== Ereignisse
  private bindEvents() {
    for (const u of this.unsub) u();
    this.unsub = [];
    const m = this.match!;
    const me = () => m.player;
    const project = (x: number, y: number, z: number) => { const v = new THREE.Vector3(x, y, z).project(this.rig.cam); return { x: (v.x * 0.5 + 0.5) * uiView.w, y: (-v.y * 0.5 + 0.5) * uiView.h, vis: v.z < 1 }; };
    this.unsub.push(
      bus.on('actor:damaged', (e) => {
        if (e.attackerId === me().id && e.victimId !== me().id) {
          this.hud.hit(e.headshot, false);
          audio.hitmarker(e.headshot, false, e.broke);
          if (profile.data.settings.damageNumbers) {
            const s = project(e.x, e.y + 0.3, e.z);
            if (s.vis) { this.hud.damageNumber(s, e.amount, e.headshot ? 'head' : e.shieldDamage > 0 ? 'shield' : 'hp'); if (e.broke) this.hud.damageNumber({ x: s.x, y: s.y - 30 }, 0, 'broke'); }
          }
        }
        if (e.victimId === me().id) {
          if (this.debug.godMode) { me().hp = 100; me().shield = 100; }
          const ang = Math.atan2(e.x - me().pos.x, e.z - me().pos.z);
          const rel = wrapAngle(ang - this.rig.yaw);
          if (e.attackerId >= 0) this.hud.damageFrom(-rel + Math.PI);
          audio.hurt();
          this.rig.shake(0.15, 0.2);
        }
      }),
      bus.on('actor:eliminated', (e) => {
        const victim = m.actors.find((a) => a.id === e.victimId);
        if (e.attackerId === me().id && e.victimId !== me().id) {
          this.hud.hit(e.headshot, true);
          audio.hitmarker(false, true, false);
          this.hud.toast(`Eliminiert: ${victim?.name ?? ''}${e.headshot ? ' (Kopfschuss)' : ''}`, 'reward');
        }
        if (e.victimId === me().id && !m.training) {
          const killer = m.actors.find((a) => a.id === e.attackerId);
          this.hud.showBanner('Ausgeschieden', killer ? `von ${killer.name}` : e.weaponId === 'storm' ? 'Der Schleier hat dich verschluckt' : '', 4000);
        }
        // Auflösungseffekt
        if (victim) setTimeout(() => { if (!victim.alive) for (let i = 0; i < 30; i++) this.fx!.spark(victim.pos.x, victim.pos.y + 0.3 + Math.random() * 1.2, victim.pos.z, (Math.random() - 0.5) * 2, Math.random() * 3, (Math.random() - 0.5) * 2, '#b37bff', 0.25, 1.2, -1, 1); }, 3200);
      }),
      bus.on('actor:downed', (e) => { if (e.victimId === me().id) this.hud.showBanner('Niedergeschlagen', 'Kriech zu deinem Team – es kann dich mit E wiederbeleben.', 3500); else if (e.attackerId === me().id) { this.hud.hit(false, true); this.hud.toast('Gegner niedergeschlagen!', 'reward'); } }),
      bus.on('actor:revived', (e) => { if (e.actorId === me().id) this.hud.toast('Du wurdest wiederbelebt!', 'reward'); }),
      bus.on('weapon:fired', (e) => {
        if (e.weaponId === 'melee') { audio.impact(e, 'wood'); return; }
        const own = e.actorId === me().id;
        audio.gunshot(e.weaponId, e, own);
        if (own) { const d = getWeapon(e.weaponId); this.rig.shake(d.category === 'shotgun' || d.category === 'sniper' || d.category === 'explosive' ? 0.06 : 0.02, 0.1); }
      }),
      bus.on('weapon:reload', (e) => { const a = m.actors.find((x) => x.id === e.actorId); if (!a) return; const def = getWeapon(e.weaponId); audio.mechanical(def.reloadPerShell ? 'pump' : 'reload', a === me() ? null : a.pos, def.reloadPerShell ? 1.3 : 1); }),
      bus.on('weapon:empty', (e) => { if (e.actorId === me().id) audio.mechanical('empty', null); }),
      bus.on('footstep', (e) => audio.footstep(e, e.surface, e.loud, e.actorId === me().id)),
      bus.on('chest:opened', (e) => audio.chest(e, e.kind)),
      bus.on('item:pickup', (e) => {
        if (e.actorId !== me().id) return;
        audio.pickup(e.rarity);
        if (e.rarity >= 3) this.hud.toast(`${['', '', '', 'Episch', 'Legendär', 'MYTHISCH'][e.rarity]}er Fund!`, 'reward');
        if (this.inv.open) this.inv.render(me());
      }),
      bus.on('item:used', (e) => { if (e.actorId === me().id) { const c = CONSUMABLE_BY_ID.get(e.itemId); audio.heal(c?.shield ? 'shield' : 'heal'); } }),
      bus.on('explosion', (e) => { audio.explosion(e, e.radius / 6); const d = Math.hypot(e.x - this.rig.cam.position.x, e.z - this.rig.cam.position.z); if (d < 60) this.rig.shake(Math.min(0.6, 8 / (d + 4)) * (e.radius / 5), 0.5); }),
      bus.on('storm:phase', (e) => { this.hud.showBanner(e.label, `Phase ${e.phase}`, 2600); audio.whoosh(0.4); }),
      bus.on('poi:enter', (e) => this.hud.showBanner(e.poi, '', 1800)),
      bus.on('thunder', (e) => audio.thunder(e.delay, e.intensity)),
      bus.on('match:landed', (e) => { if (e.actorId === me().id) { const poi = e.poi ? m.world.hf.poiAt(me().pos.x, me().pos.z)?.name : null; this.hud.toast(poi ? `Gelandet: ${poi}` : 'Gelandet', 'info'); } }),
      bus.on('ui:toast', (e) => this.hud.toast(e.text, e.kind)),
      bus.on('weather:change', (e) => { if (this.state === 'match' && m.time > 5) this.hud.toast(`Wetter: ${({ clear: 'Sonnig', cloudy: 'Bewölkt', rain: 'Regen', heavyRain: 'Starkregen', fog: 'Nebel', storm: 'Gewitter' } as Record<string, string>)[e.kind]}`, 'info'); }),
      bus.on('match:end', (e) => {
        if (e.victory) { this.victoryT = 0; this.hud.showBanner('SIEG!', 'Du bist die letzte Stimme im Schleier.', 6000); audio.jingle(true); }
      }),
    );
  }

  // =========================================================== Eingabe
  private anyOverlay() { return this.inv?.open || this.bigmap?.open || this.pauseUI?.open || !!this.settingsOverlay; }

  private onKey(e: KeyboardEvent) {
    if (this.state === 'menu' && e.code === 'KeyB') this.menu.playEmote();
    if (this.state !== 'match' || !this.match) return;
    if (e.code === 'Tab') {
      e.preventDefault();
      this.toggleInventory();
    } else if (e.code === 'KeyM') {
      this.toggleMap();
    } else if (e.code === 'Escape') {
      if (this.settingsOverlay) { this.settingsOverlay.remove(); this.settingsOverlay = null; return; }
      if (this.inv.open || this.bigmap.open) { this.inv.toggle(false); this.bigmap.toggle(false); this.input.requestLock(); return; }
    } else if (e.code === 'KeyZ' && this.input.locked) {
      const p = this.match.player;
      const o = this.rig.aimOrigin, d = this.rig.aimDir;
      const hit = this.world!.col.raycast(o.x, o.y, o.z, d.x, d.y, d.z, 800);
      if (hit) { this.hud.markers = [{ x: hit.x, z: hit.z, color: '#7ef0ff' }]; audio.uiConfirm(); }
      void p;
    }
  }

  toggleInventory() {
    if (this.state !== 'match' || !this.match || this.pauseUI.open) return;
    this.bigmap.toggle(false);
    this.inv.toggle();
    if (this.inv.open) { this.inv.render(this.match.player); this.input.exitLock(); } else this.input.requestLock();
    this.touch?.setOverlay(this.inv.open);
  }
  toggleMap() {
    if (this.state !== 'match' || !this.match || this.pauseUI.open) return;
    this.inv.toggle(false);
    this.bigmap.toggle();
    if (this.bigmap.open) this.input.exitLock(); else this.input.requestLock();
    this.touch?.setOverlay(this.bigmap.open);
  }
  openPause() {
    if (this.state !== 'match') return;
    this.inv.toggle(false); this.bigmap.toggle(false); this.touch?.setOverlay(false);
    this.paused = true;
    this.pauseUI.toggle(true);
    this.input.exitLock();
  }

  private onLockChange() {
    if (this.state !== 'match') return;
    if (!this.input.locked && !this.inv.open && !this.bigmap.open && !this.settingsOverlay && this.match?.phase !== 'ended' && this.victoryT < 0) {
      if (this.match && this.match.player.alive) { this.paused = true; this.pauseUI.toggle(true); }
      else this.showClickOverlay(true);
    } else if (this.input.locked) {
      this.pauseUI.toggle(false); this.paused = false; this.showClickOverlay(false);
    }
  }

  private showClickOverlay(v: boolean) {
    if (this.input.touchMode) v = false;
    if (v && !this.clickOverlay) {
      this.clickOverlay = h('div', { class: 'panel click-to-play' }, h('div', { class: 'display', style: 'font-size:22px' }, 'Klicken zum Spielen'), h('div', { class: 'tiny muted' }, 'Die Maus wird für die Kamera eingefangen. ESC gibt sie frei.'));
      this.clickOverlay.addEventListener('click', () => this.input.requestLock());
      this.ui.append(this.clickOverlay);
    } else if (!v && this.clickOverlay) { this.clickOverlay.remove(); this.clickOverlay = null; }
  }

  // =========================================================== Einstellungen
  applySettings(s: Settings) {
    this.baseScale = Math.min(devicePixelRatio, 2) * s.renderScale;
    this.renderer.setPixelRatio(this.baseScale * this.dynScale);
    this.renderer.shadowMap.enabled = s.shadows && s.quality !== 'low';
    this.rig.baseFov = s.fov;
    this.rig.shakeScale = s.cameraShake;
    this.rig.cam.far = s.viewDistance + 3000;
    this.rig.cam.updateProjectionMatrix();
    audio.volumes = { master: s.masterVolume, music: s.musicVolume, sfx: s.sfxVolume };
    audio.applyVolumes();
    if (this.world) this.world.sky.sun.castShadow = s.shadows && s.quality !== 'low';
    this.resize();
  }

  private resize() {
    const w = innerWidth, hgt = innerHeight;
    this.renderer.setSize(w, hgt, false);
    this.rig.resize(w / hgt);
    this.lobby.resize(w / hgt);
    this.fx?.setViewportHeight(hgt * this.renderer.getPixelRatio(), this.rig.cam.fov);
  }

  // =========================================================== Dynamische Auflösung
  private baseScale = 1;
  private dynScale = 1;
  private dynCooldown = 0;
  /** Hält die Bildrate: bei Ruckeln wird die Renderauflösung stufenweise gesenkt, bei Reserven wieder angehoben. */
  private adaptResolution() {
    if (this.state !== 'match' || document.hidden) return;
    if (--this.dynCooldown > 0) return;
    let next = this.dynScale;
    if (this.fps < 40) next = Math.max(0.6, this.dynScale - 0.1);
    else if (this.fps > 57) next = Math.min(1, this.dynScale + 0.05);
    if (Math.abs(next - this.dynScale) > 1e-3) {
      this.dynScale = next;
      this.renderer.setPixelRatio(this.baseScale * this.dynScale);
      this.resize();
      this.dynCooldown = 3; // 1,5 s warten, bis die Wirkung messbar ist
    }
  }

  // =========================================================== Schleife
  private loop = () => {
    requestAnimationFrame(this.loop);
    this.clock.update(); const raw = Math.min(this.clock.getDelta(), 0.1);
    this.fpsAcc += raw; this.fpsFrames++;
    if (this.fpsAcc > 0.5) { this.fps = this.fpsFrames / this.fpsAcc; this.fpsAcc = 0; this.fpsFrames = 0; this.adaptResolution(); }
    const dt = raw * this.debug.timeScale;
    this.time += dt;
    if (this.state === 'menu' || this.state === 'title' || (this.state === 'loading' && !this.world)) {
      this.lobby.update(raw);
      this.renderer.render(this.lobby.scene, this.lobby.camera);
    } else if ((this.state === 'match' || this.state === 'results' || this.state === 'loading') && this.match) {
      this.frame(dt);
    }
    this.input.endFrame();
  };

  /** Ein Simulations- und Render-Schritt der Runde. */
  frame(dt: number, render = true) {
    const m = this.match!;
    const p = m.player;
    const s = profile.data.settings;
    const blocked = this.paused || this.anyOverlay() || !this.input.locked || this.state !== 'match' || this.victoryT >= 0;
    if (!this.paused) {
      this.controller.apply(p, s, this.emoteAnims, dt, blocked || !p.alive);
      if (this.inv.open || this.bigmap.open) {
        // Bewegung bleibt bei offener Karte/Inventar möglich (nur Tastatur)
        const i = this.input;
        p.input.moveZ = (i.isDown('KeyW') ? 1 : 0) - (i.isDown('KeyS') ? 1 : 0);
        p.input.moveX = (i.isDown('KeyD') ? 1 : 0) - (i.isDown('KeyA') ? 1 : 0);
        p.input.sprint = i.isDown('ShiftLeft');
      }
      // Zielpunkt aus der Kamera
      const aim = this.computeAim();
      this.handleInteractions(p, dt);
      const steps = Math.min(4, Math.max(1, Math.ceil(dt / 0.02)));
      for (let k = 0; k < steps; k++) {
        m.update(dt / steps, aim);
        if (k === 0) { p.input.jump = false; p.input.firePressed = false; p.input.crouchPressed = false; p.input.interact = false; p.input.reload = false; p.input.drop = false; p.input.slot = null; p.input.emote = null; p.input.deployGlider = false; }
      }
      // Rückstoß des Spielers auf die Kamera
      if (p.w.recoilPitch || p.w.recoilYaw) { this.rig.addRecoil(p.w.recoilPitch, p.w.recoilYaw); p.w.recoilPitch = 0; p.w.recoilYaw = 0; }
      if (this.debug.godMode && p.alive) { p.hp = Math.max(p.hp, 50); }
    }
    // Kamera
    const spectating = !p.alive && !m.training ? m.spectateTarget() : null;
    const curItem = p.inv.current;
    const def = curItem?.kind === 'weapon' ? getWeapon(curItem.id) : null;
    const ads = p.input.ads && !!def && p.canAct && p.w.reloadT < 0;
    const scope = ads && !!def?.scope;
    if (this.victoryT >= 0) {
      this.victoryT += dt;
      // Jubeln, sobald der Spieler sicher am Boden steht
      if (p.alive && p.grounded && (p.mode === 'ground' || (p.mode === 'emote' && p.emote?.anim !== 'cheer'))) { p.mode = 'emote'; p.emote = { anim: 'cheer', t: 0 }; }
      this.rig.orbitAround(p.pos.clone().setY(p.pos.y + 0.7), 3.6, 0.8, dt, 0.35);
      if (this.victoryT > 6.5) { this.victoryT = -1; this.showResultsScreen(); }
    } else if (p.mode === 'bus') {
      this.rig.yaw += 0;
      const target = m.bus.pos.clone();
      const cp = Math.cos(this.rig.pitch), back = new THREE.Vector3(-Math.sin(this.rig.yaw) * cp, -Math.sin(this.rig.pitch), -Math.cos(this.rig.yaw) * cp);
      this.rig.cam.position.copy(target).addScaledVector(back, 38).add(new THREE.Vector3(0, 8, 0));
      this.rig.cam.lookAt(target);
      this.rig.aimOrigin.copy(this.rig.cam.position); this.rig.aimDir.copy(back).negate();
    } else if (spectating) {
      this.rig.follow(spectating, this.world!.col, dt);
    } else if (!p.alive && !m.training) {
      this.rig.orbitAround(p.pos, 6, 3, dt, 0.2, 0.5);
    } else {
      this.rig.update(p, this.world!.col, dt, { ads, adsFov: def?.adsFov ?? 70, scope, sprint: p.sprinting && !ads });
    }
    // Spieler im Zielfernrohr unsichtbar machen
    p.model.root.visible = p.model.root.visible && !(scope && this.rig.cam.position.distanceTo(p.pos) < 1.5);
    // Animation & Modelle
    this.updateActorsVisual(m, dt);
    const camPos = this.rig.cam.position;
    this.world!.update(dt, this.time, camPos, s.viewDistance);
    this.fx!.update(dt, camPos);
    m.loot.update(dt, this.time, camPos);
    if (!m.training) {
      const outside = (spectating ?? p).alive ? m.storm.distOutside((spectating ?? p).pos.x, (spectating ?? p).pos.z) : -100;
      this.world!.weather.stormOverride = clamp((m.storm.phase - 2) / 5, 0, 0.6);
      // Audio-Umgebung
      const coast = clamp(1 - Math.min(...[0, 1, 2, 3, 4, 5, 6, 7].map((k) => { const a = (k / 8) * Math.PI * 2; for (let d = 0; d < 120; d += 20) if (this.world!.hf.heightAt(camPos.x + Math.cos(a) * d, camPos.z + Math.sin(a) * d) < SEA_LEVEL) return d / 120; return 1; })), 0, 1);
      const chest = m.loot.nearestChest(p.pos.x, p.pos.y, p.pos.z, 14);
      audio.muffled = outside > 0 ? 0.6 : 0;
      audio.updateAmbience({
        wind: this.world!.weather.windAmount + (p.mode === 'freefall' ? 2 : p.mode === 'glide' ? 1 : 0), rain: this.world!.weather.rainAmount, coast,
        storm: clamp(1 - Math.abs(outside) / 60, 0, 1) * (outside > 0 ? 1 : 0.6), chest: chest ? clamp(1 - chest.pos.distanceTo(p.pos) / 14, 0, 1) : 0,
        birds: this.world!.weather.kind === 'clear' || this.world!.weather.kind === 'cloudy',
      });
    }
    audio.setListener(camPos, this.rig.yaw);
    // Touch-Steuerung
    if (this.touch) {
      const show = this.state === 'match' && !this.paused && this.victoryT < 0 && p.alive && !this.settingsOverlay;
      if (show !== !this.touch.el.classList.contains('hidden')) this.touch.show(show);
      if (show) {
        this.touch.setInteract(this.currentPrompt ? this.currentPrompt.text : null);
        this.touch.setJumpLabel(p.mode === 'bus' ? 'Absprung' : p.mode === 'freefall' ? 'Gleiter' : 'Sprung');
      }
    }
    // HUD
    if (this.state === 'match') {
      const prompt = this.currentPrompt;
      this.hud.update(dt, m, p, this.rig.cam, {
        prompt, holdProgress: this.holdProgress, holdLabel: this.holdLabel, ads, scope, fps: this.fps, showFps: s.showFps, spectating, yaw: spectating ? spectating.yaw : this.rig.yaw,
        focusPickup: this.focusPickup ? { pos: this.focusPickup.pos, item: this.focusPickup.item } : null,
      });
      if (this.bigmap.open) this.bigmap.render(m, this.hud.markers, this.rig.yaw);
      if (this.inv.open && Math.floor(this.time * 4) !== Math.floor((this.time - dt) * 4)) this.inv.render(p);
    }
    // Ende der Runde
    if (p.alive !== this.prevPlayerAlive) { this.prevPlayerAlive = p.alive; if (!p.alive && m.training) setTimeout(() => this.respawnTrainingPlayer(), 1500); }
    if (m.phase === 'ended' && this.state === 'match' && this.victoryT < 0 && !m.result?.victory) setTimeout(() => { if (this.state === 'match') this.showResultsScreen(); }, 1500);
    if (m.phase === 'ended' && this.state === 'match' && m.result?.victory && this.victoryT < 0) this.victoryT = 0;
    if (render) this.renderer.render(this.scene, this.rig.cam);
  }

  private respawnTrainingPlayer() {
    const m = this.match; if (!m || !m.training) return;
    const p = m.player;
    p.alive = true; p.hp = 100; p.shield = 100; p.mode = 'ground'; p.deadT = 0; p.model.root.visible = true; p.model.bones.body.rotation.set(0, 0, 0);
    p.pos.set(540, 0, -63); p.pos.y = this.world!.col.groundAt(p.pos.x, p.pos.z, 200).y;
  }

  private computeAim(): THREE.Vector3 {
    const m = this.match!, p = m.player;
    const o = this.rig.aimOrigin, d = this.rig.aimDir;
    // Kamera steht hinter dem Spieler: Treffer vor dem Spieler ignorieren
    const startT = Math.max(0, new THREE.Vector3().subVectors(p.pos, o).dot(d) - 0.5);
    const so = o.clone().addScaledVector(d, startT);
    const r = m.combat.trace(so, d, 900, p);
    return r.point;
  }

  // =========================================================== Interaktion (Spieler)
  private currentPrompt: Prompt | null = null;
  private holdProgress = 0;
  private holdLabel = '';
  private focusPickup: Pickup | null = null;

  private handleInteractions(p: Actor, dt: number) {
    const m = this.match!;
    this.currentPrompt = null;
    this.holdProgress = 0;
    this.focusPickup = null;
    if (!p.alive || !p.canAct) { this.holdT = 0; return; }
    const inp = p.input;
    // Automatisches Aufheben
    if (profile.data.settings.autoPickup) {
      for (const pk of m.loot.pickupsWithin(p.pos.x, p.pos.z, 1.4)) {
        if (Math.abs(pk.pos.y - p.pos.y) > 1.5) continue;
        if (pk.item.type === 'ammo') m.loot.take(p, pk, false);
        else if (pk.item.type !== 'weapon') {
          const it = pk.item;
          if (p.inv.slots.some((s) => s && s.kind === it.type && s.id === it.id && s.count < 99)) m.loot.take(p, pk, false);
        }
      }
    }
    // Fokus: Gegenstand in Blickrichtung
    let best: Pickup | null = null, bs = -Infinity;
    for (const pk of m.loot.pickupsWithin(p.pos.x, p.pos.z, 2.6)) {
      if (Math.abs(pk.pos.y - p.pos.y) > 1.8) continue;
      const dx = pk.pos.x - p.pos.x, dz = pk.pos.z - p.pos.z;
      const d = Math.hypot(dx, dz);
      const dot = (dx * Math.sin(this.rig.yaw) + dz * Math.cos(this.rig.yaw)) / (d + 0.01);
      const sc = dot * 2 - d;
      if (sc > bs) { bs = sc; best = pk; }
    }
    const chest = m.loot.nearestChest(p.pos.x, p.pos.y, p.pos.z, 2.3);
    const mate = m.actors.find((o) => o !== p && o.alive && o.downed && o.team === p.team && o.pos.distanceTo(p.pos) < 2.4);
    if (mate) {
      this.currentPrompt = { key: 'E', text: `${mate.name} wiederbeleben`, sub: 'Halten' };
      if (p.reviveT > 0) { this.holdProgress = p.reviveT / 4; this.holdLabel = 'Wiederbeleben …'; }
      return;
    }
    if (chest && (!best || chest.pos.distanceTo(p.pos) < best.pos.distanceTo(p.pos) + 0.3)) {
      this.currentPrompt = { key: 'E', text: chest.kind === 'ammoBox' ? 'Munitionskiste öffnen' : chest.kind === 'supply' ? 'Versorgungslieferung öffnen' : chest.kind === 'rareChest' ? 'Seltene Truhe öffnen' : 'Truhe öffnen', sub: 'Halten' };
      if (inp.interactHeld) {
        if (this.holdTarget !== chest) { this.holdTarget = chest; this.holdT = 0; }
        this.holdT += dt;
        this.holdProgress = this.holdT / 0.5; this.holdLabel = 'Öffnen …';
        if (this.holdT >= 0.5) { m.loot.openChest(chest, p); this.holdT = 0; this.holdTarget = null; }
      } else { this.holdT = 0; this.holdTarget = null; }
      return;
    }
    this.holdT = 0;
    if (best) {
      this.focusPickup = best;
      const full = best.item.type !== 'ammo' && p.inv.isFull();
      this.currentPrompt = { key: 'E', text: lootLabel(best.item), sub: full ? 'Tauschen mit ausgewähltem Slot' : 'Aufheben', rarity: lootRarity(best.item) };
      if (inp.interact) m.loot.take(p, best, true);
      return;
    }
    const door = this.world!.doorNear(p.pos.x, p.pos.y, p.pos.z, 2.0);
    if (door) {
      this.currentPrompt = { key: 'E', text: door.open ? 'Tür schließen' : 'Tür öffnen' };
      if (inp.interact) this.world!.toggleDoor(door, undefined, p.pos.x, p.pos.z);
    }
  }

  // =========================================================== Darstellung der Akteure
  private updateActorsVisual(m: Match, dt: number) {
    const cam = this.rig.cam.position;
    for (const a of m.actors) {
      const root = a.model.root;
      if (!root.visible) continue;
      root.position.copy(a.pos);
      const dist = cam.distanceTo(a.pos);
      const far = dist > 140;
      a.model.setLod(far);
      a.model.setDetail(a.isPlayer || dist < 22 ? 0 : 1);
      if (!far) a.model.jelly.update(dt, a.vel, a.yaw, a.grounded, Math.hypot(a.vel.x, a.vel.z));
      if (far) { root.rotation.y = a.yaw; continue; }
      // Körperausrichtung: zur Kamera beim Zielen/Schießen, sonst in Laufrichtung
      const cur = a.inv.current;
      const holdingGun = cur?.kind === 'weapon';
      const speed = Math.hypot(a.vel.x, a.vel.z);
      const aiming = a.input.ads || m.time - a.lastShotT < 1.5 || (a.isPlayer && holdingGun) || a.use !== null;
      const targetYaw = a.mode === 'climb' ? a.moveYaw : aiming || speed < 0.5 || a.mode !== 'ground' ? a.yaw : a.moveYaw;
      const by = dampAngle(this.bodyYaw.get(a.id) ?? a.yaw, targetYaw, a.mode === 'freefall' || a.mode === 'glide' ? 4 : 12, dt);
      this.bodyYaw.set(a.id, by);
      // Waffenmodell synchronisieren
      const key = cur?.kind === 'weapon' ? `${cur.id}:${cur.rarity}` : '';
      if (key !== a.weaponModelKey) {
        a.weaponModelKey = key;
        a.animator.setWeapon(cur?.kind === 'weapon' ? buildWeaponModel(getWeapon(cur.id), cur.rarity, a.cosmetics.wrap) : null);
      }
      // Gegenstand in der Hand
      const handId = cur && cur.kind !== 'weapon' ? cur.id : '';
      if (handId !== a.handItemId) {
        if (a.handItem) a.model.handItemR.remove(a.handItem);
        a.handItem = handId ? buildItemModel(handId) : null;
        if (a.handItem) { a.handItem.scale.setScalar(1.6); a.model.handItemR.add(a.handItem); }
        a.handItemId = handId;
      }
      const inAir = a.mode === 'freefall' || a.mode === 'glide' || a.mode === 'bus';
      a.toolModel.visible = !cur && !inAir && a.mode !== 'downed' && a.alive && a.mode !== 'emote' && a.mode !== 'swim' && a.mode !== 'climb';
      if (a.handItem) a.handItem.visible = !inAir && a.mode !== 'emote';
      let hold: HoldType = 'none';
      if (a.downed || inAir || !a.alive || a.mode === 'swim' || a.mode === 'climb' || a.mode === 'emote') hold = 'none';
      else if (!cur) hold = 'melee';
      else if (cur.kind === 'weapon') hold = a.animator.weapon?.hold ?? 'rifle';
      else if (cur.kind === 'consumable') hold = 'item';
      else hold = 'throw';
      const ai = a.anim;
      ai.mode = a.mode; ai.speed = speed; ai.moveYaw = Math.atan2(a.vel.x, a.vel.z); ai.aimYaw = by; ai.aimPitch = a.pitch;
      ai.crouch = a.crouch; ai.sprint = a.sprinting; ai.grounded = a.grounded; ai.vy = a.vel.y; ai.hold = hold; ai.ads = a.input.ads && holdingGun;
      const def = cur?.kind === 'weapon' ? getWeapon(cur.id) : null;
      ai.reloadT = a.w.reloadT; ai.reloadKind = def?.reloadPerShell ? 'shell' : def?.id === 'pi_mond' || def?.id === 'ex_pocher' ? 'cylinder' : 'mag';
      ai.cycleT = a.w.cycleT; ai.kick = a.w.kick; ai.equipT = a.w.equipT; ai.chargeT = a.w.chargeT;
      ai.useT = a.use ? a.use.t / a.use.def.useTime : -1; ai.throwT = a.throwing ? a.throwing.t : -1; ai.meleeT = a.meleeT;
      ai.emote = a.emote?.anim ?? null; ai.emoteT = a.emote?.t ?? 0; ai.deadT = a.deadT; ai.lowered = a.sprinting && !a.input.fire;
      a.animator.update(dt, ai);
    }
  }

  // =========================================================== Debug / Tests
  /** Simuliert Sekunden ohne Rendering (für automatisierte Tests). */
  simulate(seconds: number, step = 1 / 30) {
    const m = this.match;
    if (!m) return;
    const n = Math.ceil(seconds / step);
    for (let i = 0; i < n && m.phase !== 'ended'; i++) {
      m.update(step, null);
      m.loot.update(step, this.time + i * step, m.player.pos);
    }
  }
}

