// Third-Person-Kamera: Schulterperspektive, weiche Übergänge, Wandkollision, Zoom beim Zielen,
// Rückstoß mit teilweiser Erholung, Kamerawackeln; Sonderkameras für Luftschiff, Freifall, Zuschauer, Sieg.
import * as THREE from 'three';
import type { Actor } from '../entities/actor';
import type { CollisionWorld } from '../world/collision';
import { clamp, damp, dampAngle } from '../core/math';

export class CameraRig {
  readonly cam: THREE.PerspectiveCamera;
  yaw = 0;
  pitch = -0.1;
  private dist = 3.4;
  private shoulder = 0.55;
  private pivotY = 1.55;
  private fov = 78;
  private shakeT = 0;
  private shakeAmp = 0;
  private recoilPending = 0;
  private recoilAccum = 0;
  private sinceShot = 0;
  side = 1;
  baseFov = 78;
  shakeScale = 1;
  readonly aimOrigin = new THREE.Vector3();
  readonly aimDir = new THREE.Vector3();
  orbit = 0;

  constructor(aspect: number) {
    this.cam = new THREE.PerspectiveCamera(78, aspect, 0.1, 4500);
  }

  addRecoil(deg: number, yawDeg: number) {
    this.recoilPending += (deg * Math.PI) / 180;
    this.yaw -= (yawDeg * Math.PI) / 180 * 0.5;
    this.sinceShot = 0;
  }
  shake(amp: number, dur = 0.3) { this.shakeAmp = Math.max(this.shakeAmp, amp * this.shakeScale); this.shakeT = Math.max(this.shakeT, dur); }

  look(dx: number, dy: number) {
    this.yaw -= dx;
    this.pitch = clamp(this.pitch - dy, -1.35, 1.35);
  }

