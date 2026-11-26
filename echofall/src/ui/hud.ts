// HUD während der Runde: Vitalwerte, Hotbar, Munition, Minimap, Kompass, Sturm, Killfeed, Team,
// Fadenkreuz, Treffermarker, Schadenszahlen, Interaktionshinweise, Fortschrittsringe, Overlays.
import * as THREE from 'three';
import { h, clear, svgIcon, ICONS } from './dom';
import type { Match } from '../match/match';
import type { Actor } from '../entities/actor';
import { getWeapon, getWeaponStats } from '../data/weapons';
import { CONSUMABLE_BY_ID } from '../data/items';
import { itemRarity } from '../entities/inventory';
import { weaponThumb, itemThumb } from './thumbs';
import { drawMap, type MapMarker } from './mapRender';
import { formatTime, clamp } from '../core/math';
import { POIS } from '../world/mapdata';
import { lootLabel, lootRarity } from '../entities/loot';
import { uiView } from './scale';

export interface Prompt { key: string; text: string; sub?: string; rarity?: number; hold?: number }

export class Hud {
  readonly el: HTMLDivElement;
  private hpFill!: HTMLElement; private hpLag!: HTMLElement; private hpNum!: HTMLElement; private hpBar!: HTMLElement;
  private shFill!: HTMLElement; private shLag!: HTMLElement; private shNum!: HTMLElement;
  private hotbar!: HTMLElement; private ammo!: HTMLElement;
  private mmCanvas!: HTMLCanvasElement; private mmCtx!: CanvasRenderingContext2D;
  private alive!: HTMLElement; private kills!: HTMLElement; private teams!: HTMLElement;
  private stormLabel!: HTMLElement; private stormTimer!: HTMLElement; private stormBar!: HTMLElement;
  private compassStrip!: HTMLElement;
  private killfeed!: HTMLElement;
  private teamList!: HTMLElement;
  private crosshair!: HTMLElement; private xhParts!: Record<string, HTMLElement>;
  private hitmarker!: HTMLElement;
  private dmgLayer!: HTMLElement;
  private promptEl!: HTMLElement;
  private ring!: SVGSVGElement; private ringFg!: SVGCircleElement; private ringLabel!: HTMLElement;
  private toasts!: HTMLElement;
  private banner!: HTMLElement;
  private dirLayer!: HTMLElement;
  private stormVig!: HTMLElement; private hurtVig!: HTMLElement;
  private scope!: HTMLElement;
  private busHint!: HTMLElement;
  private spectate!: HTMLElement;
  private fps!: HTMLElement;
  private markerLayer!: HTMLElement;
  private lootLabelEl!: HTMLElement;
  private hotbarKey = '';
  private feedKey = '';
  private teamKey = '';
  private lastHp = 100; private lastSh = 0;
  private hitT = 0;
  base: HTMLCanvasElement | null = null;
  markers: MapMarker[] = [];
  onLeave: () => void = () => {};
  /** Touch: Hotbar-Slot angetippt (0 = Werkzeug, 1–5 = Slots) */
  onSlotTap: (i: number) => void = () => {};

  constructor(root: HTMLElement) {
    this.el = h('div', { class: 'hud' });
    root.append(this.el);
    this.build();
  }

