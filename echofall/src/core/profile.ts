// Persistentes Spielerprofil (localStorage). Alle Zugriffe sind abgesichert, damit das Spiel
// auch ohne Speicherzugriff (privates Fenster) vollständig läuft.
import { DEFAULT_LOADOUT, DEFAULT_OWNED, COSMETIC_BY_ID, type Loadout } from '../data/cosmetics';
import { DAILY_POOL, WEEKLY_POOL, SEASON_QUESTS, SEASON, PASS_REWARDS, ACHIEVEMENTS, xpForLevel, type QuestDef, type QuestStat } from '../data/progression';
import { Rng } from './math';
import type { ModeId } from '../data/modes';

export interface Settings {
  sensitivity: number; adsSensitivity: number; invertY: boolean; fov: number;
  masterVolume: number; musicVolume: number; sfxVolume: number;
  quality: 'low' | 'medium' | 'high'; renderScale: number; viewDistance: number; shadows: boolean;
  showFps: boolean; botDifficulty: 'easy' | 'normal' | 'hard' | 'expert'; botCount: number;
  damageNumbers: boolean; cameraShake: number; autoPickup: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  sensitivity: 1, adsSensitivity: 0.7, invertY: false, fov: 78,
  masterVolume: 0.8, musicVolume: 0.45, sfxVolume: 0.9,
  quality: 'high', renderScale: 1, viewDistance: 900, shadows: true,
  showFps: false, botDifficulty: 'normal', botCount: 29,
  damageNumbers: true, cameraShake: 1, autoPickup: true,
};

export interface QuestProgress { id: string; progress: number; done: boolean }
export interface LifetimeStats {
  matches: number; wins: number; top10: number; kills: number; deaths: number; damage: number; headshots: number;
  chests: number; playSeconds: number; distance: number; bestKills: number; pois: number; revives: number;
  byMode: Partial<Record<ModeId, { matches: number; wins: number; kills: number }>>;
}

export interface Profile {
  version: number; name: string;
  level: number; xp: number; totalXp: number; shards: number;
  owned: string[]; loadout: Loadout; favoriteMode: ModeId;
  pass: { season: number; tier: number; xp: number; claimed: number[] };
  daily: { key: string; quests: QuestProgress[] };
  weekly: { key: string; quests: QuestProgress[] };
  season: QuestProgress[];
  achievements: string[];
  stats: LifetimeStats;
  settings: Settings;
  shop: { key: string; items: string[] };
  seenIntro: boolean;
}

const KEY = 'echofall.profile.v1';

function todayKey(d = new Date()) { return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; }
function weekKey(d = new Date()) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return `${t.getUTCFullYear()}-W${Math.ceil(((t.getTime() - y0.getTime()) / 86400000 + 1) / 7)}`;
}
const hashStr = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

function pickQuests(pool: readonly QuestDef[], n: number, key: string): QuestProgress[] {
  const rng = new Rng(hashStr(key));
  return rng.shuffle([...pool]).slice(0, n).map((q) => ({ id: q.id, progress: 0, done: false }));
}

/** Sparsamere Voreinstellungen für Handys/Tablets. */
function deviceDefaults(): Settings {
  let touch = false;
  try { touch = matchMedia('(pointer: coarse)').matches; } catch { /* kein DOM */ }
  return touch ? { ...DEFAULT_SETTINGS, quality: 'medium', shadows: true, renderScale: 0.75, viewDistance: 650, botCount: 19, fov: 74, cameraShake: 0.6 } : { ...DEFAULT_SETTINGS };
}

export function freshProfile(): Profile {
  return {
    version: 2, name: 'Spieler', level: 1, xp: 0, totalXp: 0, shards: 500,
    owned: [...DEFAULT_OWNED], loadout: { ...DEFAULT_LOADOUT, emotes: [...DEFAULT_LOADOUT.emotes] }, favoriteMode: 'solo',
    pass: { season: SEASON.id, tier: 0, xp: 0, claimed: [] },
    daily: { key: todayKey(), quests: pickQuests(DAILY_POOL, 3, 'd' + todayKey()) },
    weekly: { key: weekKey(), quests: pickQuests(WEEKLY_POOL, 4, 'w' + weekKey()) },
    season: SEASON_QUESTS.map((q) => ({ id: q.id, progress: 0, done: false })),
    achievements: [],
    stats: { matches: 0, wins: 0, top10: 0, kills: 0, deaths: 0, damage: 0, headshots: 0, chests: 0, playSeconds: 0, distance: 0, bestKills: 0, pois: 0, revives: 0, byMode: {} },
    settings: deviceDefaults(),
    shop: { key: '', items: [] },
    seenIntro: false,
  };
}

export class ProfileStore {
  data: Profile;
  private listeners = new Set<() => void>();

  constructor() {
    this.data = this.load();
    this.refreshRotations();
  }

