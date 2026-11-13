import type {
  CarState, Compound, DriverFlag, GlobalMode, Hazard, HazardType, Incident, IncidentType, LogCategory, Penalty,
  PenaltyType, RadioMsg, RadioSource, RcAction, SectorFlag, SessionState, TrackGeo, WeekendState,
} from './types';
import { buildTrack, marshalSectorAt, nearestCorner, timingSector, vmaxAt, sampleIdx } from './track';
import { trackById } from '../data/tracks';
import { driverById, teamById, TEAMS } from '../data/teams';
import { COMPOUND_INFO, idealCompound, stepWeather, weatherPaceMult, weatherRiskMult, WEATHER_LABEL } from './weather';
import { buildIncidentContent, dname, INCIDENT_LABEL, num, PENALTY_LABEL, scoreDecision } from './incidents';
import { SESSION_LABEL, TIMED } from './session';

export interface Toast { id: number; text: string; level: 'info' | 'warn' | 'danger' | 'ok'; t: number }

export const MODE_LABEL: Record<GlobalMode, string> = {
  green: 'GRÜN', vsc: 'VIRTUAL SAFETY CAR', vsc_ending: 'VSC ENDING', sc: 'SAFETY CAR', sc_in: 'SAFETY CAR IN THIS LAP',
  fcy: 'FULL COURSE YELLOW', red: 'ROTE FLAGGE', chequered: 'ZIELFLAGGE', formation: 'FORMATIONSRUNDE', grid: 'STARTAUFSTELLUNG', lights: 'STARTVORGANG',
};

export const FLAG_LEVEL: Record<SectorFlag, number> = { green: 0, white: 0, yellow: 1, double_yellow: 2 };
export const LEVEL_NAME = ['—', 'Gelb', 'Doppelt Gelb', 'VSC/FCY', 'Safety Car', 'Rote Flagge'];
export function globalLevel(m: GlobalMode) {
  if (m === 'vsc' || m === 'vsc_ending' || m === 'fcy') return 3;
  if (m === 'sc' || m === 'sc_in') return 4;
  if (m === 'red') return 5;
  return 0;
}
const MITIGATION = [1, 0.35, 0.15, 0.05, 0.02, 0];
const TP = 20; // timing points per lap
const rnd = Math.random;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const gauss = () => (rnd() + rnd() + rnd() - 1.5) / 1.5;

interface Ent { id: string; car: CarState | null; pos: number; newPos: number; speed: number; v: number }

export class Sim {
  w: WeekendState;
  s: SessionState;
  geo: TrackGeo;
  toasts: Toast[] = [];
  private toastId = 0;
  version = 0;
  private boxU: Record<string, number> = {};

  constructor(w: WeekendState) {
    this.w = w;
    this.s = w.session!;
    this.geo = buildTrack(trackById(w.settings.trackId));
    const L = this.geo.length;
    const entryU = 0;
    const boxBase = this.geo.pitBox - this.geo.pitEntry;
    TEAMS.forEach((t, i) => (this.boxU[t.id] = boxBase + (i - 4.5) * 10 - 20));
    void entryU; void L;
  }

  // ===================== helpers =====================
  get L() { return this.geo.length; }
  tod() { return this.s.tod0 + this.s.time; }
  uid(p: string) { return `${p}${this.s.nextId++}`; }
  car(id: string) { return this.s.cars.find((c) => c.id === id)!; }
  isRace() { return this.s.type === 'RACE'; }
  isTimed() { return TIMED.includes(this.s.type); }
  total(c: CarState) { return c.lap * this.L + c.pos; }
  where(pos: number) {
    const corner = nearestCorner(this.geo, pos);
    const ms = marshalSectorAt(this.geo, pos) + 1;
    return corner ? `in Kurve ${corner} (Marshal-Sektor ${ms})` : `in Marshal-Sektor ${ms}`;
  }
  pu(pos: number) { return pos >= this.geo.pitEntry ? pos - this.geo.pitEntry : pos + this.L - this.geo.pitEntry; }
  pitExitU() { return this.geo.pitExit + this.L - this.geo.pitEntry; }

  toast(text: string, level: Toast['level'] = 'info') {
    this.toasts.push({ id: ++this.toastId, text, level, t: Date.now() });
    if (this.toasts.length > 6) this.toasts.shift();
  }

  log(cat: LogCategory, text: string, important = false) {
    const s = this.s;
    this.w.log.push({ id: this.w.log.length + 1, time: s.time, tod: this.tod(), session: s.type, lap: Math.max(0, s.leaderLap), cat, text, important });
  }

  radio(source: RadioSource, from: string, text: string, priority: RadioMsg['priority'] = 'normal', actions: RadioMsg['actions'] = [], needsAck = true, key?: string) {
    const s = this.s;
    if (key) {
      if ((s.radioCooldown[key] ?? -1e9) > s.time) return null;
      s.radioCooldown[key] = s.time + 90;
    }
    const m: RadioMsg = { id: this.uid('m'), time: s.time, tod: this.tod(), source, from, text, priority, acknowledged: false, ackAt: null, actions, needsAck };
    s.radio.push(m);
    if (s.radio.length > 250) s.radio.splice(0, s.radio.length - 250);
    if (priority === 'critical') this.toast(`${from}: ${text}`, 'danger');
    return m;
  }

  // ===================== main tick =====================
  step(realDt: number) {
    const s = this.s;
    if (s.phase !== 'running') return;
    const simDt = Math.min(realDt, 0.25) * s.simSpeed;
    const dt = 0.1;
    let acc = simDt;
    while (acc > 1e-6) {
      const d = Math.min(dt, acc);
      this.tick(d);
      acc -= d;
      if (s.phase !== 'running') break;
    }
    this.version++;
  }

  tick(dt: number) {
    const s = this.s;
    s.time += dt;
    if (this.isTimed()) {
      if (s.mode !== 'red' && s.mode !== 'chequered') {
        s.clock = Math.max(0, s.clock - dt);
        if (s.clock <= 0) this.timedChequered();
      }
      s.trackGrip = Math.min(1.012, s.trackGrip + dt * 0.0000035);
    } else if (s.lightsOutAt !== null && s.mode !== 'red') {
      s.raceTime += dt;
      if (s.raceTime > s.raceTimeLimit && s.chequeredAt === null && s.totalLaps > s.leaderLap + 1) {
        s.totalLaps = s.leaderLap + 1;
        this.log('session', `Maximale Renndauer erreicht – Rennen endet nach Runde ${s.totalLaps}.`, true);
        this.toast('Zeitlimit erreicht – letzte Runde', 'warn');
      }
    }
    const wchange = stepWeather(s.weather, dt, s.time, s.weatherMode, s.rainChance);
    const wh = s.weatherHist[s.weatherHist.length - 1];
    if (!wh || s.time - wh.t >= 20) { s.weatherHist.push({ t: s.time, wet: s.weather.wetness, rain: s.weather.rain }); if (s.weatherHist.length > 400) s.weatherHist.shift(); }
    if (wchange) this.onWeatherChange(wchange);
    this.updateModes(dt);
    this.updateCars(dt);
    this.updateHazards(dt);
    this.updateMonitoring(dt);
    this.recordReplay();
    if (s.autoAssist) this.assist?.(this);
    this.checkSessionEnd();
  }

  assist: ((sim: Sim) => void) | null = null;

  // ===================== weather =====================
  onWeatherChange(k: string) {
    const s = this.s;
    this.log('weather', `Wetterwechsel: ${WEATHER_LABEL[s.weather.kind]} (Streckennässe ${(s.weather.wetness * 100).toFixed(0)} %).`, s.weather.kind === 'storm');
    const lvl = s.weather.kind === 'storm' ? 'critical' : s.weather.kind === 'heavy_rain' ? 'high' : 'normal';
    const actions: RadioMsg['actions'] = [];
    if (s.weather.kind === 'storm') actions.push({ label: 'Safety Car', action: { kind: 'sc' } }, { label: 'Rote Flagge', action: { kind: 'red' } });
    if (s.weather.kind === 'heavy_rain') actions.push({ label: 'Safety Car', action: { kind: 'sc' } }, { label: 'VSC', action: { kind: 'vsc' } });
    this.radio('weather', 'Wetterdienst', `${WEATHER_LABEL[s.weather.kind]} über der Strecke. Prognose: ${s.weather.forecast[0] ? WEATHER_LABEL[s.weather.forecast[0].kind] + ' in ~' + s.weather.forecast[0].inMin + ' min' : '—'}.`, lvl, actions, lvl !== 'normal');
    for (const c of s.cars) this.decidePit(c);
    void k;
  }

  // ===================== global modes =====================
  setMode(m: GlobalMode) {
    const s = this.s;
    s.mode = m;
    s.modeSince = s.time;
  }

  updateModes(dt: number) {
    const s = this.s;
    if (s.mode === 'lights') {
      s.lightsTimer += dt;
      const lit = Math.min(5, Math.floor(s.lightsTimer));
      if (lit > s.lightsOn) s.lightsOn = lit;
      if (s.lightsTimer >= 5 + (s.leaderGoAt > 0 ? s.leaderGoAt : 1.2)) this.lightsOut();
    }
    if (s.mode === 'vsc_ending' && s.vscEndAt !== null && s.time >= s.vscEndAt) {
      this.setMode('green');
      s.vscEndAt = null;
      s.lastGreenAt = s.time;
      this.log('flag', 'Grüne Flagge – VSC beendet.', true);
      this.toast('Grüne Flagge', 'ok');
    }
    if (s.mode === 'vsc' || s.mode === 'vsc_ending' || s.mode === 'fcy' || s.mode === 'sc' || s.mode === 'sc_in' || s.mode === 'red') s.score.neutralSeconds += dt;
    if (s.sc.active) this.updateSC(dt);
  }

  // ===================== race start =====================
  startFormation() {
    const s = this.s;
    if (!this.isRace() || s.mode !== 'grid') return;
    s.phase = 'running';
    this.setMode('formation');
    for (const c of s.cars) {
      if (c.status !== 'grid') continue;
      c.status = 'running';
      c.formationDist = 0;
    }
    this.log('session', 'Formationsrunde gestartet.', true);
    this.toast('Formationsrunde', 'info');
  }

  releaseStart() {
    const s = this.s;
    if (!this.isRace() || s.mode !== 'grid') return;
    if (s.phase !== 'running') s.phase = 'running';
    this.setMode('lights');
    s.lightsTimer = 0;
    s.lightsOn = 0;
    s.leaderGoAt = 0.3 + rnd() * 2.4; // random hold after 5 lights
    this.log('session', 'Startfreigabe – Startampel aktiviert.', true);
  }

  abortStart() {
    const s = this.s;
    if (!this.isRace() || (s.mode !== 'lights' && s.mode !== 'grid' && s.mode !== 'formation')) return;
    s.startAborted++;
    s.totalLaps = Math.max(2, s.totalLaps - 1);
    for (const c of s.cars) {
      if (c.stalled) {
        c.stalled = false;
        c.status = 'pit';
        c.pitPhase = 'queue';
        c.pos = this.geo.pitExit - 5;
        c.speed = 0;
        c.lap = 0; // already past the line – starts its first lap from the pit lane
        c.lapStart = NaN;
        c.noLapTime = true;
        this.log('pit', `#${num(c.id)} wird in die Boxengasse geschoben und startet aus der Boxengasse.`);
      } else if (c.status === 'grid') {
        c.status = 'running';
        c.formationDist = 0;
      }
    }
    s.lightsOn = 0;
    this.setMode('formation');
    this.log('session', `Start abgebrochen – zusätzliche Formationsrunde. Renndistanz auf ${s.totalLaps} Runden reduziert.`, true);
    this.toast('Start abgebrochen – Extra-Formationsrunde', 'warn');
  }

  private lightsOut() {
    const s = this.s;
    s.lightsOn = 0;
    const restart = s.lightsOutAt !== null;
    this.setMode('green');
    s.leaderGoAt = -1;
    if (!restart) { s.lightsOutAt = s.time; s.raceTime = 0; }
    s.lastGreenAt = s.time;
    s.pitExitGreen = true;
    this.log('session', restart ? 'Lichter aus – Neustart erfolgt!' : 'Lichter aus – Rennen gestartet!', true);
    this.toast(restart ? 'Neustart!' : 'RENNSTART!', 'ok');
    for (const c of s.cars) {
      if (c.status !== 'grid') continue;
      if (c.stalled) {
        this.addHazard('car_stopped', c.pos, { carIds: [c.id], severity: 3, onTrack: true, desc: `#${num(c.id)} steht abgewürgt in der Startaufstellung` });
        c.status = 'stopped';
        c.retireReason = 'Motor abgewürgt';
        this.log('incident', `#${num(c.id)} bleibt beim Start stehen!`, true);
        continue;
      }
      c.status = 'running';
      c.spinTimer = c.reaction; // reaction delay
      c.speed = 0;
      if (c.jumpStart && !restart) {
        c.jumpStart = false;
        const guilty = rnd() < 0.75;
        this.createIncident('jump_start', [c.id], { culprit: guilty ? c.id : null, level: guilty ? 2 : 0, meta: { reaction: guilty ? (-0.05 - rnd() * 0.1).toFixed(2) : (0.12 + rnd() * 0.05).toFixed(2) } });
      }
    }
  }

  // ===================== car update =====================
  carLapTime(c: CarState) {
    const s = this.s;
    const d = driverById(c.driverId);
    const t = teamById(c.teamId);
    let lt = this.geo.baseLapTime * (1 + (1 - t.performance) * 0.35 + (1 - d.skill) * 0.12);
    const ci = COMPOUND_INFO[c.compound];
    lt += ci.pace;
    const wr = c.tyreWear;
    lt += wr < 0.6 ? wr * 1.1 : 0.66 + (wr - 0.6) * (wr - 0.6) * 22;
    if (c.tyreAge === 0 && this.isRace() && c.lap > 0) lt += 0.3;
    lt += c.fuel * (this.isRace() ? 2.8 : 1.6);
    lt += c.damage * 5;
    lt *= weatherPaceMult(c.compound, s.weather.wetness, d.wetSkill);
    lt *= 2 - s.trackGrip;
    if (s.weather.trackTemp < 18 && 'SMH'.includes(c.compound)) lt += 0.4;
    lt += c.lapNoise + c.form;
    lt += c.mechanicalIssue * 4;
    return lt;
  }

