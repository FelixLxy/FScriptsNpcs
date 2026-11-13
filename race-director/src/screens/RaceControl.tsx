import { useEffect, useState } from 'react';
import { LayoutDashboard, ListOrdered, Map, Gavel, Radio, ParkingSquare, CloudSun, ScrollText, Pause, Play, LogOut, Gauge, Check, AlertOctagon } from 'lucide-react';
import { game, useGame } from '../store/game';
import { Logo } from '../components/Shell';
import { FlagIcon, ModeBanner, Panel, useConfirm } from '../components/ui';
import { SESSION_SHORT, SESSION_LABEL } from '../sim/session';
import { fmtClock, fmtTod } from '../sim/results';
import { FLAG_EMOJI } from '../data/teams';
import TrackMap, { useRaf } from '../rc/TrackMap';
import { TimingTable, TimingTower } from '../rc/Timing';
import { FlagPanel, HazardList, NeutralizationPanel, SessionControl } from '../rc/Controls';
import { RadioFeed, RadioTab } from '../rc/Radio';
import StewardsTab from '../rc/Stewards';
import PitLaneTab from '../rc/PitLane';
import WeatherTab, { WeatherBadge } from '../rc/WeatherTab';
import ProtocolView from '../rc/Protocol';
import DriverModal from '../rc/DriverModal';
import SessionResultsOverlay from '../rc/SessionResults';
import type { Sim } from '../sim/engine';
import type { SectorFlag } from '../sim/types';

type Tab = 'overview' | 'timing' | 'map' | 'stewards' | 'radio' | 'pit' | 'weather' | 'log';
const SPEEDS = [1, 2, 4, 8, 16, 32];

function TopBar({ sim }: { sim: Sim }) {
  useRaf(5);
  const s = sim.s;
  const w = sim.w;
  const { ask, node } = useConfirm();
  const race = sim.isRace();
  return (
    <header className="bg-[#0a0b0d] border-b border-rc-line">
      <div className="px-3 h-14 flex items-center gap-3 overflow-x-auto scroll-thin [&>*]:shrink-0">
        <Logo small />
        <div className="h-8 w-px bg-rc-line" />
        <div className="min-w-0">
          <div className="text-[10px] uppercase tracking-widest text-rc-muted">{w.mode === 'career' ? 'Karriere' : w.mode === 'championship' ? 'Meisterschaft' : 'Rennwochenende'}{w.championshipRound ? ` · Runde ${w.championshipRound}` : ''}</div>
          <div className="font-bold whitespace-nowrap">{FLAG_EMOJI[sim.geo.def.country]} {sim.geo.def.name}</div>
        </div>
        <div className="flex gap-1 ml-2">
          {w.settings.sessions.map((t, i) => (
            <span key={t} className={`chip border ${i === w.sessionIdx ? 'bg-rc-red border-rc-red text-white' : i < w.sessionIdx ? 'border-[#0f6b39] text-green-300' : 'border-rc-line text-rc-muted'}`}>
              {i < w.sessionIdx && <Check size={10} />}{SESSION_SHORT[t]}
            </span>
          ))}
        </div>
        <div className="h-8 w-px bg-rc-line" />
        <div className="text-center">
          <div className="text-[10px] uppercase tracking-widest text-rc-muted">{race ? 'Runde' : 'Restzeit'}</div>
          <div className="mono text-xl font-bold leading-none">{race ? `${Math.min(Math.max(s.leaderLap + (s.lightsOutAt !== null && s.chequeredAt === null ? 1 : 0), 0), s.totalLaps)}/${s.totalLaps}` : fmtClock(s.clock)}</div>
        </div>
        {race && <div className="text-center"><div className="text-[10px] uppercase tracking-widest text-rc-muted">Rennzeit</div><div className="mono text-sm">{fmtClock(s.raceTime)}</div></div>}
        <div className="text-center"><div className="text-[10px] uppercase tracking-widest text-rc-muted">Ortszeit</div><div className="mono text-sm">{fmtTod(sim.tod())}</div></div>
        <WeatherBadge sim={sim} />
        <ModeBanner mode={s.mode} small />
        {s.phase === 'paused' && <span className="chip bg-[#4d3b00] text-yellow-200 animate-flash">PAUSIERT</span>}
        <div className="ml-auto flex items-center gap-1">
          {s.phase === 'running' && <button className="btn btn-sm" onClick={() => { sim.pause(); game.emit(); }} title="Pause (Leertaste)"><Pause size={14} /></button>}
          {s.phase === 'paused' && <button className="btn btn-sm btn-green" onClick={() => { sim.resume(); game.emit(); }} title="Fortsetzen (Leertaste)"><Play size={14} /></button>}
          <span className="flex items-center gap-0.5 ml-1"><Gauge size={14} className="text-rc-muted mr-1" />
            {SPEEDS.map((v) => <button key={v} className={`btn btn-sm !px-1.5 ${s.simSpeed === v ? 'btn-primary' : ''}`} onClick={() => { sim.setSimSpeed(v); game.updateSettings({ simSpeed: v }); }}>{v}×</button>)}
          </span>
          <button className="btn btn-sm ml-2" onClick={() => game.exitToMenu()} title="Speichern & Hauptmenü"><LogOut size={14} /></button>
          <button className="btn btn-sm btn-red" onClick={() => ask('Wochenende ohne Wertung verwerfen?', () => game.abandonWeekend())}>Verwerfen</button>
        </div>
      </div>
      <div className="h-0.5 stripe-red opacity-60" />
      {node}
    </header>
  );
}

