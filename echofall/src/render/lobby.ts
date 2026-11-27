// 3D-Lobby für das Hauptmenü: schwebende Insel, Charakter(e) mit Idle-Animation und Emotes,
// Echo-Kristall, schwebende Felsen, Glühwürmchen, weiche Kamerafahrt. Unterstützt Teams und Spind-Vorschau.
import * as THREE from 'three';
import { buildCharacter, buildToolModel, type CharacterModel } from './character';
import { Animator, defaultAnimInput, type AnimInput } from './animator';
import { buildWeaponModel } from './weaponModels';
import { GeoBuilder } from './builder';
import { Tex } from './textures';
import { Rng } from '../core/math';
import { cosmetic, type CharacterCosmetic, type BackpackCosmetic, type GliderCosmetic, type ToolCosmetic, type WrapCosmetic, type EmoteAnim, type Loadout } from '../data/cosmetics';
import { getWeapon } from '../data/weapons';
import { Rarity } from '../data/rarity';

interface LobbyChar { model: CharacterModel; anim: Animator; input: AnimInput; slot: number; emoteT: number; tool: THREE.Object3D | null }

const _jv = new THREE.Vector3();

export class LobbyScene {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  private chars: LobbyChar[] = [];
  private t = 0;
  private crystal: THREE.Mesh;
  private ring: THREE.Mesh;
  private rocks: { m: THREE.Object3D; base: number; sp: number }[] = [];
  private flies: THREE.Points;
  private flyData: { x: number; y: number; z: number; p: number }[] = [];
  private previewWeapon: THREE.Object3D | null = null;
  rotY = 0;
  private targetRot = 0;
  focus: 'lobby' | 'locker' = 'lobby';
  private camT = 0;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(38, aspect, 0.1, 500);
    const s = this.scene;
    s.background = new THREE.Color('#1a1636');
    s.fog = new THREE.Fog('#2a2050', 30, 120);
    // Himmelsverlauf
    const sky = new THREE.Mesh(new THREE.SphereGeometry(200, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `varying vec3 vP; void main(){ float h = vP.y; vec3 a = vec3(0.98,0.62,0.45); vec3 b = vec3(0.45,0.3,0.75); vec3 c = vec3(0.08,0.07,0.2);
        vec3 col = h > 0.0 ? mix(mix(a, b, smoothstep(0.0, 0.25, h)), c, smoothstep(0.25, 0.9, h)) : mix(a, vec3(0.15,0.1,0.25), smoothstep(0.0,-0.3,h));
        float stars = step(0.9985, fract(sin(dot(floor(vP.xz * 400.0), vec2(12.9898,78.233))) * 43758.5453)) * smoothstep(0.3, 0.8, h);
        gl_FragColor = vec4(col + stars, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }));
    s.add(sky);
    // Licht
    const key = new THREE.DirectionalLight('#ffd9b0', 2.8);
    key.position.set(4, 8, 6);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    const sc = key.shadow.camera; sc.left = -6; sc.right = 6; sc.top = 6; sc.bottom = -6;
    key.shadow.bias = -0.0005;
    s.add(key);
    const rim = new THREE.DirectionalLight('#9a7bff', 2.2);
    rim.position.set(-5, 4, -6);
    s.add(rim);
    s.add(new THREE.HemisphereLight('#c9b8ff', '#4a2f5a', 0.9));
    // Insel
    const b = new GeoBuilder();
    b.lathe([[0, -4.5], [1.5, -3.6], [3.2, -1.8], [4.6, -0.6], [5.2, -0.15], [5.3, 0]], '#7a6a5a', { seg: 24, mat: 'stone' });
    b.cyl(5.3, 5.3, 0.25, '#7fbf4d', { pos: [0, 0.12, 0], seg: 32 });
    b.cyl(2.6, 2.6, 0.18, '#d9cbb3', { pos: [0, 0.3, 0.3], seg: 32, mat: 'stone' });
    b.torus(2.6, 0.08, '#ffcf4d', { pos: [0, 0.38, 0.3], rot: [Math.PI / 2, 0, 0], seg: 48, mat: 'glow' });
    const rng = new Rng(3);
    for (let i = 0; i < 26; i++) { const a = rng.range(0, Math.PI * 2), r = rng.range(3.4, 5.0); b.add(new THREE.IcosahedronGeometry(rng.range(0.2, 0.45), 1), rng.pick(['#5fae3a', '#7cc24f', '#4f9a3a']), { pos: [Math.cos(a) * r, 0.3, Math.sin(a) * r], scale: [1, 0.7, 1] }); }
    for (let i = 0; i < 8; i++) { const a = rng.range(0, Math.PI * 2), r = rng.range(3.8, 4.8); b.sphere(0.07, rng.pick(['#ff5fa2', '#ffe14d', '#7ef0ff']), { pos: [Math.cos(a) * r, 0.55, Math.sin(a) * r], mat: 'glow' }); }
    // Baum
    b.cyl(0.18, 0.3, 2.6, '#6b4426', { pos: [-3.6, 1.4, -2.2], mat: 'wood' });
    b.add(new THREE.IcosahedronGeometry(1.15, 1), '#e88ab0', { pos: [-3.6, 3.2, -2.2], gradient: '#ffc4dc' });
    b.add(new THREE.IcosahedronGeometry(0.8, 1), '#e88ab0', { pos: [-2.9, 2.8, -1.9], gradient: '#ffc4dc' });
    b.add(new THREE.IcosahedronGeometry(0.7, 1), '#f3a6c6', { pos: [-4.2, 2.9, -2.6], gradient: '#ffd6e6' });
    const island = b.build();
    island.traverse((o) => { o.receiveShadow = true; o.castShadow = true; });
    s.add(island);
    // Echo-Kristall
    this.crystal = new THREE.Mesh(new THREE.OctahedronGeometry(1.2, 0), new THREE.MeshStandardMaterial({ color: 0xb37bff, emissive: 0x7a3dff, emissiveIntensity: 2.2, flatShading: true, roughness: 0.2 }));
    this.crystal.scale.set(1, 1.7, 1);
    this.crystal.position.set(4.8, 4.6, -10);
    s.add(this.crystal);
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(2.0, 0.06, 8, 64), new THREE.MeshStandardMaterial({ color: 0xffe14d, emissive: 0xffb800, emissiveIntensity: 1.5 }));
    this.ring.position.copy(this.crystal.position);
    s.add(this.ring);
    const cl = new THREE.PointLight('#b37bff', 30, 18, 1.5); cl.position.copy(this.crystal.position); s.add(cl);
    // Schwebende Felsen
    for (let i = 0; i < 9; i++) {
      const rb = new GeoBuilder();
      rb.lathe([[0, -1.4], [0.8, -0.6], [1.1, 0], [1.15, 0.05]], '#6f5f50', { seg: 9, mat: 'stone' });
      rb.cyl(1.15, 1.15, 0.12, '#7fbf4d', { pos: [0, 0.08, 0], seg: 9 });
      const m = rb.build();
      const a = (i / 9) * Math.PI * 2 + 0.3, r = 12 + rng.range(0, 10);
      m.position.set(Math.cos(a) * r, rng.range(-2, 7), Math.sin(a) * r - 6);
      m.scale.setScalar(rng.range(0.5, 1.6));
      s.add(m);
      this.rocks.push({ m, base: m.position.y, sp: rng.range(0.3, 0.7) });
    }
    // Glühwürmchen
    const n = 120;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) this.flyData.push({ x: rng.range(-9, 9), y: rng.range(0.5, 7), z: rng.range(-9, 5), p: rng.range(0, 10) });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.flies = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.12, map: Tex.spark(), color: 0xffe9a8, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    s.add(this.flies);
  }

  /** Zeigt den Spieler (und ggf. Teammitglieder) auf der Insel. */
  setSquad(loadout: Loadout, mates: string[]) {
    for (const c of this.chars) this.scene.remove(c.model.root);
    this.chars = [];
    const all = [loadout.character, ...mates];
    const slots = [0, -1.4, 1.4, -2.6];
    all.forEach((id, i) => {
      const ch = cosmetic<CharacterCosmetic>(id);
      const isMe = i === 0;
      const model = buildCharacter(ch.design, isMe ? cosmetic<BackpackCosmetic>(loadout.backpack) : undefined, isMe ? cosmetic<GliderCosmetic>(loadout.glider) : undefined);
      model.root.position.set(slots[i], 0.39, i === 0 ? 0.6 : -0.3);
      model.root.traverse((o) => { o.castShadow = true; });
      const scale = i === 0 ? 1.0 : 0.95;
      model.root.scale.setScalar(scale);
      this.scene.add(model.root);
      const input = defaultAnimInput();
      input.mode = 'ground'; input.hold = 'none'; input.aimYaw = i === 0 ? 0 : (i % 2 ? 0.35 : -0.35);
      this.chars.push({ model, anim: new Animator(model), input, slot: i, emoteT: 0, tool: null });
    });
  }

  /** Vorschau eines Kosmetik-Gegenstands am Spielercharakter. */
  preview(kind: 'none' | 'glider' | 'tool' | 'wrap', loadout: Loadout) {
    const me = this.chars[0];
    if (!me) return;
    if (me.tool) { me.model.handItemR.remove(me.tool); me.tool = null; }
    if (this.previewWeapon) { this.scene.remove(this.previewWeapon); this.previewWeapon = null; }
    me.input.mode = 'ground'; me.input.hold = 'none';
    if (kind === 'glider') { me.input.mode = 'glide'; }
    if (kind === 'tool') {
      const t = buildToolModel(cosmetic<ToolCosmetic>(loadout.tool));
      t.rotation.x = Math.PI / 2;
      me.model.handItemR.add(t);
      me.tool = t;
      me.input.hold = 'melee';
    }
    if (kind === 'wrap') {
      const w = buildWeaponModel(getWeapon('ar_fernwind'), Rarity.Legendary, cosmetic<WrapCosmetic>(loadout.wrap));
      w.root.scale.setScalar(2.2);
      w.root.position.set(1.6, 1.4, 1.2);
      w.root.rotation.y = -Math.PI / 2;
      this.scene.add(w.root);
      this.previewWeapon = w.root;
    }
  }

  emote(anim: EmoteAnim) {
    const me = this.chars[0];
    if (!me) return;
    me.input.mode = 'emote'; me.input.emote = anim; me.emoteT = 0;
  }

  drag(dx: number) { this.targetRot += dx * 0.01; }

  update(dt: number) {
    this.t += dt;
    const t = this.t;
    this.rotY += (this.targetRot - this.rotY) * (1 - Math.exp(-dt * 8));
    this.chars.forEach((c, i) => {
      if (i === 0) c.model.root.rotation.y = this.rotY;
      if (c.input.mode === 'emote') { c.emoteT += dt; c.input.emoteT = c.emoteT; if (c.emoteT > 4.5) { c.input.mode = 'ground'; c.input.emote = null; } }
      // Teammitglieder: gelegentlich eigene Emotes
      if (i > 0 && c.input.mode === 'ground' && Math.random() < dt * 0.05) { c.input.mode = 'emote'; c.input.emote = (['wave', 'hop', 'cheer', 'flex'] as EmoteAnim[])[Math.floor(Math.random() * 4)]; c.emoteT = 0; }
      c.input.aimPitch = Math.sin(t * 0.5 + i) * 0.08;
      c.anim.update(dt, c.input);
      if (i === 0 && c.input.mode === 'glide') c.model.root.position.y = 0.39 + 0.6 + Math.sin(t * 1.5) * 0.15;
      else c.model.root.position.y = 0.39;
      if (i > 0) c.model.root.rotation.y = c.input.aimYaw;
      // Gelee wabbelt: Drehen am Spieler und Emote-Hüpfer geben Schwung
      const prevY = (c.model.root.userData.prevY as number | undefined) ?? c.model.root.position.y;
      const spin = i === 0 ? (this.targetRot - this.rotY) * 6 : 0;
      _jv.set(spin, (c.model.root.position.y - prevY) / Math.max(dt, 1e-3) + (c.input.mode === 'emote' ? Math.sin(c.emoteT * 9) * 2.5 : 0), 0);
      c.model.root.userData.prevY = c.model.root.position.y;
      c.model.jelly.update(dt, _jv, c.model.root.rotation.y, c.input.mode !== 'glide', 0);
    });
    if (this.previewWeapon) this.previewWeapon.rotation.y = -Math.PI / 2 + t * 0.6;
    this.crystal.rotation.y = t * 0.5;
    this.crystal.position.y = 4.6 + Math.sin(t * 0.8) * 0.3;
    this.ring.position.y = this.crystal.position.y;
    this.ring.rotation.x = Math.PI / 2 + Math.sin(t * 0.4) * 0.4;
    this.ring.rotation.y = t * 0.3;
    for (const r of this.rocks) { r.m.position.y = r.base + Math.sin(t * r.sp) * 0.4; r.m.rotation.y = t * 0.05 * r.sp; }
    const pos = this.flies.geometry.attributes.position as THREE.BufferAttribute;
    this.flyData.forEach((f, i) => pos.setXYZ(i, f.x + Math.sin(t * 0.3 + f.p) * 0.8, f.y + Math.sin(t * 0.7 + f.p * 2) * 0.4, f.z + Math.cos(t * 0.25 + f.p) * 0.8));
    pos.needsUpdate = true;
    // Kamera: sanfte Fahrt, im Spind näher
    this.camT += dt;
    const locker = this.focus === 'locker';
    const sq = this.chars.length > 1;
    // Im Spind steht die Figur rechts im Bild (links liegt das Raster)
    const target = new THREE.Vector3(locker ? -1.55 : sq ? 0 : 0.6, locker ? 0.85 : 1.0, 0);
    const camPos = new THREE.Vector3(target.x + Math.sin(t * 0.12) * (locker ? 0.15 : 0.4), target.y + 0.3 + Math.sin(t * 0.17) * 0.1, (locker ? 4.4 : sq ? 8.0 : 5.6) + Math.cos(t * 0.1) * 0.2);
    this.camera.position.lerp(camPos, 1 - Math.exp(-dt * 2.5));
    this.camera.lookAt(target);
  }

  resize(aspect: number) { this.camera.aspect = aspect; this.camera.updateProjectionMatrix(); }
}
