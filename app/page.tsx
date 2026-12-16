"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import Chat from "@/components/Chat";
import { ISPU_CATEGORIES } from "@/lib/ispu";

const Map = dynamic(() => import("@/components/Map"), { ssr: false });

export default function Home() {
  const [hotspots, setHotspots] = useState(true);
  const [stations, setStations] = useState(true);

  return (
    <div className="flex h-screen flex-col md:flex-row">
      <main className="relative h-1/2 flex-1 md:h-full">
        <Map showHotspots={hotspots} showStations={stations} />

        <div className="absolute left-3 top-3 w-60 space-y-2 rounded-lg bg-white/95 p-3 text-xs shadow">
          <h1 className="text-sm font-semibold">
            Kalhutra — Karhutla & Kualitas Udara (Kualiotas Udara Per Kota )
          </h1>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={hotspots}
              onChange={(e) => setHotspots(e.target.checked)}
            />
            Hotspot 24 jam (NASA FIRMS)
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={stations}
              onChange={(e) => setStations(e.target.checked)}
            />
            Stasiun PM2.5 (OpenAQ)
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
            <p className="mt-2 text-[11px] text-zinc-500">
              Hotspot: <span style={{ color: "#d62828" }}>●</span> tinggi{" "}
              <span style={{ color: "#f77f00" }}>●</span> normal{" "}
              <span style={{ color: "#fcbf49" }}>●</span> rendah
            </p>
          </div>
        </div>
      </main>

      <aside className="h-1/2 w-full border-t border-zinc-200 bg-white md:h-full md:w-96 md:border-l md:border-t-0">
        <div className="border-b border-zinc-200 px-3 py-2 text-sm font-semibold">
          Asisten AI
        </div>
        <div className="h-[calc(100%-2.5rem)]">
          <Chat />
        </div>
      </aside>
    </div>
  );
}