function StartLights({ sim }: { sim: Sim }) {
  useRaf(20);
  const s = sim.s;
  if (s.mode !== 'lights') return null;
  return (
    <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10 flex gap-2 bg-black/80 p-2 rounded border border-rc-line">
      {[1, 2, 3, 4, 5].map((i) => (
        <div key={i} className="flex flex-col gap-1 bg-[#111] p-1 rounded">
          <span className={`w-5 h-5 rounded-full ${s.lightsOn >= i ? 'bg-rc-red shadow-[0_0_14px_#e10600]' : 'bg-[#2a0a0a]'}`} />
          <span className={`w-5 h-5 rounded-full ${s.lightsOn >= i ? 'bg-rc-red shadow-[0_0_14px_#e10600]' : 'bg-[#2a0a0a]'}`} />
        </div>
      ))}
    </div>
  );
}

function Toasts({ sim }: { sim: Sim }) {
  useRaf(5);
  const now = Date.now();
  const list = sim.toasts.filter((t) => now - t.t < 6000).slice(-4);
  const col = { info: '#2f8cff', warn: '#ffd400', danger: '#e10600', ok: '#00d26a' };
  return (
    <div className="fixed bottom-3 right-3 z-30 w-80 space-y-2 pointer-events-none">
      {list.map((t) => (
        <div key={t.id} className="panel px-3 py-2 text-sm shadow-xl animate-slidein border-l-4" style={{ borderLeftColor: col[t.level] }}>{t.text}</div>
      ))}
    </div>
  );
}

function CriticalBanner({ sim }: { sim: Sim }) {
  useRaf(4);
  const crit = sim.s.radio.filter((m) => m.priority === 'critical' && !m.acknowledged);
  if (!crit.length) return null;
  const m = crit[crit.length - 1];
  return (
    <div className="mx-3 mt-2 rounded border border-[#c1120c] bg-[#2a0b0b] px-3 py-2 flex items-center gap-3 animate-slidein">
      <AlertOctagon className="text-red-400 animate-flash shrink-0" size={20} />
      <div className="text-sm flex-1 min-w-0"><b>{m.from}:</b> {m.text}{sim.s.phase === 'paused' && game.settings.autoPauseCritical ? <span className="text-yellow-300"> – Simulation automatisch pausiert.</span> : null}</div>
      <div className="flex flex-wrap gap-1 justify-end">
        {m.actions.slice(0, 5).map((a, i) => <button key={i} className="btn btn-sm" onClick={() => { sim.runAction(a.action); sim.acknowledge(m.id, a.label); game.emit(); }}>{a.label}</button>)}
        <button className="btn btn-sm btn-green" onClick={() => { sim.acknowledge(m.id); game.emit(); }}>Bestätigen</button>
        {sim.s.phase === 'paused' && <button className="btn btn-sm btn-primary" onClick={() => { sim.resume(); game.emit(); }}><Play size={12} />Weiter</button>}
      </div>
      {crit.length > 1 && <span className="chip bg-rc-red text-white">+{crit.length - 1}</span>}
    </div>
  );
}

