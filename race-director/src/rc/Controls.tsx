import { useState } from 'react';
import { AlertTriangle, Ambulance, CarFront, Flag, Pause, Play, Square, RotateCcw, Truck, Minus, Plus, Ban, Bot, Timer } from 'lucide-react';
import type { Sim } from '../sim/engine';
import { globalLevel, LEVEL_NAME } from '../sim/engine';
import { game } from '../store/game';
import { FlagIcon, Panel, type FlagKind, useConfirm, DriverTag } from '../components/ui';
import { driverById } from '../data/teams';
import { fmtClock } from '../sim/results';
import type { SectorFlag } from '../sim/types';
import { useRaf } from './TrackMap';

const act = (f: () => void) => () => { f(); game.emit(); };

export function SessionControl({ sim }: { sim: Sim }) {
  useRaf(4);
  const s = sim.s;
  const { ask, node } = useConfirm();
  const conf = game.settings.confirmCritical;
  const race = sim.isRace();
  const [lapsInput, setLapsInput] = useState<string>('');
  return (
    <Panel title={race ? 'Rennsteuerung' : 'Session-Steuerung'}>
      <div className="p-3 space-y-3">
        <div className="grid grid-cols-2 gap-2">
          {s.phase === 'pre' && (
            <button className="btn btn-green col-span-2 py-2" onClick={act(() => sim.startSession())}><Play size={14} />{race ? 'Formationsrunde starten' : 'Session starten'}</button>
          )}
          {s.phase === 'running' && <button className="btn" onClick={act(() => sim.pause())}><Pause size={14} />Pausieren</button>}
          {s.phase === 'paused' && <button className="btn btn-green" onClick={act(() => sim.resume())}><Play size={14} />Fortsetzen</button>}
          {(s.phase === 'running' || s.phase === 'paused') && (
            <button className="btn btn-red" onClick={() => ask(race ? 'Rennen jetzt beenden? Das Ergebnis wird nach aktuellen Positionen gewertet.' : 'Session jetzt beenden?', act(() => sim.endSession()), conf)}><Square size={14} />{race ? 'Rennen beenden' : 'Session beenden'}</button>
          )}
          {race && s.mode === 'grid' && s.phase === 'running' && (
            <button className="btn btn-green col-span-2" onClick={act(() => sim.releaseStart())}><Flag size={14} />Startfreigabe (Ampel)</button>
          )}
          {race && (s.mode === 'lights' || s.mode === 'formation') && (
            <button className="btn btn-yellow col-span-2" onClick={act(() => sim.abortStart())}><Ban size={14} />Start abbrechen (Extra-Formationsrunde)</button>
          )}
          {race && s.mode === 'red' && (
            <>
              <button className="btn btn-green" onClick={act(() => sim.restart('standing'))}><RotateCcw size={14} />Neustart stehend</button>
              <button className="btn btn-yellow" onClick={act(() => sim.restart('rolling'))}><CarFront size={14} />Neustart hinter SC</button>
            </>
          )}
          {!race && s.mode === 'red' && (
            <button className="btn btn-green col-span-2" onClick={act(() => sim.restart('resume'))}><RotateCcw size={14} />Session fortsetzen (Boxenausfahrt grün)</button>
          )}
          {race && s.lightsOutAt !== null && s.phase !== 'finished' && (
            <button className="btn btn-red col-span-2" onClick={() => ask('RENNABBRUCH: Das Rennen wird endgültig abgebrochen und nach der letzten vollständigen Runde gewertet (ggf. reduzierte Punkte). Fortfahren?', act(() => sim.abandonRace()), true)}>
              <AlertTriangle size={14} />Rennabbruch
            </button>
          )}
        </div>
        {race ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span className="text-rc-muted">Rundenanzahl</span>
              <span className="flex items-center gap-1">
                <button className="btn btn-sm" onClick={act(() => sim.setLaps(s.totalLaps - 1))}><Minus size={12} /></button>
                <input className="input w-14 text-center mono !py-0.5" value={lapsInput !== '' ? lapsInput : String(s.totalLaps)} onChange={(e) => setLapsInput(e.target.value.replace(/\D/g, ''))}
                  onBlur={() => { if (lapsInput) sim.setLaps(+lapsInput); setLapsInput(''); game.emit(); }} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
                <button className="btn btn-sm" onClick={act(() => sim.setLaps(s.totalLaps + 1))}><Plus size={12} /></button>
              </span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-rc-muted flex items-center gap-1"><Timer size={13} />Renndauer</span>
              <span className="mono">{fmtClock(s.raceTime)} / {fmtClock(s.raceTimeLimit)}</span>
            </div>
            <div className="flex gap-1 justify-end">
              <button className="btn btn-sm" onClick={act(() => sim.adjustTime(-300))}>−5 min Limit</button>
              <button className="btn btn-sm" onClick={act(() => sim.adjustTime(300))}>+5 min Limit</button>
              <button className="btn btn-sm" disabled={s.lightsOutAt === null || s.chequeredAt !== null} onClick={() => ask('Zielflagge am Ende der aktuellen Runde zeigen (Rennen verkürzen)?', act(() => sim.showChequered()), conf)}><FlagIcon kind="chequered" size={10} />Ziel</button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between text-sm">
            <span className="text-rc-muted">Sessionzeit</span>
            <span className="flex items-center gap-1">
              <button className="btn btn-sm" onClick={act(() => sim.adjustTime(-60))}>−1 min</button>
              <span className="mono w-14 text-center">{fmtClock(s.clock)}</span>
              <button className="btn btn-sm" onClick={act(() => sim.adjustTime(60))}>+1 min</button>
            </span>
          </div>
        )}
        {s.phase !== 'finished' && (
          <button className="btn btn-sm w-full" onClick={() => ask('Session an den stellvertretenden Rennleiter übergeben und schnell simulieren? Diese Session wird NICHT bewertet.', () => game.simulateSession(), true)}>
            <Bot size={13} />Session vom Assistenten simulieren lassen
          </button>
        )}
      </div>
      {node}
    </Panel>
  );
}

