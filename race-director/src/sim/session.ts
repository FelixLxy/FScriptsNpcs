import type { CarState, Compound, SessionState, SessionType, WeekendState, WeatherState, ScoreTracker } from './types';
import { DRIVERS, teamById, driverById } from '../data/teams';
import { trackById } from '../data/tracks';
import { buildTrack } from './track';
import { initialWeather, idealCompound } from './weather';

export const TIMED: SessionType[] = ['FP1', 'FP2', 'FP3', 'Q1', 'Q2', 'Q3'];
export const ALL_SESSIONS: SessionType[] = ['FP1', 'FP2', 'FP3', 'Q1', 'Q2', 'Q3', 'RACE'];
export const SESSION_LABEL: Record<SessionType, string> = {
  FP1: '1. Freies Training', FP2: '2. Freies Training', FP3: '3. Freies Training',
  Q1: 'Qualifying Q1', Q2: 'Qualifying Q2', Q3: 'Qualifying Q3', RACE: 'Rennen',
};
export const SESSION_SHORT: Record<SessionType, string> = {
  FP1: 'FP1', FP2: 'FP2', FP3: 'FP3', Q1: 'Q1', Q2: 'Q2', Q3: 'Q3', RACE: 'RENNEN',
};
const TOD: Record<SessionType, number> = {
  FP1: 12.5 * 3600, FP2: 16 * 3600, FP3: 12.5 * 3600, Q1: 16 * 3600, Q2: 16.45 * 3600, Q3: 17 * 3600, RACE: 15 * 3600,
};

export const emptyScore = (): ScoreTracker => ({
  hazardResponses: [], hazardsMissed: 0, uncoveredSeconds: 0, unsafeMarshalSeconds: 0, secondaryIncidents: 0,
  msgAckTimes: [], msgUnacked: 0, criticalMsgMissed: 0, decisions: [], penaltiesWithoutInvestigation: 0,
  undecidedStewardable: 0, unnecessaryNeutralSeconds: 0, neutralSeconds: 0, redFlags: 0, unjustifiedRed: 0,
  scDeployments: 0, vscDeployments: 0, bwMissing: 0, boMissing: 0, boMissingSeconds: 0, blueFlagsShown: 0,
  medicalDelays: [], medicalMissed: 0, stormNoAction: 0, pitClosedCorrect: 0, investigationsOpened: 0,
  wrongFlagChanges: 0, greenWithHazard: 0, timeOverrun: 0, incidentsTotal: 0, recoveryDispatched: 0,
});

export function newCar(driverId: string): CarState {
  const d = driverById(driverId);
  return {
    id: d.id, driverId: d.id, teamId: d.teamId, pos: 0, lap: 0, speed: 0, status: 'garage', compound: 'M',
    tyreAge: 0, tyreWear: 0, usedCompounds: [], fuel: 1, damage: 0, looseParts: false, puncture: false,
    mechanicalIssue: 0, lapStart: NaN, sectorStart: NaN, curSectors: [], lastLap: null, bestLap: null, laps: [],
    pitStops: 0, pitPhase: 'none', pitTimer: 0, pitPlan: null, wantsPit: false, pitReason: '', pitSpeedMax: 0,
    spinTimer: 0, slowFactor: 1, trackLimits: 0, bwShown: false, flags: [], blueIgnored: 0, blueTimer: 0,
    penaltyTime: 0, warnings: 0, finishTime: null, finishOrder: null, retireReason: null, runPhase: 'garage',
    runLapsLeft: 0, garageTimer: 0, lapValid: true, noLapTime: true, timingIdx: -1, stintPlan: [],
    overtakeCooldown: 0, lastOvertakeAt: -100, heldTime: 0, jumpStart: false, gridSlot: 0, totalTime: 0,
    lapNoise: 0, unlapping: false, noOvertakeUntilLine: false, lapAtRed: 0, formationDist: 0, stalled: false,
    pitEmergency: false, pitSpeedPlan: 0, blueIgnorer: Math.random() < 0.15 + d.aggression * 0.15, dnfTimer: 0,
    hidden: false, reaction: 0.2, lastRejoinCheck: 0, timingTime: 0, scPitDone: false,
    form: (Math.random() + Math.random() + Math.random() - 1.5) * 0.45,
  };
}

function pace(id: string) {
  const d = driverById(id);
  const t = teamById(d.teamId);
  return (1 - t.performance) * 0.35 + (1 - d.skill) * 0.12;
}

/** grid order by expected pace with a bit of randomness (used when no qualifying was held) */
export function randomGrid(): string[] {
  return DRIVERS.map((d) => ({ id: d.id, v: pace(d.id) + Math.random() * 0.012 })).sort((a, b) => a.v - b.v).map((x) => x.id);
}

export function planStints(teamId: string, laps: number, wet: number): Compound[] {
  const t = teamById(teamId);
  const wc = idealCompound(wet);
  if (wc) return [wc, 'M', 'H'];
  if (laps <= 12) return t.strategy === 'aggressive' ? ['S', 'M'] : ['M', 'S'];
  if (laps <= 30) return t.strategy === 'conservative' ? ['M', 'H'] : ['S', 'H'];
  if (t.strategy === 'aggressive') return ['S', 'M', 'S'];
  if (t.strategy === 'conservative') return ['M', 'H'];
  return Math.random() < 0.5 ? ['S', 'H'] : ['M', 'H', 'S'];
}

