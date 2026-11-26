// Overlays während der Runde: Inventar (Ziehen & Ablegen), große Karte (Wegpunkte), Pausenmenü.
import { h, clear } from './dom';
import type { Actor } from '../entities/actor';
import type { Match } from '../match/match';
import { itemRarity, itemName, SLOT_COUNT } from '../entities/inventory';
import { getWeapon, getWeaponStats, CATEGORY_NAMES, AMMO_NAMES, weaponDps, type AmmoType } from '../data/weapons';
import { CONSUMABLE_BY_ID, THROWABLE_BY_ID } from '../data/items';
import { RARITIES } from '../data/rarity';
import { weaponThumb, itemThumb, ammoThumb } from './thumbs';
import { drawMap, type MapMarker } from './mapRender';
import { HALF } from '../world/mapdata';
import { audio } from '../audio/audio';

export class InventoryUI {
  readonly el: HTMLDivElement;
  private detail: HTMLElement;
  private slotsEl: HTMLElement;
  private ammoEl: HTMLElement;
  private dropZone: HTMLElement;
  private dragFrom = -1;
  private focus = -1;
  onDrop: (slot: number) => void = () => {};
  onSelect: (slot: number) => void = () => {};

  constructor(root: HTMLElement) {
    this.slotsEl = h('div', { class: 'inv-slots' });
    this.ammoEl = h('div', { class: 'ammo-list' });
    this.detail = h('div', { class: 'panel detail' });
    this.dropZone = h('div', { class: 'drop-zone' }, 'Hierher ziehen zum Ablegen (oder Rechtsklick auf einen Slot)');
    this.dropZone.addEventListener('dragover', (e) => { e.preventDefault(); this.dropZone.classList.add('drag-over'); });
    this.dropZone.addEventListener('dragleave', () => this.dropZone.classList.remove('drag-over'));
    this.dropZone.addEventListener('drop', (e) => { e.preventDefault(); this.dropZone.classList.remove('drag-over'); if (this.dragFrom >= 0) { this.onDrop(this.dragFrom); this.dragFrom = -1; } });
    this.el = h('div', { class: 'inventory hidden' },
      h('div', { class: 'panel inv-wrap' },
        h('div', null,
          h('div', { class: 'h2' }, 'Inventar'),
          h('div', { class: 'muted tiny' }, 'Ziehen zum Umsortieren · Rechtsklick zum Ablegen · Klick zum Ausrüsten · TAB schließt'),
          this.slotsEl,
          h('div', { class: 'h2', style: 'font-size:18px' }, 'Munition'),
          this.ammoEl,
          this.dropZone),
        this.detail));
    root.append(this.el);
  }

  get open() { return !this.el.classList.contains('hidden'); }
  toggle(v?: boolean) { this.el.classList.toggle('hidden', v === undefined ? this.open : !v); }

  render(a: Actor) {
    clear(this.slotsEl);
    for (let i = 0; i < SLOT_COUNT; i++) {
      const s = a.inv.slots[i];
      const el = h('div', { class: `inv-slot ${s ? `rcard rar-${itemRarity(s)}` : 'empty'} ${a.inv.selected === i ? 'sel' : ''}`, draggable: s ? 'true' : 'false' }, h('div', { class: 'k' }, String(i + 1)));
      if (s) {
        el.append(h('div', { class: 'thumb', style: `background-image:url(${s.kind === 'weapon' ? weaponThumb(s.id, s.rarity) : itemThumb(s.id)})` }), h('div', { class: 'c' }, s.kind === 'weapon' ? String(s.ammo) : `×${s.count}`));
        el.addEventListener('dragstart', () => { this.dragFrom = i; });
        el.addEventListener('mouseenter', () => { this.focus = i; this.renderDetail(a); audio.uiHover(); });
        el.addEventListener('click', () => { this.onSelect(i); audio.uiClick(); this.render(a); });
        el.addEventListener('contextmenu', (e) => { e.preventDefault(); this.onDrop(i); audio.uiClick(); this.render(a); });
      }
      el.addEventListener('dragover', (e) => { e.preventDefault(); el.classList.add('drag-over'); });
      el.addEventListener('dragleave', () => el.classList.remove('drag-over'));
      el.addEventListener('drop', (e) => { e.preventDefault(); el.classList.remove('drag-over'); if (this.dragFrom >= 0 && this.dragFrom !== i) { a.inv.swap(this.dragFrom, i); audio.uiClick(); } this.dragFrom = -1; this.render(a); });
      this.slotsEl.append(el);
    }
    clear(this.ammoEl);
    for (const k of Object.keys(a.inv.ammo) as AmmoType[]) {
      this.ammoEl.append(h('div', { class: 'ammo-row' }, h('div', { class: 'ai', style: `background-image:url(${ammoThumb(k)})` }), h('div', { class: 'an' }, AMMO_NAMES[k]), h('div', { class: 'av' }, a.inv.infiniteAmmo ? '∞' : String(a.inv.ammo[k]))));
    }
    if (this.focus < 0 || !a.inv.slots[this.focus]) this.focus = a.inv.selected;
    this.renderDetail(a);
  }

