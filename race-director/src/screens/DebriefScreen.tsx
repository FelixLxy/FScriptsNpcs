import { Award, ChevronRight, TrendingDown, TrendingUp, AlertTriangle } from 'lucide-react';
import { ScreenShell } from '../components/Shell';
import { game, useGame, trackName } from '../store/game';
import { Panel, ScoreBar, Empty } from '../components/ui';
import { SCORE_LABEL, grade } from '../sim/scoring';
import { SESSION_LABEL } from '../sim/session';
import { ResultTable } from '../rc/SessionResults';
import type { SessionType } from '../sim/types';

export default function DebriefScreen() {
  const g = useGame();
  const d = g.debrief;
  if (!d) return <ScreenShell title="Auswertung"><Empty>Keine Auswertung vorhanden.</Empty></ScreenShell>;
  const sc = d.race?.score ?? null;
  const gr = d.score !== null ? grade(d.score) : null;
  const career = d.career;
  return (
    <ScreenShell title="Auswertung Rennwochenende" right={
      <>
        {d.mode === 'career' && !career?.fired && <button className="btn btn-primary" onClick={() => g.setScreen('career')}>Zur Karriere<ChevronRight size={14} /></button>}
        {d.mode === 'championship' && <button className="btn btn-primary" onClick={() => g.setScreen('championship')}>Zur Meisterschaft<ChevronRight size={14} /></button>}
      </>
    }>
      <div className="grid lg:grid-cols-[380px_1fr] gap-4">
        <div className="space-y-4">
          <Panel title="Gesamtbewertung">
            <div className="p-5 text-center">
              <div className="text-sm text-rc-muted">{trackName(d.trackId)}</div>
              <div className="text-7xl font-black mono mt-2" style={{ color: gr?.color }}>{d.score ?? '—'}</div>
              <div className="uppercase tracking-[0.3em] font-bold" style={{ color: gr?.color }}>{gr?.label ?? 'nicht bewertet'}</div>
              <div className="grid grid-cols-3 gap-1 mt-4 text-xs">
                {(Object.entries(d.sessionScores) as [SessionType, number][]).map(([k, v]) => (
                  <div key={k} className="panel p-1.5"><div className="text-rc-muted">{SESSION_LABEL[k].replace('Freies Training', 'FT')}</div><div className="mono font-bold" style={{ color: grade(v).color }}>{v}</div></div>
                ))}
              </div>
            </div>
          </Panel>
          {career && (
            <Panel title="Karriere">
              <div className="p-4 space-y-2">
                <div className="flex items-center gap-2 text-lg font-bold">
                  {career.repDelta >= 0 ? <TrendingUp className="text-green-400" /> : <TrendingDown className="text-red-400" />}
                  Reputation {career.repDelta >= 0 ? '+' : ''}{career.repDelta} <span className="text-sm text-rc-muted font-normal">(gesamt {career.reputation})</span>
                </div>
                <div className="text-sm">Rang: <b>{career.rankName}</b></div>
                {career.messages.map((m, i) => (
                  <div key={i} className={`rounded border p-2 text-sm ${m.startsWith('BEFÖRDERUNG') ? 'border-[#0f6b39] bg-[#06301a]' : m.includes('Verwarnung') || m.includes('Degradierung') || m.includes('Vertrag') ? 'border-[#7a1612] bg-[#2a0d0d]' : 'border-rc-line'}`}>
                    {m.startsWith('BEFÖRDERUNG') && <Award size={14} className="inline mr-1 text-yellow-300" />}{m}
                  </div>
                ))}
                {career.fired && <button className="btn btn-red w-full" onClick={() => { g.deleteCareer(); g.setScreen('career'); }}>Neue Karriere beginnen</button>}
              </div>
            </Panel>
          )}
          {d.appeals.length > 0 && (
            <Panel title="Einsprüche der Teams">
              <ul className="p-3 space-y-1.5 text-sm">{d.appeals.map((a, i) => <li key={i} className="flex gap-2"><AlertTriangle size={14} className="text-orange-400 shrink-0 mt-0.5" />{a}</li>)}</ul>
            </Panel>
          )}
          {d.champRound !== undefined && <div className="text-sm text-rc-muted px-1">Meisterschaft: {d.champFinished ? 'Saison abgeschlossen.' : `nächste Runde ${d.champRound + 1}.`}</div>}
          <button className="btn w-full" onClick={() => game.setScreen('menu')}>Hauptmenü</button>
        </div>
        <div className="space-y-4">
          <Panel title="Bewertung Rennen">
            {sc ? (
              <div className="p-4 grid md:grid-cols-2 gap-4">
                <div className="space-y-2.5">{(Object.keys(SCORE_LABEL) as (keyof typeof SCORE_LABEL)[]).map((k) => <ScoreBar key={k} label={SCORE_LABEL[k]} value={sc[k]} />)}</div>
                <div>
                  <div className="text-xs uppercase tracking-widest text-rc-muted mb-2">Analyse</div>
                  <ul className="text-sm space-y-1 list-disc pl-4">{sc.notes.length ? sc.notes.map((n, i) => <li key={i}>{n}</li>) : <li>Keine Beanstandungen – souveräne Rennleitung.</li>}</ul>
                </div>
              </div>
            ) : <Empty>Das Rennen wurde nicht von Ihnen bewertet (Assistent).</Empty>}
          </Panel>
          {d.race && <Panel title="Offizielles Endergebnis"><div className="overflow-auto scroll-thin"><ResultTable res={d.race} race /></div></Panel>}
        </div>
      </div>
    </ScreenShell>
  );
}
