// Spielmodus-Registry. Neue Modi werden hier eingetragen; die Match-Logik liest ausschließlich diese Daten.
export type ModeId = 'solo' | 'duo' | 'trio' | 'squad' | 'training';

export interface ModeDef {
  id: ModeId;
  name: string;
  tagline: string;
  teamSize: number;
  players: number;        // Gesamtzahl inkl. Bots
  battleRoyale: boolean;
  available: boolean;
  /** Ehrliche Kennzeichnung: alle Mitspieler sind Bots, bis der Online-Dienst existiert. */
  botsOnly: boolean;
  accent: string;
}

export const MODES: readonly ModeDef[] = [
  { id: 'solo', name: 'Solo', tagline: 'Jeder gegen jeden. Nur einer bleibt.', teamSize: 1, players: 30, battleRoyale: true, available: true, botsOnly: true, accent: '#ffb347' },
  { id: 'duo', name: 'Duo', tagline: 'Zu zweit gegen den Schleier.', teamSize: 2, players: 30, battleRoyale: true, available: true, botsOnly: true, accent: '#5ab8ff' },
  { id: 'trio', name: 'Trio', tagline: 'Drei Stimmen, ein Ziel.', teamSize: 3, players: 30, battleRoyale: true, available: true, botsOnly: true, accent: '#b37bff' },
  { id: 'squad', name: 'Squad', tagline: 'Vier gegen alle.', teamSize: 4, players: 32, battleRoyale: true, available: true, botsOnly: true, accent: '#5fd35a' },
  { id: 'training', name: 'Trainingsgelände', tagline: 'Alle Waffen, unendlich Munition, Zielscheiben-Bots.', teamSize: 1, players: 1, battleRoyale: false, available: true, botsOnly: true, accent: '#7ef0ff' },
];

/** Geplante Modi – im Menü als "in Entwicklung" markiert, nicht spielbar. */
export const PLANNED_MODES = [
  { name: 'Team-Deathmatch', note: 'Respawn-System & Punktelimit geplant' },
  { name: 'Capture the Point', note: 'Zonenlogik geplant' },
  { name: 'Waffenrotation', note: 'Rotierende Loadouts geplant' },
  { name: 'Private Matches', note: 'Benötigt Online-Server' },
];

export const modeById = (id: ModeId) => MODES.find((m) => m.id === id)!;
