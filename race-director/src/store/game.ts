import { useSyncExternalStore } from 'react';
import { Sim } from '../sim/engine';
import { autoAssist } from '../sim/assist';
import type { SessionResult, SessionType, WeekendSettings, WeekendState } from '../sim/types';
import { createWeekend, finalizeSession, FORMAT_SESSIONS, nextSession, weekendScore } from '../sim/weekend';
import { storage, type ArchiveEntry, type CareerState, type Championship, type Settings, type Stats } from './persist';
import { applyCareerResult, applyRaceToChampionship, newCareer, newChampionship, RANKS, startNextSeason, type CareerOutcome } from './career';
import { TRACKS, trackById } from '../data/tracks';
import { driverById, teamById } from '../data/teams';
import { PENALTY_LABEL } from '../sim/incidents';

export type Screen = 'menu' | 'setup' | 'weekend' | 'career' | 'championship' | 'archive' | 'stats' | 'settings' | 'debrief';

export interface Debrief {
  weekendId: string;
  mode: WeekendState['mode'];
  trackId: string;
  score: number | null;
  race: SessionResult | null;
  sessionScores: Partial<Record<SessionType, number>>;
  career?: CareerOutcome & { rankName: string; reputation: number };
  appeals: string[];
  champRound?: number;
  champFinished?: boolean;
}

class GameStore {
  screen: Screen = 'menu';
  settings: Settings = storage.loadSettings();
  stats: Stats = storage.loadStats();
  career: CareerState | null = storage.loadCareer();
  champ: Championship | null = storage.loadChamp();
  archive: ArchiveEntry[] = storage.loadArchive();
  savedWeekend: WeekendState | null = storage.loadWeekend();
  sim: Sim | null = null;
  pendingResult: SessionResult | null = null;
  debrief: Debrief | null = null;
  archiveSel: string | null = null;
  fastForward: { active: boolean; progress: number } = { active: false, progress: 0 };
  version = 0;
  private listeners = new Set<() => void>();
  private last = 0;
  private lastEmit = 0;
  private lastSave = 0;
  private seenCritical = new Set<string>();

  constructor() {
    if (typeof window !== 'undefined') {
      requestAnimationFrame(this.loop);
      window.addEventListener('beforeunload', () => this.saveWeekend());
      document.addEventListener('visibilitychange', () => { if (document.hidden) this.saveWeekend(); });
    }
  }

  subscribe = (l: () => void) => { this.listeners.add(l); return () => this.listeners.delete(l); };
  getVersion = () => this.version;
  emit = () => { this.version++; this.listeners.forEach((l) => l()); };

  private loop = (t: number) => {
    const dt = this.last ? (t - this.last) / 1000 : 0;
    this.last = t;
    const sim = this.sim;
    if (sim && !this.fastForward.active && sim.s.phase === 'running') {
      sim.step(dt);
      this.checkCritical();
      if ((sim.s.phase as string) === 'finished') this.onSessionFinished();
      if (t - this.lastEmit > 100) { this.lastEmit = t; this.emit(); }
      if (t - this.lastSave > 5000) { this.lastSave = t; this.saveWeekend(); }
    }
    requestAnimationFrame(this.loop);
  };

  private checkCritical() {
    const sim = this.sim!;
    for (let i = sim.s.radio.length - 1; i >= Math.max(0, sim.s.radio.length - 5); i--) {
      const m = sim.s.radio[i];
      if (m.priority === 'critical' && !m.acknowledged && !this.seenCritical.has(m.id)) {
        this.seenCritical.add(m.id);
        if (this.settings.autoPauseCritical && !sim.s.autoAssist) sim.pause();
      }
    }
  }

  setScreen(s: Screen) { this.screen = s; this.emit(); }

  // ---------- settings ----------
  updateSettings(p: Partial<Settings>) {
    this.settings = { ...this.settings, ...p };
    storage.saveSettings(this.settings);
    this.emit();
  }

