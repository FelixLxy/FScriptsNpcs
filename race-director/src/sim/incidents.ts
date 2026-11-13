import type { Evidence, Incident, IncidentType, PenaltyType } from './types';
import { driverById } from '../data/teams';

export const INCIDENT_LABEL: Record<IncidentType, string> = {
  collision: 'Kollision',
  multi_crash: 'Unfall mit mehreren Fahrzeugen',
  spin: 'Dreher',
  offtrack: 'Fahrzeug neben der Strecke',
  engine: 'Motorschaden',
  mechanical: 'Technisches Problem',
  puncture: 'Reifenschaden',
  debris: 'Trümmerteile auf der Strecke',
  track_limits: 'Track-Limit-Verstöße',
  unsafe_release: 'Unsichere Freigabe (Unsafe Release)',
  pit_speeding: 'Geschwindigkeitsüberschreitung Boxengasse',
  pit_entry: 'Gefährliche Boxeneinfahrt',
  pit_overtake: 'Unsicheres Überholen in der Boxengasse',
  pit_closed_entry: 'Einfahrt in geschlossene Boxengasse',
  dangerous_driving: 'Gefährliches Fahrmanöver',
  yellow_overtake: 'Überholen unter Gelb',
  sc_infringement: 'Verstoß unter SC/VSC',
  blue_ignored: 'Blaue Flaggen ignoriert',
  unsafe_rejoin: 'Unsicheres Zurückkehren auf die Strecke',
  jump_start: 'Frühstart',
  impeding: 'Behinderung im Qualifying',
  technical: 'Technische Unregelmäßigkeit',
  leaving_track_advantage: 'Vorteil durch Verlassen der Strecke',
};

export const PENALTY_LABEL: Record<PenaltyType | 'nfa', string> = {
  nfa: 'Keine weiteren Maßnahmen',
  warning: 'Verwarnung',
  time5: '5-Sekunden-Strafe',
  time10: '10-Sekunden-Strafe',
  drive_through: 'Drive-Through',
  stop_go: 'Stop-and-Go (10 s)',
  time_post: 'Zeitstrafe',
  grid: 'Startplatzstrafe',
  dsq: 'Disqualifikation',
  exclusion: 'Ausschluss vom Rennen',
};

export const LEVEL_LABEL = ['Keine Strafe', 'Verwarnung', '5 s', '10 s', 'Drive-Through', 'Stop-and-Go', 'Startplatzstrafe', 'Disqualifikation'];

export function penaltyLevel(p: PenaltyType | 'nfa', seconds: number): number {
  switch (p) {
    case 'nfa': return 0;
    case 'warning': return 1;
    case 'time5': return 2;
    case 'time10': return 3;
    case 'drive_through': return 4;
    case 'stop_go': return 5;
    case 'time_post': return seconds <= 5 ? 2 : seconds <= 10 ? 3 : seconds <= 20 ? 4 : 5;
    case 'grid': return 6;
    case 'dsq':
    case 'exclusion': return 7;
  }
}

export function scoreDecision(inc: Incident, carId: string | null, p: PenaltyType | 'nfa', seconds: number): number {
  const lvl = penaltyLevel(p, seconds);
  const truth = inc.truthLevel;
  if (truth === 0) {
    if (lvl === 0) return 100;
    if (lvl === 1) return 70;
    return Math.max(0, 55 - (lvl - 2) * 18);
  }
  if (lvl === 0) return Math.max(0, 40 - truth * 8);
  if (carId !== inc.truthCulprit) return 0;
  // grid penalties only fit qualifying offences
  const a = lvl === 6 ? 3 : lvl;
  const b = truth === 6 ? 3 : truth;
  let s = 100 - Math.abs(a - b) * 22;
  if ((lvl === 6) !== (truth === 6)) s -= 15;
  return Math.max(0, Math.min(100, s));
}

const pick = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)];
export const num = (id: string) => driverById(id).number;
export const dname = (id: string) => {
  const d = driverById(id);
  return `#${d.number} ${d.name.split(' ').slice(-1)[0]}`;
};

interface BuildArgs {
  type: IncidentType;
  carIds: string[];
  culprit: string | null;
  level: number;
  where: string;
  meta?: Record<string, number | string | boolean>;
}

