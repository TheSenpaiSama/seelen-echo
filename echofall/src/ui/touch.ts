// Touch-Steuerung für Handys/Tablets: dynamischer Joystick links, Wischen rechts zum Umsehen,
// Aktionsknöpfe rechts (Feuern zieht gleichzeitig die Kamera), Menüknöpfe links oben.
import { h } from './dom';
import type { Input } from '../core/input';
import { uiView } from './scale';

interface Btn { el: HTMLElement; code: string; look?: boolean; toggle?: boolean; on?: boolean }

export class TouchControls {
  readonly el: HTMLDivElement;
  private stick: HTMLDivElement;
  private knob: HTMLDivElement;
  private stickId = -1;
  private stickOrigin = { x: 0, y: 0 };
  private lookId = -1;
  private lookLast = { x: 0, y: 0 };
  private buttons: Btn[] = [];
  private interactBtn: HTMLElement;
  private interactLabel: HTMLElement;
  private adsBtn!: Btn;
  onInventory: () => void = () => {};
  onMap: () => void = () => {};
  onPause: () => void = () => {};

  constructor(root: HTMLElement, private input: Input) {
    this.knob = h('div', { class: 't-knob' });
    this.stick = h('div', { class: 't-stick hidden' }, this.knob);
    const moveZone = h('div', { class: 't-zone t-move' });
    const lookZone = h('div', { class: 't-zone t-look' });
    this.interactLabel = h('span', null, 'Aktion');
    this.interactBtn = h('div', { class: 't-btn t-interact hidden' }, h('b', null, 'E'), this.interactLabel);
    this.el = h('div', { class: 'touch hidden' }, lookZone, moveZone, this.stick);
    root.append(this.el);

    // ---------------- Joystick
    moveZone.addEventListener('pointerdown', (e) => {
      if (this.stickId >= 0) return;
      this.stickId = e.pointerId;
      this.stickOrigin = { x: e.clientX, y: e.clientY };
      capture(moveZone, e.pointerId);
      this.stick.style.left = `${e.clientX / uiView.scale}px`; this.stick.style.top = `${e.clientY / uiView.scale}px`;
      this.stick.classList.remove('hidden');
      this.knob.style.transform = 'translate(-50%, -50%)';
      this.input.axis = { x: 0, z: 0 };
    });
    moveZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.stickId) return;
      const R = 60 * uiView.scale;
      let dx = e.clientX - this.stickOrigin.x, dy = e.clientY - this.stickOrigin.y;
      const l = Math.hypot(dx, dy);
      if (l > R) { dx *= R / l; dy *= R / l; }
      this.knob.style.transform = `translate(calc(-50% + ${dx / uiView.scale}px), calc(-50% + ${dy / uiView.scale}px))`;
      const dead = 0.12;
      const nx = dx / R, nz = -dy / R;
      this.input.axis = { x: Math.abs(nx) < dead ? 0 : nx, z: Math.abs(nz) < dead ? 0 : nz };
    });
    const endStick = (e: PointerEvent) => {
      if (e.pointerId !== this.stickId) return;
      this.stickId = -1;
      this.input.axis = null;
      this.stick.classList.add('hidden');
    };
    moveZone.addEventListener('pointerup', endStick);
    moveZone.addEventListener('pointercancel', endStick);

    // ---------------- Umsehen
    this.lookArea(lookZone);

    // ---------------- Aktionsknöpfe
    const btn = (cls: string, label: string, code: string, opts: Partial<Btn> = {}) => {
      const el = h('div', { class: `t-btn ${cls}` }, h('span', null, label));
      const b: Btn = { el, code, ...opts };
      this.buttons.push(b);
      this.el.append(el);
      this.bindButton(b);
      return b;
    };
    btn('t-fire', 'Feuer', 'Mouse0', { look: true });
    this.adsBtn = btn('t-ads', 'Zielen', 'Mouse2', { toggle: true });
    btn('t-jump', 'Sprung', 'Space');
    btn('t-crouch', 'Ducken', 'KeyC');
    btn('t-reload', 'Laden', 'KeyR');
    const ib: Btn = { el: this.interactBtn, code: 'KeyE' };
    this.el.append(this.interactBtn);
    this.bindButton(ib);

    // ---------------- Menüknöpfe
    const small = (label: string, fn: () => void) => {
      const el = h('div', { class: 't-small' }, label);
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); fn(); });
      return el;
    };
    this.el.append(h('div', { class: 't-menu' },
      small('❚❚', () => this.onPause()),
      small('Inventar', () => this.onInventory()),
      small('Karte', () => this.onMap()),
      small('Emote', () => this.tap('KeyB')),
      small('Werkzeug', () => this.tap('KeyX')),
    ));
  }

  private lookArea(el: HTMLElement) {
    el.addEventListener('pointerdown', (e) => {
      if (this.lookId >= 0) return;
      this.lookId = e.pointerId;
      this.lookLast = { x: e.clientX, y: e.clientY };
      capture(el, e.pointerId);
    });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.lookId) return;
      this.input.addLook(e.clientX - this.lookLast.x, e.clientY - this.lookLast.y);
      this.lookLast = { x: e.clientX, y: e.clientY };
    });
    const end = (e: PointerEvent) => { if (e.pointerId === this.lookId) this.lookId = -1; };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  private bindButton(b: Btn) {
    let id = -1;
    let last = { x: 0, y: 0 };
    b.el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      id = e.pointerId;
      last = { x: e.clientX, y: e.clientY };
      capture(b.el, e.pointerId);
      b.el.classList.add('down');
      if (b.toggle) { b.on = !b.on; this.input.simulate(b.code, !!b.on); b.el.classList.toggle('on', !!b.on); }
      else this.input.simulate(b.code, true);
    });
    b.el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id || !b.look) return;
      // Feuerknopf: während des Schießens weiter zielen
      this.input.addLook(e.clientX - last.x, e.clientY - last.y);
      last = { x: e.clientX, y: e.clientY };
    });
    const up = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      id = -1;
      b.el.classList.remove('down');
      if (!b.toggle) this.input.simulate(b.code, false);
    };
    b.el.addEventListener('pointerup', up);
    b.el.addEventListener('pointercancel', up);
  }

  /** Kurzer Tastendruck (für Slotwahl, Emote …). */
  tap(code: string) {
    this.input.simulate(code, true);
    setTimeout(() => this.input.simulate(code, false), 60);
  }

  show(v: boolean) {
    this.el.classList.toggle('hidden', !v);
    if (!v) this.reset();
  }
  /** Bei offenem Inventar/Karte: nur Menüknöpfe sichtbar */
  setOverlay(v: boolean) { this.el.classList.toggle('overlay', v); if (v) this.reset(); }

  setInteract(label: string | null) {
    this.interactBtn.classList.toggle('hidden', !label);
    if (label) this.interactLabel.textContent = label;
  }
  /** Im Luftschiff / Freifall heißt der Sprungknopf anders */
  setJumpLabel(label: string) {
    const j = this.buttons.find((b) => b.code === 'Space');
    const s = j?.el.querySelector('span');
    if (s && s.textContent !== label) s.textContent = label;
  }

  reset() {
    for (const b of this.buttons) { if (b.on) { b.on = false; b.el.classList.remove('on'); } this.input.simulate(b.code, false); b.el.classList.remove('down'); }
    this.input.simulate('KeyE', false);
    this.input.axis = null;
    this.stickId = -1; this.lookId = -1;
    this.stick.classList.add('hidden');
  }
  get adsOn() { return !!this.adsBtn.on; }
}

/** Pointer-Capture, ohne bei ungültigen Pointer-IDs abzubrechen. */
function capture(el: Element, id: number) {
  try { el.setPointerCapture(id); } catch { /* z. B. synthetische Events */ }
}
