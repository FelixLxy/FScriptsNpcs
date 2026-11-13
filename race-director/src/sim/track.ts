import type { TrackDef, TrackGeo } from './types';

const N = 1400;
const cache = new Map<string, TrackGeo>();

function catmull(p0: number[], p1: number[], p2: number[], p3: number[], t: number) {
  // centripetal Catmull-Rom
  const alpha = 0.5;
  const dist = (a: number[], b: number[]) => Math.pow(Math.hypot(b[0] - a[0], b[1] - a[1]), alpha) || 1e-4;
  const t0 = 0;
  const t1 = t0 + dist(p0, p1);
  const t2 = t1 + dist(p1, p2);
  const t3 = t2 + dist(p2, p3);
  const tt = t1 + (t2 - t1) * t;
  const out = [0, 0];
  for (let k = 0; k < 2; k++) {
    const a1 = ((t1 - tt) / (t1 - t0)) * p0[k] + ((tt - t0) / (t1 - t0)) * p1[k];
    const a2 = ((t2 - tt) / (t2 - t1)) * p1[k] + ((tt - t1) / (t2 - t1)) * p2[k];
    const a3 = ((t3 - tt) / (t3 - t2)) * p2[k] + ((tt - t2) / (t3 - t2)) * p3[k];
    const b1 = ((t2 - tt) / (t2 - t0)) * a1 + ((tt - t0) / (t2 - t0)) * a2;
    const b2 = ((t3 - tt) / (t3 - t1)) * a2 + ((tt - t1) / (t3 - t1)) * a3;
    out[k] = ((t2 - tt) / (t2 - t1)) * b1 + ((tt - t1) / (t2 - t1)) * b2;
  }
  return out;
}

function lapTimeFor(vc: Float32Array, ds: number, aLatScale: number, out?: Float32Array) {
  const n = vc.length;
  const v = out ?? new Float32Array(n);
  for (let i = 0; i < n; i++) v[i] = Math.min(93, vc[i] * aLatScale);
  // forward (acceleration) + backward (braking) passes, twice for loop closure
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 1; i <= n; i++) {
      const a = v[(i - 1) % n];
      const acc = Math.max(1.5, 13 * (1 - a / 105));
      const lim = Math.sqrt(a * a + 2 * acc * ds);
      if (v[i % n] > lim) v[i % n] = lim;
    }
    for (let i = n - 1; i >= -1; i--) {
      const idx = (i + n) % n;
      const nx = v[(idx + 1) % n];
      const lim = Math.sqrt(nx * nx + 2 * 38 * ds);
      if (v[idx] > lim) v[idx] = lim;
    }
  }
  let t = 0;
  for (let i = 0; i < n; i++) t += ds / Math.max(5, v[i]);
  return t;
}

