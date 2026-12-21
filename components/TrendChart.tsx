"use client";

import { useEffect, useState } from "react";

type Row = { measured_at: string; pm25: number; ispu: number };
const W = 320, H = 140, PAD = { l: 34, r: 8, t: 8, b: 20 };

export default function TrendChart({ station, onClose }: { station: { id: number; name: string }; onClose: () => void }) {
  const [hours, setHours] = useState(72);
  const key = `${station.id}:${hours}`;
  const [res, setRes] = useState<{ key: string; rows?: Row[]; err?: string } | null>(null);
  const done = res?.key === key ? res : null;
  const rows = done?.rows ?? null;
  const err = done?.err ?? "";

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

  const pts = (rows ?? []).map((r) => ({ t: new Date(r.measured_at).getTime(), v: Number(r.pm25) }));
  const t0 = pts[0]?.t ?? 0, t1 = pts.at(-1)?.t ?? 1;
  const vmax = Math.max(15, ...pts.map((p) => p.v)) * 1.1;
  const x = (t: number) => PAD.l + ((t - t0) / Math.max(t1 - t0, 1)) * (W - PAD.l - PAD.r);
  const y = (v: number) => H - PAD.b - (v / vmax) * (H - PAD.t - PAD.b);
  const path = pts.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join("");
  const fmt = (t: number) => new Date(t).toLocaleDateString("id-ID", { day: "numeric", month: "short" });

  return (
    <div className="absolute bottom-3 left-3 z-10 w-[22rem] rounded-lg bg-white p-3 text-sm text-zinc-900 shadow-md">
      <div className="mb-1 flex items-start justify-between gap-2">
        <div>
          <p className="font-semibold">Tren PM2.5 — {station.name}</p>
          <select className="mt-1 rounded border px-1" value={hours} onChange={(e) => setHours(Number(e.target.value))}>
            <option value={24}>24 jam</option>
            <option value={72}>3 hari</option>
            <option value={168}>7 hari</option>
            <option value={720}>30 hari</option>
          </select>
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
              <line x1={PAD.l} x2={W - PAD.r} y1={y(vmax * f / 1.1)} y2={y(vmax * f / 1.1)} stroke="#e4e4e7" />
              <text x={PAD.l - 4} y={y(vmax * f / 1.1) + 3} textAnchor="end" fontSize="11" fill="#3f3f46">
                {Math.round((vmax * f) / 1.1)}
              </text>
            </g>
          ))}
          <path d={path} fill="none" stroke="#2563eb" strokeWidth="1.5" />
          <text x={PAD.l} y={H - 5} fontSize="11" fill="#3f3f46">{fmt(t0)}</text>
          <text x={W - PAD.r} y={H - 5} fontSize="11" fill="#3f3f46" textAnchor="end">{fmt(t1)}</text>
          <text x={PAD.l} y={PAD.t + 4} fontSize="11" fill="#3f3f46">µg/m³</text>
        </svg>
      )}
    </div>
  );
}
