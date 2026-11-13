import type { SessionType, WeekendSettings, WeekendState } from './types';
import { createSession, SESSION_LABEL } from './session';
import { Sim } from './engine';
import { computeResult } from './results';
import { computeScore } from './scoring';
import { DRIVERS } from '../data/teams';
import { trackById } from '../data/tracks';

export function createWeekend(mode: WeekendState['mode'], settings: WeekendSettings, gridPenalties: Record<string, number> = {}): WeekendState {
  const w: WeekendState = {
    id: 'w' + Date.now().toString(36),
    mode,
    createdAt: Date.now(),
    settings,
    sessionIdx: 0,
    session: null,
    results: {},
    grid: null,
    gridPenalties: { ...gridPenalties },
    log: [],
    allIncidents: [],
    allPenalties: [],
    done: false,
  };
  w.session = createSession(w, settings.sessions[0]);
  w.log.push({ id: 1, time: 0, tod: w.session.tod0 - 1800, session: settings.sessions[0], lap: 0, cat: 'session', text: `Rennwochenende ${trackById(settings.trackId).name} eröffnet. Race Control besetzt.`, important: true });
  return w;
}

export function buildGrid(w: WeekendState): string[] {
  const order: string[] = [];
  const add = (ids: string[]) => ids.forEach((id) => { if (!order.includes(id)) order.push(id); });
  const back: string[] = [];
  for (const t of ['Q3', 'Q2', 'Q1'] as SessionType[]) {
    const r = w.results[t];
    if (!r) continue;
    for (const row of r.rows) {
      if (row.gap === 'DSQ') back.push(row.carId);
      else if (!order.includes(row.carId) && !back.includes(row.carId)) order.push(row.carId);
    }
  }
  if (!order.length) return [];
  add(DRIVERS.map((d) => d.id).filter((id) => !back.includes(id)));
  add(back);
  return order;
}

/** finalizes the current session: stores results, score, incidents */
export function finalizeSession(sim: Sim) {
  const w = sim.w;
  const s = sim.s;
  if (s.phase !== 'finished') sim.endSession();
  const res = computeResult(sim);
  if (!s.autoAssist) res.score = computeScore(sim);
  w.results[s.type] = res;
  w.allIncidents.push(...s.incidents.map((i) => ({ ...i, replay: [] })));
  w.allPenalties.push(...s.penalties);
  if (s.type === 'Q3' || (s.type.startsWith('Q') && !w.settings.sessions.includes(next(s.type)!))) {
    w.grid = buildGrid(w);
  }
  if (s.type === 'RACE') w.done = true;
  return res;
}

function next(t: SessionType): SessionType | null {
  const all: SessionType[] = ['FP1', 'FP2', 'FP3', 'Q1', 'Q2', 'Q3', 'RACE'];
  const i = all.indexOf(t);
  return all[i + 1] ?? null;
}

export function nextSession(w: WeekendState): boolean {
  const prevWeather = w.session?.weather;
  if (w.sessionIdx >= w.settings.sessions.length - 1) return false;
  w.sessionIdx++;
  const type = w.settings.sessions[w.sessionIdx];
  if (type === 'RACE' && !w.grid) w.grid = buildGrid(w).length ? buildGrid(w) : null;
  w.session = createSession(w, type, prevWeather);
  w.log.push({ id: w.log.length + 1, time: 0, tod: w.session.tod0 - 600, session: type, lap: 0, cat: 'session', text: `${SESSION_LABEL[type]} vorbereitet.`, important: false });
  return true;
}

export function weekendScore(w: WeekendState): number | null {
  const weights: Record<SessionType, number> = { FP1: 0.5, FP2: 0.5, FP3: 0.5, Q1: 1, Q2: 1, Q3: 1, RACE: 3 };
  let t = 0, ws = 0;
  for (const [k, r] of Object.entries(w.results)) {
    if (!r?.score) continue;
    t += r.score.overall * weights[k as SessionType];
    ws += weights[k as SessionType];
  }
  return ws ? Math.round(t / ws) : null;
}

export const FORMAT_SESSIONS: Record<string, SessionType[]> = {
  full: ['FP1', 'FP2', 'FP3', 'Q1', 'Q2', 'Q3', 'RACE'],
  short: ['FP3', 'Q1', 'Q2', 'Q3', 'RACE'],
  quali_race: ['Q1', 'Q2', 'Q3', 'RACE'],
  race: ['RACE'],
};
export const FORMAT_LABEL: Record<string, string> = {
  full: 'Volles Wochenende (FP1–FP3, Q1–Q3, Rennen)',
  short: 'Kompakt (FP3, Qualifying, Rennen)',
  quali_race: 'Qualifying + Rennen',
  race: 'Nur Rennen',
};
