import { ScreenShell } from '../components/Shell';
import { useGame, trackName } from '../store/game';
import { Empty, Panel, ScoreBar, Stat } from '../components/ui';
import { PENALTY_LABEL } from '../sim/incidents';
import { grade, SCORE_LABEL } from '../sim/scoring';
import { RANKS } from '../store/career';
import type { PenaltyType } from '../sim/types';

export default function StatsScreen() {
  const g = useGame();
  const s = g.stats;
  const avg = s.scoreCount ? Math.round(s.scoreSum / s.scoreCount) : null;
  const pen = Object.entries(s.penalties) as [PenaltyType, number][];
  const penTotal = pen.reduce((a, [, n]) => a + n, 0);
  const maxPen = Math.max(1, ...pen.map(([, n]) => n));
  const scores = [...s.lastScores].reverse();
  const W = 600, H = 140;
  return (
    <ScreenShell title="Statistiken">
      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-6 gap-3">
        <Stat label="Wochenenden" value={s.weekends} />
        <Stat label="Rennen" value={s.races} />
        <Stat label="Sessions geleitet" value={s.sessions} />
        <Stat label="Ø Bewertung" value={avg ?? '—'} sub={avg !== null ? grade(avg).label : ''} />
        <Stat label="Beste Bewertung" value={s.bestScore || '—'} />
        <Stat label="Vorfälle" value={s.incidents} />
        <Stat label="Untersuchungen" value={s.investigations} />
        <Stat label="Strafen" value={penTotal} />
        <Stat label="Safety Car" value={s.sc} />
        <Stat label="VSC / FCY" value={s.vsc} />
        <Stat label="Rote Flaggen" value={s.red} />
        <Stat label="Ø Reaktionszeit" value={s.reactionCount ? `${(s.reactionSum / s.reactionCount).toFixed(1)} s` : '—'} sub={`${s.hazards} Gefahrenstellen · ${s.secondary} Folgeunfälle`} />
      </div>
      <div className="grid lg:grid-cols-2 gap-4 mt-4">
        <Panel title="Bewertungsverlauf (letzte 30 Wochenenden)">
          {scores.length < 1 ? <Empty>Noch keine Daten.</Empty> : (
            <div className="p-3">
              <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-40 bg-[#08090b] rounded">
                {[50, 70, 90].map((v) => <g key={v}><line x1={0} x2={W} y1={H - (v / 100) * H} y2={H - (v / 100) * H} stroke="#1f232b" /><text x={4} y={H - (v / 100) * H - 2} fontSize={9} fill="#5b6270">{v}</text></g>)}
                <polyline fill="none" stroke="#e10600" strokeWidth={2} points={scores.map((p, i) => `${scores.length === 1 ? W / 2 : (i / (scores.length - 1)) * (W - 20) + 10},${H - (p.score / 100) * H}`).join(' ')} />
                {scores.map((p, i) => <circle key={i} cx={scores.length === 1 ? W / 2 : (i / (scores.length - 1)) * (W - 20) + 10} cy={H - (p.score / 100) * H} r={3.5} fill={grade(p.score).color}><title>{trackName(p.trackId)}: {p.score}</title></circle>)}
              </svg>
            </div>
          )}
        </Panel>
        <Panel title="Durchschnitt je Kategorie">
          {s.categoryCount === 0 ? <Empty>Noch keine bewerteten Sessions.</Empty> : (
            <div className="p-4 space-y-2.5">
              {(Object.keys(SCORE_LABEL) as (keyof typeof SCORE_LABEL)[]).map((k) => <ScoreBar key={k} label={SCORE_LABEL[k]} value={Math.round((s.categorySums[k] ?? 0) / s.categoryCount)} />)}
            </div>
          )}
        </Panel>
        <Panel title="Ausgesprochene Strafen">
          {pen.length === 0 ? <Empty>Noch keine Strafen.</Empty> : (
            <div className="p-4 space-y-2">
              {pen.sort((a, b) => b[1] - a[1]).map(([k, n]) => (
                <div key={k} className="flex items-center gap-2 text-sm">
                  <span className="w-44">{PENALTY_LABEL[k]}</span>
                  <div className="flex-1 h-2 bg-[#0d0f13] rounded overflow-hidden"><div className="h-full bg-rc-red" style={{ width: `${(n / maxPen) * 100}%` }} /></div>
                  <span className="mono w-8 text-right">{n}</span>
                </div>
              ))}
            </div>
          )}
        </Panel>
        <Panel title="Entscheidungen & Karriere">
          <div className="p-4 space-y-2 text-sm">
            <div className="flex justify-between"><span className="text-rc-muted">Stewards-Entscheidungen</span><span className="mono">{s.decisionCount}</span></div>
            <div className="flex justify-between"><span className="text-rc-muted">Ø Entscheidungsqualität</span><span className="mono">{s.decisionCount ? Math.round(s.decisionSum / s.decisionCount) + ' %' : '—'}</span></div>
            <div className="flex justify-between"><span className="text-rc-muted">Karriere</span><span>{g.career ? `${RANKS[g.career.rank].name} (Rep. ${g.career.reputation})` : '—'}</span></div>
            <div className="flex justify-between"><span className="text-rc-muted">Höchster Rang</span><span>{g.career ? RANKS[g.career.peakRank].name : '—'}</span></div>
            <div className="flex justify-between"><span className="text-rc-muted">Archivierte Rennen</span><span className="mono">{g.archive.length}</span></div>
          </div>
        </Panel>
      </div>
    </ScreenShell>
  );
}
