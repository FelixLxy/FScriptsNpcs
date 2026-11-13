import type { LogEntry, Penalty, PenaltyType, SessionResultRow, SessionScore, SessionType, WeekendState } from '../sim/types';

export interface Settings {
  directorName: string;
  simSpeed: number;
  format: 'full' | 'short' | 'quali_race' | 'race';
  practiceMinutes: number;
  qualiScale: number;
  raceDistance: number;
  incidentRate: number;
  difficulty: number;
  autoPauseCritical: boolean;
  confirmCritical: boolean;
  showHints: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  directorName: 'Rennleiter',
  simSpeed: 4,
  format: 'short',
  practiceMinutes: 20,
  qualiScale: 0.6,
  raceDistance: 0.3,
  incidentRate: 1,
  difficulty: 0.5,
  autoPauseCritical: true,
  confirmCritical: true,
  showHints: true,
};

export interface RaceSummary {
  round: number;
  trackId: string;
  winnerId: string | null;
  podium: string[];
  score: number | null;
  repDelta?: number;
  date: number;
}

export interface Championship {
  id: string;
  name: string;
  seriesName: string;
  calendar: string[];
  round: number; // next round index
  standings: Record<string, number>;
  teamStandings: Record<string, number>;
  races: RaceSummary[];
  carryGridPenalties: Record<string, number>;
  incidentRate: number;
  difficulty: number;
  raceDistance: number;
  finished: boolean;
}

export interface CareerState {
  name: string;
  createdAt: number;
  rank: number;
  reputation: number;
  strikes: number;
  season: number;
  champ: Championship;
  history: { date: number; text: string; kind: 'promo' | 'demo' | 'warn' | 'info' | 'season' }[];
  fired: boolean;
  totalWeekends: number;
  bestScore: number;
  peakRank: number;
}

export interface Stats {
  weekends: number;
  races: number;
  sessions: number;
  scoreSum: number;
  scoreCount: number;
  bestScore: number;
  incidents: number;
  investigations: number;
  penalties: Partial<Record<PenaltyType, number>>;
  sc: number;
  vsc: number;
  red: number;
  hazards: number;
  reactionSum: number;
  reactionCount: number;
  decisionSum: number;
  decisionCount: number;
  lastScores: { date: number; score: number; trackId: string }[];
  categorySums: Partial<Record<keyof Omit<SessionScore, 'overall' | 'notes'>, number>>;
  categoryCount: number;
  secondary: number;
  flagsShown: number;
}

export const EMPTY_STATS: Stats = {
  weekends: 0, races: 0, sessions: 0, scoreSum: 0, scoreCount: 0, bestScore: 0, incidents: 0, investigations: 0,
  penalties: {}, sc: 0, vsc: 0, red: 0, hazards: 0, reactionSum: 0, reactionCount: 0, decisionSum: 0, decisionCount: 0,
  lastScores: [], categorySums: {}, categoryCount: 0, secondary: 0, flagsShown: 0,
};

export interface ArchiveEntry {
  id: string;
  date: number;
  mode: WeekendState['mode'];
  trackId: string;
  seriesName?: string;
  round?: number;
  raceRows: SessionResultRow[];
  qualiRows: SessionResultRow[];
  raceScore: SessionScore | null;
  weekendScore: number | null;
  sessionScores: Partial<Record<SessionType, number>>;
  penalties: Penalty[];
  log: LogEntry[];
  fastestLap: { carId: string; time: number } | null;
  totalLaps: number;
  abandoned: boolean;
  incidents: number;
}

const K = {
  settings: 'rc_settings_v1',
  stats: 'rc_stats_v1',
  career: 'rc_career_v1',
  champ: 'rc_champ_v1',
  archive: 'rc_archive_v1',
  weekend: 'rc_weekend_v1',
};

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function write(key: string, v: unknown) {
  try {
    if (v === null || v === undefined) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(v));
    return true;
  } catch (e) {
    console.warn('Speichern fehlgeschlagen', e);
    return false;
  }
}

export const storage = {
  loadSettings: () => ({ ...DEFAULT_SETTINGS, ...read<Partial<Settings>>(K.settings, {}) }),
  saveSettings: (s: Settings) => write(K.settings, s),
  loadStats: () => ({ ...EMPTY_STATS, ...read<Partial<Stats>>(K.stats, {}) }) as Stats,
  saveStats: (s: Stats) => write(K.stats, s),
  loadCareer: () => read<CareerState | null>(K.career, null),
  saveCareer: (c: CareerState | null) => write(K.career, c),
  loadChamp: () => read<Championship | null>(K.champ, null),
  saveChamp: (c: Championship | null) => write(K.champ, c),
  loadArchive: () => read<ArchiveEntry[]>(K.archive, []),
  saveArchive: (a: ArchiveEntry[]) => {
    // keep storage bounded
    let list = a.slice(0, 40);
    while (!write(K.archive, list) && list.length > 1) list = list.slice(0, Math.floor(list.length / 2));
  },
  loadWeekend: () => read<WeekendState | null>(K.weekend, null),
  saveWeekend: (w: WeekendState | null) => {
    if (!w) return write(K.weekend, null);
    const copy: WeekendState = { ...w, session: w.session ? { ...w.session, replayBuf: [] } : null };
    return write(K.weekend, copy);
  },
  resetAll: () => Object.values(K).forEach((k) => localStorage.removeItem(k)),
};
