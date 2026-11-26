// Synthetisches Audio (WebAudio): räumliche Waffensounds je Waffenprofil, Schritte je Untergrund,
// Umgebung (Wind, Vögel, Wellen, Regen, Donner), Sturm, UI-Sounds und prozedurale Musik.
import { getWeapon } from '../data/weapons';
import { RARITIES, Rarity } from '../data/rarity';

type V3 = { x: number; y: number; z: number };

export class AudioEngine {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private music!: GainNode;
  private ambient!: GainNode;
  private ui!: GainNode;
  private noise!: AudioBuffer;
  private verb!: ConvolverNode;
  private verbSend!: GainNode;
  private loops: Record<string, { gain: GainNode; nodes: AudioNode[] }> = {};
  private musicTimer: number | null = null;
  private musicMode: 'none' | 'menu' | 'match' = 'none';
  private listener = { x: 0, y: 0, z: 0 };
  volumes = { master: 0.8, music: 0.45, sfx: 0.9 };
  muffled = 0;

  /** Muss nach einer Nutzerinteraktion aufgerufen werden. */
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return; }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.2;
    this.master = ctx.createGain();
    this.master.connect(comp).connect(ctx.destination);
    this.sfx = ctx.createGain(); this.sfx.connect(this.master);
    this.music = ctx.createGain(); this.music.connect(this.master);
    this.ambient = ctx.createGain(); this.ambient.connect(this.master);
    this.ui = ctx.createGain(); this.ui.connect(this.master);
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // Einfacher Hall (Impulsantwort aus abklingendem Rauschen)
    this.verb = ctx.createConvolver();
    const ir = ctx.createBuffer(2, ctx.sampleRate * 1.8, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const ch = ir.getChannelData(c); for (let i = 0; i < ch.length; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / ch.length, 3.2); }
    this.verb.buffer = ir;
    this.verbSend = ctx.createGain(); this.verbSend.gain.value = 0.22;
    this.verbSend.connect(this.verb).connect(this.sfx);
    this.applyVolumes();
  }

  applyVolumes() {
    if (!this.ctx) return;
    this.master.gain.value = this.volumes.master;
    this.sfx.gain.value = this.volumes.sfx;
    this.music.gain.value = this.volumes.music * 0.6;
    this.ambient.gain.value = this.volumes.sfx * 0.7;
    this.ui.gain.value = this.volumes.sfx * 0.8;
  }

  setListener(p: V3, yaw: number) {
    this.listener = { x: p.x, y: p.y, z: p.z };
    if (!this.ctx) return;
    const l = this.ctx.listener;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    if (l.positionX) {
      l.positionX.value = p.x; l.positionY.value = p.y; l.positionZ.value = p.z;
      l.forwardX.value = fx; l.forwardY.value = 0; l.forwardZ.value = fz;
      l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0;
    } else {
      (l as unknown as { setPosition(x: number, y: number, z: number): void }).setPosition(p.x, p.y, p.z);
      (l as unknown as { setOrientation(a: number, b: number, c: number, d: number, e: number, f: number): void }).setOrientation(fx, 0, fz, 0, 1, 0);
    }
  }

  private now() { return this.ctx!.currentTime; }
  private noiseSrc(): AudioBufferSourceNode {
    const s = this.ctx!.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    s.playbackRate.value = 0.8 + Math.random() * 0.4;
    return s;
  }
  private panner(p: V3, refDist = 6, maxDist = 400): PannerNode {
    const pn = this.ctx!.createPanner();
    pn.panningModel = 'HRTF';
    pn.distanceModel = 'inverse';
    pn.refDistance = refDist;
    pn.maxDistance = maxDist;
    pn.rolloffFactor = 1.2;
    if (pn.positionX) { pn.positionX.value = p.x; pn.positionY.value = p.y; pn.positionZ.value = p.z; }
    else (pn as unknown as { setPosition(x: number, y: number, z: number): void }).setPosition(p.x, p.y, p.z);
    return pn;
  }
  private dist(p: V3) { return Math.hypot(p.x - this.listener.x, p.y - this.listener.y, p.z - this.listener.z); }
  private env(g: GainNode, t: number, a: number, peak: number, decay: number) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + decay);
  }

  // ---------------------------------------------------------------- Waffen
  gunshot(weaponId: string, p: V3, own: boolean) {
    if (!this.ctx) return;
    const d = this.dist(p);
    if (d > 450) return;
    const def = getWeapon(weaponId);
    const s = def.sound;
    const ctx = this.ctx, t = this.now();
    const out = own ? this.ctx.createGain() : this.panner(p, 8, 500);
    const bus = ctx.createGain();
    bus.gain.value = own ? 0.9 : 1.0;
    // Entfernte Schüsse dumpfer
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = Math.max(700, 16000 - d * 60) * (1 - this.muffled * 0.7);
    bus.connect(lp).connect(out as AudioNode);
    (out as AudioNode).connect(this.sfx);
    if (d < 120) { const send = ctx.createGain(); send.gain.value = 0.35 * s.tail; lp.connect(send).connect(this.verbSend); }
    // Knall (Transient)
    {
      const n = this.noiseSrc(); const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2600 * s.pitch; bp.Q.value = 0.8;
      const g = ctx.createGain(); this.env(g, t, 0.001, 0.9 * s.crack, 0.05 + s.crack * 0.04);
      n.connect(bp).connect(g).connect(bus); n.start(t); n.stop(t + 0.2);
    }
    // Körper
    {
      const n = this.noiseSrc(); const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900 * s.pitch + 400; f.Q.value = 1.2;
      const g = ctx.createGain(); this.env(g, t, 0.002, 1.0 * s.body, 0.12 + s.body * 0.15);
      n.connect(f).connect(g).connect(bus); n.start(t); n.stop(t + 0.6);
      const o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(140 * s.pitch, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.15);
      const og = ctx.createGain(); this.env(og, t, 0.002, 0.8 * s.boom, 0.18);
      o.connect(og).connect(bus); o.start(t); o.stop(t + 0.3);
    }
    // Nachhall / Echo-Schwanz
    {
      const n = this.noiseSrc(); const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 500 * s.pitch; f.Q.value = 0.6;
      const g = ctx.createGain(); this.env(g, t + 0.02, 0.02, 0.35 * s.tail, 0.4 + s.tail * 0.5);
      n.connect(f).connect(g).connect(bus); n.start(t); n.stop(t + 1.5);
    }
    // Spezial: Energiewaffen
    if (def.ammo === 'energy') {
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(1800 * s.pitch * 0.5, t); o.frequency.exponentialRampToValueAtTime(120, t + 0.35);
      const g = ctx.createGain(); this.env(g, t, 0.003, 0.25, 0.35);
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 3000;
      o.connect(f).connect(g).connect(bus); o.start(t); o.stop(t + 0.5);
    }
  }

  mechanical(kind: 'reload' | 'pump' | 'bolt' | 'empty' | 'equip' | 'shell', p: V3 | null, pitch = 1) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = this.now();
    const out: AudioNode = p ? this.panner(p, 2, 40) : ctx.createGain();
    out.connect(this.sfx);
    const click = (at: number, f: number, amp: number, q = 6) => {
      const n = this.noiseSrc(); const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f * pitch; bp.Q.value = q;
      const g = ctx.createGain(); this.env(g, t + at, 0.001, amp, 0.04);
      n.connect(bp).connect(g).connect(out); n.start(t + at); n.stop(t + at + 0.1);
    };
    switch (kind) {
      case 'reload': click(0.05, 1800, 0.5); click(0.35, 900, 0.6); click(0.7, 2200, 0.5); click(0.85, 1400, 0.6); break;
      case 'pump': click(0, 700, 0.7, 3); click(0.15, 1100, 0.7, 3); break;
      case 'bolt': click(0, 2400, 0.5); click(0.12, 1600, 0.6); click(0.3, 2000, 0.5); break;
      case 'empty': click(0, 3200, 0.35, 10); break;
      case 'equip': click(0, 1400, 0.35); click(0.1, 2400, 0.25); break;
      case 'shell': click(0, 5200, 0.12, 18); click(0.08, 4800, 0.08, 18); break;
    }
  }

  footstep(p: V3, surface: string, loud: number, own: boolean) {
    if (!this.ctx) return;
    const d = this.dist(p);
    if (d > 45) return;
    const ctx = this.ctx, t = this.now();
    const out: AudioNode = own ? ctx.createGain() : this.panner(p, 2, 50);
    out.connect(this.sfx);
    const n = this.noiseSrc();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    const amp = (own ? 0.16 : 0.35) * (0.4 + loud);
    let freq = 900, q = 1, dec = 0.08, type: BiquadFilterType = 'bandpass';
    switch (surface) {
      case 'grass': freq = 1400; q = 0.5; dec = 0.09; type = 'highpass'; break;
      case 'dirt': case 'mud': freq = 500; q = 0.8; dec = 0.1; break;
      case 'sand': case 'snow': freq = 2200; q = 0.4; dec = 0.12; type = 'highpass'; break;
      case 'wood': freq = 320; q = 4; dec = 0.12; break;
      case 'metal': freq = 1900; q = 12; dec = 0.18; break;
      case 'stone': case 'concrete': freq = 1100; q = 1.5; dec = 0.06; break;
      case 'water': freq = 700; q = 0.6; dec = 0.25; break;
    }
    f.type = type; f.frequency.value = freq * (0.9 + Math.random() * 0.2); f.Q.value = q;
    this.env(g, t, 0.003, amp, dec);
    n.connect(f).connect(g).connect(out); n.start(t); n.stop(t + dec + 0.1);
  }

  impact(p: V3, mat: string) {
    if (!this.ctx || this.dist(p) > 60) return;
    const ctx = this.ctx, t = this.now();
    const out = this.panner(p, 3, 60); out.connect(this.sfx);
    const n = this.noiseSrc(); const f = ctx.createBiquadFilter(); f.type = 'bandpass';
    f.frequency.value = mat === 'metal' ? 3500 : mat === 'wood' ? 600 : 1500; f.Q.value = mat === 'metal' ? 15 : 2;
    const g = ctx.createGain(); this.env(g, t, 0.001, 0.25, mat === 'metal' ? 0.2 : 0.06);
    n.connect(f).connect(g).connect(out); n.start(t); n.stop(t + 0.3);
  }

  explosion(p: V3, size = 1) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = this.now();
    const d = this.dist(p);
    const out = this.panner(p, 15, 800); out.connect(this.sfx);
    const n = this.noiseSrc(); const f = ctx.createBiquadFilter(); f.type = 'lowpass';
    f.frequency.setValueAtTime(Math.max(300, 3000 - d * 8), t); f.frequency.exponentialRampToValueAtTime(120, t + 1.2);
    const g = ctx.createGain(); this.env(g, t, 0.005, 1.2 * size, 1.4);
    n.connect(f).connect(g).connect(out); n.start(t); n.stop(t + 2);
    const o = ctx.createOscillator(); o.frequency.setValueAtTime(80, t); o.frequency.exponentialRampToValueAtTime(25, t + 0.6);
    const og = ctx.createGain(); this.env(og, t, 0.005, 1.0 * size, 0.7);
    o.connect(og).connect(out); o.start(t); o.stop(t + 0.8);
    if (d < 150) { const s = ctx.createGain(); s.gain.value = 0.6; g.connect(s).connect(this.verbSend); }
  }

  thunder(delay: number, intensity: number) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = this.now() + delay;
    const n = this.noiseSrc(); const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 220;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.9 * intensity, t + 0.08);
    g.gain.exponentialRampToValueAtTime(0.4 * intensity, t + 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + 3.5);
    n.connect(f).connect(g).connect(this.ambient); n.start(t); n.stop(t + 4);
  }

  // ---------------------------------------------------------------- Rückmeldungen
  hitmarker(head: boolean, kill: boolean, shieldBreak: boolean) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = this.now();
    const tone = (f: number, at: number, amp: number, dur: number, type: OscillatorType = 'triangle') => {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = f;
      const g = ctx.createGain(); this.env(g, t + at, 0.002, amp, dur);
      o.connect(g).connect(this.ui); o.start(t + at); o.stop(t + at + dur + 0.05);
    };
    if (kill) { tone(880, 0, 0.25, 0.15); tone(1320, 0.07, 0.25, 0.25); tone(1760, 0.14, 0.2, 0.35); return; }
    if (head) { tone(1900, 0, 0.3, 0.12, 'sine'); tone(2850, 0.01, 0.15, 0.2, 'sine'); }
    else tone(1200, 0, 0.12, 0.05, 'square');
    if (shieldBreak) { for (let i = 0; i < 5; i++) tone(2400 + Math.random() * 2000, i * 0.02, 0.08, 0.15, 'sine'); }
  }
  hurt() {
    if (!this.ctx) return;
    const ctx = this.ctx, t = this.now();
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(220, t); o.frequency.exponentialRampToValueAtTime(90, t + 0.2);
    const g = ctx.createGain(); this.env(g, t, 0.003, 0.3, 0.2);
    o.connect(g).connect(this.ui); o.start(t); o.stop(t + 0.3);
  }
  pickup(rarity: Rarity) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = this.now();
    const base = RARITIES[rarity].chime;
    const notes = rarity >= 4 ? [1, 1.25, 1.5, 2, 2.5] : rarity >= 2 ? [1, 1.25, 1.5] : [1, 1.5];
    notes.forEach((m, i) => {
      const o = ctx.createOscillator(); o.type = rarity >= 4 ? 'triangle' : 'sine'; o.frequency.value = base * m;
      const g = ctx.createGain(); this.env(g, t + i * 0.05, 0.004, 0.16, 0.25 + rarity * 0.05);
      o.connect(g).connect(this.ui); o.start(t + i * 0.05); o.stop(t + i * 0.05 + 0.6);
    });
  }
  chest(p: V3, kind: string) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = this.now();
    const out = this.panner(p, 4, 80); out.connect(this.sfx);
    // Knarzen
    const n = this.noiseSrc(); const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.setValueAtTime(300, t); f.frequency.linearRampToValueAtTime(700, t + 0.3); f.Q.value = 8;
    const g = ctx.createGain(); this.env(g, t, 0.02, 0.4, 0.3);
    n.connect(f).connect(g).connect(out); n.start(t); n.stop(t + 0.5);
    // Funkeln
    const scale = kind === 'rareChest' || kind === 'supply' ? [784, 988, 1175, 1568, 1976] : [659, 784, 988, 1319];
    scale.forEach((fr, i) => {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = fr;
      const og = ctx.createGain(); this.env(og, t + 0.1 + i * 0.06, 0.003, 0.18, 0.4);
      o.connect(og).connect(out); o.start(t + 0.1 + i * 0.06); o.stop(t + 0.8 + i * 0.06);
    });
  }
  uiClick() { this.blip(660, 0.08, 0.05); }
  uiHover() { this.blip(990, 0.03, 0.03); }
  uiConfirm() { this.blip(784, 0.12, 0.08); setTimeout(() => this.blip(1175, 0.12, 0.12), 70); }
  private blip(f: number, amp: number, dur: number) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = this.now();
    const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
    const g = ctx.createGain(); this.env(g, t, 0.002, amp, dur);
    o.connect(g).connect(this.ui); o.start(t); o.stop(t + dur + 0.05);
  }
  heal(kind: 'heal' | 'shield') {
    if (!this.ctx) return;
    const ctx = this.ctx, t = this.now();
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(kind === 'shield' ? 400 : 300, t); o.frequency.exponentialRampToValueAtTime(kind === 'shield' ? 1200 : 800, t + 0.4);
    const g = ctx.createGain(); this.env(g, t, 0.02, 0.2, 0.4);
    o.connect(g).connect(this.ui); o.start(t); o.stop(t + 0.5);
  }
  whoosh(amp = 0.3) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = this.now();
    const n = this.noiseSrc(); const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(1600, t + 0.3); f.Q.value = 1;
    const g = ctx.createGain(); this.env(g, t, 0.05, amp, 0.4);
    n.connect(f).connect(g).connect(this.sfx); n.start(t); n.stop(t + 0.6);
  }
  jingle(victory: boolean) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = this.now();
    const notes = victory ? [523, 659, 784, 1047, 784, 1047, 1319] : [440, 415, 392, 330];
    notes.forEach((f, i) => {
      for (const det of [0, 7]) {
        const o = ctx.createOscillator(); o.type = victory ? 'triangle' : 'sine'; o.frequency.value = f; o.detune.value = det;
        const g = ctx.createGain(); this.env(g, t + i * (victory ? 0.12 : 0.25), 0.01, 0.15, victory ? 0.5 : 0.8);
        o.connect(g).connect(this.music); o.start(t + i * (victory ? 0.12 : 0.25)); o.stop(t + i * 0.25 + 1.2);
      }
    });
  }

  // ---------------------------------------------------------------- Dauer-Klänge
  private loop(name: string, build: (out: GainNode) => AudioNode[]) {
    if (!this.ctx || this.loops[name]) return;
    const g = this.ctx.createGain(); g.gain.value = 0; g.connect(this.ambient);
    this.loops[name] = { gain: g, nodes: build(g) };
  }
  private setLoop(name: string, v: number, rate = 0.3) {
    const l = this.loops[name];
    if (l && this.ctx) l.gain.gain.setTargetAtTime(v, this.now(), rate);
  }
  startAmbience() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    this.loop('wind', (out) => {
      const n = this.noiseSrc(); const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 500; f.Q.value = 0.7;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.13; const lg = ctx.createGain(); lg.gain.value = 250; lfo.connect(lg).connect(f.frequency);
      n.connect(f).connect(out); n.start(); lfo.start(); return [n, lfo];
    });
    this.loop('rain', (out) => {
      const n = this.noiseSrc(); const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 2500;
      const f2 = ctx.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.value = 9000;
      n.connect(f).connect(f2).connect(out); n.start(); return [n];
    });
    this.loop('waves', (out) => {
      const n = this.noiseSrc(); const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 700;
      const am = ctx.createGain(); am.gain.value = 0.5;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.12; const lg = ctx.createGain(); lg.gain.value = 0.45; lfo.connect(lg).connect(am.gain);
      n.connect(f).connect(am).connect(out); n.start(); lfo.start(); return [n, lfo];
    });
    this.loop('storm', (out) => {
      const nodes: AudioNode[] = [];
      for (const fr of [55, 82.4, 110.5]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = fr; const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 260; const g = ctx.createGain(); g.gain.value = 0.12; o.connect(f).connect(g).connect(out); o.start(); nodes.push(o); }
      const n = this.noiseSrc(); const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 300; f.Q.value = 0.5;
      const g = ctx.createGain(); g.gain.value = 0.5; n.connect(f).connect(g).connect(out); n.start(); nodes.push(n);
      return nodes;
    });
    this.loop('chest', (out) => {
      const nodes: AudioNode[] = [];
      for (const fr of [523, 659, 784]) { const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = fr; const g = ctx.createGain(); g.gain.value = 0.06; const lfo = ctx.createOscillator(); lfo.frequency.value = 3 + fr / 400; const lg = ctx.createGain(); lg.gain.value = 0.04; lfo.connect(lg).connect(g.gain); o.connect(g).connect(out); o.start(); lfo.start(); nodes.push(o, lfo); }
      return nodes;
    });
  }
  stopAmbience() { for (const k of Object.keys(this.loops)) this.setLoop(k, 0, 0.5); }
  updateAmbience(p: { wind: number; rain: number; coast: number; storm: number; chest: number; birds: boolean }) {
    if (!this.ctx) return;
    this.setLoop('wind', 0.05 + p.wind * 0.12);
    this.setLoop('rain', p.rain * 0.35);
    this.setLoop('waves', p.coast * 0.35);
    this.setLoop('storm', p.storm * 0.55);
    this.setLoop('chest', p.chest * 0.6, 0.15);
    if (p.birds && Math.random() < 0.01) this.bird();
  }
  private bird() {
    if (!this.ctx) return;
    const ctx = this.ctx, t = this.now();
    const n = 2 + Math.floor(Math.random() * 4);
    const base = 2200 + Math.random() * 1800;
    const pan = ctx.createStereoPanner(); pan.pan.value = Math.random() * 2 - 1; pan.connect(this.ambient);
    for (let i = 0; i < n; i++) {
      const o = ctx.createOscillator(); o.type = 'sine';
      const at = t + i * 0.12;
      o.frequency.setValueAtTime(base, at); o.frequency.exponentialRampToValueAtTime(base * (1.3 + Math.random() * 0.4), at + 0.06);
      const g = ctx.createGain(); this.env(g, at, 0.005, 0.03, 0.07);
      o.connect(g).connect(pan); o.start(at); o.stop(at + 0.12);
    }
  }

  // ---------------------------------------------------------------- Musik (prozedural)
  playMusic(mode: 'menu' | 'match' | 'none') {
    if (!this.ctx || this.musicMode === mode) return;
    this.musicMode = mode;
    if (this.musicTimer !== null) { clearInterval(this.musicTimer); this.musicTimer = null; }
    if (mode === 'none') return;
    const ctx = this.ctx;
    // D-Lydisch: D E F# G# A B C#
    const scale = [293.66, 329.63, 369.99, 415.3, 440, 493.88, 554.37];
    const chords = [[0, 2, 4], [5, 0, 2], [3, 5, 0], [4, 6, 1]];
    let step = 0;
    const bpm = mode === 'menu' ? 92 : 70;
    const beat = 60 / bpm / 2;
    const playNote = (f: number, at: number, dur: number, amp: number, type: OscillatorType, cutoff: number) => {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = f;
      const flt = ctx.createBiquadFilter(); flt.type = 'lowpass'; flt.frequency.value = cutoff;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(amp, at + Math.min(0.08, dur * 0.3)); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
      o.connect(flt).connect(g).connect(this.music); o.start(at); o.stop(at + dur + 0.05);
    };
    const tick = () => {
      if (!this.ctx) return;
      const t = this.now() + 0.05;
      const chord = chords[Math.floor(step / 16) % chords.length];
      if (step % 16 === 0) for (const i of chord) { playNote(scale[i] / 2, t, beat * 16, 0.05, 'triangle', 1200); playNote(scale[i] / 2 * 1.003, t, beat * 16, 0.04, 'sawtooth', 700); }
      if (step % 8 === 0) playNote(scale[chord[0]] / 4, t, beat * 6, 0.12, 'sine', 400);
      if (mode === 'menu' || step % 2 === 0) {
        const pat = [0, 1, 2, 1, 2, 0, 1, 2];
        const n = chord[pat[step % 8]];
        playNote(scale[n] * (step % 16 < 8 ? 1 : 2), t, beat * 1.6, mode === 'menu' ? 0.05 : 0.025, 'sine', 4000);
      }
      if (mode === 'menu' && step % 4 === 2) {
        // Leichter Shaker
        const nn = this.noiseSrc(); const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7000;
        const g = ctx.createGain(); this.env(g, t, 0.002, 0.03, 0.05);
        nn.connect(f).connect(g).connect(this.music); nn.start(t); nn.stop(t + 0.1);
      }
      if (mode === 'menu' && step % 8 === 0) {
        const o = ctx.createOscillator(); o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.15);
        const g = ctx.createGain(); this.env(g, t, 0.002, 0.18, 0.18); o.connect(g).connect(this.music); o.start(t); o.stop(t + 0.25);
      }
      step++;
    };
    tick();
    this.musicTimer = window.setInterval(tick, beat * 1000);
  }
}

export const audio = new AudioEngine();
