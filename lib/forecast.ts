// Prediksi PM2.5 per stasiun: regresi ridge autoregresif pada log(1+PM2.5).
// Fitur: lag 1/2/3/6/12/24 jam, jam dalam sehari (sin/cos), jumlah hotspot 24 jam terakhir dalam radius 100 km.
// Prediksi multi-langkah dilakukan rekursif; fitur hotspot ditahan pada nilai terakhir (tidak ada ramalan hotspot).
// Pembanding: baseline persistence (nilai terakhir dianggap tetap). Evaluasi: backtest kronologis 75/25.
import { haversineKm } from "./data";

const HOUR = 3600_000;
const LAGS = [0, 1, 2, 5, 11, 23]; // indeks mundur dari t (lag 1,2,3,6,12,24 jam)
const MAX_LAG = 23;
const RIDGE = 0.5;
const HORIZONS = [1, 6, 24];
const MAX_GAP_FILL = 6; // jam; celah lebih panjang memutus deret
export const MIN_HOURS = 72;

export type Reading = { measured_at: string; pm25: number };
export type HotspotPt = { acq_at: string; lat: number; lon: number };

export type ForecastResult = {
  n_hours: number;
  last_at: string;
  forecast: { at: string; pm25: number }[];
  metrics: { horizon_h: number; n: number; mae_model: number; mae_baseline: number }[];
  train_hours: number;
  test_hours: number;
  features: string[];
  coefficients: number[];
};

const FEATURES = ["intersep", "lag1", "lag2", "lag3", "lag6", "lag12", "lag24", "sin_jam", "cos_jam", "log_hotspot_100km_24j"];

/** Deret per jam (rata-rata), celah pendek diinterpolasi, ambil segmen kontigu terakhir. */
function hourlySeries(rows: Reading[]): { start: number; v: number[] } {
  const buckets = new Map<number, number[]>();
  for (const r of rows) {
    const h = Math.floor(new Date(r.measured_at).getTime() / HOUR);
    (buckets.get(h) ?? buckets.set(h, []).get(h)!).push(Number(r.pm25));
  }
  const hours = [...buckets.keys()].sort((a, b) => a - b);
  if (!hours.length) return { start: 0, v: [] };
  let start = hours[0];
  let v: number[] = [];
  for (let i = 0; i < hours.length; i++) {
    const h = hours[i];
    const val = buckets.get(h)!.reduce((a, b) => a + b, 0) / buckets.get(h)!.length;
    if (i > 0) {
      const gap = h - hours[i - 1] - 1;
      if (gap > MAX_GAP_FILL) {
        start = h;
        v = [];
      } else if (gap > 0) {
        const prev = v[v.length - 1];
        for (let k = 1; k <= gap; k++) v.push(prev + ((val - prev) * k) / (gap + 1));
      }
    }
    v.push(val);
  }
  return { start, v };
}

function hotspotFeature(start: number, len: number, extra: number, hs: HotspotPt[], lng: number, lat: number): number[] {
  // jumlah hotspot dalam radius 100 km per jam, lalu jumlah bergulir 24 jam
  const perHour = new Array(len + extra).fill(0);
  for (const h of hs) {
    if (haversineKm(lng, lat, h.lon, h.lat) > 100) continue;
    const idx = Math.floor(new Date(h.acq_at).getTime() / HOUR) - start;
    if (idx >= 0 && idx < perHour.length) perHour[idx]++;
  }
  const out: number[] = [];
  let acc = 0;
  for (let i = 0; i < perHour.length; i++) {
    acc += perHour[i];
    if (i >= 24) acc -= perHour[i - 24];
    out.push(Math.log1p(acc));
  }
  return out;
}

function row(ly: number[], t: number, hourOfDay: number, hs: number): number[] {
  const ang = (2 * Math.PI * hourOfDay) / 24;
  return [1, ...LAGS.map((l) => ly[t - l]), Math.sin(ang), Math.cos(ang), hs];
}

