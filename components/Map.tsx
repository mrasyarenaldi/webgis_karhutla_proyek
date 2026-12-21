"use client";

import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef } from "react";
import { ISPU_CATEGORIES } from "@/lib/ispu";

export type FlyTarget = { lng: number; lat: number; zoom?: number; nonce: number };
export type Selection = {
  kind: "station" | "hotspot";
  props: Record<string, unknown>;
  lng: number;
  lat: number;
};
export type MapData = { hotspots: GeoJSON.FeatureCollection; stations: GeoJSON.FeatureCollection };

type Props = {
  showHotspots: boolean;
  showStations: boolean;
  showBoundaries: boolean;
  showWind: boolean;
  hours: number;
  /** Satu boolean per kategori ISPU (urutan ISPU_CATEGORIES); false = stasiun kategori itu disembunyikan. */
  ispuActive: boolean[];
  flyTo: FlyTarget | null;
  selected: { lng: number; lat: number } | null;
  onSelect: (s: Selection | null) => void;
  onData: (d: MapData) => void;
};

// Worker disajikan dari /public (disalin oleh predev/prebuild): bundler Turbopack gagal memuat worker bawaan.
maplibregl.setWorkerUrl("/maplibre-gl-worker.mjs");

const REFRESH_MS = 5 * 60 * 1000;
const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };
const esc = (s: unknown) => String(s ?? "-").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const LAYERS_OF = {
  hotspots: ["hotspots-pulse", "hotspots"],
  stations: ["stations"],
  boundaries: ["admin"],
  wind: ["wind"],
} as const;

const CONF_COLOR: maplibregl.ExpressionSpecification = ["match", ["get", "confidence"], "h", "#d62828", "n", "#f77f00", "#fcbf49"];