  private build() {
    const el = this.el;
    this.stormVig = h('div', { class: 'storm-vignette' });
    this.hurtVig = h('div', { class: 'hurt-vignette' });
    this.scope = h('div', { class: 'scope' }, h('div', { class: 'dot' }));
    this.markerLayer = h('div', { class: 'pass', style: 'position:absolute;inset:0' });
    this.dmgLayer = h('div', { class: 'pass', style: 'position:absolute;inset:0' });
    el.append(this.stormVig, this.hurtVig, this.scope, this.markerLayer, this.dmgLayer);
    // Fadenkreuz
    this.xhParts = { dot: h('i', { class: 'dot' }), l: h('i', { class: 'l' }), r: h('i', { class: 'r' }), t: h('i', { class: 't' }), b: h('i', { class: 'b' }), circle: h('i', { class: 'circle' }) };
    this.crosshair = h('div', { class: 'crosshair' }, ...Object.values(this.xhParts));
    this.hitmarker = h('div', { class: 'hitmarker' }, ...[45, 135, 225, 315].map((a) => h('i', { style: `transform: rotate(${a}deg) translateX(12px)` })));
    el.append(this.crosshair, this.hitmarker);
    this.dirLayer = h('div', { class: 'dmg-dir' });
    el.append(this.dirLayer);
    // Vitalwerte
    this.shFill = h('i', { class: 'fill' }); this.shLag = h('i', { class: 'lag' }); this.shNum = h('div', { class: 'num' }, '0');
    this.hpFill = h('i', { class: 'fill' }); this.hpLag = h('i', { class: 'lag' }); this.hpNum = h('div', { class: 'num' }, '100');
    this.hpBar = h('div', { class: 'vbar hp' }, this.hpLag, this.hpFill, h('div', { class: 'icn' }, '✚'), this.hpNum);
    el.append(h('div', { class: 'vitals' }, h('div', { class: 'vbar sh' }, this.shLag, this.shFill, h('div', { class: 'icn' }, '◆'), this.shNum), this.hpBar));
    this.hotbar = h('div', { class: 'hotbar' });
    this.hotbar.addEventListener('pointerdown', (e) => {
      const slot = (e.target as HTMLElement).closest('.hslot');
      if (!slot) return;
      e.preventDefault();
      this.onSlotTap([...this.hotbar.children].indexOf(slot));
    });
    this.ammo = h('div', { class: 'ammo-big' });
    el.append(this.hotbar, this.ammo);
    // Minimap
    this.mmCanvas = h('canvas', { width: '440', height: '440' });
    this.mmCtx = this.mmCanvas.getContext('2d')!;
    el.append(h('div', { class: 'minimap' }, this.mmCanvas));
    this.alive = h('span', null, '0'); this.kills = h('span', null, '0'); this.teams = h('span', null, '0');
    el.append(h('div', { class: 'mm-info' },
      h('div', { title: 'Verbleibend' }, svgIcon(ICONS.person), this.alive),
      h('div', { title: 'Eliminierungen' }, svgIcon(ICONS.skull), this.kills),
      h('div', { title: 'Teams' }, svgIcon(ICONS.users), this.teams)));
    this.stormLabel = h('span', null, ''); this.stormTimer = h('span', { class: 'timer' }, '0:00'); this.stormBar = h('i', { style: 'width:0%' });
    el.append(h('div', { class: 'storm-info' }, h('div', { class: 'st' }, this.stormLabel, this.stormTimer), h('div', { class: 'bar' }, this.stormBar)));
    this.compassStrip = h('div', { class: 'strip' });
    el.append(h('div', { class: 'compass' }, this.compassStrip, h('div', { class: 'center' })));
    this.killfeed = h('div', { class: 'killfeed' });
    this.teamList = h('div', { class: 'team-list' });
    this.promptEl = h('div', { class: 'prompt hidden' });
    this.ring = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.ring.setAttribute('class', 'progress-ring hidden');
    this.ring.setAttribute('viewBox', '0 0 64 64');
    this.ring.innerHTML = '<circle class="bg" cx="32" cy="32" r="26"></circle><circle class="fg" cx="32" cy="32" r="26" stroke-dasharray="163.4" stroke-dashoffset="163.4"></circle>';
    this.ringFg = this.ring.querySelector('.fg')!;
    this.ringLabel = h('div', { class: 'progress-label hidden' });
    this.toasts = h('div', { class: 'toasts' });
    this.banner = h('div', { class: 'banner hidden' });
    this.busHint = h('div', { class: 'bus-hint hidden' }, h('div', { class: 'big' }, h('kbd', null, 'LEERTASTE'), ' Abspringen'), h('div', { class: 'muted' }, 'Halte Ausschau nach dem goldenen Ort – dort wartet mehr Loot.'));
    this.spectate = h('div', { class: 'spectate hidden' });
    this.fps = h('div', { class: 'fps hidden' });
    this.lootLabelEl = h('div', { class: 'loot-label hidden' });
    el.append(this.killfeed, this.teamList, this.promptEl, this.ring, this.ringLabel, this.toasts, this.banner, this.busHint, this.spectate, this.fps, this.lootLabelEl);
  }

