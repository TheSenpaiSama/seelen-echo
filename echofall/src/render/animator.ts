// Prozeduraler Animator: Fortbewegung (Gehen, Rennen, Sprinten, Ducken, Rutschen, Springen, Freier Fall,
// Gleiten, Schwimmen, Klettern, Kriechen), Waffenhaltung per Zwei-Knochen-IK, Nachladen, Rückstoß,
// Heilen, Werfen, Nahkampf und Emotes. Alle Werte werden weich überblendet.
import * as THREE from 'three';
import type { CharacterModel } from './character';
import type { WeaponModel } from './weaponModels';
import type { EmoteAnim } from '../data/cosmetics';
import { clamp, wrapAngle } from '../core/math';

export type MoveMode = 'ground' | 'freefall' | 'glide' | 'swim' | 'climb' | 'slide' | 'downed' | 'dead' | 'emote' | 'mantle' | 'bus';
export type HoldType = 'rifle' | 'pistol' | 'launcher' | 'melee' | 'item' | 'throw' | 'none';

export interface AnimInput {
  mode: MoveMode;
  speed: number;          // horizontale Geschwindigkeit m/s
  moveYaw: number;        // Weltrichtung der Bewegung
  aimYaw: number;         // Blickrichtung (Wurzel-Rotation)
  aimPitch: number;
  crouch: boolean;
  sprint: boolean;
  grounded: boolean;
  vy: number;
  hold: HoldType;
  ads: boolean;
  reloadT: number;        // -1 = kein Nachladen, sonst 0..1
  reloadKind: 'mag' | 'shell' | 'cylinder' | 'single';
  cycleT: number;         // Repetier-/Pumpbewegung 0..1, -1 = keine
  kick: number;           // Rückstoßimpuls 0..1
  equipT: number;         // 0..1 (1 = fertig)
  useT: number;           // Verbrauchsgegenstand 0..1, -1 = keiner
  throwT: number;         // 0..1 Wurf, -1 = keiner
  meleeT: number;         // 0..1 Schlag, -1 = keiner
  chargeT: number;        // 0..1 Aufladen (Echo-Lanze)
  emote: EmoteAnim | null;
  emoteT: number;
  deadT: number;
  mantleT: number;
  lowered: boolean;       // Waffe gesenkt (Sprint, Interaktion)
}

export function defaultAnimInput(): AnimInput {
  return {
    mode: 'ground', speed: 0, moveYaw: 0, aimYaw: 0, aimPitch: 0, crouch: false, sprint: false, grounded: true, vy: 0,
    hold: 'none', ads: false, reloadT: -1, reloadKind: 'mag', cycleT: -1, kick: 0, equipT: 1, useT: -1, throwT: -1, meleeT: -1, chargeT: 0,
    emote: null, emoteT: 0, deadT: 0, mantleT: 0, lowered: false,
  };
}

const _v = new THREE.Vector3(), _u = new THREE.Vector3(), _n = new THREE.Vector3(), _f = new THREE.Vector3(), _e = new THREE.Vector3();
const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();

/** Analytische Zwei-Knochen-IK im Raum des Elternknochens (Brust). */
function solveArm(upper: THREE.Object3D, fore: THREE.Object3D, shoulder: THREE.Vector3, target: THREE.Vector3, a: number, b: number, pole: THREE.Vector3, blend: number) {
  _v.subVectors(target, shoulder);
  let d = _v.length();
  if (d < 1e-4) return;
  _v.divideScalar(d);
  d = clamp(d, Math.abs(a - b) + 0.01, (a + b) * 0.999);
  const cosA = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1);
  const sinA = Math.sqrt(1 - cosA * cosA);
  _n.copy(pole).addScaledVector(_v, -pole.dot(_v));
  if (_n.lengthSq() < 1e-6) _n.set(0, -1, 0).addScaledVector(_v, -_v.y);
  _n.normalize();
  _u.copy(_v).multiplyScalar(cosA).addScaledVector(_n, sinA).normalize();
  _e.copy(shoulder).addScaledVector(_u, a);
  _f.copy(_v).multiplyScalar(d).add(shoulder).sub(_e).normalize();
  _y.copy(_u).negate();
  _z.copy(_f).addScaledVector(_u, -_f.dot(_u));
  if (_z.lengthSq() < 1e-6) _z.copy(_n);
  _z.normalize();
  _x.crossVectors(_y, _z);
  _m.makeBasis(_x, _y, _z);
  _q.setFromRotationMatrix(_m);
  upper.quaternion.slerp(_q, blend);
  const bend = -Math.acos(clamp(_f.dot(_u), -1, 1));
  _q.setFromAxisAngle(_x.set(1, 0, 0), bend);
  fore.quaternion.slerp(_q, blend);
}

