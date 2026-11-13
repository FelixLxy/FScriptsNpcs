import { useState } from 'react';
import { Play, Trash2, Trophy, Flag } from 'lucide-react';
import { ScreenShell } from '../components/Shell';
import { useGame, trackName } from '../store/game';
import { DriverTag, Empty, Panel, useConfirm } from '../components/ui';
import { DRIVERS, TEAMS, driverById } from '../data/teams';
import { grade } from '../sim/scoring';

export function StandingsTable({ standings }: { standings: Record<string, number> }) {
  const rows = DRIVERS.map((d) => ({ id: d.id, pts: standings[d.id] ?? 0 })).sort((a, b) => b.pts - a.pts);
  const lead = rows[0]?.pts ?? 0;
  return (
    <table className="tbl w-full text-sm">
      <thead><tr><th>Pos</th><th>Fahrer</th><th className="text-right">Punkte</th><th className="text-right">Rückstand</th></tr></thead>
      <tbody>{rows.map((r, i) => (
        <tr key={r.id}><td className="mono font-bold">{i + 1}</td><td><DriverTag id={r.id} /></td><td className="mono text-right font-bold">{r.pts}</td><td className="mono text-right text-rc-muted">{i === 0 ? '' : `−${lead - r.pts}`}</td></tr>
      ))}</tbody>
    </table>
  );
}

export function TeamStandings({ standings }: { standings: Record<string, number> }) {
  const rows = TEAMS.map((t) => ({ t, pts: standings[t.id] ?? 0 })).sort((a, b) => b.pts - a.pts);
  const max = Math.max(1, rows[0]?.pts ?? 1);
  return (
    <div className="p-3 space-y-1.5">
      {rows.map((r, i) => (
        <div key={r.t.id} className="flex items-center gap-2 text-sm">
          <span className="mono w-5 text-rc-muted">{i + 1}</span>
          <span className="w-40 truncate font-semibold" style={{ color: r.t.color }}>{r.t.name}</span>
          <div className="flex-1 h-2 bg-[#0d0f13] rounded overflow-hidden"><div className="h-full" style={{ width: `${(r.pts / max) * 100}%`, background: r.t.color }} /></div>
          <span className="mono w-10 text-right font-bold">{r.pts}</span>
        </div>
      ))}
    </div>
  );
}

export default function ChampionshipScreen() {
  const g = useGame();
  const { ask, node } = useConfirm();
  const ch = g.champ;
  const [name, setName] = useState('Meine Meisterschaft');
  const [races, setRaces] = useState(5);
  const [ir, setIr] = useState(1);
  const [diff, setDiff] = useState(0.5);
  const [dist, setDist] = useState(0.25);
  const career = g.career;
  if (!ch) {
    return (
      <ScreenShell title="Meisterschaft">
        <div className="grid lg:grid-cols-2 gap-4">
          <Panel title="Neue freie Meisterschaft">
            <div className="p-4 space-y-4">
              <label className="block text-sm">Name<input className="input w-full mt-1" value={name} onChange={(e) => setName(e.target.value)} /></label>
              <label className="block text-sm"><span className="flex justify-between"><span>Anzahl Rennen</span><span className="mono">{races}</span></span><input type="range" min={2} max={12} value={races} onChange={(e) => setRaces(+e.target.value)} className="w-full" /></label>
              <label className="block text-sm"><span className="flex justify-between"><span>Renndistanz</span><span className="mono">{Math.round(dist * 100)} %</span></span><input type="range" min={0.1} max={1} step={0.05} value={dist} onChange={(e) => setDist(+e.target.value)} className="w-full" /></label>
              <label className="block text-sm"><span className="flex justify-between"><span>Vorfallhäufigkeit</span><span className="mono">×{ir.toFixed(1)}</span></span><input type="range" min={0.3} max={2.5} step={0.1} value={ir} onChange={(e) => setIr(+e.target.value)} className="w-full" /></label>
              <label className="block text-sm"><span className="flex justify-between"><span>Schwierigkeit</span><span className="mono">{Math.round(diff * 100)} %</span></span><input type="range" min={0} max={1} step={0.05} value={diff} onChange={(e) => setDiff(+e.target.value)} className="w-full" /></label>
              <button className="btn btn-primary w-full" disabled={!name.trim()} onClick={() => g.newChampionship(name.trim(), races, ir, diff, dist)}><Trophy size={14} />Meisterschaft anlegen</button>
            </div>
          </Panel>
          <Panel title="Karriere-Meisterschaft">
            {career ? (
              <div>
                <div className="p-3 text-sm text-rc-muted">{career.champ.seriesName} · Saison {career.season} · {career.champ.races.length}/{career.champ.calendar.length} Rennen</div>
                <StandingsTable standings={career.champ.standings} />
              </div>
            ) : <Empty>Keine aktive Karriere.</Empty>}
          </Panel>
        </div>
      </ScreenShell>
    );
  }
  const start = () => {
    if (g.savedWeekend?.mode === 'championship') g.continueWeekend();
    else if (g.savedWeekend) ask('Ein anderes gespeichertes Wochenende wird überschrieben. Fortfahren?', () => g.startChampionshipRound());
    else g.startChampionshipRound();
  };
  const champion = ch.finished ? Object.entries(ch.standings).sort((a, b) => b[1] - a[1])[0] : null;
  return (
    <ScreenShell title={`Meisterschaft · ${ch.name}`} right={
      <>
        <button className="btn btn-sm" onClick={() => ask('Meisterschaft löschen?', () => g.deleteChampionship())}><Trash2 size={13} />Löschen</button>
        {!ch.finished && <button className="btn btn-primary" onClick={start}><Play size={14} />{g.savedWeekend?.mode === 'championship' ? 'Wochenende fortsetzen' : `Runde ${ch.round + 1} starten`}</button>}
      </>
    }>
      {champion && (
        <div className="panel p-4 mb-4 flex items-center gap-4 border-[#7d6a00] bg-[#1d1900]">
          <Trophy className="text-yellow-300" size={36} />
          <div><div className="text-xs uppercase tracking-widest text-yellow-200">Meister</div><div className="text-2xl font-black">{driverById(champion[0]).name} · {champion[1]} Punkte</div></div>
          <button className="btn ml-auto" onClick={() => g.deleteChampionship()}>Neue Meisterschaft</button>
        </div>
      )}
      <div className="grid lg:grid-cols-[1fr_1fr] gap-4">
        <div className="space-y-4">
          <Panel title="Kalender">
            <div className="p-2 space-y-1">
              {ch.calendar.map((t, i) => {
                const r = ch.races.find((x) => x.round === i + 1);
                return (
                  <div key={i} className={`flex items-center gap-3 rounded px-2 py-1.5 text-sm ${i === ch.round && !ch.finished ? 'bg-[#1a1114] border border-rc-red' : 'border border-transparent'}`}>
                    <span className="mono w-6 text-rc-muted">R{i + 1}</span><Flag size={13} className={r ? 'text-green-400' : 'text-rc-muted'} />
                    <span className="flex-1">{trackName(t)}</span>
                    {r && <span className="text-xs">{r.podium.map((p) => driverById(p).short).join(' · ')}</span>}
                    {r && r.score !== null && <span className="mono text-xs font-bold" style={{ color: grade(r.score).color }}>{r.score}</span>}
                  </div>
                );
              })}
            </div>
          </Panel>
          <Panel title="Teamwertung"><TeamStandings standings={ch.teamStandings} /></Panel>
        </div>
        <Panel title="Fahrerwertung"><StandingsTable standings={ch.standings} /></Panel>
      </div>
      {node}
    </ScreenShell>
  );
}