  /** desired speed of a car ignoring traffic */
  targetSpeed(c: CarState): number {
    const s = this.s;
    const vm = vmaxAt(this.geo, c.pos);
    let v = vm * (this.geo.baseLapTime / this.carLapTime(c));
    if (c.status === 'slow') v *= c.slowFactor;
    if (s.mode === 'formation') return Math.min(v * 0.55, 48);
    if (this.isTimed()) {
      if (c.runPhase === 'out') v *= 0.84;
      else if (c.runPhase === 'in' || c.runPhase === 'cool') v *= 0.8;
    }
    if (c.status === 'finished') return Math.min(v * 0.55, 40);
    const ms = marshalSectorAt(this.geo, c.pos);
    const f = s.sectorFlags[ms];
    const aggr = driverById(c.driverId).aggression;
    if (f === 'yellow') v *= 0.955 + aggr * 0.02;
    else if (f === 'double_yellow') v *= 0.86;
    else if (f === 'white') v *= 0.98;
    if (c.flags.includes('black') || c.flags.includes('bo') || (c.wantsPit && c.pitEmergency)) v *= 0.92;
    switch (s.mode) {
      case 'vsc':
      case 'vsc_ending': v = Math.min(v, vm * 0.6); break;
      case 'fcy': v = Math.min(v, 22.2); break;
      case 'red': v = Math.min(v, 28); break;
      case 'sc':
      case 'sc_in':
        if (c.unlapping) v = Math.min(v, vm * 0.8);
        else v = Math.min(v, vm * 0.74);
        break;
      case 'green':
        if (s.leaderGoAt > 0 && this.isLeaderOnTrack(c) && c.pos < s.leaderGoAt && c.pos > this.L * 0.4) v = Math.min(v, vm * 0.58);
        break;
    }
    return v;
  }

  leaderId: string | null = null;
  overtakes = 0;
  isLeaderOnTrack(c: CarState) {
    return this.leaderId === c.id;
  }

  runningOrder(): CarState[] {
    return this.s.cars.filter((c) => c.status === 'running' || c.status === 'slow' || c.status === 'spun' || c.status === 'pit')
      .sort((a, b) => this.total(b) - this.total(a));
  }

  updateCars(dt: number) {
    const s = this.s;
    const L = this.L;
    const ents: Ent[] = [];
    this.leaderId = s.leaderGoAt > 0 ? (this.runningOrder()[0]?.id ?? null) : null;
    for (const c of s.cars) {
      switch (c.status) {
        case 'garage': this.garageLogic(c, dt); break;
        case 'pit': this.pitLogic(c, dt); break;
        case 'grid': ents.push({ id: c.id, car: c, pos: c.pos, newPos: c.pos, speed: 0, v: 0 }); break;
        case 'finished': {
          if (!c.hidden) {
            c.speed = Math.min(40, vmaxAt(this.geo, c.pos) * 0.5);
            c.pos += c.speed * dt;
            c.formationDist += c.speed * dt;
            if (c.formationDist > 900) c.hidden = true;
            if (c.pos >= L) c.pos -= L;
          }
          break;
        }
        case 'running': case 'slow': case 'spun': {
          c.overtakeCooldown = Math.max(0, c.overtakeCooldown - dt);
          let tv = this.targetSpeed(c);
          if (c.spinTimer > 0) {
            c.spinTimer -= dt;
            tv = 0;
            if (c.spinTimer <= 0 && c.status === 'spun') {
              c.status = c.puncture || c.damage > 0.4 ? 'slow' : 'running';
              this.checkRejoin(c);
            }
          }
          const acc = tv > c.speed ? (c.speed < 20 ? 9 : 11) : 45;
          const v = tv > c.speed ? Math.min(tv, c.speed + acc * dt) : Math.max(tv, c.speed - acc * dt);
          ents.push({ id: c.id, car: c, pos: c.pos, newPos: c.pos + v * dt, speed: v, v: tv });
          break;
        }
      }
    }
    if (s.sc.active) ents.push({ id: 'SC', car: null, pos: s.sc.pos, newPos: s.sc.pos + s.sc.speed * dt, speed: s.sc.speed, v: s.sc.speed });
    if (ents.length) this.resolveTraffic(ents, dt);
    // apply
    for (const e of ents) {
      if (!e.car) {
        s.sc.pos = ((e.newPos % L) + L) % L;
        s.sc.speed = e.speed;
        continue;
      }
      const c = e.car;
      if (c.status === 'grid') continue;
      const old = c.pos;
      const moved = e.newPos - e.pos;
      c.speed = e.speed;
      if (s.mode === 'formation') {
        c.formationDist += moved;
        if (c.formationDist >= L - 2) {
          c.pos = L - 14 - c.gridSlot * 8;
          c.status = 'grid';
          c.speed = 0;
          continue;
        }
      }
      let np = old + moved;
      if (np >= L) np -= L;
      if (np < 0) np += L;
      c.pos = np;
      this.afterMove(c, old, moved, dt);
    }
    if (s.mode === 'formation' && s.cars.every((c) => c.status !== 'running')) {
      // all cars on the grid – stalled check
      const st = s.cars.find((c) => c.stalled && c.status === 'grid');
      if (st && !s.radioCooldown['stall' + st.id]) {
        s.radioCooldown['stall' + st.id] = 1;
        this.radio('marshal', 'Startaufstellung', `Fahrer von Fahrzeug ${num(st.id)} winkt – Motor abgewürgt in Startreihe ${Math.floor(st.gridSlot / 2) + 1}!`, 'critical',
          [{ label: 'Start abbrechen', action: { kind: 'red' } }]);
      }
      this.setMode('grid');
      this.releaseStart();
    }
  }

  /** sequential following / overtaking resolution on the circular track */
  resolveTraffic(ents: Ent[], dt: number) {
    const s = this.s;
    const L = this.L;
    ents.sort((a, b) => a.pos - b.pos);
    const n = ents.length;
    if (n < 2) return;
    // find break point: entity with biggest gap to its ahead
    let bi = 0, bg = -1;
    for (let i = 0; i < n; i++) {
      const a = ents[(i + 1) % n];
      const g = ((a.pos - ents[i].pos) % L + L) % L || L;
      if (g > bg) { bg = g; bi = i; }
    }
    for (let k = 0; k < n; k++) {
      const i = (bi - k + n * 2) % n;
      if (k === 0) continue; // the free car
      const e = ents[i];
      const a = ents[(i + 1) % n];
      if (!e.car && !a.car) continue;
      const g0 = ((a.pos - e.pos) % L + L) % L;
      const ng = g0 + (a.newPos - a.pos) - (e.newPos - e.pos);
      const neutral = s.mode === 'sc' || s.mode === 'sc_in';
      const minGap = e.car && (e.car.status === 'grid') ? 0 : neutral ? (a.car ? 16 : 22) : s.mode === 'formation' ? 7 : 5.5;
      if (ng >= minGap) continue;
      if (e.car && e.car.status === 'grid') continue;
      if (this.tryPass(e, a, ng, dt)) {
        e.newPos = a.newPos + 2;
        continue;
      }
      // blocked
      e.newPos = e.pos + Math.max(0, g0 + (a.newPos - a.pos) - minGap);
      e.speed = Math.min(e.speed, Math.max(a.speed, (e.newPos - e.pos) / dt));
      if (e.car) e.car.heldTime += dt;
    }
  }

  overtakeAllowed(c: CarState) {
    const s = this.s;
    if (s.mode !== 'green' && s.mode !== 'chequered') return false;
    if (c.noOvertakeUntilLine || s.leaderGoAt > 0) return false;
    const f = s.sectorFlags[marshalSectorAt(this.geo, c.pos)];
    return f !== 'yellow' && f !== 'double_yellow';
  }

  tryPass(e: Ent, a: Ent, ng: number, dt: number): boolean {
    const s = this.s;
    const ec = e.car;
    const ac = a.car;
    if (!ec) return !!ac && (ac.status === 'slow' || ac.status === 'spun' || ac.status === 'finished' || ac.unlapping || ac.speed < e.speed * 0.6);
    if (s.mode === 'formation' || s.mode === 'lights') return false;
    // passing the safety car only when unlapping
    if (!ac) {
      if (ec.unlapping) { ec.unlapping = false; this.log('safety', `#${num(ec.id)} überholt das Safety Car und rundet sich zurück.`); return true; }
      return false;
    }
    if (ac.status === 'finished') return true;
    const ri = s.incidentRate * (1 + s.unrest);
    // stationary / slow obstacle
    if (ac.status === 'spun' || ac.status === 'grid' || ac.status === 'slow' || ac.speed < e.speed * 0.5) {
      if (ac.speed < 3 && rnd() < 0.02 * MITIGATION[this.coverageAt(ac.pos)] * ri && ec.overtakeCooldown <= 0) {
        ec.overtakeCooldown = 5;
        this.collision(ec, ac, true);
      }
      return true;
    }
    // unlapping cars under SC ghost through
    if (ec.unlapping) return true;
    const eTot = this.total(ec), aTot = this.total(ac);
    const lapped = this.isRace() && eTot > aTot + this.L * 0.5;
    const de = driverById(ec.driverId), da = driverById(ac.driverId);
    // timed sessions: slow cars make room for cars on push laps
    if (this.isTimed()) {
      if (ec.runPhase === 'push' && ac.runPhase !== 'push') {
        if (ec.heldTime > 1.2 && rnd() < 0.08 && s.type.startsWith('Q') && !s.radioCooldown['imp' + ac.id + ec.id]) {
          s.radioCooldown['imp' + ac.id + ec.id] = 1;
          const guilty = rnd() < 0.65;
          this.createIncident('impeding', [ac.id, ec.id], { culprit: guilty ? ac.id : null, level: guilty ? (rnd() < 0.7 ? 6 : 1) : 0, pos: ac.pos });
          this.radio('team', teamById(ec.teamId).name, `Fahrzeug ${num(ac.id)} hat uns auf der schnellen Runde blockiert! Bitte untersuchen.`, 'normal');
        }
        if (rnd() < 0.25) { ec.heldTime = 0; return true; }
        return false;
      }
      if (ec.speed > a.speed * 1.03 && rnd() < 0.04) return true;
      return false;
    }
    if (lapped && this.overtakeAllowed(ec)) {
      // blue flag situation
      ac.blueTimer += dt;
      const forced = ac.flags.includes('blue');
      if (forced || (!ac.blueIgnorer && rnd() < 0.18) || (ac.blueIgnorer && rnd() < 0.015)) {
        ac.blueTimer = 0;
        ac.flags = ac.flags.filter((f) => f !== 'blue');
        return true;
      }
      if (ac.blueTimer > 8 && !s.radioCooldown['blue' + ac.id]) {
        s.radioCooldown['blue' + ac.id] = s.time + 9999;
        ac.blueIgnored++;
        this.radio('team', teamById(ec.teamId).name, `Fahrzeug ${num(ac.id)} ignoriert die blauen Flaggen! Wir verlieren Zeit.`, 'normal',
          [{ label: `Blaue Flagge #${num(ac.id)}`, action: { kind: 'driver_flag', carId: ac.id, flag: 'blue' } }]);
        this.createIncident('blue_ignored', [ac.id, ec.id], { culprit: ac.id, level: rnd() < 0.8 ? 2 : 1, meta: { count: 3 + Math.floor(rnd() * 4) } });
      }
      return false;
    }
    if (ec.overtakeCooldown > 0) return false;
    const advantage = this.carLapTime(ac) / this.carLapTime(ec) - 1;
    const vm = vmaxAt(this.geo, ec.pos);
    const zone = Math.pow(vm / 92, 3);
    let pAttempt = clamp(0.012 + advantage * 7, 0, 0.3) * zone * (0.5 + de.aggression) * (dt * 10);
    if (ec.heldTime > 8) pAttempt *= 1.5;
    if (rnd() > pAttempt) return false;
    ec.overtakeCooldown = 2.5;
    // overtaking forbidden?
    if (!this.overtakeAllowed(ec)) {
      if (rnd() < (s.mode === 'green' ? 0.03 : 0.004) * de.aggression * ri && !ec.noOvertakeUntilLine) {
        const f = s.sectorFlags[marshalSectorAt(this.geo, ec.pos)];
        if (f === 'yellow' || f === 'double_yellow') {
          const guilty = rnd() < 0.85;
          this.createIncident('yellow_overtake', [ec.id, ac.id], { culprit: guilty ? ec.id : null, level: guilty ? 3 : 0 });
          return true;
        } else if (s.mode === 'vsc' || s.mode === 'sc' || s.mode === 'fcy' || s.mode === 'sc_in') {
          this.createIncident('yellow_overtake', [ec.id, ac.id], { culprit: ec.id, level: 3, meta: { mode: s.mode } });
          return true;
        }
      }
      return false;
    }
    const wet = s.weather.wetness;
    let pSucc = 0.42 + (de.skill - da.skill) * 2 + advantage * 9 - da.aggression * 0.12 + de.aggression * 0.08;
    pSucc = clamp(pSucc, 0.08, 0.9);
    const pContact = 0.016 * (0.4 + de.aggression + da.aggression * 0.5) * (1 + wet * 1.5) * ri * (0.6 + s.difficulty * 0.8);
    const r = rnd();
    if (r < pContact) {
      this.collision(ec, ac, false);
      return rnd() < 0.5;
    }
    if (rnd() < pSucc) {
      ec.heldTime = 0;
      ec.lastOvertakeAt = s.time;
      this.overtakes++;
      if (rnd() < 0.025 * (0.5 + de.aggression) * ri) {
        const guilty = rnd() < 0.7;
        this.createIncident('leaving_track_advantage', [ec.id, ac.id], { culprit: guilty ? ec.id : null, level: guilty ? 2 : 0 });
      }
      return true;
    }
    if (rnd() < 0.02 * da.aggression * ri) {
      const guilty = rnd() < 0.6;
      this.createIncident('dangerous_driving', [ac.id, ec.id], { culprit: guilty ? ac.id : null, level: guilty ? (rnd() < 0.5 ? 2 : 1) : 0 });
    }
    return false;
  }

