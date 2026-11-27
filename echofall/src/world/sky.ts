// Himmel, Sonne, Licht, Wolken und Vögel. Farben werden vom Wettersystem gesteuert.
import * as THREE from 'three';
import { Rng } from '../core/math';
import { HALF } from './mapdata';
import { makeStylized } from '../render/stylized';

export const SUN_DIR = new THREE.Vector3(0.45, 0.75, 0.35).normalize();

export class Sky {
  readonly group = new THREE.Group();
  readonly sun: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  readonly ambient: THREE.AmbientLight;
  readonly uniforms = {
    uTop: { value: new THREE.Color('#3d8ee0') }, uHorizon: { value: new THREE.Color('#bfe3ff') }, uBottom: { value: new THREE.Color('#e8f4ff') },
    uSunDir: { value: new THREE.Vector3(0.45, 0.75, 0.35).normalize() }, uSunColor: { value: new THREE.Color('#fff1c9') }, uSunSize: { value: 1 },
  };
  readonly sunDir = SUN_DIR.clone();
  private dome: THREE.Mesh;
  private clouds: THREE.InstancedMesh;
  private cloudData: { x: number; y: number; z: number; s: number; sp: number }[] = [];
  private cloudMat: THREE.MeshLambertMaterial;
  private birds: THREE.InstancedMesh;
  private birdFlocks: { center: THREE.Vector3; r: number; speed: number; phase: number }[] = [];
  cloudCover = 0.4;
  cloudDarkness = 0;

  constructor(scene: THREE.Scene) {
    const geo = new THREE.SphereGeometry(4000, 32, 16);
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }`,
      fragmentShader: `
        uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uBottom; uniform vec3 uSunDir; uniform vec3 uSunColor; uniform float uSunSize;
        varying vec3 vDir;
        void main(){
          vec3 d = normalize(vDir);
          float h = d.y;
          vec3 col = h > 0.0 ? mix(uHorizon, uTop, pow(smoothstep(0.0, 0.65, h), 0.7)) : mix(uHorizon, uBottom, smoothstep(0.0, -0.2, h));
          float s = max(dot(d, uSunDir), 0.0);
          col += uSunColor * (pow(s, 900.0) * 6.0 * uSunSize + pow(s, 24.0) * 0.35 * uSunSize + pow(s, 4.0) * 0.08);
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.dome = new THREE.Mesh(geo, mat);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -10;
    this.group.add(this.dome);

    this.sun = new THREE.DirectionalLight('#ffe7c4', 2.9);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024); // nur Figuren werfen Schatten: kleiner Bereich reicht
    const sc = this.sun.shadow.camera;
    sc.left = -32; sc.right = 32; sc.top = 32; sc.bottom = -32; sc.near = 150; sc.far = 450;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.25;
    this.group.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight('#bcd9ff', '#7f7564', 0.85);
    this.ambient = new THREE.AmbientLight('#ffffff', 0.08);
    this.group.add(this.hemi, this.ambient);

