import { useState } from 'react';
import { Download, Search } from 'lucide-react';
import type { LogCategory, LogEntry, SessionType } from '../sim/types';
import { LOG_CAT_LABEL } from '../sim/incidents';
import { fmtTod } from '../sim/results';
import { SESSION_SHORT } from '../sim/session';
import { Panel, Empty } from '../components/ui';

const CAT_COLOR: Record<string, string> = {
  session: '#9aa3b5', flag: '#ffd400', safety: '#ff9d00', incident: '#ff5a4f', stewards: '#c77dff', penalty: '#ff2d55',
  pit: '#00d26a', weather: '#5ec8ff', radio: '#2f8cff', tech: '#9aa3b5', result: '#ffffff',
};

export function downloadText(name: string, text: string) {
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export default function ProtocolView({ log, title = 'Offizielles Rennleitungs-Protokoll', fileName = 'rennprotokoll.txt' }: { log: LogEntry[]; title?: string; fileName?: string }) {
  const [cats, setCats] = useState<Set<LogCategory>>(new Set());
  const [sess, setSess] = useState<SessionType | 'all'>('all');
  const [q, setQ] = useState('');
  const [onlyImp, setOnlyImp] = useState(false);
  const sessions = Array.from(new Set(log.map((l) => l.session)));
  const filtered = log.filter((l) => (cats.size === 0 || cats.has(l.cat)) && (sess === 'all' || l.session === sess) && (!onlyImp || l.important) && (!q || l.text.toLowerCase().includes(q.toLowerCase())));
  const toggle = (c: LogCategory) => { const n = new Set(cats); if (n.has(c)) n.delete(c); else n.add(c); setCats(n); };
  const exportTxt = () => downloadText(fileName, filtered.map((l) => `${SESSION_SHORT[l.session].padEnd(6)} ${fmtTod(l.tod)}  R${String(l.lap).padStart(2)}  [${LOG_CAT_LABEL[l.cat]}] ${l.text}`).join('\n'));
  return (
    <Panel title={title} right={<button className="btn btn-sm" onClick={exportTxt}><Download size={12} />Export (.txt)</button>} className="h-full" bodyClass="flex flex-col min-h-0 flex-1">
      <div className="p-2 border-b border-rc-line flex flex-wrap gap-1.5 items-center">
        <div className="relative">
          <Search size={13} className="absolute left-2 top-2 text-rc-muted" />
          <input className="input !pl-7 !py-1 w-48" placeholder="Suchen…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="input !py-1" value={sess} onChange={(e) => setSess(e.target.value as SessionType | 'all')}>
          <option value="all">Alle Sessions</option>
          {sessions.map((s) => <option key={s} value={s}>{SESSION_SHORT[s]}</option>)}
        </select>
        {(Object.keys(LOG_CAT_LABEL) as LogCategory[]).map((c) => (
          <button key={c} onClick={() => toggle(c)} className={`chip border ${cats.has(c) ? 'border-white' : 'border-transparent'} bg-[#1b1e25]`} style={{ color: CAT_COLOR[c] }}>{LOG_CAT_LABEL[c]}</button>
        ))}
        <label className="flex items-center gap-1 text-xs ml-auto"><input type="checkbox" checked={onlyImp} onChange={(e) => setOnlyImp(e.target.checked)} />Nur wichtige</label>
      </div>
      <div className="overflow-auto scroll-thin flex-1 min-h-[200px]">
        {filtered.length === 0 ? <Empty>Keine Einträge.</Empty> : (
          <table className="tbl w-full text-xs">
            <thead className="sticky top-0 bg-rc-panel"><tr><th>Session</th><th>Uhrzeit</th><th>Rd.</th><th>Kategorie</th><th>Eintrag</th></tr></thead>
            <tbody>
              {filtered.map((l) => (
                <tr key={l.id}>
                  <td className="mono">{SESSION_SHORT[l.session]}</td>
                  <td className="mono">{fmtTod(l.tod)}</td>
                  <td className="mono">{l.lap}</td>
                  <td><span className="chip bg-[#1b1e25]" style={{ color: CAT_COLOR[l.cat] }}>{LOG_CAT_LABEL[l.cat]}</span></td>
                  <td className={`whitespace-normal ${l.important ? 'font-semibold text-white' : 'text-gray-300'}`}>{l.text}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </Panel>
  );
}
