// Der "Schleier": sich verkleinernde sichere Zone mit Phasen, Ankündigung, Bewegung und steigendem Schaden.
import * as THREE from 'three';
import { Rng, lerp, clamp } from '../core/math';
import type { Heightfield } from '../world/heightfield';
import { bus } from '../core/events';

export interface StormPhase { wait: number; shrink: number; radius: number; damage: number }

export const STORM_PHASES: readonly StormPhase[] = [
  { wait: 80, shrink: 60, radius: 600, damage: 1 },
  { wait: 60, shrink: 50, radius: 380, damage: 2 },
  { wait: 50, shrink: 40, radius: 220, damage: 4 },
  { wait: 40, shrink: 35, radius: 125, damage: 6 },
  { wait: 30, shrink: 30, radius: 65, damage: 8 },
  { wait: 25, shrink: 25, radius: 28, damage: 10 },
  { wait: 20, shrink: 30, radius: 0, damage: 14 },
];

export class Storm {
  phase = 0;                  // Index der aktuellen Phase
  state: 'wait' | 'shrink' | 'done' = 'wait';
  timer = STORM_PHASES[0].wait;
  readonly cur = { x: 0, z: 0, r: 1250 };
  readonly from = { x: 0, z: 0, r: 1250 };
  readonly next = { x: 0, z: 0, r: STORM_PHASES[0].radius };
  private rng: Rng;
  readonly mesh: THREE.Mesh;
  private uniforms = { uTime: { value: 0 }, uColor: { value: new THREE.Color('#6a3ad8') }, uColor2: { value: new THREE.Color('#c04da8') } };
  timeScale = 1;

  constructor(private hf: Heightfield, seed: number) {
    this.rng = new Rng(seed);
    this.pickNext();
    const geo = new THREE.CylinderGeometry(1, 1, 1, 128, 8, true);
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, side: THREE.DoubleSide, depthWrite: false, fog: false,
      vertexShader: `varying vec2 vUv; varying vec3 vWorld; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position,1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `
        uniform float uTime; uniform vec3 uColor; uniform vec3 uColor2; varying vec2 vUv; varying vec3 vWorld;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
        float noise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),u.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x), u.y); }
        float fbm(vec2 p){ float s=0., a=.5; for(int i=0;i<5;i++){ s+=a*noise(p); p*=2.03; a*=.5; } return s; }
        void main(){
          vec2 p = vec2(vUv.x * 60.0, vWorld.y * 0.02);
          float n = fbm(p + vec2(uTime * 0.25, -uTime * 0.4));
          float n2 = fbm(p * 2.2 - vec2(uTime * 0.6, uTime * 0.2));
          vec3 col = mix(uColor, uColor2, n2 * 0.55);
          float bolt = smoothstep(0.92, 0.99, noise(vec2(vUv.x * 200.0, floor(uTime * 6.0)))) * smoothstep(0.6, 0.75, n);
          col += vec3(0.9, 0.8, 1.0) * bolt * 1.5;
          float a = 0.2 + n * 0.3;
          // Unten dichter, nach oben auslaufend
          a *= smoothstep(0.0, 0.02, vUv.y) * (1.0 - smoothstep(0.35, 1.0, vUv.y));
          // Aus großer Entfernung zurückhaltender, nah dran deutlich
          float dist = length(cameraPosition.xz - vWorld.xz);
          a *= mix(1.0, 0.35, smoothstep(120.0, 900.0, dist));
          gl_FragColor = vec4(col, a);
        }`,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.applyMesh();
  }

  private pickNext() {
    const ph = STORM_PHASES[Math.min(this.phase, STORM_PHASES.length - 1)];
    const maxOff = Math.max(0, this.cur.r - ph.radius);
    for (let i = 0; i < 40; i++) {
      const a = this.rng.range(0, Math.PI * 2), d = this.rng.range(0, Math.min(maxOff, this.phase === 0 ? 420 : maxOff)) * (i < 30 ? 1 : 0.3);
      const x = this.cur.x + Math.cos(a) * d, z = this.cur.z + Math.sin(a) * d;
      if (this.hf.heightAt(x, z) > 1 || i === 39) { this.next.x = x; this.next.z = z; this.next.r = ph.radius; return; }
    }
  }

  private applyMesh() {
    this.mesh.scale.set(Math.max(0.5, this.cur.r), 520, Math.max(0.5, this.cur.r));
    this.mesh.position.set(this.cur.x, 200, this.cur.z);
  }

  get damage() { return STORM_PHASES[Math.min(this.phase, STORM_PHASES.length - 1)].damage; }
  get phaseLabel() {
    if (this.state === 'done') return 'Letzte Zone';
    return this.state === 'wait' ? `Phase ${this.phase + 1}: Schleier zieht in` : `Phase ${this.phase + 1}: Schleier rückt vor`;
  }

  update(dt: number, t: number) {
    this.uniforms.uTime.value = t;
    if (this.state === 'done') return;
    this.timer -= dt * this.timeScale;
    if (this.state === 'wait' && this.timer <= 0) {
      this.state = 'shrink';
      this.timer = STORM_PHASES[this.phase].shrink;
      Object.assign(this.from, this.cur);
      bus.emit('storm:phase', { phase: this.phase + 1, label: 'Der Schleier rückt vor!' });
    } else if (this.state === 'shrink') {
      const ph = STORM_PHASES[this.phase];
      const f = clamp(1 - this.timer / ph.shrink, 0, 1);
      this.cur.x = lerp(this.from.x, this.next.x, f);
      this.cur.z = lerp(this.from.z, this.next.z, f);
      this.cur.r = lerp(this.from.r, this.next.r, f);
      if (this.timer <= 0) {
        Object.assign(this.cur, this.next);
        this.phase++;
        if (this.phase >= STORM_PHASES.length) { this.state = 'done'; this.cur.r = Math.max(0, this.cur.r); }
        else {
          this.state = 'wait';
          this.timer = STORM_PHASES[this.phase].wait;
          this.pickNext();
          bus.emit('storm:phase', { phase: this.phase + 1, label: 'Neue Zone markiert' });
        }
      }
    }
    this.applyMesh();
  }

  isInside(x: number, z: number, margin = 0) { return Math.hypot(x - this.cur.x, z - this.cur.z) < this.cur.r - margin; }
  distOutside(x: number, z: number) { return Math.hypot(x - this.cur.x, z - this.cur.z) - this.cur.r; }
  /** Restzeit bis zum nächsten Ereignis (für HUD) */
  get timeLeft() { return Math.max(0, this.timer / this.timeScale); }
}
