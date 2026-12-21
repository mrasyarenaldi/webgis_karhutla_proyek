import { supabaseRead } from "./supabase";

export async function getHotspotsGeoJSON(hours = 24) {
  const { data, error } = await supabaseRead().rpc("get_hotspots_geojson", { p_hours: hours });
  if (error) throw new Error(error.message);
  return data;
}

export function haversineKm(lng1: number, lat1: number, lng2: number, lat2: number): number {
  const R = 6371;
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLng = (lng2 - lng1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

type Feature = { geometry: { coordinates: [number, number] }; properties: Record<string, unknown> };

/** Stasiun + jumlah hotspot 24 jam dalam radius 50/100 km dan jarak hotspot terdekat. */
export async function getStationsGeoJSON() {
  const [{ data, error }, hs] = await Promise.all([
    supabaseRead().rpc("get_stations_geojson"),
    getHotspotsGeoJSON(24),
  ]);
  if (error) throw new Error(error.message);
  const pts: [number, number][] = ((hs?.features ?? []) as Feature[]).map((f) => f.geometry.coordinates);
  for (const f of (data?.features ?? []) as Feature[]) {
    const [lng, lat] = f.geometry.coordinates;
    let n50 = 0, n100 = 0, nearest = Infinity;
    for (const [hx, hy] of pts) {
      const d = haversineKm(lng, lat, hx, hy);
      if (d < nearest) nearest = d;
      if (d <= 100) n100++;
      if (d <= 50) n50++;
    }
    f.properties.hotspots_50km = n50;
    f.properties.hotspots_100km = n100;
    f.properties.nearest_hotspot_km = Number.isFinite(nearest) ? Math.round(nearest) : null;
  }
  return data;
}

export async function getAreaSummary(area: string, hours = 24) {
  const { data, error } = await supabaseRead().rpc("area_summary", {
    p_area: area,
    p_hours: hours,
  });
  if (error) throw new Error(error.message);
  return data;
}
