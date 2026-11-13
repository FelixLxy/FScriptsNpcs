import { useEffect, useMemo, useState } from 'react';
import type { Sim } from '../sim/engine';
import { LEVEL_NAME } from '../sim/engine';
import { pitLateral, pointAt } from '../sim/track';
import { driverById, teamById } from '../data/teams';
import type { SectorFlag } from '../sim/types';
import { FlagIcon } from '../components/ui';
import { game } from '../store/game';

export function useRaf(fps = 30) {
  const [, set] = useState(0);
  useEffect(() => {
    let id = 0, last = 0;
    const f = (t: number) => {
      if (t - last > 1000 / fps) { last = t; set((x) => (x + 1) % 1e9); }
      id = requestAnimationFrame(f);
    };
    id = requestAnimationFrame(f);
    return () => cancelAnimationFrame(id);
  }, [fps]);
}

const FLAG_COL: Record<SectorFlag, string> = { green: 'transparent', yellow: '#ffd400', double_yellow: '#ff9d00', white: '#f4f4f4' };
const HAZ_COL = ['#ffd400', '#ffd400', '#ff9d00', '#ff6a00', '#ff2a00', '#e10600'];

export default function TrackMap({ sim, selected, onSelectCar, compact = false }: { sim: Sim; selected?: string | null; onSelectCar?: (id: string) => void; compact?: boolean }) {
  useRaf(30);
  const geo = sim.geo;
  const s = sim.s;
  const [sector, setSector] = useState<number | null>(null);
  const sectorPaths = useMemo(() => geo.marshalSectors.map((ms) => {
    const a = Math.floor((ms.start / geo.length) * geo.n), b = Math.floor((ms.end / geo.length) * geo.n);
    let d = '';
    for (let i = a; i <= Math.min(b, geo.n - 1); i++) d += `${i === a ? 'M' : 'L'}${geo.xs[i].toFixed(1)},${geo.ys[i].toFixed(1)}`;
    if (b >= geo.n) d += `L${geo.xs[0].toFixed(1)},${geo.ys[0].toFixed(1)}`;
    const mid = Math.floor((a + b) / 2) % geo.n;
    return { d, mx: geo.xs[mid] + geo.nx[mid] * 26, my: geo.ys[mid] + geo.ny[mid] * 26 };
  }), [geo]);
  const sfLine = useMemo(() => {
    const [x, y] = [geo.xs[0], geo.ys[0]];
    return { x1: x + geo.nx[0] * 12, y1: y + geo.ny[0] * 12, x2: x - geo.nx[0] * 12, y2: y - geo.ny[0] * 12 };
  }, [geo]);
  const secMarks = useMemo(() => geo.sectorBounds.map((b) => pointAt(geo, b)), [geo]);
  const [vx, vy, vw, vh] = geo.viewBox;

  const cars = s.cars.filter((c) => !c.hidden && c.status !== 'garage' && !(c.status === 'dsq'));
  const active = s.hazards.filter((h) => h.clearedAt === null);
  return (
    <div className="relative w-full h-full">
      <svg viewBox={`${vx} ${vy} ${vw} ${vh}`} className="w-full h-full" preserveAspectRatio="xMidYMid meet">
        <defs>
          <filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
        </defs>
        <path d={geo.pitPath} fill="none" stroke="#1d2129" strokeWidth={9} strokeLinecap="round" />
        <path d={geo.pitPath} fill="none" stroke={s.pitLaneOpen ? '#3a4150' : '#7a1612'} strokeWidth={2} strokeDasharray={s.pitLaneOpen ? '0' : '6 4'} />
        <path d={geo.trackPath} fill="none" stroke="#252a33" strokeWidth={24} strokeLinejoin="round" />
        <path d={geo.trackPath} fill="none" stroke="#3b414d" strokeWidth={15} strokeLinejoin="round" />
        <path d={geo.trackPath} fill="none" stroke={s.weather.wetness > 0.2 ? '#4a5a72' : '#555c69'} strokeWidth={11} strokeLinejoin="round" />
        {/* sector flags */}
        {sectorPaths.map((p, i) => (
          <g key={i}>
            {s.sectorFlags[i] !== 'green' && (
              <path d={p.d} fill="none" stroke={FLAG_COL[s.sectorFlags[i]]} strokeWidth={s.sectorFlags[i] === 'double_yellow' ? 14 : 10} strokeOpacity={0.85} strokeLinecap="round" className={s.sectorFlags[i] === 'double_yellow' ? 'animate-flash' : ''} />
            )}
            <path d={p.d} fill="none" stroke="transparent" strokeWidth={30} style={{ cursor: 'pointer' }} onClick={() => setSector(i)} />
            {!compact && <text x={p.mx} y={p.my} fontSize={14} fill={sector === i ? '#fff' : '#6b7383'} textAnchor="middle" dominantBaseline="middle" className="mono" style={{ pointerEvents: 'none' }}>{i + 1}</text>}
          </g>
        ))}
        {/* global neutralisation glow */}
        {(s.mode === 'vsc' || s.mode === 'sc' || s.mode === 'fcy' || s.mode === 'sc_in' || s.mode === 'vsc_ending') && (
          <path d={geo.trackPath} fill="none" stroke="#ffd400" strokeOpacity={0.25} strokeWidth={30} className="animate-flash" style={{ pointerEvents: 'none' }} />
        )}
        {s.mode === 'red' && <path d={geo.trackPath} fill="none" stroke="#e10600" strokeOpacity={0.35} strokeWidth={30} className="animate-flash" style={{ pointerEvents: 'none' }} />}
        <line {...sfLine} stroke="#fff" strokeWidth={3} />
        {secMarks.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={4} fill="#a855f7" />)}
        {!compact && geo.corners.map((c) => {
          const [x, y] = pointAt(geo, c.pos, -24 * geo.def.pitSide);
          return <text key={c.num} x={x} y={y} fontSize={11} fill="#4d5462" textAnchor="middle" dominantBaseline="middle" style={{ pointerEvents: 'none' }}>T{c.num}</text>;
        })}
        {/* hazards */}
        {active.map((h) => {
          const [x, y] = pointAt(geo, h.pos, h.onTrack ? 0 : 16);
          const col = HAZ_COL[h.required] ?? '#ff2a00';
          return (
            <g key={h.id} style={{ pointerEvents: 'none' }}>
              <circle cx={x} cy={y} r={8} fill="none" stroke={col} strokeWidth={2} className="hazard-pulse" />
              <path d={`M${x},${y - 10} L${x + 9},${y + 7} L${x - 9},${y + 7} Z`} fill={col} stroke="#000" strokeWidth={1.5} />
              <text x={x} y={y + 5} fontSize={10} fontWeight={900} textAnchor="middle" fill="#000">!</text>
              {h.recovery === 'working' && <circle cx={x + 11} cy={y - 9} r={4} fill="#f4f4f4" />}
            </g>
          );
        })}
        {/* cars */}
        {cars.map((c) => {
          const lat = c.status === 'pit' ? pitLateral(geo, c.pos) : c.status === 'stopped' ? 16 * -geo.def.pitSide : 0;
          const [x, y] = pointAt(geo, c.pos, lat);
          const d = driverById(c.driverId);
          const t = teamById(c.teamId);
          const second = Number(d.id.slice(1)) % 2 === 0;
          const sel = selected === c.id;
          const dim = c.status === 'stopped' || c.status === 'finished';
          return (
            <g key={c.id} transform={`translate(${x},${y})`} style={{ cursor: 'pointer' }} onClick={() => onSelectCar?.(c.id)} opacity={dim ? 0.45 : 1}>
              {sel && <circle r={13} fill="none" stroke="#fff" strokeWidth={2} filter="url(#glow)" />}
              <circle r={compact ? 7 : 8.5} fill={t.color} stroke={second ? '#fff' : '#000'} strokeWidth={second ? 2 : 1.5} />
              <text fontSize={compact ? 7 : 8.5} fontWeight={800} textAnchor="middle" dominantBaseline="central" fill="#000" style={{ pointerEvents: 'none' }}>{d.number}</text>
              {c.flags.includes('blue') && <circle r={11} fill="none" stroke="#2f8cff" strokeWidth={2} />}
              {(c.status === 'spun' || c.status === 'slow') && <circle r={11} fill="none" stroke="#ff9d00" strokeWidth={2} strokeDasharray="3 2" />}
            </g>
          );
        })}
        {s.sc.active && (() => {
          const [x, y] = pointAt(geo, s.sc.pos, 0);
          return (
            <g transform={`translate(${x},${y})`} style={{ pointerEvents: 'none' }}>
              <rect x={-13} y={-8} width={26} height={16} rx={3} fill="#ff9d00" stroke="#000" strokeWidth={1.5} filter="url(#glow)" />
              <text fontSize={9} fontWeight={900} textAnchor="middle" dominantBaseline="central" fill="#000">SC</text>
            </g>
          );
        })()}
      </svg>
      {sector !== null && <SectorPopover sim={sim} ms={sector} onClose={() => setSector(null)} />}
      <div className="absolute bottom-1 left-2 flex flex-wrap gap-3 text-[10px] text-rc-muted pointer-events-none">
        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#a855f7]" />Sektorgrenze</span>
        <span className="flex items-center gap-1"><span className="w-3 h-1 bg-[#ffd400]" />Gelb</span>
        <span className="flex items-center gap-1"><span className="w-3 h-1 bg-[#ff9d00]" />Doppelgelb</span>
        <span>Klick auf Streckenabschnitt = Sektorsteuerung</span>
      </div>
    </div>
  );
}

