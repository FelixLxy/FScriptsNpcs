import type { Sim } from '../sim/engine';
import type { CarState } from '../sim/types';
import { driverById, teamById, FLAG_EMOJI } from '../data/teams';
import { fmtGap, fmtLap } from '../sim/results';
import { DriverTag, FlagIcon, StatusChip, TyreBadge } from '../components/ui';
import { useRaf } from './TrackMap';

export function orderedCars(sim: Sim): CarState[] {
  const s = sim.s;
  if (sim.isRace()) {
    const fin = s.cars.filter((c) => c.finishOrder !== null && c.status === 'finished').sort((a, b) => (a.finishOrder ?? 0) - (b.finishOrder ?? 0));
    const run = s.cars.filter((c) => !fin.includes(c) && ['running', 'slow', 'spun', 'pit', 'grid'].includes(c.status));
    if (s.lightsOutAt === null) run.sort((a, b) => a.gridSlot - b.gridSlot);
    else run.sort((a, b) => sim.total(b) - sim.total(a));
    const out = s.cars.filter((c) => !fin.includes(c) && !run.includes(c)).sort((a, b) => b.lap - a.lap);
    if (s.chequeredAt !== null) {
      // during the cool-down lap: finished cars first, then cars still to finish ordered by laps
      return [...fin, ...run, ...out];
    }
    return [...run, ...fin, ...out];
  }
  return [...s.cars].sort((a, b) => {
    const dq = (a.status === 'dsq' ? 1 : 0) - (b.status === 'dsq' ? 1 : 0);
    if (dq) return dq;
    return (a.bestLap ?? 1e9) - (b.bestLap ?? 1e9);
  });
}

export function penaltyChips(sim: Sim, c: CarState) {
  const out: { t: string; cls: string; title: string }[] = [];
  for (const p of sim.s.penalties) {
    if (p.carId !== c.id) continue;
    if (p.type === 'warning') continue;
    if (p.type === 'time5' || p.type === 'time10') out.push({ t: `+${p.seconds}s`, cls: p.served ? 'bg-[#2a2d36] text-gray-400' : 'bg-[#4d3b00] text-yellow-200', title: p.served ? 'verbüßt' : 'offen' });
    if (p.type === 'drive_through') out.push({ t: 'DT', cls: p.served ? 'bg-[#2a2d36] text-gray-400' : 'bg-[#4d1a00] text-orange-200', title: 'Drive-Through' });
    if (p.type === 'stop_go') out.push({ t: 'SG', cls: p.served ? 'bg-[#2a2d36] text-gray-400' : 'bg-[#4d0d0d] text-red-200', title: 'Stop-and-Go' });
    if (p.type === 'time_post') out.push({ t: `+${p.seconds}s`, cls: 'bg-[#3b2d00] text-yellow-300', title: 'Zeitstrafe' });
    if (p.type === 'grid') out.push({ t: `−${p.seconds}P`, cls: 'bg-[#1d2b45] text-blue-200', title: 'Startplatzstrafe' });
  }
  if (c.warnings) out.push({ t: `W${c.warnings}`, cls: 'bg-[#2a2d36] text-gray-200', title: 'Verwarnungen' });
  return out;
}

export function gapStrings(sim: Sim, list: CarState[]) {
  const res: Record<string, { gap: string; int: string }> = {};
  const s = sim.s;
  if (sim.isRace()) {
    let prev: { laps: number; time: number } | null = null;
    list.forEach((c, i) => {
      if (!['running', 'slow', 'spun', 'pit', 'finished'].includes(c.status) || s.lightsOutAt === null) { res[c.id] = { gap: i === 0 && s.lightsOutAt === null ? '' : '', int: '' }; prev = null; return; }
      const g = sim.gapToLeader(c);
      const gap = i === 0 ? 'Leader' : g.laps > 0 ? `+${g.laps} Rd.` : fmtGap(Math.max(0, g.time));
      let int = '';
      if (i > 0 && prev) int = g.laps > prev.laps ? `+${g.laps - prev.laps} Rd.` : g.laps === prev.laps ? fmtGap(Math.max(0, g.time - prev.time)) : '';
      res[c.id] = { gap, int };
      prev = g;
    });
  } else {
    const best = list[0]?.bestLap ?? null;
    let prevLap: number | null = null;
    list.forEach((c, i) => {
      res[c.id] = {
        gap: c.bestLap === null ? '' : i === 0 ? '' : best !== null ? fmtGap(c.bestLap - best) : '',
        int: c.bestLap !== null && prevLap !== null ? fmtGap(c.bestLap - prevLap) : '',
      };
      prevLap = c.bestLap;
    });
  }
  return res;
}

function statusText(sim: Sim, c: CarState) {
  if (c.status === 'pit') return c.pitPhase === 'stop' ? `Stopp ${Math.max(0, c.pitTimer).toFixed(1)}s` : c.pitPhase === 'queue' ? 'Wartet' : 'Boxengasse';
  if (c.status === 'stopped') return c.retireReason ?? 'Ausgefallen';
  if (c.status === 'dsq') return c.retireReason ?? 'DSQ';
  if (c.status === 'garage') return 'Garage';
  if (sim.isTimed()) return { out: 'Outlap', push: 'Schnelle Runde', cool: 'Abkühlrunde', in: 'Inlap', garage: '' }[c.runPhase];
  if (c.status === 'running' && c.wantsPit) return `Box (${c.pitReason || 'Stopp'})`;
  if (c.status === 'finished') return 'Im Ziel';
  if (c.status === 'grid') return c.stalled ? 'Problem!' : 'Startaufstellung';
  return `${Math.round(c.speed * 3.6)} km/h`;
}

