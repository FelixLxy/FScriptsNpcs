import type { Sim } from './engine';
import { globalLevel } from './engine';
import type { PenaltyType } from './types';

const LEVEL_TO_PENALTY: [PenaltyType | 'nfa', number][] = [
  ['nfa', 0], ['warning', 0], ['time5', 5], ['time10', 10], ['drive_through', 0], ['stop_go', 10], ['grid', 3], ['dsq', 0],
];

/** Automatic deputy race director – used for simulated/skipped sessions (no scoring). */
export function autoAssist(sim: Sim) {
  const s = sim.s;
  if (Math.floor(s.time * 10) % 10 !== 0) return; // once per sim second
  const active = s.hazards.filter((h) => h.clearedAt === null);
  let need = 0;
  for (const h of active) {
    need = Math.max(need, h.required);
    if (h.required <= 2) {
      const cur = s.sectorFlags[h.sector];
      const want = h.required === 2 ? 'double_yellow' : 'yellow';
      if (cur === 'green' || (want === 'double_yellow' && cur === 'yellow')) sim.setSectorFlag(h.sector, want);
    }
    if (h.recovery === 'none') sim.dispatchRecovery(h.id);
    if (h.medicalNeeded && h.medical === 'none') sim.dispatchMedical(h.id);
    if (h.recovery === 'waiting' && h.recoveryRequired > Math.max(2, h.required) && globalLevel(s.mode) < h.recoveryRequired) need = Math.max(need, h.recoveryRequired);
    if (h.recovery === 'waiting' && h.recoveryRequired === 2 && s.sectorFlags[h.sector] !== 'double_yellow') sim.setSectorFlag(h.sector, 'double_yellow');
  }
  need = Math.max(need, s.weatherRequired);
  const gl = globalLevel(s.mode);
  if (need >= 5 && s.mode !== 'red') sim.redFlag();
  else if (need === 4 && gl < 4) { if (sim.isRace()) sim.deploySC(); else sim.deployVSC(); }
  else if (need === 3 && gl < 3) sim.deployVSC();
  if (s.mode === 'red' && need < 5 && active.every((h) => !h.onTrack || h.recovery === 'done')) {
    if (s.time - s.modeSince > 40) sim.restart(sim.isTimed() ? 'resume' : 'rolling');
  }
  if ((s.mode === 'vsc' || s.mode === 'fcy') && need < 3 && s.time - s.modeSince > 20) sim.endVSC();
  if (s.mode === 'sc' && need < 4 && s.time - s.modeSince > 45) sim.recallSC();
  for (let i = 0; i < s.sectorFlags.length; i++) {
    if (s.sectorFlags[i] === 'green' || s.sectorFlags[i] === 'white') continue;
    if (!active.some((h) => h.sector === i)) sim.setSectorFlag(i, 'green');
  }
  for (const c of s.cars) {
    if (c.looseParts && !c.flags.includes('bo') && (c.status === 'running' || c.status === 'slow')) sim.driverFlag(c.id, 'bo');
    if (c.trackLimits >= 3 && !c.bwShown && sim.isRace()) sim.driverFlag(c.id, 'bw');
  }
  for (const inc of s.incidents) {
    if (!inc.stewardable || inc.status === 'decided' || inc.status === 'nfa') continue;
    if (inc.status === 'reported') sim.openInvestigation(inc.id);
    if (s.time - inc.time > 30) {
      const lvl = Math.random() < 0.85 ? inc.truthLevel : Math.max(0, inc.truthLevel + (Math.random() < 0.5 ? -1 : 1));
      const [p, sec] = LEVEL_TO_PENALTY[Math.min(7, lvl)];
      sim.decide(inc.id, p === 'nfa' ? null : inc.truthCulprit ?? inc.carIds[0], sim.isRace() || p === 'nfa' || p === 'warning' || p === 'grid' || p === 'dsq' ? p : 'warning', sec, 'Automatische Entscheidung');
    }
  }
  for (const m of s.radio) if (!m.acknowledged) sim.acknowledge(m.id);
}