  private renderDetail(a: Actor) {
    clear(this.detail);
    const s = this.focus >= 0 ? a.inv.slots[this.focus] : null;
    if (!s) { this.detail.append(h('div', { class: 'muted' }, 'Wähle einen Gegenstand, um Details zu sehen.')); return; }
    const r = itemRarity(s);
    const drop = h('button', { class: 'btn small ghost', style: 'align-self:flex-start' }, h('span', null, 'Ablegen'));
    const slot = this.focus;
    drop.addEventListener('click', () => { this.onDrop(slot); audio.uiClick(); this.render(a); });
    this.detail.append(drop);
    this.detail.append(h('div', { class: `rcard rar-${r} bigthumb`, style: `background-image:url(${s.kind === 'weapon' ? weaponThumb(s.id, s.rarity) : itemThumb(s.id)});height:160px;background-size:contain;background-repeat:no-repeat;background-position:center` }));
    this.detail.append(h('div', { class: `rname rar-${r}` }, RARITIES[r].name), h('div', { class: 'h2', style: 'margin:0' }, itemName(s)));
    if (s.kind === 'weapon') {
      const def = getWeapon(s.id);
      const st = getWeaponStats(def, s.rarity);
      this.detail.append(h('div', { class: 'muted tiny' }, `${CATEGORY_NAMES[def.category]} · ${AMMO_NAMES[def.ammo]}`), h('div', { class: 'tiny', style: 'font-style:italic;color:var(--text-2)' }, def.flavor));
      const line = (label: string, value: string, f: number) => h('div', { class: 'statline' }, h('span', null, label), h('div', { class: 'bar sb' }, h('i', { style: `width:${Math.min(100, f * 100)}%` })), h('b', null, value));
      const dmg = def.projectile?.explosive ? def.projectile.explosive.damage : Math.round(st.damage * (def.pellets ?? 1));
      this.detail.append(
        line('Schaden', String(dmg), dmg / 120),
        line('DPS', String(Math.round(weaponDps(def, s.rarity))), weaponDps(def, s.rarity) / 200),
        line('Feuerrate', def.fireRate.toFixed(1), def.fireRate / 13),
        line('Magazin', String(st.mag), st.mag / 80),
        line('Nachladen', `${st.reloadTime.toFixed(1)} s`, 1 - st.reloadTime / 5),
        line('Präzision', '', 1 - st.spreadHip / 8),
      );
    } else {
      const c = s.kind === 'consumable' ? CONSUMABLE_BY_ID.get(s.id)! : THROWABLE_BY_ID.get(s.id)!;
      this.detail.append(h('div', { class: 'muted' }, c.flavor));
      if (s.kind === 'consumable') this.detail.append(h('div', { class: 'tiny muted' }, `Anwendungsdauer: ${CONSUMABLE_BY_ID.get(s.id)!.useTime.toFixed(1)} s · Stapel bis ${c.stack}`));
    }
  }
}

export class BigMapUI {
  readonly el: HTMLDivElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  base: HTMLCanvasElement | null = null;
  onMark: (x: number, z: number) => void = () => {};
  constructor(root: HTMLElement) {
    this.canvas = h('canvas', { width: '1100', height: '1100' });
    this.ctx = this.canvas.getContext('2d')!;
    const frame = h('div', { class: 'frame' }, this.canvas);
    frame.addEventListener('click', (e) => {
      const r = frame.getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width) * HALF * 2 - HALF, z = ((e.clientY - r.top) / r.height) * HALF * 2 - HALF;
      this.onMark(x, z);
      audio.uiClick();
    });
    const legend = h('div', { class: 'panel legend' },
      h('div', { class: 'display' }, 'Karte'),
      h('div', null, h('i', { style: 'background:#ffcf4d' }), 'Du'),
      h('div', null, h('i', { style: 'background:#5fd35a' }), 'Team'),
      h('div', null, h('i', { style: 'background:#c9a0ff' }), 'Schleier (aktuell)'),
      h('div', null, h('i', { style: 'background:#fff' }), 'Nächste Zone'),
      h('div', null, h('i', { style: 'background:#2f6fbf;border-radius:2px' }), 'Versorgungslieferung'),
      h('div', null, h('i', { style: 'background:#7ef0ff' }), 'Wegpunkt (Klick)'),
      h('div', null, h('i', { style: 'background:#d59bff;border-radius:2px;transform:rotate(45deg)' }), 'Schleier-Wächter (feindlich)'),
      h('div', { class: 'tiny muted', style: 'display:block;margin-top:8px' }, 'Goldener Ortsname = Goldrausch-Ereignis mit seltenerem Loot. M schließt.'));
    this.el = h('div', { class: 'bigmap hidden' }, frame, legend);
    root.append(this.el);
  }
  get open() { return !this.el.classList.contains('hidden'); }
  toggle(v?: boolean) { this.el.classList.toggle('hidden', v === undefined ? this.open : !v); }
  render(m: Match, markers: MapMarker[], yaw: number) {
    if (!this.base) return;
    drawMap(this.ctx, 1100, this.base, { cx: 0, cz: 0, half: HALF }, m, { labels: true, markers, playerYaw: yaw, big: true });
  }
}

export class PauseUI {
  readonly el: HTMLDivElement;
  onResume: () => void = () => {};
  onSettings: () => void = () => {};
  onLeave: () => void = () => {};
  constructor(root: HTMLElement) {
    const b = (label: string, cls: string, fn: () => void) => { const e = h('button', { class: `btn ${cls}` }, h('span', null, label)); e.addEventListener('click', () => { audio.uiClick(); fn(); }); return e; };
    this.el = h('div', { class: 'pause hidden' }, h('div', { class: 'panel' },
      h('div', { class: 'h1', style: 'font-size:36px' }, 'Pause'),
      h('div', { class: 'muted tiny' }, 'Das Spiel ist pausiert (Offline-Runde gegen Bots).'),
      b('Fortsetzen', 'gold', () => this.onResume()),
      b('Einstellungen', '', () => this.onSettings()),
      b('Runde verlassen', 'ghost', () => this.onLeave())));
    root.append(this.el);
  }
  get open() { return !this.el.classList.contains('hidden'); }
  toggle(v: boolean) { this.el.classList.toggle('hidden', !v); }
}
