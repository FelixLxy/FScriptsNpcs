import React, { useState } from 'react';
import type { CarState, Compound, GlobalMode } from '../sim/types';
import { driverById, teamById } from '../data/teams';
import { COMPOUND_INFO } from '../sim/weather';
import { MODE_LABEL } from '../sim/engine';
import { X } from 'lucide-react';

export function Panel({ title, right, children, className = '', bodyClass = '' }: { title?: React.ReactNode; right?: React.ReactNode; children: React.ReactNode; className?: string; bodyClass?: string }) {
  return (
    <section className={`panel flex flex-col min-h-0 ${className}`}>
      {title !== undefined && (
        <div className="panel-h">
          <span className="flex items-center gap-2"><span className="w-1 h-3 bg-rc-red inline-block" />{title}</span>
          {right}
        </div>
      )}
      <div className={`min-h-0 ${bodyClass}`}>{children}</div>
    </section>
  );
}

export type FlagKind = 'green' | 'yellow' | 'double_yellow' | 'red' | 'blue' | 'white' | 'bw' | 'black' | 'bo' | 'chequered';

export function FlagIcon({ kind, size = 22 }: { kind: FlagKind; size?: number }) {
  const w = size * 1.4, h = size;
  const common = { width: w, height: h, viewBox: '0 0 28 20' };
  switch (kind) {
    case 'green': return <svg {...common}><rect width="28" height="20" rx="2" fill="#00c25a" /></svg>;
    case 'yellow': return <svg {...common}><rect width="28" height="20" rx="2" fill="#ffd400" /></svg>;
    case 'double_yellow': return <svg {...common}><rect width="13" height="20" rx="2" fill="#ffd400" /><rect x="15" width="13" height="20" rx="2" fill="#ffd400" /></svg>;
    case 'red': return <svg {...common}><rect width="28" height="20" rx="2" fill="#e10600" /></svg>;
    case 'blue': return <svg {...common}><rect width="28" height="20" rx="2" fill="#2f8cff" /><path d="M0 14 L28 6" stroke="#fff" strokeWidth="1.2" opacity=".5" /></svg>;
    case 'white': return <svg {...common}><rect width="28" height="20" rx="2" fill="#f4f4f4" /></svg>;
    case 'bw': return <svg {...common}><rect width="28" height="20" rx="2" fill="#f4f4f4" /><path d="M0 0 L28 0 L0 20 Z" fill="#111" /><rect width="28" height="20" rx="2" fill="none" stroke="#666" /></svg>;
    case 'black': return <svg {...common}><rect width="28" height="20" rx="2" fill="#050505" stroke="#666" /></svg>;
    case 'bo': return <svg {...common}><rect width="28" height="20" rx="2" fill="#050505" stroke="#666" /><circle cx="14" cy="10" r="6" fill="#ff7a00" /></svg>;
    case 'chequered': {
      const cells = [];
      for (let y = 0; y < 4; y++) for (let x = 0; x < 6; x++) if ((x + y) % 2 === 0) cells.push(<rect key={`${x}-${y}`} x={x * 4.67} y={y * 5} width="4.67" height="5" fill="#111" />);
      return <svg {...common}><rect width="28" height="20" rx="2" fill="#f4f4f4" />{cells}</svg>;
    }
  }
}

export function TyreBadge({ c, age }: { c: Compound; age?: number }) {
  const info = COMPOUND_INFO[c];
  return (
    <span className="inline-flex items-center gap-1">
      <span className="inline-flex items-center justify-center w-5 h-5 rounded-full text-[10px] font-black border-2" style={{ borderColor: info.color, color: info.color, background: '#0b0b0b' }} title={info.name}>{c}</span>
      {age !== undefined && <span className="mono text-[11px] text-rc-muted">{age}</span>}
    </span>
  );
}

export function DriverTag({ id, showName = true, short = false }: { id: string; showName?: boolean; short?: boolean }) {
  const d = driverById(id);
  const t = teamById(d.teamId);
  return (
    <span className="inline-flex items-center gap-1.5 min-w-0">
      <span className="w-1 h-4 rounded-sm shrink-0" style={{ background: t.color }} />
      <span className="mono text-xs font-bold w-6 text-right shrink-0">{d.number}</span>
      {showName && <span className="truncate font-semibold">{short ? d.short : d.name}</span>}
    </span>
  );
}

