import type { SessionResult, SessionResultRow } from './types';
import type { Sim } from './engine';
import { PENALTY_LABEL } from './incidents';

export const POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];

export function fmtLap(t: number | null | undefined) {
  if (t === null || t === undefined || !isFinite(t)) return '—';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

export function fmtGap(t: number) {
  if (t < 60) return `+${t.toFixed(3)}`;
  return `+${fmtLap(t)}`;
}

export function fmtTod(sec: number, withSec = true) {
  const h = Math.floor(sec / 3600) % 24;
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}${withSec ? ':' + String(s).padStart(2, '0') : ''}`;
}

export function fmtClock(sec: number) {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

function penaltyStrings(sim: Sim, carId: string) {
  return sim.s.penalties.filter((p) => p.carId === carId).map((p) => (p.type === 'time_post' || p.type === 'grid' ? `${PENALTY_LABEL[p.type]} (${p.seconds}${p.type === 'grid' ? ' Pl.' : ' s'})` : PENALTY_LABEL[p.type]));
}

export function racePointsScale(sim: Sim): number[] {
  const s = sim.s;
  if (!s.abandoned) return POINTS;
  const frac = (s.classifiedLap ?? 0) / Math.max(1, s.totalLaps);
  if ((s.classifiedLap ?? 0) < 2) return [];
  if (frac < 0.25) return [6, 4, 3, 2, 1];
  if (frac < 0.5) return [13, 10, 8, 6, 5, 4, 3, 2, 1];
  if (frac < 0.75) return [19, 14, 12, 9, 8, 6, 5, 3, 2, 1];
  return POINTS;
}

export function computeResult(sim: Sim): SessionResult {
  const s = sim.s;
  const rows: SessionResultRow[] = [];
  if (s.type === 'RACE') {
    const fin = s.cars.filter((c) => c.status === 'finished' && c.finishOrder !== null);
    const lapsOf = (c: typeof fin[number]) => (s.abandoned && s.classifiedLap !== null ? Math.min(c.lap, s.classifiedLap) : c.lap);
    // order by laps, then penalty-adjusted time
    fin.sort((a, b) => {
      const dl = lapsOf(b) - lapsOf(a);
      if (dl !== 0) return dl;
      return a.totalTime + a.penaltyTime - (b.totalTime + b.penaltyTime);
    });
    const winner = fin[0];
    const winLaps = winner ? lapsOf(winner) : 0;
    const winTime = winner ? winner.totalTime + winner.penaltyTime : 0;
    const pts = racePointsScale(sim);
    fin.forEach((c, i) => {
      const laps = lapsOf(c);
      const classified = laps >= Math.floor(winLaps * 0.9);
      const t = c.totalTime + c.penaltyTime;
      rows.push({
        carId: c.id, position: i + 1, laps, bestLap: c.bestLap, totalTime: t,
        gap: i === 0 ? fmtClock(t) : laps < winLaps ? `+${winLaps - laps} ${winLaps - laps === 1 ? 'Runde' : 'Runden'}` : fmtGap(t - winTime),
        status: classified ? (c.penaltyTime ? `Zeitstrafe +${c.penaltyTime}s` : 'Im Ziel') : 'Nicht gewertet',
        penalties: penaltyStrings(sim, c.id), points: classified ? pts[i] ?? 0 : 0,
        compoundHistory: c.usedCompounds, pitStops: c.pitStops,
      });
    });
    const out = s.cars.filter((c) => !(c.status === 'finished' && c.finishOrder !== null));
    out.sort((a, b) => b.lap - a.lap || (a.status === 'dsq' ? 1 : 0) - (b.status === 'dsq' ? 1 : 0));
    for (const c of out) {
      rows.push({
        carId: c.id, position: rows.length + 1, laps: Math.max(0, c.lap), bestLap: c.bestLap, totalTime: null,
        gap: c.status === 'dsq' ? 'DSQ' : 'DNF', status: c.status === 'dsq' ? (c.retireReason ?? 'Disqualifiziert') : c.retireReason ?? 'Ausfall',
        penalties: penaltyStrings(sim, c.id), points: 0, compoundHistory: c.usedCompounds, pitStops: c.pitStops,
      });
    }
    // fastest lap bonus point not used (modern rules)
  } else {
    const list = [...s.cars].sort((a, b) => {
      const dq = (a.status === 'dsq' ? 1 : 0) - (b.status === 'dsq' ? 1 : 0);
      if (dq) return dq;
      return (a.bestLap ?? 1e9) - (b.bestLap ?? 1e9);
    });
    const best = list[0]?.bestLap ?? null;
    list.forEach((c, i) => {
      rows.push({
        carId: c.id, position: i + 1, laps: c.laps.length, bestLap: c.status === 'dsq' ? null : c.bestLap, totalTime: null,
        gap: c.status === 'dsq' ? 'DSQ' : c.bestLap === null ? 'Keine Zeit' : i === 0 ? fmtLap(c.bestLap) : best !== null ? fmtGap(c.bestLap - best) : '',
        status: c.status === 'dsq' ? 'Disqualifiziert' : c.status === 'stopped' ? 'Ausgefallen' : 'OK',
        penalties: penaltyStrings(sim, c.id), points: 0,
      });
    });
  }
  return { type: s.type, rows, fastestLap: s.fastestLap ? { carId: s.fastestLap.carId, time: s.fastestLap.time } : null, score: null, assisted: s.autoAssist };
}