export function NeutralizationPanel({ sim }: { sim: Sim }) {
  useRaf(4);
  const s = sim.s;
  const { ask, node } = useConfirm();
  const conf = game.settings.confirmCritical;
  const race = sim.isRace();
  const can = sim.canNeutralize();
  const sc = s.sc;
  return (
    <Panel title="Safety Car & Neutralisierung">
      <div className="p-3 space-y-2">
        <div className={`rounded border px-3 py-2 text-sm ${sc.active ? 'border-[#ff9d00] bg-[#2b1d00]' : s.mode === 'vsc' || s.mode === 'vsc_ending' || s.mode === 'fcy' ? 'border-[#ffd400] bg-[#2b2600]' : 'border-rc-line'}`}>
          <div className="flex items-center justify-between">
            <span className="font-bold flex items-center gap-2"><CarFront size={14} />Safety Car</span>
            <span className="mono text-xs">{sc.active ? (sc.phase === 'in_this_lap' ? 'IN THIS LAP' : 'AUF DER STRECKE') : 'IN DER BOX'}</span>
          </div>
          {sc.active && <div className="text-xs text-rc-muted mt-1">Seit {Math.round(s.time - sc.deployedAt)} s · {sc.lapsLed} Runde(n) geführt · Überrundete: {sc.lappedMayOvertake ? 'frei' : 'gesperrt'}</div>}
          {(s.mode === 'vsc' || s.mode === 'vsc_ending' || s.mode === 'fcy') && <div className="text-xs mt-1 text-yellow-200">{s.mode === 'fcy' ? 'Full Course Yellow – 80 km/h' : s.mode === 'vsc' ? 'VSC aktiv – Delta-Zeit einhalten' : `VSC endet in ${Math.max(0, Math.ceil((s.vscEndAt ?? 0) - s.time))} s`}</div>}
        </div>
        <div className="grid grid-cols-2 gap-2">
          {s.mode !== 'vsc' ? (
            <button className="btn btn-yellow" disabled={!can || s.mode === 'sc' || s.mode === 'sc_in' || s.mode === 'fcy'} onClick={act(() => sim.deployVSC())}>VSC aktivieren</button>
          ) : (
            <button className="btn btn-green" onClick={act(() => sim.endVSC())}>VSC beenden</button>
          )}
          {s.mode !== 'fcy' ? (
            <button className="btn btn-yellow" disabled={!can || s.mode === 'sc' || s.mode === 'sc_in' || s.mode === 'vsc'} onClick={act(() => sim.deployFCY())}>Full Course Yellow</button>
          ) : (
            <button className="btn btn-green" onClick={act(() => sim.endVSC())}>FCY beenden</button>
          )}
          {race && (s.mode !== 'sc' && s.mode !== 'sc_in' ? (
            <button className="btn btn-yellow" disabled={!can} onClick={act(() => sim.deploySC())}><CarFront size={14} />Safety Car einsetzen</button>
          ) : (
            <button className="btn btn-green" disabled={s.mode === 'sc_in'} onClick={act(() => sim.recallSC())}>SC zurückrufen</button>
          ))}
          {race && <button className="btn btn-sm" disabled={!(s.mode === 'sc' || s.mode === 'sc_in') || sc.lappedMayOvertake} onClick={act(() => sim.allowUnlapping())}>Überrundete vorbei</button>}
          <button className="btn btn-red col-span-2 py-2" disabled={s.mode === 'red' || s.phase === 'pre' || s.phase === 'finished' || s.mode === 'chequered'}
            onClick={() => ask(s.mode === 'formation' || s.mode === 'lights' || s.mode === 'grid' ? 'Start abbrechen?' : 'ROTE FLAGGE: Session unterbrechen? Alle Fahrzeuge fahren in die Boxengasse.', act(() => sim.redFlag()), conf)}>
            <FlagIcon kind="red" size={12} />ROTE FLAGGE
          </button>
        </div>
      </div>
      {node}
    </Panel>
  );
}