  resetAllData() {
    storage.resetAll();
    this.settings = storage.loadSettings();
    this.stats = storage.loadStats();
    this.career = null; this.champ = null; this.archive = []; this.savedWeekend = null; this.sim = null;
    this.emit();
  }

  // ---------- weekend creation ----------
  baseSettings(trackId: string, o: Partial<WeekendSettings> = {}): WeekendSettings {
    const st = this.settings;
    return {
      trackId, raceDistance: st.raceDistance, practiceMinutes: st.practiceMinutes, qualiScale: st.qualiScale,
      incidentRate: st.incidentRate, weatherMode: 'dynamic', sessions: FORMAT_SESSIONS[st.format], difficulty: st.difficulty,
      seed: Math.floor(Math.random() * 1e9), ...o,
    };
  }

  private launch(w: WeekendState) {
    this.sim = new Sim(w);
    this.sim.assist = autoAssist;
    this.sim.s.simSpeed = this.settings.simSpeed;
    this.pendingResult = null;
    this.seenCritical.clear();
    this.savedWeekend = w;
    this.saveWeekend();
    this.screen = 'weekend';
    this.emit();
  }

  startQuick() {
    const t = TRACKS[Math.floor(Math.random() * TRACKS.length)];
    this.launch(createWeekend('quick', this.baseSettings(t.id)));
  }

  startFree(ws: WeekendSettings) { this.launch(createWeekend('free', ws)); }

  startCareer(name?: string) {
    if (!this.career || this.career.fired) {
      this.career = newCareer(name || this.settings.directorName);
      storage.saveCareer(this.career);
    }
    const c = this.career;
    if (c.champ.finished) startNextSeason(c);
    const ch = c.champ;
    const trackId = ch.calendar[ch.round];
    const w = createWeekend('career', this.baseSettings(trackId, {
      raceDistance: ch.raceDistance, incidentRate: ch.incidentRate, difficulty: ch.difficulty,
    }), ch.carryGridPenalties);
    w.championshipRound = ch.round + 1;
    storage.saveCareer(c);
    this.launch(w);
  }

  newCareer(name: string) {
    this.career = newCareer(name);
    storage.saveCareer(this.career);
    this.emit();
  }

  deleteCareer() {
    this.career = null;
    storage.saveCareer(null);
    if (this.savedWeekend?.mode === 'career') { this.savedWeekend = null; storage.saveWeekend(null); }
    this.emit();
  }

  newChampionship(name: string, races: number, incidentRate: number, difficulty: number, raceDistance: number) {
    this.champ = newChampionship(name, 'Freie Meisterschaft', races, incidentRate, difficulty, raceDistance);
    storage.saveChamp(this.champ);
    this.emit();
  }

  deleteChampionship() {
    this.champ = null;
    storage.saveChamp(null);
    if (this.savedWeekend?.mode === 'championship') { this.savedWeekend = null; storage.saveWeekend(null); }
    this.emit();
  }

  startChampionshipRound() {
    const ch = this.champ;
    if (!ch || ch.finished) return;
    const w = createWeekend('championship', this.baseSettings(ch.calendar[ch.round], {
      raceDistance: ch.raceDistance, incidentRate: ch.incidentRate, difficulty: ch.difficulty,
    }), ch.carryGridPenalties);
    w.championshipRound = ch.round + 1;
    this.launch(w);
  }

  continueWeekend() {
    const w = this.savedWeekend;
    if (!w) return;
    this.sim = new Sim(w);
    this.sim.assist = autoAssist;
    if (this.sim.s.phase === 'running') this.sim.s.phase = 'paused';
    this.pendingResult = w.session && w.session.phase === 'finished' ? w.results[w.session.type] ?? null : null;
    if (w.session && w.session.phase === 'finished' && !this.pendingResult) this.onSessionFinished();
    this.screen = 'weekend';
    this.emit();
  }

  saveWeekend() {
    if (!this.sim) return;
    storage.saveWeekend(this.sim.w);
    this.savedWeekend = this.sim.w;
  }

