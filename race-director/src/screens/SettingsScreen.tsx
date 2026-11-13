import { Download, Upload, Trash2 } from 'lucide-react';
import { ScreenShell } from '../components/Shell';
import { useGame } from '../store/game';
import { Panel, useConfirm } from '../components/ui';
import { FORMAT_LABEL, FORMAT_SESSIONS } from '../sim/weekend';
import { downloadText } from '../rc/Protocol';
import type { Settings } from '../store/persist';

function Toggle({ label, desc, value, onChange }: { label: string; desc: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-start gap-3 cursor-pointer">
      <input type="checkbox" className="mt-1 accent-[#e10600]" checked={value} onChange={(e) => onChange(e.target.checked)} />
      <span><span className="block font-semibold">{label}</span><span className="block text-xs text-rc-muted">{desc}</span></span>
    </label>
  );
}

export default function SettingsScreen() {
  const g = useGame();
  const st = g.settings;
  const set = (p: Partial<Settings>) => g.updateSettings(p);
  const { ask, node } = useConfirm();
  const exportSave = () => {
    const data: Record<string, string | null> = {};
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i)!; if (k.startsWith('rc_')) data[k] = localStorage.getItem(k); }
    downloadText('race-control-spielstand.json', JSON.stringify(data));
  };
  const importSave = (f: File) => {
    f.text().then((t) => {
      try {
        const data = JSON.parse(t) as Record<string, string>;
        Object.entries(data).forEach(([k, v]) => { if (k.startsWith('rc_') && typeof v === 'string') localStorage.setItem(k, v); });
        location.reload();
      } catch { alert('Datei konnte nicht gelesen werden.'); }
    });
  };
  return (
    <ScreenShell title="Einstellungen">
      <div className="grid lg:grid-cols-2 gap-4">
        <Panel title="Rennleiter & Simulation">
          <div className="p-4 space-y-4 text-sm">
            <label className="block">Name des Rennleiters<input className="input w-full mt-1" value={st.directorName} onChange={(e) => set({ directorName: e.target.value })} /></label>
            <label className="block">Standard-Simulationsgeschwindigkeit
              <div className="grid grid-cols-6 gap-1 mt-1">{[1, 2, 4, 8, 16, 32].map((v) => <button key={v} className={`btn btn-sm ${st.simSpeed === v ? 'btn-primary' : ''}`} onClick={() => set({ simSpeed: v })}>{v}×</button>)}</div>
            </label>
            <label className="block">Wochenend-Format (Schnellstart, Karriere, Meisterschaft)
              <select className="input w-full mt-1" value={st.format} onChange={(e) => set({ format: e.target.value as Settings['format'] })}>
                {Object.keys(FORMAT_SESSIONS).map((k) => <option key={k} value={k}>{FORMAT_LABEL[k]}</option>)}
              </select>
            </label>
            <label className="block"><span className="flex justify-between"><span>Renndistanz (Schnellstart)</span><span className="mono">{Math.round(st.raceDistance * 100)} %</span></span><input type="range" min={0.1} max={1} step={0.05} value={st.raceDistance} onChange={(e) => set({ raceDistance: +e.target.value })} className="w-full" /></label>
            <label className="block"><span className="flex justify-between"><span>Trainingsdauer</span><span className="mono">{st.practiceMinutes} min</span></span><input type="range" min={10} max={60} step={5} value={st.practiceMinutes} onChange={(e) => set({ practiceMinutes: +e.target.value })} className="w-full" /></label>
            <label className="block"><span className="flex justify-between"><span>Qualifying-Dauer</span><span className="mono">{Math.round(st.qualiScale * 100)} %</span></span><input type="range" min={0.4} max={1} step={0.1} value={st.qualiScale} onChange={(e) => set({ qualiScale: +e.target.value })} className="w-full" /></label>
            <label className="block"><span className="flex justify-between"><span>Vorfallhäufigkeit (Schnellstart)</span><span className="mono">×{st.incidentRate.toFixed(1)}</span></span><input type="range" min={0.3} max={2.5} step={0.1} value={st.incidentRate} onChange={(e) => set({ incidentRate: +e.target.value })} className="w-full" /></label>
            <label className="block"><span className="flex justify-between"><span>Schwierigkeit (Schnellstart)</span><span className="mono">{Math.round(st.difficulty * 100)} %</span></span><input type="range" min={0} max={1} step={0.05} value={st.difficulty} onChange={(e) => set({ difficulty: +e.target.value })} className="w-full" /></label>
          </div>
        </Panel>
        <div className="space-y-4">
          <Panel title="Komfort">
            <div className="p-4 space-y-4 text-sm">
              <Toggle label="Automatische Pause bei kritischen Meldungen" desc="Die Simulation hält an, sobald eine kritische Funkmeldung (Unfall, Medizin, Gewitter) eingeht." value={st.autoPauseCritical} onChange={(v) => set({ autoPauseCritical: v })} />
              <Toggle label="Kritische Aktionen bestätigen" desc="Sicherheitsabfrage vor roter Flagge, Zielflagge und Session-Ende." value={st.confirmCritical} onChange={(v) => set({ confirmCritical: v })} />
              <Toggle label="Hinweise anzeigen" desc="Kurze Erklärungen vor Beginn jeder Session." value={st.showHints} onChange={(v) => set({ showHints: v })} />
            </div>
          </Panel>
          <Panel title="Spielstände">
            <div className="p-4 space-y-3 text-sm">
              <div className="text-rc-muted">Alle Daten (Karriere, Meisterschaft, Archiv, Statistiken, laufendes Wochenende) werden im LocalStorage dieses Browsers gespeichert.</div>
              <div className="flex flex-wrap gap-2">
                <button className="btn" onClick={exportSave}><Download size={14} />Exportieren</button>
                <label className="btn cursor-pointer"><Upload size={14} />Importieren<input type="file" accept="application/json" className="hidden" onChange={(e) => e.target.files?.[0] && importSave(e.target.files[0])} /></label>
                <button className="btn btn-red" onClick={() => ask('ALLE Spielstände, Statistiken und Einstellungen löschen?', () => g.resetAllData())}><Trash2 size={14} />Alles zurücksetzen</button>
              </div>
            </div>
          </Panel>
          <Panel title="Steuerung">
            <ul className="p-4 text-sm space-y-1 text-rc-muted">
              <li><b className="text-white">Leertaste</b> – Simulation pausieren / fortsetzen</li>
              <li><b className="text-white">Klick auf Streckenabschnitt</b> – Sektorflaggen & Bergung</li>
              <li><b className="text-white">Klick auf Fahrzeug / Timing-Zeile</b> – Fahrerdetails & Fahrerflaggen</li>
              <li><b className="text-white">Funkmeldungen</b> – Aktionsknöpfe lösen Maßnahmen direkt aus</li>
            </ul>
          </Panel>
        </div>
      </div>
      {node}
    </ScreenShell>
  );
}
