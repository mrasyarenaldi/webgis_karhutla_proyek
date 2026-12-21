"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import Chat, { type ChatAsk } from "@/components/Chat";
import ControlPanel, { type Layers, type Stats } from "@/components/ControlPanel";
import DetailCard from "@/components/DetailCard";
import ForecastPanel, { type ForecastPick } from "@/components/ForecastPanel";
import type { FlyTarget, MapData, Selection } from "@/components/Map";
import { cx } from "@/components/ui";
import { ISPU_CATEGORIES } from "@/lib/ispu";

const Map = dynamic(() => import("@/components/Map"), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse bg-mist" aria-label="Memuat peta" />,
});

type Tab = "chat" | "forecast";
const TABS: { key: Tab; label: string }[] = [
  { key: "chat", label: "Asisten AI" },
  { key: "forecast", label: "Prediksi PM2.5" },
];

export default function Home() {
  const [layers, setLayers] = useState<Layers>({ hotspots: true, stations: true, boundaries: false, wind: false });
  const [hours, setHours] = useState(24);
  const [ispuActive, setIspuActive] = useState<boolean[]>(ISPU_CATEGORIES.map(() => true));
  const [flyTo, setFlyTo] = useState<FlyTarget | null>(null);
  const [sel, setSel] = useState<Selection | null>(null);
  const [data, setData] = useState<MapData | null>(null);
  const [tab, setTab] = useState<Tab>("chat");
  const [open, setOpen] = useState(false);
  const [ask, setAsk] = useState<ChatAsk | null>(null);
  const [ctl, setCtl] = useState({ wide: true, narrow: false });

  const stats = useMemo<Stats>(() => {
    const hs = data?.hotspots.features ?? [];
    const st = data?.stations.features ?? [];
    let worst: Stats["worst"] = null;
    let unhealthy = 0;
    for (const f of st) {
      const ispu = Number(f.properties?.ispu);
      if (ispu > 100) unhealthy++;
      if (Number.isFinite(ispu) && (!worst || ispu > worst.ispu)) {
        worst = { id: Number(f.properties?.id), name: String(f.properties?.name), ispu };
      }
    }
    return {
      hotspots: hs.length,
      highConf: hs.filter((f) => f.properties?.confidence === "h").length,
      stations: st.length,
      unhealthy,
      worst,
    };
  }, [data]);

  const fly = (lng: number, lat: number, zoom?: number) => setFlyTo({ lng, lat, zoom, nonce: Date.now() });
  const isMobile = () => window.matchMedia("(max-width: 767px)").matches;

  function selectStation(id: number, fallback: { name: string; lng: number; lat: number }) {
    const f = data?.stations.features.find((x) => Number(x.properties?.id) === id);
    const [lng, lat] = f ? (f.geometry as GeoJSON.Point).coordinates : [fallback.lng, fallback.lat];
    setSel({ kind: "station", props: f?.properties ?? { id, name: fallback.name }, lng, lat });
    setCtl((c) => ({ ...c, wide: false }));
    fly(lng, lat, 10);
    if (isMobile()) setOpen(false); // di ponsel, tutup laci agar peta dan kartu terlihat
  }

  function pickTab(k: Tab) {
    if (open && tab === k) setOpen(false);
    else {
      setTab(k);
      setOpen(true);
    }
  }

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-mist">
      <main className="relative min-w-0 flex-1">
        <Map
          showHotspots={layers.hotspots}
          showStations={layers.stations}
          showBoundaries={layers.boundaries}
          showWind={layers.wind}
          hours={hours}
          ispuActive={ispuActive}
          flyTo={flyTo}
          selected={sel ? { lng: sel.lng, lat: sel.lat } : null}
          onSelect={(s) => {
            setSel(s);
            if (s) setCtl((c) => ({ ...c, wide: false })); // beri ruang untuk kartu detail
          }}
          onData={setData}
        />

        <ControlPanel
          layers={layers}
          setLayers={setLayers}
          hours={hours}
          setHours={setHours}
          ispuActive={ispuActive}
          toggleIspu={(i) => setIspuActive((a) => a.map((v, j) => (j === i ? !v : v)))}
          stats={stats}
          wide={ctl.wide}
          narrow={ctl.narrow}
          onToggle={() => setCtl((c) => ({ wide: !c.wide, narrow: !c.narrow }))}
          onSearch={(lng, lat) => fly(lng, lat)}
          onPickWorst={() => stats.worst && selectStation(stats.worst.id, { name: stats.worst.name, lng: 0, lat: 0 })}
        />

        {/* Tombol laci: bawah-tengah di ponsel, kanan-atas di layar lebar */}
        <div
          role="tablist"
          aria-label="Panel samping"
          className="absolute bottom-4 left-1/2 z-20 flex -translate-x-1/2 gap-1 rounded-full border border-line bg-white p-1 shadow-lg md:bottom-auto md:left-auto md:right-3 md:top-3 md:translate-x-0"
        >
          {TABS.map((t) => (
            <button
              key={t.key}
              role="tab"
              aria-selected={open && tab === t.key}
              onClick={() => pickTab(t.key)}
              className={cx(
                "whitespace-nowrap rounded-full px-3.5 py-2 text-sm font-medium transition-colors duration-200 md:px-4",
                open && tab === t.key ? "bg-ink text-white" : "text-ink hover:bg-mist",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        {sel && (
          <DetailCard
            key={`${sel.kind}:${sel.lng},${sel.lat}`}
            selection={sel}
            onClose={() => setSel(null)}
            onAsk={(text) => {
              setAsk({ text, nonce: Date.now() });
              setTab("chat");
              setOpen(true);
            }}
            className={cx(
              "absolute inset-x-3 bottom-20 z-10 md:inset-x-auto md:bottom-3 md:left-3 md:w-[25rem]",
              open && "max-md:hidden",
            )}
          />
        )}
      </main>

      <aside
        inert={!open}
        aria-label="Asisten dan prediksi"
        className={cx(
          "z-30 overflow-hidden bg-white",
          "fixed inset-x-0 bottom-0 h-[64dvh] rounded-t-2xl border-t border-line shadow-2xl transition-transform duration-300 ease-out",
          open ? "translate-y-0" : "translate-y-full",
          "md:static md:h-full md:translate-y-0 md:rounded-none md:border-l md:border-t-0 md:shadow-none md:transition-[width]",
          open ? "md:w-[25rem]" : "md:w-0 md:border-l-0",
        )}
      >
        <div className="flex h-full flex-col md:w-[25rem]">
          <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
            <h2 className="text-sm font-semibold">{TABS.find((t) => t.key === tab)?.label}</h2>
            <button
              onClick={() => setOpen(false)}
              aria-label="Tutup panel samping"
              className="grid h-8 w-8 place-items-center rounded-full text-xl leading-none text-slate-soft transition hover:bg-mist hover:text-ink"
            >
              ×
            </button>
          </div>
          {/* Kedua panel tetap ter-mount agar riwayat chat tidak hilang saat berpindah tab */}
          <div className={cx("min-h-0 flex-1", tab !== "chat" && "hidden")}>
            <Chat ask={ask} onFocus={(t) => fly(t.lng, t.lat, t.zoom)} />
          </div>
          <div className={cx("min-h-0 flex-1", tab !== "forecast" && "hidden")}>
            <ForecastPanel
              onPick={(s: ForecastPick) => selectStation(s.id, { name: s.name, lng: s.lng, lat: s.lat })}
            />
          </div>
        </div>
      </aside>
    </div>
  );
}
