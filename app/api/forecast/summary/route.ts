import { getStationsGeoJSON } from "@/lib/data";
import { forecastStation, type HotspotPt } from "@/lib/forecast";
import { supabaseRead } from "@/lib/supabase";

// Ringkasan prediksi untuk semua stasiun aktif (dipakai menu "Prediksi").
// Hasil di-cache 15 menit di memori server karena menghitung ±80 model per panggilan.
const DAYS = 14;
const TTL = 15 * 60_000;
const CONCURRENCY = 8;
let cache: { at: number; body: unknown } | null = null;

type StationFeature = {
  geometry: { coordinates: [number, number] };
  properties: { id: number; name: string; provinsi: string | null; kabupaten: string | null; pm25: number };
};

async function allHotspots(since: string): Promise<HotspotPt[]> {
  const db = supabaseRead();
  const out: HotspotPt[] = [];
  for (let from = 0; from < 30000; from += 1000) {
    const { data, error } = await db
      .from("hotspots")
      .select("acq_at, lat, lon")
      .gte("acq_at", since)
      .range(from, from + 999);
    if (error || !data?.length) break;
    out.push(...(data as HotspotPt[]));
    if (data.length < 1000) break;
  }
  return out;
}

export async function GET() {
  if (cache && Date.now() - cache.at < TTL) {
    return Response.json(cache.body, { headers: { "Cache-Control": "public, s-maxage=900" } });
  }
  try {
    const since = new Date(Date.now() - DAYS * 86400_000).toISOString();
    const [stations, hotspots] = await Promise.all([getStationsGeoJSON(), allHotspots(since)]);
    const feats = (stations?.features ?? []) as StationFeature[];
    const db = supabaseRead();

    const results: unknown[] = [];
    let skipped = 0;
    let i = 0;
    await Promise.all(
      Array.from({ length: CONCURRENCY }, async () => {
        while (i < feats.length) {
          const f = feats[i++];
          const { data } = await db
            .from("readings")
            .select("measured_at, pm25")
            .eq("station_id", f.properties.id)
            .gte("measured_at", since)
            .order("measured_at", { ascending: true })
            .limit(1000);
          const [lng, lat] = f.geometry.coordinates;
          const r = forecastStation(data ?? [], hotspots, { lng, lat });
          if ("error" in r) {
            skipped++;
            continue;
          }
          const at = (h: number) => r.forecast[h - 1].pm25;
          const m = (h: number) => r.metrics.find((x) => x.horizon_h === h);
          const better = (h: number) => {
            const x = m(h);
            return x ? x.mae_model < x.mae_baseline : null;
          };
          results.push({
            id: f.properties.id,
            name: f.properties.name,
            provinsi: f.properties.provinsi,
            kabupaten: f.properties.kabupaten,
            lng,
            lat,
            now: Number(f.properties.pm25),
            f6: at(6),
            f12: at(12),
            f24: at(24),
            better6: better(6),
            better24: better(24),
            mae24: m(24)?.mae_model ?? null,
            base24: m(24)?.mae_baseline ?? null,
          });
        }
      }),
    );

    const body = { generated_at: new Date().toISOString(), total: feats.length, skipped, stations: results };
    cache = { at: Date.now(), body };
    return Response.json(body, { headers: { "Cache-Control": "public, s-maxage=900" } });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
}
