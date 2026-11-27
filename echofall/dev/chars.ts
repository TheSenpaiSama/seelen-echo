// Entwickler-Ansicht der gebackenen Figuren: dev/chars.html?ids=ch_nova,ch_bruno&yaw=0.4&pose=walk&zoom=head
import * as THREE from 'three';
import { loadCharacterData } from '../src/render/charFormat';
import { buildCharacter } from '../src/render/character';
import { CHARACTERS, NPC_CHARACTERS } from '../src/data/cosmetics';
import { styleUniforms } from '../src/render/stylized';

const q = new URLSearchParams(location.search);
await loadCharacterData();
const canvas = document.getElementById('c') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.setSize(innerWidth, innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
const scene = new THREE.Scene();
scene.background = new THREE.Color(q.get('bg') ? '#' + q.get('bg') : '#a9cdee');
if (q.get('noground')) setTimeout(() => { ground.visible = false; }, 0);
const sun = new THREE.DirectionalLight('#ffe7c4', 3.0);
sun.position.set(2.5, 4, 3);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
scene.add(sun, new THREE.HemisphereLight('#bcd9ff', '#7f7564', 0.85), new THREE.AmbientLight('#ffffff', 0.08));
const ground = new THREE.Mesh(new THREE.CircleGeometry(8, 40).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#8fbf5a' }));
ground.receiveShadow = true;
if (q.get('noground')) ground.visible = false;
scene.add(ground);
const all = [...CHARACTERS, ...NPC_CHARACTERS];
const ids = (q.get('ids') ?? all.map((c) => c.id).join(',')).split(',');
const yaw = Number(q.get('yaw') ?? 0.35);
const pose = q.get('pose') ?? 'rest';
const models = ids.map((id, i) => {
  const c = all.find((x) => x.id === id)!;
  const m = buildCharacter(c.design);
  m.root.position.x = (i - (ids.length - 1) / 2) * 1.05;
  m.root.rotation.y = yaw;
  scene.add(m.root);
  const b = m.bones;
  if (pose === 'walk') {
    b.thighL.rotation.x = -0.6; b.shinL.rotation.x = 0.7; b.thighR.rotation.x = 0.45; b.shinR.rotation.x = 0.25;
    b.upperArmL.rotation.x = 0.5; b.upperArmR.rotation.x = -0.5; b.foreArmL.rotation.x = -0.6; b.foreArmR.rotation.x = -0.3;
    b.upperArmL.rotation.z = 0.12; b.upperArmR.rotation.z = -0.12; b.spine.rotation.y = 0.15; b.head.rotation.y = -0.1;
  } else if (pose === 'aim') {
    b.upperArmR.rotation.set(-1.4, 0, 0.3); b.foreArmR.rotation.set(-0.3, 0, 0); b.upperArmL.rotation.set(-1.2, 0, -0.6); b.foreArmL.rotation.set(-0.9, 0, 0);
    b.thighL.rotation.x = -0.25; b.shinL.rotation.x = 0.4; b.thighR.rotation.x = 0.1; b.chest.rotation.y = -0.2;
  } else { b.upperArmL.rotation.z = 0.08; b.upperArmR.rotation.z = -0.08; }
  return m;
});
const cam = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.05, 100);
const zoom = q.get('zoom');
if (zoom === 'head') { cam.position.set(0, 1.0, 3.0); cam.lookAt(0, 0.62, 0); cam.fov = 30; }
else { const w = Math.max(1, ids.length); cam.position.set(0, 0.95, 1.2 + w * 0.85); cam.lookAt(0, 0.68, 0); }
const sq = Number(q.get('squash') ?? 0), jig = Number(q.get('jig') ?? 0);
for (const m of models) for (const u of (m.jelly as unknown as { u: { uSquash: { value: number }; uJig: { value: THREE.Vector3 } }[] }).u) { u.uSquash.value = sq; u.uJig.value.set(jig, 0, 0); }
cam.updateProjectionMatrix();
// Wackel-Simulation: ?sim=stop|land|jump&steps=N
const sim = q.get('sim');
if (sim) {
  const steps = Number(q.get('steps') ?? 10);
  const v = new THREE.Vector3();
  for (const m of models) {
    for (let i = 0; i < 60 + steps; i++) {
      const t = i - 60;
      let grounded = true;
      if (sim === 'stop') v.set(t < 0 ? 6 : 0, 0, 0);
      if (sim === 'start') v.set(t < 0 ? 0 : 6, 0, 0);
      if (sim === 'land') { grounded = t >= 0; v.set(0, t < 0 ? -9 : 0, 0); }
      if (sim === 'jump') { grounded = t < 0; v.set(0, t < 0 ? 0 : 7 - t * 0.6, 0); }
      m.jelly.update(1 / 30, v, m.root.rotation.y - Math.PI / 2, grounded, Math.hypot(v.x, v.z));
    }
  }
}
styleUniforms.uTime.value = 0;
renderer.render(scene, cam);
(window as unknown as { __ready: boolean }).__ready = true;
(window as unknown as { __models: unknown }).__models = models;
