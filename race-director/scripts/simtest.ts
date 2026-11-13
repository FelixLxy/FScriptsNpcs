// Headless simulation test: runs a full weekend with the automatic deputy and prints statistics.
import { createWeekend, finalizeSession, nextSession } from '../src/sim/weekend';
import { Sim } from '../src/sim/engine';
import { autoAssist } from '../src/sim/assist';
import { driverById } from '../src/data/teams';
import { fmtLap } from '../src/sim/results';
import type { SessionType } from '../src/sim/types';

const track = process.argv[2] ?? 'lago';
const weather = (process.argv[3] ?? 'dynamic') as 'dynamic' | 'dry' | 'wet' | 'mixed';
const assist = process.argv[4] !== 'noassist';
const sessions: SessionType[] = (process.argv[5] ?? 'Q1,Q2,Q3,RACE').split(',') as SessionType[];

const w = createWeekend('free', {
  trackId: track, raceDistance: 0.3, practiceMinutes: 20, qualiScale: 0.6, incidentRate: Number(process.env.IR ?? 1), weatherMode: weather,
  sessions, difficulty: 0.5, seed: 1,
});

let overtakes = 0;
for (;;) {
  const sim = new Sim(w);
  sim.s.autoAssist = assist;
  sim.assist = autoAssist;
  sim.startSession();
  let guard = 0;
  let lastOrder = '';
  while (sim.s.phase !== 'finished' && guard++ < 400000) {
    sim.tick(0.1);
    if (sim.s.mode === 'grid' && sim.s.type === 'RACE' && sim.s.lightsOutAt !== null) sim.releaseStart();
    if (sim.s.type === 'RACE' && guard % 10 === 0) {
      const o = sim.runningOrder().map((c) => c.id).join();
      if (lastOrder) {
        const a = lastOrder.split(','), b = o.split(',');
        for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) { overtakes += 0.5; }
      }
      lastOrder = o;
    }
  }
  const s = sim.s;
  (globalThis as any).__ot = sim.overtakes;
  const res = finalizeSession(sim);
  console.log(`\n=== ${s.type} (${(s.time / 60).toFixed(1)} sim-min, ticks ${guard}) weather=${s.weather.kind} wet=${s.weather.wetness.toFixed(2)}`);
  for (const r of res.rows.slice(0, 20)) {
    const c = s.cars.find((x) => x.id === r.carId)!;
    console.log(`${String(r.position).padStart(2)} #${String(driverById(r.carId).number).padStart(2)} ${driverById(r.carId).short} laps=${r.laps} best=${fmtLap(r.bestLap)} ${r.gap} ${r.status} pits=${c.pitStops} tyres=${c.usedCompounds.join('')} pts=${r.points} ${r.penalties.join(';')}`);
  }
  const incTypes: Record<string, number> = {};
  for (const i of s.incidents) incTypes[i.type] = (incTypes[i.type] ?? 0) + 1;
  console.log('incidents', JSON.stringify(incTypes), 'hazards', s.hazards.length, 'SC', s.score.scDeployments, 'VSC', s.score.vscDeployments, 'red', s.score.redFlags, 'penalties', s.penalties.length);
  if (s.type === 'RACE') console.log('overtakes', (globalThis as any).__ot, 'fastest', s.fastestLap && fmtLap(s.fastestLap.time));
  if (res.score) console.log('score', JSON.stringify(res.score));
  if (!nextSession(w)) break;
}
console.log('log entries', w.log.length);
console.log(w.log.filter((l) => l.important).slice(0, 40).map((l) => `${l.session} L${l.lap} ${l.cat}: ${l.text}`).join('\n'));