function SectorPopover({ sim, ms, onClose }: { sim: Sim; ms: number; onClose: () => void }) {
  const s = sim.s;
  const hz = s.hazards.filter((h) => h.clearedAt === null && h.sector === ms);
  const corners = sim.geo.corners.filter((c) => Math.floor((c.pos / sim.geo.length) * 12) === ms).map((c) => 'T' + c.num).join(', ');
  const cur = s.sectorFlags[ms];
  const set = (f: SectorFlag) => { sim.setSectorFlag(ms, f); game.emit(); };
  return (
    <div className="absolute top-2 right-2 w-72 panel shadow-2xl z-10">
      <div className="panel-h"><span>Marshal-Sektor {ms + 1}{corners ? ` · ${corners}` : ''}</span><button onClick={onClose} className="text-rc-muted hover:text-white">✕</button></div>
      <div className="p-3 space-y-2">
        <div className="grid grid-cols-4 gap-1">
          {(['green', 'yellow', 'double_yellow', 'white'] as SectorFlag[]).map((f) => (
            <button key={f} onClick={() => set(f)} className={`btn btn-sm flex-col !gap-0.5 ${cur === f ? '!border-white' : ''}`} title={f}>
              <FlagIcon kind={f} size={14} />
              <span className="text-[9px]">{{ green: 'Grün', yellow: 'Gelb', double_yellow: '2× Gelb', white: 'Weiß' }[f]}</span>
            </button>
          ))}
        </div>
        {hz.length === 0 && <div className="text-xs text-rc-muted">Keine aktiven Gefahrenstellen.</div>}
        {hz.map((h) => (
          <div key={h.id} className="text-xs border border-rc-line rounded p-2">
            <div className="font-semibold">{h.description}</div>
            <div className="text-rc-muted">Erforderlich: {LEVEL_NAME[h.required]} · Bergung: {h.recovery === 'none' ? '—' : h.recovery === 'waiting' ? 'wartet' : h.recovery === 'working' ? `${Math.round(h.progress * 100)} %` : 'fertig'}</div>
            <div className="flex gap-1 mt-1">
              <button className="btn btn-sm" disabled={h.recovery !== 'none'} onClick={() => { sim.dispatchRecovery(h.id); game.emit(); }}>Bergung</button>
              {h.medicalNeeded && <button className="btn btn-sm btn-red" disabled={h.medical !== 'none'} onClick={() => { sim.dispatchMedical(h.id); game.emit(); }}>Medical</button>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
