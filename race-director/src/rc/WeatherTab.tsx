import { Cloud, CloudLightning, CloudRain, CloudDrizzle, Sun, Thermometer, Wind, Droplets } from 'lucide-react';
import type { Sim } from '../sim/engine';
import type { Compound, WeatherKind } from '../sim/types';
import { COMPOUND_INFO, idealCompound, WEATHER_LABEL } from '../sim/weather';
import { Panel, TyreBadge } from '../components/ui';
import { useRaf } from './TrackMap';

export const WEATHER_ICON: Record<WeatherKind, typeof Sun> = { sunny: Sun, cloudy: Cloud, light_rain: CloudDrizzle, heavy_rain: CloudRain, storm: CloudLightning };

export function WeatherBadge({ sim }: { sim: Sim }) {
  const w = sim.s.weather;
  const I = WEATHER_ICON[w.kind];
  return (
    <span className="flex items-center gap-1.5 text-xs" title={WEATHER_LABEL[w.kind]}>
      <I size={16} className={w.kind === 'storm' ? 'text-yellow-300' : w.rain > 0.1 ? 'text-sky-300' : 'text-amber-200'} />
      <span className="hidden md:inline">{WEATHER_LABEL[w.kind]}</span>
      <span className="mono text-rc-muted">{Math.round(w.trackTemp)}°</span>
      <span className="mono text-sky-300">{Math.round(w.wetness * 100)}%</span>
    </span>
  );
}

export default function WeatherTab({ sim }: { sim: Sim }) {
  useRaf(3);
  const s = sim.s;
  const w = s.weather;
  const I = WEATHER_ICON[w.kind];
  const running = s.cars.filter((c) => ['running', 'slow', 'pit', 'spun'].includes(c.status));
  const counts: Record<Compound, number> = { S: 0, M: 0, H: 0, I: 0, W: 0 };
  running.forEach((c) => counts[c.compound]++);
  const ideal = idealCompound(w.wetness);
  const hist = s.weatherHist;
  const H = 120, W = 600;
  const t0 = hist[0]?.t ?? 0, t1 = Math.max(t0 + 1, hist[hist.length - 1]?.t ?? 1);
  const px = (t: number) => ((t - t0) / (t1 - t0)) * W;
  const advice = w.kind === 'storm' ? 'Gewitter: Aquaplaning-Gefahr extrem. Safety Car oder rote Flagge erwägen.'
    : w.wetness > 0.85 ? 'Sehr nasse Strecke: Full Wets nötig, Sicht eingeschränkt. Neutralisierung prüfen.'
      : w.wetness > 0.18 ? 'Nasse Strecke: Intermediates ideal. Erhöhte Unfallgefahr für Fahrzeuge auf Slicks.'
        : w.rain > 0.05 ? 'Leichter Niederschlag beginnt – Teams beobachten.' : 'Trockene Bedingungen.';
  return (
    <div className="grid xl:grid-cols-3 gap-3">
      <Panel title="Aktuelle Bedingungen">
        <div className="p-4 flex items-center gap-4">
          <I size={56} className={w.kind === 'storm' ? 'text-yellow-300' : w.rain > 0.1 ? 'text-sky-300' : 'text-amber-200'} />
          <div>
            <div className="text-2xl font-black">{WEATHER_LABEL[w.kind]}</div>
            <div className="text-sm text-rc-muted">{w.lightning ? '⚡ Blitzschlag in der Nähe' : advice}</div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 p-3 pt-0 text-sm">
          <div className="panel p-2"><Thermometer size={13} className="inline" /> Luft <span className="mono float-right">{w.airTemp.toFixed(1)} °C</span></div>
          <div className="panel p-2"><Thermometer size={13} className="inline" /> Strecke <span className="mono float-right">{w.trackTemp.toFixed(1)} °C</span></div>
          <div className="panel p-2"><Droplets size={13} className="inline" /> Nässe <span className="mono float-right">{Math.round(w.wetness * 100)} %</span></div>
          <div className="panel p-2"><Wind size={13} className="inline" /> Wind <span className="mono float-right">{w.wind.toFixed(0)} km/h</span></div>
        </div>
        <div className="p-3 pt-0">
          <div className="text-xs text-rc-muted mb-1">Streckennässe</div>
          <div className="h-3 rounded bg-[#0d0f13] overflow-hidden relative">
            <div className="h-full bg-gradient-to-r from-sky-700 to-sky-300" style={{ width: `${w.wetness * 100}%` }} />
            <div className="absolute top-0 h-full w-px bg-white/50" style={{ left: '18%' }} title="Slick/Inter" />
            <div className="absolute top-0 h-full w-px bg-white/50" style={{ left: '75%' }} title="Inter/Wet" />
          </div>
          <div className="flex justify-between text-[10px] text-rc-muted mt-0.5"><span>Slicks</span><span>Intermediates</span><span>Wets</span></div>
        </div>
      </Panel>
      <Panel title="Prognose (Wetterdienst)">
        <div className="p-3 space-y-2">
          {w.forecast.map((f, i) => {
            const FI = WEATHER_ICON[f.kind];
            return (
              <div key={i} className="flex items-center gap-3 panel p-2">
                <FI size={22} />
                <div className="flex-1"><div className="font-semibold">{WEATHER_LABEL[f.kind]}</div><div className="text-xs text-rc-muted">in ca. {f.inMin} min</div></div>
                <div className="mono text-sm">{Math.round(f.prob * 100)} %</div>
              </div>
            );
          })}
          <div className="text-[11px] text-rc-muted">Nächster möglicher Wechsel in ~{Math.max(1, Math.round(w.nextChangeAt / 60))} min (Simulationszeit).</div>
        </div>
      </Panel>
      <Panel title="Reifenwahl im Feld">
        <div className="p-3 space-y-2">
          {(Object.keys(counts) as Compound[]).map((c) => (
            <div key={c} className="flex items-center gap-2">
              <TyreBadge c={c} />
              <span className="w-24 text-xs">{COMPOUND_INFO[c].name}</span>
              <div className="flex-1 h-2 bg-[#0d0f13] rounded overflow-hidden"><div className="h-full" style={{ width: `${running.length ? (counts[c] / running.length) * 100 : 0}%`, background: COMPOUND_INFO[c].color }} /></div>
              <span className="mono text-xs w-6 text-right">{counts[c]}</span>
            </div>
          ))}
          <div className="text-xs mt-2">Ideal: <b>{ideal ? COMPOUND_INFO[ideal].name : 'Slicks'}</b></div>
        </div>
      </Panel>
      <Panel title="Verlauf Nässe & Regen" className="xl:col-span-3">
        <div className="p-3">
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-36 bg-[#08090b] rounded">
            {[0.18, 0.75].map((v) => <line key={v} x1={0} x2={W} y1={H - v * H} y2={H - v * H} stroke="#2a2f3a" strokeDasharray="4 4" />)}
            <polyline points={hist.map((h) => `${px(h.t)},${H - h.rain * H}`).join(' ')} fill="none" stroke="#2f8cff" strokeWidth={1.5} opacity={0.7} />
            <polyline points={hist.map((h) => `${px(h.t)},${H - h.wet * H}`).join(' ')} fill="none" stroke="#5ec8ff" strokeWidth={2.5} />
          </svg>
          <div className="flex gap-4 text-[11px] text-rc-muted mt-1"><span className="flex items-center gap-1"><span className="w-3 h-1 bg-[#5ec8ff]" />Streckennässe</span><span className="flex items-center gap-1"><span className="w-3 h-1 bg-[#2f8cff]" />Regenintensität</span></div>
        </div>
      </Panel>
    </div>
  );
}