export function TimingTable({ sim, onSelect, selected }: { sim: Sim; onSelect: (id: string) => void; selected: string | null }) {
  useRaf(6);
  const s = sim.s;
  const list = orderedCars(sim);
  const gaps = gapStrings(sim, list);
  const fl = s.fastestLap;
  return (
    <div className="overflow-auto scroll-thin h-full">
      <table className="tbl w-full text-sm">
        <thead className="sticky top-0 bg-rc-panel z-10">
          <tr>
            <th>Pos</th><th>Fahrer</th><th>Team</th><th className="text-right">Rd.</th><th className="text-right">Letzte</th><th className="text-right">Beste</th>
            <th className="text-right">Intervall</th><th className="text-right">Abstand</th><th>Reifen</th><th className="text-right">Stopps</th><th>Status</th><th>Strafen / Flaggen</th>
          </tr>
        </thead>
        <tbody>
          {list.map((c, i) => {
            const d = driverById(c.driverId);
            const t = teamById(c.teamId);
            const elim = sim.isTimed() && s.qualiCut > 0 && i >= s.qualiCut;
            const lastIsFl = fl && fl.carId === c.id && c.lastLap === fl.time;
            const lastIsPb = c.lastLap !== null && c.lastLap === c.bestLap;
            const lastDeleted = c.laps.length > 0 && c.laps[c.laps.length - 1].deleted;
            return (
              <tr key={c.id} onClick={() => onSelect(c.id)} className={`cursor-pointer ${selected === c.id ? 'bg-[#1d2230]' : ''} ${elim ? 'bg-[#2a0d0d55]' : ''}`}>
                <td className="mono font-bold w-8">{i + 1}</td>
                <td><span className="flex items-center gap-1"><DriverTag id={c.id} /><span className="text-xs">{FLAG_EMOJI[d.nationality]}</span></span></td>
                <td className="text-xs" style={{ color: t.color }}>{t.name}</td>
                <td className="mono text-right">{Math.max(0, c.lap)}</td>
                <td className={`mono text-right ${lastDeleted ? 'line-through text-rc-muted' : lastIsFl ? 'text-[#c77dff] font-bold' : lastIsPb ? 'text-green-400' : ''}`}>{fmtLap(c.lastLap)}</td>
                <td className={`mono text-right ${fl && fl.carId === c.id ? 'text-[#c77dff] font-bold' : ''}`}>{fmtLap(c.bestLap)}</td>
                <td className="mono text-right text-xs">{gaps[c.id]?.int}</td>
                <td className="mono text-right text-xs">{gaps[c.id]?.gap}</td>
                <td><TyreBadge c={c.compound} age={c.tyreAge} /></td>
                <td className="mono text-right">{c.pitStops}</td>
                <td className="text-xs"><span className="flex items-center gap-1"><StatusChip c={c} /><span className="text-rc-muted">{statusText(sim, c)}</span></span></td>
                <td>
                  <span className="flex items-center gap-1">
                    {penaltyChips(sim, c).map((p, k) => <span key={k} title={p.title} className={`chip ${p.cls}`}>{p.t}</span>)}
                    {c.flags.includes('bw') && <FlagIcon kind="bw" size={11} />}
                    {c.flags.includes('bo') && <FlagIcon kind="bo" size={11} />}
                    {c.flags.includes('black') && <FlagIcon kind="black" size={11} />}
                    {c.flags.includes('blue') && <FlagIcon kind="blue" size={11} />}
                    {c.trackLimits > 0 && <span className="chip bg-[#20232b] text-gray-300" title="Track-Limit-Verstöße">TL {c.trackLimits}</span>}
                    {c.looseParts && <span className="chip bg-[#4d2a00] text-orange-200" title="Lose Teile">Teile</span>}
                    {c.damage > 0.15 && <span className="chip bg-[#3b1d00] text-orange-300" title="Schaden">Schaden</span>}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function TimingTower({ sim, onSelect, selected }: { sim: Sim; onSelect: (id: string) => void; selected: string | null }) {
  useRaf(5);
  const list = orderedCars(sim);
  const gaps = gapStrings(sim, list);
  const s = sim.s;
  return (
    <div className="overflow-auto scroll-thin h-full">
      <table className="tbl w-full text-[13px]">
        <tbody>
          {list.map((c, i) => {
            const elim = sim.isTimed() && s.qualiCut > 0 && i >= s.qualiCut;
            return (
              <tr key={c.id} onClick={() => onSelect(c.id)} className={`cursor-pointer ${selected === c.id ? 'bg-[#1d2230]' : ''} ${elim ? 'bg-[#2a0d0d55]' : ''}`}>
                <td className="mono font-bold w-6 !py-0.5">{i + 1}</td>
                <td className="!py-0.5"><DriverTag id={c.id} short /></td>
                <td className="mono text-right text-xs !py-0.5">{sim.isRace() ? gaps[c.id]?.gap : fmtLap(c.bestLap)}</td>
                <td className="!py-0.5"><TyreBadge c={c.compound} /></td>
                <td className="!py-0.5 text-right">
                  <span className="inline-flex gap-0.5 items-center">
                    <StatusChip c={c} />
                    {penaltyChips(sim, c).filter((p) => !p.cls.includes('gray-400')).slice(0, 2).map((p, k) => <span key={k} className={`chip ${p.cls}`}>{p.t}</span>)}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
