"use client";

import { useState } from "react";
import { ISPU_CATEGORIES } from "@/lib/ispu";
import SearchBox from "./SearchBox";
import { Segmented, Switch, cx, useCountUp } from "./ui";

export type Layers = { hotspots: boolean; stations: boolean; boundaries: boolean; wind: boolean };
export type Stats = {
  hotspots: number;
  highConf: number;
  stations: number;
  unhealthy: number;
  worst: { id: number; name: string; ispu: number } | null;
};

const PERIODS = [
  { value: 24, label: "24 jam" },
  { value: 48, label: "48 jam" },
  { value: 72, label: "3 hari" },
  { value: 168, label: "7 hari" },
];

function Count({ n }: { n: number }) {
  return <>{Math.round(useCountUp(n)).toLocaleString("id-ID")}</>;
}

function Row({ dot, label, checked, onChange }: { dot: string; label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="h-2.5 w-2.5 rounded-full" style={{ background: dot }} />
      <span className="flex-1 text-sm">{label}</span>
      <Switch checked={checked} onChange={onChange} label={label} />
    </div>
  );
}

export default function ControlPanel({
  layers, setLayers, hours, setHours, ispuActive, toggleIspu, stats, onSearch, onPickWorst, wide, narrow, onToggle,
}: {
  /** Terbuka di layar lebar / di ponsel. Dikendalikan halaman agar bisa menutup otomatis saat kartu detail muncul. */
  wide: boolean;
  narrow: boolean;
  onToggle: () => void;
  layers: Layers;
  setLayers: (l: Layers) => void;
  hours: number;
  setHours: (h: number) => void;
  ispuActive: boolean[];
  toggleIspu: (i: number) => void;
  stats: Stats;
  onSearch: (lng: number, lat: number) => void;
  onPickWorst: () => void;
}) {
  const [peek, setPeek] = useState<number | null>(null);
  const set = (k: keyof Layers) => (v: boolean) => setLayers({ ...layers, [k]: v });
  const shown = peek != null ? ISPU_CATEGORIES[peek] : null;

  return (
    <div className="absolute left-3 right-3 top-3 z-10 md:right-auto md:w-[20rem]">
      <div className="overflow-hidden rounded-2xl border border-line bg-white shadow-lg">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={wide}
          className="flex w-full items-center gap-3 px-4 py-3 text-left"
        >
          <div className="flex-1">
            <h1 className="text-lg font-semibold leading-tight">Kalhutra</h1>
            <p className="text-xs text-slate-soft">Karhutla dan kualitas udara Indonesia</p>
          </div>
          <span aria-hidden className={cx("text-slate-soft transition-transform duration-200", wide && "md:rotate-180", narrow && "max-md:rotate-180")}>
            ▾
          </span>
          <span className="sr-only">Buka atau tutup panel lapisan</span>
        </button>

        <div
          className={cx(
            "grid transition-[grid-template-rows] duration-300 ease-out",
            wide ? "md:grid-rows-[1fr]" : "md:grid-rows-[0fr]",
            narrow ? "max-md:grid-rows-[1fr]" : "max-md:grid-rows-[0fr]",
          )}
        >
          <div className="min-h-0 overflow-hidden">
            <div className="max-h-[calc(100dvh-7rem)] space-y-4 overflow-y-auto border-t border-line px-4 py-3">
              <SearchBox onPick={onSearch} />

              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-lg bg-mist px-2.5 py-2">
                  <div className="tabnum text-lg font-semibold leading-tight text-ember"><Count n={stats.hotspots} /></div>
                  <div className="text-xs leading-tight text-slate-soft">hotspot</div>
                </div>
                <div className="rounded-lg bg-mist px-2.5 py-2">
                  <div className="tabnum text-lg font-semibold leading-tight"><Count n={stats.stations} /></div>
                  <div className="text-xs leading-tight text-slate-soft">stasiun</div>
                </div>
                <div className="rounded-lg bg-mist px-2.5 py-2">
                  <div className="tabnum text-lg font-semibold leading-tight"><Count n={stats.unhealthy} /></div>
                  <div className="text-xs leading-tight text-slate-soft">tidak sehat+</div>
                </div>
              </div>
              {stats.worst && stats.worst.ispu > 100 && (
                <button
                  onClick={onPickWorst}
                  className="-mt-2 w-full rounded-lg bg-air-soft px-3 py-2 text-left text-xs text-ink transition hover:brightness-95"
                >
                  Terburuk saat ini: <strong>{stats.worst.name}</strong>, ISPU {stats.worst.ispu}. Lihat di peta
                </button>
              )}

              <div className="space-y-2.5">
                <Row dot="#e4572e" label="Hotspot (NASA FIRMS)" checked={layers.hotspots} onChange={set("hotspots")} />
                <Row dot="#2e9e4f" label="Stasiun PM2.5 (OpenAQ)" checked={layers.stations} onChange={set("stations")} />
                <Row dot="#334155" label="Batas provinsi" checked={layers.boundaries} onChange={set("boundaries")} />
                <Row dot="#0f6e8c" label="Arah angin (Open-Meteo)" checked={layers.wind} onChange={set("wind")} />
              </div>

              <div>
                <p className="mb-1.5 text-xs font-medium text-slate-soft">Periode hotspot</p>
                <Segmented label="Periode hotspot" value={hours} options={PERIODS} onChange={setHours} />
              </div>

              <div>
                <p className="mb-1.5 text-xs font-medium text-slate-soft">ISPU estimasi. Klik untuk menyaring stasiun</p>
                <div className="flex gap-1" onMouseLeave={() => setPeek(null)}>
                  {ISPU_CATEGORIES.map((c, i) => (
                    <button
                      key={c.key}
                      type="button"
                      aria-pressed={ispuActive[i]}
                      aria-label={`${c.label} ${c.min} sampai ${c.max}`}
                      onClick={() => toggleIspu(i)}
                      onMouseEnter={() => setPeek(i)}
                      onFocus={() => setPeek(i)}
                      onBlur={() => setPeek(null)}
                      className={cx(
                        "h-3 flex-1 rounded-full transition-all duration-200 hover:h-4",
                        ispuActive[i] ? "opacity-100" : "opacity-25",
                      )}
                      style={{ background: c.color }}
                    />
                  ))}
                </div>
                <p className="mt-1.5 min-h-4 text-xs text-ink">
                  {shown ? (
                    <>
                      <strong>{shown.label}</strong> (ISPU {shown.min}–{shown.max})
                    </>
                  ) : (
                    <span className="text-slate-soft">Baik sampai Berbahaya</span>
                  )}
                </p>
                <p className="mt-1 text-xs text-slate-soft">
                  Hotspot:{" "}
                  <span className="text-[#d62828]">●</span> tinggi <span className="text-[#f77f00]">●</span> normal{" "}
                  <span className="text-[#fcbf49]">●</span> rendah
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