export function buildTrack(def: TrackDef): TrackGeo {
  const cached = cache.get(def.id);
  if (cached) return cached;
  const P = def.points;
  const m = P.length;
  // dense sampling
  const dense: number[][] = [];
  for (let i = 0; i < m; i++) {
    const p0 = P[(i - 1 + m) % m], p1 = P[i], p2 = P[(i + 1) % m], p3 = P[(i + 2) % m];
    const steps = 60;
    for (let s = 0; s < steps; s++) dense.push(catmull(p0, p1, p2, p3, s / steps));
  }
  // arc length
  const cum = [0];
  for (let i = 1; i <= dense.length; i++) {
    const a = dense[i - 1], b = dense[i % dense.length];
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const total = cum[cum.length - 1];
  const xs = new Float32Array(N), ys = new Float32Array(N);
  let j = 0;
  for (let i = 0; i < N; i++) {
    const target = (i / N) * total;
    while (cum[j + 1] < target) j++;
    const a = dense[j], b = dense[(j + 1) % dense.length];
    const f = (target - cum[j]) / Math.max(1e-6, cum[j + 1] - cum[j]);
    xs[i] = a[0] + (b[0] - a[0]) * f;
    ys[i] = a[1] + (b[1] - a[1]) * f;
  }
  const scale = def.lengthM / total; // meters per px
  const ds = def.lengthM / N;
  const nx = new Float32Array(N), ny = new Float32Array(N), curv = new Float32Array(N);
  const head = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const a = (i - 1 + N) % N, b = (i + 1) % N;
    const dx = xs[b] - xs[a], dy = ys[b] - ys[a];
    const l = Math.hypot(dx, dy) || 1;
    nx[i] = -dy / l; ny[i] = dx / l;
    head[i] = Math.atan2(dy, dx);
  }
  const K = 4;
  for (let i = 0; i < N; i++) {
    let d = head[(i + K) % N] - head[(i - K + N) % N];
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    curv[i] = Math.abs(d) / (2 * K * ds); // 1/m
  }
  // smooth curvature
  const sm = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    let s = 0;
    for (let k = -5; k <= 5; k++) s += curv[(i + k + N) % N];
    sm[i] = s / 11;
  }
  const vc = new Float32Array(N);
  for (let i = 0; i < N; i++) vc[i] = Math.sqrt(36 / Math.max(1e-5, sm[i]));
  // calibrate grip so average speed ~ 205-215 km/h
  const target = def.lengthM / 58.5;
  let lo = 0.2, hi = 4;
  for (let it = 0; it < 40; it++) {
    const mid = (lo + hi) / 2;
    const t = lapTimeFor(vc, ds, mid);
    if (t > target) lo = mid; else hi = mid;
  }
  const vmax = new Float32Array(N);
  const baseLapTime = lapTimeFor(vc, ds, (lo + hi) / 2, vmax);

  // corners: local maxima of curvature in slow zones
  const corners: { num: number; pos: number }[] = [];
  const vtop = Math.max(...Array.from(vmax));
  let lastPos = -1e9;
  for (let i = 0; i < N; i++) {
    const c = sm[i];
    if (c < sm[(i - 1 + N) % N] || c < sm[(i + 1) % N]) continue;
    if (vmax[i] > vtop * 0.82 || c < 0.004) continue;
    const pos = i * ds;
    if (pos - lastPos < 160) continue;
    corners.push({ num: corners.length + 1, pos });
    lastPos = pos;
  }
  // merge wrap-around duplicate
  if (corners.length > 1 && def.lengthM - corners[corners.length - 1].pos + corners[0].pos < 160) corners.pop();

  const MS = 12;
  const marshalSectors = Array.from({ length: MS }, (_, i) => ({ id: i, start: (i / MS) * def.lengthM, end: ((i + 1) / MS) * def.lengthM }));

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < N; i++) {
    minX = Math.min(minX, xs[i]); maxX = Math.max(maxX, xs[i]);
    minY = Math.min(minY, ys[i]); maxY = Math.max(maxY, ys[i]);
  }
  const pad = 45;
  let path = `M${xs[0].toFixed(1)},${ys[0].toFixed(1)}`;
  for (let i = 1; i < N; i += 2) path += `L${xs[i].toFixed(1)},${ys[i].toFixed(1)}`;
  path += 'Z';

  const geo: TrackGeo = {
    def, n: N, xs, ys, nx, ny, vmax, curv: sm,
    length: def.lengthM,
    baseLapTime,
    sectorBounds: [def.lengthM / 3, (2 * def.lengthM) / 3],
    marshalSectors,
    corners,
    pitEntry: def.lengthM - def.pitEntryM,
    pitExit: def.pitExitM,
    pitBox: def.lengthM - def.pitEntryM * 0.15,
    viewBox: [minX - pad, minY - pad, maxX - minX + 2 * pad, maxY - minY + 2 * pad],
    trackPath: path,
    pitPath: '',
  };
  // pit path: from entry to exit (wrapping over the line)
  const pts: string[] = [];
  const startI = Math.floor(geo.pitEntry / ds);
  const endI = Math.floor(geo.pitExit / ds) + N;
  for (let i = startI; i <= endI; i += 2) {
    const k = i % N;
    const edge = Math.min(i - startI, endI - i);
    const off = def.pitSide * 24 * Math.min(1, edge / 30);
    pts.push(`${(xs[k] + nx[k] * off).toFixed(1)},${(ys[k] + ny[k] * off).toFixed(1)}`);
  }
  geo.pitPath = 'M' + pts.join('L');
  void scale;
  cache.set(def.id, geo);
  return geo;
}

export function sampleIdx(geo: TrackGeo, pos: number) {
  const ds = geo.length / geo.n;
  let p = pos % geo.length;
  if (p < 0) p += geo.length;
  return Math.min(geo.n - 1, Math.floor(p / ds));
}

export function pointAt(geo: TrackGeo, pos: number, lateral = 0): [number, number] {
  const i = sampleIdx(geo, pos);
  return [geo.xs[i] + geo.nx[i] * lateral, geo.ys[i] + geo.ny[i] * lateral];
}

export function vmaxAt(geo: TrackGeo, pos: number) {
  return geo.vmax[sampleIdx(geo, pos)];
}

export function inPitZone(geo: TrackGeo, pos: number) {
  return pos >= geo.pitEntry || pos <= geo.pitExit;
}

export function pitLateral(geo: TrackGeo, pos: number) {
  // lateral offset (in px) for the pit lane at pos
  const L = geo.length;
  const p = pos >= geo.pitEntry ? pos - geo.pitEntry : pos + (L - geo.pitEntry);
  const total = geo.pitExit + (L - geo.pitEntry);
  const edgeM = Math.min(p, total - p);
  return geo.def.pitSide * 24 * Math.min(1, edgeM / 60);
}

export function marshalSectorAt(geo: TrackGeo, pos: number) {
  const L = geo.length;
  let p = pos % L;
  if (p < 0) p += L;
  return Math.min(geo.marshalSectors.length - 1, Math.floor((p / L) * geo.marshalSectors.length));
}

export function nearestCorner(geo: TrackGeo, pos: number): number | null {
  let best: number | null = null, bd = 1e9;
  for (const c of geo.corners) {
    let d = Math.abs(c.pos - pos);
    d = Math.min(d, geo.length - d);
    if (d < bd) { bd = d; best = c.num; }
  }
  return bd < 350 ? best : null;
}

export function timingSector(geo: TrackGeo, pos: number) {
  return pos < geo.sectorBounds[0] ? 0 : pos < geo.sectorBounds[1] ? 1 : 2;
}