  afterMove(c: CarState, old: number, moved: number, dt: number) {
    const s = this.s;
    const L = this.L;
    const crossed = moved > 0 && c.pos < old;
    const d = driverById(c.driverId);
    const t = teamById(c.teamId);
    // tyre wear
    const wet = s.weather.wetness;
    const cinfo = COMPOUND_INFO[c.compound];
    let wm = 1 + d.aggression * 0.25;
    if ((c.compound === 'I' || c.compound === 'W') && wet < 0.25) wm *= 2.5 - wet * 4;
    if (s.weather.trackTemp > 40) wm *= 1.15;
    if (s.mode !== 'green' && s.mode !== 'chequered') wm *= 0.25;
    if (this.isTimed() && c.runPhase !== 'push') wm *= 0.5;
    c.tyreWear = Math.min(1.05, c.tyreWear + cinfo.wear * (moved / L) * wm);
    if (this.isRace()) c.fuel = Math.max(0, c.fuel - moved / L / Math.max(1, s.totalLaps));
    // sector timing
    const sec = timingSector(this.geo, c.pos);
    const osec = timingSector(this.geo, old);
    if (sec !== osec && !crossed && isFinite(c.sectorStart)) {
      const b = osec < 2 ? this.geo.sectorBounds[osec as 0 | 1] : c.pos;
      const tx = s.time - dt + dt * clamp((b - old) / Math.max(1e-6, moved), 0, 1);
      c.curSectors.push(tx - c.sectorStart);
      c.sectorStart = tx;
    }
    // timing points
    if (this.isRace() && c.lap >= 0) {
      const idx = c.lap * TP + Math.floor((c.pos / L) * TP) + (crossed ? TP : 0);
      if (idx > c.timingIdx) {
        c.timingIdx = idx;
        c.timingTime = s.time;
        if (s.timingFirst[idx] === undefined) s.timingFirst[idx] = s.time;
        this.decidePit(c);
      }
    }
    // pit entry
    if (c.wantsPit && old < this.geo.pitEntry && c.pos >= this.geo.pitEntry && !crossed) this.enterPit(c);
    if (crossed) this.onLine(c, s.time - dt + dt * clamp((L - old) / Math.max(1e-6, moved), 0, 1));
    if (c.status !== 'running' && c.status !== 'slow') return;
    // hazards passing (secondary incidents)
    for (const h of s.hazards) {
      if (h.clearedAt !== null) continue;
      const passed = crossed ? (h.pos >= old || h.pos < c.pos) : h.pos >= old && h.pos < c.pos;
      if (!passed) continue;
      this.hazardPass(c, h);
      if (c.status !== 'running' && c.status !== 'slow') return;
    }
    if (c.status !== 'running' && c.status !== 'slow') return;
    const ri = s.incidentRate * (1 + s.unrest) * (0.7 + s.difficulty * 0.6);
    // errors in corners
    const vm = vmaxAt(this.geo, c.pos);
    const inCorner = vm < 70;
    const mode = s.mode;
    const racing = mode === 'green' || mode === 'chequered';
    if (inCorner && racing) {
      let p = 0.000028 * (0.3 + d.errorRate * 2) * (1.6 - d.consistency) * weatherRiskMult(c.compound, wet) * (1 + Math.max(0, c.tyreWear - 0.7) * 6) * ri;
      if (this.isTimed() && c.runPhase === 'push') p *= 1.4;
      if (s.weather.kind === 'storm') p *= 2.2;
      p *= 1 - (d.wetSkill - 0.8) * (wet > 0.2 ? 1.2 : 0);
      if (rnd() < p * dt * 10) { this.spin(c); return; }
      // track limits
      const pt = 0.00011 * (0.4 + d.aggression) * (1 + c.tyreWear) * (c.bwShown ? 0.35 : 1) * (this.isTimed() ? 1.4 : 1);
      if (rnd() < pt * dt * 10) this.trackLimit(c);
    }
    // mechanical failure
    const pm = 0.0000032 * (1.25 - t.reliability) * 4 * (1 + c.mechanicalIssue * 3) * (racing ? 1 : 0.6) * (0.6 + s.difficulty * 0.8) * s.incidentRate;
    if (rnd() < pm * dt * 10) { this.mechanical(c); return; }
    // tyre failure from wear
    if (c.tyreWear > 0.92 && rnd() < (c.tyreWear - 0.9) * 0.002 * dt * 10) this.puncture(c, 'Reifen am Limit');
    // debris from loose parts
    if (c.looseParts && rnd() < 0.0006 * dt * 10) {
      c.looseParts = rnd() < 0.5;
      this.addHazard('debris', c.pos, { carIds: [c.id], severity: 2, onTrack: true, desc: `Teile von #${num(c.id)} auf der Ideallinie` });
    }
    // puncture flailing rubber
    if (c.puncture && rnd() < 0.0003 * dt * 10) this.addHazard('debris', c.pos, { carIds: [c.id], severity: 1, onTrack: true, desc: `Gummiteile von #${num(c.id)}` });
    // aquaplaning in storm / heavy rain
    if (wet > 0.88 && racing && rnd() < 0.00004 * (wet - 0.85) * 40 * dt * 10 * (c.compound === 'W' ? 1 : 3)) {
      this.radio('team', teamById(c.teamId).name, `Fahrer ${d.name.split(' ').pop()} meldet extremes Aquaplaning ${this.where(c.pos)} – keine Sicht!`, 'high',
        [{ label: 'Safety Car', action: { kind: 'sc' } }, { label: 'Rote Flagge', action: { kind: 'red' } }], true, 'aqua');
      if (rnd() < 0.3) this.spin(c);
    }
    // SC/VSC delta infringement
    if ((mode === 'vsc' || mode === 'sc') && rnd() < 0.000005 * (0.5 + d.aggression) * dt * 10 * s.incidentRate) {
      const guilty = rnd() < 0.7;
      this.createIncident('sc_infringement', [c.id], { culprit: guilty ? c.id : null, level: guilty ? (rnd() < 0.6 ? 2 : 1) : 0, meta: { mode, count: 1 + Math.floor(rnd() * 3) } });
    }
  }

  // ===================== line crossing =====================
  onLine(c: CarState, tx: number = this.s.time) {
    const s = this.s;
    if (this.isRace()) {
      if (s.mode === 'red' || s.mode === 'formation') return;
      if (s.leaderGoAt > 0 && s.mode === 'green') s.leaderGoAt = -1;
      if (c.lap < 0) { c.lap = 0; c.lapStart = tx; c.sectorStart = tx; c.curSectors = []; c.noLapTime = false; c.lapValid = true; return; }
      this.recordLap(c, tx);
      c.lap++;
      c.tyreAge++;
      c.noOvertakeUntilLine = false;
      c.flags = c.flags.filter((f) => f !== 'blue');
      if (c.lap > s.leaderLap) {
        s.leaderLap = c.lap;
        if (s.sc.active) s.sc.lapsLed++;
        if (s.leaderLap === s.totalLaps - 1 && s.chequeredAt === null) this.log('session', 'Letzte Runde.', false);
      }
      // penalties deadlines
      for (const p of s.penalties) {
        if (p.carId === c.id && !p.served && p.serveDeadlineLap !== undefined && c.lap > p.serveDeadlineLap && !c.flags.includes('black')) {
          p.serveDeadlineLap = 9999;
          this.radio('stewards', 'Stewards', `Fahrzeug ${num(c.id)} hat die ${PENALTY_LABEL[p.type]} nicht innerhalb von 3 Runden angetreten.`, 'high',
            [{ label: `Schwarze Flagge #${num(c.id)}`, action: { kind: 'driver_flag', carId: c.id, flag: 'black' } }]);
        }
      }
      // finish
      if (s.chequeredAt !== null || c.lap >= s.totalLaps) {
        if (s.chequeredAt === null) {
          s.chequeredAt = s.time;
          if (s.sc.active) { s.sc.active = false; s.sc.phase = 'none'; }
          this.setMode('chequered');
          this.log('session', `Zielflagge! ${dname(c.id)} gewinnt das Rennen.`, true);
          this.toast(`Zielflagge – Sieg für ${dname(c.id)}`, 'ok');
        }
        c.status = 'finished';
        c.finishTime = s.raceTime - (s.time - tx);
        c.totalTime = c.finishTime;
        c.finishOrder = ++s.finishedCount;
        c.formationDist = 0;
        c.wantsPit = false;
      }
    } else {
      this.recordLap(c, tx);
      c.lap++;
      c.tyreAge++;
      if (s.mode === 'chequered' || c.status === 'slow') {
        c.runPhase = 'in';
        c.wantsPit = true;
      } else if (c.runPhase === 'out') c.runPhase = 'push';
      else if (c.runPhase === 'push') {
        c.runLapsLeft--;
        if (c.runLapsLeft <= 0) { c.runPhase = 'in'; c.wantsPit = true; } else if (s.type.startsWith('Q')) c.runPhase = 'cool';
      } else if (c.runPhase === 'cool') c.runPhase = 'push';
      c.noLapTime = c.runPhase !== 'push';
    }
    c.lapStart = tx;
    c.sectorStart = tx;
    c.curSectors = [];
    c.lapValid = true;
    const d = driverById(c.driverId);
    c.lapNoise = gauss() * (1 - d.consistency) * 1.6 * (c.runPhase === 'push' && this.isTimed() ? 0.5 : 1);
  }

  recordLap(c: CarState, tx: number) {
    const s = this.s;
    if (c.noLapTime || !isFinite(c.lapStart)) return;
    const lt = tx - c.lapStart;
    if (lt < 20) return;
    const secs = [...c.curSectors, tx - c.sectorStart];
    const rec = { lap: c.lap + 1, time: lt, s1: secs[0], s2: secs[1], s3: secs[2], deleted: !c.lapValid, compound: c.compound };
    c.laps.push(rec);
    if (c.laps.length > 80) c.laps.shift();
    c.lastLap = lt;
    if (!c.lapValid) return;
    const neutral = s.mode !== 'green' && s.mode !== 'chequered';
    if (c.bestLap === null || lt < c.bestLap) c.bestLap = lt;
    if (!neutral && (!s.fastestLap || lt < s.fastestLap.time)) s.fastestLap = { carId: c.id, time: lt, lap: c.lap + 1 };
  }

  timedChequered() {
    const s = this.s;
    if (s.mode === 'chequered') return;
    this.setMode('chequered');
    s.chequeredAt = s.time;
    this.log('session', `Zielflagge – ${SESSION_LABEL[s.type]} beendet. Laufende Runden werden noch gewertet.`, true);
    this.toast('Zielflagge', 'ok');
    for (const c of s.cars) {
      if (c.status === 'garage') c.garageTimer = 1e9;
      if (c.runPhase === 'out') { c.runPhase = 'in'; c.wantsPit = true; c.noLapTime = true; }
      if (c.runPhase === 'cool') { c.runPhase = 'in'; c.wantsPit = true; }
    }
  }

  // ===================== practice/quali garage =====================
  garageLogic(c: CarState, dt: number) {
    const s = this.s;
    if (!this.isTimed()) return;
    if (s.mode === 'red' || s.mode === 'chequered' || !s.pitExitGreen || !s.pitLaneOpen) return;
    c.garageTimer -= dt;
    if (c.garageTimer > 0) return;
    const needed = this.geo.baseLapTime * (s.type.startsWith('Q') ? 2.1 : 2.5);
    if (s.clock < needed) { c.garageTimer = 1e9; return; }
    const isQ = s.type.startsWith('Q');
    c.status = 'pit';
    c.pitPhase = 'exit';
    c.pos = this.geo.pitEntry + this.boxU[c.teamId];
    if (c.pos >= this.L) c.pos -= this.L;
    c.speed = 0;
    c.runPhase = 'out';
    c.noLapTime = true;
    c.lapValid = true;
    c.runLapsLeft = isQ ? 2 : 3 + Math.floor(rnd() * 6);
    const wc = idealCompound(s.weather.wetness);
    const nc: Compound = wc ?? (isQ ? 'S' : (['S', 'M', 'H'] as Compound[])[Math.floor(rnd() * 3)]);
    if (nc !== c.compound || isQ || rnd() < 0.5) { c.compound = nc; c.tyreWear = 0; c.tyreAge = 0; }
    c.fuel = isQ ? 0.06 : 0.25 + rnd() * 0.5;
    c.lapStart = NaN;
    c.pitSpeedMax = 0;
    c.pitSpeedPlan = rnd() < 0.015 ? 0.6 + rnd() * 5 : 0;
  }

  // ===================== pit lane =====================
  enterPit(c: CarState) {
    const s = this.s;
    const emergency = c.puncture || c.damage > 0.3 || c.flags.includes('black');
    if (!s.pitLaneOpen && s.mode !== 'red' && !emergency) {
      if (rnd() < 0.04) {
        this.createIncident('pit_closed_entry', [c.id], { culprit: c.id, level: 5 });
      } else return; // team waits
    }
    if (!s.pitLaneOpen && emergency && s.mode !== 'red') this.createIncident('pit_closed_entry', [c.id], { culprit: null, level: 0 });
    c.status = 'pit';
    c.pitPhase = 'entry';
    c.pitSpeedMax = 0;
    c.speed = Math.min(c.speed, 32);
    const d = driverById(c.driverId);
    c.pitSpeedPlan = rnd() < 0.02 * (0.5 + d.errorRate * 2) * s.incidentRate ? 0.6 + rnd() * 7 : 0;
    if (rnd() < 0.008 * s.incidentRate * (0.5 + d.aggression)) {
      const guilty = rnd() < 0.7;
      this.createIncident('pit_entry', [c.id], { culprit: guilty ? c.id : null, level: guilty ? 2 : 0, pos: this.geo.pitEntry });
    }
    this.log('pit', `#${num(c.id)} fährt in die Boxengasse${c.pitReason ? ' (' + c.pitReason + ')' : ''}.`);
    this.pitEvent(c, 'in', 0, `Boxeneinfahrt${c.pitReason ? ' (' + c.pitReason + ')' : ''}`);
  }