const STATUS_STYLE: Record<string, [string, string]> = {
  running: ['', ''], pit: ['PIT', 'bg-[#1d3557] text-blue-200'], spun: ['DREHER', 'bg-[#4d3b00] text-yellow-200'],
  slow: ['LANGSAM', 'bg-[#4d2a00] text-orange-200'], stopped: ['OUT', 'bg-[#3b0d0d] text-red-300'], retired: ['OUT', 'bg-[#3b0d0d] text-red-300'],
  finished: ['ZIEL', 'bg-[#1e1e1e] text-gray-100'], dsq: ['DSQ', 'bg-black text-red-400 border border-red-800'], garage: ['BOX', 'bg-[#20232b] text-gray-400'],
  grid: ['GRID', 'bg-[#20232b] text-gray-300'],
};
export function StatusChip({ c }: { c: CarState }) {
  const [txt, cls] = STATUS_STYLE[c.status] ?? ['', ''];
  if (!txt) return null;
  return <span className={`chip ${cls}`}>{txt}</span>;
}

export function modeColor(m: GlobalMode) {
  switch (m) {
    case 'green': return '#00c25a';
    case 'vsc': case 'vsc_ending': case 'fcy': case 'sc': case 'sc_in': return '#ffd400';
    case 'red': return '#e10600';
    case 'chequered': return '#f4f4f4';
    default: return '#8b93a3';
  }
}

export function ModeBanner({ mode, small = false }: { mode: GlobalMode; small?: boolean }) {
  const col = modeColor(mode);
  const flashing = mode === 'red' || mode === 'sc' || mode === 'vsc' || mode === 'fcy';
  return (
    <div className={`flex items-center gap-2 rounded px-3 ${small ? 'py-1' : 'py-1.5'} font-black tracking-widest uppercase text-sm ${flashing ? 'animate-flash' : ''}`}
      style={{ background: col + '22', border: `1px solid ${col}`, color: col }}>
      {mode === 'chequered' ? <FlagIcon kind="chequered" size={14} /> : <span className="w-2.5 h-2.5 rounded-full" style={{ background: col }} />}
      {MODE_LABEL[mode]}
    </div>
  );
}

export function Modal({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" onMouseDown={onClose}>
      <div className={`panel w-full ${wide ? 'max-w-5xl' : 'max-w-lg'} max-h-[92vh] flex flex-col shadow-2xl`} onMouseDown={(e) => e.stopPropagation()}>
        <div className="panel-h">
          <span className="flex items-center gap-2"><span className="w-1 h-3 bg-rc-red inline-block" />{title}</span>
          <button className="text-rc-muted hover:text-white" onClick={onClose} aria-label="Schließen"><X size={16} /></button>
        </div>
        <div className="p-4 overflow-auto scroll-thin">{children}</div>
      </div>
    </div>
  );
}

export function useConfirm() {
  const [state, setState] = useState<{ text: string; action: () => void } | null>(null);
  const ask = (text: string, action: () => void, enabled = true) => (enabled ? setState({ text, action }) : action());
  const node = state ? (
    <Modal title="Bestätigung" onClose={() => setState(null)}>
      <p className="mb-4">{state.text}</p>
      <div className="flex justify-end gap-2">
        <button className="btn" onClick={() => setState(null)}>Abbrechen</button>
        <button className="btn btn-primary" onClick={() => { state.action(); setState(null); }}>Bestätigen</button>
      </div>
    </Modal>
  ) : null;
  return { ask, node };
}

export function ScoreBar({ label, value }: { label: string; value: number }) {
  const col = value >= 80 ? '#00d26a' : value >= 65 ? '#ffd400' : value >= 50 ? '#ff8a00' : '#e10600';
  return (
    <div>
      <div className="flex justify-between text-xs mb-1"><span className="text-rc-muted uppercase tracking-wider">{label}</span><span className="mono font-bold" style={{ color: col }}>{value}</span></div>
      <div className="h-2 bg-[#0d0f13] rounded overflow-hidden"><div className="h-full rounded transition-all" style={{ width: `${value}%`, background: col }} /></div>
    </div>
  );
}

export function Stat({ label, value, sub }: { label: string; value: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="panel px-3 py-2">
      <div className="text-[10px] uppercase tracking-widest text-rc-muted">{label}</div>
      <div className="text-xl font-bold mono">{value}</div>
      {sub && <div className="text-[11px] text-rc-muted">{sub}</div>}
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="text-sm text-rc-muted italic p-4 text-center">{children}</div>;
}
