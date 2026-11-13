import { Archive, BarChart3, Briefcase, Flag, Play, Settings, SlidersHorizontal, Trophy, PlayCircle, Trash2 } from 'lucide-react';
import { game, useGame, trackName } from '../store/game';
import { Logo } from '../components/Shell';
import { RANKS } from '../store/career';
import { SESSION_LABEL } from '../sim/session';
import { FlagIcon, useConfirm } from '../components/ui';
import { driverById } from '../data/teams';
import { grade } from '../sim/scoring';

export default function MainMenu() {
  const g = useGame();
  const { ask, node } = useConfirm();
  const saved = g.savedWeekend;
  const career = g.career;
  const items = [
    { icon: Play, label: 'Neues Rennwochenende', desc: 'Sofort loslegen: zufällige Strecke, Standard-Einstellungen.', onClick: () => (saved ? ask('Ein gespeichertes Wochenende wird überschrieben. Fortfahren?', () => g.startQuick()) : g.startQuick()) },
    { icon: Briefcase, label: 'Karriere', desc: career ? `${RANKS[career.rank].name} · Saison ${career.season}` : 'Vom Junior zum International Race Director.', onClick: () => g.setScreen('career') },
    { icon: SlidersHorizontal, label: 'Freies Rennwochenende', desc: 'Strecke, Wetter, Distanz und Sessions frei wählen.', onClick: () => g.setScreen('setup') },
    { icon: Trophy, label: 'Meisterschaft', desc: g.champ ? `${g.champ.name} · Runde ${Math.min(g.champ.round + 1, g.champ.calendar.length)}/${g.champ.calendar.length}` : 'Eigene Meisterschaft über mehrere Rennen.', onClick: () => g.setScreen('championship') },
    { icon: Archive, label: 'Rennarchiv', desc: `${g.archive.length} archivierte Rennwochenenden.`, onClick: () => g.setScreen('archive') },
    { icon: BarChart3, label: 'Statistiken', desc: `${g.stats.weekends} Wochenenden geleitet.`, onClick: () => g.setScreen('stats') },
    { icon: Settings, label: 'Einstellungen', desc: 'Simulation, Komfort, Spielstände.', onClick: () => g.setScreen('settings') },
  ];
  const last = g.archive[0];
  return (
    <div className="min-h-full carbon relative overflow-hidden">
      <div className="absolute inset-0 pointer-events-none" style={{ background: 'radial-gradient(1200px 500px at 85% -10%, rgba(225,6,0,.18), transparent 60%), radial-gradient(800px 400px at -10% 110%, rgba(255,212,0,.06), transparent 60%)' }} />
      <div className="absolute top-0 inset-x-0 h-1 stripe-red" />
      <div className="relative max-w-7xl mx-auto px-6 py-10 grid lg:grid-cols-[1.1fr_1fr] gap-10">
        <div>
          <Logo />
          <p className="mt-6 max-w-lg text-rc-muted">
            Übernehmen Sie die Rennleitung einer professionellen Motorsport-Meisterschaft. Flaggen, Safety Car, Stewards,
            Boxengasse und Wetter – jede Entscheidung hat Konsequenzen.
          </p>
          {saved && saved.session && (
            <div className="mt-6 panel p-4 border-l-4 border-l-rc-red flex items-center gap-4">
              <PlayCircle className="text-rc-red shrink-0" size={34} />
              <div className="min-w-0 flex-1">
                <div className="text-[10px] uppercase tracking-widest text-rc-muted">Gespeichertes Wochenende</div>
                <div className="font-bold truncate">{trackName(saved.settings.trackId)} · {SESSION_LABEL[saved.session.type]}</div>
                <div className="text-xs text-rc-muted">{saved.mode === 'career' ? 'Karriere' : saved.mode === 'championship' ? 'Meisterschaft' : 'Einzelwochenende'}</div>
              </div>
              <button className="btn btn-primary" onClick={() => g.continueWeekend()}>Fortsetzen</button>
              <button className="btn btn-sm" title="Verwerfen" onClick={() => ask('Gespeichertes Wochenende verwerfen?', () => g.abandonWeekend())}><Trash2 size={14} /></button>
            </div>
          )}
          <nav className="mt-6 grid gap-2">
            {items.map((it) => (
              <button key={it.label} onClick={it.onClick}
                className="group text-left flex items-center gap-4 panel px-4 py-3 hover:border-rc-red hover:bg-[#16191f] transition-all">
                <span className="w-10 h-10 rounded bg-[#1b1e25] group-hover:bg-rc-red flex items-center justify-center transition-colors"><it.icon size={20} /></span>
                <span className="flex-1 min-w-0">
                  <span className="block font-bold uppercase tracking-wider">{it.label}</span>
                  <span className="block text-xs text-rc-muted truncate">{it.desc}</span>
                </span>
                <span className="text-rc-muted group-hover:text-rc-red text-xl">›</span>
              </button>
            ))}
          </nav>
        </div>
        <div className="space-y-4 lg:pt-20">
          <div className="panel overflow-hidden">
            <div className="panel-h"><span>Race Control Status</span><span className="chip bg-[#06301a] text-green-300">Online</span></div>
            <div className="p-4 grid grid-cols-5 gap-3 place-items-center">
              {(['green', 'yellow', 'double_yellow', 'red', 'blue', 'white', 'bw', 'black', 'bo', 'chequered'] as const).map((f) => <FlagIcon key={f} kind={f} size={20} />)}
            </div>
          </div>
          {career && (
            <div className="panel">
              <div className="panel-h"><span>Karriere</span><span>{career.name}</span></div>
              <div className="p-4">
                <div className="text-xl font-black">{RANKS[career.rank].name}</div>
                <div className="text-sm text-rc-muted">{RANKS[career.rank].series} · Saison {career.season} · Runde {Math.min(career.champ.round + 1, career.champ.calendar.length)}/{career.champ.calendar.length}</div>
                <div className="mt-3 h-2 bg-[#0d0f13] rounded overflow-hidden">
                  <div className="h-full bg-rc-red" style={{ width: `${Math.min(100, ((career.reputation - RANKS[career.rank].minRep) / Math.max(1, (RANKS[career.rank + 1]?.minRep ?? career.reputation + 1) - RANKS[career.rank].minRep)) * 100)}%` }} />
                </div>
                <div className="text-xs text-rc-muted mt-1 mono">Reputation {career.reputation}{RANKS[career.rank + 1] ? ` / ${RANKS[career.rank + 1].minRep}` : ''} · Verwarnungen {career.strikes}/3</div>
              </div>
            </div>
          )}
          {last && (
            <div className="panel">
              <div className="panel-h"><span>Letztes Rennen</span><span>{new Date(last.date).toLocaleDateString('de-DE')}</span></div>
              <div className="p-4 flex items-center gap-4">
                <Flag className="text-rc-muted" />
                <div className="flex-1">
                  <div className="font-bold">{trackName(last.trackId)}</div>
                  <div className="text-sm text-rc-muted">Sieger: {last.raceRows[0] ? driverById(last.raceRows[0].carId).name : '—'}</div>
                </div>
                {last.weekendScore !== null && <div className="text-right"><div className="text-2xl font-black mono" style={{ color: grade(last.weekendScore).color }}>{last.weekendScore}</div><div className="text-[10px] uppercase text-rc-muted">{grade(last.weekendScore).label}</div></div>}
              </div>
            </div>
          )}
          <div className="text-[11px] text-rc-muted px-1">Alle Teams, Fahrer und Strecken sind fiktiv. Spielstände werden lokal im Browser gespeichert.</div>
        </div>
      </div>
      {node}
    </div>
  );
}