  exitToMenu() {
    if (this.sim && this.sim.s.phase === 'running') this.sim.pause();
    this.saveWeekend();
    this.screen = 'menu';
    this.emit();
  }

  abandonWeekend() {
    this.sim = null;
    this.savedWeekend = null;
    storage.saveWeekend(null);
    this.screen = 'menu';
    this.emit();
  }

  // ---------- session flow ----------
  onSessionFinished() {
    const sim = this.sim;
    if (!sim || this.pendingResult) return;
    this.pendingResult = finalizeSession(sim);
    const s = sim.s;
    // stats per session
    if (!s.autoAssist) {
      this.stats.sessions++;
      this.stats.incidents += s.score.incidentsTotal;
      this.stats.investigations += s.score.investigationsOpened;
      this.stats.sc += s.score.scDeployments;
      this.stats.vsc += s.score.vscDeployments;
      this.stats.red += s.score.redFlags;
      this.stats.hazards += s.hazards.length;
      this.stats.secondary += s.score.secondaryIncidents;
      for (const r of s.score.hazardResponses) { this.stats.reactionSum += r; this.stats.reactionCount++; }
      for (const d of s.score.decisions) { this.stats.decisionSum += d; this.stats.decisionCount++; }
      for (const p of s.penalties) this.stats.penalties[p.type] = (this.stats.penalties[p.type] ?? 0) + 1;
      const sc = this.pendingResult.score;
      if (sc) {
        this.stats.categoryCount++;
        for (const k of ['reaction', 'safety', 'rules', 'decisions', 'accidents', 'communication', 'time'] as const) this.stats.categorySums[k] = (this.stats.categorySums[k] ?? 0) + sc[k];
      }
      storage.saveStats(this.stats);
    }
    this.saveWeekend();
    this.emit();
  }

  hasNextSession() {
    const w = this.sim?.w;
    return !!w && w.sessionIdx < w.settings.sessions.length - 1;
  }

  goNextSession() {
    const sim = this.sim;
    if (!sim) return;
    const w = sim.w;
    if (!nextSession(w)) return;
    this.sim = new Sim(w);
    this.sim.assist = autoAssist;
    this.sim.s.simSpeed = this.settings.simSpeed;
    this.pendingResult = null;
    this.saveWeekend();
    this.emit();
  }

  /** run the current session automatically (assistant), as fast as possible */
  simulateSession() {
    const sim = this.sim;
    if (!sim || sim.s.phase === 'finished') return;
    sim.s.autoAssist = true;
    if (sim.s.phase === 'pre') sim.startSession();
    if (sim.s.phase === 'paused') sim.resume();
    sim.log('session', 'Session wird vom stellvertretenden Rennleiter übernommen (Assistent).', true);
    this.fastForward = { active: true, progress: 0 };
    this.emit();
    const chunk = () => {
      const s = sim.s;
      const t0 = performance.now();
      const done = () => (s.phase as string) === 'finished';
      while (performance.now() - t0 < 30 && !done()) {
        for (let i = 0; i < 50 && !done(); i++) {
          sim.tick(0.1);
          if (s.mode === 'grid' && s.type === 'RACE') sim.releaseStart();
          if ((s.phase as string) === 'paused') s.phase = 'running';
        }
      }
      this.fastForward.progress = s.type === 'RACE' ? Math.min(1, s.leaderLap / s.totalLaps) : s.duration ? 1 - s.clock / s.duration : 1;
      sim.version++;
      if (done()) {
        this.fastForward = { active: false, progress: 1 };
        this.onSessionFinished();
        return;
      }
      this.emit();
      setTimeout(chunk, 0);
    };
    setTimeout(chunk, 0);
  }

