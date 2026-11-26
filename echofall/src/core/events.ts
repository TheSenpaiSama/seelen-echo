// Typsicherer Event-Bus zur Entkopplung der Spielsysteme (Gameplay -> UI/Audio/Quests).
import type { Rarity } from '../data/rarity';

export interface GameEvents {
  'actor:damaged': { victimId: number; attackerId: number; amount: number; shieldDamage: number; headshot: boolean; x: number; y: number; z: number; broke: boolean };
  'actor:downed': { victimId: number; attackerId: number };
  'actor:revived': { actorId: number; byId: number };
  'actor:eliminated': { victimId: number; attackerId: number; weaponId: string | null; headshot: boolean };
  'weapon:fired': { actorId: number; weaponId: string; x: number; y: number; z: number };
  'weapon:reload': { actorId: number; weaponId: string };
  'weapon:empty': { actorId: number };
  'item:pickup': { actorId: number; itemId: string; rarity: Rarity; amount: number };
  'item:used': { actorId: number; itemId: string };
  'chest:opened': { actorId: number; chestId: number; kind: string; x: number; y: number; z: number };
  'explosion': { x: number; y: number; z: number; radius: number; ownerId: number };
  'storm:phase': { phase: number; label: string };
  'match:start': {};
  'match:landed': { actorId: number; poi: string | null };
  'match:end': { victory: boolean; placement: number };
  'poi:enter': { actorId: number; poi: string };
  'footstep': { actorId: number; x: number; y: number; z: number; surface: string; loud: number };
  'supplydrop:spawn': { x: number; z: number };
  'ui:toast': { text: string; kind?: 'info' | 'quest' | 'warn' | 'reward' };
  'weather:change': { kind: string };
  'thunder': { delay: number; intensity: number };
}

type Handler<T> = (e: T) => void;

export class EventBus {
  private handlers = new Map<keyof GameEvents, Set<Handler<any>>>();
  on<K extends keyof GameEvents>(k: K, h: Handler<GameEvents[K]>): () => void {
    let set = this.handlers.get(k);
    if (!set) this.handlers.set(k, (set = new Set()));
    set.add(h);
    return () => set!.delete(h);
  }
  emit<K extends keyof GameEvents>(k: K, e: GameEvents[K]) {
    const set = this.handlers.get(k);
    if (set) for (const h of set) h(e);
  }
  clear() { this.handlers.clear(); }
}

/** Globaler Bus für die laufende Sitzung. Systeme registrieren sich beim Start eines Matches und melden sich ab. */
export const bus = new EventBus();
