"use client";

import { useEffect, useState } from "react";
import { ispuCategory, pm25ToIspu } from "@/lib/ispu";
import { Segmented } from "./ui";

export type ForecastPick = { id: number; name: string; lng: number; lat: number };

type Item = {
  id: number; name: string; provinsi: string | null; kabupaten: string | null;
  lng: number; lat: number; now: number; f6: number; f12: number; f24: number;
  better6: boolean | null; better24: boolean | null; mae24: number | null; base24: number | null;
};
type Summary = { generated_at: string; total: number; skipped: number; stations: Item[]; error?: string };

const HORIZONS = [
  { h: 6, key: "f6" as const, label: "+6 jam" },
  { h: 12, key: "f12" as const, label: "+12 jam" },
  { h: 24, key: "f24" as const, label: "+24 jam" },
];

function Dot({ pm25 }: { pm25: number }) {
  const c = ispuCategory(pm25ToIspu(pm25));
  return <span title={c.label} className="inline-block h-3 w-3 shrink-0 rounded-full" style={{ background: c.color }} />;
}

export default function ForecastPanel({ onPick }: { onPick: (s: ForecastPick) => void }) {
  const [data, setData] = useState<Summary | null>(null);
  const [h, setH] = useState(HORIZONS[2]);
  const [idOnly, setIdOnly] = useState(true);

  useEffect(() => {
    let off = false;
    fetch("/api/forecast/summary")
      .then((r) => r.json())
      .then((d) => !off && setData(d))
      .catch((e) => !off && setData({ error: String(e) } as Summary));
    return () => {
      off = true;
    };
  }, []);

  const list = (data?.stations ?? [])
    .filter((s) => !idOnly || s.provinsi)
    .sort((a, b) => b[h.key] - a[h.key]);

  return (
    <div className="flex h-full flex-col text-sm text-ink">
      <div className="space-y-2 border-b border-line p-3">
        <p className="text-slate-soft">
          Prediksi PM2.5 per stasiun. Urut dari yang <strong className="text-ink">diperkirakan paling pekat</strong>. Klik baris untuk melihat lokasi di peta dan grafik detailnya.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <div className="w-56">
            <Segmented
              label="Horizon prediksi"
              value={h.h}
              options={HORIZONS.map((x) => ({ value: x.h, label: x.label }))}
              onChange={(v) => setH(HORIZONS.find((x) => x.h === v)!)}
            />
          </div>
          <label className="flex items-center gap-1">
            <input type="checkbox" checked={idOnly} onChange={(e) => setIdOnly(e.target.checked)} />
            Hanya Indonesia
          </label>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        {!data ? (
          <div className="space-y-2 p-3" aria-label="Menghitung prediksi">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="h-12 animate-pulse rounded-lg bg-mist" style={{ animationDelay: `${i * 80}ms` }} />
            ))}
            <p className="text-xs text-slate-soft">Menghitung prediksi untuk semua stasiun, bisa sampai 30 detik.</p>
          </div>
        ) : data.error ? (
          <p className="p-3 text-red-700">Gagal memuat: {data.error}</p>
        ) : list.length === 0 ? (
          <p className="p-3 text-slate-soft">Belum ada stasiun dengan data cukup (minimal 72 jam kontigu).</p>
        ) : (
          <ul>
            {list.map((s) => {
              const better = h.h === 24 ? s.better24 : h.h === 6 ? s.better6 : null;
              return (
                <li key={s.id}>
                  <button
                    onClick={() => onPick({ id: s.id, name: s.name, lng: s.lng, lat: s.lat })}
                    className="block w-full border-b border-mist px-3 py-2 text-left transition-colors hover:bg-air-soft"
                  >
                    <div className="flex items-center gap-2">
                      <Dot pm25={s[h.key]} />
                      <span className="flex-1 truncate font-medium">{s.name}</span>
                      <span className="font-semibold">{s[h.key].toFixed(1)}</span>
                      <span className="text-xs text-slate-soft">µg/m³</span>
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 pl-5 text-xs text-slate-soft">
                      <span className="flex-1 truncate">{s.kabupaten ?? s.provinsi ?? "luar Indonesia"}</span>
                      <span>
                        sekarang {s.now.toFixed(1)} → {s[h.key].toFixed(1)}{" "}
                        {s[h.key] > s.now + 0.5 ? "▲" : s[h.key] < s.now - 0.5 ? "▼" : "▬"}
                      </span>
                      {better === true && <span className="rounded bg-green-100 px-1 text-green-800">model &gt; baseline</span>}
                      {better === false && <span className="rounded bg-amber-100 px-1 text-amber-900">kurang andal</span>}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {data && !data.error && (
        <p className="border-t border-line p-2 text-xs text-slate-soft">
          {list.length} stasiun ditampilkan ({data.skipped} dilewati: data &lt; 72 jam). Badge &ldquo;kurang andal&rdquo; =
          pada backtest model tidak mengalahkan baseline di horizon itu. Ini perkiraan statistik, bukan peringatan resmi.
        </p>
      )}
    </div>
  );
}