interface Pose { [bone: string]: [number, number, number] }

export class Animator {
  private phase = 0;
  private t = 0;
  private sm = { crouch: 0, run: 0, air: 0, aim: 0, lowered: 0, legYaw: 0, freefall: 0, glide: 0, swim: 0, ads: 0, hold: 0 };
  private model: CharacterModel;
  weapon: WeaponModel | null = null;
  private shoulderL = new THREE.Vector3();
  private shoulderR = new THREE.Vector3();
  private poleL = new THREE.Vector3(0.6, -0.8, -0.4);
  private poleR = new THREE.Vector3(-0.6, -0.8, -0.4);
  private tmpT = new THREE.Vector3();
  private magHome = new THREE.Vector3();
  private pumpHome = new THREE.Vector3();
  private boltHome = new THREE.Vector3();

  constructor(model: CharacterModel) {
    this.model = model;
    this.shoulderL.copy(model.bones.upperArmL.position);
    this.shoulderR.copy(model.bones.upperArmR.position);
  }

  setWeapon(w: WeaponModel | null) {
    const sock = this.model.weaponSocket;
    if (this.weapon) sock.remove(this.weapon.root);
    this.weapon = w;
    if (w) {
      sock.add(w.root);
      // Blobs tragen ihre Waffen etwas größer (bezogen auf das verkleinerte Skelett)
      w.root.scale.setScalar(this.model.blob ? 0.8 / (0.62 * this.model.dims.headY) : 1 / this.model.design.height);
      if (w.mag) this.magHome.copy(w.mag.position);
      if (w.pump) this.pumpHome.copy(w.pump.position);
      if (w.bolt) this.boltHome.copy(w.bolt.position);
    }
  }