const FLAGS: { kind: FlagKind; label: string; target: 'sector' | 'driver' | 'global' }[] = [
  { kind: 'green', label: 'Grün', target: 'sector' },
  { kind: 'yellow', label: 'Gelb', target: 'sector' },
  { kind: 'double_yellow', label: 'Doppelt Gelb', target: 'sector' },
  { kind: 'white', label: 'Weiß', target: 'sector' },
  { kind: 'red', label: 'Rot', target: 'global' },
  { kind: 'blue', label: 'Blau', target: 'driver' },
  { kind: 'bw', label: 'Schwarz-Weiß', target: 'driver' },
  { kind: 'black', label: 'Schwarz', target: 'driver' },
  { kind: 'bo', label: 'Schwarz-Orange', target: 'driver' },
  { kind: 'chequered', label: 'Zielflagge', target: 'global' },
];

export function FlagPanel({ sim, preselectDriver }: { sim: Sim; preselectDriver?: string | null }) {
  useRaf(3);
  const s = sim.s;
  const { ask, node } = useConfirm();
  const latestHaz = [...s.hazards].reverse().find((h) => h.clearedAt === null);
  const [sector, setSector] = useState<number | 'all'>(latestHaz ? latestHaz.sector : 0);
  const [driver, setDriver] = useState<string>(preselectDriver ?? '');
  const drivers = s.cars.filter((c) => ['running', 'slow', 'spun', 'pit'].includes(c.status));
  const drv = preselectDriver && drivers.some((c) => c.id === preselectDriver) && !driver ? preselectDriver : driver;
  const fire = (f: typeof FLAGS[number]) => {
    if (f.target === 'sector') {
      const flag = f.kind as SectorFlag;
      if (sector === 'all') {
        if (flag === 'green') sim.greenFlag(); else for (let i = 0; i < s.sectorFlags.length; i++) sim.setSectorFlag(i, flag);
      } else sim.setSectorFlag(sector, flag);
    } else if (f.target === 'driver') {
      if (!drv) return;
      if (f.kind === 'black') { ask(`Schwarze Flagge für #${driverById(drv).number} ${driverById(drv).name}? Der Fahrer wird disqualifiziert.`, act(() => sim.driverFlag(drv, 'black'))); return; }
      sim.driverFlag(drv, f.kind as 'blue' | 'bw' | 'bo');
    } else if (f.kind === 'red') { ask('ROTE FLAGGE auslösen?', act(() => sim.redFlag()), game.settings.confirmCritical); return; }
    else if (f.kind === 'chequered') { ask('Zielflagge zeigen (Session/Rennen beenden)?', act(() => sim.showChequered()), game.settings.confirmCritical); return; }
    game.emit();
  };
  return (
    <Panel title="Flaggensteuerung">
      <div className="p-3 space-y-2">
        <div className="grid grid-cols-2 gap-2">
          <label className="text-[10px] uppercase tracking-wider text-rc-muted">Streckenabschnitt
            <select className="input w-full mt-0.5 !py-1" value={sector} onChange={(e) => setSector(e.target.value === 'all' ? 'all' : +e.target.value)}>
              <option value="all">Gesamte Strecke</option>
              {s.sectorFlags.map((f, i) => <option key={i} value={i}>MS {i + 1}{f !== 'green' ? ` (${{ yellow: 'Gelb', double_yellow: '2×Gelb', white: 'Weiß', green: '' }[f]})` : ''}{s.hazards.some((h) => h.clearedAt === null && h.sector === i) ? ' ⚠' : ''}</option>)}
            </select>
          </label>
          <label className="text-[10px] uppercase tracking-wider text-rc-muted">Fahrer
            <select className="input w-full mt-0.5 !py-1" value={drv} onChange={(e) => setDriver(e.target.value)}>
              <option value="">— wählen —</option>
              {drivers.map((c) => <option key={c.id} value={c.id}>#{driverById(c.id).number} {driverById(c.id).name}</option>)}
            </select>
          </label>
        </div>
        <div className="grid grid-cols-5 gap-1.5">
          {FLAGS.map((f) => (
            <button key={f.kind} className="btn btn-sm flex-col !gap-1 !py-1.5" title={f.label} onClick={() => fire(f)}
              disabled={(f.target === 'driver' && !drv) || (f.kind === 'blue' && !sim.isRace()) || s.phase === 'pre' || s.phase === 'finished'}>
              <FlagIcon kind={f.kind} size={15} />
              <span className="text-[9px] leading-none text-center">{f.label}</span>
            </button>
          ))}
        </div>
        <div className="text-[10px] text-rc-muted">Sektor-Flaggen (Grün/Gelb/Doppelgelb/Weiß) gelten für den gewählten Abschnitt, Fahrer-Flaggen für den gewählten Fahrer.</div>
      </div>
      {node}
    </Panel>
  );
}

export function HazardList({ sim, compact = false }: { sim: Sim; compact?: boolean }) {
  useRaf(4);
  const s = sim.s;
  const active = s.hazards.filter((h) => h.clearedAt === null);
  const gl = globalLevel(s.mode);
  return (
    <Panel title={<span className="flex items-center gap-2"><AlertTriangle size={12} />Gefahrenstellen <span className={`chip ${active.length ? 'bg-[#4d0d0d] text-red-200' : 'bg-[#06301a] text-green-300'}`}>{active.length}</span></span>}>
      <div className={`p-2 space-y-1.5 overflow-auto scroll-thin ${compact ? 'max-h-48' : 'max-h-[60vh]'}`}>
        {active.length === 0 && <div className="text-xs text-rc-muted px-1 py-2">Keine aktiven Gefahrenstellen – Strecke frei.</div>}
        {active.map((h) => {
          const cov = sim.coverageAt(h.pos);
          const ok = cov >= h.required;
          return (
            <div key={h.id} className={`rounded border p-2 text-xs ${ok ? 'border-[#3a4150]' : 'border-[#a3221c] bg-[#2a0d0d]'}`}>
              <div className="flex items-start gap-2">
                <AlertTriangle size={14} className={ok ? 'text-yellow-300 mt-0.5' : 'text-red-400 animate-flash mt-0.5'} />
                <div className="flex-1 min-w-0">
                  <div className="font-semibold leading-tight">{h.description}</div>
                  <div className="text-rc-muted">MS {h.sector + 1} · {h.onTrack ? 'auf der Strecke' : 'neben der Strecke'} · seit {Math.round(s.time - h.createdAt)} s</div>
                  <div className="mt-0.5"><span className={ok ? 'text-green-400' : 'text-red-300'}>Absicherung: {LEVEL_NAME[cov] ?? '—'}</span> <span className="text-rc-muted">/ nötig: {LEVEL_NAME[h.required]}</span></div>
                  <div className="text-rc-muted">Bergung: {h.recovery === 'none' ? 'nicht angefordert' : h.recovery === 'waiting' ? `wartet auf ${LEVEL_NAME[h.recoveryRequired]}` : h.recovery === 'working' ? `läuft ${Math.round(h.progress * 100)} %` : 'abgeschlossen'}
                    {h.medicalNeeded && <> · Medical: <span className={h.medical === 'none' ? 'text-red-300' : 'text-green-300'}>{h.medical === 'none' ? 'nicht entsandt' : h.medical === 'dispatched' ? 'unterwegs' : 'versorgt'}</span></>}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap gap-1 mt-1.5">
                <button className="btn btn-sm btn-yellow !px-1.5" onClick={act(() => sim.setSectorFlag(h.sector, 'yellow'))}>Gelb</button>
                <button className="btn btn-sm btn-yellow !px-1.5" onClick={act(() => sim.setSectorFlag(h.sector, 'double_yellow'))}>2×Gelb</button>
                {h.required >= 3 && gl < 3 && <button className="btn btn-sm btn-yellow !px-1.5" onClick={act(() => sim.deployVSC())}>VSC</button>}
                {h.required >= 4 && gl < 4 && sim.isRace() && <button className="btn btn-sm btn-yellow !px-1.5" onClick={act(() => sim.deploySC())}>SC</button>}
                <button className="btn btn-sm !px-1.5" disabled={h.recovery !== 'none'} onClick={act(() => sim.dispatchRecovery(h.id))}><Truck size={12} />Bergung</button>
                {h.medicalNeeded && <button className="btn btn-sm btn-red !px-1.5" disabled={h.medical !== 'none'} onClick={act(() => sim.dispatchMedical(h.id))}><Ambulance size={12} />Medical</button>}
              </div>
              {h.carIds.length > 0 && !compact && <div className="mt-1 flex flex-wrap gap-2">{h.carIds.map((id) => <DriverTag key={id} id={id} short />)}</div>}
            </div>
          );
        })}
        {!compact && s.hazards.some((h) => h.clearedAt !== null) && (
          <details className="text-xs text-rc-muted px-1">
            <summary className="cursor-pointer">Beseitigte Gefahrenstellen ({s.hazards.filter((h) => h.clearedAt !== null).length})</summary>
            {s.hazards.filter((h) => h.clearedAt !== null).map((h) => <div key={h.id}>✓ {h.description} (MS {h.sector + 1}, Reaktion {h.adequateAt !== null ? Math.round(h.adequateAt - h.createdAt) + ' s' : '—'})</div>)}
          </details>
        )}
      </div>
    </Panel>
  );
}
