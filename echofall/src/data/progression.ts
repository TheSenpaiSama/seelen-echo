// Fortschritt: Level-Kurve, Quests, Battle Pass, Erfolge.

export const SEASON = { id: 1, name: 'Saison 1: Erwachen des Schleiers', tiers: 50, xpPerTier: 1200 };

/** XP bis zum nächsten Spielerlevel. */
export const xpForLevel = (level: number) => Math.round(800 + level * 120);

export type QuestStat =
  | 'kills' | 'kills_ar' | 'kills_smg' | 'kills_shotgun' | 'kills_sniper' | 'kills_pistol' | 'kills_explosive' | 'headshots'
  | 'chests' | 'damage' | 'survive_seconds' | 'top10' | 'wins' | 'matches' | 'distance' | 'heals' | 'shield_used'
  | 'pois_visited' | 'supply_drops' | 'glide_distance' | 'revives' | 'emotes';

export interface QuestDef { id: string; text: string; stat: QuestStat; goal: number; xp: number; shards?: number; reward?: string }

export const DAILY_POOL: readonly QuestDef[] = [
  { id: 'd_kills3', text: 'Eliminiere 3 Gegner', stat: 'kills', goal: 3, xp: 900 },
  { id: 'd_chests7', text: 'Öffne 7 Truhen', stat: 'chests', goal: 7, xp: 800 },
  { id: 'd_dmg500', text: 'Verursache 500 Schaden', stat: 'damage', goal: 500, xp: 800 },
  { id: 'd_survive10', text: 'Überlebe insgesamt 10 Minuten', stat: 'survive_seconds', goal: 600, xp: 700 },
  { id: 'd_heal5', text: 'Benutze 5 Heil- oder Schildgegenstände', stat: 'heals', goal: 5, xp: 700 },
  { id: 'd_pois3', text: 'Besuche 3 benannte Orte', stat: 'pois_visited', goal: 3, xp: 700 },
  { id: 'd_ar2', text: 'Eliminiere 2 Gegner mit Sturmgewehren', stat: 'kills_ar', goal: 2, xp: 900 },
  { id: 'd_sg2', text: 'Eliminiere 2 Gegner mit Schrotflinten', stat: 'kills_shotgun', goal: 2, xp: 900 },
  { id: 'd_top10', text: 'Erreiche die Top 10', stat: 'top10', goal: 1, xp: 800 },
  { id: 'd_dist', text: 'Lege 2.000 m zu Fuß zurück', stat: 'distance', goal: 2000, xp: 600 },
  { id: 'd_matches3', text: 'Spiele 3 Runden', stat: 'matches', goal: 3, xp: 600 },
];

export const WEEKLY_POOL: readonly QuestDef[] = [
  { id: 'w_kills20', text: 'Eliminiere 20 Gegner', stat: 'kills', goal: 20, xp: 3000, shards: 150 },
  { id: 'w_head10', text: 'Erziele 10 Kopfschuss-Eliminierungen', stat: 'headshots', goal: 10, xp: 3000, shards: 150 },
  { id: 'w_chests30', text: 'Öffne 30 Truhen', stat: 'chests', goal: 30, xp: 2500, shards: 100 },
  { id: 'w_sniper3', text: 'Eliminiere 3 Gegner mit Scharfschützengewehren', stat: 'kills_sniper', goal: 3, xp: 3000, shards: 150 },
  { id: 'w_supply2', text: 'Plündere 2 Versorgungslieferungen', stat: 'supply_drops', goal: 2, xp: 2500, shards: 100 },
  { id: 'w_dmg3000', text: 'Verursache 3.000 Schaden', stat: 'damage', goal: 3000, xp: 2500, shards: 100 },
  { id: 'w_top10x5', text: 'Erreiche 5-mal die Top 10', stat: 'top10', goal: 5, xp: 3000, shards: 150 },
  { id: 'w_glide', text: 'Gleite 1.500 m weit', stat: 'glide_distance', goal: 1500, xp: 2000, shards: 100 },
];

export const SEASON_QUESTS: readonly QuestDef[] = [
  { id: 's_win1', text: 'Gewinne eine Runde', stat: 'wins', goal: 1, xp: 6000, shards: 300, reward: 'gl_schirm' },
  { id: 's_win5', text: 'Gewinne 5 Runden', stat: 'wins', goal: 5, xp: 12000, shards: 600, reward: 'wr_gold' },
  { id: 's_kills100', text: 'Eliminiere 100 Gegner', stat: 'kills', goal: 100, xp: 10000, shards: 500 },
  { id: 's_explo10', text: 'Eliminiere 10 Gegner mit Sprengwaffen', stat: 'kills_explosive', goal: 10, xp: 6000, shards: 300 },
  { id: 's_pois', text: 'Besuche 25 benannte Orte', stat: 'pois_visited', goal: 25, xp: 6000, shards: 300 },
  { id: 's_revive', text: 'Belebe 5 Teammitglieder wieder', stat: 'revives', goal: 5, xp: 5000, shards: 200 },
];

export interface PassReward { tier: number; id?: string; shards?: number; label: string }

/** Battle-Pass-Belohnungen. Komplett kostenlos – wird ausschließlich durch Spielen freigeschaltet. */
export const PASS_REWARDS: readonly PassReward[] = (() => {
  const special: Record<number, string> = {
    1: 'ch_quill', 3: 'em_cheer', 5: 'tl_schluessel', 8: 'wr_eis', 10: 'bp_fluegel', 13: 'em_laugh', 16: 'gl_blatt',
    20: 'ch_flick', 24: 'wr_neon', 28: 'em_spin', 33: 'bp_kristall', 40: 'tl_klinge', 50: 'ch_echo',
  };
  const out: PassReward[] = [];
  for (let t = 1; t <= SEASON.tiers; t++) {
    if (special[t]) out.push({ tier: t, id: special[t], label: '' });
    else out.push({ tier: t, shards: t % 5 === 0 ? 300 : 100, label: '' });
  }
  return out;
})();

export interface AchievementDef { id: string; name: string; text: string; stat: QuestStat; goal: number }
export const ACHIEVEMENTS: readonly AchievementDef[] = [
  { id: 'a_first_blood', name: 'Erstes Echo', text: 'Erziele deine erste Eliminierung', stat: 'kills', goal: 1 },
  { id: 'a_first_win', name: 'Letzte Stimme', text: 'Gewinne deine erste Runde', stat: 'wins', goal: 1 },
  { id: 'a_hunter', name: 'Jäger', text: '50 Eliminierungen', stat: 'kills', goal: 50 },
  { id: 'a_collector', name: 'Sammler', text: '100 Truhen geöffnet', stat: 'chests', goal: 100 },
  { id: 'a_marksman', name: 'Adlerauge', text: '25 Kopfschuss-Eliminierungen', stat: 'headshots', goal: 25 },
  { id: 'a_explorer', name: 'Entdecker', text: '50 benannte Orte besucht', stat: 'pois_visited', goal: 50 },
  { id: 'a_veteran', name: 'Veteran', text: '25 Runden gespielt', stat: 'matches', goal: 25 },
];
