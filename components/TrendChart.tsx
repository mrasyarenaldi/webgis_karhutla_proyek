"use client";

import { useEffect, useRef, useState } from "react";
import { Segmented, cx } from "./ui";

type Row = { measured_at: string; pm25: number; ispu: number };
type Metric = { horizon_h: number; n: number; mae_model: number; mae_baseline: number };
type Forecast = {
  forecast: { at: string; pm25: number }[];
  metrics: Metric[];
  test_hours: number;
  error?: string;
};
type Pt = { t: number; v: number; fc: boolean };

const W = 340, H = 150, PAD = { l: 34, r: 8, t: 10, b: 20 };
const RANGES = [
  { value: 24, label: "24 jam" },
  { value: 72, label: "3 hari" },
  { value: 168, label: "7 hari" },
  { value: 336, label: "14 hari" },
];

/** Grafik PM2.5 + prediksi 24 jam. Gerakkan kursor/jari di grafik untuk membaca nilai tiap jam. */
export default function TrendChart({ station }: { station: { id: number; name: string } }) {
  const [hours, setHours] = useState(72);
  const [showFc, setShowFc] = useState(true);
  const [hover, setHover] = useState<Pt | null>(null);
  const key = `${station.id}:${hours}`;
  const [res, setRes] = useState<{ key: string; rows?: Row[]; err?: string } | null>(null);
  const [fc, setFc] = useState<{ id: number; data: Forecast } | null>(null);
  const svg = useRef<SVGSVGElement>(null);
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

  const pts: Pt[] = (rows ?? []).map((r) => ({ t: new Date(r.measured_at).getTime(), v: Number(r.pm25), fc: false }));
  const fpts: Pt[] = showFc && forecast?.forecast ? forecast.forecast.map((f) => ({ t: new Date(f.at).getTime(), v: f.pm25, fc: true })) : [];
  const all = [...pts, ...fpts];
  const t0 = pts[0]?.t ?? 0;
  const t1 = (all.at(-1))?.t ?? 1;
  const vmax = Math.max(15, ...all.map((p) => p.v)) * 1.1;
  const x = (t: number) => PAD.l + ((t - t0) / Math.max(t1 - t0, 1)) * (W - PAD.l - PAD.r);
  const y = (v: number) => H - PAD.b - (v / vmax) * (H - PAD.t - PAD.b);
  const line = (a: Pt[]) => a.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join("");
  const fmtDay = (t: number) => new Date(t).toLocaleDateString("id-ID", { day: "numeric", month: "short" });
  const fmtFull = (t: number) =>
    new Date(t).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const joined = fpts.length && pts.length ? [pts[pts.length - 1], ...fpts] : fpts;

  function onMove(e: React.PointerEvent<SVGSVGElement>) {
    const r = svg.current?.getBoundingClientRect();
    if (!r || !all.length) return;
    const px = ((e.clientX - r.left) / r.width) * W;
    const t = t0 + ((px - PAD.l) / (W - PAD.l - PAD.r)) * (t1 - t0);
    let best = all[0];
    for (const p of all) if (Math.abs(p.t - t) < Math.abs(best.t - t)) best = p;
    setHover(best);
  }

  return (
    <div className="text-sm text-ink">
      <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="min-w-[13rem] flex-1">
          <Segmented label="Rentang waktu grafik" value={hours} options={RANGES} onChange={setHours} />
        </div>
        <label className="flex items-center gap-1.5 text-xs">
          <input type="checkbox" checked={showFc} onChange={(e) => setShowFc(e.target.checked)} className="accent-air" />
          Prediksi 24 jam
        </label>
      </div>

      {err ? (
        <p className="text-red-700">{err}</p>
      ) : !rows ? (
        <div className="h-[150px] animate-pulse rounded-lg bg-mist" aria-label="Memuat grafik" />
      ) : pts.length < 2 ? (
        <p className="rounded-lg bg-mist p-3 text-slate-soft">Belum cukup data untuk periode ini.</p>
      ) : (
        <div className="relative">
          <div className="tabnum absolute right-1 top-0 z-10 min-h-5 rounded bg-white/90 px-1 text-xs">
            {hover ? (
              <>
                <strong>{hover.v.toFixed(1)}</strong> µg/m³ · {fmtFull(hover.t)}
                {hover.fc && <span className="ml-1 text-ember">prediksi</span>}
              </>
            ) : (
              <span className="text-slate-soft">Arahkan kursor ke grafik</span>
            )}
          </div>
          <svg
            ref={svg}
            viewBox={`0 0 ${W} ${H}`}
            className="w-full touch-none"
            onPointerMove={onMove}
            onPointerLeave={() => setHover(null)}
            role="img"
            aria-label={`Grafik PM2.5 ${station.name}`}
          >
            {[0, 0.5, 1].map((f) => (
              <g key={f}>
                <line x1={PAD.l} x2={W - PAD.r} y1={y((vmax * f) / 1.1)} y2={y((vmax * f) / 1.1)} stroke="#e4e7eb" />
                <text x={PAD.l - 4} y={y((vmax * f) / 1.1) + 3} textAnchor="end" fontSize="11" fill="#4b5563">
                  {Math.round((vmax * f) / 1.1)}
                </text>
              </g>
            ))}
            {fpts.length > 0 && pts.length > 0 && (
              <rect x={x(pts[pts.length - 1].t)} y={PAD.t} width={W - PAD.r - x(pts[pts.length - 1].t)} height={H - PAD.t - PAD.b} fill="#fdf1ec" />
            )}
            <path d={line(pts)} fill="none" stroke="#0f6e8c" strokeWidth="1.8" strokeLinejoin="round" />
            {joined.length > 1 && <path d={line(joined)} fill="none" stroke="#e4572e" strokeWidth="2" strokeDasharray="4 3" />}
            {hover && (
              <g>
                <line x1={x(hover.t)} x2={x(hover.t)} y1={PAD.t} y2={H - PAD.b} stroke="#14181f" strokeOpacity="0.25" />
                <circle cx={x(hover.t)} cy={y(hover.v)} r="4" fill={hover.fc ? "#e4572e" : "#0f6e8c"} stroke="#fff" strokeWidth="2" />
              </g>
            )}
            <text x={PAD.l} y={H - 5} fontSize="11" fill="#4b5563">{fmtDay(t0)}</text>
            <text x={W - PAD.r} y={H - 5} fontSize="11" fill="#4b5563" textAnchor="end">{fmtDay(t1)}</text>
          </svg>
        </div>
      )}

      {showFc && (
        <div className="mt-2 text-xs text-slate-soft">
          {!forecast ? (
            "Menghitung prediksi…"
          ) : forecast.error ? (
            <span>Prediksi belum tersedia: {forecast.error}</span>
          ) : (
            <>
              <p className="mb-1 text-ink">
                <span className="text-air">━</span> aktual <span className="ml-2 text-ember">╌</span> prediksi
              </p>
              {forecast.metrics.length > 0 && (
                <table className="tabnum w-full">
                  <thead>
                    <tr className="text-left"><th className="font-medium">Horizon</th><th className="font-medium">Galat model</th><th className="font-medium">Galat baseline</th></tr>
                  </thead>
                  <tbody>
                    {forecast.metrics.map((m) => (
                      <tr key={m.horizon_h}>
                        <td>{m.horizon_h} jam</td>
                        <td className={cx(m.mae_model < m.mae_baseline ? "font-semibold text-green-700" : "text-ink")}>{m.mae_model}</td>
                        <td className="text-ink">{m.mae_baseline}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <p className="mt-1">
                Galat = rata-rata selisih mutlak (µg/m³) pada {forecast.test_hours} jam data uji. Baseline: nilai terakhir
                dianggap tetap. Hijau: model lebih baik.
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
