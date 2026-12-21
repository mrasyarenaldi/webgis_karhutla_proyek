"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import Chat from "@/components/Chat";
import ForecastPanel from "@/components/ForecastPanel";
import SearchBox from "@/components/SearchBox";
import TrendChart from "@/components/TrendChart";
import type { FlyTarget, StationRef } from "@/components/Map";
import { ISPU_CATEGORIES } from "@/lib/ispu";

const Map = dynamic(() => import("@/components/Map"), { ssr: false });

export default function Home() {
  const [hotspots, setHotspots] = useState(true);
  const [stations, setStations] = useState(true);
  const [boundaries, setBoundaries] = useState(false);
  const [wind, setWind] = useState(false);
  const [hours, setHours] = useState(24);
  const [flyTo, setFlyTo] = useState<FlyTarget | null>(null);
  const [trend, setTrend] = useState<StationRef | null>(null);
  const [tab, setTab] = useState<"chat" | "forecast">("chat");

  return (
    <div className="flex h-screen flex-col md:flex-row">
      <main className="relative h-1/2 flex-1 md:h-full">
        <Map
          showHotspots={hotspots}
          showStations={stations}
          showBoundaries={boundaries}
          showWind={wind}
          hours={hours}
          flyTo={flyTo}
          onSelectStation={setTrend}
        />
        {trend && <TrendChart station={trend} onClose={() => setTrend(null)} />}

        <div className="absolute left-3 top-3 w-64 space-y-2 rounded-lg bg-white p-3 text-sm text-zinc-900 shadow-md">
          <h1 className="text-base font-semibold leading-tight">
            Kalhutra — Karhutla & Kualitas Udara (Kualiotas Udara Per Kota )
          </h1>
          <SearchBox onPick={(lng, lat) => setFlyTo({ lng, lat, nonce: Date.now() })} />
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={hotspots}
              onChange={(e) => setHotspots(e.target.checked)}
            />
            Hotspot (NASA FIRMS)
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={stations}
              onChange={(e) => setStations(e.target.checked)}
            />
            Stasiun PM2.5 (OpenAQ)
          </label>
          <label className="flex items-center gap-2">
            Periode hotspot
            <select
              className="rounded border px-1"
              value={hours}
              onChange={(e) => setHours(Number(e.target.value))}
            >
              <option value={24}>24 jam</option>
              <option value={48}>48 jam</option>
              <option value={72}>3 hari</option>
              <option value={168}>7 hari</option>
            </select>
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={boundaries}
              onChange={(e) => setBoundaries(e.target.checked)}
            />
            Batas provinsi
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={wind} onChange={(e) => setWind(e.target.checked)} />
            Arah angin (Open-Meteo)
          </label>
          <div className="border-t pt-2">
            <p className="mb-1 font-medium">ISPU (estimasi)</p>
            {ISPU_CATEGORIES.map((c) => (
              <div key={c.key} className="flex items-center gap-2">
                <span
                  className="inline-block h-3 w-3 rounded-full"
                  style={{ background: c.color }}
                />
                {c.label} ({c.min}–{c.max})
              </div>
            ))}
            <p className="mt-2 text-xs text-zinc-700">
              Hotspot: <span style={{ color: "#d62828" }}>●</span> tinggi{" "}
              <span style={{ color: "#f77f00" }}>●</span> normal{" "}
              <span style={{ color: "#fcbf49" }}>●</span> rendah
            </p>
          </div>
        </div>
      </main>

      <aside className="h-1/2 w-full border-t border-zinc-200 bg-white text-zinc-900 md:h-full md:w-96 md:border-l md:border-t-0">
        <div role="tablist" className="flex border-b border-zinc-200 text-sm font-semibold">
          {([["chat", "Asisten AI"], ["forecast", "Prediksi PM2.5"]] as const).map(([k, label]) => (
            <button
              key={k}
              role="tab"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className={`flex-1 px-3 py-2 ${tab === k ? "border-b-2 border-blue-600 text-blue-700" : "text-zinc-700 hover:bg-zinc-50"}`}
            >
              {label}
            </button>
          ))}
        </div>
        {/* kedua tab tetap ter-mount agar riwayat chat tidak hilang saat berpindah tab */}
        <div className={`h-[calc(100%-2.5rem)] ${tab === "chat" ? "" : "hidden"}`}>
          <Chat onFocus={(t) => setFlyTo({ ...t, nonce: Date.now() })} />
        </div>
        <div className={`h-[calc(100%-2.5rem)] ${tab === "forecast" ? "" : "hidden"}`}>
          <ForecastPanel
            onPick={(st) => {
              setFlyTo({ lng: st.lng, lat: st.lat, zoom: 10, nonce: Date.now() });
              setTrend({ id: st.id, name: st.name });
            }}
          />
        </div>
      </aside>
    </div>
  );
}
