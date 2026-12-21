// Geocoding ringan (Nominatim OSM) untuk mengarahkan peta dari jawaban chatbot.
// Hasil di-cache di memori; Nominatim membatasi ±1 request/detik, cukup untuk prototipe.
export type MapTarget = { lng: number; lat: number; zoom: number; label: string };

const cache = new Map<string, MapTarget | null>();
const PROVINCE_LEVEL = new Set(["state", "region", "province"]);

export async function geocodeArea(area: string): Promise<MapTarget | null> {
  const key = area.trim().toLowerCase();
  if (cache.has(key)) return cache.get(key)!;
  let out: MapTarget | null = null;
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=id&q=${encodeURIComponent(area)}`;
    const r = await fetch(url, {
      headers: { "User-Agent": "kalhutra-webgis/0.1" },
      signal: AbortSignal.timeout(5000),
    });
    const d: { lat: string; lon: string; display_name: string; addresstype?: string }[] = await r.json();
    if (d[0]) {
      out = {
        lng: Number(d[0].lon),
        lat: Number(d[0].lat),
        zoom: PROVINCE_LEVEL.has(d[0].addresstype ?? "") ? 7 : 10,
        label: d[0].display_name.split(",")[0],
      };
    }
  } catch {
    out = null;
  }
  if (out) cache.set(key, out); // jangan cache kegagalan
  return out;
}