  show(v: boolean) { this.el.classList.toggle('hidden', !v); }

  // --------------------------------------------------------------- Ereignisse
  hit(head: boolean, kill: boolean) {
    this.hitmarker.className = `hitmarker ${head ? 'head' : ''} ${kill ? 'kill' : ''}`;
    this.hitmarker.style.opacity = '1';
    this.hitT = kill ? 0.35 : 0.15;
  }
  damageNumber(screen: { x: number; y: number }, amount: number, kind: 'hp' | 'shield' | 'head' | 'broke') {
    const d = h('div', { class: `dmgnum ${kind === 'hp' ? '' : kind}`, style: `left:${screen.x + (Math.random() - 0.5) * 30}px;top:${screen.y + (Math.random() - 0.5) * 20}px` }, kind === 'broke' ? 'SCHILD WEG!' : String(amount));
    this.dmgLayer.append(d);
    setTimeout(() => d.remove(), 950);
  }
  damageFrom(angle: number) {
    const i = h('i', { style: `transform: rotate(${angle}rad)` });
    this.dirLayer.append(i);
    setTimeout(() => i.remove(), 1250);
    this.hurtVig.style.opacity = '1';
    setTimeout(() => (this.hurtVig.style.opacity = '0'), 250);
  }
  toast(text: string, kind: string = 'info') {
    if (!text) return;
    const t = h('div', { class: `toast ${kind}` }, text);
    this.toasts.append(t);
    while (this.toasts.children.length > 4) this.toasts.firstChild!.remove();
    setTimeout(() => t.remove(), 3600);
  }
  showBanner(big: string, small = '', ms = 2600) {
    clear(this.banner);
    this.banner.append(h('div', { class: 'big' }, big), h('div', { class: 'small' }, small));
    this.banner.classList.remove('hidden');
    this.banner.style.animation = 'none'; void this.banner.offsetWidth; this.banner.style.animation = '';
    clearTimeout((this.banner as unknown as { _t: number })._t);
    (this.banner as unknown as { _t: number })._t = window.setTimeout(() => this.banner.classList.add('hidden'), ms);
  }