  private load(): Profile {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const p = JSON.parse(raw) as Partial<Profile>;
        const base = freshProfile();
        const merged: Profile = { ...base, ...p, settings: { ...DEFAULT_SETTINGS, ...(p.settings ?? {}) }, stats: { ...base.stats, ...(p.stats ?? {}) } } as Profile;
        // Entfernte/unbekannte Kosmetik herausfiltern, damit alte Spielstände nicht abstürzen.
        merged.owned = merged.owned.filter((id) => COSMETIC_BY_ID.has(id));
        for (const id of DEFAULT_OWNED) if (!merged.owned.includes(id)) merged.owned.push(id);
        const lo = merged.loadout as unknown as Record<string, unknown>;
        for (const k of ['character', 'backpack', 'glider', 'tool', 'wrap'] as const) {
          if (typeof lo[k] !== 'string' || !COSMETIC_BY_ID.has(lo[k] as string)) lo[k] = DEFAULT_LOADOUT[k];
        }
        if (!Array.isArray(merged.loadout.emotes)) merged.loadout.emotes = [...DEFAULT_LOADOUT.emotes];
        merged.loadout.emotes = merged.loadout.emotes.filter((e) => COSMETIC_BY_ID.has(e));
        // Version 2 (Grafik-Überarbeitung): Grafikeinstellungen auf die neuen Gerätestandards setzen
        if ((p.version ?? 1) < 2) {
          const d = deviceDefaults();
          merged.settings = { ...merged.settings, quality: d.quality, shadows: d.shadows, renderScale: d.renderScale, viewDistance: d.viewDistance };
          merged.version = 2;
        }
        return merged;
      }
    } catch { /* Speicher nicht verfügbar oder beschädigt – frisches Profil */ }
    return freshProfile();
  }

  save() {
    try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch { /* ignorieren */ }
    for (const l of this.listeners) l();
  }
  onChange(fn: () => void) { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  reset() { this.data = freshProfile(); this.refreshRotations(); this.save(); }

  refreshRotations() {
    const d = todayKey(), w = weekKey();
    if (this.data.daily.key !== d) this.data.daily = { key: d, quests: pickQuests(DAILY_POOL, 3, 'd' + d) };
    if (this.data.weekly.key !== w) this.data.weekly = { key: w, quests: pickQuests(WEEKLY_POOL, 4, 'w' + w) };
    if (this.data.shop.key !== d) {
      const rng = new Rng(hashStr('shop' + d));
      const pool = [...COSMETIC_BY_ID.values()].filter((c) => c.source === 'shop').map((c) => c.id);
      this.data.shop = { key: d, items: rng.shuffle(pool).slice(0, 6) };
    }
  }

  owns(id: string) { return this.data.owned.includes(id); }
  grant(id: string) { if (!this.owns(id)) this.data.owned.push(id); }

  buy(id: string): boolean {
    const c = COSMETIC_BY_ID.get(id);
    if (!c || this.owns(id) || this.data.shards < c.price) return false;
    this.data.shards -= c.price;
    this.grant(id);
    this.save();
    return true;
  }

  /** Vergibt Erfahrung an Spielerlevel und Battle Pass. Gibt freigeschaltete Belohnungen zurück. */
  addXp(amount: number): { levelsGained: number; tiersGained: number; unlocked: string[]; shards: number } {
    const p = this.data;
    let levelsGained = 0, tiersGained = 0, shards = 0;
    const unlocked: string[] = [];
    p.xp += amount; p.totalXp += amount;
    while (p.xp >= xpForLevel(p.level)) { p.xp -= xpForLevel(p.level); p.level++; levelsGained++; shards += 50; }
    if (p.pass.tier < SEASON.tiers) {
      p.pass.xp += amount;
      while (p.pass.xp >= SEASON.xpPerTier && p.pass.tier < SEASON.tiers) {
        p.pass.xp -= SEASON.xpPerTier; p.pass.tier++; tiersGained++;
        const r = PASS_REWARDS[p.pass.tier - 1];
        if (r.id) { this.grant(r.id); unlocked.push(r.id); }
        if (r.shards) shards += r.shards;
        p.pass.claimed.push(p.pass.tier);
      }
    }
    p.shards += shards;
    return { levelsGained, tiersGained, unlocked, shards };
  }

  /** Erhöht einen Quest-Zähler; gibt abgeschlossene Quests zurück. */
  progressQuests(stat: QuestStat, amount: number): QuestDef[] {
    if (amount <= 0) return [];
    const completed: QuestDef[] = [];
    const lists: [QuestProgress[], readonly QuestDef[]][] = [
      [this.data.daily.quests, DAILY_POOL], [this.data.weekly.quests, WEEKLY_POOL], [this.data.season, SEASON_QUESTS],
    ];
    for (const [progressList, defs] of lists) {
      for (const q of progressList) {
        if (q.done) continue;
        const def = defs.find((d) => d.id === q.id);
        if (!def || def.stat !== stat) continue;
        q.progress = Math.min(def.goal, q.progress + amount);
        if (q.progress >= def.goal) { q.done = true; completed.push(def); }
      }
    }
    return completed;
  }

  checkAchievements(): string[] {
    const s = this.data.stats;
    const value: Partial<Record<QuestStat, number>> = { kills: s.kills, wins: s.wins, chests: s.chests, headshots: s.headshots, matches: s.matches, pois_visited: s.pois };
    const out: string[] = [];
    for (const a of ACHIEVEMENTS) {
      if (this.data.achievements.includes(a.id)) continue;
      if ((value[a.stat] ?? 0) >= a.goal) { this.data.achievements.push(a.id); out.push(a.name); }
    }
    return out;
  }
}

export const profile = new ProfileStore();