  pitLogic(c: CarState, dt: number) {
    const s = this.s;
    const L = this.L;
    const lim = s.pitSpeedLimit / 3.6;
    const exitU = this.pitExitU();
    let u = this.pu(c.pos);
    const box = this.boxU[c.teamId];
    if (c.pitPhase === 'stop') {
      c.speed = 0;
      c.pitTimer -= dt;
      if (c.pitTimer <= 0) this.finishStop(c);
      return;
    }
    if (c.pitPhase === 'queue') {
      c.speed = 0;
      if (s.mode === 'red') return;
      if (this.isRace() && s.mode === 'grid') return;
      if (!s.pitExitGreen) return;
      if (this.isRace() && s.lightsOutAt !== null && s.time - s.lightsOutAt < 8 && s.leaderLap < 1) return;
      c.pitPhase = 'exit';
      return;
    }
    let target = lim + c.pitSpeedPlan / 3.6;
    if (c.pitPhase === 'entry' && u < 40) target = Math.max(target, 30 - u * 0.2);
    // red flag queue
    if (s.mode === 'red' && this.isRace()) {
      const idx = Math.max(0, (s.redOrder ?? []).indexOf(c.id));
      const qU = exitU - 12 - idx * 9;
      if (u >= qU - 0.5) { c.pitPhase = 'queue'; c.speed = 0; c.pos = (this.geo.pitEntry + qU) % L; this.redFlagService(c); return; }
      target = Math.min(target, Math.max(4, (qU - u) * 1.2));
    }
    if (!s.pitExitGreen && (c.pitPhase === 'exit' || c.pitPhase === 'drive')) {
      const qU = exitU - 10;
      const ahead = s.cars.filter((o) => o !== c && o.status === 'pit' && o.pitPhase === 'queue').length;
      const myQ = qU - ahead * 9;
      if (u >= myQ - 0.5) { c.pitPhase = 'queue'; c.speed = 0; return; }
      target = Math.min(target, Math.max(3, (myQ - u) * 1.2));
    }
    c.speed = c.speed < target ? Math.min(target, c.speed + 10 * dt) : Math.max(target, c.speed - 25 * dt);
    const old = c.pos;
    const nu = u + c.speed * dt;
    if (u > 110 && c.speed * 3.6 > c.pitSpeedMax) c.pitSpeedMax = c.speed * 3.6;
    // reaching box
    if (c.pitPhase === 'entry' && u < box && nu >= box) {
      c.pos = (this.geo.pitEntry + box) % L;
      if (this.isTimed() && (c.runPhase === 'in' || s.mode === 'chequered' || s.mode === 'red')) {
        this.checkPitSpeed(c);
        c.status = 'garage';
        c.pitPhase = 'none';
        c.runPhase = 'garage';
        c.wantsPit = false;
        c.speed = 0;
        const isQ = s.type.startsWith('Q');
        if (isQ) {
          const second = s.clock - s.duration * 0.42;
          c.garageTimer = second > 30 ? second - rnd() * s.duration * 0.08 : 1e9;
        } else c.garageTimer = 60 + rnd() * Math.min(900, s.duration * 0.25);
        if (c.flags.includes('black')) { this.retireBlack(c); }
        return;
      }
      if (c.flags.includes('black')) { this.retireBlack(c); return; }
      this.startStop(c);
      return;
    }
    c.pos = (this.geo.pitEntry + nu) % L;
    // crossing the line in the pit lane
    if (c.pos < old && this.isRace()) this.onLine(c);
    if (nu >= exitU) {
      // leave pit lane
      this.checkPitSpeed(c);
      c.status = c.puncture ? 'slow' : 'running';
      c.pitPhase = 'none';
      c.pos = this.geo.pitExit + 1;
      c.speed = lim;
      if (this.isRace() && (s.mode === 'sc' || s.mode === 'sc_in')) c.noOvertakeUntilLine = true;
    }
  }

  pitEvent(c: CarState, kind: 'speed' | 'stop' | 'in' | 'out', value: number, text: string) {
    const s = this.s;
    s.pitEvents.push({ time: s.time, carId: c.id, kind, value, text });
    if (s.pitEvents.length > 200) s.pitEvents.shift();
  }

  checkPitSpeed(c: CarState) {
    const s = this.s;
    if (c.pitSpeedMax > 0) this.pitEvent(c, 'speed', c.pitSpeedMax, `Speed-Trap ${c.pitSpeedMax.toFixed(1)} km/h`);
    if (c.pitSpeedMax > s.pitSpeedLimit + 0.5) {
      const over = c.pitSpeedMax - s.pitSpeedLimit;
      const level = this.isTimed() ? 1 : over > 5 ? 3 : 2;
      this.radio('pitlane', 'Boxengassen-Überwachung', `Fahrzeug ${num(c.id)} mit ${c.pitSpeedMax.toFixed(1)} km/h gemessen (Limit ${s.pitSpeedLimit}).`, 'normal',
        []);
      this.createIncident('pit_speeding', [c.id], { culprit: c.id, level, pos: this.geo.pitExit, meta: { speed: c.pitSpeedMax.toFixed(1), limit: s.pitSpeedLimit } });
    }
    c.pitSpeedMax = 0;
    c.pitSpeedPlan = 0;
  }

  startStop(c: CarState) {
    const s = this.s;
    const t = teamById(c.teamId);
    c.pitPhase = 'stop';
    c.speed = 0;
    const plan = c.pitPlan ?? { compound: c.compound, serve: 'none', serveSeconds: 0, penaltyIds: [] };
    // penalties to serve
    const pend = s.penalties.filter((p) => p.carId === c.id && !p.served && ['time5', 'time10', 'drive_through', 'stop_go'].includes(p.type));
    let serveTime = 0;
    let dt = false, sg = false;
    for (const p of pend) {
      if (p.type === 'drive_through') dt = true;
      else if (p.type === 'stop_go') sg = true;
      else serveTime += p.seconds;
    }
    if (dt && !sg) {
      // drive-through: no stop
      const p = pend.find((x) => x.type === 'drive_through')!;
      p.served = true;
      c.pitPhase = 'drive';
      c.wantsPit = false;
      c.pitReason = '';
      this.log('penalty', `#${num(c.id)} hat die Drive-Through-Strafe absolviert.`);
      return;
    }
    if (sg) {
      const p = pend.find((x) => x.type === 'stop_go')!;
      p.served = true;
      c.pitTimer = p.seconds || 10;
      c.pitPlan = null;
      c.wantsPit = false;
      c.pitReason = '';
      this.log('penalty', `#${num(c.id)} absolviert Stop-and-Go-Strafe (${p.seconds || 10} s).`);
      return;
    }
    let time = 1.9 + (1 - t.pitCrew) * 1.6 + rnd() * 0.5;
    if (rnd() < 0.05 * (1.3 - t.pitCrew)) {
      const extra = 2 + rnd() * 8;
      time += extra;
      this.log('pit', `Langsamer Boxenstopp bei #${num(c.id)} (+${extra.toFixed(1)} s, Radmutter klemmt).`);
    }
    if (c.damage > 0.1 || c.looseParts) time += 6 + rnd() * 3;
    for (const p of pend) { if (p.type === 'time5' || p.type === 'time10') { p.served = true; this.log('penalty', `#${num(c.id)} verbüßt ${p.seconds}-Sekunden-Strafe beim Boxenstopp.`); } }
    c.pitTimer = time + serveTime;
    c.pitPlan = { ...plan, serveSeconds: serveTime };
    this.pitEvent(c, 'stop', c.pitTimer, `Stopp ${c.pitTimer.toFixed(1)} s → ${COMPOUND_INFO[plan.compound].name}${serveTime ? ' (inkl. ' + serveTime + ' s Strafe)' : ''}`);
  }

  finishStop(c: CarState) {
    const s = this.s;
    const plan = c.pitPlan;
    if (plan) {
      c.compound = plan.compound;
      if (!c.usedCompounds.includes(c.compound)) c.usedCompounds.push(c.compound);
      c.tyreWear = 0;
      c.tyreAge = 0;
      c.pitStops++;
    }
    if (c.damage > 0.05 || c.looseParts) { c.damage = Math.max(0, c.damage - 0.3) * 0.2; c.looseParts = false; }
    c.puncture = false;
    c.flags = c.flags.filter((f) => f !== 'bo');
    c.wantsPit = false;
    c.pitEmergency = false;
    c.pitPlan = null;
    c.pitReason = '';
    // unsafe release check
    const box = this.boxU[c.teamId];
    const other = s.mode === 'red' ? undefined : s.cars.find((o) => o !== c && o.status === 'pit' && (o.pitPhase === 'entry' || o.pitPhase === 'exit' || o.pitPhase === 'drive') && this.pu(o.pos) > box - 18 && this.pu(o.pos) < box + 2);
    if (other) {
      const t = teamById(c.teamId);
      if (rnd() < 0.012 * (1.25 - t.pitCrew) * 2 * s.incidentRate) {
        const guilty = rnd() < 0.8;
        this.createIncident('unsafe_release', [c.id, other.id], { culprit: guilty ? c.id : null, level: guilty ? 2 : 0, pos: this.geo.pitEntry + box });
        if (rnd() < 0.2) {
          this.createIncident('pit_overtake', [other.id, c.id], { culprit: rnd() < 0.5 ? other.id : null, level: 2, pos: this.geo.pitEntry + box });
        }
      } else {
        c.pitTimer = 0.6; // crew holds the car
        c.pitPhase = 'stop';
        return;
      }
    }
    c.pitPhase = 'exit';
    c.speed = 0;
  }

  redFlagService(c: CarState) {
    // free tyre change & repairs under red flag
    const s = this.s;
    if (c.pitPlan === null) {
      const wc = idealCompound(s.weather.wetness);
      const nc: Compound = wc ?? (c.compound === 'I' || c.compound === 'W' ? 'M' : this.nextCompound(c));
      c.compound = nc;
      if (!c.usedCompounds.includes(nc)) c.usedCompounds.push(nc);
      c.tyreWear = 0;
      c.tyreAge = 0;
      c.damage = 0;
      c.looseParts = false;
      c.puncture = false;
      c.wantsPit = false;
      c.pitPlan = { compound: nc, serve: 'none', serveSeconds: 0, penaltyIds: [] };
    }
  }

  retireBlack(c: CarState) {
    c.status = 'dsq';
    c.pitPhase = 'none';
    c.speed = 0;
    c.hidden = true;
    c.retireReason = 'Schwarze Flagge';
    this.log('penalty', `#${num(c.id)} hat nach schwarzer Flagge die Box angesteuert und ist aus dem Rennen.`, true);
  }

  nextCompound(c: CarState): Compound {
    const s = this.s;
    const lapsLeft = Math.max(1, s.totalLaps - c.lap);
    const fromPlan = c.stintPlan.shift();
    const dryUsed = new Set(c.usedCompounds.filter((x) => 'SMH'.includes(x)));
    let nc: Compound = fromPlan && 'SMH'.includes(fromPlan) ? fromPlan : lapsLeft <= 18 ? 'S' : lapsLeft <= 30 ? 'M' : 'H';
    if (lapsLeft * COMPOUND_INFO[nc].wear > 0.8) nc = lapsLeft * COMPOUND_INFO.M.wear < 0.8 ? 'M' : 'H';
    if (dryUsed.size === 1 && dryUsed.has(nc) && s.weather.wetness < 0.1) nc = nc === 'H' ? 'M' : nc === 'M' ? (lapsLeft < 18 ? 'S' : 'H') : 'M';
    return nc;
  }

  requestPit(c: CarState, compound: Compound, reason: string, emergency = false) {
    c.wantsPit = true;
    c.pitEmergency = emergency;
    c.pitReason = reason;
    c.pitPlan = { compound, serve: 'none', serveSeconds: 0, penaltyIds: [] };
  }

  decidePit(c: CarState) {
    const s = this.s;
    if (!this.isRace() || c.status !== 'running' && c.status !== 'slow') return;
    if (c.wantsPit || s.chequeredAt !== null || s.mode === 'red' || s.mode === 'formation' || s.mode === 'grid' || s.mode === 'lights') return;
    const lapsLeft = s.totalLaps - c.lap;
    if (lapsLeft <= 0) return;
    const t = teamById(c.teamId);
    const wet = s.weather.wetness;
    if (c.flags.includes('black')) { this.requestPit(c, c.compound, 'Schwarze Flagge', true); return; }
    const pend = s.penalties.find((p) => p.carId === c.id && !p.served && (p.type === 'drive_through' || p.type === 'stop_go'));
    if (pend && s.mode === 'green') { c.wantsPit = true; c.pitReason = 'Strafe'; c.pitPlan = null; return; }
    if (c.puncture || c.damage > 0.35 || (c.looseParts && c.flags.includes('bo')) || c.flags.includes('bo')) {
      const wc = idealCompound(wet);
      this.requestPit(c, wc ?? this.nextCompound(c), c.puncture ? 'Reifenschaden' : 'Reparatur', true);
      return;
    }
    const slick = 'SMH'.includes(c.compound);
    const up = t.strategy === 'aggressive' ? 0.15 : t.strategy === 'balanced' ? 0.19 : 0.23;
    if (slick && wet > up && lapsLeft > 1) { this.requestPit(c, wet > 0.72 ? 'W' : 'I', 'Regenreifen'); return; }
    if (c.compound === 'I' && wet > 0.8) { this.requestPit(c, 'W', 'Full Wets'); return; }
    if (c.compound === 'W' && wet < 0.62) { this.requestPit(c, 'I', 'Intermediates'); return; }
    if (!slick && wet < (t.strategy === 'aggressive' ? 0.17 : 0.12) && s.weather.rain < 0.1 && lapsLeft > 2) {
      this.requestPit(c, lapsLeft < 18 ? 'S' : 'M', 'Slicks'); return;
    }
    const thr = t.strategy === 'aggressive' ? 0.62 : t.strategy === 'balanced' ? 0.7 : 0.66;
    if (c.tyreWear > thr && lapsLeft > 3) { this.requestPit(c, slick ? this.nextCompound(c) : c.compound, 'Reifenwechsel'); return; }
    const dryUsed = new Set(c.usedCompounds.filter((x) => 'SMH'.includes(x)));
    const wetRace = c.usedCompounds.some((x) => x === 'I' || x === 'W');
    if (!wetRace && dryUsed.size < 2 && lapsLeft <= 3 && lapsLeft > 1 && wet < 0.1) { this.requestPit(c, this.nextCompound(c), 'Pflichtstopp'); return; }
  }

  // ===================== safety car =====================
  updateSC(dt: number) {
    const s = this.s;
    const sc = s.sc;
    const vm = vmaxAt(this.geo, sc.pos);
    sc.speed = Math.min(vm * 0.62, 56);
    const old = sc.pos;
    if (sc.phase === 'in_this_lap') {
      const next = sc.pos + sc.speed * dt;
      if (old < this.geo.pitEntry && next >= this.geo.pitEntry) {
        sc.active = false;
        sc.phase = 'none';
        this.setMode('green');
        s.lastGreenAt = s.time;
        s.leaderGoAt = this.L - (120 + rnd() * 450);
        for (const c of s.cars) if (c.status === 'running' || c.status === 'slow') c.noOvertakeUntilLine = true;
        this.log('safety', 'Safety Car fährt in die Boxengasse – Restart. Überholen ab der Ziellinie erlaubt.', true);
        this.log('flag', 'Grüne Flagge.', true);
        this.toast('Safety Car in der Box – RESTART', 'ok');
        for (const c of s.cars) c.unlapping = false;
      }
    }
  }

