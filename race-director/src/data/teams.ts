import type { DriverDef, TeamDef } from '../sim/types';

// Fictional teams and drivers – inspired by top-level formula racing, all names invented.
export const TEAMS: TeamDef[] = [
  { id: 'hel', name: 'Helix Motorsport', short: 'HEL', color: '#00d2be', performance: 0.99, reliability: 0.95, strategy: 'balanced', pitCrew: 0.95 },
  { id: 'vel', name: 'Velocità Corse', short: 'VEL', color: '#ef233c', performance: 0.98, reliability: 0.9, strategy: 'aggressive', pitCrew: 0.85 },
  { id: 'tit', name: 'Titan Grand Prix', short: 'TIT', color: '#3a6df0', performance: 1.0, reliability: 0.93, strategy: 'aggressive', pitCrew: 0.97 },
  { id: 'aur', name: 'Aurora Racing', short: 'AUR', color: '#ff8700', performance: 0.985, reliability: 0.94, strategy: 'balanced', pitCrew: 0.92 },
  { id: 'nor', name: 'Nordlicht Racing', short: 'NOR', color: '#1fbf5f', performance: 0.965, reliability: 0.92, strategy: 'conservative', pitCrew: 0.88 },
  { id: 'sil', name: 'Silverline GP', short: 'SIL', color: '#c8d1dc', performance: 0.96, reliability: 0.95, strategy: 'balanced', pitCrew: 0.9 },
  { id: 'pho', name: 'Phoenix Autosport', short: 'PHO', color: '#ffd23f', performance: 0.955, reliability: 0.88, strategy: 'aggressive', pitCrew: 0.82 },
  { id: 'kai', name: 'Kairos Racing', short: 'KAI', color: '#a259ff', performance: 0.95, reliability: 0.9, strategy: 'conservative', pitCrew: 0.86 },
  { id: 'sak', name: 'Sakura Speed', short: 'SAK', color: '#ff5fa2', performance: 0.945, reliability: 0.89, strategy: 'balanced', pitCrew: 0.84 },
  { id: 'atl', name: 'Atlas Performance', short: 'ATL', color: '#a3e635', performance: 0.94, reliability: 0.87, strategy: 'aggressive', pitCrew: 0.8 },
];

const d = (
  id: string, name: string, short: string, number: number, teamId: string, nationality: string,
  skill: number, aggression: number, consistency: number, errorRate: number, wetSkill: number,
): DriverDef => ({ id, name, short, number, teamId, nationality, skill, aggression, consistency, errorRate, wetSkill });

export const DRIVERS: DriverDef[] = [
  d('d1', 'Lukas Brenner', 'BRE', 7, 'hel', 'DE', 0.95, 0.45, 0.92, 0.2, 0.9),
  d('d2', 'Matteo Valdi', 'VAL', 21, 'hel', 'IT', 0.9, 0.55, 0.86, 0.3, 0.75),
  d('d3', 'Rafael Montoya-Cruz', 'MON', 16, 'vel', 'ES', 0.94, 0.7, 0.85, 0.32, 0.82),
  d('d4', 'Elliot Hayward', 'HAY', 55, 'vel', 'GB', 0.92, 0.5, 0.9, 0.25, 0.85),
  d('d5', 'Jonas Kerkhoven', 'KER', 3, 'tit', 'NL', 0.97, 0.75, 0.93, 0.18, 0.95),
  d('d6', 'Kenji Arata', 'ARA', 11, 'tit', 'JP', 0.88, 0.4, 0.84, 0.33, 0.7),
  d('d7', 'Oscar Lindqvist', 'LIN', 4, 'aur', 'SE', 0.93, 0.55, 0.91, 0.22, 0.86),
  d('d8', 'Theo Marchand', 'MAR', 81, 'aur', 'FR', 0.91, 0.6, 0.87, 0.28, 0.8),
  d('d9', 'Finn O\'Carroll', 'OCA', 22, 'nor', 'IE', 0.87, 0.65, 0.8, 0.4, 0.78),
  d('d10', 'Adrián Salvatierra', 'SAL', 14, 'nor', 'MX', 0.89, 0.5, 0.88, 0.27, 0.88),
  d('d11', 'Noah Fischbach', 'FIS', 27, 'sil', 'AT', 0.88, 0.35, 0.92, 0.2, 0.83),
  d('d12', 'Pierre-Antoine Leroux', 'LER', 31, 'sil', 'FR', 0.86, 0.6, 0.82, 0.36, 0.74),
  d('d13', 'Callum Reid', 'REI', 44, 'pho', 'AU', 0.9, 0.8, 0.79, 0.42, 0.8),
  d('d14', 'Dmitri Volkov', 'VOL', 9, 'pho', 'PL', 0.84, 0.72, 0.78, 0.45, 0.72),
  d('d15', 'Samuel Okafor', 'OKA', 18, 'kai', 'NG', 0.86, 0.45, 0.86, 0.3, 0.84),
  d('d16', 'Henrik Dahl', 'DAH', 77, 'kai', 'DK', 0.83, 0.5, 0.85, 0.34, 0.79),
  d('d17', 'Yuki Tanabe', 'TAN', 23, 'sak', 'JP', 0.85, 0.68, 0.8, 0.4, 0.76),
  d('d18', 'Lucas Ferreira', 'FER', 12, 'sak', 'BR', 0.87, 0.62, 0.83, 0.35, 0.92),
  d('d19', 'Maximilian Roth', 'ROT', 30, 'atl', 'CH', 0.82, 0.58, 0.81, 0.4, 0.7),
  d('d20', 'Ethan Brooks', 'BRO', 63, 'atl', 'US', 0.84, 0.77, 0.77, 0.46, 0.74),
];

export const teamById = (id: string) => TEAMS.find((t) => t.id === id)!;
export const driverById = (id: string) => DRIVERS.find((x) => x.id === id)!;
export const driverByNumber = (n: number) => DRIVERS.find((x) => x.number === n);

export const FLAG_EMOJI: Record<string, string> = {
  DE: '🇩🇪', IT: '🇮🇹', ES: '🇪🇸', GB: '🇬🇧', NL: '🇳🇱', JP: '🇯🇵', SE: '🇸🇪', FR: '🇫🇷', IE: '🇮🇪', MX: '🇲🇽',
  AT: '🇦🇹', AU: '🇦🇺', PL: '🇵🇱', NG: '🇳🇬', DK: '🇩🇰', BR: '🇧🇷', CH: '🇨🇭', US: '🇺🇸', BE: '🇧🇪', MC: '🇲🇨',
  HU: '🇭🇺', SG: '🇸🇬', AE: '🇦🇪', CA: '🇨🇦', PT: '🇵🇹',
};
