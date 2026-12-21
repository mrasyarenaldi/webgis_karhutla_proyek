"use client";

import { useEffect, useState } from "react";

type Row = { measured_at: string; pm25: number; ispu: number };
type Metric = { horizon_h: number; n: number; mae_model: number; mae_baseline: number };
type Forecast = {
  forecast: { at: string; pm25: number }[];
  metrics: Metric[];
  n_hours: number;
  test_hours: number;
  hotspot_feature: string;
  error?: string;
};
const W = 320, H = 150, PAD = { l: 34, r: 8, t: 8, b: 20 };

export default function TrendChart({ station, onClose }: { station: { id: number; name: string }; onClose: () => void }) {
  const [hours, setHours] = useState(72);
  const [showFc, setShowFc] = useState(true);
  const key = `${station.id}:${hours}`;
  const [res, setRes] = useState<{ key: string; rows?: Row[]; err?: string } | null>(null);
  const [fc, setFc] = useState<{ id: number; data: Forecast } | null>(null);
  const done = res?.key === key ? res : null;
  const rows = done?.rows ?? null;
  const err = done?.err ?? "";
  const forecast = fc?.id === station.id ? fc.data : null;

  useEffect(() => {
    let off = false;
    fetch(`/api/readings?station=${station.id}&hours=${hours}`)
      .then((r) => r.json())
      .then((d) => !off && setRes(Array.isArray(d) ? { key, rows: d } : { key, err: d.error ?? "gagal memuat" }))
      .catch((e) => !off && setRes({ key, err: String(e) }));
    return () => {
      off = true;
    };
  }, [station.id, hours, key]);

  useEffect(() => {
    let off = false;
    fetch(`/api/forecast?station=${station.id}`)
      .then((r) => r.json())
      .then((d) => !off && setFc({ id: station.id, data: d }))
      .catch((e) => !off && setFc({ id: station.id, data: { error: String(e) } as Forecast }));
    return () => {
      off = true;
    };
  }, [station.id]);

  const pts = (rows ?? []).map((r) => ({ t: new Date(r.measured_at).getTime(), v: Number(r.pm25) }));
  const fpts = showFc && forecast?.forecast ? forecast.forecast.map((f) => ({ t: new Date(f.at).getTime(), v: f.pm25 })) : [];
  const t0 = pts[0]?.t ?? 0;
  const t1 = (fpts.at(-1) ?? pts.at(-1))?.t ?? 1;
  const vmax = Math.max(15, ...pts.map((p) => p.v), ...fpts.map((p) => p.v)) * 1.1;
  const x = (t: number) => PAD.l + ((t - t0) / Math.max(t1 - t0, 1)) * (W - PAD.l - PAD.r);
  const y = (v: number) => H - PAD.b - (v / vmax) * (H - PAD.t - PAD.b);
  const line = (a: { t: number; v: number }[]) =>
    a.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join("");
  const fmt = (t: number) => new Date(t).toLocaleDateString("id-ID", { day: "numeric", month: "short" });
  const joined = fpts.length && pts.length ? [pts[pts.length - 1], ...fpts] : fpts;

  return (
    <div className="absolute bottom-3 left-3 z-10 w-[22rem] rounded-lg bg-white p-3 text-sm text-zinc-900 shadow-md">
      <div className="mb-1 flex items-start justify-between gap-2">
        <div>
          <p className="font-semibold">Tren PM2.5 — {station.name}</p>
          <select className="mt-1 rounded border px-1" value={hours} onChange={(e) => setHours(Number(e.target.value))}>
            <option value={24}>24 jam</option>
            <option value={72}>3 hari</option>
            <option value={168}>7 hari</option>
            <option value={336}>14 hari</option>
          </select>
          <label className="ml-3 inline-flex items-center gap-1">
            <input type="checkbox" checked={showFc} onChange={(e) => setShowFc(e.target.checked)} />
            Prediksi 24 jam
          </label>
        </div>
        <button onClick={onClose} aria-label="Tutup" className="px-1 text-base leading-none">×</button>
      </div>
      {err ? (
        <p className="text-red-600">{err}</p>
      ) : !rows ? (
        <p className="text-zinc-700">Memuat…</p>
      ) : pts.length < 2 ? (
        <p className="text-zinc-700">Belum cukup data untuk periode ini.</p>
      ) : (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full">
          {[0, 0.5, 1].map((f) => (
            <g key={f}>
              <line x1={PAD.l} x2={W - PAD.r} y1={y((vmax * f) / 1.1)} y2={y((vmax * f) / 1.1)} stroke="#e4e4e7" />
              <text x={PAD.l - 4} y={y((vmax * f) / 1.1) + 3} textAnchor="end" fontSize="11" fill="#3f3f46">
                {Math.round((vmax * f) / 1.1)}
              </text>
            </g>
          ))}
          <path d={line(pts)} fill="none" stroke="#2563eb" strokeWidth="1.5" />
          {joined.length > 1 && <path d={line(joined)} fill="none" stroke="#ea580c" strokeWidth="1.8" strokeDasharray="4 3" />}
          <text x={PAD.l} y={H - 5} fontSize="11" fill="#3f3f46">{fmt(t0)}</text>
          <text x={W - PAD.r} y={H - 5} fontSize="11" fill="#3f3f46" textAnchor="end">{fmt(t1)}</text>
          <text x={PAD.l} y={PAD.t + 4} fontSize="11" fill="#3f3f46">µg/m³</text>
        </svg>
      )}
      {showFc && (
        <div className="mt-1 text-xs text-zinc-800">
          {!forecast ? (
            "Menghitung prediksi…"
          ) : forecast.error ? (
            <span>Prediksi belum tersedia: {forecast.error}</span>
          ) : (
            <>
              <p>
                <span style={{ color: "#2563eb" }}>━</span> aktual · <span style={{ color: "#ea580c" }}>╌</span> prediksi
                (ridge autoregresif + hotspot 100 km)
              </p>
              {forecast.metrics.length > 0 && (
                <table className="mt-1 w-full">
                  <thead>
                    <tr className="text-left text-zinc-700">
                      <th>Horizon</th><th>MAE model</th><th>MAE baseline</th>
                    </tr>
                  </thead>
                  <tbody>
                    {forecast.metrics.map((m) => (
                      <tr key={m.horizon_h}>
                        <td>{m.horizon_h} jam</td>
                        <td className={m.mae_model < m.mae_baseline ? "font-semibold text-green-700" : ""}>{m.mae_model}</td>
                        <td>{m.mae_baseline}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <p className="mt-1 text-zinc-700">
                MAE dalam µg/m³ pada {forecast.test_hours} jam data uji (backtest). Baseline = nilai terakhir dianggap tetap.
                Hijau = model lebih baik.
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
