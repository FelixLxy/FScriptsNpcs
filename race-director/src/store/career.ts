import type { Championship, CareerState } from './persist';
import { TRACKS } from '../data/tracks';
import { driverById } from '../data/teams';
import type { SessionResult } from '../sim/types';

export interface RankDef {
  name: string;
  minRep: number;
  series: string;
  races: number;
  incidentRate: number;
  difficulty: number;
  raceDistance: number;
  expected: number; // expected score
  description: string;
}

export const RANKS: RankDef[] = [
  { name: 'Junior Race Director', minRep: 0, series: 'Formula Regional Cup', races: 3, incidentRate: 0.8, difficulty: 0.3, raceDistance: 0.22, expected: 58, description: 'Nachwuchsserie mit überschaubarem Feld. Fehler werden noch verziehen.' },
  { name: 'Race Director', minRep: 120, series: 'Formula 3 Series', races: 4, incidentRate: 1.0, difficulty: 0.45, raceDistance: 0.26, expected: 62, description: 'Erste internationale Serie. Mehr Zweikämpfe, mehr Verantwortung.' },
  { name: 'Senior Race Director', minRep: 280, series: 'Formula 2 Championship', races: 5, incidentRate: 1.15, difficulty: 0.6, raceDistance: 0.3, expected: 66, description: 'Aggressive Fahrer, strenge Teams, Medienpräsenz.' },
  { name: 'Championship Race Director', minRep: 480, series: 'World Formula Championship', races: 5, incidentRate: 1.3, difficulty: 0.75, raceDistance: 0.33, expected: 70, description: 'Die Königsklasse. Jede Entscheidung wird weltweit analysiert.' },
  { name: 'International Race Director', minRep: 750, series: 'Intercontinental Grand Prix Series', races: 6, incidentRate: 1.45, difficulty: 0.9, raceDistance: 0.36, expected: 74, description: 'Höchste Stufe. Null Toleranz für Fehler.' },
];

export function rankFor(rep: number) {
  let r = 0;
  RANKS.forEach((d, i) => { if (rep >= d.minRep) r = i; });
  return r;
}

function shuffle<T>(a: T[]): T[] {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
  return b;
}

export function makeCalendar(n: number): string[] {
  const out: string[] = [];
  while (out.length < n) out.push(...shuffle(TRACKS.map((t) => t.id)));
  return out.slice(0, n);
}

export function newChampionship(name: string, seriesName: string, races: number, incidentRate: number, difficulty: number, raceDistance: number): Championship {
  return {
    id: 'c' + Date.now().toString(36), name, seriesName, calendar: makeCalendar(races), round: 0, standings: {}, teamStandings: {},
    races: [], carryGridPenalties: {}, incidentRate, difficulty, raceDistance, finished: false,
  };
}

export function newCareer(name: string): CareerState {
  const r = RANKS[0];
  return {
    name, createdAt: Date.now(), rank: 0, reputation: 0, strikes: 0, season: 1,
    champ: newChampionship(`Saison 1`, r.series, r.races, r.incidentRate, r.difficulty, r.raceDistance),
    history: [{ date: Date.now(), text: `Karrierestart als ${r.name} in der ${r.series}.`, kind: 'info' }],
    fired: false, totalWeekends: 0, bestScore: 0, peakRank: 0,
  };
}

export function applyRaceToChampionship(ch: Championship, race: SessionResult, trackId: string, score: number | null, carryGrid: Record<string, number>) {
  for (const r of race.rows) {
    if (!r.points) continue;
    ch.standings[r.carId] = (ch.standings[r.carId] ?? 0) + r.points;
    const team = driverById(r.carId).teamId;
    ch.teamStandings[team] = (ch.teamStandings[team] ?? 0) + r.points;
  }
  for (const r of race.rows) { if (!(r.carId in ch.standings)) ch.standings[r.carId] = ch.standings[r.carId] ?? 0; }
  const podium = race.rows.filter((r) => r.gap !== 'DNF' && r.gap !== 'DSQ').slice(0, 3).map((r) => r.carId);
  ch.races.push({ round: ch.round + 1, trackId, winnerId: podium[0] ?? null, podium, score, date: Date.now() });
  ch.carryGridPenalties = { ...carryGrid };
  ch.round++;
  if (ch.round >= ch.calendar.length) ch.finished = true;
}

export interface CareerOutcome {
  repDelta: number;
  oldRank: number;
  newRank: number;
  warning: boolean;
  fired: boolean;
  messages: string[];
  seasonEnded: boolean;
}

export function applyCareerResult(c: CareerState, scoreIn: number | null, appealsLost: number): CareerOutcome {
  const rank = RANKS[c.rank];
  const msgs: string[] = [];
  const unscored = scoreIn === null;
  const score = scoreIn ?? rank.expected - 10;
  let delta = unscored ? -10 : Math.round((score - rank.expected) * 1.7 + 12);
  if (unscored) msgs.push('Das Wochenende wurde vollständig vom Assistenten geleitet – der Verband zieht Reputation ab.');
  if (appealsLost) { delta -= appealsLost * 8; msgs.push(`${appealsLost} Einspruch/Einsprüche von Teams erfolgreich – Reputationsverlust.`); }
  const oldRank = c.rank;
  c.reputation = Math.max(0, c.reputation + delta);
  c.totalWeekends++;
  if (!unscored) c.bestScore = Math.max(c.bestScore, score);
  let warning = false;
  if (!unscored && score < rank.expected - 15) {
    c.strikes++;
    warning = true;
    msgs.push(`Offizielle Verwarnung durch den Verband (${c.strikes}/3).`);
    c.history.push({ date: Date.now(), text: `Verwarnung nach schwacher Leistung (${score} Punkte).`, kind: 'warn' });
  } else if (score >= rank.expected + 10 && c.strikes > 0) {
    c.strikes--;
    msgs.push('Starke Leistung – eine Verwarnung wurde gestrichen.');
  }
  let fired = false;
  if (c.strikes >= 3) {
    if (c.rank === 0) {
      fired = true;
      c.fired = true;
      msgs.push('Der Verband hat Ihren Vertrag aufgelöst. Karriere beendet.');
      c.history.push({ date: Date.now(), text: 'Entlassung durch den Verband.', kind: 'demo' });
    } else {
      c.rank--;
      c.reputation = RANKS[c.rank].minRep + 20;
      c.strikes = 0;
      msgs.push(`Degradierung zum ${RANKS[c.rank].name}.`);
      c.history.push({ date: Date.now(), text: `Degradierung zum ${RANKS[c.rank].name}.`, kind: 'demo' });
    }
  }
  const target = rankFor(c.reputation);
  if (!fired && target > c.rank) {
    c.rank = target;
    c.peakRank = Math.max(c.peakRank, c.rank);
    msgs.push(`BEFÖRDERUNG: Sie sind jetzt ${RANKS[c.rank].name}! Ab der nächsten Saison leiten Sie die ${RANKS[c.rank].series}.`);
    c.history.push({ date: Date.now(), text: `Beförderung zum ${RANKS[c.rank].name}.`, kind: 'promo' });
  }
  return { repDelta: delta, oldRank, newRank: c.rank, warning, fired, messages: msgs, seasonEnded: false };
}

export function startNextSeason(c: CareerState) {
  c.season++;
  const r = RANKS[c.rank];
  c.champ = newChampionship(`Saison ${c.season}`, r.series, r.races, r.incidentRate, r.difficulty, r.raceDistance);
  c.history.push({ date: Date.now(), text: `Saison ${c.season} beginnt: ${r.series} als ${r.name}.`, kind: 'season' });
}