  // --------------------------------------------------------------- Pro Frame
  update(dt: number, m: Match, me: Actor, cam: THREE.PerspectiveCamera, opts: { prompt: Prompt | null; holdProgress: number; holdLabel: string; ads: boolean; scope: boolean; fps: number; showFps: boolean; spectating: Actor | null; yaw: number; focusPickup: { pos: THREE.Vector3; item: import('../data/loot').LootItem } | null }) {
    const view = opts.spectating ?? me;
    // Vitalwerte
    const hp = Math.max(0, view.downed ? view.downedHp : view.hp), sh = Math.max(0, view.shield);
    this.hpFill.style.transform = `scaleX(${hp / 100})`;
    this.shFill.style.transform = `scaleX(${sh / 100})`;
    this.hpLag.style.transform = `scaleX(${Math.max(hp, this.lastHp) / 100})`;
    this.shLag.style.transform = `scaleX(${Math.max(sh, this.lastSh) / 100})`;
    if (hp < this.lastHp - 0.5 || sh < this.lastSh - 0.5) setTimeout(() => { this.hpLag.style.transform = `scaleX(${hp / 100})`; this.shLag.style.transform = `scaleX(${sh / 100})`; }, 30);
    this.lastHp = hp; this.lastSh = sh;
    this.hpNum.textContent = String(Math.ceil(hp));
    this.shNum.textContent = String(Math.ceil(sh));
    this.hpBar.classList.toggle('low', hp < 30);
    // Hotbar
    const inv = view.inv;
    const hk = inv.slots.map((s) => (s ? `${s.kind}:${s.id}:${s.kind === 'weapon' ? s.rarity : s.count}` : '-')).join('|') + `#${inv.selected}`;
    if (hk !== this.hotbarKey) {
      this.hotbarKey = hk;
      clear(this.hotbar);
      const toolSlot = h('div', { class: `hslot rcard rar-0 ${inv.selected === -1 ? 'sel' : ''}` }, h('div', { class: 'thumb', style: 'display:grid;place-items:center;font-size:28px' }, '⛏'), h('div', { class: 'k' }, 'X'));
      this.hotbar.append(toolSlot);
      inv.slots.forEach((s, i) => {
        if (!s) { this.hotbar.append(h('div', { class: `hslot empty ${inv.selected === i ? 'sel' : ''}` }, h('div', { class: 'k' }, String(i + 1)))); return; }
        const r = itemRarity(s);
        const thumb = s.kind === 'weapon' ? weaponThumb(s.id, s.rarity) : itemThumb(s.id);
        this.hotbar.append(h('div', { class: `hslot rcard rar-${r} ${inv.selected === i ? 'sel' : ''}` },
          h('div', { class: 'thumb', style: `background-image:url(${thumb})` }), h('div', { class: 'k' }, String(i + 1)),
          s.kind !== 'weapon' ? h('div', { class: 'c' }, String(s.count)) : h('div', { class: 'c', 'data-ammo': String(i) }, String(s.ammo))));
      });
    } else {
      this.hotbar.querySelectorAll<HTMLElement>('[data-ammo]').forEach((e) => { const s = inv.slots[+e.dataset.ammo!]; if (s?.kind === 'weapon') e.textContent = String(s.ammo); });
    }
    // Munition
    const cur = inv.current;
    if (cur?.kind === 'weapon') {
      const def = getWeapon(cur.id);
      const st = getWeaponStats(def, cur.rarity);
      const reserve = inv.infiniteAmmo ? '∞' : String(inv.ammo[def.ammo]);
      this.ammo.className = `ammo-big ${cur.ammo <= Math.ceil(st.mag * 0.2) ? 'low' : ''}`;
      this.ammo.innerHTML = `<div class="wn rname rar-${cur.rarity}" style="color:var(--rc)">${def.name}</div><span class="mag">${cur.ammo}</span><span class="res"> / ${reserve}</span>`;
    } else if (cur?.kind === 'consumable') {
      const c = CONSUMABLE_BY_ID.get(cur.id)!;
      this.ammo.className = 'ammo-big';
      this.ammo.innerHTML = `<div class="wn">${c.name}</div><span class="res">${c.flavor}</span>`;
    } else if (cur) {
      this.ammo.className = 'ammo-big'; this.ammo.innerHTML = `<span class="res">Linksklick: Werfen</span>`;
    } else { this.ammo.className = 'ammo-big'; this.ammo.innerHTML = '<span class="res">Erntewerkzeug</span>'; }
    // Zahlen
    this.alive.textContent = String(m.aliveCount);
    this.kills.textContent = String(me.stats.kills);
    this.teams.textContent = String(m.teamsAlive);
    // Sturm
    if (m.training) { this.stormLabel.textContent = 'Training'; this.stormTimer.textContent = '∞'; this.stormBar.style.width = '0%'; }
    else {
      const st = m.storm;
      this.stormLabel.textContent = st.state === 'done' ? 'Letzte Zone' : st.state === 'wait' ? `Schleier in` : 'Schleier rückt vor';
      this.stormTimer.textContent = st.state === 'done' ? '—' : formatTime(st.timeLeft);
      const total = st.state === 'wait' ? 1 : 1;
      void total;
      this.stormBar.style.width = `${Math.min(100, (m.time / 600) * 100)}%`;
    }
    // Minimap
    if (this.base) {
      const pos = view.mode === 'bus' ? m.bus.pos : view.pos;
      drawMap(this.mmCtx, 440, this.base, { cx: pos.x, cz: pos.z, half: view.mode === 'bus' || view.mode === 'freefall' ? 420 : 160 }, m, { labels: true, markers: this.markers, playerYaw: opts.yaw, big: false });
    }
    // Kompass
    this.updateCompass(opts.yaw, view, m);
    // Killfeed
    const fk = m.killFeed.map((k) => k.t).join(',');
    if (fk !== this.feedKey) {
      this.feedKey = fk;
      clear(this.killfeed);
      for (const k of m.killFeed.slice(-5)) this.killfeed.append(h('div', { class: `kf ${k.mine ? 'mine' : ''}` }, h('b', null, k.killer), ' ', h('span', { class: 'w' }, k.weapon ? `[${k.weapon}${k.head ? ' ✦' : ''}]` : '›'), ' ', h('span', { class: 'v' }, k.victim)));
    }
    for (const [i, k] of m.killFeed.slice(-5).entries()) { const e = this.killfeed.children[i] as HTMLElement | undefined; if (e) e.style.opacity = String(clamp(1 - (m.time - k.t - 6) / 2, 0, 1)); }
    // Team
    if (m.mode.teamSize > 1) {
      const mates = m.actors.filter((a) => a.team === me.team);
      const tk = mates.map((a) => `${a.alive}${a.downed}${Math.round(a.hp / 5)}${Math.round(a.shield / 5)}`).join('|');
      if (tk !== this.teamKey) {
        this.teamKey = tk;
        clear(this.teamList);
        for (const a of mates) {
          this.teamList.append(h('div', { class: `tm ${!a.alive ? 'dead' : a.downed ? 'down' : ''}` },
            h('span', null, a === me ? 'Du' : a.name),
            h('div', { class: 'bars' }, h('i', { style: `width:${a.shield}%;background:var(--shield)` }), h('i', { style: `width:${a.downed ? a.downedHp : a.hp}%;background:${a.downed ? 'var(--red)' : 'var(--health)'}` }))));
        }
      }
    } else if (this.teamList.childElementCount) clear(this.teamList);
    // Fadenkreuz
    const showXh = view === me && me.alive && !opts.scope && me.mode !== 'bus' && me.mode !== 'freefall' && me.mode !== 'glide';
    this.crosshair.classList.toggle('hidden', !showXh);
    if (showXh) {
      let spread = 2;
      let shotgun = false;
      if (cur?.kind === 'weapon') {
        const def = getWeapon(cur.id);
        const st = getWeaponStats(def, cur.rarity);
        const moving = Math.hypot(me.vel.x, me.vel.z) > 1.5;
        spread = (opts.ads ? st.spreadAds : st.spreadHip) * (moving ? def.spreadMoveMul : 1) * (me.crouch ? 0.8 : 1) * (me.grounded ? 1 : 1.6) + me.w.bloom;
        shotgun = def.category === 'shotgun';
      }
      const px = Math.max(3, (Math.tan((spread * Math.PI) / 180) / Math.tan((cam.fov * Math.PI) / 360)) * (uiView.h / 2));
      this.crosshair.className = `crosshair ${shotgun ? 'shotgun' : ''}`;
      this.xhParts.l.style.left = `${-px - 10}px`; this.xhParts.r.style.left = `${px}px`;
      this.xhParts.t.style.top = `${-px - 10}px`; this.xhParts.b.style.top = `${px}px`;
      const c = this.xhParts.circle; c.style.width = c.style.height = `${px * 2}px`; c.style.left = c.style.top = `${-px}px`;
    }
    this.hitT -= dt;
    if (this.hitT <= 0) this.hitmarker.style.opacity = '0';
    // Hinweise
    if (opts.prompt) {
      const p = opts.prompt;
      clear(this.promptEl);
      this.promptEl.className = 'prompt';
      this.promptEl.append(h('kbd', null, p.key), h('div', { class: 'pr-item' }, h('span', { class: p.rarity !== undefined ? `rname rar-${p.rarity}` : '' }, p.text), p.sub ? h('span', { class: 'tiny muted' }, p.sub) : null));
    } else this.promptEl.className = 'prompt hidden';
    if (opts.holdProgress > 0) {
      this.ring.classList.remove('hidden'); this.ringLabel.classList.remove('hidden');
      this.ringFg.setAttribute('stroke-dashoffset', String(163.4 * (1 - clamp(opts.holdProgress, 0, 1))));
      this.ringLabel.textContent = opts.holdLabel;
    } else { this.ring.classList.add('hidden'); this.ringLabel.classList.add('hidden'); }
    // Loot-Beschriftung über fokussiertem Gegenstand
    if (opts.focusPickup) {
      const sp = opts.focusPickup.pos.clone().setY(opts.focusPickup.pos.y + 0.9).project(cam);
      if (sp.z < 1) {
        const r = lootRarity(opts.focusPickup.item);
        this.lootLabelEl.className = `loot-label rar-${r}`;
        this.lootLabelEl.textContent = lootLabel(opts.focusPickup.item);
        this.lootLabelEl.style.left = `${(sp.x * 0.5 + 0.5) * uiView.w}px`;
        this.lootLabelEl.style.top = `${(-sp.y * 0.5 + 0.5) * uiView.h}px`;
      }
    } else this.lootLabelEl.className = 'loot-label hidden';
    // Overlays
    const outside = !m.training && view.alive && view.mode !== 'bus' && !m.storm.isInside(view.pos.x, view.pos.z);
    this.stormVig.style.opacity = outside ? '1' : '0';
    this.scope.style.opacity = opts.scope ? '1' : '0';
    this.busHint.classList.toggle('hidden', !(me.mode === 'bus' && m.bus.doorsOpen));
    // Markierungen (Pings) in 3D
    clear(this.markerLayer);
    for (const mk of this.markers) {
      const p = new THREE.Vector3(mk.x, (m.world.hf.heightAt(mk.x, mk.z)) + 2, mk.z).project(cam);
      if (p.z > 1 || Math.abs(p.x) > 1.1 || Math.abs(p.y) > 1.1) continue;
      const d = Math.round(Math.hypot(mk.x - view.pos.x, mk.z - view.pos.z));
      this.markerLayer.append(h('div', { class: 'ping-marker', style: `left:${(p.x * 0.5 + 0.5) * uiView.w}px;top:${(-p.y * 0.5 + 0.5) * uiView.h}px` }, `${d} m`));
    }
    // Zuschauer
    if (opts.spectating && !me.alive) {
      this.spectate.classList.remove('hidden');
      if (!this.spectate.dataset.id || this.spectate.dataset.id !== String(opts.spectating.id)) {
        this.spectate.dataset.id = String(opts.spectating.id);
        clear(this.spectate);
        const leave = h('button', { class: 'btn small gold' }, h('span', null, 'Zur Auswertung'));
        leave.addEventListener('click', () => this.onLeave());
        this.spectate.append(h('span', { class: 'muted' }, 'Zuschauer:'), h('b', null, opts.spectating.name), leave);
      }
    } else this.spectate.classList.add('hidden');
    this.fps.classList.toggle('hidden', !opts.showFps);
    if (opts.showFps) this.fps.textContent = `${Math.round(opts.fps)} FPS`;
  }

