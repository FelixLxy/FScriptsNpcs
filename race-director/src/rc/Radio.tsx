import { useState } from 'react';
import { Radio as RadioIcon, CheckCheck, Check, HardHat, Gavel, Users, ShieldAlert, Stethoscope, Wrench, CloudRain, ParkingSquare } from 'lucide-react';
import type { Sim } from '../sim/engine';
import type { RadioMsg, RadioSource } from '../sim/types';
import { fmtTod } from '../sim/results';
import { game } from '../store/game';
import { Panel } from '../components/ui';
import { useRaf } from './TrackMap';

export const SOURCE_INFO: Record<RadioSource, { label: string; icon: typeof HardHat; color: string }> = {
  marshal: { label: 'Streckenposten', icon: HardHat, color: '#ffd400' },
  stewards: { label: 'Stewards', icon: Gavel, color: '#c77dff' },
  team: { label: 'Teams', icon: Users, color: '#2f8cff' },
  safety: { label: 'Sicherheitsdienst', icon: ShieldAlert, color: '#ff8a00' },
  medical: { label: 'Medizin', icon: Stethoscope, color: '#ff4d6d' },
  technical: { label: 'Technische Kontrolle', icon: Wrench, color: '#9aa3b5' },
  weather: { label: 'Wetterdienst', icon: CloudRain, color: '#5ec8ff' },
  pitlane: { label: 'Boxengasse', icon: ParkingSquare, color: '#00d26a' },
};

const PRI_CLS: Record<RadioMsg['priority'], string> = {
  low: 'border-rc-line',
  normal: 'border-[#3a4150]',
  high: 'border-[#a37b00]',
  critical: 'border-[#c1120c] bg-[#2a0b0b]',
};

export function RadioMessage({ sim, m, compact = false }: { sim: Sim; m: RadioMsg; compact?: boolean }) {
  const info = SOURCE_INFO[m.source];
  const Icon = info.icon;
  return (
    <div className={`rounded border-l-4 border p-2 text-xs animate-slidein ${PRI_CLS[m.priority]} ${m.acknowledged ? 'opacity-55' : ''}`} style={{ borderLeftColor: info.color }}>
      <div className="flex items-center gap-2">
        <Icon size={13} style={{ color: info.color }} />
        <span className="font-bold" style={{ color: info.color }}>{m.from}</span>
        <span className="mono text-rc-muted ml-auto">{fmtTod(m.tod)}</span>
      </div>
      <div className={`mt-1 ${m.priority === 'critical' ? 'text-red-100 font-semibold' : 'text-gray-200'}`}>{m.text}</div>
      {m.actionTaken && <div className="mt-1 text-green-400">↳ {m.actionTaken}</div>}
      {!m.acknowledged && (
        <div className="flex flex-wrap gap-1 mt-1.5">
          {m.actions.slice(0, compact ? 4 : 8).map((a, i) => (
            <button key={i} className="btn btn-sm !px-1.5 !py-0.5 !text-[11px]" onClick={() => { sim.runAction(a.action); sim.acknowledge(m.id, a.label); game.emit(); }}>{a.label}</button>
          ))}
          <button className="btn btn-sm btn-green !px-1.5 !py-0.5 !text-[11px]" onClick={() => { sim.acknowledge(m.id); game.emit(); }}><Check size={11} />Bestätigen</button>
        </div>
      )}
    </div>
  );
}

export function RadioFeed({ sim, limit = 6 }: { sim: Sim; limit?: number }) {
  useRaf(4);
  const msgs = sim.s.radio.filter((m) => !m.acknowledged || sim.s.time - m.time < 30).slice(-limit).reverse();
  const unacked = sim.s.radio.filter((m) => !m.acknowledged && m.needsAck).length;
  return (
    <Panel title={<span className="flex items-center gap-2"><RadioIcon size={12} />Funk {unacked > 0 && <span className="chip bg-rc-red text-white">{unacked}</span>}</span>}
      right={<button className="text-[10px] text-rc-muted hover:text-white" onClick={() => { sim.ackAll(); game.emit(); }}>alle bestätigen</button>}>
      <div className="p-2 space-y-1.5 overflow-auto scroll-thin max-h-[42vh]">
        {msgs.length === 0 && <div className="text-xs text-rc-muted p-2">Funkkanal ruhig.</div>}
        {msgs.map((m) => <RadioMessage key={m.id} sim={sim} m={m} compact />)}
      </div>
    </Panel>
  );
}

export function RadioTab({ sim }: { sim: Sim }) {
  useRaf(3);
  const [src, setSrc] = useState<RadioSource | 'all'>('all');
  const [onlyOpen, setOnlyOpen] = useState(false);
  const all = sim.s.radio;
  const msgs = all.filter((m) => (src === 'all' || m.source === src) && (!onlyOpen || !m.acknowledged)).slice().reverse();
  return (
    <div className="grid lg:grid-cols-[240px_1fr] gap-3 h-full min-h-0">
      <Panel title="Kanäle">
        <div className="p-2 space-y-1">
          <button className={`btn btn-sm w-full !justify-start ${src === 'all' ? '!border-white' : ''}`} onClick={() => setSrc('all')}>Alle Kanäle <span className="ml-auto mono">{all.length}</span></button>
          {(Object.keys(SOURCE_INFO) as RadioSource[]).map((k) => {
            const I = SOURCE_INFO[k].icon;
            const open = all.filter((m) => m.source === k && !m.acknowledged).length;
            return (
              <button key={k} className={`btn btn-sm w-full !justify-start ${src === k ? '!border-white' : ''}`} onClick={() => setSrc(k)}>
                <I size={12} style={{ color: SOURCE_INFO[k].color }} />{SOURCE_INFO[k].label}
                {open > 0 && <span className="ml-auto chip bg-rc-red text-white">{open}</span>}
              </button>
            );
          })}
          <label className="flex items-center gap-2 text-xs mt-2 px-1"><input type="checkbox" checked={onlyOpen} onChange={(e) => setOnlyOpen(e.target.checked)} />Nur unbestätigte</label>
          <button className="btn btn-sm btn-green w-full mt-2" onClick={() => { sim.ackAll(); game.emit(); }}><CheckCheck size={13} />Alle bestätigen</button>
        </div>
      </Panel>
      <Panel title={`Funkprotokoll (${msgs.length})`} className="min-h-0" bodyClass="overflow-auto scroll-thin p-2 space-y-1.5 flex-1">
        {msgs.length === 0 && <div className="text-sm text-rc-muted p-4">Keine Meldungen.</div>}
        {msgs.map((m) => <RadioMessage key={m.id} sim={sim} m={m} />)}
      </Panel>
    </div>
  );
}
