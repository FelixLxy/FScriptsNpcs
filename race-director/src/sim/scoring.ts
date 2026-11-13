import type { SessionScore } from './types';
import type { Sim } from './engine';
import { scoreDecision } from './incidents';

const clamp = (v: number) => Math.round(Math.max(0, Math.min(100, v)));
const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);

export const SCORE_LABEL: Record<keyof Omit<SessionScore, 'overall' | 'notes'>, string> = {
  reaction: 'Reaktionszeit',
  safety: 'Sicherheit',
  rules: 'Regelkonformität',
  decisions: 'Entscheidungsqualität',
  accidents: 'Umgang mit Unfällen',
  communication: 'Kommunikation',
  time: 'Zeitmanagement',
};

export const SCORE_WEIGHTS = { reaction: 15, safety: 20, rules: 15, decisions: 15, accidents: 15, communication: 10, time: 10 };

export function computeScore(sim: Sim): SessionScore {
  const s = sim.s;
  const sc = s.score;
  const notes: string[] = [];
  // finalize open items
  const hazardsOpen = s.hazards.filter((h) => h.clearedAt === null);
  for (const h of hazardsOpen) if (h.adequateAt === null && s.time - h.createdAt > 20) sc.hazardsMissed++;
  const decisions = [...sc.decisions];
  let undecided = 0;
  for (const inc of s.incidents) {
    if (!inc.stewardable) continue;
    if (inc.status === 'reported' || inc.status === 'noted' || inc.status === 'investigation') {
      if (inc.truthLevel > 0) {
        undecided++;
        decisions.push(Math.min(40, scoreDecision(inc, null, 'nfa', 0)));
      } else decisions.push(inc.status === 'noted' ? 100 : 85);
    }
  }
  sc.undecidedStewardable = undecided;

  // Reaction
  const ra = avg(sc.hazardResponses);
  let reaction = ra === null ? 88 : 100 - Math.max(0, ra - 8) * 1.4;
  reaction -= sc.hazardsMissed * 14;
  const ackAvg = avg(sc.msgAckTimes);
  if (ackAvg !== null) reaction = reaction * 0.8 + (100 - Math.max(0, ackAvg - 10) * 0.6) * 0.2;
  if (ra !== null) notes.push(`Durchschnittliche Reaktionszeit auf Gefahrenstellen: ${ra.toFixed(1)} s.`);
  if (sc.hazardsMissed) notes.push(`${sc.hazardsMissed} Gefahrenstelle(n) nie ausreichend abgesichert.`);

  // Safety
  let safety = 100 - sc.uncoveredSeconds * 0.35 - sc.unsafeMarshalSeconds * 0.4 - sc.secondaryIncidents * 12 - sc.stormNoAction * 0.25 - sc.boMissingSeconds * 0.04 - sc.medicalMissed * 25;
  const medNeeded = s.hazards.filter((h) => h.medicalNeeded);
  for (const h of medNeeded) if (h.medical === 'none') { safety -= 20; notes.push('Medical Car bei einem schweren Unfall nicht entsandt!'); }
  if (sc.secondaryIncidents) notes.push(`${sc.secondaryIncidents} Folgeunfall/-unfälle an ungesicherten Gefahrenstellen.`);
  if (sc.stormNoAction > 20) notes.push('Rennen bei Gewitter/Aquaplaning ohne Neutralisierung fortgesetzt.');
  if (sc.boMissingSeconds > 60) notes.push('Fahrzeuge mit losen Teilen nicht per Schwarz-Orange hereingeholt.');

  // Rules
  let rules = 100 - sc.penaltiesWithoutInvestigation * 8 - undecided * 6 - sc.bwMissing * 4 - sc.greenWithHazard * 10 - sc.wrongFlagChanges * 6 - sc.unjustifiedRed * 15;
  if (sc.penaltiesWithoutInvestigation) notes.push(`${sc.penaltiesWithoutInvestigation} Strafe(n) ohne formale Untersuchung ausgesprochen.`);
  if (undecided) notes.push(`${undecided} strafwürdige(r) Vorfall/Vorfälle ohne Entscheidung.`);
  if (sc.greenWithHazard) notes.push('Grüne Flagge gezeigt, obwohl die Gefahrenstelle noch nicht beseitigt war.');
  if (sc.unjustifiedRed) notes.push('Rote Flagge ohne ausreichenden Grund.');
  if (sc.bwMissing > 1) notes.push('Schwarz-Weiß-Flagge bei wiederholten Track-Limit-Verstößen nicht gezeigt.');

  // Decisions
  const da = avg(decisions);
  const decisionsScore = da === null ? 85 : da;
  if (da !== null) notes.push(`Qualität der Stewards-Entscheidungen: ${da.toFixed(0)} %.`);

  // Accidents
  const hz = s.hazards.filter((h) => h.required >= 2 || h.type === 'car_offtrack');
  let accidents = 90;
  if (hz.length) {
    const per = hz.map((h) => {
      let v = 100;
      if (h.recovery === 'none') v -= 45;
      else if (h.clearedAt === null) v -= 15;
      if (h.adequateAt === null) v -= 25;
      if (h.medicalNeeded && h.medical === 'none') v -= 40;
      v -= h.secondaryCount * 15;
      return Math.max(0, v);
    });
    accidents = avg(per)!;
    const nr = hz.filter((h) => h.recovery === 'none').length;
    if (nr) notes.push(`${nr} Gefahrenstelle(n) ohne Bergungsauftrag.`);
  }

  // Communication
  const unacked = s.radio.filter((m) => m.needsAck && !m.acknowledged);
  const critUnacked = unacked.filter((m) => m.priority === 'critical').length;
  let communication = ackAvg === null ? 80 : 100 - Math.max(0, ackAvg - 12) * 0.7;
  communication -= Math.min(40, unacked.length * 3) + critUnacked * 8;
  if (unacked.length) notes.push(`${unacked.length} Funkmeldung(en) nicht bestätigt.`);

  // Time
  const late = s.incidents.filter((i) => i.decidedAt !== null && i.openedAt !== null && i.decidedAt - i.time > 420).length;
  let time = 100 - sc.unnecessaryNeutralSeconds * 0.35 - sc.timeOverrun * 10 - late * 5;
  if (s.time > 0 && sc.neutralSeconds / s.time > 0.45) time -= 10;
  if (sc.unnecessaryNeutralSeconds > 30) notes.push(`${Math.round(sc.unnecessaryNeutralSeconds)} s unnötige Neutralisierung.`);

  const parts = {
    reaction: clamp(reaction), safety: clamp(safety), rules: clamp(rules), decisions: clamp(decisionsScore),
    accidents: clamp(accidents), communication: clamp(communication), time: clamp(time),
  };
  let tot = 0, wsum = 0;
  for (const k of Object.keys(SCORE_WEIGHTS) as (keyof typeof SCORE_WEIGHTS)[]) { tot += parts[k] * SCORE_WEIGHTS[k]; wsum += SCORE_WEIGHTS[k]; }
  const overall = clamp(tot / wsum);
  return { ...parts, overall, notes };
}

export function grade(score: number) {
  if (score >= 92) return { label: 'Exzellent', color: '#00d26a' };
  if (score >= 80) return { label: 'Sehr gut', color: '#7ddc3a' };
  if (score >= 68) return { label: 'Gut', color: '#ffd400' };
  if (score >= 52) return { label: 'Ausreichend', color: '#ff8a00' };
  return { label: 'Mangelhaft', color: '#e10600' };
}
