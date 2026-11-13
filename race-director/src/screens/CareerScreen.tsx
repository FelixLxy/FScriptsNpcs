import { useState } from 'react';
import { Award, Briefcase, Flag, Play, Trash2, TrendingDown, TrendingUp, Info, CalendarDays } from 'lucide-react';
import { ScreenShell } from '../components/Shell';
import { game, useGame, trackName } from '../store/game';
import { Panel, useConfirm, Empty } from '../components/ui';
import { RANKS } from '../store/career';
import { StandingsTable, TeamStandings } from './ChampionshipScreen';
import { driverById } from '../data/teams';
import { grade } from '../sim/scoring';

export default function CareerScreen() {
  const g = useGame();
  const { ask, node } = useConfirm();
  const [name, setName] = useState(g.settings.directorName);
  const c = g.career;
  if (!c) {
    return (
      <ScreenShell title="Karriere">
        <div className="max-w-2xl mx-auto panel p-6 space-y-4">
          <div className="flex items-center gap-3"><Briefcase className="text-rc-red" size={28} /><h2 className="text-2xl font-black">Neue Karriere als Rennleiter</h2></div>
          <p className="text-rc-muted">Sie beginnen als <b className="text-white">Junior Race Director</b> in einer Nachwuchsserie. Gute Entscheidungen bringen Reputation und Beförderungen – Fehlentscheidungen führen zu Verwarnungen, Degradierung oder Entlassung.</p>
          <div className="grid gap-2">
            {RANKS.map((r, i) => (
              <div key={r.name} className="flex items-center gap-3 panel px-3 py-2 text-sm">
                <span className="mono w-6 text-rc-muted">{i + 1}</span>
                <span className="font-bold flex-1">{r.name}</span>
                <span className="text-rc-muted">{r.series}</span>
                <span className="mono text-xs text-rc-muted w-20 text-right">ab {r.minRep} Rep.</span>
              </div>
            ))}
          </div>
          <label className="block text-sm">Ihr Name
            <input className="input w-full mt-1" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <button className="btn btn-primary w-full py-2.5" disabled={!name.trim()} onClick={() => { g.updateSettings({ directorName: name.trim() }); g.newCareer(name.trim()); }}>Karriere starten</button>
        </div>
      </ScreenShell>
    );
  }
  const rank = RANKS[c.rank];
  const next = RANKS[c.rank + 1];
  const ch = c.champ;
  const pct = next ? Math.min(100, ((c.reputation - rank.minRep) / (next.minRep - rank.minRep)) * 100) : 100;
  const start = () => {
    if (g.savedWeekend && g.savedWeekend.mode !== 'career') ask('Ein anderes gespeichertes Wochenende wird überschrieben. Fortfahren?', () => g.startCareer());
    else if (g.savedWeekend && g.savedWeekend.mode === 'career') g.continueWeekend();
    else g.startCareer();
  };
  return (
    <ScreenShell title="Karriere" right={
      <>
        <button className="btn btn-sm" onClick={() => ask('Karriere unwiderruflich löschen?', () => g.deleteCareer())}><Trash2 size={13} />Löschen</button>
        {!c.fired && <button className="btn btn-primary" onClick={start}><Play size={14} />{g.savedWeekend?.mode === 'career' ? 'Wochenende fortsetzen' : ch.finished ? 'Nächste Saison starten' : `Runde ${ch.round + 1} starten`}</button>}
      </>
    }>
      <div className="grid lg:grid-cols-[1fr_1.2fr] gap-4">
        <div className="space-y-4">
          <Panel title="Profil">
            <div className="p-4">
              <div className="text-sm text-rc-muted">{c.name}</div>
              <div className="text-3xl font-black flex items-center gap-2"><Award className="text-yellow-300" />{rank.name}</div>
              <div className="text-sm text-rc-muted mt-1">{rank.description}</div>
              <div className="mt-4 flex justify-between text-xs"><span>Reputation <b className="mono">{c.reputation}</b></span><span className="text-rc-muted">{next ? `Nächster Rang: ${next.name} (${next.minRep})` : 'Höchster Rang erreicht'}</span></div>
              <div className="h-2.5 bg-[#0d0f13] rounded overflow-hidden mt-1"><div className="h-full bg-gradient-to-r from-rc-red to-orange-400" style={{ width: `${pct}%` }} /></div>
              <div className="grid grid-cols-3 gap-2 mt-4 text-center">
                <div className="panel p-2"><div className="text-[10px] uppercase text-rc-muted">Verwarnungen</div><div className={`mono text-xl font-bold ${c.strikes >= 2 ? 'text-red-400' : ''}`}>{c.strikes}/3</div></div>
                <div className="panel p-2"><div className="text-[10px] uppercase text-rc-muted">Wochenenden</div><div className="mono text-xl font-bold">{c.totalWeekends}</div></div>
                <div className="panel p-2"><div className="text-[10px] uppercase text-rc-muted">Bestwert</div><div className="mono text-xl font-bold">{c.bestScore}</div></div>
              </div>
              <div className="text-xs text-rc-muted mt-3 flex gap-1"><Info size={13} className="shrink-0" />Erwartete Leistung auf diesem Rang: {rank.expected} Punkte. Unter {rank.expected - 15} Punkten gibt es eine Verwarnung, bei 3 Verwarnungen folgt die Degradierung bzw. Entlassung.</div>
              {c.fired && <div className="mt-3 rounded border border-[#7a1612] bg-[#2a0d0d] p-3 text-sm">Ihre Karriere wurde vom Verband beendet. <button className="btn btn-sm btn-red ml-2" onClick={() => g.deleteCareer()}>Neu beginnen</button></div>}
            </div>
          </Panel>
          <Panel title={<span className="flex items-center gap-2"><CalendarDays size={12} />Saison {c.season} · {ch.seriesName}</span>}>
            <div className="p-2 space-y-1">
              {ch.calendar.map((t, i) => {
                const r = ch.races.find((x) => x.round === i + 1);
                return (
                  <div key={i} className={`flex items-center gap-3 rounded px-2 py-1.5 text-sm ${i === ch.round && !ch.finished ? 'bg-[#1a1114] border border-rc-red' : 'border border-transparent'}`}>
                    <span className="mono w-6 text-rc-muted">R{i + 1}</span>
                    <Flag size={13} className={r ? 'text-green-400' : 'text-rc-muted'} />
                    <span className="flex-1">{trackName(t)}</span>
                    {r && <span className="text-xs text-rc-muted">{r.winnerId ? driverById(r.winnerId).short : '—'}</span>}
                    {r && r.score !== null && <span className="mono text-xs font-bold" style={{ color: grade(r.score).color }}>{r.score}</span>}
                    {r?.repDelta !== undefined && <span className={`mono text-xs ${r.repDelta >= 0 ? 'text-green-400' : 'text-red-400'}`}>{r.repDelta >= 0 ? '+' : ''}{r.repDelta}</span>}
                  </div>
                );
              })}
            </div>
          </Panel>
          <Panel title="Karriereverlauf">
            <div className="p-3 space-y-1 max-h-64 overflow-auto scroll-thin text-sm">
              {[...c.history].reverse().map((h, i) => (
                <div key={i} className="flex gap-2">
                  {h.kind === 'promo' ? <TrendingUp size={14} className="text-green-400 mt-0.5" /> : h.kind === 'demo' || h.kind === 'warn' ? <TrendingDown size={14} className="text-red-400 mt-0.5" /> : <Info size={14} className="text-rc-muted mt-0.5" />}
                  <span className="text-rc-muted mono text-xs w-20 shrink-0 mt-0.5">{new Date(h.date).toLocaleDateString('de-DE')}</span>
                  <span>{h.text}</span>
                </div>
              ))}
            </div>
          </Panel>
        </div>
        <div className="space-y-4">
          <Panel title="Fahrerwertung"><StandingsTable standings={ch.standings} /></Panel>
          <Panel title="Teamwertung"><TeamStandings standings={ch.teamStandings} /></Panel>
          {ch.races.length === 0 && <Empty>Noch keine Rennen in dieser Saison.</Empty>}
        </div>
      </div>
      {node}
    </ScreenShell>
  );
}