  // ===================== hazards =====================
  coverageAt(pos: number) {
    const s = this.s;
    const ms = marshalSectorAt(this.geo, pos);
    const prev = (ms - 1 + s.sectorFlags.length) % s.sectorFlags.length;
    return Math.max(FLAG_LEVEL[s.sectorFlags[ms]], Math.min(1, FLAG_LEVEL[s.sectorFlags[prev]]), globalLevel(s.mode));
  }

  addHazard(type: HazardType, pos: number, o: { carIds?: string[]; severity: 1 | 2 | 3; onTrack: boolean; desc: string; medical?: boolean; incidentId?: string }) {
    const s = this.s;
    if (type === 'debris' || type === 'gravel' || type === 'oil' || type === 'car_stopped' || type === 'car_offtrack') {
      const ex = s.hazards.find((h) => h.clearedAt === null && h.type === type && Math.min(Math.abs(h.pos - pos), this.L - Math.abs(h.pos - pos)) < 150);
      if (ex) {
        for (const id of o.carIds ?? []) if (!ex.carIds.includes(id)) ex.carIds.push(id);
        if (o.medical) ex.medicalNeeded = true;
        if (type === 'car_stopped' || type === 'car_offtrack') {
          ex.description = `Fahrzeuge ${ex.carIds.map((x) => num(x)).join(', ')} stehen ${ex.onTrack || o.onTrack ? 'auf der Strecke' : 'neben der Strecke'}`;
          ex.clearDuration += 25;
          this.radio('marshal', `Streckenposten ${ex.sector + 1}`, `Race Control, weiteres Fahrzeug an der Unfallstelle ${this.where(pos)}! ${o.desc}.`, 'critical',
            [{ label: 'Safety Car', action: { kind: 'sc' } }, { label: 'Rote Flagge', action: { kind: 'red' } }, { label: 'Bergung', action: { kind: 'recovery', hazardId: ex.id } }]);
        }
        ex.severity = Math.min(3, Math.max(ex.severity, o.severity) + (rnd() < 0.3 ? 1 : 0)) as 1 | 2 | 3;
        ex.onTrack = ex.onTrack || o.onTrack;
        if (ex.onTrack && ex.severity === 3 && type !== 'debris') ex.required = Math.max(ex.required, 4);
        else if (ex.severity >= 2) ex.required = Math.max(ex.required, type === 'debris' ? 3 : 2);
        ex.recoveryRequired = Math.max(ex.recoveryRequired, ex.onTrack ? 3 : 2, ex.required);
        return ex;
      }
    }
    let required = o.onTrack ? (o.severity === 3 ? 4 : o.severity === 2 ? 2 : 1) : o.severity === 3 ? 3 : o.severity === 2 ? 2 : 1;
    if (type === 'barrier') required = 5;
    if (type === 'debris' && o.severity >= 2) required = 3;
    let recoveryRequired = o.onTrack ? Math.max(3, required) : Math.max(2, required);
    if (type === 'debris' && o.severity === 1) recoveryRequired = 2;
    const h: Hazard = {
      id: this.uid('h'), type, pos, sector: marshalSectorAt(this.geo, pos), onTrack: o.onTrack, severity: o.severity,
      required, recoveryRequired, createdAt: s.time, carIds: o.carIds ?? [], description: o.desc, recovery: 'none', progress: 0,
      clearDuration: type === 'barrier' ? 240 : type === 'debris' ? 25 + rnd() * 25 : type === 'oil' ? 70 : 45 + rnd() * 50,
      medicalNeeded: !!o.medical, medical: 'none', medicalTimer: 0, firstResponseAt: null, adequateAt: null, clearedAt: null,
      uncoveredTime: 0, unsafeTime: 0, secondaryCount: 0, incidentId: o.incidentId,
    };
    s.hazards.push(h);
    const ms = h.sector;
    const actions: RadioMsg['actions'] = [
      { label: `Gelb MS${ms + 1}`, action: { kind: 'sector_flag', sector: ms, flag: 'yellow' } },
      { label: `Doppelgelb MS${ms + 1}`, action: { kind: 'sector_flag', sector: ms, flag: 'double_yellow' } },
    ];
    if (required >= 3) actions.push({ label: 'VSC', action: { kind: 'vsc' } });
    if (required >= 4) actions.push({ label: 'Safety Car', action: { kind: 'sc' } });
    if (required >= 5 || h.medicalNeeded) actions.push({ label: 'Rote Flagge', action: { kind: 'red' } });
    actions.push({ label: 'Bergung entsenden', action: { kind: 'recovery', hazardId: h.id } });
    if (h.medicalNeeded) actions.push({ label: 'Medical Car', action: { kind: 'medical', hazardId: h.id } });
    const corner = nearestCorner(this.geo, pos);
    const post = `Streckenposten ${ms + 1}${corner ? ' (Kurve ' + corner + ')' : ''}`;
    this.radio('marshal', post, `Race Control, ${o.desc} ${this.where(pos)}${o.onTrack ? ' – AUF der Strecke!' : ' – neben der Strecke.'}`, required >= 4 ? 'critical' : required >= 2 ? 'high' : 'normal', actions);
    this.log('incident', `Gefahrenstelle: ${o.desc} ${this.where(pos)}.`, required >= 3);
    if (h.medicalNeeded) {
      this.radio('medical', 'Medizinischer Dienst', `Fahrer ${o.carIds?.map((x) => '#' + num(x)).join(', ')} meldet sich nicht über Funk. Medical Car bereit.`, 'critical',
        [{ label: 'Medical Car entsenden', action: { kind: 'medical', hazardId: h.id } }, { label: 'Rote Flagge', action: { kind: 'red' } }]);
    }
    if (type === 'barrier') {
      this.radio('safety', 'Sicherheitsdienst', `Leitplanke/Reifenstapel ${this.where(pos)} beschädigt – Reparatur nur unter roter Flagge möglich.`, 'critical',
        [{ label: 'Rote Flagge', action: { kind: 'red' } }, { label: 'Reparatur beauftragen', action: { kind: 'recovery', hazardId: h.id } }]);
    }
    return h;
  }

  updateHazards(dt: number) {
    const s = this.s;
    let maxReq = 0;
    for (const h of s.hazards) {
      if (h.clearedAt !== null) continue;
      const cov = this.coverageAt(h.pos);
      if (cov >= 1 && h.firstResponseAt === null) h.firstResponseAt = s.time;
      if (cov >= h.required && h.adequateAt === null) {
        h.adequateAt = s.time;
        s.score.hazardResponses.push(s.time - h.createdAt);
      }
      if (cov < h.required) { h.uncoveredTime += dt; s.score.uncoveredSeconds += dt * (h.required - cov); }
      maxReq = Math.max(maxReq, h.required);
      // recovery
      if (h.recovery === 'waiting' || h.recovery === 'working') {
        if (cov >= h.recoveryRequired) {
          if (h.recovery === 'waiting') { h.recovery = 'working'; this.log('safety', `Bergung ${this.where(h.pos)} hat begonnen.`); }
          h.progress += dt / h.clearDuration * (s.mode === 'red' ? 2.5 : 1);
          if (h.progress >= 1) this.clearHazard(h);
        } else if (h.recovery === 'working') {
          h.recovery = 'waiting';
          h.unsafeTime += dt;
          s.score.unsafeMarshalSeconds += 5;
          this.radio('marshal', `Streckenposten ${h.sector + 1}`, `Bergung unterbrochen – Streckenposten ziehen sich zurück, Neutralisierung nicht ausreichend!`, 'high', [], true, 'rec' + h.id);
        }
      }
      // medical
      if (h.medicalNeeded && h.medical === 'dispatched') {
        if (cov >= (h.onTrack ? 4 : 2)) {
          h.medicalTimer += dt;
          if (h.medicalTimer > 35) {
            h.medical = 'done';
            s.score.medicalDelays.push(h.medicalTimer + (s.time - h.createdAt - h.medicalTimer));
            this.radio('medical', 'Medical Car', `Fahrer ${h.carIds.map((x) => '#' + num(x)).join(', ')} ist ansprechbar und wird zum Medical Center gebracht.`, 'normal', [], false);
            this.log('safety', `Medizinische Versorgung ${this.where(h.pos)} abgeschlossen – Fahrer ok.`);
          }
        }
      }
    }
    s.weatherRequired = s.weather.kind === 'storm' ? 4 : s.weather.wetness > 0.9 && s.weather.rain > 0.7 ? 3 : 0;
    if (s.weatherRequired > globalLevel(s.mode) && (s.mode === 'green')) s.score.stormNoAction += dt;
    // unnecessary neutralisation
    const gl = globalLevel(s.mode);
    const need = Math.max(maxReq, s.weatherRequired);
    if (gl >= 3 && gl > need + 0 && s.time - s.modeSince > 30) {
      const pending = s.hazards.some((h) => h.clearedAt === null && h.recovery !== 'none' && h.recoveryRequired >= gl);
      if (!pending) s.score.unnecessaryNeutralSeconds += dt;
    }
    for (let i = 0; i < s.sectorFlags.length; i++) {
      if (s.sectorFlags[i] === 'yellow' || s.sectorFlags[i] === 'double_yellow') {
        const has = s.hazards.some((h) => h.clearedAt === null && (h.sector === i || (h.sector + 1) % s.sectorFlags.length === i));
        if (!has && s.time - s.sectorFlagSince[i] > 40) s.score.unnecessaryNeutralSeconds += dt * 0.15;
      }
    }
  }

  clearHazard(h: Hazard) {
    const s = this.s;
    h.clearedAt = s.time;
    h.recovery = 'done';
    h.progress = 1;
    if (h.adequateAt === null) s.score.hazardsMissed++;
    for (const id of h.carIds) {
      const c = this.car(id);
      if (c && (c.status === 'stopped')) c.hidden = true;
    }
    const ms = h.sector;
    const actions: RadioMsg['actions'] = [{ label: `Grün MS${ms + 1}`, action: { kind: 'sector_flag', sector: ms, flag: 'green' } }];
    this.radio('marshal', `Streckenposten ${ms + 1}`, `Bergung abgeschlossen, ${this.where(h.pos)} ist frei.`, 'normal', actions);
    this.log('safety', `Gefahrenstelle ${this.where(h.pos)} beseitigt (${h.description}).`);
  }

  hazardPass(c: CarState, h: Hazard) {
    const s = this.s;
    const cov = this.coverageAt(h.pos);
    const mit = MITIGATION[cov];
    let base = 0;
    switch (h.type) {
      case 'debris': base = h.onTrack ? 0.012 * h.severity : 0.002; break;
      case 'car_stopped': base = h.onTrack ? 0.0045 : 0.001; break;
      case 'oil': base = 0.05; break;
      case 'gravel': base = 0.004; break;
      case 'car_offtrack': base = 0.0012; break;
      default: base = 0;
    }
    if (h.recovery === 'working') base += 0.004;
    // drivers become more careful once a hazard has already caught someone out
    base /= 1 + h.secondaryCount * 1.5;
    if (rnd() > base * mit * Math.sqrt(s.incidentRate)) return;
    h.secondaryCount++;
    s.score.secondaryIncidents++;
    this.log('incident', `Folgeunfall an Gefahrenstelle ${this.where(h.pos)} (#${num(c.id)}).`, true);
    if (h.type === 'debris') {
      // the car kicks part of the debris off the racing line
      if (rnd() < 0.35) { if (h.severity > 1) h.severity = (h.severity - 1) as 1 | 2; else h.onTrack = false; }
      this.puncture(c, 'Trümmerteil überfahren');
      return;
    }
    if (h.type === 'oil') { this.spin(c, 'Öl auf der Strecke'); return; }
    if (h.recovery === 'working') {
      this.radio('safety', 'Sicherheitsdienst', `BEINAHE-UNFALL! Fahrzeug ${num(c.id)} verfehlt Streckenposten bei der Bergung nur knapp!`, 'critical', [], true);
      s.score.unsafeMarshalSeconds += 60;
    }
    if (h.type === 'car_stopped' && h.onTrack) {
      // heavy secondary crash
      this.crash(c, h.carIds[0] ? this.car(h.carIds[0]) : null, 'Aufprall auf stehendes Fahrzeug');
    } else this.spin(c, 'Ausweichmanöver');
  }

  // ===================== incident generators =====================
  createIncident(type: IncidentType, carIds: string[], o: { culprit?: string | null; level?: number; pos?: number; meta?: Record<string, number | string | boolean>; silent?: boolean } = {}) {
    const s = this.s;
    const pos = o.pos ?? (carIds[0] ? this.car(carIds[0]).pos : 0);
    const content = buildIncidentContent({ type, carIds, culprit: o.culprit ?? null, level: o.level ?? 0, where: this.where(pos), meta: o.meta });
    const inc: Incident = {
      id: this.uid('i'), type, time: s.time, tod: this.tod(), lap: Math.max(0, s.leaderLap), session: s.type, carIds, pos,
      sector: marshalSectorAt(this.geo, pos), corner: nearestCorner(this.geo, pos), status: 'reported',
      truthCulprit: o.culprit ?? null, truthLevel: o.level ?? 0, revealed: 1, replay: [], replayUntil: s.time + 4,
      openedAt: null, decidedAt: null, decision: null, decisionScore: null, telemetry: {}, meta: o.meta ?? {},
      ...content,
    };
    const near = new Set(carIds);
    for (const c of s.cars) {
      if (near.size >= 6) break;
      if (c.status !== 'running') continue;
      const d = Math.abs(c.pos - pos);
      if (Math.min(d, this.L - d) < 250) near.add(c.id);
    }
    inc.meta.replayCars = Array.from(near).join(',');
    inc.replay = s.replayBuf.slice(-40).map((f) => ({ t: f.t, cars: f.cars.filter((x) => near.has(x.id)) }));
    s.incidents.push(inc);
    s.score.incidentsTotal++;
    if (!o.silent) {
      const pri = inc.stewardable ? 'normal' : 'low';
      if (inc.stewardable) {
        this.radio('stewards', 'Stewards-Büro', `Vorfall gemeldet: ${inc.title} (Runde ${inc.lap}).`, pri,
          [{ label: 'Untersuchen', action: { kind: 'investigate', incidentId: inc.id } }, { label: 'Notiert', action: { kind: 'note', incidentId: inc.id } }]);
      }
      this.log('incident', `${inc.stewardable ? 'Vorfall' : 'Ereignis'}: ${inc.title}${inc.stewardable ? ' – an die Stewards gemeldet' : ''}.`);
    }
    return inc;
  }

