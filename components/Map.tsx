"use client";

import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef } from "react";
import { ISPU_CATEGORIES, categoryByKey, ispuCategory } from "@/lib/ispu";

type Props = { showHotspots: boolean; showStations: boolean };

// Worker disajikan dari /public (disalin oleh predev/prebuild): bundler Turbopack gagal memuat worker bawaan.
maplibregl.setWorkerUrl("/maplibre-gl-worker.mjs");

const REFRESH_MS = 5 * 60 * 1000;
const esc = (s: unknown) => String(s ?? "-").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export default function Map({ showHotspots, showStations }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);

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
        fetch("/api/hotspots?hours=24").then((r) => r.json()),
        fetch("/api/stations").then((r) => r.json()),
      ]);
      (map.getSource("hotspots") as maplibregl.GeoJSONSource | undefined)?.setData(h);
      (map.getSource("stations") as maplibregl.GeoJSONSource | undefined)?.setData(s);
    };

    map.on("load", () => {
      const empty = { type: "FeatureCollection", features: [] } as GeoJSON.FeatureCollection;
      map.addSource("hotspots", { type: "geojson", data: empty });
      map.addSource("stations", { type: "geojson", data: empty });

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
        new maplibregl.Popup()
          .setLngLat((f.geometry as GeoJSON.Point).coordinates as [number, number])
          .setHTML(
            `<strong>${esc(p.name)}</strong><br/>
             Wilayah: ${esc(p.kabupaten)}, ${esc(p.provinsi)}<br/>
             PM2.5: <strong>${esc(p.pm25)}</strong> µg/m³<br/>
             ISPU (estimasi): <strong>${esc(p.ispu)}</strong> — ${esc(cat.label)}<br/>
             <small>${esc(cat.advice)}</small><br/>
             <small>Diukur: ${esc(new Date(String(p.measured_at)).toLocaleString("id-ID"))}</small>`,
          )
          .addTo(map);
      });

      for (const id of ["hotspots", "stations"]) {
        map.on("mouseenter", id, () => (map.getCanvas().style.cursor = "pointer"));
        map.on("mouseleave", id, () => (map.getCanvas().style.cursor = ""));
      }

      load().catch(console.error);
    });

    const timer = setInterval(() => load().catch(console.error), REFRESH_MS);
    return () => {
      clearInterval(timer);
      map.remove();
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    map.setLayoutProperty("hotspots", "visibility", showHotspots ? "visible" : "none");
    map.setLayoutProperty("stations", "visibility", showStations ? "visible" : "none");
  }, [showHotspots, showStations]);

  return <div ref={el} className="h-full w-full" />;
}