function ridgeFit(X: number[][], y: number[]): number[] {
  const p = X[0].length;
  const A = Array.from({ length: p }, () => new Array(p + 1).fill(0));
  for (let r = 0; r < X.length; r++) {
    for (let i = 0; i < p; i++) {
      for (let j = 0; j < p; j++) A[i][j] += X[r][i] * X[r][j];
      A[i][p] += X[r][i] * y[r];
    }
  }
  for (let i = 1; i < p; i++) A[i][i] += RIDGE; // intersep tidak diregularisasi
  for (let c = 0; c < p; c++) {
    let piv = c;
    for (let r = c + 1; r < p; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
    [A[c], A[piv]] = [A[piv], A[c]];
    if (Math.abs(A[c][c]) < 1e-12) continue;
    for (let r = 0; r < p; r++) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      for (let k = c; k <= p; k++) A[r][k] -= f * A[c][k];
    }
  }
  return A.map((r, i) => (Math.abs(r[i]) < 1e-12 ? 0 : r[p] / r[i]));
}

const dot = (a: number[], b: number[]) => a.reduce((s, v, i) => s + v * b[i], 0);

/** Prediksi rekursif `h` jam dari indeks t (ly sudah dalam log1p). */
function rollout(w: number[], ly: number[], t: number, startHour: number, hsT: number, h: number): number[] {
  const buf = ly.slice(0, t + 1);
  const out: number[] = [];
  for (let k = 1; k <= h; k++) {
    const idx = buf.length - 1;
    const hourOfDay = (startHour + idx + 1) % 24; // jam UTC target
    const pred = Math.max(0, dot(w, row(buf, idx, hourOfDay, hsT)));
    buf.push(pred);
    out.push(pred);
  }
  return out;
}

export function forecastStation(
  readings: Reading[],
  hotspots: HotspotPt[],
  at: { lng: number; lat: number } | null,
  horizon = 24,
): ForecastResult | { error: string; n_hours: number } {
  const { start, v } = hourlySeries(readings);
  if (v.length < MIN_HOURS) {
    return { error: `Data belum cukup: ${v.length} jam kontigu (minimal ${MIN_HOURS})`, n_hours: v.length };
  }
  const ly = v.map((x) => Math.log1p(Math.max(0, x)));
  const hs = at ? hotspotFeature(start, v.length, 0, hotspots, at.lng, at.lat) : new Array(v.length).fill(0);
  const hod = (i: number) => (start + i) % 24; // jam-dalam-hari UTC dari epoch jam

  const build = (from: number, to: number) => {
    const X: number[][] = [];
    const y: number[] = [];
    for (let t = Math.max(from, MAX_LAG); t + 1 < to; t++) {
      X.push(row(ly, t, hod(t + 1), hs[t]));
      y.push(ly[t + 1]);
    }
    return { X, y };
  };

  // Backtest kronologis
  const split = Math.floor(v.length * 0.75);
  const train = build(0, split);
  const metrics: ForecastResult["metrics"] = [];
  if (train.X.length >= 24) {
    const wTrain = ridgeFit(train.X, train.y);
    for (const h of HORIZONS) {
      let n = 0, eM = 0, eB = 0;
      for (let t = split; t + h < v.length; t++) {
        const pred = rollout(wTrain, ly, t, start, hs[t], h);
        eM += Math.abs(Math.expm1(pred[h - 1]) - v[t + h]);
        eB += Math.abs(v[t] - v[t + h]);
        n++;
      }
      if (n >= 6) metrics.push({ horizon_h: h, n, mae_model: +(eM / n).toFixed(2), mae_baseline: +(eB / n).toFixed(2) });
    }
  }

  // Latih ulang pada semua data lalu ramalkan ke depan
  const all = build(0, v.length);
  const w = ridgeFit(all.X, all.y);
  const last = v.length - 1;
  const pred = rollout(w, ly, last, start, hs[last], horizon);
  const lastTs = (start + last) * HOUR;
  return {
    n_hours: v.length,
    last_at: new Date(lastTs).toISOString(),
    forecast: pred.map((p, k) => ({ at: new Date(lastTs + (k + 1) * HOUR).toISOString(), pm25: +Math.expm1(p).toFixed(1) })),
    metrics,
    train_hours: split,
    test_hours: v.length - split,
    features: FEATURES,
    coefficients: w.map((c) => +c.toFixed(4)),
  };
}
