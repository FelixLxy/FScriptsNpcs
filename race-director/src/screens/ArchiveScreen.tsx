import { Trash2, Eye } from 'lucide-react';
import { ScreenShell } from '../components/Shell';
import { useGame, trackName } from '../store/game';
import { Empty, Panel, ScoreBar, useConfirm } from '../components/ui';
import { driverById } from '../data/teams';
import { grade, SCORE_LABEL } from '../sim/scoring';
import { ResultTable } from '../rc/SessionResults';
import ProtocolView from '../rc/Protocol';
import { PENALTY_LABEL } from '../sim/incidents';
import { fmtLap } from '../sim/results';
import { storage } from '../store/persist';

export default function ArchiveScreen() {
  const g = useGame();
  const { ask, node } = useConfirm();
  const sel = g.archive.find((a) => a.id === g.archiveSel) ?? null;
  const select = (id: string | null) => { g.archiveSel = id; g.emit(); };
  const del = (id: string) => { g.archive = g.archive.filter((a) => a.id !== id); storage.saveArchive(g.archive); if (g.archiveSel === id) g.archiveSel = null; g.emit(); };
  return (
    <ScreenShell title="Rennarchiv">
      <div className="grid lg:grid-cols-[360px_1fr] gap-4">
        <Panel title={`Archivierte Wochenenden (${g.archive.length})`}>
          <div className="p-2 space-y-1.5 max-h-[78vh] overflow-auto scroll-thin">
            {g.archive.length === 0 && <Empty>Noch keine abgeschlossenen Rennwochenenden.</Empty>}
            {g.archive.map((a) => (
              <div key={a.id} className={`rounded border p-2 text-sm cursor-pointer ${sel?.id === a.id ? 'border-white bg-[#1b1f28]' : 'border-rc-line hover:border-[#3a404d]'}`} onClick={() => select(a.id)}>
                <div className="flex items-center gap-2">
                  <span className="font-bold flex-1 truncate">{trackName(a.trackId)}</span>
                  {a.weekendScore !== null && <span className="mono font-bold" style={{ color: grade(a.weekendScore).color }}>{a.weekendScore}</span>}
                </div>
                <div className="text-xs text-rc-muted">{new Date(a.date).toLocaleString('de-DE')} · {a.mode === 'career' ? 'Karriere' : a.mode === 'championship' ? 'Meisterschaft' : 'Einzel'}{a.round ? ` R${a.round}` : ''}</div>
                <div className="text-xs">Sieger: {a.raceRows[0] ? driverById(a.raceRows[0].carId).name : '—'}</div>
              </div>
            ))}
          </div>
        </Panel>
        <div className="space-y-4 min-w-0">
          {!sel ? <Panel title="Details"><Empty><Eye className="inline mr-1" size={14} />Wochenende auswählen.</Empty></Panel> : (
            <>
              <Panel title={`${trackName(sel.trackId)} · ${new Date(sel.date).toLocaleDateString('de-DE')}`} right={<button className="btn btn-sm btn-red" onClick={() => ask('Eintrag löschen?', () => del(sel.id))}><Trash2 size={12} />Löschen</button>}>
                <div className="p-4 grid md:grid-cols-3 gap-4">
                  <div>
                    <div className="text-xs uppercase tracking-widest text-rc-muted">Gesamtbewertung</div>
                    <div className="text-5xl font-black mono" style={{ color: sel.weekendScore !== null ? grade(sel.weekendScore).color : undefined }}>{sel.weekendScore ?? '—'}</div>
                    <div className="text-sm text-rc-muted mt-1">{sel.totalLaps} Runden{sel.abandoned ? ' · ABGEBROCHEN' : ''} · {sel.incidents} Vorfälle · {sel.penalties.length} Strafen</div>
                    {sel.fastestLap && <div className="text-sm mt-1">Schnellste Runde: <span className="text-[#c77dff]">{fmtLap(sel.fastestLap.time)}</span> ({driverById(sel.fastestLap.carId).short})</div>}
                  </div>
                  <div className="md:col-span-2 grid sm:grid-cols-2 gap-2">
                    {sel.raceScore ? (Object.keys(SCORE_LABEL) as (keyof typeof SCORE_LABEL)[]).map((k) => <ScoreBar key={k} label={SCORE_LABEL[k]} value={sel.raceScore![k]} />) : <Empty>Rennen ohne Bewertung.</Empty>}
                  </div>
                </div>
              </Panel>
              {sel.raceRows.length > 0 && <Panel title="Rennergebnis"><div className="overflow-auto scroll-thin"><ResultTable res={{ type: 'RACE', rows: sel.raceRows, fastestLap: sel.fastestLap, score: null, assisted: false }} race /></div></Panel>}
              {sel.penalties.length > 0 && (
                <Panel title="Strafen des Wochenendes">
                  <table className="tbl w-full text-xs"><thead><tr><th>Session</th><th>Fahrer</th><th>Strafe</th><th>Grund</th></tr></thead>
                    <tbody>{sel.penalties.map((p) => <tr key={p.id}><td>{p.session}</td><td>#{driverById(p.carId).number} {driverById(p.carId).name}</td><td>{PENALTY_LABEL[p.type]}</td><td className="whitespace-normal">{p.reason}</td></tr>)}</tbody></table>
                </Panel>
              )}
              <div className="h-[60vh]"><ProtocolView log={sel.log} title="Rennleitungs-Protokoll (Archiv)" fileName={`protokoll-${sel.trackId}-${sel.id}.txt`} /></div>
            </>
          )}
        </div>
      </div>
      {node}
    </ScreenShell>
  );
}