function SectorGrid({ sim }: { sim: Sim }) {
  useRaf(3);
  const s = sim.s;
  const col: Record<SectorFlag, string> = { green: '#0a2e19', yellow: '#5a4a00', double_yellow: '#6b3d00', white: '#4a4a4a' };
  return (
    <Panel title="Marshal-Sektoren">
      <div className="p-2 grid grid-cols-6 gap-1">
        {s.sectorFlags.map((f, i) => {
          const hz = s.hazards.some((h) => h.clearedAt === null && h.sector === i);
          return (
            <div key={i} className="rounded border border-rc-line p-1 text-center" style={{ background: col[f] }}>
              <div className="text-[10px] mono">MS{i + 1}{hz ? ' ⚠' : ''}</div>
              <div className="flex justify-center gap-0.5 mt-0.5">
                {(['green', 'yellow', 'double_yellow'] as SectorFlag[]).map((k) => (
                  <button key={k} title={k} onClick={() => { sim.setSectorFlag(i, k); game.emit(); }} className={`rounded ${f === k ? 'ring-1 ring-white' : 'opacity-60 hover:opacity-100'}`}><FlagIcon kind={k} size={9} /></button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

export default function RaceControl() {
  const g = useGame();
  const sim = g.sim!;
  const [tab, setTab] = useState<Tab>('overview');
  const [sel, setSel] = useState<string | null>(null);
  const [modal, setModal] = useState<string | null>(null);
  useRaf(2);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'SELECT') return;
      if (e.code === 'Space') { e.preventDefault(); if (sim.s.phase === 'running') sim.pause(); else if (sim.s.phase === 'paused') sim.resume(); game.emit(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sim]);
  // session finished but not yet finalized (e.g. after loading)
  useEffect(() => { if (sim.s.phase === 'finished' && !g.pendingResult) g.onSessionFinished(); });
  const s = sim.s;
  const openStew = s.incidents.filter((i) => i.stewardable && (i.status === 'reported' || i.status === 'investigation')).length;
  const unacked = s.radio.filter((m) => !m.acknowledged && m.needsAck).length;
  const hz = s.hazards.filter((h) => h.clearedAt === null).length;
  const TABS: { id: Tab; label: string; icon: typeof Map; badge?: number }[] = [
    { id: 'overview', label: 'Race Control', icon: LayoutDashboard, badge: hz },
    { id: 'timing', label: 'Live-Timing', icon: ListOrdered },
    { id: 'map', label: 'Streckenkarte', icon: Map },
    { id: 'stewards', label: 'Stewards', icon: Gavel, badge: openStew },
    { id: 'radio', label: 'Funk', icon: Radio, badge: unacked },
    { id: 'pit', label: 'Boxengasse', icon: ParkingSquare },
    { id: 'weather', label: 'Wetter', icon: CloudSun },
    { id: 'log', label: 'Protokoll', icon: ScrollText },
  ];
  const selectCar = (id: string) => { setSel(id); setModal(id); };
  return (
    <div className="h-full flex flex-col bg-rc-bg">
      <TopBar sim={sim} />
      <nav className="flex gap-1 px-3 pt-2 overflow-x-auto scroll-thin">
        {TABS.map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-t text-sm font-semibold border-b-2 whitespace-nowrap ${tab === t.id ? 'border-rc-red text-white bg-rc-panel' : 'border-transparent text-rc-muted hover:text-white'}`}>
            <t.icon size={14} />{t.label}{!!t.badge && <span className="chip bg-rc-red text-white">{t.badge}</span>}
          </button>
        ))}
      </nav>
      <CriticalBanner sim={sim} />
      {g.fastForward.active && (
        <div className="mx-3 mt-2 panel p-2 text-sm flex items-center gap-3">
          <span className="animate-flash">Assistent simuliert {SESSION_LABEL[s.type]}…</span>
          <div className="flex-1 h-2 bg-[#0d0f13] rounded overflow-hidden"><div className="h-full bg-rc-red" style={{ width: `${g.fastForward.progress * 100}%` }} /></div>
        </div>
      )}
      {g.settings.showHints && s.phase === 'pre' && (
        <div className="mx-3 mt-2 rounded border border-[#1f4f8f] bg-[#0c1a30] px-3 py-2 text-sm text-blue-100">
          {sim.isRace()
            ? 'Startaufstellung steht. Starten Sie die Formationsrunde – danach geben Sie die Startampel frei. Überwachen Sie Vorfälle, setzen Sie Flaggen und reagieren Sie auf Funkmeldungen.'
            : `Bereit für ${SESSION_LABEL[s.type]}. Mit „Session starten“ öffnet die Boxenausfahrt. Leertaste = Pause. Klick auf einen Streckenabschnitt öffnet die Sektorsteuerung.`}
        </div>
      )}
      <main className="flex-1 min-h-0 p-3 overflow-auto scroll-thin">
        {tab === 'overview' && (
          <div className="grid gap-3 xl:grid-cols-[320px_1fr_340px] lg:grid-cols-[300px_1fr] lg:h-full lg:min-h-0">
            <div className="space-y-3 lg:min-h-0 lg:overflow-auto scroll-thin">
              <SessionControl sim={sim} />
              <NeutralizationPanel sim={sim} />
              <FlagPanel sim={sim} preselectDriver={sel} />
            </div>
            <div className="flex flex-col gap-3 lg:min-h-0">
              <Panel title="Streckenüberwachung" right={<span className="text-[10px] normal-case tracking-normal">{s.cars.filter((c) => ['running', 'slow', 'spun', 'pit'].includes(c.status)).length} Fahrzeuge aktiv</span>} className="flex-1 min-h-[340px] relative" bodyClass="flex-1 relative h-full">
                <StartLights sim={sim} />
                <div className="absolute inset-0 p-1"><TrackMap sim={sim} selected={sel} onSelectCar={selectCar} /></div>
              </Panel>
              <HazardList sim={sim} compact />
            </div>
            <div className="space-y-3 min-h-0 lg:col-span-2 xl:col-span-1 grid lg:grid-cols-2 xl:grid-cols-1 gap-3 xl:block">
              <Panel title="Live-Timing" bodyClass="max-h-[46vh] overflow-hidden flex flex-col"><TimingTower sim={sim} onSelect={selectCar} selected={sel} /></Panel>
              <RadioFeed sim={sim} />
            </div>
          </div>
        )}
        {tab === 'timing' && <Panel title="Live-Timing" className="h-full" bodyClass="h-full overflow-hidden"><TimingTable sim={sim} onSelect={selectCar} selected={sel} /></Panel>}
        {tab === 'map' && (
          <div className="grid xl:grid-cols-[1fr_380px] gap-3 xl:h-full xl:min-h-0">
            <Panel title="Streckenkarte" className="min-h-[60vh] relative" bodyClass="flex-1 relative h-full">
              <StartLights sim={sim} />
              <div className="absolute inset-0 p-2"><TrackMap sim={sim} selected={sel} onSelectCar={selectCar} /></div>
            </Panel>
            <div className="space-y-3 overflow-auto scroll-thin">
              <SectorGrid sim={sim} />
              <HazardList sim={sim} />
            </div>
          </div>
        )}
        {tab === 'stewards' && <StewardsTab sim={sim} />}
        {tab === 'radio' && <RadioTab sim={sim} />}
        {tab === 'pit' && <PitLaneTab sim={sim} />}
        {tab === 'weather' && <WeatherTab sim={sim} />}
        {tab === 'log' && <div className="h-full min-h-[70vh]"><ProtocolView log={sim.w.log} /></div>}
      </main>
      <Toasts sim={sim} />
      {modal && <DriverModal sim={sim} carId={modal} onClose={() => setModal(null)} />}
      <SessionResultsOverlay />
    </div>
  );
}