  /** Normale Spieler-Kamera */
  update(a: Actor, col: CollisionWorld, dt: number, opts: { ads: boolean; adsFov: number; scope: boolean; sprint: boolean }) {
    // Rückstoß einarbeiten
    const apply = this.recoilPending * (1 - Math.exp(-dt * 30));
    this.recoilPending -= apply;
    this.pitch = clamp(this.pitch + apply, -1.35, 1.35);
    this.recoilAccum += apply;
    this.sinceShot += dt;
    if (this.sinceShot > 0.18 && this.recoilAccum > 0) {
      const rec = Math.min(this.recoilAccum, this.recoilAccum * (1 - Math.exp(-dt * 6)) * 0.6 + 0.0005);
      this.pitch -= rec; this.recoilAccum -= rec / 0.6;
      if (this.recoilAccum < 0.0005) this.recoilAccum = 0;
    }

    const mode = a.mode;
    let tDist = 3.3, tShoulder = 0.62 * this.side, tPivot = a.crouch || a.slideT > 0 ? 1.15 : 1.55, tFov = this.baseFov;
    if (opts.ads) { tDist = opts.scope ? 0.3 : 1.75; tShoulder = (opts.scope ? 0.0 : 0.78) * this.side; tFov = opts.adsFov * (this.baseFov / 78); tPivot += opts.scope ? 0.1 : 0.12; }
    if (opts.sprint) { tDist = 3.8; tFov = this.baseFov + 6; }
    if (mode === 'freefall') { tDist = 7; tShoulder = 0; tPivot = 1.5; tFov = this.baseFov + 10; }
    if (mode === 'glide') { tDist = 6.5; tShoulder = 0; tPivot = 2.0; tFov = this.baseFov + 4; }
    if (mode === 'downed') { tDist = 3.4; tPivot = 0.9; }
    if (mode === 'swim') { tPivot = 0.6; }
    if (mode === 'emote') { tDist = 4.2; tShoulder = 0; }
    const k = opts.ads ? 22 : 9;
    this.dist = damp(this.dist, tDist, k, dt);
    this.shoulder = damp(this.shoulder, tShoulder, 10, dt);
    this.pivotY = damp(this.pivotY, tPivot, 10, dt);
    this.fov = damp(this.fov, tFov, opts.ads ? 20 : 8, dt);

    const pivot = new THREE.Vector3(a.pos.x, a.pos.y + this.pivotY, a.pos.z);
    if (mode === 'freefall') pivot.y += 0.6;
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const fwd = new THREE.Vector3(Math.sin(this.yaw) * cp, sp, Math.cos(this.yaw) * cp);
    const right = new THREE.Vector3(-Math.cos(this.yaw), 0, Math.sin(this.yaw));
    const shoulderPt = pivot.clone().addScaledVector(right, this.shoulder);
    shoulderPt.y += 0.18;
    // Kollision: von der Schulter zur Wunschposition
    let d = this.dist;
    const back = fwd.clone().negate();
    const hit = col.raycast(shoulderPt.x, shoulderPt.y, shoulderPt.z, back.x, back.y, back.z, d + 0.3, { ignoreWater: true });
    if (hit) d = Math.max(0.2, hit.t - 0.3);
    // Zwischen Pivot und Schulter ebenfalls prüfen (Kamera nicht in Wand neben dem Spieler)
    const sideHit = col.raycast(pivot.x, pivot.y + 0.18, pivot.z, right.x * Math.sign(this.shoulder || 1), 0, right.z * Math.sign(this.shoulder || 1), Math.abs(this.shoulder) + 0.25, { ignoreWater: true });
    if (sideHit) shoulderPt.copy(pivot).addScaledVector(right, Math.sign(this.shoulder) * Math.max(0, sideHit.t - 0.25)).setY(pivot.y + 0.18);
    const pos = shoulderPt.clone().addScaledVector(back, d);
    // Nicht unter Terrain/Wasser
    const g = col.hf.heightAt(pos.x, pos.z);
    if (pos.y < g + 0.3) pos.y = g + 0.3;
    this.cam.position.copy(pos);
    // Wackeln
    if (this.shakeT > 0) {
      this.shakeT -= dt;
      const s = this.shakeAmp * Math.max(0, this.shakeT) * 3;
      this.cam.position.x += (Math.random() - 0.5) * s; this.cam.position.y += (Math.random() - 0.5) * s; this.cam.position.z += (Math.random() - 0.5) * s;
      if (this.shakeT <= 0) this.shakeAmp = 0;
    }
    this.cam.lookAt(pos.clone().add(fwd));
    if (Math.abs(this.cam.fov - this.fov) > 0.01) { this.cam.fov = this.fov; this.cam.updateProjectionMatrix(); }
    this.aimOrigin.copy(pos);
    this.aimDir.copy(fwd);
  }

  /** Kamera, die um ein Ziel kreist (Luftschiff, Sieg, Zuschauer bei Tod). */
  orbitAround(target: THREE.Vector3, dist: number, height: number, dt: number, speed = 0.15, lookOffset = 0) {
    this.orbit += dt * speed;
    const x = target.x + Math.sin(this.orbit) * dist, z = target.z + Math.cos(this.orbit) * dist;
    this.cam.position.lerp(new THREE.Vector3(x, target.y + height, z), 1 - Math.exp(-dt * 3));
    this.cam.lookAt(target.x, target.y + lookOffset, target.z);
    if (Math.abs(this.cam.fov - this.baseFov) > 0.01) { this.cam.fov = damp(this.cam.fov, this.baseFov, 6, dt); this.cam.updateProjectionMatrix(); }
  }

  /** Zuschauer: folgt einem anderen Akteur über die Schulter. */
  follow(a: Actor, col: CollisionWorld, dt: number) {
    this.yaw = dampAngle(this.yaw, a.yaw, 6, dt);
    this.pitch = damp(this.pitch, a.pitch * 0.8 - 0.1, 6, dt);
    this.update(a, col, dt, { ads: false, adsFov: 70, scope: false, sprint: false });
  }

  resize(aspect: number) { this.cam.aspect = aspect; this.cam.updateProjectionMatrix(); }
}
