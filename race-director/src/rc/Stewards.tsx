import { useEffect, useRef, useState } from 'react';
import { Gavel, Play, Pause, Search, Eye, MessageSquare, FileCheck2, XCircle, Video, Activity } from 'lucide-react';
import type { Sim } from '../sim/engine';
import type { Incident, PenaltyType } from '../sim/types';
import { INCIDENT_LABEL, PENALTY_LABEL } from '../sim/incidents';
import { driverById, teamById } from '../data/teams';
import { fmtTod } from '../sim/results';
import { pointAt } from '../sim/track';
import { game } from '../store/game';
import { DriverTag, Empty, Panel } from '../components/ui';
import { useRaf } from './TrackMap';
import { SESSION_SHORT } from '../sim/session';

const STATUS_LABEL: Record<Incident['status'], [string, string]> = {
  reported: ['GEMELDET', 'bg-[#4d3b00] text-yellow-200'],
  noted: ['NOTIERT', 'bg-[#20232b] text-gray-300'],
  investigation: ['UNTERSUCHUNG', 'bg-[#2d1650] text-purple-200'],
  decided: ['STRAFE', 'bg-[#4d0d0d] text-red-200'],
  nfa: ['KEINE MASSN.', 'bg-[#06301a] text-green-300'],
};

const RACE_PENALTIES: PenaltyType[] = ['warning', 'time5', 'time10', 'drive_through', 'stop_go', 'time_post', 'grid', 'dsq', 'exclusion'];
const TIMED_PENALTIES: PenaltyType[] = ['warning', 'grid', 'dsq', 'exclusion'];

export default function StewardsTab({ sim }: { sim: Sim }) {
  useRaf(3);
  const s = sim.s;
  const [filter, setFilter] = useState<'open' | 'steward' | 'all'>('open');
  const [sel, setSel] = useState<string | null>(null);
  const list = s.incidents.filter((i) => (filter === 'all' ? true : filter === 'steward' ? i.stewardable : i.stewardable && (i.status === 'reported' || i.status === 'investigation'))).slice().reverse();
  const inc = s.incidents.find((i) => i.id === sel) ?? null;
  return (
    <div className="grid xl:grid-cols-[360px_1fr] gap-3 h-full min-h-0">
      <div className="flex flex-col gap-3 min-h-0">
        <Panel title={<span className="flex items-center gap-2"><Gavel size={12} />Vorfälle</span>} className="flex-1 min-h-0" bodyClass="flex flex-col min-h-0 flex-1">
          <div className="flex gap-1 p-2 border-b border-rc-line">
            {([['open', 'Offen'], ['steward', 'Strafwürdig'], ['all', 'Alle']] as const).map(([k, l]) => (
              <button key={k} className={`btn btn-sm flex-1 ${filter === k ? '!border-white' : ''}`} onClick={() => setFilter(k)}>{l}</button>
            ))}
          </div>
          <div className="overflow-auto scroll-thin flex-1 p-2 space-y-1.5">
            {list.length === 0 && <Empty>Keine Vorfälle in dieser Ansicht.</Empty>}
            {list.map((i) => (
              <button key={i.id} onClick={() => setSel(i.id)} className={`w-full text-left rounded border p-2 text-xs transition-colors ${sel === i.id ? 'border-white bg-[#1b1f28]' : 'border-rc-line hover:border-[#3a404d]'}`}>
                <div className="flex items-center gap-2">
                  <span className={`chip ${STATUS_LABEL[i.status][1]}`}>{STATUS_LABEL[i.status][0]}</span>
                  {!i.stewardable && <span className="chip bg-[#1b1e25] text-gray-400">INFO</span>}
                  <span className="mono text-rc-muted ml-auto">{fmtTod(i.tod)} · R{i.lap}</span>
                </div>
                <div className="font-semibold mt-1">{i.title}</div>
                <div className="text-rc-muted">{INCIDENT_LABEL[i.type]} · MS {i.sector + 1}{i.corner ? ` · T${i.corner}` : ''}</div>
              </button>
            ))}
          </div>
        </Panel>
        <DirectPenalty sim={sim} />
      </div>
      <div className="flex flex-col gap-3 min-h-0 overflow-auto scroll-thin">
        {inc ? <IncidentDetail key={inc.id} sim={sim} inc={inc} /> : <Panel title="Untersuchung"><Empty>Vorfall aus der Liste auswählen, um Details, Wiederholung, Telemetrie und Anhörungen zu sehen.</Empty></Panel>}
        <PenaltyList sim={sim} />
      </div>
    </div>
  );
}