export default function Map({
  showHotspots, showStations, showBoundaries, showWind, hours, ispuActive, flyTo, selected, onSelect, onData,
}: Props) {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const hoursRef = useRef(hours);
  const reloadRef = useRef<() => Promise<void>>(async () => {});
  const selectRef = useRef(onSelect);
  const dataRef = useRef(onData);
  const visRef = useRef({ hotspots: showHotspots, stations: showStations, boundaries: showBoundaries, wind: showWind });
  const ispuRef = useRef(ispuActive);
  const selectedRef = useRef(selected);
  const applyVis = useRef<() => void>(() => {});
  const applyIspu = useRef<() => void>(() => {});
  const applySelected = useRef<() => void>(() => {});

  useEffect(() => {
    selectRef.current = onSelect;
    dataRef.current = onData;
  });

  useEffect(() => {
    if (!el.current) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const map = new maplibregl.Map({
      container: el.current,
      center: [113.9, -1.7],
      zoom: 4.5,
      attributionControl: { compact: true },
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
        // Basemap didesaturasi agar warna data (hotspot, ISPU) menjadi yang paling menonjol
        layers: [
          {
            id: "osm",
            type: "raster",
            source: "osm",
            paint: { "raster-saturation": -0.8, "raster-contrast": -0.12, "raster-brightness-min": 0.06 },
          },
        ],
      },
    });
    mapRef.current = map;
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");

    // Peta ikut menyesuaikan saat laci samping dibuka/ditutup
    const ro = new ResizeObserver(() => map.resize());
    ro.observe(el.current);

    const load = async () => {
      const [h, s] = await Promise.all([
        fetch(`/api/hotspots?hours=${hoursRef.current}`).then((r) => r.json()),
        fetch("/api/stations").then((r) => r.json()),
      ]);
      if (h?.features && s?.features) {
        (map.getSource("hotspots") as maplibregl.GeoJSONSource | undefined)?.setData(h);
        (map.getSource("stations") as maplibregl.GeoJSONSource | undefined)?.setData(s);
        dataRef.current({ hotspots: h, stations: s });
      }
      fetch("/api/wind")
        .then((r) => r.json())
        .then((w) => w.features && (map.getSource("wind") as maplibregl.GeoJSONSource | undefined)?.setData(w))
        .catch(console.error);
    };
    reloadRef.current = load;

    applyVis.current = () => {
      for (const [key, ids] of Object.entries(LAYERS_OF)) {
        const on = visRef.current[key as keyof typeof LAYERS_OF];
        for (const id of ids) if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
      }
    };
    applyIspu.current = () => {
      if (!map.getLayer("stations")) return;
      const on = ispuRef.current;
      if (on.every(Boolean)) return map.setFilter("stations", null);
      const parts = ISPU_CATEGORIES.filter((_, i) => on[i]).map(
        (c) => ["all", [">=", ["get", "ispu"], c.min], ["<=", ["get", "ispu"], c.max]] as maplibregl.ExpressionSpecification,
      );
      map.setFilter("stations", parts.length ? ["any", ...parts] : ["==", ["get", "ispu"], -1]);
    };
    applySelected.current = () => {
      const s = selectedRef.current;
      (map.getSource("selected") as maplibregl.GeoJSONSource | undefined)?.setData(
        s ? { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [s.lng, s.lat] } } : EMPTY,
      );
    };

    const tip = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 14, className: "tip" });
    let tipKey = "";
    const visibleLayers = (ids: string[]) => ids.filter((i) => map.getLayer(i));

    map.on("load", () => {
      map.addSource("hotspots", { type: "geojson", data: EMPTY });
      map.addSource("stations", { type: "geojson", data: EMPTY });
      map.addSource("admin", { type: "geojson", data: EMPTY });
      map.addSource("wind", { type: "geojson", data: EMPTY });
      map.addSource("selected", { type: "geojson", data: EMPTY });

      // Ikon panah angin (menunjuk utara; diputar sesuai arah tujuan)
      const c = document.createElement("canvas");
      c.width = c.height = 48;
      const g = c.getContext("2d")!;
      g.fillStyle = "#0f6e8c";
      g.strokeStyle = "#fff";
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(24, 3); g.lineTo(38, 40); g.lineTo(24, 31); g.lineTo(10, 40); g.closePath();
      g.stroke();
      g.fill();
      map.addImage("wind-arrow", g.getImageData(0, 0, 48, 48));

      map.addLayer({
        id: "admin",
        type: "line",
        source: "admin",
        layout: { visibility: "none" },
        paint: { "line-color": "#334155", "line-width": 1, "line-dasharray": [3, 2] },
      });
      fetch("/api/admin?level=provinsi")
        .then((r) => r.json())
        .then((d) => d.features && (map.getSource("admin") as maplibregl.GeoJSONSource | undefined)?.setData(d))
        .catch(console.error);

      map.addLayer({
        id: "wind",
        type: "symbol",
        source: "wind",
        layout: {
          visibility: "none",
          "icon-image": "wind-arrow",
          "icon-rotate": ["get", "bearing"],
          "icon-rotation-alignment": "map",
          "icon-allow-overlap": true,
          "icon-size": ["interpolate", ["linear"], ["get", "speed"], 0, 0.3, 10, 0.75],
        },
        paint: { "icon-opacity": 0.8 },
      });

      // Denyut hanya untuk hotspot confidence tinggi: satu-satunya gerak otomatis di peta
      map.addLayer({
        id: "hotspots-pulse",
        type: "circle",
        source: "hotspots",
        filter: ["==", ["get", "confidence"], "h"],
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 5, 10, 13],
          "circle-color": "#d62828",
          "circle-opacity": reduceMotion ? 0.2 : 0.4,
          "circle-blur": 0.4,
        },
      });

      map.addLayer({
        id: "hotspots",
        type: "circle",
        source: "hotspots",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 3, 10, 8],
          "circle-color": CONF_COLOR,
          "circle-stroke-width": 1,
          "circle-stroke-color": "#fff",
          "circle-opacity": 0.9,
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
          "circle-stroke-width": 2.5,
          "circle-stroke-color": "#fff",
        },
      });

      map.addLayer({
        id: "selected-ring",
        type: "circle",
        source: "selected",
        paint: {
          "circle-radius": 18,
          "circle-color": "rgba(15,110,140,0.12)",
          "circle-stroke-color": "#0f6e8c",
          "circle-stroke-width": 3,
        },
      });

      applyVis.current();
      applyIspu.current();
      applySelected.current();
      load().catch(console.error);
    });

    // ── Interaksi ──
    map.on("click", (e) => {
      const at = (ids: string[]) => map.queryRenderedFeatures(e.point, { layers: visibleLayers(ids) })[0];
      const st = at(["stations"]);
      const hs = st ? undefined : at(["hotspots"]);
      const wd = st || hs ? undefined : at(["wind"]);
      const hit = st ?? hs;
      if (hit) {
        const [lng, lat] = (hit.geometry as GeoJSON.Point).coordinates;
        selectRef.current({
          kind: st ? "station" : "hotspot",
          props: (hit.properties ?? {}) as Record<string, unknown>,
          lng,
          lat,
        });
        return;
      }
      if (wd) {
        const p = wd.properties as Record<string, unknown>;
        new maplibregl.Popup()
          .setLngLat(e.lngLat)
          .setHTML(
            `<strong>Angin permukaan</strong><br/>Kecepatan: ${esc(Number(p.speed).toFixed(1))} m/s<br/>
             Dari arah: ${esc(Math.round(Number(p.from)))}° (panah menunjuk ke arah tujuan)<br/>
             <small>Sumber: Open-Meteo</small>`,
          )
          .addTo(map);
        return;
      }
      selectRef.current(null);
    });

    map.on("mousemove", (e) => {
      const f = map.queryRenderedFeatures(e.point, { layers: visibleLayers(["stations", "hotspots"]) })[0];
      map.getCanvas().style.cursor = f ? "pointer" : "";
      if (!f) {
        if (tipKey) tip.remove();
        tipKey = "";
        return;
      }
      const [lng, lat] = (f.geometry as GeoJSON.Point).coordinates;
      const key = `${f.layer.id}:${lng},${lat}`;
      if (key === tipKey) return;
      tipKey = key;
      const p = f.properties as Record<string, unknown>;
      const html =
        f.layer.id === "stations"
          ? `${esc(p.name)} · PM2.5 <strong>${esc(p.pm25)}</strong>`
          : `Hotspot · ${esc(p.kabupaten ?? p.provinsi ?? "wilayah tak diketahui")}`;
      tip.setLngLat([lng, lat]).setHTML(html).addTo(map);
    });
    map.on("mouseout", () => {
      tip.remove();
      tipKey = "";
    });

    // ── Animasi denyut (±20 fps, berhenti otomatis di tab latar belakang) ──
    let raf = 0;
    let last = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (now - last < 50 || !map.getLayer("selected-ring")) return;
      last = now;
      const t = (now % 2400) / 2400;
      if (visRef.current.hotspots && map.getLayer("hotspots-pulse")) {
        const k = 1 + 1.8 * t;
        map.setPaintProperty("hotspots-pulse", "circle-radius", ["interpolate", ["linear"], ["zoom"], 4, 4 * k, 10, 9 * k]);
        map.setPaintProperty("hotspots-pulse", "circle-opacity", 0.5 * (1 - t));
      }
      if (selectedRef.current) {
        map.setPaintProperty("selected-ring", "circle-radius", 16 + 8 * t);
        map.setPaintProperty("selected-ring", "circle-stroke-opacity", 1 - 0.6 * t);
      }
    };
    if (!reduceMotion) raf = requestAnimationFrame(tick);

    const timer = setInterval(() => load().catch(console.error), REFRESH_MS);
    return () => {
      cancelAnimationFrame(raf);
      clearInterval(timer);
      ro.disconnect();
      tip.remove();
      map.remove();
    };
  }, []);

  useEffect(() => {
    visRef.current = { hotspots: showHotspots, stations: showStations, boundaries: showBoundaries, wind: showWind };
    applyVis.current();
  }, [showHotspots, showStations, showBoundaries, showWind]);

  useEffect(() => {
    ispuRef.current = ispuActive;
    applyIspu.current();
  }, [ispuActive]);

  useEffect(() => {
    selectedRef.current = selected;
    applySelected.current();
  }, [selected]);

  useEffect(() => {
    hoursRef.current = hours;
    reloadRef.current().catch(console.error);
  }, [hours]);

  useEffect(() => {
    if (flyTo) mapRef.current?.flyTo({ center: [flyTo.lng, flyTo.lat], zoom: flyTo.zoom ?? 9, essential: true });
  }, [flyTo]);

  return <div ref={el} className="h-full w-full" />;
}