/** Builds title/description/evidence/hearing statements for a stewardable incident */
export function buildIncidentContent(a: BuildArgs): Pick<Incident, 'title' | 'description' | 'evidence' | 'hearings' | 'stewardable'> {
  const [A, B] = a.carIds;
  const nA = A ? dname(A) : '';
  const nB = B ? dname(B) : '';
  const ev: Evidence[] = [];
  const hearings: Record<string, string> = {};
  let title = INCIDENT_LABEL[a.type];
  let description = '';
  let stewardable = true;
  const guilty = a.culprit;
  const m = a.meta ?? {};

  switch (a.type) {
    case 'collision': {
      title = `Kollision ${nA} / ${nB}`;
      description = `Kontakt zwischen ${nA} (Angreifer) und ${nB} ${a.where}.`;
      const overlap = guilty === A ? 10 + Math.round(Math.random() * 25) : guilty === B ? 50 + Math.round(Math.random() * 35) : 35 + Math.round(Math.random() * 25);
      ev.push({ kind: 'marshal', text: `Streckenposten melden Kontakt ${a.where}. Beide Fahrzeuge setzen fort.` , hint: 0 });
      ev.push({ kind: 'gps', text: `Überlappung am Einlenkpunkt: ${overlap} % (Vorderachse ${nA} relativ zu ${nB}).`, hint: guilty === A ? 1 : guilty === B ? -1 : 0 });
      if (guilty === A) {
        ev.push({ kind: 'telemetry', text: `Bremspunkt ${nA}: ${Math.round(12 + Math.random() * 14)} m später als in den Vorrunden, Vorderrad blockiert 0,3 s vor dem Kontakt.`, hint: 1 });
        ev.push({ kind: 'video', text: `Onboard ${nB}: hält die Linie, keine Richtungsänderung in der Bremszone.`, hint: 1 });
      } else if (guilty === B) {
        ev.push({ kind: 'telemetry', text: `Lenkwinkel ${nB}: Richtungsänderung von ${(0.4 + Math.random() * 0.5).toFixed(1)} m in der Bremszone.`, hint: -1 });
        ev.push({ kind: 'video', text: `Frontkamera ${nA}: ${nB} zieht spät nach innen, ${nA} hat keine Ausweichmöglichkeit.`, hint: -1 });
      } else {
        ev.push({ kind: 'telemetry', text: `Bremspunkte beider Fahrzeuge im üblichen Bereich (±4 m).`, hint: 0 });
        ev.push({ kind: 'video', text: `Beide Fahrer lassen grundsätzlich Platz, leichter Kontakt am Scheitelpunkt.`, hint: 0 });
      }
      hearings[A] = guilty === A
        ? pick(['Ich war innen klar neben ihm, er hätte Platz lassen müssen.', 'Ich habe mich verbremst, das gebe ich zu – aber er hat auch früh eingelenkt.'])
        : pick(['Ich war schon halb neben ihm, dann zog er rüber. Ich hatte keine Chance.', 'Ganz normales Überholmanöver, ich war klar vorne.']);
      hearings[B] = guilty === B
        ? pick(['Ich habe meine Linie gehalten, der andere kam aus dem Nichts.', 'Das ist Racing, ich durfte meine Position verteidigen.'])
        : pick(['Er hat mich einfach abgeschossen, er kam viel zu spät.', 'Ich hatte die Kurve, er war nie richtig neben mir.']);
      break;
    }
    case 'multi_crash': {
      const names = a.carIds.map(dname).join(', ');
      title = `Massenunfall (${a.carIds.length} Fahrzeuge)`;
      description = `Unfall mit ${names} ${a.where}.`;
      ev.push({ kind: 'marshal', text: `Mehrere Fahrzeuge involviert, Trümmerteile auf der Strecke.`, hint: 0 });
      if (guilty) {
        ev.push({ kind: 'telemetry', text: `${dname(guilty)} bremst ${Math.round(15 + Math.random() * 20)} m später als Fahrzeuge in vergleichbarer Position.`, hint: 1 });
        ev.push({ kind: 'video', text: `Heli-Kamera: ${dname(guilty)} löst die Kettenreaktion durch ein überambitioniertes Manöver aus.`, hint: 1 });
      } else {
        ev.push({ kind: 'video', text: `Ziehharmonika-Effekt im Feld, kein eindeutiger Auslöser erkennbar.`, hint: 0 });
        ev.push({ kind: 'telemetry', text: `Alle Fahrzeuge mit ähnlichen Bremspunkten, Sicht durch Gischt/Feldverdichtung eingeschränkt.`, hint: 0 });
      }
      for (const id of a.carIds) hearings[id] = id === guilty ? 'Ich hatte keine Chance zu bremsen, die vor mir standen plötzlich.' : pick(['Ich wurde von hinten getroffen.', 'Da war nichts mehr zu machen.', 'Ich habe nichts gesehen.']);
      break;
    }
    case 'track_limits': {
      title = `Track Limits ${nA} (${m.count}. Verstoß)`;
      description = `${nA} hat zum ${m.count}. Mal die Streckenbegrenzung überschritten, zuletzt ${a.where}.`;
      ev.push({ kind: 'gps', text: `Alle vier Räder jenseits der weißen Linie bei ${m.count} Gelegenheiten (Lap-Trigger-Loops).`, hint: 1 });
      ev.push({ kind: 'marshal', text: `Schwarz-weiße Flagge ${m.bw ? 'wurde gezeigt' : 'wurde NICHT gezeigt'}.`, hint: m.bw ? 1 : 0 });
      hearings[A] = pick(['Die Reifen sind am Ende, ich bin einfach rausgerutscht.', 'Der Wind hat mich nach außen gedrückt.']);
      break;
    }
    case 'leaving_track_advantage': {
      title = `Überholen neben der Strecke ${nA}`;
      description = `${nA} überholt ${nB} ${a.where} und verlässt dabei die Strecke.`;
      ev.push({ kind: 'gps', text: `Alle vier Räder von ${nA} außerhalb der Strecke beim Positionswechsel.`, hint: guilty ? 1 : 0 });
      ev.push({ kind: 'video', text: guilty ? `${nA} gibt die Position nicht zurück.` : `${nA} wurde von ${nB} von der Strecke gedrängt.`, hint: guilty ? 1 : -1 });
      hearings[A] = guilty ? 'Ich war schon vorbei, das war legitim.' : 'Er hat mir keinen Platz gelassen, ich musste ausweichen.';
      if (B) hearings[B] = 'Er hat sich einen Vorteil verschafft, so einfach ist das.';
      break;
    }
    case 'dangerous_driving': {
      title = `Gefährliches Manöver ${nA}`;
      description = `${nA} drängt ${nB} ${a.where} von der Strecke / Richtungswechsel in der Bremszone.`;
      ev.push({ kind: 'telemetry', text: guilty ? `${nA}: zweiter Richtungswechsel bei ${Math.round(250 + Math.random() * 60)} km/h in der Bremszone.` : `${nA}: einmaliger Spurwechsel vor der Bremszone – erlaubt.`, hint: guilty ? 1 : -1 });
      ev.push({ kind: 'video', text: guilty ? `${nB} muss abrupt ausweichen, zwei Räder im Gras.` : `${nB} hätte Platz zum Ausweichen gehabt.`, hint: guilty ? 1 : -1 });
      hearings[A] = 'Ich habe nur meine Position verteidigt, einmal die Spur gewechselt.';
      if (B) hearings[B] = 'Das war extrem gefährlich, er hat mich ins Gras geschoben.';
      break;
    }
    case 'yellow_overtake': {
      title = `Überholen unter Gelb ${nA}`;
      description = `${nA} überholt ${nB} in einem Gelb-Bereich ${a.where}.`;
      ev.push({ kind: 'marshal', text: `Gelbe Flagge war im Sektor aktiv (Marshal-Panel bestätigt).`, hint: 1 });
      ev.push({ kind: 'telemetry', text: guilty ? `${nB} fährt normales Tempo, ${nA} lupft nur um ${Math.round(Math.random() * 5)} km/h.` : `${nB} rollt mit technischem Defekt (${Math.round(80 + Math.random() * 40)} km/h) – Überholen eines langsamen Fahrzeugs zulässig.`, hint: guilty ? 1 : -1 });
      hearings[A] = guilty ? 'Ich habe die Flagge zu spät gesehen.' : 'Er war plötzlich extrem langsam, ich musste vorbei.';
      if (B) hearings[B] = 'Er hat unter Gelb überholt, das ist klar.';
      break;
    }
    case 'sc_infringement': {
      title = `Delta-Zeit unterschritten ${nA}`;
      description = `${nA} unterschreitet die vorgeschriebene ${m.mode === 'sc' ? 'Safety-Car' : 'VSC'}-Delta ${a.where}.`;
      ev.push({ kind: 'telemetry', text: `Delta-Zeit: ${guilty ? '-' : '+'}${(0.2 + Math.random() * 1.2).toFixed(2)} s in ${m.count ?? 1} Mini-Sektor(en).`, hint: guilty ? 1 : -1 });
      if (a.level <= 1) ev.push({ kind: 'telemetry', text: `Nur ein einzelner Mini-Sektor betroffen, Gesamt-Delta eingehalten.`, hint: 0 });
      hearings[A] = 'Das Delta war auf meinem Display grün, vielleicht ein Sensorfehler.';
      break;
    }
    case 'blue_ignored': {
      title = `Blaue Flaggen ignoriert ${nA}`;
      description = `${nA} lässt ${nB} trotz blauer Flaggen über ${m.count ?? 3} Mini-Sektoren nicht vorbei.`;
      ev.push({ kind: 'marshal', text: `Blaue Flaggen an ${m.count ?? 3} Posten gezeigt.`, hint: 1 });
      ev.push({ kind: 'telemetry', text: `Zeitverlust ${nB}: ${(0.8 + Math.random() * 2).toFixed(1)} s.`, hint: 1 });
      hearings[A] = 'Ich habe ihn nicht im Spiegel gesehen, ich habe dann Platz gemacht.';
      if (B) hearings[B] = 'Er hat mich eine halbe Runde aufgehalten.';
      break;
    }
    case 'unsafe_release': {
      title = `Unsafe Release ${nA}`;
      description = `${nA} wird beim Boxenstopp vor ${nB} in die Fast Lane entlassen.`;
      ev.push({ kind: 'video', text: guilty ? `${nB} muss bremsen, um eine Kollision zu verhindern.` : `${nB} hat ausreichend Abstand (> 1,5 Fahrzeuglängen).`, hint: guilty ? 1 : -1 });
      ev.push({ kind: 'team', text: `Freigabe-Ampel der Crew zeigte grün nach ${(2 + Math.random()).toFixed(1)} s.`, hint: 0 });
      hearings[A] = 'Das System hat uns freigegeben, wir haben nichts falsch gemacht.';
      if (B) hearings[B] = 'Ich musste in der Boxengasse voll in die Eisen.';
      break;
    }
    case 'pit_speeding': {
      title = `Speeding Boxengasse ${nA}`;
      description = `${nA} mit ${m.speed} km/h gemessen (Limit ${m.limit} km/h).`;
      ev.push({ kind: 'telemetry', text: `Speed-Trap Boxengasse: ${m.speed} km/h (Toleranz 0,5 km/h).`, hint: 1 });
      ev.push({ kind: 'tech', text: `Pit-Limiter laut Teamdaten ${Math.random() < 0.5 ? 'zu spät aktiviert' : 'korrekt aktiviert, aber Kalibrierung abweichend'}.`, hint: 0 });
      hearings[A] = 'Der Limiter hat zu spät gegriffen.';
      stewardable = true;
      break;
    }
    case 'pit_entry': {
      title = `Boxeneinfahrtslinie überfahren ${nA}`;
      description = `${nA} überquert bei der Boxeneinfahrt die durchgezogene Linie.`;
      ev.push({ kind: 'video', text: guilty ? `Linke Räder vollständig über der Linie.` : `Rad berührt die Linie nur, nicht vollständig darüber.`, hint: guilty ? 1 : -1 });
      hearings[A] = 'Ich habe die Linie nicht überquert, nur berührt.';
      break;
    }
    case 'pit_overtake': {
      title = `Überholen in der Boxengasse ${nA}`;
      description = `${nA} überholt ${nB} in der Boxengasse.`;
      ev.push({ kind: 'video', text: guilty ? `Überholvorgang in der Fast Lane, ${nB} musste ausweichen.` : `${nB} stand noch in der Arbeitszone – kein Überholen im Sinne des Reglements.`, hint: guilty ? 1 : -1 });
      hearings[A] = 'Er stand quasi, ich bin nur vorbeigefahren.';
      break;
    }
    case 'pit_closed_entry': {
      title = `Einfahrt in geschlossene Boxengasse ${nA}`;
      description = `${nA} fährt bei geschlossener Boxengasse zum Stopp.`;
      ev.push({ kind: 'team', text: guilty ? `Kein Schaden gemeldet, regulärer Reifenwechsel.` : `Team meldet Reifenschaden – Notfall-Einfahrt (zulässig, nur Reparatur).`, hint: guilty ? 1 : -1 });
      hearings[A] = guilty ? 'Wir haben die Meldung zu spät erhalten.' : 'Wir hatten einen Plattfuß, es war ein Notfall.';
      break;
    }
    case 'unsafe_rejoin': {
      title = `Unsicheres Zurückkehren ${nA}`;
      description = `${nA} kehrt nach einem Ausritt ${a.where} unsicher auf die Strecke zurück.`;
      ev.push({ kind: 'video', text: guilty ? `${nB ?? 'Nachfolgendes Fahrzeug'} muss stark ausweichen.` : `Ausreichender Abstand zum nächsten Fahrzeug.`, hint: guilty ? 1 : -1 });
      hearings[A] = 'Ich habe in den Spiegel geschaut, da war niemand.';
      break;
    }
    case 'jump_start': {
      title = `Frühstart ${nA}`;
      description = `Transponder meldet Bewegung von ${nA} vor dem Erlöschen der Startampel.`;
      ev.push({ kind: 'telemetry', text: `Reaktionszeit: ${m.reaction} s (${Number(m.reaction) < 0 ? 'Bewegung vor Lichter aus' : 'innerhalb Toleranz'}).`, hint: guilty ? 1 : -1 });
      ev.push({ kind: 'video', text: guilty ? `Fahrzeug rollt ${Math.round(20 + Math.random() * 40)} cm vor dem Start.` : `Fahrzeug wackelt nur, keine Vorwärtsbewegung.`, hint: guilty ? 1 : -1 });
      hearings[A] = 'Die Kupplung hat leicht gegriffen, ich bin nicht losgefahren.';
      break;
    }
    case 'impeding': {
      title = `Behinderung ${nA}`;
      description = `${nA} behindert ${nB} auf dessen schneller Runde ${a.where}.`;
      ev.push({ kind: 'telemetry', text: `Zeitverlust ${nB} im Mini-Sektor: ${(0.2 + Math.random() * 0.8).toFixed(2)} s.`, hint: guilty ? 1 : 0 });
      ev.push({ kind: 'team', text: guilty ? `Team von ${nA} hat den Fahrer NICHT über das nahende Fahrzeug informiert.` : `Team hat gewarnt, ${nA} hat Platz gemacht soweit möglich.`, hint: guilty ? 1 : -1 });
      hearings[A] = guilty ? 'Ich wusste nicht, dass er auf einer schnellen Runde war.' : 'Ich bin sofort ausgewichen, mehr ging nicht.';
      if (B) hearings[B] = 'Er stand mitten auf der Ideallinie.';
      break;
    }
    case 'technical': {
      title = `Technische Kontrolle ${nA}`;
      description = `${m.what} – ${nA}.`;
      ev.push({ kind: 'tech', text: `Messung: ${m.value} (Grenzwert ${m.limit}).`, hint: guilty ? 1 : -1 });
      ev.push({ kind: 'tech', text: guilty ? `Zweitmessung bestätigt Abweichung.` : `Zweitmessung innerhalb der Toleranz.`, hint: guilty ? 1 : -1 });
      hearings[A] = 'Das Teil wurde im Rennen beschädigt, das ist kein Vorsatz.';
      break;
    }
    default: {
      stewardable = false;
      description = `${INCIDENT_LABEL[a.type]} ${nA} ${a.where}.`;
    }
  }
  return { title, description, evidence: ev, hearings, stewardable };
}

export const LOG_CAT_LABEL: Record<string, string> = {
  session: 'Session', flag: 'Flagge', safety: 'Neutralisierung', incident: 'Vorfall', stewards: 'Stewards',
  penalty: 'Strafe', pit: 'Boxengasse', weather: 'Wetter', radio: 'Funk', tech: 'Technik', result: 'Ergebnis',
};