function IncidentDetail({ sim, inc }: { sim: Sim; inc: Incident }) {
  const s = sim.s;
  const race = sim.isRace();
  const [carId, setCarId] = useState<string>(inc.carIds[0] ?? '');
  const [pen, setPen] = useState<PenaltyType | 'nfa'>('time5');
  const [secs, setSecs] = useState(10);
  const [note, setNote] = useState('');
  const open = inc.status === 'reported' || inc.status === 'noted';
  const investigating = inc.status === 'investigation';
  const done = inc.status === 'decided' || inc.status === 'nfa';
  const options = race ? RACE_PENALTIES : TIMED_PENALTIES;
  const decide = () => {
    sim.decide(inc.id, pen === 'nfa' ? null : carId, pen, pen === 'grid' ? secs : pen === 'time_post' ? secs : pen === 'stop_go' ? 10 : 0, note);
    game.emit();
  };
  return (
    <Panel title={<span className="flex items-center gap-2"><Search size={12} />Untersuchung · {inc.title}</span>} right={<span className={`chip ${STATUS_LABEL[inc.status][1]}`}>{STATUS_LABEL[inc.status][0]}</span>}>
      <div className="p-3 space-y-3">
        <div className="grid md:grid-cols-[1fr_auto] gap-3">
          <div>
            <div className="text-sm">{inc.description}</div>
            <div className="text-xs text-rc-muted mt-1 mono">{SESSION_SHORT[inc.session]} · {fmtTod(inc.tod)} · Runde {inc.lap} · Marshal-Sektor {inc.sector + 1}{inc.corner ? ` · Kurve ${inc.corner}` : ''}</div>
            <div className="flex flex-wrap gap-3 mt-2">
              {inc.carIds.map((id) => (
                <div key={id} className="panel px-2 py-1 text-xs">
                  <DriverTag id={id} />
                  <div className="text-rc-muted">{teamById(driverById(id).teamId).name} · Aggr. {Math.round(driverById(id).aggression * 100)}</div>
                </div>
              ))}
            </div>
          </div>
          <div className="flex md:flex-col gap-1">
            <button className="btn btn-sm" disabled={!open || !inc.stewardable} onClick={() => { sim.openInvestigation(inc.id); game.emit(); }}><Search size={12} />Untersuchung eröffnen</button>
            <button className="btn btn-sm" disabled={inc.status !== 'reported'} onClick={() => { sim.noteIncident(inc.id); game.emit(); }}><FileCheck2 size={12} />Notieren (keine Unters.)</button>
            <button className="btn btn-sm btn-red" disabled={done && !!inc.meta.closed} onClick={() => { sim.closeInvestigation(inc.id); game.emit(); }}><XCircle size={12} />Untersuchung schließen</button>
          </div>
        </div>
        <div className="grid lg:grid-cols-2 gap-3">
          <div className="panel">
            <div className="panel-h"><span className="flex items-center gap-1"><Video size={12} />Wiederholung</span></div>
            <ReplayViewer sim={sim} inc={inc} />
          </div>
          <div className="panel">
            <div className="panel-h"><span className="flex items-center gap-1"><Activity size={12} />Telemetrie</span></div>
            <TelemetryChart inc={inc} />
          </div>
        </div>
        {inc.stewardable && (
          <div className="grid lg:grid-cols-2 gap-3">
            <div className="panel">
              <div className="panel-h"><span className="flex items-center gap-1"><Eye size={12} />Beweise</span>
                <button className="btn btn-sm !py-0" disabled={inc.revealed >= inc.evidence.length} onClick={() => { sim.revealEvidence(inc.id); game.emit(); }}>Alle Beweise sichten</button></div>
              <ul className="p-3 space-y-1.5 text-xs">
                {inc.evidence.slice(0, inc.revealed).map((e, i) => (
                  <li key={i} className="flex gap-2"><span className="chip bg-[#1b1e25] text-gray-300 shrink-0">{{ telemetry: 'TELEMETRIE', video: 'VIDEO', marshal: 'MARSHAL', gps: 'GPS', team: 'TEAM', tech: 'TECHNIK' }[e.kind]}</span><span>{e.text}</span></li>
                ))}
                {inc.revealed < inc.evidence.length && <li className="text-rc-muted italic">{inc.evidence.length - inc.revealed} weitere Beweismittel verfügbar.</li>}
              </ul>
            </div>
            <div className="panel">
              <div className="panel-h"><span className="flex items-center gap-1"><MessageSquare size={12} />Anhörung</span></div>
              <div className="p-3 space-y-2 text-xs">
                {Object.keys(inc.hearings).map((id) => (
                  <div key={id}>
                    <div className="flex items-center gap-2">
                      <DriverTag id={id} short />
                      {!inc.meta['heard_' + id] && <button className="btn btn-sm !py-0" onClick={() => { sim.hearDriver(inc.id, id); game.emit(); }}>Fahrer anhören</button>}
                    </div>
                    {inc.meta['heard_' + id] && <div className="mt-1 pl-3 border-l-2 border-[#3a4150] italic text-gray-300">„{inc.hearings[id]}“</div>}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
        {inc.stewardable && !done && (
          <div className="panel border-[#3a2d55]">
            <div className="panel-h"><span className="flex items-center gap-1"><Gavel size={12} />Entscheidung treffen</span>{!investigating && <span className="text-[10px] text-yellow-300 normal-case tracking-normal">Hinweis: ohne formale Untersuchung</span>}</div>
            <div className="p-3 grid md:grid-cols-4 gap-2 items-end text-xs">
              <label className="flex flex-col gap-1 text-rc-muted">Strafe
                <select className="input" value={pen} onChange={(e) => setPen(e.target.value as PenaltyType | 'nfa')}>
                  <option value="nfa">{PENALTY_LABEL.nfa}</option>
                  {options.map((p) => <option key={p} value={p}>{PENALTY_LABEL[p]}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-rc-muted">Fahrer
                <select className="input" value={carId} disabled={pen === 'nfa'} onChange={(e) => setCarId(e.target.value)}>
                  {inc.carIds.map((id) => <option key={id} value={id}>#{driverById(id).number} {driverById(id).name}</option>)}
                </select>
              </label>
              {(pen === 'time_post' || pen === 'grid') ? (
                <label className="flex flex-col gap-1 text-rc-muted">{pen === 'grid' ? 'Startplätze' : 'Sekunden'}
                  <input type="number" className="input" min={1} max={pen === 'grid' ? 20 : 120} value={secs} onChange={(e) => setSecs(Math.max(1, +e.target.value))} />
                </label>
              ) : <div />}
              <label className="flex flex-col gap-1 text-rc-muted">Begründung
                <input className="input" value={note} placeholder="optional" onChange={(e) => setNote(e.target.value)} />
              </label>
              <button className="btn btn-primary md:col-span-4" onClick={decide}><Gavel size={14} />Entscheidung verkünden</button>
            </div>
          </div>
        )}
        {done && inc.decision && (
          <div className="rounded border border-[#3a4150] p-3 text-sm">
            <div className="font-bold">Entscheidung: {inc.decision.penalty === 'nfa' ? PENALTY_LABEL.nfa : `${PENALTY_LABEL[inc.decision.penalty]}${inc.decision.penalty === 'time_post' ? ` (${inc.decision.seconds} s)` : inc.decision.penalty === 'grid' ? ` (${inc.decision.seconds} Plätze)` : ''} für #${driverById(inc.decision.carId!).number} ${driverById(inc.decision.carId!).name}`}</div>
            {inc.decision.text && <div className="text-rc-muted text-xs">Begründung: {inc.decision.text}</div>}
            <div className="text-xs text-rc-muted mt-1">Im offiziellen Rennprotokoll festgehalten {inc.decidedAt !== null ? `(${Math.round(inc.decidedAt - inc.time)} s nach dem Vorfall)` : ''}. Die Bewertung der Entscheidung erfolgt in der Auswertung.</div>
          </div>
        )}
      </div>
    </Panel>
  );
}

function ReplayViewer({ sim, inc }: { sim: Sim; inc: Incident }) {
  const frames = inc.replay;
  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(true);
  const raf = useRef(0);
  useEffect(() => {
    if (!playing || frames.length < 2) return;
    let last = performance.now();
    const f = (t: number) => {
      if (t - last > 120) { last = t; setIdx((i) => (i + 1) % frames.length); }
      raf.current = requestAnimationFrame(f);
    };
    raf.current = requestAnimationFrame(f);
    return () => cancelAnimationFrame(raf.current);
  }, [playing, frames.length]);
  const geo = sim.geo;
  if (frames.length < 2) return <Empty>Keine Videodaten für diesen Vorfall verfügbar.</Empty>;
  const fr = frames[Math.min(idx, frames.length - 1)];
  // follow camera: centre on the involved cars of the current frame
  const inv = fr.cars.filter((c) => inc.carIds.includes(c.id));
  let [cx, cy] = pointAt(geo, inc.pos);
  if (inv.length) {
    const pts = inv.map((c) => pointAt(geo, c.pos));
    cx = pts.reduce((a, p) => a + p[0], 0) / pts.length;
    cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
  }
  const box = [cx - 140, cy - 90, 280, 180];
  const [hx, hy] = pointAt(geo, inc.pos);
  return (
    <div className="p-2">
      <svg viewBox={box.join(' ')} className="w-full h-48 bg-[#08090b] rounded">
        <path d={geo.trackPath} fill="none" stroke="#2c323d" strokeWidth={22} />
        <path d={geo.trackPath} fill="none" stroke="#4a515e" strokeWidth={14} />
        <circle cx={hx} cy={hy} r={16} fill="none" stroke="#e10600" strokeDasharray="4 3" />
        {fr.cars.map((c) => {
          const [x, y] = pointAt(geo, c.pos);
          const d = driverById(c.id);
          const inv = inc.carIds.includes(c.id);
          return (
            <g key={c.id} transform={`translate(${x},${y})`}>
              <circle r={inv ? 6 : 4.5} fill={teamById(d.teamId).color} stroke={inv ? '#fff' : '#000'} strokeWidth={inv ? 1.5 : 1} />
              <text y={-9} fontSize={7} fill="#fff" textAnchor="middle" fontWeight={700}>{d.number}</text>
            </g>
          );
        })}
      </svg>
      <div className="flex items-center gap-2 mt-1">
        <button className="btn btn-sm" onClick={() => setPlaying((p) => !p)}>{playing ? <Pause size={12} /> : <Play size={12} />}</button>
        <input type="range" min={0} max={frames.length - 1} value={idx} onChange={(e) => { setPlaying(false); setIdx(+e.target.value); }} className="flex-1" />
        <span className="mono text-[11px] text-rc-muted w-16 text-right">{(fr.t - inc.time).toFixed(1)} s</span>
      </div>
    </div>
  );
}

function TelemetryChart({ inc }: { inc: Incident }) {
  const frames = inc.replay;
  if (frames.length < 2) return <Empty>Keine Telemetriedaten.</Empty>;
  const W = 400, H = 150;
  const t0 = frames[0].t, t1 = frames[frames.length - 1].t;
  const x = (t: number) => ((t - t0) / Math.max(0.1, t1 - t0)) * W;
  const y = (kmh: number) => H - 14 - (kmh / 340) * (H - 24);
  const series = inc.carIds.map((id) => {
    const pts: [number, number][] = [];
    const brakes: number[] = [];
    let prev: number | null = null;
    for (const f of frames) {
      const c = f.cars.find((q) => q.id === id);
      if (!c) continue;
      const kmh = c.speed * 3.6;
      pts.push([x(f.t), y(kmh)]);
      if (prev !== null && kmh < prev - 6) brakes.push(x(f.t));
      prev = kmh;
    }
    return { id, pts, brakes };
  });
  const atInc = x(inc.time);
  return (
    <div className="p-2">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-48 bg-[#08090b] rounded">
        {[100, 200, 300].map((v) => <g key={v}><line x1={0} x2={W} y1={y(v)} y2={y(v)} stroke="#1f232b" /><text x={2} y={y(v) - 2} fontSize={8} fill="#5b6270">{v} km/h</text></g>)}
        <line x1={atInc} x2={atInc} y1={0} y2={H} stroke="#e10600" strokeDasharray="3 3" />
        <text x={atInc + 3} y={10} fontSize={8} fill="#e10600">Vorfall</text>
        {series.map((sr) => {
          const col = teamById(driverById(sr.id).teamId).color;
          return (
            <g key={sr.id}>
              {sr.brakes.map((bx, i) => <rect key={i} x={bx - 2} y={H - 10} width={4} height={8} fill={col} opacity={0.6} />)}
              <polyline points={sr.pts.map((p) => p.join(',')).join(' ')} fill="none" stroke={col} strokeWidth={1.8} />
            </g>
          );
        })}
      </svg>
      <div className="flex flex-wrap gap-3 mt-1 text-[11px]">
        {series.map((sr) => {
          const d = driverById(sr.id);
          const f = frames.reduce((best, fr) => (Math.abs(fr.t - inc.time) < Math.abs(best.t - inc.time) ? fr : best), frames[0]);
          const c = f.cars.find((q) => q.id === sr.id);
          return <span key={sr.id} className="flex items-center gap-1"><span className="w-3 h-1" style={{ background: teamById(d.teamId).color }} />#{d.number}: {c ? `${Math.round(c.speed * 3.6)} km/h beim Vorfall` : '—'} · Bremsphasen {sr.brakes.length}</span>;
        })}
      </div>
    </div>
  );
}

function DirectPenalty({ sim }: { sim: Sim }) {
  const s = sim.s;
  const [carId, setCarId] = useState('');
  const [pen, setPen] = useState<PenaltyType>('warning');
  const [secs, setSecs] = useState(5);
  const [reason, setReason] = useState('');
  const options = sim.isRace() ? RACE_PENALTIES : TIMED_PENALTIES;
  return (
    <Panel title="Direkte Strafe / Verwarnung">
      <div className="p-2 grid grid-cols-2 gap-1.5 text-xs">
        <select className="input col-span-2" value={carId} onChange={(e) => setCarId(e.target.value)}>
          <option value="">— Fahrer wählen —</option>
          {s.cars.filter((c) => c.status !== 'dsq').map((c) => <option key={c.id} value={c.id}>#{driverById(c.id).number} {driverById(c.id).name}</option>)}
        </select>
        <select className="input" value={pen} onChange={(e) => setPen(e.target.value as PenaltyType)}>
          {options.map((p) => <option key={p} value={p}>{PENALTY_LABEL[p]}</option>)}
        </select>
        <input type="number" className="input" disabled={pen !== 'time_post' && pen !== 'grid'} value={secs} min={1} onChange={(e) => setSecs(Math.max(1, +e.target.value))} title="Sekunden / Startplätze" />
        <input className="input col-span-2" placeholder="Grund (z. B. unsportliches Verhalten)" value={reason} onChange={(e) => setReason(e.target.value)} />
        <button className="btn btn-sm btn-red col-span-2" disabled={!carId || !reason.trim()} onClick={() => { sim.issuePenalty(carId, pen, pen === 'stop_go' ? 10 : secs, reason.trim()); setReason(''); game.emit(); }}>Strafe aussprechen</button>
        <div className="col-span-2 text-[10px] text-rc-muted">Strafen ohne Untersuchung verstoßen gegen das Verfahren und werden in der Regelkonformität negativ bewertet.</div>
      </div>
    </Panel>
  );
}

function PenaltyList({ sim }: { sim: Sim }) {
  const s = sim.s;
  const list = [...s.penalties].reverse();
  return (
    <Panel title={`Ausgesprochene Strafen (${list.length})`}>
      <div className="overflow-auto scroll-thin max-h-72">
        {list.length === 0 ? <Empty>Noch keine Strafen.</Empty> : (
          <table className="tbl w-full text-xs">
            <thead><tr><th>Zeit</th><th>Fahrer</th><th>Strafe</th><th>Grund</th><th>Status</th></tr></thead>
            <tbody>
              {list.map((p) => (
                <tr key={p.id}>
                  <td className="mono">{fmtTod(s.tod0 + p.issuedAt)}</td>
                  <td><DriverTag id={p.carId} short /></td>
                  <td>{PENALTY_LABEL[p.type]}{p.type === 'time_post' ? ` ${p.seconds}s` : p.type === 'grid' ? ` ${p.seconds} Pl.` : ''}</td>
                  <td className="max-w-[260px] truncate" title={p.reason}>{p.reason}</td>
                  <td>{p.served ? <span className="text-green-400">vollzogen</span> : <span className="text-yellow-300">offen{p.serveDeadlineLap !== undefined && p.serveDeadlineLap < 9999 ? ` (bis Rd. ${p.serveDeadlineLap})` : ''}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </Panel>
  );
}
