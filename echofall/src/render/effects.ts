// Effektsystem mit Objekt-Pools: Partikel (additiv & Rauch), Leuchtspuren, Hülsen, Einschlagsdecals, Lichtblitze, Schockwellen.
import * as THREE from 'three';
import { Tex } from './textures';
import type { CollisionWorld, SurfaceMat } from '../world/collision';
import { Rng } from '../core/math';

interface P { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; size: number; grow: number; r: number; g: number; b: number; a: number; drag: number; grav: number }

class ParticleLayer {
  readonly points: THREE.Points;
  private ps: P[] = [];
  private pos: Float32Array; private col: Float32Array; private alpha: Float32Array; private size: Float32Array;
  constructor(private cap: number, additive: boolean, tex: THREE.Texture) {
    this.pos = new Float32Array(cap * 3); this.col = new Float32Array(cap * 3); this.alpha = new Float32Array(cap); this.size = new Float32Array(cap);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.ShaderMaterial({
      uniforms: { uTex: { value: tex }, uScale: { value: 600 } },
      vertexShader: `attribute float alpha; attribute float size; attribute vec3 color; varying float vA; varying vec3 vC;
        uniform float uScale;
        void main(){ vA = alpha; vC = color; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv; gl_PointSize = size * uScale / max(0.1, -mv.z); }`,
      fragmentShader: `uniform sampler2D uTex; varying float vA; varying vec3 vC;
        void main(){ vec4 t = texture2D(uTex, gl_PointCoord); gl_FragColor = vec4(vC * t.rgb, t.a * vA); if (gl_FragColor.a < 0.01) discard; }`,
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 5 : 4;
  }
  setScale(s: number) { (this.points.material as THREE.ShaderMaterial).uniforms.uScale.value = s; }
  spawn(p: P) { if (this.ps.length < this.cap) this.ps.push(p); else this.ps[Math.floor(Math.random() * this.cap)] = p; }
  update(dt: number) {
    let n = 0;
    for (let i = 0; i < this.ps.length; i++) {
      const p = this.ps[i];
      p.life -= dt;
      if (p.life <= 0) continue;
      p.vx *= 1 - p.drag * dt; p.vy *= 1 - p.drag * dt; p.vz *= 1 - p.drag * dt;
      p.vy -= p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.size += p.grow * dt;
      this.ps[n++] = p;
      const k = n - 1;
      this.pos[k * 3] = p.x; this.pos[k * 3 + 1] = p.y; this.pos[k * 3 + 2] = p.z;
      this.col[k * 3] = p.r; this.col[k * 3 + 1] = p.g; this.col[k * 3 + 2] = p.b;
      const t = p.life / p.max;
      this.alpha[k] = p.a * Math.min(1, t * 3) * Math.min(1, (1 - t) * 8 + 0.2);
      this.size[k] = Math.max(0, p.size);
    }
    this.ps.length = n;
    const g = this.points.geometry;
    g.setDrawRange(0, n);
    for (const k of ['position', 'color', 'alpha', 'size']) (g.attributes[k] as THREE.BufferAttribute).needsUpdate = true;
  }
  get count() { return this.ps.length; }
}

interface Tracer { ax: number; ay: number; az: number; bx: number; by: number; bz: number; life: number; max: number; r: number; g: number; b: number }
interface Shell { x: number; y: number; z: number; vx: number; vy: number; vz: number; rx: number; ry: number; life: number; size: number; rest: boolean }

const MAT_IMPACT: Partial<Record<SurfaceMat, [string, string]>> = {
  grass: ['#7a6a4a', '#5f8a3a'], dirt: ['#8a6a4a', '#6b5038'], sand: ['#e8d29c', '#d1b47a'], stone: ['#bdb6aa', '#8d877c'], wood: ['#c49a6c', '#8a5a32'],
  metal: ['#ffd27a', '#ffffff'], concrete: ['#d0d0d0', '#a0a0a0'], water: ['#e8f6ff', '#9fd3ff'], snow: ['#ffffff', '#e6edf5'], mud: ['#5a4a32', '#4a3a28'],
};

export class Effects {
  readonly group = new THREE.Group();
  private add: ParticleLayer;
  private smoke: ParticleLayer;
  private tracers: Tracer[] = [];
  private tracerLines: THREE.LineSegments;
  private tracerPos = new Float32Array(600 * 6);
  private tracerCol = new Float32Array(600 * 6);
  private shells: Shell[] = [];
  private shellMesh: THREE.InstancedMesh;
  private decals: THREE.InstancedMesh;
  private decalIdx = 0;
  private flashes: { light: THREE.PointLight; t: number; max: number; i: number }[] = [];
  private rings: { mesh: THREE.Mesh; t: number; max: number; r: number }[] = [];
  private rng = new Rng(77);
  private tmpM = new THREE.Matrix4();
  private tmpQ = new THREE.Quaternion();
  private tmpS = new THREE.Vector3();
  private tmpP = new THREE.Vector3();
  emitters: { x: number; y: number; z: number; rate: number; color: string; acc: number }[] = [];

  constructor(private col: CollisionWorld) {
    this.add = new ParticleLayer(3000, true, Tex.spark());
    this.smoke = new ParticleLayer(2500, false, Tex.smoke());
    this.group.add(this.add.points, this.smoke.points);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.tracerPos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.tracerCol, 3).setUsage(THREE.DynamicDrawUsage));
    this.tracerLines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.tracerLines.frustumCulled = false;
    this.group.add(this.tracerLines);
    const sg = new THREE.CylinderGeometry(0.012, 0.012, 0.05, 6);
    sg.rotateZ(Math.PI / 2);
    this.shellMesh = new THREE.InstancedMesh(sg, new THREE.MeshStandardMaterial({ color: 0xd8b45a, metalness: 0.8, roughness: 0.3 }), 160);
    this.shellMesh.count = 0;
    this.shellMesh.frustumCulled = false;
    this.group.add(this.shellMesh);
    const dg = new THREE.PlaneGeometry(0.16, 0.16);
    const dm = new THREE.MeshBasicMaterial({ map: Tex.softDot(), color: 0x1a1a1a, transparent: true, opacity: 0.75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
    this.decals = new THREE.InstancedMesh(dg, dm, 300);
    this.decals.count = 0;
    this.decals.frustumCulled = false;
    this.group.add(this.decals);
    for (let i = 0; i < 4; i++) {
      const l = new THREE.PointLight('#ffb35a', 0, 14, 2);
      this.group.add(l);
      this.flashes.push({ light: l, t: 0, max: 0.05, i: 0 });
    }
  }

  setViewportHeight(h: number, fovDeg: number) {
    const s = h / (2 * Math.tan((fovDeg * Math.PI) / 360));
    this.add.setScale(s); this.smoke.setScale(s);
  }

  private hex(c: string) { const k = new THREE.Color(c); return [k.r, k.g, k.b] as const; }

  spark(x: number, y: number, z: number, vx: number, vy: number, vz: number, color: string, size: number, life: number, grav = 9, drag = 2) {
    const [r, g, b] = this.hex(color);
    this.add.spawn({ x, y, z, vx, vy, vz, life, max: life, size, grow: 0, r, g, b, a: 1, drag, grav });
  }
  puff(x: number, y: number, z: number, vx: number, vy: number, vz: number, color: string, size: number, life: number, grow = 1, alpha = 0.6, grav = -0.3) {
    const [r, g, b] = this.hex(color);
    this.smoke.spawn({ x, y, z, vx, vy, vz, life, max: life, size, grow, r, g, b, a: alpha, drag: 1.2, grav });
  }

  light(x: number, y: number, z: number, color: string, intensity: number, dur: number, dist = 14) {
    const f = this.flashes.reduce((a, b) => (a.t <= b.t ? a : b));
    f.light.position.set(x, y, z);
    f.light.color.set(color);
    f.light.distance = dist;
    f.i = intensity; f.t = dur; f.max = dur;
  }

  muzzle(pos: THREE.Vector3, dir: THREE.Vector3, color = '#ffcf6b', big = 1) {
    for (let i = 0; i < 6 * big; i++) {
      const s = this.rng.range(2, 9) * big;
      this.spark(pos.x, pos.y, pos.z, dir.x * s + this.rng.range(-1, 1), dir.y * s + this.rng.range(-1, 1), dir.z * s + this.rng.range(-1, 1), color, this.rng.range(0.12, 0.3) * big, this.rng.range(0.03, 0.07), 0, 8);
    }
    this.spark(pos.x, pos.y, pos.z, 0, 0, 0, '#fff4d0', 0.45 * big, 0.04, 0, 0);
    this.puff(pos.x + dir.x * 0.2, pos.y + dir.y * 0.2, pos.z + dir.z * 0.2, dir.x * 1.5, 0.4, dir.z * 1.5, '#bbbbbb', 0.2 * big, 0.5, 0.8, 0.18);
    this.light(pos.x, pos.y, pos.z, color, 6 * big, 0.05);
  }

  tracer(a: THREE.Vector3, b: THREE.Vector3, color = '#ffd27a', life = 0.08) {
    const [r, g, bb] = this.hex(color);
    if (this.tracers.length >= 600) this.tracers.shift();
    this.tracers.push({ ax: a.x, ay: a.y, az: a.z, bx: b.x, by: b.y, bz: b.z, life, max: life, r, g, b: bb });
  }

  /** Gezackter Blitz/Strahl zwischen zwei Punkten (Sturmbringer, Echo-Lanze). */
  bolt(a: THREE.Vector3, b: THREE.Vector3, color: string, segs = 8, jitter = 0.4, life = 0.15) {
    let px = a.x, py = a.y, pz = a.z;
    for (let i = 1; i <= segs; i++) {
      const t = i / segs;
      const j = i === segs ? 0 : jitter;
      const nx = a.x + (b.x - a.x) * t + this.rng.range(-j, j), ny = a.y + (b.y - a.y) * t + this.rng.range(-j, j), nz = a.z + (b.z - a.z) * t + this.rng.range(-j, j);
      this.tracer(new THREE.Vector3(px, py, pz), new THREE.Vector3(nx, ny, nz), color, life);
      px = nx; py = ny; pz = nz;
    }
  }

  shell(pos: THREE.Vector3, right: THREE.Vector3, size: number) {
    if (this.shells.length >= 160) this.shells.shift();
    this.shells.push({ x: pos.x, y: pos.y, z: pos.z, vx: right.x * this.rng.range(1.5, 2.5), vy: this.rng.range(1.5, 2.8), vz: right.z * this.rng.range(1.5, 2.5), rx: 0, ry: this.rng.range(0, 6), life: 2.5, size, rest: false });
  }

  impact(x: number, y: number, z: number, nx: number, ny: number, nz: number, mat: SurfaceMat, decal = true) {
    if (mat === 'flesh') {
      for (let i = 0; i < 5; i++) this.spark(x, y, z, nx * 2 + this.rng.range(-2, 2), ny * 2 + this.rng.range(0, 2), nz * 2 + this.rng.range(-2, 2), '#ff4d6b', 0.09, 0.25, 6, 3);
      return;
    }
    const [c1, c2] = MAT_IMPACT[mat] ?? ['#cccccc', '#999999'];
    const n = mat === 'water' ? 10 : 6;
    for (let i = 0; i < n; i++) {
      const s = this.rng.range(2, 6);
      this.spark(x, y, z, nx * s + this.rng.range(-2, 2), ny * s + this.rng.range(0, 3), nz * s + this.rng.range(-2, 2), mat === 'metal' ? '#ffd27a' : i % 2 ? c1 : c2, mat === 'metal' ? 0.07 : 0.1, this.rng.range(0.2, 0.45), 14, 2);
    }
    this.puff(x, y, z, nx * 1.2, ny * 1.2 + 0.4, nz * 1.2, c1, 0.25, 0.7, 1.2, mat === 'water' ? 0.6 : 0.4);
    if (decal && mat !== 'water' && mat !== 'snow') {
      const i = this.decalIdx++ % 300;
      this.tmpP.set(x + nx * 0.01, y + ny * 0.01, z + nz * 0.01);
      this.tmpQ.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(nx, ny, nz));
      this.tmpS.setScalar(this.rng.range(0.7, 1.2));
      this.tmpM.compose(this.tmpP, this.tmpQ, this.tmpS);
      this.decals.setMatrixAt(i, this.tmpM);
      this.decals.count = Math.min(300, Math.max(this.decals.count, i + 1));
      this.decals.instanceMatrix.needsUpdate = true;
    }
  }

  explosion(x: number, y: number, z: number, radius: number, color = '#ff9a3d') {
    for (let i = 0; i < 70; i++) {
      const a = this.rng.range(0, Math.PI * 2), e = this.rng.range(-0.2, 1), s = this.rng.range(4, 16) * (radius / 6);
      this.spark(x, y, z, Math.cos(a) * Math.cos(e) * s, Math.sin(e) * s + 2, Math.sin(a) * Math.cos(e) * s, i % 3 ? color : '#fff1b0', this.rng.range(0.2, 0.55), this.rng.range(0.25, 0.8), 10, 2.5);
    }
    for (let i = 0; i < 24; i++) {
      const a = this.rng.range(0, Math.PI * 2), s = this.rng.range(1, 4);
      this.puff(x + Math.cos(a) * radius * 0.3, y + this.rng.range(0, radius * 0.4), z + Math.sin(a) * radius * 0.3, Math.cos(a) * s, this.rng.range(1, 4), Math.sin(a) * s, i % 2 ? '#6b6b6b' : '#3d3d3d', this.rng.range(1.2, 2.4) * (radius / 6), this.rng.range(1.8, 3.5), 1.6, 0.7, -0.5);
    }
    this.spark(x, y + 0.5, z, 0, 0, 0, '#fff4d0', radius * 1.6, 0.12, 0, 0);
    this.light(x, y + 1, z, color, 60, 0.35, radius * 5);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 48), new THREE.MeshBasicMaterial({ color: 0xffe0b0, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, y + 0.2, z);
    this.group.add(ring);
    this.rings.push({ mesh: ring, t: 0, max: 0.45, r: radius * 1.3 });
  }

  smokeCloud(x: number, y: number, z: number, radius: number, duration: number) {
    const n = 40;
    for (let i = 0; i < n; i++) {
      const a = this.rng.range(0, Math.PI * 2), r = this.rng.range(0, radius * 0.8);
      this.puff(x + Math.cos(a) * r, y + this.rng.range(0.3, radius * 0.6), z + Math.sin(a) * r, this.rng.range(-0.3, 0.3), this.rng.range(0, 0.2), this.rng.range(-0.3, 0.3), '#d8dde2', this.rng.range(2.5, 4.5), duration * this.rng.range(0.8, 1.05), 0.15, 0.85, 0);
    }
  }

  pulse(x: number, y: number, z: number, radius: number, color: string) {
    const ring = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending }));
    ring.position.set(x, y, z);
    this.group.add(ring);
    this.rings.push({ mesh: ring, t: 0, max: 0.4, r: radius });
    for (let i = 0; i < 30; i++) { const a = this.rng.range(0, 6.28), e = this.rng.range(-1, 1); this.spark(x, y, z, Math.cos(a) * 12, e * 8, Math.sin(a) * 12, color, 0.2, 0.35, 0, 3); }
  }

  update(dt: number, cam: THREE.Vector3) {
    // Dauer-Emitter (Schornsteine, Lagerfeuer) nur in Kameranähe
    for (const e of this.emitters) {
      const d2 = (e.x - cam.x) ** 2 + (e.z - cam.z) ** 2;
      if (d2 > 350 * 350) continue;
      e.acc += dt * e.rate;
      while (e.acc > 1) {
        e.acc -= 1;
        this.puff(e.x + this.rng.range(-0.3, 0.3), e.y, e.z + this.rng.range(-0.3, 0.3), this.rng.range(0.2, 0.8), this.rng.range(1.2, 2.2), this.rng.range(-0.2, 0.4), e.color, this.rng.range(0.8, 1.5) * (e.rate > 1 ? 2 : 1), this.rng.range(3, 5), 1.0, 0.45, -0.2);
      }
    }
    this.add.update(dt);
    this.smoke.update(dt);
    // Leuchtspuren
    let n = 0;
    for (let i = 0; i < this.tracers.length; i++) {
      const t = this.tracers[i];
      t.life -= dt;
      if (t.life <= 0) continue;
      this.tracers[n++] = t;
      const k = n - 1, f = t.life / t.max;
      const o = k * 6;
      this.tracerPos[o] = t.ax + (t.bx - t.ax) * (1 - f) * 0.6; this.tracerPos[o + 1] = t.ay + (t.by - t.ay) * (1 - f) * 0.6; this.tracerPos[o + 2] = t.az + (t.bz - t.az) * (1 - f) * 0.6;
      this.tracerPos[o + 3] = t.bx; this.tracerPos[o + 4] = t.by; this.tracerPos[o + 5] = t.bz;
      this.tracerCol[o] = t.r * f * 0.3; this.tracerCol[o + 1] = t.g * f * 0.3; this.tracerCol[o + 2] = t.b * f * 0.3;
      this.tracerCol[o + 3] = t.r * f; this.tracerCol[o + 4] = t.g * f; this.tracerCol[o + 5] = t.b * f;
    }
    this.tracers.length = n;
    this.tracerLines.geometry.setDrawRange(0, n * 2);
    (this.tracerLines.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.tracerLines.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    // Hülsen
    let s = 0;
    for (let i = 0; i < this.shells.length; i++) {
      const h = this.shells[i];
      h.life -= dt;
      if (h.life <= 0) continue;
      if (!h.rest) {
        h.vy -= 18 * dt;
        h.x += h.vx * dt; h.y += h.vy * dt; h.z += h.vz * dt;
        h.rx += dt * 25;
        const g = this.col.groundAt(h.x, h.z, h.y + 0.2).y;
        if (h.y < g + 0.01) { h.y = g + 0.01; if (Math.abs(h.vy) < 1.2) h.rest = true; h.vy = -h.vy * 0.35; h.vx *= 0.5; h.vz *= 0.5; }
      }
      this.shells[s++] = h;
      this.tmpP.set(h.x, h.y, h.z);
      this.tmpQ.setFromEuler(new THREE.Euler(h.rest ? 0 : h.rx, h.ry, 0));
      this.tmpS.setScalar(h.size);
      this.tmpM.compose(this.tmpP, this.tmpQ, this.tmpS);
      this.shellMesh.setMatrixAt(s - 1, this.tmpM);
    }
    this.shells.length = s;
    this.shellMesh.count = s;
    this.shellMesh.instanceMatrix.needsUpdate = true;
    for (const f of this.flashes) {
      f.t = Math.max(0, f.t - dt);
      f.light.intensity = f.max > 0 ? f.i * (f.t / f.max) : 0;
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.t += dt;
      const f = r.t / r.max;
      r.mesh.scale.setScalar(Math.max(0.01, r.r * f));
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = 0.6 * (1 - f);
      if (f >= 1) { this.group.remove(r.mesh); r.mesh.geometry.dispose(); (r.mesh.material as THREE.Material).dispose(); this.rings.splice(i, 1); }
    }
  }

  get particleCount() { return this.add.count + this.smoke.count; }
}
