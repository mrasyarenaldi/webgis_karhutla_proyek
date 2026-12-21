"use client";

import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef } from "react";
import { ISPU_CATEGORIES, categoryByKey, ispuCategory } from "@/lib/ispu";

export type FlyTarget = { lng: number; lat: number; zoom?: number; nonce: number };
export type StationRef = { id: number; name: string };

type Props = {
  showHotspots: boolean;
  showStations: boolean;
  showBoundaries: boolean;
  hours: number;
  flyTo: FlyTarget | null;
  onSelectStation: (s: StationRef) => void;
};

// Worker disajikan dari /public (disalin oleh predev/prebuild): bundler Turbopack gagal memuat worker bawaan.
maplibregl.setWorkerUrl("/maplibre-gl-worker.mjs");

const REFRESH_MS = 5 * 60 * 1000;
const esc = (s: unknown) => String(s ?? "-").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export default function Map({ showHotspots, showStations, showBoundaries, hours, flyTo, onSelectStation }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const hoursRef = useRef(hours);
  const reloadRef = useRef<() => Promise<void>>(async () => {});
  const visRef = useRef({ hotspots: showHotspots, stations: showStations, admin: showBoundaries });
  const applyVis = useRef<() => void>(() => {});
  const selectRef = useRef(onSelectStation);
  useEffect(() => {
    selectRef.current = onSelectStation;
  });

  useEffect(() => {
    if (!el.current) return;
    const map = new maplibregl.Map({
      container: el.current,
      center: [113.9, -1.7], // Kalimantan
      zoom: 4.5,
      style: {
        version: 8,
        sources: {
          osm: {
            type: "raster",
            tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
            tileSize: 256,
            attribution: "© OpenStreetMap contributors",
          },
        },
        layers: [{ id: "osm", type: "raster", source: "osm" }],
      },
    });
    mapRef.current = map;
    map.addControl(new maplibregl.NavigationControl(), "top-right");

    const load = async () => {
      const [h, s] = await Promise.all([
        fetch(`/api/hotspots?hours=${hoursRef.current}`).then((r) => r.json()),
        fetch("/api/stations").then((r) => r.json()),
      ]);
      (map.getSource("hotspots") as maplibregl.GeoJSONSource | undefined)?.setData(h);
      (map.getSource("stations") as maplibregl.GeoJSONSource | undefined)?.setData(s);
    };

    reloadRef.current = load;
    applyVis.current = () => {
      for (const [id, on] of Object.entries(visRef.current)) {
        if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
      }
    };

    map.on("load", () => {
      const empty = { type: "FeatureCollection", features: [] } as GeoJSON.FeatureCollection;
      map.addSource("hotspots", { type: "geojson", data: empty });
      map.addSource("stations", { type: "geojson", data: empty });
      map.addSource("admin", { type: "geojson", data: empty });

      map.addLayer({
        id: "admin",
        type: "line",
        source: "admin",
        layout: { visibility: "none" },
        paint: { "line-color": "#334155", "line-width": 1, "line-dasharray": [3, 2] },
      });
      fetch("/api/admin?level=provinsi")
        .then((r) => r.json())
        .then((d) => (map.getSource("admin") as maplibregl.GeoJSONSource | undefined)?.setData(d))
        .catch(console.error);

      map.addLayer({
        id: "hotspots",
        type: "circle",
        source: "hotspots",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 3, 10, 8],
          "circle-color": [
            "match", ["get", "confidence"],
            "h", "#d62828", "n", "#f77f00", "#fcbf49",
          ],
          "circle-stroke-width": 1,
          "circle-stroke-color": "#fff",
          "circle-opacity": 0.85,
        },
      });

      map.addLayer({
        id: "stations",
        type: "circle",
        source: "stations",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 6, 10, 12],
          "circle-color": [
            "step", ["get", "ispu"],
            ISPU_CATEGORIES[0].color,
            51, ISPU_CATEGORIES[1].color,
            101, ISPU_CATEGORIES[2].color,
            201, ISPU_CATEGORIES[3].color,
            301, ISPU_CATEGORIES[4].color,
          ],
          "circle-stroke-width": 2,
          "circle-stroke-color": "#111",
        },
      });

      map.on("click", "hotspots", (e) => {
        const f = e.features?.[0];
        if (!f) return;
        const p = f.properties as Record<string, unknown>;
        new maplibregl.Popup()
          .setLngLat((f.geometry as GeoJSON.Point).coordinates as [number, number])
          .setHTML(
            `<strong>Hotspot</strong><br/>
             Wilayah: ${esc(p.kabupaten)}, ${esc(p.provinsi)}<br/>
             Waktu: ${esc(new Date(String(p.acq_at)).toLocaleString("id-ID"))}<br/>
             Confidence: ${esc(p.confidence)} · FRP: ${esc(p.frp)} MW<br/>
             Satelit: ${esc(p.satellite)}`,
          )
          .addTo(map);
      });

      map.on("click", "stations", (e) => {
        const f = e.features?.[0];
        if (!f) return;
        const p = f.properties as Record<string, unknown>;
        const cat = categoryByKey(String(p.category)) ?? ispuCategory(Number(p.ispu));
        const popup = new maplibregl.Popup()
          .setLngLat((f.geometry as GeoJSON.Point).coordinates as [number, number])
          .setHTML(
            `<strong>${esc(p.name)}</strong><br/>
             Wilayah: ${esc(p.kabupaten)}, ${esc(p.provinsi)}<br/>
             PM2.5: <strong>${esc(p.pm25)}</strong> µg/m³<br/>
             ISPU (estimasi): <strong>${esc(p.ispu)}</strong> — ${esc(cat.label)}<br/>
             <small>${esc(cat.advice)}</small><br/>
             <small>Diukur: ${esc(new Date(String(p.measured_at)).toLocaleString("id-ID"))}</small><br/>
             <button type="button" data-trend style="margin-top:6px;padding:2px 8px;border:1px solid #2563eb;border-radius:4px;color:#2563eb">Lihat tren PM2.5</button>`,
          )
          .addTo(map);
        popup
          .getElement()
          ?.querySelector("[data-trend]")
          ?.addEventListener("click", () => selectRef.current({ id: Number(p.id), name: String(p.name) }));
      });

      for (const id of ["hotspots", "stations"]) {
        map.on("mouseenter", id, () => (map.getCanvas().style.cursor = "pointer"));
        map.on("mouseleave", id, () => (map.getCanvas().style.cursor = ""));
      }

      applyVis.current();
      load().catch(console.error);
    });

    const timer = setInterval(() => load().catch(console.error), REFRESH_MS);
    return () => {
      clearInterval(timer);
      map.remove();
    };
  }, []);

  useEffect(() => {
    visRef.current = { hotspots: showHotspots, stations: showStations, admin: showBoundaries };
    applyVis.current();
  }, [showHotspots, showStations, showBoundaries]);

  useEffect(() => {
    hoursRef.current = hours;
    reloadRef.current().catch(console.error);
  }, [hours]);

  useEffect(() => {
    if (flyTo) mapRef.current?.flyTo({ center: [flyTo.lng, flyTo.lat], zoom: flyTo.zoom ?? 9 });
  }, [flyTo]);

  return <div ref={el} className="h-full w-full" />;
}