  collision(a: CarState, b: CarState, obstacle: boolean) {
    const s = this.s;
    const da = driverById(a.driverId), db = driverById(b.driverId);
    let culprit: string | null = null;
    let level = 0;
    const r = rnd();
    const pA = obstacle ? 0.3 : 0.38 + da.aggression * 0.35 - db.aggression * 0.1;
    const pB = obstacle ? 0 : 0.12 + db.aggression * 0.12;
    if (r < pA) culprit = a.id;
    else if (r < pA + pB) culprit = b.id;
    const sev = rnd();
    // effects
    const heavy = sev < 0.16 + s.weather.wetness * 0.1;
    const medium = !heavy && sev < 0.45;
    a.damage = Math.min(1, a.damage + 0.12 + rnd() * 0.15);
    b.damage = Math.min(1, b.damage + 0.05 + rnd() * 0.12);
    if (rnd() < 0.45) a.looseParts = true;
    if (culprit) level = heavy ? 3 : medium ? (rnd() < 0.5 ? 3 : 2) : rnd() < 0.3 ? 1 : 2;
    const inc = this.createIncident('collision', [a.id, b.id], { culprit, level, pos: a.pos });
    this.toast(`Kollision: #${num(a.id)} und #${num(b.id)} ${this.where(a.pos)}`, 'danger');
    if (heavy) {
      const victim = rnd() < 0.6 ? b : a;
      const other = victim === a ? b : a;
      this.crash(victim, other, 'Kollision', inc.id);
      if (rnd() < 0.35) this.puncture(other, 'Kontakt');
    } else if (medium) {
      if (rnd() < 0.5) this.puncture(b, 'Kontakt'); else this.spin(b, 'nach Kontakt');
      if (rnd() < 0.5) this.addHazard('debris', a.pos, { carIds: [a.id, b.id], severity: 2, onTrack: true, desc: 'Trümmerteile (Frontflügel) auf der Ideallinie', incidentId: inc.id });
    } else if (rnd() < 0.35) {
      this.addHazard('debris', a.pos, { carIds: [a.id], severity: 1, onTrack: true, desc: 'Kleine Karbonteile auf der Strecke', incidentId: inc.id });
    }
    if (a.looseParts) {
      this.radio('technical', 'Technische Delegierte', `Fahrzeug ${num(a.id)} hat lose Teile am Frontflügel – Gefahr von Trümmern.`, 'normal',
        [{ label: `Schwarz-Orange #${num(a.id)}`, action: { kind: 'driver_flag', carId: a.id, flag: 'bo' } }], true);
    }
    const victimTeam = culprit === b.id ? teamById(a.teamId) : teamById(b.teamId);
    if (culprit) this.radio('team', victimTeam.name, `Fahrzeug ${num(culprit)} hat uns ${this.where(a.pos)} abgeschossen! Wir fordern eine Untersuchung.`, 'normal',
      [{ label: 'Untersuchen', action: { kind: 'investigate', incidentId: inc.id } }]);
  }

  crash(c: CarState, other: CarState | null, reason: string, incidentId?: string) {
    const s = this.s;
    const onTrack = rnd() < 0.45;
    const medical = rnd() < 0.3 + (onTrack ? 0.15 : 0);
    c.status = 'stopped';
    c.speed = 0;
    c.retireReason = reason;
    const multi = other && other.status !== 'stopped' && rnd() < 0.15 ? other : null;
    const carIds = [c.id];
    if (multi) { multi.status = 'stopped'; multi.speed = 0; multi.retireReason = reason; carIds.push(multi.id); }
    // chain reaction with close followers (start / wet)
    const followers = s.cars.filter((o) => o.status === 'running' && o !== c && ((c.pos - o.pos + this.L) % this.L) < 25);
    for (const f of followers) {
      if (rnd() < 0.1 * (1 + s.weather.wetness) * MITIGATION[this.coverageAt(c.pos)]) {
        f.status = 'stopped'; f.speed = 0; f.retireReason = 'Massenunfall'; carIds.push(f.id);
      }
    }
    if (carIds.length >= 3) {
      const culprit = rnd() < 0.5 ? carIds[carIds.length - 1] : null;
      this.createIncident('multi_crash', carIds, { culprit, level: culprit ? 4 : 0, pos: c.pos });
    }
    this.log('incident', `Schwerer Unfall: ${carIds.map((x) => '#' + num(x)).join(', ')} ${this.where(c.pos)} (${reason}) – Ausfall.`, true);
    this.toast(`UNFALL ${carIds.map((x) => '#' + num(x)).join(', ')} ${this.where(c.pos)}`, 'danger');
    const barrier = rnd() < 0.2 + (carIds.length > 2 ? 0.3 : 0);
    this.addHazard('car_stopped', c.pos, {
      carIds, severity: onTrack || carIds.length > 1 ? 3 : 2, onTrack, medical,
      desc: `${carIds.length > 1 ? 'Fahrzeuge' : 'Fahrzeug'} ${carIds.map((x) => num(x)).join(', ')} nach Unfall ${onTrack ? 'quer auf der Fahrbahn' : 'in der Barriere'}`, incidentId,
    });
    if (barrier) this.addHazard('barrier', c.pos + 5, { carIds, severity: 3, onTrack: false, desc: 'Beschädigte Barriere' });
    if (rnd() < 0.6) this.addHazard('debris', c.pos + 10, { carIds, severity: onTrack ? 3 : 2, onTrack: true, desc: 'Großflächige Trümmerteile' });
  }

  spin(c: CarState, reason = 'Fahrfehler') {
    const s = this.s;
    const r = rnd();
    const wet = s.weather.wetness;
    if (r < 0.68) {
      c.status = 'spun';
      c.spinTimer = 3 + rnd() * 7;
      c.speed = 0;
      c.tyreWear = Math.min(1, c.tyreWear + 0.04);
      if (rnd() < 0.3) c.lapValid = false;
      this.log('incident', `Dreher #${num(c.id)} ${this.where(c.pos)} (${reason}) – setzt fort.`);
      this.createIncident('spin', [c.id], { silent: true });
      if (rnd() < 0.35) this.radio('marshal', `Streckenposten ${marshalSectorAt(this.geo, c.pos) + 1}`, `Race Control, Fahrzeug ${num(c.id)} dreht sich ${this.where(c.pos)}, setzt fort.`, 'low', [], false);
      if (rnd() < 0.15) this.addHazard('gravel', c.pos, { carIds: [c.id], severity: 1, onTrack: true, desc: 'Kies auf der Fahrbahn' });
    } else if (r < 0.9) {
      c.status = 'stopped';
      c.speed = 0;
      c.retireReason = 'Im Kiesbett stecken geblieben';
      this.createIncident('offtrack', [c.id], { silent: true });
      this.addHazard('car_offtrack', c.pos, { carIds: [c.id], severity: rnd() < 0.5 ? 1 : 2, onTrack: false, desc: `Fahrzeug ${num(c.id)} steckt im Kiesbett fest` });
      this.toast(`#${num(c.id)} steckt fest ${this.where(c.pos)}`, 'warn');
    } else {
      this.crash(c, null, `Abflug (${reason})`);
    }
    void wet;
  }

  checkRejoin(c: CarState) {
    const s = this.s;
    const behind = s.cars.find((o) => o !== c && o.status === 'running' && ((c.pos - o.pos + this.L) % this.L) < 40 && o.speed > 40);
    if (behind && rnd() < 0.3 * s.incidentRate) {
      const guilty = rnd() < 0.6;
      this.createIncident('unsafe_rejoin', [c.id, behind.id], { culprit: guilty ? c.id : null, level: guilty ? (rnd() < 0.5 ? 2 : 1) : 0 });
    }
  }

  trackLimit(c: CarState) {
    const s = this.s;
    c.trackLimits++;
    c.lapValid = false;
    if (c.trackLimits === 3 && !c.bwShown) {
      this.radio('marshal', 'Track-Limits-Überwachung', `Race Control, Fahrzeug ${num(c.id)} überschreitet wiederholt die Track Limits (3 Verstöße).`, 'normal',
        [{ label: `Schwarz-Weiß #${num(c.id)}`, action: { kind: 'driver_flag', carId: c.id, flag: 'bw' } }]);
    }
    if (this.isRace() && c.trackLimits >= 4 && (c.trackLimits - 4) % 3 === 0) {
      this.createIncident('track_limits', [c.id], { culprit: c.id, level: c.bwShown ? 2 : 1, meta: { count: c.trackLimits, bw: c.bwShown } });
    }
    if (this.isTimed()) this.log('incident', `Rundenzeit #${num(c.id)} gestrichen (Track Limits ${this.where(c.pos)}).`);
  }

  mechanical(c: CarState) {
    const s = this.s;
    const r = rnd();
    const t = teamById(c.teamId);
    if (r < 0.35) {
      // engine failure
      c.status = 'slow';
      c.slowFactor = 0.35;
      c.retireReason = 'Motorschaden';
      this.createIncident('engine', [c.id], { silent: true });
      this.log('incident', `Motorschaden bei #${num(c.id)} ${this.where(c.pos)}!`, true);
      this.toast(`Motorschaden #${num(c.id)}`, 'danger');
      this.radio('team', t.name, `Wir haben einen Motorschaden bei Fahrzeug ${num(c.id)}. Fahrer versucht, das Auto abzustellen.`, 'high', [], true);
      if (rnd() < 0.45) this.addHazard('oil', c.pos, { carIds: [c.id], severity: 2, onTrack: true, desc: 'Ölspur' });
      c.dnfTimer = 8 + rnd() * 25;
      setTimeoutStop(this, c);
    } else if (r < 0.6) {
      c.status = 'slow';
      c.slowFactor = 0.55;
      c.mechanicalIssue = 0.5;
      c.retireReason = rnd() < 0.5 ? 'Getriebe' : 'Hydraulik';
      this.createIncident('mechanical', [c.id], { silent: true });
      this.log('incident', `Technisches Problem bei #${num(c.id)} (${c.retireReason}) – langsam unterwegs.`);
      this.radio('team', t.name, `Fahrzeug ${num(c.id)} hat ein ${c.retireReason}-Problem, wir kommen an die Box.`, 'normal', [], true);
      c.wantsPit = true;
      c.pitEmergency = true;
      c.pitPlan = { compound: c.compound, serve: 'none', serveSeconds: 0, penaltyIds: [] };
      if (rnd() < 0.4) { c.dnfTimer = 15 + rnd() * 40; setTimeoutStop(this, c); }
    } else if (r < 0.75) {
      // brake failure -> crash
      this.createIncident('mechanical', [c.id], { silent: true });
      this.crash(c, null, 'Bremsversagen');
    } else {
      c.mechanicalIssue = Math.min(1, c.mechanicalIssue + 0.25);
      this.log('tech', `#${num(c.id)} meldet Leistungsverlust (ERS).`);
      this.radio('technical', 'Technische Delegierte', `Telemetrie zeigt Leistungsverlust bei Fahrzeug ${num(c.id)}.`, 'low', [], false);
    }
  }

  puncture(c: CarState, reason: string) {
    if (c.puncture) return;
    c.puncture = true;
    c.status = 'slow';
    c.slowFactor = 0.5;
    this.createIncident('puncture', [c.id], { silent: true });
    this.log('incident', `Reifenschaden bei #${num(c.id)} ${this.where(c.pos)} (${reason}).`);
    this.toast(`Reifenschaden #${num(c.id)}`, 'warn');
    this.requestPit(c, idealCompound(this.s.weather.wetness) ?? (this.isRace() ? this.nextCompound(c) : c.compound), 'Reifenschaden', true);
    if (this.isTimed()) { c.runPhase = 'in'; c.noLapTime = true; }
  }

  // ===================== monitoring (auto reports) =====================
  updateMonitoring(dt: number) {
    const s = this.s;
    if (s.time - s.lastMinuteRadio < 5) return;
    s.lastMinuteRadio = s.time;
    for (const c of s.cars) {
      if (c.trackLimits >= 3 && !c.bwShown && this.isRace()) s.score.bwMissing += 5 / 60;
      if (c.looseParts && !c.flags.includes('bo') && (c.status === 'running' || c.status === 'slow')) s.score.boMissingSeconds += 5;
      if (c.status === 'slow' && c.dnfTimer > 0) {
        c.dnfTimer -= 5;
        if (c.dnfTimer <= 0) {
          c.status = 'stopped';
          c.speed = 0;
          const onTrack = rnd() < 0.3;
          this.addHazard('car_stopped', c.pos, { carIds: [c.id], severity: onTrack ? 3 : 1, onTrack, desc: `Fahrzeug ${num(c.id)} steht${onTrack ? '' : ' neben der Strecke'} (${c.retireReason})` });
        }
      }
    }
    // escalation of ignored stewardable incidents
    for (const inc of s.incidents) {
      if (inc.stewardable && inc.status === 'reported' && !inc.escalated && s.time - inc.time > 150 && inc.truthLevel >= 2) {
        inc.escalated = true;
        s.unrest = Math.min(1.5, s.unrest + 0.12);
        const victim = inc.carIds.find((x) => x !== inc.truthCulprit);
        if (victim) this.radio('team', teamById(this.car(victim).teamId).name, `Wir warten immer noch auf eine Entscheidung zu "${inc.title}". Das ist inakzeptabel!`, 'high',
          [{ label: 'Untersuchen', action: { kind: 'investigate', incidentId: inc.id } }], true);
        if (inc.truthCulprit) {
          this.log('stewards', `Unruhe im Fahrerlager: Ignorierter Vorfall "${inc.title}" – Fahrer werden aggressiver.`, true);
        }
      }
    }
    // tech checks during race (rare)
    if (this.isRace() && rnd() < 0.0025 * s.incidentRate && s.leaderLap > 2) {
      const cands = s.cars.filter((c) => c.status === 'running');
      const c = cands[Math.floor(rnd() * cands.length)];
      if (c) {
        const guilty = rnd() < 0.4;
        const what = rnd() < 0.5 ? 'Kraftstoff-Durchfluss über Grenzwert' : 'Flexibler Frontflügel (Deflektionstest)';
        this.createIncident('technical', [c.id], { culprit: guilty ? c.id : null, level: guilty ? (rnd() < 0.5 ? 4 : 3) : 0, meta: { what, value: guilty ? (what.startsWith('K') ? '100,9 kg/h' : '11,2 mm') : (what.startsWith('K') ? '100,1 kg/h' : '9,8 mm'), limit: what.startsWith('K') ? '100 kg/h' : '10 mm' } });
        this.radio('technical', 'Technische Delegierte', `Auffälligkeit bei Fahrzeug ${num(c.id)}: ${what}. Bericht an die Stewards.`, 'normal', []);
      }
    }
    void dt;
  }

