import { useState } from 'react';
import { Play } from 'lucide-react';
import { ScreenShell } from '../components/Shell';
import { game, useGame } from '../store/game';
import { TRACKS } from '../data/tracks';
import { buildTrack } from '../sim/track';
import { FORMAT_LABEL, FORMAT_SESSIONS } from '../sim/weekend';
import { FLAG_EMOJI } from '../data/teams';
import { Panel, useConfirm } from '../components/ui';

export function TrackPreview({ id, className = '' }: { id: string; className?: string }) {
  const geo = buildTrack(TRACKS.find((t) => t.id === id)!);
  return (
    <svg viewBox={geo.viewBox.join(' ')} className={className}>
      <path d={geo.trackPath} fill="none" stroke="#2a2f3a" strokeWidth={22} strokeLinejoin="round" />
      <path d={geo.trackPath} fill="none" stroke="#d6d9e0" strokeWidth={6} strokeLinejoin="round" />
      <circle cx={geo.xs[0]} cy={geo.ys[0]} r={10} fill="#e10600" />
    </svg>
  );
}

export default function WeekendSetup() {
  const g = useGame();
  const { ask, node } = useConfirm();
  const st = g.settings;
  const [trackId, setTrack] = useState(TRACKS[0].id);
  const [format, setFormat] = useState<string>(st.format);
  const [dist, setDist] = useState(st.raceDistance);
  const [weather, setWeather] = useState<'dynamic' | 'dry' | 'wet' | 'mixed'>('dynamic');
  const [fp, setFp] = useState(st.practiceMinutes);
  const [qs, setQs] = useState(st.qualiScale);
  const [ir, setIr] = useState(st.incidentRate);
  const [diff, setDiff] = useState(st.difficulty);
  const track = TRACKS.find((t) => t.id === trackId)!;
  const laps = Math.max(3, Math.round(track.laps * dist));
  const start = () => {
    const go = () => game.startFree({ trackId, raceDistance: dist, practiceMinutes: fp, qualiScale: qs, incidentRate: ir, weatherMode: weather, sessions: FORMAT_SESSIONS[format], difficulty: diff, seed: Math.floor(Math.random() * 1e9) });
    if (g.savedWeekend) ask('Ein gespeichertes Wochenende wird überschrieben. Fortfahren?', go); else go();
  };
  return (
    <ScreenShell title="Freies Rennwochenende" right={<button className="btn btn-primary" onClick={start}><Play size={14} /> Wochenende starten</button>}>
      <div className="grid lg:grid-cols-[1.4fr_1fr] gap-6">
        <Panel title="Strecke wählen">
          <div className="p-3 grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
            {TRACKS.map((t) => (
              <button key={t.id} onClick={() => setTrack(t.id)} className={`panel p-3 text-left transition-all ${t.id === trackId ? 'border-rc-red bg-[#1a1114]' : 'hover:border-[#3a404d]'}`}>
                <TrackPreview id={t.id} className="w-full h-28" />
                <div className="font-bold mt-2">{FLAG_EMOJI[t.country] ?? ''} {t.name}</div>
                <div className="text-xs text-rc-muted mono">{(t.lengthM / 1000).toFixed(3)} km · {t.laps} Runden · Regen {Math.round(t.rainChance * 100)} %</div>
              </button>
            ))}
          </div>
        </Panel>
        <Panel title="Einstellungen">
          <div className="p-4 space-y-5">
            <label className="block">
              <span className="text-xs uppercase tracking-wider text-rc-muted">Format</span>
              <select className="input w-full mt-1" value={format} onChange={(e) => setFormat(e.target.value)}>
                {Object.keys(FORMAT_SESSIONS).map((k) => <option key={k} value={k}>{FORMAT_LABEL[k]}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="flex justify-between text-xs uppercase tracking-wider text-rc-muted"><span>Renndistanz</span><span className="mono text-white">{Math.round(dist * 100)} % · {laps} Runden</span></span>
              <input type="range" min={0.1} max={1} step={0.05} value={dist} onChange={(e) => setDist(+e.target.value)} className="w-full" />
            </label>
            <label className="block">
              <span className="text-xs uppercase tracking-wider text-rc-muted">Wetter</span>
              <div className="grid grid-cols-4 gap-1 mt-1">
                {([['dynamic', 'Dynamisch'], ['dry', 'Trocken'], ['mixed', 'Wechselhaft'], ['wet', 'Nass']] as const).map(([k, l]) => (
                  <button key={k} className={`btn btn-sm ${weather === k ? 'btn-primary' : ''}`} onClick={() => setWeather(k)}>{l}</button>
                ))}
              </div>
            </label>
            <label className="block">
              <span className="flex justify-between text-xs uppercase tracking-wider text-rc-muted"><span>Trainingsdauer</span><span className="mono text-white">{fp} min</span></span>
              <input type="range" min={10} max={60} step={5} value={fp} onChange={(e) => setFp(+e.target.value)} className="w-full" />
            </label>
            <label className="block">
              <span className="flex justify-between text-xs uppercase tracking-wider text-rc-muted"><span>Qualifying-Dauer</span><span className="mono text-white">Q1 {Math.round(18 * qs)} / Q2 {Math.round(15 * qs)} / Q3 {Math.round(12 * qs)} min</span></span>
              <input type="range" min={0.4} max={1} step={0.1} value={qs} onChange={(e) => setQs(+e.target.value)} className="w-full" />
            </label>
            <label className="block">
              <span className="flex justify-between text-xs uppercase tracking-wider text-rc-muted"><span>Vorfallhäufigkeit</span><span className="mono text-white">×{ir.toFixed(1)}</span></span>
              <input type="range" min={0.3} max={2.5} step={0.1} value={ir} onChange={(e) => setIr(+e.target.value)} className="w-full" />
            </label>
            <label className="block">
              <span className="flex justify-between text-xs uppercase tracking-wider text-rc-muted"><span>Schwierigkeit (Fahreraggressivität)</span><span className="mono text-white">{Math.round(diff * 100)} %</span></span>
              <input type="range" min={0} max={1} step={0.05} value={diff} onChange={(e) => setDiff(+e.target.value)} className="w-full" />
            </label>
            <button className="btn btn-primary w-full py-2.5" onClick={start}><Play size={16} /> Wochenende starten</button>
          </div>
        </Panel>
      </div>
      {node}
    </ScreenShell>
  );
}
