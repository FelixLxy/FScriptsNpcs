import type { WeatherKind, WeatherState, Compound } from './types';

export const WEATHER_LABEL: Record<WeatherKind, string> = {
  sunny: 'Sonnig',
  cloudy: 'Bewölkt',
  light_rain: 'Leichter Regen',
  heavy_rain: 'Starker Regen',
  storm: 'Gewitter',
};

export const RAIN_INTENSITY: Record<WeatherKind, number> = {
  sunny: 0,
  cloudy: 0,
  light_rain: 0.35,
  heavy_rain: 0.8,
  storm: 1,
};

const ORDER: WeatherKind[] = ['sunny', 'cloudy', 'light_rain', 'heavy_rain', 'storm'];

export function initialWeather(mode: 'dynamic' | 'dry' | 'wet' | 'mixed', rainChance: number): WeatherState {
  let kind: WeatherKind = 'sunny';
  if (mode === 'wet') kind = Math.random() < 0.6 ? 'light_rain' : 'heavy_rain';
  else if (mode === 'mixed') kind = 'cloudy';
  else if (mode === 'dynamic') kind = Math.random() < rainChance * 0.3 ? 'light_rain' : Math.random() < 0.5 ? 'cloudy' : 'sunny';
  const wetness = kind === 'light_rain' ? 0.4 : kind === 'heavy_rain' ? 0.85 : 0;
  const w: WeatherState = {
    kind,
    wetness,
    rain: RAIN_INTENSITY[kind],
    airTemp: 18 + Math.random() * 14,
    trackTemp: 0,
    wind: 2 + Math.random() * 18,
    nextChangeAt: 240 + Math.random() * 500,
    forecast: [],
    lightning: false,
  };
  w.trackTemp = w.airTemp + (kind === 'sunny' ? 16 : kind === 'cloudy' ? 8 : 2);
  buildForecast(w, mode, rainChance);
  return w;
}

function nextKind(cur: WeatherKind, mode: string, rainChance: number): WeatherKind {
  const i = ORDER.indexOf(cur);
  if (mode === 'dry') return Math.random() < 0.5 ? 'sunny' : 'cloudy';
  const wetBias = mode === 'wet' ? 0.75 : mode === 'mixed' ? 0.55 : rainChance;
  let dir = Math.random() < wetBias ? 1 : -1;
  if (i === 0) dir = Math.random() < 0.3 + wetBias * 0.6 ? 1 : 0;
  if (i === ORDER.length - 1) dir = -1;
  // storms rarely persist
  const ni = Math.max(0, Math.min(ORDER.length - 1, i + dir));
  if (ORDER[ni] === 'storm' && Math.random() > 0.35 + wetBias * 0.2) return 'heavy_rain';
  return ORDER[ni];
}

export function buildForecast(w: WeatherState, mode: string, rainChance: number) {
  // forecast for next 3 changes – first is reasonably reliable
  const f: WeatherState['forecast'] = [];
  let k = w.kind;
  let t = Math.max(1, Math.round(w.nextChangeAt / 60));
  for (let i = 0; i < 3; i++) {
    const nk = nextKind(k, mode, rainChance);
    f.push({ inMin: t, kind: nk, prob: Math.round((0.85 - i * 0.2) * 100) / 100 });
    k = nk;
    t += 6 + Math.round(Math.random() * 8);
  }
  w.forecast = f;
}

/** Advances weather; returns a change description if the weather kind changed */
export function stepWeather(w: WeatherState, dt: number, sessionTime: number, mode: string, rainChance: number): WeatherKind | null {
  let changed: WeatherKind | null = null;
  w.nextChangeAt -= dt;
  if (w.nextChangeAt <= 0) {
    const fc = w.forecast[0];
    const nk = fc && Math.random() < fc.prob ? fc.kind : nextKind(w.kind, mode, rainChance);
    if (nk !== w.kind) changed = nk;
    w.kind = nk;
    w.nextChangeAt = 300 + Math.random() * 600;
    buildForecast(w, mode, rainChance);
  }
  const targetRain = RAIN_INTENSITY[w.kind];
  w.rain += (targetRain - w.rain) * Math.min(1, dt / 40);
  // wetness grows with rain, dries with sun/temperature (and racing line)
  if (w.rain > 0.05) w.wetness = Math.min(1, w.wetness + dt * w.rain * 0.0045);
  else w.wetness = Math.max(0, w.wetness - dt * (w.kind === 'sunny' ? 0.0016 : 0.0009) * (w.trackTemp / 30));
  const tgtTrack = w.airTemp + (w.kind === 'sunny' ? 16 : w.kind === 'cloudy' ? 8 : 2) - w.wetness * 4;
  w.trackTemp += (tgtTrack - w.trackTemp) * Math.min(1, dt / 120);
  w.lightning = w.kind === 'storm' && Math.random() < 0.02;
  void sessionTime;
  return changed;
}

/** lap time multiplier caused by compound vs track wetness */
export function weatherPaceMult(c: Compound, wet: number, wetSkill: number) {
  const skill = 1 - (wetSkill - 0.8) * 0.25; // good rain drivers lose less
  let m: number;
  if (c === 'I') m = 1.045 + 0.12 * Math.abs(wet - 0.45);
  else if (c === 'W') m = 1.08 + 0.15 * Math.max(0, 0.8 - wet) + Math.max(0, wet - 0.9) * 0.2;
  else m = 1 + 0.35 * Math.pow(wet, 0.8);
  const wetPart = (m - 1) * (wet > 0.05 ? skill : 1);
  return 1 + wetPart;
}

/** probability multiplier of errors in given conditions */
export function weatherRiskMult(c: Compound, wet: number) {
  if (c === 'S' || c === 'M' || c === 'H') return 1 + wet * 22;
  if (c === 'I') return 1 + Math.max(0, wet - 0.6) * 10 + (wet < 0.1 ? 1 : 0);
  return 1 + Math.max(0, wet - 0.85) * 12;
}

export function idealCompound(wet: number): Compound | null {
  if (wet > 0.75) return 'W';
  if (wet > 0.18) return 'I';
  return null; // slicks
}

export const COMPOUND_INFO: Record<Compound, { name: string; color: string; pace: number; wear: number }> = {
  S: { name: 'Soft', color: '#ff2d2d', pace: 0, wear: 0.034 },
  M: { name: 'Medium', color: '#ffd400', pace: 0.6, wear: 0.022 },
  H: { name: 'Hard', color: '#f2f2f2', pace: 1.1, wear: 0.0145 },
  I: { name: 'Intermediate', color: '#2ecc40', pace: 0, wear: 0.024 },
  W: { name: 'Wet', color: '#2f8cff', pace: 0, wear: 0.02 },
};
