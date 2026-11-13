import { Gauge, Lock, Unlock, TrafficCone } from 'lucide-react';
import type { Sim } from '../sim/engine';
import { DriverTag, Empty, Panel, TyreBadge } from '../components/ui';
import { game } from '../store/game';
import { useRaf } from './TrackMap';
import { fmtTod } from '../sim/results';
import { INCIDENT_LABEL } from '../sim/incidents';

const PIT_TYPES = ['pit_speeding', 'unsafe_release', 'pit_entry', 'pit_overtake', 'pit_closed_entry'];

export default function PitLaneTab({ sim }: { sim: Sim }) {
  useRaf(5);
  const s = sim.s;
  const inPit = s.cars.filter((c) => c.status === 'pit');
  const garage = s.cars.filter((c) => c.status === 'garage');
  const speeds = s.pitEvents.filter((e) => e.kind === 'speed').slice(-30).reverse();
  const events = s.pitEvents.filter((e) => e.kind !== 'speed').slice(-30).reverse();
  const pitInc = s.incidents.filter((i) => PIT_TYPES.includes(i.type)).slice().reverse();
  const lim = s.pitSpeedLimit;
  const act = (f: () => void) => () => { f(); game.emit(); };
  return (
    <div className="grid xl:grid-cols-3 gap-3">
      <Panel title="Boxengassen-Steuerung">
        <div className="p-3 space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <div className={`rounded border p-3 text-center ${s.pitLaneOpen ? 'border-[#0f6b39] bg-[#06301a]' : 'border-[#7a1612] bg-[#3a0d0c]'}`}>
              <div className="text-[10px] uppercase tracking-widest text-rc-muted">Boxengasse</div>
              <div className="text-xl font-black">{s.pitLaneOpen ? 'OFFEN' : 'GESCHLOSSEN'}</div>
            </div>
            <div className="rounded border border-rc-line p-3 flex flex-col items-center">
              <div className="text-[10px] uppercase tracking-widest text-rc-muted mb-1">Ausfahrt-Ampel</div>
              <div className="flex gap-2">
                <span className={`w-6 h-6 rounded-full ${!s.pitExitGreen ? 'bg-rc-red shadow-[0_0_14px_#e10600]' : 'bg-[#2a0a0a]'}`} />
                <span className={`w-6 h-6 rounded-full ${s.pitExitGreen ? 'bg-rc-green shadow-[0_0_14px_#00d26a]' : 'bg-[#0a2a14]'}`} />
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {s.pitLaneOpen ? <button className="btn btn-red" onClick={act(() => sim.setPitLane(false))}><Lock size={14} />Boxengasse sperren</button>
              : <button className="btn btn-green" onClick={act(() => sim.setPitLane(true))}><Unlock size={14} />Boxengasse öffnen</button>}
            {s.pitExitGreen ? <button className="btn btn-red" onClick={act(() => sim.setPitExit(false))}><TrafficCone size={14} />Ausfahrt ROT</button>
              : <button className="btn btn-green" disabled={s.mode === 'red'} onClick={act(() => sim.setPitExit(true))}><TrafficCone size={14} />Ausfahrt GRÜN</button>}
          </div>
          <div>
            <div className="text-xs text-rc-muted mb-1 flex items-center gap-1"><Gauge size={13} />Geschwindigkeitsbegrenzung</div>
            <div className="grid grid-cols-3 gap-1">
              {[60, 80, 100].map((v) => <button key={v} className={`btn btn-sm ${lim === v ? 'btn-primary' : ''}`} onClick={act(() => sim.setPitLimit(v))}>{v} km/h</button>)}
            </div>
          </div>
          <div className="text-[11px] text-rc-muted">Bei geschlossener Boxengasse dürfen nur Fahrzeuge mit Schaden (Notfall) einfahren. Fahrzeuge, die trotzdem einfahren, werden an die Stewards gemeldet.</div>
        </div>
      </Panel>
      <Panel title={`In der Boxengasse (${inPit.length})`}>
        <div className="overflow-auto scroll-thin max-h-80">
          {inPit.length === 0 ? <Empty>Keine Fahrzeuge in der Boxengasse.</Empty> : (
            <table className="tbl w-full text-xs">
              <thead><tr><th>Fahrer</th><th>Phase</th><th className="text-right">km/h</th><th>Reifen</th><th>Info</th></tr></thead>
              <tbody>
                {inPit.map((c) => (
                  <tr key={c.id}>
                    <td><DriverTag id={c.id} short /></td>
                    <td>{{ entry: 'Einfahrt', stop: 'Stopp', exit: 'Ausfahrt', drive: 'Drive-Through', queue: 'Wartet', none: '' }[c.pitPhase]}</td>
                    <td className={`mono text-right ${c.speed * 3.6 > lim + 0.5 ? 'text-red-400 font-bold' : ''}`}>{(c.speed * 3.6).toFixed(1)}</td>
                    <td><TyreBadge c={c.pitPlan?.compound ?? c.compound} /></td>
                    <td className="text-rc-muted">{c.pitPhase === 'stop' ? `${Math.max(0, c.pitTimer).toFixed(1)} s` : c.pitReason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {garage.length > 0 && <div className="text-[11px] text-rc-muted p-2">In der Garage: {garage.length} Fahrzeuge</div>}
        </div>
      </Panel>
      <Panel title="Speed-Trap Boxengasse">
        <div className="overflow-auto scroll-thin max-h-80">
          {speeds.length === 0 ? <Empty>Noch keine Messungen.</Empty> : (
            <table className="tbl w-full text-xs">
              <thead><tr><th>Zeit</th><th>Fahrer</th><th className="text-right">Max. km/h</th></tr></thead>
              <tbody>
                {speeds.map((e, i) => (
                  <tr key={i}><td className="mono">{fmtTod(s.tod0 + e.time)}</td><td><DriverTag id={e.carId} short /></td>
                    <td className={`mono text-right ${e.value > lim + 0.5 ? 'text-red-400 font-bold' : 'text-green-400'}`}>{e.value.toFixed(1)}</td></tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Panel>
      <Panel title="Boxenstopps & Ereignisse" className="xl:col-span-2">
        <div className="overflow-auto scroll-thin max-h-72">
          {events.length === 0 ? <Empty>Noch keine Boxenstopps.</Empty> : (
            <table className="tbl w-full text-xs">
              <thead><tr><th>Zeit</th><th>Fahrer</th><th>Ereignis</th></tr></thead>
              <tbody>{events.map((e, i) => <tr key={i}><td className="mono">{fmtTod(s.tod0 + e.time)}</td><td><DriverTag id={e.carId} /></td><td>{e.text}</td></tr>)}</tbody>
            </table>
          )}
        </div>
      </Panel>
      <Panel title="Boxengassen-Vorfälle">
        <div className="p-2 space-y-1.5 overflow-auto scroll-thin max-h-72">
          {pitInc.length === 0 && <Empty>Keine Vorfälle.</Empty>}
          {pitInc.map((i) => (
            <div key={i.id} className="rounded border border-rc-line p-2 text-xs">
              <div className="font-semibold">{INCIDENT_LABEL[i.type]}</div>
              <div className="text-rc-muted">{i.description}</div>
              <div className="flex gap-1 mt-1">
                <button className="btn btn-sm" disabled={i.status !== 'reported' && i.status !== 'noted'} onClick={act(() => sim.openInvestigation(i.id))}>Untersuchen</button>
                <span className="text-[10px] text-rc-muted self-center">Status: {i.status}</span>
              </div>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}