    // Wolken: weiche Kumulus-Haufen aus Kugeln, instanziert
    const parts: THREE.BufferGeometry[] = [];
    const rng = new Rng(4242);
    for (let i = 0; i < 8; i++) {
      const g = new THREE.IcosahedronGeometry(rng.range(18, 30), 1);
      g.translate(rng.range(-40, 40), rng.range(-2, 12), rng.range(-20, 20));
      g.scale(1, 0.62, 1);
      parts.push(g.index ? g.toNonIndexed() : g);
    }
    const merged = mergeSimple(parts);
    // Watte-Normalen: von der Wolkenmitte weg, dadurch weich und rund statt facettiert
    {
      const p = merged.attributes.position, n = merged.attributes.normal, v = new THREE.Vector3(), nn = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) {
        v.set(p.getX(i) / 60, (p.getY(i) + 10) / 22, p.getZ(i) / 30).normalize();
        nn.fromBufferAttribute(n, i).lerp(v, 0.7).normalize();
        n.setXYZ(i, nn.x, nn.y, nn.z);
      }
      // Unterseite flacher abschneiden
      for (let i = 0; i < p.count; i++) if (p.getY(i) < -6) p.setY(i, -6 + (p.getY(i) + 6) * 0.25);
    }
    this.cloudMat = makeStylized({ color: 0xffffff, rim: 1.6, foliage: true });
    this.cloudMat.emissive.set(0xffffff);
    this.cloudMat.emissiveIntensity = 0.28;
    this.clouds = new THREE.InstancedMesh(merged, this.cloudMat, 70);
    this.clouds.frustumCulled = false;
    for (let i = 0; i < 70; i++) {
      this.cloudData.push({ x: rng.range(-HALF * 1.6, HALF * 1.6), y: rng.range(230, 330), z: rng.range(-HALF * 1.6, HALF * 1.6), s: rng.range(0.7, 1.6), sp: rng.range(3, 7) });
    }
    this.group.add(this.clouds);

    // Vögel: kleine Schwärme, die über bestimmten Orten kreisen
    const birdGeo = new THREE.BufferGeometry();
    birdGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.3, -0.9, 0.15, -0.1, 0, 0, -0.2, 0, 0, 0.3, 0, 0, -0.2, 0.9, 0.15, -0.1], 3));
    birdGeo.computeVertexNormals();
    const birdMat = new THREE.MeshBasicMaterial({ color: 0x2a2a30, side: THREE.DoubleSide });
    this.birds = new THREE.InstancedMesh(birdGeo, birdMat, 6 * 7);
    this.birds.frustumCulled = false;
    for (let f = 0; f < 6; f++) {
      this.birdFlocks.push({ center: new THREE.Vector3(rng.range(-700, 700), rng.range(50, 90), rng.range(-700, 700)), r: rng.range(30, 70), speed: rng.range(0.15, 0.3), phase: rng.range(0, 10) });
    }
    this.group.add(this.birds);
    scene.add(this.group);
  }

  update(dt: number, t: number, focus: THREE.Vector3, wind: THREE.Vector2) {
    this.dome.position.copy(focus);
    // Schattenkamera folgt dem Spieler (in Texel-Schritten, um Flimmern zu vermeiden)
    const texel = 64 / 1024;
    const fx = Math.round(focus.x / texel) * texel, fz = Math.round(focus.z / texel) * texel;
    this.sun.target.position.set(fx, focus.y, fz);
    this.sun.position.set(fx + this.sunDir.x * 300, focus.y + this.sunDir.y * 300, fz + this.sunDir.z * 300);
    this.uniforms.uSunDir.value.copy(this.sunDir);
    // Wolken driften mit dem Wind
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    q.identity();
    const visible = Math.round(18 + this.cloudCover * 30);
    for (let i = 0; i < this.cloudData.length; i++) {
      const c = this.cloudData[i];
      c.x += wind.x * c.sp * dt; c.z += wind.y * c.sp * dt;
      const L = HALF * 1.6;
      if (c.x > L) c.x -= 2 * L; if (c.x < -L) c.x += 2 * L;
      if (c.z > L) c.z -= 2 * L; if (c.z < -L) c.z += 2 * L;
      const sc = i < visible ? c.s * (0.8 + this.cloudCover * 0.6) : 0.0001;
      s.set(sc * 1.3, sc * (0.8 + this.cloudCover * 0.5), sc);
      p.set(c.x, c.y - this.cloudCover * 60, c.z);
      m.compose(p, q, s);
      this.clouds.setMatrixAt(i, m);
    }
    this.clouds.instanceMatrix.needsUpdate = true;
    const dark = this.cloudDarkness;
    this.cloudMat.color.setRGB(1 - dark * 0.55, 1 - dark * 0.52, 1 - dark * 0.48);
    this.cloudMat.emissive.copy(this.cloudMat.color);
    // Vögel
    let bi = 0;
    const e = new THREE.Euler();
    for (const f of this.birdFlocks) {
      for (let i = 0; i < 7; i++) {
        const a = t * f.speed + f.phase + i * 0.35;
        p.set(f.center.x + Math.cos(a) * (f.r + i * 2), f.center.y + Math.sin(a * 2) * 3 + i * 0.6, f.center.z + Math.sin(a) * (f.r + i * 2));
        q.setFromEuler(e.set(0, -a, 0));
        s.set(1.4, 1.4 * (0.6 + Math.abs(Math.sin(t * 8 + i)) * 0.8), 1.4);
        m.compose(p, q, s);
        this.birds.setMatrixAt(bi++, m);
      }
    }
    this.birds.instanceMatrix.needsUpdate = true;
    this.birds.visible = this.cloudDarkness < 0.6;
  }
}

function mergeSimple(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let total = 0;
  for (const g of geos) total += g.attributes.position.count;
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3);
  let o = 0;
  for (const g of geos) {
    pos.set(g.attributes.position.array as Float32Array, o * 3);
    nor.set(g.attributes.normal.array as Float32Array, o * 3);
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return out;
}