  finishWeekend() {
    const sim = this.sim;
    if (!sim) return;
    const w = sim.w;
    const score = weekendScore(w);
    const race = w.results.RACE ?? null;
    const sessionScores: Partial<Record<SessionType, number>> = {};
    for (const [k, r] of Object.entries(w.results)) if (r?.score) sessionScores[k as SessionType] = r.score.overall;
    // appeals: teams challenge clearly wrong penalties
    const appeals: string[] = [];
    for (const inc of w.allIncidents) {
      if (inc.decision && inc.decision.penalty !== 'nfa' && inc.decision.penalty !== 'warning' && (inc.decisionScore ?? 100) < 35 && inc.decision.carId) {
        const team = teamById(driverById(inc.decision.carId).teamId);
        appeals.push(`${team.name} legt erfolgreich Einspruch gegen "${PENALTY_LABEL[inc.decision.penalty]}" für #${driverById(inc.decision.carId).number} (${inc.title}) ein.`);
      }
    }
    const deb: Debrief = { weekendId: w.id, mode: w.mode, trackId: w.settings.trackId, score, race, sessionScores, appeals };
    // championship / career
    const carry = w.carryGridPenalties ?? {};
    if (w.mode === 'career' && this.career && race) {
      const c = this.career;
      applyRaceToChampionship(c.champ, race, w.settings.trackId, score, carry);
      const out = applyCareerResult(c, score, appeals.length);
      c.champ.races[c.champ.races.length - 1].repDelta = out.repDelta;
      if (c.champ.finished) {
        out.seasonEnded = true;
        const top = Object.entries(c.champ.standings).sort((a, b) => b[1] - a[1])[0];
        out.messages.push(`Saison ${c.season} beendet. Meister: ${top ? driverById(top[0]).name : '—'}.`);
        c.history.push({ date: Date.now(), text: `Saison ${c.season} (${c.champ.seriesName}) abgeschlossen.`, kind: 'season' });
      }
      deb.career = { ...out, rankName: RANKS[c.rank].name, reputation: c.reputation };
      deb.champRound = c.champ.round;
      deb.champFinished = c.champ.finished;
      storage.saveCareer(c);
    }
    if (w.mode === 'championship' && this.champ && race) {
      applyRaceToChampionship(this.champ, race, w.settings.trackId, score, carry);
      deb.champRound = this.champ.round;
      deb.champFinished = this.champ.finished;
      storage.saveChamp(this.champ);
    }
    // stats
    this.stats.weekends++;
    if (race) this.stats.races++;
    if (score !== null) {
      this.stats.scoreSum += score;
      this.stats.scoreCount++;
      this.stats.bestScore = Math.max(this.stats.bestScore, score);
      this.stats.lastScores = [{ date: Date.now(), score, trackId: w.settings.trackId }, ...this.stats.lastScores].slice(0, 30);
    }
    storage.saveStats(this.stats);
    // archive
    const raceSession = w.session?.type === 'RACE' ? w.session : null;
    const entry: ArchiveEntry = {
      id: w.id, date: Date.now(), mode: w.mode, trackId: w.settings.trackId,
      seriesName: w.mode === 'career' ? this.career?.champ.seriesName : w.mode === 'championship' ? this.champ?.name : undefined,
      round: w.championshipRound, raceRows: race?.rows ?? [], qualiRows: (w.results.Q3 ?? w.results.Q2 ?? w.results.Q1)?.rows ?? [],
      raceScore: race?.score ?? null, weekendScore: score, sessionScores, penalties: w.allPenalties, log: w.log.slice(-900),
      fastestLap: race?.fastestLap ?? null, totalLaps: raceSession?.totalLaps ?? 0, abandoned: raceSession?.abandoned ?? false,
      incidents: w.allIncidents.length,
    };
    this.archive = [entry, ...this.archive.filter((a) => a.id !== entry.id)];
    storage.saveArchive(this.archive);
    this.debrief = deb;
    this.sim = null;
    this.savedWeekend = null;
    storage.saveWeekend(null);
    this.screen = 'debrief';
    this.emit();
  }
}

export const game = new GameStore();

export function useGame() {
  useSyncExternalStore(game.subscribe, game.getVersion);
  return game;
}

export const trackName = (id: string) => trackById(id).name;
