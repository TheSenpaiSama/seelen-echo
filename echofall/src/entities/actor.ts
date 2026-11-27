// Akteur: gemeinsamer Zustand für Spieler und Bots. Beide werden von denselben Systemen simuliert
// (gleiche Bewegung, gleiche Waffenstreuung, gleicher Rückstoß) – Bots haben keine Sonderrechte.
import * as THREE from 'three';
import { Inventory } from './inventory';
import { buildCharacter, buildToolModel, type CharacterModel } from '../render/character';
import { Animator, defaultAnimInput, type AnimInput, type MoveMode } from '../render/animator';
import { cosmetic, type CharacterCosmetic, type BackpackCosmetic, type GliderCosmetic, type ToolCosmetic, type WrapCosmetic, type EmoteAnim } from '../data/cosmetics';
import type { Ladder } from '../world/buildctx';
import type { SurfaceMat } from '../world/collision';
import type { ConsumableDef, ThrowableDef } from '../data/items';

export interface ActorInput {
  moveX: number; moveZ: number;     // lokal: x = rechts, z = vorwärts (-1..1)
  yaw: number; pitch: number;       // Zielrichtung (vom Controller gesetzt)
  sprint: boolean; jump: boolean; crouch: boolean; crouchPressed: boolean;
  fire: boolean; firePressed: boolean; ads: boolean; reload: boolean;
  interact: boolean; interactHeld: boolean;
  slot: number | null;              // gewünschter Slot (-1 = Werkzeug)
  drop: boolean; emote: EmoteAnim | null; deployGlider: boolean; dive: boolean;
  /** Leitern beim Dagegenlaufen automatisch greifen (Spieler immer, Bots nur gezielt) */
  climb: boolean;
}
export const emptyInput = (): ActorInput => ({
  moveX: 0, moveZ: 0, yaw: 0, pitch: 0, sprint: false, jump: false, crouch: false, crouchPressed: false,
  fire: false, firePressed: false, ads: false, reload: false, interact: false, interactHeld: false, slot: null, drop: false, emote: null, deployGlider: false, dive: false, climb: true,
});

export interface WeaponRuntime {
  fireCd: number; reloadT: number; reloadDur: number; bloom: number; burstLeft: number; burstCd: number;
  cycleT: number; cycleDur: number; chargeT: number; equipT: number; equipDur: number; kick: number; recoilPitch: number; recoilYaw: number;
  lastSlot: number; shellReload: boolean;
}

export interface ActorStats {
  kills: number; damage: number; headshots: number; chests: number; distance: number; glideDistance: number; heals: number; shieldUsed: number;
  revives: number; supplyDrops: number; pois: Set<string>; landedAt: string | null; spawnTime: number; deathTime: number; placement: number;
  killsByCategory: Record<string, number>; emotes: number;
}

let NEXT_ID = 1;

