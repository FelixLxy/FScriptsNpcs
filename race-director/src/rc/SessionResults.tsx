import { ChevronRight, Flag, Trophy } from 'lucide-react';
import type { SessionResult } from '../sim/types';
import { SESSION_LABEL } from '../sim/session';
import { DriverTag, ScoreBar, TyreBadge } from '../components/ui';
import { fmtLap } from '../sim/results';
import { game, useGame } from '../store/game';
import { SCORE_LABEL, grade } from '../sim/scoring';
import { driverById } from '../data/teams';

export function ResultTable({ res, race }: { res: SessionResult; race: boolean }) {
  return (
    <table className="tbl w-full text-sm">
      <thead><tr><th>Pos</th><th>Fahrer</th><th className="text-right">Rd.</th><th className="text-right">Beste</th><th className="text-right">{race ? 'Zeit/Abstand' : 'Abstand'}</th>{race && <th>Reifen</th>}{race && <th className="text-right">Pkt.</th>}<th>Status</th><th>Strafen</th></tr></thead>
      <tbody>
        {res.rows.map((r) => (
          <tr key={r.carId}>
            <td className="mono font-bold">{r.gap === 'DNF' || r.gap === 'DSQ' ? r.gap : r.position}</td>
            <td><DriverTag id={r.carId} /></td>
            <td className="mono text-right">{r.laps}</td>
            <td className={`mono text-right ${res.fastestLap?.carId === r.carId ? 'text-[#c77dff] font-bold' : ''}`}>{fmtLap(r.bestLap)}</td>
            <td className="mono text-right">{r.gap}</td>
            {race && <td><span className="flex gap-0.5">{(r.compoundHistory ?? []).map((c, i) => <TyreBadge key={i} c={c} />)}</span></td>}
            {race && <td className="mono text-right font-bold">{r.points || ''}</td>}
            <td className="text-xs text-rc-muted">{r.status}</td>
            <td className="text-xs text-yellow-300">{r.penalties.join(', ')}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function SessionResultsOverlay() {
  const g = useGame();
  const res = g.pendingResult;
  const sim = g.sim;
  if (!res || !sim) return null;
  const race = res.type === 'RACE';
  const next = g.hasNextSession() ? sim.w.settings.sessions[sim.w.sessionIdx + 1] : null;
  const sc = res.score;
  const cut = res.type === 'Q1' ? 15 : res.type === 'Q2' ? 10 : 0;
  return (
    <div className="fixed inset-0 z-40 bg-black/75 flex items-center justify-center p-4">
      <div className="panel w-full max-w-6xl max-h-[94vh] flex flex-col shadow-2xl animate-slidein">
        <div className="panel-h !py-3">
          <span className="flex items-center gap-2 text-white text-sm"><Flag size={14} className="text-rc-red" />Ergebnis · {SESSION_LABEL[res.type]}{res.assisted && <span className="chip bg-[#20232b] text-gray-300">Assistent</span>}</span>
          {race && res.rows[0] && <span className="flex items-center gap-2 text-yellow-300"><Trophy size={14} />Sieger: {driverById(res.rows[0].carId).name}</span>}
        </div>
        <div className="grid lg:grid-cols-[1fr_320px] gap-4 p-4 overflow-auto scroll-thin">
          <div className="overflow-auto scroll-thin">
            <ResultTable res={res} race={race} />
            {cut > 0 && <div className="text-xs text-rc-muted mt-2">Plätze {cut + 1}–{res.rows.length} sind ausgeschieden.</div>}
            {res.fastestLap && <div className="text-xs mt-2">Schnellste Runde: <span className="text-[#c77dff] font-bold">{fmtLap(res.fastestLap.time)}</span> – {driverById(res.fastestLap.carId).name}</div>}
          </div>
          <div className="space-y-3">
            {sc ? (
              <div className="panel p-3 space-y-2">
                <div className="flex items-end justify-between">
                  <div className="text-[10px] uppercase tracking-widest text-rc-muted">Bewertung Rennleitung</div>
                  <div className="text-right"><div className="text-3xl font-black mono" style={{ color: grade(sc.overall).color }}>{sc.overall}</div><div className="text-[10px] uppercase" style={{ color: grade(sc.overall).color }}>{grade(sc.overall).label}</div></div>
                </div>
                {(Object.keys(SCORE_LABEL) as (keyof typeof SCORE_LABEL)[]).map((k) => <ScoreBar key={k} label={SCORE_LABEL[k]} value={sc[k]} />)}
                {sc.notes.length > 0 && <ul className="text-[11px] text-rc-muted list-disc pl-4 space-y-0.5">{sc.notes.slice(0, 6).map((n, i) => <li key={i}>{n}</li>)}</ul>}
              </div>
            ) : <div className="panel p-3 text-sm text-rc-muted">Diese Session wurde vom Assistenten geleitet und fließt nicht in die Bewertung ein.</div>}
            {next ? (
              <button className="btn btn-primary w-full py-3" onClick={() => g.goNextSession()}>Weiter: {SESSION_LABEL[next]}<ChevronRight size={16} /></button>
            ) : (
              <button className="btn btn-primary w-full py-3" onClick={() => game.finishWeekend()}>Wochenende abschließen & Auswertung<ChevronRight size={16} /></button>
            )}
            <button className="btn w-full" onClick={() => game.exitToMenu()}>Speichern & Hauptmenü</button>
          </div>
        </div>
      </div>
    </div>
  );
}