  // ===================== replay =====================
  recordReplay() {
    const s = this.s;
    if (s.time - s.lastReplayAt < 0.25) return;
    s.lastReplayAt = s.time;
    const f = { t: s.time, cars: s.cars.filter((c) => (c.status === 'running' || c.status === 'slow' || c.status === 'spun' || c.status === 'stopped') && !c.hidden).map((c) => ({ id: c.id, pos: c.pos, speed: c.speed, lat: 0 })) };
    s.replayBuf.push(f);
    if (s.replayBuf.length > 48) s.replayBuf.shift();
    for (const inc of s.incidents) {
      if (inc.replayUntil > s.time - 0.3 && inc.replayUntil >= s.time) {
        const ids = String(inc.meta.replayCars ?? '').split(',');
        inc.replay.push({ t: f.t, cars: f.cars.filter((x) => ids.includes(x.id)) });
      }
    }
  }

  // ===================== session end =====================
  checkSessionEnd() {
    const s = this.s;
    if (this.isRace()) {
      if (s.chequeredAt === null) {
        const active = s.cars.filter((c) => ['running', 'slow', 'spun', 'pit', 'grid'].includes(c.status));
        if (active.length === 0 && s.lightsOutAt !== null) { s.phase = 'finished'; this.log('session', 'Keine Fahrzeuge mehr im Rennen – Rennen beendet.', true); }
        return;
      }
      const left = s.cars.filter((c) => c.status === 'running' || c.status === 'slow' || c.status === 'spun' || (c.status === 'pit' && c.pitPhase !== 'queue'));
      if (left.length === 0 || s.time - s.chequeredAt > this.geo.baseLapTime * 2.2) this.endSession();
    } else if (s.mode === 'chequered') {
      const onTrack = s.cars.filter((c) => c.status === 'running' || c.status === 'slow' || c.status === 'spun' || c.status === 'pit');
      if (onTrack.length === 0 || s.time - (s.chequeredAt ?? s.time) > this.geo.baseLapTime * 2.5) this.endSession();
    }
  }

  endSession() {
    const s = this.s;
    if (s.phase === 'finished') return;
    if (this.isRace() && s.chequeredAt === null && !s.abandoned) {
      // early end by race control = result after current lap count
      s.chequeredAt = s.time;
      this.setMode('chequered');
    }
    if (this.isTimed() && s.mode !== 'chequered') { this.setMode('chequered'); s.chequeredAt = s.time; }
    // cars still on track count as running at end (classified by position)
    if (this.isRace()) {
      for (const c of this.runningOrder()) {
        if (c.finishOrder !== null) continue;
        c.status = 'finished';
        c.finishOrder = ++s.finishedCount;
        c.totalTime = s.raceTime + Math.max(0, this.gapToLeader(c).time);
      }
    }
    for (const c of s.cars) {
      if (this.isRace()) {
        // unserved penalties are converted to time
        for (const p of s.penalties) {
          if (p.carId !== c.id || p.served) continue;
          if (p.type === 'time5' || p.type === 'time10') { c.penaltyTime += p.seconds; p.served = true; }
          if (p.type === 'drive_through') { c.penaltyTime += 20; p.served = true; this.log('penalty', `Nicht verbüßte Drive-Through #${num(c.id)} in 20 s Zeitstrafe umgewandelt.`); }
          if (p.type === 'stop_go') { c.penaltyTime += 30; p.served = true; this.log('penalty', `Nicht verbüßte Stop-and-Go #${num(c.id)} in 30 s Zeitstrafe umgewandelt.`); }
        }
      }
    }
    s.phase = 'finished';
    s.sc.active = false;
    this.log('session', `${SESSION_LABEL[s.type]} beendet.`, true);
  }

  /** gap to leader using timing points: laps behind + seconds */
  gapToLeader(c: CarState): { laps: number; time: number } {
    const s = this.s;
    if (!this.isRace() || c.timingIdx < 0) return { laps: 0, time: 0 };
    let maxIdx = -1;
    for (const o of s.cars) if (o.timingIdx > maxIdx && o.status !== 'dsq') maxIdx = o.timingIdx;
    const laps = Math.floor((maxIdx - c.timingIdx) / TP);
    const first = s.timingFirst[c.timingIdx];
    return { laps, time: first === undefined ? 0 : c.timingTime - first };
  }

  // ===================== player commands =====================
  startSession() {
    const s = this.s;
    if (s.phase !== 'pre') return;
    if (this.isRace()) { this.startFormation(); return; }
    s.phase = 'running';
    this.setMode('green');
    s.pitExitGreen = true;
    this.log('session', `${SESSION_LABEL[s.type]} gestartet – Boxenausfahrt grün.`, true);
    this.toast(`${SESSION_LABEL[s.type]} gestartet`, 'ok');
  }

  pause() {
    const s = this.s;
    if (s.phase === 'running') { s.phase = 'paused'; this.log('session', 'Simulation pausiert (Race Control).'); }
  }

  resume() {
    const s = this.s;
    if (s.phase === 'paused') { s.phase = 'running'; this.log('session', 'Simulation fortgesetzt.'); }
  }

  setSectorFlag(ms: number, flag: SectorFlag) {
    const s = this.s;
    if (s.sectorFlags[ms] === flag) return;
    if (flag === 'green' && s.hazards.some((h) => h.clearedAt === null && h.sector === ms && h.required <= 2 && h.required > 0)) {
      s.score.greenWithHazard++;
      this.toast(`Achtung: Gefahrenstelle in MS${ms + 1} noch aktiv!`, 'warn');
    }
    s.sectorFlags[ms] = flag;
    s.sectorFlagSince[ms] = s.time;
    const label = { green: 'Grüne Flagge', yellow: 'Gelbe Flagge', double_yellow: 'Doppelte gelbe Flagge', white: 'Weiße Flagge' }[flag];
    this.log('flag', `${label} in Marshal-Sektor ${ms + 1}.`, flag !== 'green');
  }

  allSectorsGreen() {
    const s = this.s;
    for (let i = 0; i < s.sectorFlags.length; i++) if (s.sectorFlags[i] !== 'green') this.setSectorFlag(i, 'green');
  }

  greenFlag() {
    const s = this.s;
    if (s.mode === 'vsc' || s.mode === 'fcy') { this.endVSC(); return; }
    if (s.mode === 'sc') { this.recallSC(); return; }
    this.allSectorsGreen();
    this.log('flag', 'Grüne Flagge – Strecke frei.', true);
  }

  deployVSC() {
    const s = this.s;
    if (!this.canNeutralize()) return;
    if (s.mode === 'vsc') return;
    this.setMode('vsc');
    s.score.vscDeployments++;
    this.log('safety', 'VIRTUAL SAFETY CAR DEPLOYED.', true);
    this.toast('VSC aktiviert', 'warn');
    this.onNeutralization();
  }

  deployFCY() {
    const s = this.s;
    if (!this.canNeutralize()) return;
    this.setMode('fcy');
    s.score.vscDeployments++;
    this.log('safety', 'FULL COURSE YELLOW (80 km/h).', true);
    this.toast('Full Course Yellow', 'warn');
    this.onNeutralization();
  }

  endVSC() {
    const s = this.s;
    if (s.mode !== 'vsc' && s.mode !== 'fcy') return;
    const was = s.mode;
    this.setMode('vsc_ending');
    s.vscEndAt = s.time + (was === 'fcy' ? 8 : 12);
    this.log('safety', was === 'fcy' ? 'Full Course Yellow endet.' : 'VSC ENDING.', true);
  }

  canNeutralize() {
    const s = this.s;
    return (s.phase === 'running' || s.phase === 'paused') && !['red', 'chequered', 'formation', 'grid', 'lights'].includes(s.mode);
  }

  deploySC() {
    const s = this.s;
    if (!this.isRace() || !this.canNeutralize()) return;
    if (s.mode === 'sc') return;
    const order = this.runningOrder().filter((c) => c.status !== 'pit');
    const leader = order[0];
    s.sc.active = true;
    s.sc.phase = 'leading';
    s.sc.pos = leader ? (leader.pos + 160) % this.L : this.geo.pitExit;
    s.sc.speed = 30;
    s.sc.deployedAt = s.time;
    s.sc.lapsLed = 0;
    s.sc.lappedMayOvertake = false;
    // cars between SC & leader are waved through implicitly
    this.setMode('sc');
    s.score.scDeployments++;
    this.log('safety', 'SAFETY CAR DEPLOYED.', true);
    this.toast('SAFETY CAR', 'warn');
    this.onNeutralization();
  }

  onNeutralization() {
    const s = this.s;
    s.leaderGoAt = -1;
    for (const c of s.cars) {
      if (c.status !== 'running') continue;
      const lapsLeft = s.totalLaps - c.lap;
      const t = teamById(c.teamId);
      if (!c.wantsPit && c.tyreWear > 0.28 && lapsLeft > 5 && rnd() < (t.strategy === 'aggressive' ? 0.75 : t.strategy === 'balanced' ? 0.55 : 0.4)) {
        this.requestPit(c, idealCompound(s.weather.wetness) ?? this.nextCompound(c), 'Günstiger Stopp unter Neutralisierung');
      }
    }
  }

  recallSC() {
    const s = this.s;
    if (s.mode !== 'sc') return;
    s.sc.phase = 'in_this_lap';
    this.setMode('sc_in');
    this.log('safety', 'SAFETY CAR IN THIS LAP.', true);
    this.toast('Safety Car in dieser Runde', 'info');
  }

  allowUnlapping() {
    const s = this.s;
    if (s.mode !== 'sc' && s.mode !== 'sc_in') return;
    const order = this.runningOrder().filter((c) => c.status === 'running');
    const leaderTot = order[0] ? this.total(order[0]) : 0;
    let n = 0;
    for (const c of order) {
      if (leaderTot - this.total(c) > this.L * 0.6) {
        // only cars that sit between lead-lap cars on track
        const behind = order.some((o) => o !== c && this.total(o) > this.total(c) + this.L * 0.5 && ((c.pos - o.pos + this.L) % this.L) < this.L * 0.5);
        if (behind) { c.unlapping = true; n++; }
      }
    }
    s.sc.lappedMayOvertake = true;
    this.log('safety', `Überrundete Fahrzeuge dürfen das Safety Car überholen (${n} Fahrzeuge).`, true);
  }

  redFlag() {
    const s = this.s;
    if (s.phase !== 'running' && s.phase !== 'paused') return;
    if (s.mode === 'red' || s.mode === 'chequered') return;
    if (s.mode === 'formation' || s.mode === 'grid' || s.mode === 'lights') { this.abortStart(); return; }
    s.score.redFlags++;
    const justified = s.hazards.some((h) => h.clearedAt === null && (h.required >= 4 || h.medicalNeeded)) || s.weatherRequired >= 4 || s.weather.wetness > 0.92;
    if (!justified) s.score.unjustifiedRed++;
    s.redOrder = this.runningOrder().map((c) => c.id);
    for (const c of s.cars) {
      c.lapAtRed = c.lap;
      if (c.status === 'running' || c.status === 'slow' || c.status === 'spun') { c.wantsPit = true; c.pitPlan = null; }
      if (c.status === 'pit' && c.pitPhase === 'stop') c.pitTimer = Math.min(c.pitTimer, 1);
    }
    if (s.sc.active) { s.sc.active = false; s.sc.phase = 'none'; }
    this.setMode('red');
    s.pitExitGreen = false;
    this.log('flag', `ROTE FLAGGE – ${this.isRace() ? 'Rennen' : 'Session'} unterbrochen.`, true);
    this.toast('ROTE FLAGGE', 'danger');
    // timed sessions: all cars go to their garages
    if (this.isTimed()) for (const c of s.cars) if (c.status === 'running' || c.status === 'slow') { c.runPhase = 'in'; c.wantsPit = true; c.noLapTime = true; }
  }

  /** red flag forces cars to the pit entry even without wantsPit-crossing */
  get redAllIn() {
    return this.s.cars.every((c) => !['running', 'slow', 'spun'].includes(c.status));
  }

  restart(type: 'standing' | 'rolling' | 'resume') {
    const s = this.s;
    if (s.mode !== 'red') return;
    const blocking = s.hazards.filter((h) => h.clearedAt === null && h.onTrack);
    if (blocking.length) this.toast(`Warnung: ${blocking.length} Gefahrenstelle(n) noch nicht beseitigt!`, 'danger');
    if (blocking.length) s.score.unsafeMarshalSeconds += 30 * blocking.length;
    if (this.isTimed()) {
      this.setMode('green');
      s.pitExitGreen = true;
      for (const c of s.cars) if (c.status === 'garage') c.garageTimer = Math.min(c.garageTimer, rnd() * 60);
      this.log('session', 'Session wird fortgesetzt – Boxenausfahrt grün.', true);
      this.toast('Session fortgesetzt', 'ok');
      return;
    }
    const order = (s.redOrder ?? []).map((id) => this.car(id)).filter((c) => c && (c.status === 'pit' || c.status === 'running' || c.status === 'slow'));
    if (type === 'standing') {
      order.forEach((c, i) => {
        c.status = 'grid';
        c.pitPhase = 'none';
        c.pos = this.L - 14 - i * 8;
        c.gridSlot = i;
        c.speed = 0;
        c.noLapTime = true;
        c.lapStart = NaN;
        c.wantsPit = false;
        c.stalled = false;
        c.jumpStart = false;
      });
      this.setMode('grid');
      s.pitExitGreen = false;
      this.log('session', 'Neustart: Fahrzeuge werden in der Startaufstellung aufgestellt (stehender Start).', true);
      this.toast('Neustart vorbereitet – Startfreigabe geben', 'info');
    } else {
      // rolling restart behind safety car
      s.sc.active = true;
      s.sc.phase = 'leading';
      s.sc.pos = this.geo.pitExit + 40;
      s.sc.deployedAt = s.time;
      s.sc.lapsLed = 0;
      order.forEach((c, i) => {
        c.status = 'running';
        c.pitPhase = 'none';
        c.pos = this.geo.pitExit + 20 - i * 16;
        if (c.pos < 0) { c.pos += this.L; }
        c.speed = 15;
        c.wantsPit = false;
        c.noOvertakeUntilLine = true;
      });
      this.setMode('sc');
      s.pitExitGreen = true;
      this.log('session', 'Rennen wird hinter dem Safety Car fortgesetzt.', true);
      this.toast('Restart hinter dem Safety Car', 'info');
    }
    for (const c of order) { c.pitPlan = null; c.lap = Math.max(c.lap, c.lapAtRed); }
    s.redOrder = null;
  }

