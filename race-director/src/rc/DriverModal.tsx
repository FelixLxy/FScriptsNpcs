import type { Sim } from '../sim/engine';
import { driverById, teamById, FLAG_EMOJI } from '../data/teams';
import { FlagIcon, Modal, TyreBadge, useConfirm } from '../components/ui';
import { fmtLap } from '../sim/results';
import { game } from '../store/game';
import { COMPOUND_INFO } from '../sim/weather';
import { useRaf } from './TrackMap';
import { penaltyChips } from './Timing';

const STATUS_DE: Record<string, string> = {
  garage: 'Garage', grid: 'Startaufstellung', running: 'Auf der Strecke', pit: 'Boxengasse', spun: 'Dreher', slow: 'Langsam',
  stopped: 'Ausgefallen', retired: 'Ausgefallen', finished: 'Im Ziel', dsq: 'Disqualifiziert',
};

function Attr({ label, v }: { label: string; v: number }) {
  return (
    <div className="text-xs">
      <div className="flex justify-between"><span className="text-rc-muted">{label}</span><span className="mono">{Math.round(v * 100)}</span></div>
      <div className="h-1.5 bg-[#0d0f13] rounded"><div className="h-full rounded bg-rc-red" style={{ width: `${v * 100}%` }} /></div>
    </div>
  );
}

export default function DriverModal({ sim, carId, onClose }: { sim: Sim; carId: string; onClose: () => void }) {
  useRaf(4);
  const c = sim.car(carId);
  const d = driverById(carId);
  const t = teamById(d.teamId);
  const { ask, node } = useConfirm();
  const can = ['running', 'slow', 'spun', 'pit'].includes(c.status);
  const flag = (f: 'blue' | 'bw' | 'black' | 'bo') => { sim.driverFlag(carId, f); game.emit(); };
  return (
    <Modal title={`#${d.number} ${d.name}`} onClose={onClose} wide>
      <div className="grid md:grid-cols-3 gap-4">
        <div className="space-y-3">
          <div className="panel p-3" style={{ borderTop: `3px solid ${t.color}` }}>
            <div className="text-3xl font-black mono" style={{ color: t.color }}>{d.number}</div>
            <div className="text-lg font-bold">{d.name} {FLAG_EMOJI[d.nationality]}</div>
            <div className="text-sm text-rc-muted">{t.name} · Strategie: {{ aggressive: 'aggressiv', balanced: 'ausgewogen', conservative: 'konservativ' }[t.strategy]}</div>
          </div>
          <div className="panel p-3 space-y-2">
            <Attr label="Fahrstärke" v={d.skill} />
            <Attr label="Aggressivität" v={d.aggression} />
            <Attr label="Konstanz" v={d.consistency} />
            <Attr label="Fehlerwahrscheinlichkeit" v={d.errorRate} />
            <Attr label="Regenfähigkeit" v={d.wetSkill} />
            <Attr label="Fahrzeug-Performance" v={(t.performance - 0.9) * 10} />
            <Attr label="Zuverlässigkeit" v={t.reliability} />
          </div>
        </div>
        <div className="space-y-3">
          <div className="panel p-3 grid grid-cols-2 gap-2 text-sm">
            <div><div className="text-[10px] uppercase text-rc-muted">Status</div><div className="font-bold">{STATUS_DE[c.status] ?? c.status}{c.retireReason ? ` (${c.retireReason})` : ''}</div></div>
            <div><div className="text-[10px] uppercase text-rc-muted">Runde</div><div className="mono">{Math.max(0, c.lap)}</div></div>
            <div><div className="text-[10px] uppercase text-rc-muted">Geschwindigkeit</div><div className="mono">{Math.round(c.speed * 3.6)} km/h</div></div>
            <div><div className="text-[10px] uppercase text-rc-muted">Reifen</div><div className="flex items-center gap-2"><TyreBadge c={c.compound} /><span className="mono">{Math.round(c.tyreWear * 100)} % Verschleiß</span></div></div>
            <div><div className="text-[10px] uppercase text-rc-muted">Schaden</div><div className="mono">{Math.round(c.damage * 100)} %{c.looseParts ? ' · lose Teile!' : ''}{c.puncture ? ' · Reifenschaden' : ''}</div></div>
            <div><div className="text-[10px] uppercase text-rc-muted">Boxenstopps</div><div className="mono">{c.pitStops} · {c.usedCompounds.map((x) => COMPOUND_INFO[x].name[0]).join('→')}</div></div>
            <div><div className="text-[10px] uppercase text-rc-muted">Track Limits</div><div className="mono">{c.trackLimits}{c.bwShown ? ' (SW gezeigt)' : ''}</div></div>
            <div><div className="text-[10px] uppercase text-rc-muted">Verwarnungen</div><div className="mono">{c.warnings}</div></div>
            <div className="col-span-2"><div className="text-[10px] uppercase text-rc-muted">Strafen</div><div className="flex gap-1 flex-wrap">{penaltyChips(sim, c).map((p, i) => <span key={i} className={`chip ${p.cls}`}>{p.t}</span>)}{penaltyChips(sim, c).length === 0 && '—'}</div></div>
          </div>
          <div className="panel p-3">
            <div className="text-[10px] uppercase tracking-widest text-rc-muted mb-2">Fahrer-Flaggen</div>
            <div className="grid grid-cols-2 gap-2">
              <button className="btn btn-sm" disabled={!can || !sim.isRace()} onClick={() => flag('blue')}><FlagIcon kind="blue" size={12} />Blaue Flagge</button>
              <button className="btn btn-sm" disabled={!can} onClick={() => flag('bw')}><FlagIcon kind="bw" size={12} />Schwarz-Weiß</button>
              <button className="btn btn-sm" disabled={!can} onClick={() => flag('bo')}><FlagIcon kind="bo" size={12} />Schwarz-Orange</button>
              <button className="btn btn-sm btn-red" disabled={!can} onClick={() => ask(`Schwarze Flagge für #${d.number}? Disqualifikation!`, () => flag('black'))}><FlagIcon kind="black" size={12} />Schwarze Flagge</button>
            </div>
          </div>
        </div>
        <div className="panel">
          <div className="panel-h"><span>Rundenzeiten</span><span>Beste {fmtLap(c.bestLap)}</span></div>
          <div className="max-h-96 overflow-auto scroll-thin">
            <table className="tbl w-full text-xs">
              <thead><tr><th>Rd.</th><th className="text-right">Zeit</th><th className="text-right">S1</th><th className="text-right">S2</th><th className="text-right">S3</th><th /></tr></thead>
              <tbody>
                {[...c.laps].reverse().map((l, i) => (
                  <tr key={i} className={l.deleted ? 'text-rc-muted line-through' : ''}>
                    <td className="mono">{l.lap}</td>
                    <td className={`mono text-right ${l.time === c.bestLap ? 'text-green-400' : ''}`}>{fmtLap(l.time)}</td>
                    <td className="mono text-right">{l.s1?.toFixed(3) ?? '—'}</td>
                    <td className="mono text-right">{l.s2?.toFixed(3) ?? '—'}</td>
                    <td className="mono text-right">{l.s3?.toFixed(3) ?? '—'}</td>
                    <td><TyreBadge c={l.compound} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {c.laps.length === 0 && <div className="text-xs text-rc-muted p-3">Noch keine gezeitete Runde.</div>}
          </div>
        </div>
      </div>
      {node}
    </Modal>
  );
}