export function participants(w: WeekendState, type: SessionType): string[] {
  if (type === 'Q2' && w.results.Q1) return w.results.Q1.rows.slice(0, 15).map((r) => r.carId);
  if (type === 'Q3' && w.results.Q2) return w.results.Q2.rows.slice(0, 10).map((r) => r.carId);
  return DRIVERS.map((d) => d.id);
}

export function createSession(w: WeekendState, type: SessionType, prevWeather?: WeatherState): SessionState {
  const st = w.settings;
  const def = trackById(st.trackId);
  const geo = buildTrack(def);
  const L = geo.length;
  let duration = 0;
  if (type.startsWith('FP')) duration = st.practiceMinutes * 60;
  else if (type === 'Q1') duration = Math.round(18 * 60 * st.qualiScale);
  else if (type === 'Q2') duration = Math.round(15 * 60 * st.qualiScale);
  else if (type === 'Q3') duration = Math.round(12 * 60 * st.qualiScale);
  const weather = prevWeather ? JSON.parse(JSON.stringify(prevWeather)) as WeatherState : initialWeather(st.weatherMode, def.rainChance);
  if (prevWeather && (type === 'FP2' || type === 'FP3' || type === 'Q1' || type === 'RACE')) {
    // new day or several hours later: weather re-rolled but correlated
    const fresh = initialWeather(st.weatherMode, def.rainChance);
    if (Math.random() < 0.6) Object.assign(weather, fresh);
  }
  const totalLaps = Math.max(3, Math.round(def.laps * st.raceDistance));
  const ids = participants(w, type);
  const cars = ids.map((id) => newCar(id));
  const s: SessionState = {
    type, phase: 'pre', time: 0, clock: duration, duration, tod0: TOD[type], totalLaps, leaderLap: 0,
    mode: type === 'RACE' ? 'grid' : 'green', modeSince: 0, lightsTimer: 0, lightsOn: 0,
    sectorFlags: geo.marshalSectors.map(() => 'green'), sectorFlagSince: geo.marshalSectors.map(() => 0),
    cars, sc: { active: false, pos: 0, speed: 0, phase: 'none', deployedAt: 0, lapsLed: 0, lappedMayOvertake: false, caughtLeader: false, lastLinePos: 0 },
    hazards: [], incidents: [], radio: [], penalties: [], pitLaneOpen: true, pitExitGreen: type !== 'RACE', pitSpeedLimit: 80,
    weather, timingFirst: [], redOrder: null, restartPending: 'none', chequeredAt: null, finishedCount: 0,
    trackGrip: type === 'FP1' ? 0.985 : 0.995, fastestLap: null, score: emptyScore(), replayBuf: [], lastReplayAt: 0,
    simSpeed: type === 'RACE' ? 4 : 10, nextId: 1, abandoned: false, classifiedLap: null, autoAssist: false,
    qualiCut: type === 'Q1' ? 15 : type === 'Q2' ? 10 : 0, vscEndAt: null, lastGreenAt: 0, radioCooldown: {},
    techChecked: false, difficulty: st.difficulty, raceTime: 0,
    raceTimeLimit: Math.round(totalLaps * geo.baseLapTime * 1.9 + 900), leaderGoAt: -1, lightsOutAt: null,
    startAborted: 0, blueAuto: true, weatherMode: st.weatherMode, rainChance: def.rainChance,
    incidentRate: st.incidentRate, lastMinuteRadio: 0, unrest: 0, weatherRequired: 0, pitEvents: [], weatherHist: [],
  };
  const wet = weather.wetness;
  if (type === 'RACE') {
    let order = (w.grid ?? randomGrid()).filter((id) => ids.includes(id));
    // apply grid penalties
    const pen = w.gridPenalties;
    if (Object.keys(pen).length) {
      const withPen = order.map((id, i) => ({ id, slot: i + (pen[id] ?? 0) + (pen[id] ? 0.5 : 0) }));
      order = withPen.sort((a, b) => a.slot - b.slot).map((x) => x.id);
    }
    order.forEach((id, i) => {
      const c = cars.find((x) => x.id === id)!;
      c.status = 'grid';
      c.gridSlot = i;
      c.pos = L - 14 - i * 8;
      c.lap = -1;
      c.stintPlan = planStints(c.teamId, totalLaps, wet);
      c.compound = c.stintPlan.shift()!;
      c.usedCompounds = [c.compound];
      c.fuel = 1;
      c.noLapTime = true;
      c.runPhase = 'push';
      const d = driverById(id);
      c.reaction = 0.16 + Math.random() * 0.2 + (1 - d.skill) * 0.2;
      c.jumpStart = Math.random() < 0.012 + d.aggression * 0.02;
      c.stalled = Math.random() < 0.012 * st.incidentRate;
    });
    s.cars.sort((a, b) => a.gridSlot - b.gridSlot);
  } else {
    const isQ = type.startsWith('Q');
    for (const c of cars) {
      c.status = 'garage';
      c.runPhase = 'garage';
      c.garageTimer = isQ ? Math.random() * duration * 0.35 : 20 + Math.random() * Math.min(600, duration * 0.4);
      c.fuel = isQ ? 0.08 : 0.3 + Math.random() * 0.5;
      c.pos = geo.pitBox;
      c.compound = idealCompound(wet) ?? (isQ ? 'S' : (['S', 'M', 'H'] as Compound[])[Math.floor(Math.random() * 3)]);
    }
  }
  return s;
}