  private updateCompass(yaw: number, view: Actor, m: Match) {
    // Welt-Norden = -Z. Peilung: 0° = Norden, im Uhrzeigersinn
    const heading = ((Math.atan2(-Math.sin(yaw), Math.cos(yaw)) * 180) / Math.PI + 180 + 360) % 360;
    const W = 520, pxPerDeg = 3.2;
    clear(this.compassStrip);
    const add = (deg: number, cls: string, text: string) => {
      let d = deg - heading;
      d = ((d + 540) % 360) - 180;
      const x = W / 2 + d * pxPerDeg;
      if (x < -30 || x > W + 30) return;
      this.compassStrip.append(h('div', { class: `mk ${cls}`, style: `left:${x}px` }, text));
    };
    const cards: [number, string][] = [[0, 'N'], [45, 'NO'], [90, 'O'], [135, 'SO'], [180, 'S'], [225, 'SW'], [270, 'W'], [315, 'NW']];
    for (const [d, t] of cards) add(d, 'card', t);
    for (let d = 0; d < 360; d += 15) if (d % 45) add(d, 'tick', '');
    const bearing = (x: number, z: number) => ((Math.atan2(x - view.pos.x, -(z - view.pos.z)) * 180) / Math.PI + 360) % 360;
    for (const mk of this.markers) add(bearing(mk.x, mk.z), 'ping', '◆');
    // Nächster benannter Ort
    let near = POIS[0], nd = Infinity;
    for (const p of POIS) { const d = Math.hypot(p.x - view.pos.x, p.z - view.pos.z); if (d < nd && d > p.r) { nd = d; near = p; } }
    if (nd < 600) add(bearing(near.x, near.z), '', near.name);
    void m;
  }
}