export class Actor {
  readonly id = NEXT_ID++;
  name: string;
  team: number;
  isPlayer: boolean;
  /** Nicht-Spieler-Figur (zählt nicht zu den verbleibenden Teilnehmern) */
  npc = false;
  readonly pos = new THREE.Vector3();
  readonly vel = new THREE.Vector3();
  yaw = 0; pitch = 0; moveYaw = 0;
  hp = 100; shield = 0;
  alive = true;
  downed = false;
  downedHp = 100;
  reviveT = 0;
  revivingId = -1;
  mode: MoveMode = 'bus';
  crouch = false;
  sprinting = false;
  slideT = 0;
  slideCd = 0;
  grounded = false;
  groundMat: SurfaceMat = 'grass';
  inWater = false;
  ladder: Ladder | null = null;
  mantle: { fx: number; fy: number; fz: number; tx: number; ty: number; tz: number; t: number } | null = null;
  glideFromY = 0;
  fallStartY = 0;
  fallDamage = 0;
  climbT = 0;
  inv = new Inventory();
  w: WeaponRuntime = { fireCd: 0, reloadT: -1, reloadDur: 1, bloom: 0, burstLeft: 0, burstCd: 0, cycleT: -1, cycleDur: 0.6, chargeT: 0, equipT: 1, equipDur: 0.4, kick: 0, recoilPitch: 0, recoilYaw: 0, lastSlot: -2, shellReload: false };
  use: { def: ConsumableDef; slot: number; t: number } | null = null;
  throwing: { def: ThrowableDef; slot: number; t: number; released: boolean } | null = null;
  meleeT = -1;
  meleeHit = false;
  speedBoostT = 0;
  speedBoostMul = 1;
  healOverTime = 0;
  emote: { anim: EmoteAnim; t: number } | null = null;
  deadT = 0;
  input: ActorInput = emptyInput();
  lastAttacker = -1;
  lastDamageT = -99;
  lastShotT = -99;
  noise = 0;                // Lautstärke der letzten Aktion (für KI-Hören)
  stepAccum = 0;
  stats: ActorStats = { kills: 0, damage: 0, headshots: 0, chests: 0, distance: 0, glideDistance: 0, heals: 0, shieldUsed: 0, revives: 0, supplyDrops: 0, pois: new Set(), landedAt: null, spawnTime: 0, deathTime: 0, placement: 0, killsByCategory: {}, emotes: 0 };
  readonly cosmetics: { character: CharacterCosmetic; backpack: BackpackCosmetic; glider: GliderCosmetic; tool: ToolCosmetic; wrap: WrapCosmetic };
  model: CharacterModel;
  animator: Animator;
  anim: AnimInput = defaultAnimInput();
  toolModel: THREE.Group;
  /** Darstellung des Gegenstands in der rechten Hand (Heilung/Granate) */
  handItem: THREE.Object3D | null = null;
  handItemId = '';
  weaponModelKey = '';

  constructor(opts: { name: string; team: number; isPlayer: boolean; character: string; backpack: string; glider: string; tool: string; wrap: string }) {
    this.name = opts.name;
    this.team = opts.team;
    this.isPlayer = opts.isPlayer;
    this.cosmetics = {
      character: cosmetic<CharacterCosmetic>(opts.character), backpack: cosmetic<BackpackCosmetic>(opts.backpack),
      glider: cosmetic<GliderCosmetic>(opts.glider), tool: cosmetic<ToolCosmetic>(opts.tool), wrap: cosmetic<WrapCosmetic>(opts.wrap),
    };
    this.model = buildCharacter(this.cosmetics.character.design, this.cosmetics.backpack, this.cosmetics.glider, this.cosmetics.tool);
    this.animator = new Animator(this.model);
    this.toolModel = buildToolModel(this.cosmetics.tool);
    this.toolModel.rotation.x = Math.PI / 2;
    this.toolModel.visible = false;
    this.model.handItemR.add(this.toolModel);
  }

  get eyeHeight() { return this.downed ? 0.45 : this.crouch ? 0.8 : 1.05; } // Jelly-Blobs sind ca. 1,2 m groß
  get height() { return this.downed ? 0.8 : this.crouch || this.slideT > 0 ? 1.25 : 1.8; }
  eye(out: THREE.Vector3) { return out.set(this.pos.x, this.pos.y + this.eyeHeight, this.pos.z); }
  get onFoot() { return this.mode === 'ground' || this.mode === 'slide' || this.mode === 'emote' || this.mode === 'swim' || this.mode === 'climb' || this.mode === 'mantle' || this.mode === 'downed'; }
  get canAct() { return this.alive && !this.downed && (this.mode === 'ground' || this.mode === 'slide' || this.mode === 'swim'); }
  get totalHealth() { return this.hp + this.shield; }

  aimDir(out: THREE.Vector3) {
    const cp = Math.cos(this.pitch);
    return out.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp);
  }
}