  update(dt: number, a: AnimInput) {
    this.t += dt;
    const b = this.model.bones;
    const k = 1 - Math.exp(-dt * 12);
    const ks = 1 - Math.exp(-dt * 6);
    const sm = this.sm;
    sm.crouch += ((a.crouch && a.mode === 'ground' ? 1 : 0) - sm.crouch) * k;
    sm.run += (clamp(a.speed / 6.5, 0, 1.4) - sm.run) * k;
    sm.air += ((a.mode === 'ground' && !a.grounded ? 1 : 0) - sm.air) * k;
    sm.freefall += ((a.mode === 'freefall' || a.mode === 'bus' ? 1 : 0) - sm.freefall) * ks;
    sm.glide += ((a.mode === 'glide' ? 1 : 0) - sm.glide) * ks;
    sm.swim += ((a.mode === 'swim' ? 1 : 0) - sm.swim) * ks;
    sm.ads += ((a.ads ? 1 : 0) - sm.ads) * (1 - Math.exp(-dt * 16));
    sm.lowered += ((a.lowered || a.sprint ? 1 : 0) - sm.lowered) * k;

    // Wurzel: Blickrichtung
    this.model.root.rotation.y = a.aimYaw;
    // Bein-Ausrichtung relativ zum Oberkörper (Seitwärts-/Rückwärtslaufen)
    let rel = a.speed > 0.3 ? wrapAngle(a.moveYaw - a.aimYaw) : 0;
    let dirSign = 1;
    if (Math.abs(rel) > Math.PI * 0.6) { rel = wrapAngle(rel - Math.PI); dirSign = -1; }
    rel = clamp(rel, -1.0, 1.0);
    sm.legYaw += (rel - sm.legYaw) * k;

    // Schrittphase über zurückgelegte Strecke
    const stride = 1.35 + sm.run * 0.9;
    this.phase += (a.speed * dt * Math.PI * 2 * dirSign) / (stride * 2) * 2;
    const p = this.phase;
    const pose: Pose = {};
    const set = (n: string, x: number, y = 0, z = 0) => { pose[n] = [x, y, z]; };

    // Grundpose
    ['hips', 'spine', 'chest', 'neck', 'head', 'upperArmL', 'foreArmL', 'handL', 'upperArmR', 'foreArmR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'].forEach((n) => set(n, 0, 0, 0));
    let hipsY = 0.92, bodyPitch = 0, bodyRoll = 0, bodyYawSpin = 0, bodyY = 0;

    const moving = clamp(a.speed / 1.5, 0, 1);
    const amp = (0.45 + sm.run * 0.35) * moving * (1 - sm.crouch * 0.35);
    const knee = (0.5 + sm.run * 0.7) * moving;

    // ---------------- Fortbewegung am Boden
    const legs = (bend = 0) => {
      const sL = Math.sin(p), sR = Math.sin(p + Math.PI);
      const cL = Math.cos(p), cR = Math.cos(p + Math.PI);
      set('thighL', -amp * sL - bend, sm.legYaw * 0.3, 0.03);
      set('thighR', -amp * sR - bend, sm.legYaw * 0.3, -0.03);
      set('shinL', knee * Math.max(0, cL * dirSign) + 0.08 + bend * 1.7);
      set('shinR', knee * Math.max(0, cR * dirSign) + 0.08 + bend * 1.7);
      set('footL', amp * sL * 0.4 - bend * 0.7);
      set('footR', amp * sR * 0.4 - bend * 0.7);
      hipsY = 0.92 - bend * 0.3 - Math.abs(Math.cos(p)) * 0.035 * moving * (1 + sm.run);
    };

    switch (a.mode) {
      case 'ground':
      case 'emote':
      case 'mantle':
      default: {
        legs(sm.crouch * 0.9);
        // Vorlage beim Rennen, Ducken
        bodyPitch = 0;
        set('spine', sm.run * 0.12 + sm.crouch * 0.25, -sm.legYaw * 0.5, 0);
        set('hips', 0, sm.legYaw * 0.6, Math.sin(p) * 0.05 * moving);
        // Sprung / Fall
        if (sm.air > 0.01) {
          const up = a.vy > 0 ? 1 : 0;
          pose.thighL[0] = pose.thighL[0] * (1 - sm.air) + (-0.9 + up * 0.3) * sm.air;
          pose.thighR[0] = pose.thighR[0] * (1 - sm.air) + (-0.3) * sm.air;
          pose.shinL[0] = pose.shinL[0] * (1 - sm.air) + 1.1 * sm.air;
          pose.shinR[0] = pose.shinR[0] * (1 - sm.air) + 0.7 * sm.air;
        }
        break;
      }
      case 'slide': {
        hipsY = 0.45;
        bodyPitch = -0.55;
        set('thighL', -1.35); set('shinL', 0.15);
        set('thighR', -0.6); set('shinR', 1.6);
        set('spine', 0.35);
        set('upperArmL', -0.2, 0, 0.7);
        break;
      }
      case 'freefall':
      case 'bus': {
        hipsY = 0.92;
        bodyPitch = a.mode === 'bus' ? 0 : 1.25 + Math.sin(this.t * 3) * 0.03;
        const fl = Math.sin(this.t * 9) * 0.08;
        set('upperArmL', -0.4, 0, 1.35 + fl); set('foreArmL', -0.5);
        set('upperArmR', -0.4, 0, -1.35 - fl); set('foreArmR', -0.5);
        set('thighL', 0.15, 0, 0.25); set('shinL', 0.8 + fl);
        set('thighR', 0.15, 0, -0.25); set('shinR', 0.8 - fl);
        set('head', -0.9);
        if (a.mode === 'bus') { set('upperArmL', 0, 0, 0.1); set('upperArmR', 0, 0, -0.1); set('thighL', -1.5); set('thighR', -1.5); set('shinL', 1.5); set('shinR', 1.5); hipsY = 0.5; set('head', 0); }
        break;
      }
      case 'glide': {
        const sw = Math.sin(this.t * 2) * 0.12;
        set('upperArmL', -2.9, 0, 0.25); set('foreArmL', -0.2);
        set('upperArmR', -2.9, 0, -0.25); set('foreArmR', -0.2);
        set('thighL', -0.3 + sw); set('shinL', 0.5);
        set('thighR', -0.1 - sw); set('shinR', 0.3);
        bodyPitch = 0.15;
        break;
      }
      case 'swim': {
        hipsY = 0.92; bodyPitch = 1.1;
        const s = this.t * 4;
        set('upperArmL', -1.5 + Math.sin(s) * 1.2, 0, 0.4); set('foreArmL', -0.4);
        set('upperArmR', -1.5 + Math.sin(s + Math.PI) * 1.2, 0, -0.4); set('foreArmR', -0.4);
        set('thighL', Math.sin(s * 2) * 0.35); set('thighR', Math.sin(s * 2 + Math.PI) * 0.35);
        set('shinL', 0.3); set('shinR', 0.3);
        set('head', -0.8);
        break;
      }
      case 'climb': {
        const c = this.t * 6 * clamp(a.speed + 0.2, 0, 1.5);
        set('upperArmL', -2.6 + Math.sin(c) * 0.35, 0, 0.15); set('foreArmL', -0.7);
        set('upperArmR', -2.6 + Math.sin(c + Math.PI) * 0.35, 0, -0.15); set('foreArmR', -0.7);
        set('thighL', -1.0 + Math.sin(c + Math.PI) * 0.4); set('shinL', 1.3);
        set('thighR', -1.0 + Math.sin(c) * 0.4); set('shinR', 1.3);
        break;
      }
      case 'downed': {
        hipsY = 0.28; bodyPitch = 1.35;
        const c = p * 0.8;
        set('upperArmL', -2.2 + Math.sin(c) * 0.5, 0, 0.3); set('foreArmL', -0.9);
        set('upperArmR', -2.2 + Math.sin(c + Math.PI) * 0.5, 0, -0.3); set('foreArmR', -0.9);
        set('thighL', Math.sin(c + Math.PI) * 0.3, 0, 0.2); set('shinL', 0.6);
        set('thighR', Math.sin(c) * 0.3, 0, -0.2); set('shinR', 0.6);
        set('head', -1.0);
        break;
      }
      case 'dead': {
        const t = clamp(a.deadT / 0.7, 0, 1);
        const e = 1 - (1 - t) * (1 - t);
        bodyPitch = -1.5 * e;
        hipsY = 0.92 - 0.72 * e;
        set('upperArmL', -0.3 * e, 0, 1.2 * e); set('upperArmR', -0.3 * e, 0, -1.2 * e);
        set('thighL', -0.3 * e, 0, 0.2 * e); set('thighR', -0.1 * e, 0, -0.25 * e);
        set('shinL', 0.4 * e); set('shinR', 0.2 * e);
        set('head', 0.3 * e, 0.4 * e);
        break;
      }
    }

    // ---------------- Emotes
    let emoteArms = false;
    if (a.mode === 'emote' && a.emote) {
      emoteArms = true;
      const t = a.emoteT;
      switch (a.emote) {
        case 'wave':
          set('upperArmR', -2.7, 0, -0.35 + Math.sin(t * 8) * 0.25); set('foreArmR', -0.3, 0, Math.sin(t * 8) * 0.4);
          set('upperArmL', 0.05, 0, 0.12); set('head', 0, 0, Math.sin(t * 4) * 0.08);
          break;
        case 'hop': {
          const h = Math.abs(Math.sin(t * 5));
          bodyY = h * 0.25;
          set('upperArmL', -2.4 + Math.sin(t * 10) * 0.4, 0, 0.5); set('upperArmR', -2.4 + Math.sin(t * 10 + Math.PI) * 0.4, 0, -0.5);
          set('thighL', -0.4 * h); set('shinL', 0.8 * h); set('thighR', -0.2 * (1 - h)); set('shinR', 0.5 * (1 - h));
          bodyYawSpin = Math.sin(t * 2.5) * 0.4;
          break;
        }
        case 'robot': {
          const s = Math.floor(t * 4) % 4;
          set('upperArmL', s % 2 ? -1.57 : 0, 0, 0.1); set('foreArmL', s < 2 ? -1.57 : 0);
          set('upperArmR', s % 2 ? 0 : -1.57, 0, -0.1); set('foreArmR', s < 2 ? 0 : -1.57);
          set('head', 0, (s - 1.5) * 0.4, 0);
          bodyYawSpin = Math.floor(t * 2) % 2 ? 0.3 : -0.3;
          break;
        }
        case 'cheer':
          set('upperArmL', -2.9 + Math.sin(t * 9) * 0.2, 0, 0.35); set('upperArmR', -2.9 + Math.sin(t * 9 + 1) * 0.2, 0, -0.35);
          set('foreArmL', -0.2); set('foreArmR', -0.2);
          bodyY = Math.abs(Math.sin(t * 4.5)) * 0.12; set('head', -0.3);
          break;
        case 'flex':
          set('upperArmL', -0.1, 0, 1.5); set('foreArmL', -1.9 - Math.sin(t * 5) * 0.2, 0, 0);
          set('upperArmR', -0.1, 0, -1.5); set('foreArmR', -1.9 - Math.sin(t * 5 + 1) * 0.2, 0, 0);
          set('spine', -0.1); set('head', -0.2);
          break;
        case 'spin':
          bodyYawSpin = t * 7;
          set('upperArmL', -0.2, 0, 1.4); set('upperArmR', -0.2, 0, -1.4);
          set('thighL', -0.4); set('shinL', 0.9);
          break;
        case 'sit':
          hipsY = 0.25;
          set('thighL', -1.5, 0.5, 0.3); set('shinL', 1.9, 0, 0); set('thighR', -1.5, -0.5, -0.3); set('shinR', 1.9);
          set('upperArmL', -0.4, 0, 0.3); set('foreArmL', -1); set('upperArmR', -0.4, 0, -0.3); set('foreArmR', -1);
          set('spine', 0.15); set('head', Math.sin(t * 0.7) * 0.15, Math.sin(t * 0.4) * 0.4, 0);
          break;
        case 'laugh':
          set('spine', 0.5 + Math.sin(t * 14) * 0.06); set('head', -0.4 + Math.sin(t * 14) * 0.1);
          set('upperArmL', -0.6, 0, 0.4); set('foreArmL', -1.6); set('upperArmR', -0.6, 0, -0.4); set('foreArmR', -1.6);
          break;
      }
    }

    // ---------------- Oberkörper: Zielen nach oben/unten
    const pitch = clamp(a.aimPitch, -1.3, 1.3);
    const upright = a.mode === 'ground' || a.mode === 'slide';
    if (upright && a.hold !== 'none') {
      pose.spine[0] += -pitch * 0.3;
      pose.chest[0] += -pitch * 0.35;
      pose.head[0] += -pitch * 0.35;
    } else if (a.mode === 'ground') {
      pose.head[0] += -pitch * 0.5;
    }

    // ---------------- Arme: Waffe (IK) oder freie Animation
    const armsFree = !emoteArms && (a.hold === 'none' || !(a.mode === 'ground' || a.mode === 'slide' || a.mode === 'mantle'));
    if (armsFree && (a.mode === 'ground')) {
      const sw = amp * 0.9;
      set('upperArmL', Math.sin(p) * sw * 0.9, 0, 0.12 + sm.run * 0.05); set('foreArmL', -0.25 - sm.run * 0.9);
      set('upperArmR', Math.sin(p + Math.PI) * sw * 0.9, 0, -0.12 - sm.run * 0.05); set('foreArmR', -0.25 - sm.run * 0.9);
      if (sm.air > 0.3) { set('upperArmL', -0.6, 0, 0.9); set('upperArmR', -0.6, 0, -0.9); }
    }

    // Anwenden (gedämpft)
    const bones = b as unknown as Record<string, THREE.Object3D>;
    const blend = 1 - Math.exp(-dt * 18);
    for (const [name, [x, y, z]] of Object.entries(pose)) {
      const bone = bones[name];
      _q.setFromEuler(new THREE.Euler(x, y, z, 'XYZ'));
      bone.quaternion.slerp(_q, blend);
    }
    b.hips.position.y += (hipsY - b.hips.position.y) * blend;
    b.body.rotation.x += (bodyPitch - b.body.rotation.x) * (1 - Math.exp(-dt * 8));
    b.body.rotation.z += (bodyRoll - b.body.rotation.z) * blend;
    b.body.rotation.y = bodyYawSpin;
    b.body.position.y += ((bodyPitch > 0.6 ? 0.9 : 0) + bodyY - b.body.position.y) * blend;

    // Gleiter-Sichtbarkeit
    this.model.glider.visible = a.mode === 'glide';
    if (this.model.glider.visible) this.model.glider.rotation.z = Math.sin(this.t * 1.5) * 0.06;

    // ---------------- Waffe & IK
    const w = this.weapon;
    const sock = this.model.weaponSocket;
    const holdingGun = (a.hold === 'rifle' || a.hold === 'pistol' || a.hold === 'launcher') && !armsFree && !emoteArms;
    sock.visible = holdingGun;
    if (holdingGun && w) {
      const ads = sm.ads, low = sm.lowered * (1 - ads);
      const equip = clamp(a.equipT, 0, 1);
      let sx = -0.13, sy = 0.16, sz = 0.3, rx = 0, ry = 0, rz = 0;
      if (a.hold === 'pistol') { sx = -0.08; sy = 0.2; sz = 0.48; }
      if (a.hold === 'launcher') { sx = -0.2; sy = 0.34; sz = 0.12; }
      // Zielen über Kimme
      sx += (-0.02 - sx) * ads * (a.hold === 'launcher' ? 0.4 : 0.85);
      sy += (0.27 - sy) * ads * (a.hold === 'launcher' ? 0.2 : 1);
      sz += (a.hold === 'pistol' ? 0.05 : 0.04) * ads;
      // Gesenkt (Sprint)
      sy -= low * 0.14; sz -= low * 0.05; rx += low * 0.75; ry += low * -0.6; rz += low * 0.3;
      // Ausrüsten
      sy -= (1 - equip) * 0.3; rx += (1 - equip) * 1.0;
      // Rückstoß
      sz -= a.kick * 0.07; rx -= a.kick * 0.22; sy += a.kick * 0.015;
      // Atmen / Laufschwanken
      const bob = Math.sin(p * 2) * 0.01 * moving + Math.sin(this.t * 1.6) * 0.004;
      sy += bob;
      // Nachladen: Waffe leicht kippen
      const rl = a.reloadT >= 0 ? Math.sin(Math.PI * clamp(a.reloadT, 0, 1)) : 0;
      rz += rl * 0.5; rx += rl * 0.15; sy -= rl * 0.05;
      // Aufladen (Echo-Lanze): Zittern
      if (a.chargeT > 0) { sx += (Math.random() - 0.5) * 0.004 * a.chargeT; sy += (Math.random() - 0.5) * 0.004 * a.chargeT; }
      if (this.model.blob) { sx = sx * 0.5 - 0.5; sy = sy * 0.6 - 0.08; sz += 0.24; }
      sock.position.set(sx, sy, sz);
      sock.rotation.set(rx, ry, rz);
      sock.updateMatrix();

      // Bewegliche Teile
      if (w.mag) {
        w.mag.position.copy(this.magHome);
        w.mag.visible = true;
        if (a.reloadT >= 0 && a.reloadKind === 'mag') {
          const t = a.reloadT;
          if (t > 0.2 && t < 0.42) w.mag.position.y -= (t - 0.2) * 1.6;
          else if (t >= 0.42 && t < 0.5) w.mag.visible = false;
          else if (t >= 0.5 && t < 0.72) w.mag.position.y -= (0.72 - t) * 1.2;
        }
      }
      if (w.pump) {
        w.pump.position.copy(this.pumpHome);
        if (a.cycleT >= 0) w.pump.position.z -= Math.sin(Math.PI * a.cycleT) * 0.1;
      }
      if (w.bolt) {
        w.bolt.position.copy(this.boltHome);
        if (a.cycleT >= 0) { w.bolt.position.z -= Math.sin(Math.PI * a.cycleT) * 0.06; w.bolt.rotation.z = Math.sin(Math.PI * a.cycleT) * 0.9; }
        else w.bolt.rotation.z = 0;
      }
      if (w.cylinder) {
        if (a.reloadT >= 0) { w.cylinder.position.x = Math.sin(Math.PI * a.reloadT) * 0.05; w.cylinder.rotation.z = a.reloadT * 6; }
        else { w.cylinder.position.x = 0; }
      }
      if (w.charge) {
        const s = 0.6 + a.chargeT * 1.4 + Math.sin(this.t * 20) * 0.1 * a.chargeT;
        w.charge.scale.setScalar(s);
      }

      // IK-Ziele im Brustraum
      const targetR = this.tmpT.set(sx, sy - 0.02, sz - 0.02);
      solveArm(b.upperArmR, b.foreArmR, this.shoulderR, targetR, 0.29, 0.32, this.poleR, 1);
      // Linke Hand zum Vordergriff (bzw. zum Magazin beim Nachladen)
      const fg = _v.copy(w.foregrip.position);
      if (a.reloadT >= 0) {
        const t = a.reloadT;
        const magP = w.mag ? _u.copy(w.mag.position) : _u.set(0, 0, 0.15);
        magP.y -= 0.05;
        let blendT = 0;
        if (a.reloadKind === 'mag') blendT = t < 0.2 ? t / 0.2 : t < 0.8 ? 1 : 1 - (t - 0.8) / 0.2;
        else if (a.reloadKind === 'shell') { blendT = 0.5 + Math.sin(this.t * 10) * 0.5; magP.set(0.05, 0.06, 0.1); }
        else blendT = Math.sin(Math.PI * t);
        if (a.reloadKind === 'mag' && t > 0.25 && t < 0.55) magP.y -= 0.2 * Math.sin(Math.PI * (t - 0.25) / 0.3);
        fg.lerp(magP, clamp(blendT, 0, 1));
      } else if (a.cycleT >= 0 && w.pump) {
        fg.z -= Math.sin(Math.PI * a.cycleT) * 0.1;
      }
      w.root.updateMatrix();
      fg.applyMatrix4(w.root.matrix).applyMatrix4(sock.matrix);
      if (a.hold === 'pistol' && a.reloadT < 0) fg.set(sx + 0.03, sy - 0.05, sz - 0.02);
      solveArm(b.upperArmL, b.foreArmL, this.shoulderL, fg, 0.29, 0.32, this.poleL, 1);
    } else if (!armsFree && !emoteArms && a.mode === 'ground') {
      // Gegenstände in der Hand: Werkzeug, Heilung, Wurf
      if (a.hold === 'melee') {
        const m = a.meleeT;
        if (m >= 0) {
          const wind = m < 0.3 ? m / 0.3 : 1 - (m - 0.3) / 0.7;
          set('upperArmR', -0.6 - wind * 2.0, 0.2, -0.3 - wind * 0.3);
          set('foreArmR', -0.4 - wind * 0.8);
          if (m >= 0.3) { set('upperArmR', -2.6 + (m - 0.3) * 3.4, 0.4, -0.4); set('foreArmR', -0.2); }
          set('spine', 0.1, wind * 0.4 - (m > 0.3 ? 0.4 : 0), 0);
        } else {
          set('upperArmR', -0.5 + Math.sin(p + Math.PI) * amp * 0.4, 0, -0.25); set('foreArmR', -1.2);
        }
        set('upperArmL', Math.sin(p) * amp * 0.8, 0, 0.15); set('foreArmL', -0.4);
      } else if (a.hold === 'item') {
        const u = a.useT >= 0 ? a.useT : 0;
        set('upperArmR', -1.1 - (a.useT >= 0 ? Math.sin(u * Math.PI * 6) * 0.15 : 0), 0, -0.2); set('foreArmR', -1.6);
        set('upperArmL', a.useT >= 0 ? -0.9 : 0.1, 0, 0.2); set('foreArmL', a.useT >= 0 ? -1.4 : -0.3);
      } else if (a.hold === 'throw') {
        const t = a.throwT;
        if (t >= 0) {
          if (t < 0.6) { set('upperArmR', -2.8, -0.3, -0.5); set('foreArmR', -1.4 * (t / 0.6)); set('upperArmL', -1.4, 0, 0.5); }
          else { const f = (t - 0.6) / 0.4; set('upperArmR', -2.8 + f * 2.2, 0.3, -0.3); set('foreArmR', -0.2); set('upperArmL', -0.4, 0, 0.3); }
        } else { set('upperArmR', -0.9, 0, -0.25); set('foreArmR', -1.3); set('upperArmL', 0, 0, 0.15); set('foreArmL', -0.3); }
      }
      for (const n of ['upperArmR', 'foreArmR', 'upperArmL', 'foreArmL', 'spine']) {
        const [x, y, z] = pose[n];
        _q.setFromEuler(new THREE.Euler(x, y, z, 'XYZ'));
        bones[n].quaternion.slerp(_q, blend);
      }
    }
  }
}