  abandonRace() {
    const s = this.s;
    if (!this.isRace()) { this.endSession(); return; }
    s.abandoned = true;
    s.classifiedLap = Math.max(0, s.leaderLap - (s.mode === 'red' ? 0 : 1));
    this.log('session', `RENNABBRUCH – Wertung nach Runde ${s.classifiedLap}.`, true);
    this.toast('Rennen abgebrochen', 'danger');
    s.chequeredAt = s.time;
    this.setMode('chequered');
    const order = s.redOrder ? s.redOrder.map((id) => this.car(id)) : this.runningOrder();
    for (const c of order) if (c.finishOrder === null && ['running', 'slow', 'spun', 'pit', 'grid'].includes(c.status)) { c.status = 'finished'; c.finishOrder = ++s.finishedCount; c.totalTime = s.raceTime + Math.max(0, this.gapToLeader(c).time); }
    this.endSession();
  }

  showChequered() {
    const s = this.s;
    if (this.isTimed()) { this.timedChequered(); return; }
    if (s.chequeredAt !== null || s.lightsOutAt === null) return;
    const leaderLap = s.leaderLap;
    if (leaderLap + 1 < s.totalLaps) {
      s.totalLaps = leaderLap + 1;
      this.log('session', `Zielflagge wird vorzeitig am Ende von Runde ${s.totalLaps} gezeigt.`, true);
      if (leaderLap + 1 < s.totalLaps * 0.9) s.score.timeOverrun += 1;
    }
  }

  setLaps(n: number) {
    const s = this.s;
    const min = this.isRace() && s.lightsOutAt !== null ? s.leaderLap + 1 : 2;
    const v = clamp(Math.round(n), min, 120);
    if (v === s.totalLaps) return;
    s.totalLaps = v;
    this.log('session', `Renndistanz auf ${v} Runden festgelegt.`, s.lightsOutAt !== null);
  }

  adjustTime(deltaSec: number) {
    const s = this.s;
    if (this.isTimed()) {
      s.clock = Math.max(0, s.clock + deltaSec);
      s.duration = Math.max(s.duration, s.clock);
      this.log('session', `Sessionzeit ${deltaSec > 0 ? 'verlängert' : 'verkürzt'} um ${Math.abs(deltaSec / 60)} min.`);
    } else {
      s.raceTimeLimit = Math.max(s.raceTime + 60, s.raceTimeLimit + deltaSec);
      this.log('session', `Maximale Renndauer auf ${Math.round(s.raceTimeLimit / 60)} min angepasst.`);
    }
  }

  setSimSpeed(v: number) { this.s.simSpeed = v; }

  driverFlag(carId: string, flag: DriverFlag) {
    const s = this.s;
    const c = this.car(carId);
    if (!c || c.status === 'dsq' || c.status === 'stopped' || c.status === 'retired') return;
    const n = num(carId);
    switch (flag) {
      case 'blue':
        if (!c.flags.includes('blue')) c.flags.push('blue');
        c.blueTimer = 0;
        s.score.blueFlagsShown++;
        this.log('flag', `Blaue Flagge für #${n}.`);
        break;
      case 'bw':
        c.bwShown = true;
        if (!c.flags.includes('bw')) c.flags.push('bw');
        c.warnings++;
        this.log('flag', `Schwarz-weiße Flagge für #${n} (Verwarnung wegen unsportlichen Verhaltens/Track Limits).`, true);
        break;
      case 'bo':
        if (!c.flags.includes('bo')) c.flags.push('bo');
        if (!c.looseParts && c.damage < 0.1 && !c.puncture) { s.score.wrongFlagChanges++; this.radio('team', teamById(c.teamId).name, `Warum die Schwarz-Orange für ${n}? Unser Auto ist unbeschädigt!`, 'normal', [], true); }
        this.log('flag', `Schwarz-orange Flagge für #${n} – Fahrzeug muss zur Reparatur an die Box.`, true);
        if (this.isRace()) this.requestPit(c, idealCompound(s.weather.wetness) ?? this.nextCompound(c), 'Schwarz-Orange', true);
        else { c.wantsPit = true; c.runPhase = 'in'; }
        break;
      case 'black':
        if (!c.flags.includes('black')) c.flags.push('black');
        c.wantsPit = true;
        c.pitReason = 'Schwarze Flagge';
        c.runPhase = 'in';
        this.log('flag', `SCHWARZE FLAGGE für #${n} – Fahrzeug muss sofort an die Box (Disqualifikation).`, true);
        this.toast(`Schwarze Flagge #${n}`, 'danger');
        break;
    }
  }

  dispatchRecovery(hid: string) {
    const s = this.s;
    const h = s.hazards.find((x) => x.id === hid);
    if (!h || h.clearedAt !== null || h.recovery !== 'none') return;
    h.recovery = 'waiting';
    s.score.recoveryDispatched++;
    const cov = this.coverageAt(h.pos);
    this.log('safety', `Bergung/Streckenreinigung ${this.where(h.pos)} angeordnet.`);
    if (cov < h.recoveryRequired) this.radio('marshal', `Streckenposten ${h.sector + 1}`, `Bergung bereit – wir benötigen mindestens ${LEVEL_NAME[h.recoveryRequired]}, um sicher arbeiten zu können.`, 'normal', [], false);
  }

  dispatchMedical(hid: string) {
    const s = this.s;
    const h = s.hazards.find((x) => x.id === hid);
    if (!h || !h.medicalNeeded || h.medical !== 'none') return;
    h.medical = 'dispatched';
    s.score.medicalDelays.push(s.time - h.createdAt);
    this.log('safety', `Medical Car zu ${this.where(h.pos)} entsandt.`, true);
  }

  setPitLane(open: boolean) {
    const s = this.s;
    if (s.pitLaneOpen === open) return;
    s.pitLaneOpen = open;
    this.log('pit', open ? 'Boxengasse geöffnet.' : 'Boxengasse GESCHLOSSEN.', true);
    if (!open && (s.mode === 'sc')) s.score.pitClosedCorrect++;
  }

  setPitExit(green: boolean) {
    const s = this.s;
    if (s.pitExitGreen === green) return;
    s.pitExitGreen = green;
    this.log('pit', `Boxenausfahrt-Ampel ${green ? 'GRÜN' : 'ROT'}.`);
  }

  setPitLimit(kmh: number) {
    this.s.pitSpeedLimit = kmh;
    this.log('pit', `Geschwindigkeitsbegrenzung Boxengasse: ${kmh} km/h.`);
  }

  acknowledge(id: string, label?: string) {
    const s = this.s;
    const m = s.radio.find((x) => x.id === id);
    if (!m || m.acknowledged) return;
    m.acknowledged = true;
    m.ackAt = s.time;
    if (m.needsAck) s.score.msgAckTimes.push(s.time - m.time);
    if (label) m.actionTaken = label;
  }

  ackAll() {
    for (const m of this.s.radio) if (!m.acknowledged) this.acknowledge(m.id);
  }

  runAction(a: RcAction) {
    switch (a.kind) {
      case 'sector_flag': this.setSectorFlag(a.sector, a.flag); break;
      case 'vsc': this.deployVSC(); break;
      case 'sc': this.deploySC(); break;
      case 'fcy': this.deployFCY(); break;
      case 'red': this.redFlag(); break;
      case 'recovery': this.dispatchRecovery(a.hazardId); break;
      case 'medical': this.dispatchMedical(a.hazardId); break;
      case 'investigate': this.openInvestigation(a.incidentId); break;
      case 'note': this.noteIncident(a.incidentId); break;
      case 'driver_flag': this.driverFlag(a.carId, a.flag); break;
      case 'pit_close': this.setPitLane(false); break;
      case 'pit_open': this.setPitLane(true); break;
    }
  }

  // ===================== stewards =====================
  openInvestigation(id: string) {
    const s = this.s;
    const inc = s.incidents.find((x) => x.id === id);
    if (!inc || inc.status === 'investigation' || inc.status === 'decided' || inc.status === 'nfa') return;
    inc.status = 'investigation';
    inc.openedAt = s.time;
    s.score.investigationsOpened++;
    this.log('stewards', `Untersuchung eröffnet: ${inc.title} (${inc.carIds.map((x) => '#' + num(x)).join(', ')}).`, true);
  }

  noteIncident(id: string) {
    const s = this.s;
    const inc = s.incidents.find((x) => x.id === id);
    if (!inc || inc.status !== 'reported') return;
    inc.status = 'noted';
    this.log('stewards', `Vorfall notiert, keine Untersuchung: ${inc.title}.`);
  }

  revealEvidence(id: string) {
    const inc = this.s.incidents.find((x) => x.id === id);
    if (inc) inc.revealed = inc.evidence.length;
  }

  hearDriver(id: string, carId: string) {
    const inc = this.s.incidents.find((x) => x.id === id);
    if (!inc) return;
    inc.meta['heard_' + carId] = true;
    this.log('stewards', `Anhörung ${dname(carId)} zu "${inc.title}".`);
  }

  decide(id: string, carId: string | null, penalty: PenaltyType | 'nfa', seconds: number, note: string) {
    const s = this.s;
    const inc = s.incidents.find((x) => x.id === id);
    if (!inc || inc.status === 'decided' || inc.status === 'nfa') return;
    if (inc.status !== 'investigation') { s.score.penaltiesWithoutInvestigation++; inc.openedAt = s.time; }
    const score = scoreDecision(inc, carId, penalty, seconds);
    inc.decision = { carId, penalty, seconds, text: note };
    inc.decisionScore = score;
    inc.decidedAt = s.time;
    inc.status = penalty === 'nfa' ? 'nfa' : 'decided';
    s.score.decisions.push(score);
    if (penalty === 'nfa') this.log('stewards', `Entscheidung: ${inc.title} – keine weiteren Maßnahmen.${note ? ' (' + note + ')' : ''}`, true);
    else if (carId) this.issuePenalty(carId, penalty, seconds, `${inc.title}${note ? ' – ' + note : ''}`, inc.id);
    if (inc.truthLevel >= 2 && score < 40 && inc.truthCulprit) s.unrest = Math.min(1.5, s.unrest + 0.05);
    if (score >= 70 && s.unrest > 0) s.unrest = Math.max(0, s.unrest - 0.04);
  }

  closeInvestigation(id: string) {
    const inc = this.s.incidents.find((x) => x.id === id);
    if (!inc) return;
    inc.meta.closed = true;
    if (inc.status === 'investigation') { this.decide(id, null, 'nfa', 0, 'Untersuchung ohne Ergebnis geschlossen'); }
    this.log('stewards', `Untersuchung geschlossen: ${inc.title}.`);
  }

  issuePenalty(carId: string, type: PenaltyType, seconds: number, reason: string, incidentId?: string) {
    const s = this.s;
    const c = this.car(carId);
    if (!c) return;
    if (!incidentId) s.score.penaltiesWithoutInvestigation++;
    const lapsLeft = s.totalLaps - Math.max(0, c.lap);
    const p: Penalty = {
      id: this.uid('p'), carId, type, seconds, incidentId, reason, issuedAt: s.time, issuedLap: Math.max(0, s.leaderLap), served: false, session: s.type,
    };
    const n = num(carId);
    let txt = '';
    switch (type) {
      case 'warning': p.served = true; c.warnings++; txt = `Verwarnung für #${n}`; break;
      case 'time5': case 'time10':
        p.seconds = type === 'time5' ? 5 : 10;
        txt = `${p.seconds}-Sekunden-Zeitstrafe für #${n}`;
        if (!this.isRace()) { p.served = true; txt += ' (wird im Rennergebnis berücksichtigt)'; this.w.carryGridPenalties = this.w.carryGridPenalties ?? {}; }
        break;
      case 'drive_through': case 'stop_go':
        if (type === 'stop_go') p.seconds = seconds || 10;
        if (this.isRace() && lapsLeft <= 3) {
          p.served = true;
          c.penaltyTime += type === 'drive_through' ? 20 : 30;
          txt = `${PENALTY_LABEL[type]} für #${n} – wegen Rennende in ${type === 'drive_through' ? 20 : 30} s Zeitstrafe umgewandelt`;
        } else if (!this.isRace()) {
          p.served = true;
          txt = `${PENALTY_LABEL[type]} für #${n} (nur im Rennen vollziehbar – als Verwarnung vermerkt)`;
        } else {
          p.serveDeadlineLap = c.lap + 3;
          txt = `${PENALTY_LABEL[type]} für #${n} – muss innerhalb von 3 Runden angetreten werden`;
          this.decidePit(c);
        }
        break;
      case 'time_post': p.served = true; c.penaltyTime += seconds; txt = `${seconds}-Sekunden-Zeitstrafe (nachträglich) für #${n}`; break;
      case 'grid':
        p.served = true;
        if (this.isRace()) { this.w.carryGridPenalties = { ...(this.w.carryGridPenalties ?? {}), [carId]: ((this.w.carryGridPenalties ?? {})[carId] ?? 0) + seconds }; txt = `Startplatzstrafe (${seconds} Plätze) für #${n} beim nächsten Rennen`; }
        else { this.w.gridPenalties[carId] = (this.w.gridPenalties[carId] ?? 0) + seconds; txt = `Startplatzstrafe (${seconds} Plätze) für #${n}`; }
        break;
      case 'dsq':
        p.served = true;
        txt = `DISQUALIFIKATION von #${n}`;
        if (this.isRace() && ['running', 'slow', 'pit', 'spun'].includes(c.status)) this.driverFlag(carId, 'black');
        else { c.status = 'dsq'; c.hidden = true; if (this.isTimed()) { c.bestLap = null; c.laps.forEach((l) => (l.deleted = true)); } }
        break;
      case 'exclusion':
        p.served = true;
        txt = `AUSSCHLUSS von #${n} vom Rennen`;
        if (['running', 'slow', 'pit', 'spun'].includes(c.status)) this.driverFlag(carId, 'black');
        else { c.status = 'dsq'; c.hidden = true; }
        c.retireReason = 'Ausschluss';
        break;
    }
    s.penalties.push(p);
    this.log('penalty', `${txt}. Grund: ${reason}.`, true);
    this.toast(txt, 'warn');
    this.radio('stewards', 'Stewards', `${txt}.`, 'low', [], false);
  }
}

function setTimeoutStop(sim: Sim, c: CarState) {
  // the dnfTimer is consumed in updateMonitoring
  void sim; void c;
}

export { INCIDENT_LABEL, sampleIdx };
