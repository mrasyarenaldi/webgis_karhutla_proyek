import { getStationsGeoJSON } from "@/lib/data";
import { forecastStation, type HotspotPt } from "@/lib/forecast";
import { supabaseRead } from "@/lib/supabase";

const DAYS = 14;

export async function GET(req: Request) {
  const station = Number(new URL(req.url).searchParams.get("station"));
  if (!Number.isFinite(station) || station <= 0) {
    return Response.json({ error: "station tidak valid" }, { status: 400 });
  }
  const db = supabaseRead();
  const since = new Date(Date.now() - DAYS * 86400_000).toISOString();

  const { data: readings, error } = await db
    .from("readings")
    .select("measured_at, pm25")
    .eq("station_id", station)
    .gte("measured_at", since)
    .order("measured_at", { ascending: true })
    .limit(1000);
  if (error) return Response.json({ error: error.message }, { status: 500 });

  // koordinat stasiun (dari stasiun yang punya bacaan ≤ 6 jam); tanpa itu fitur hotspot = 0
  let at: { lng: number; lat: number } | null = null;
  try {
    const st = await getStationsGeoJSON();
    const f = (st.features as { geometry: { coordinates: [number, number] }; properties: { id: number } }[]).find(
      (x) => Number(x.properties.id) === station,
    );
    if (f) at = { lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] };
  } catch {}

  const hotspots: HotspotPt[] = [];
  if (at) {
    const pad = 1.2; // ~130 km, melebihi radius 100 km
    for (let from = 0; from < 20000; from += 1000) {
      const { data, error: e } = await db
        .from("hotspots")
        .select("acq_at, lat, lon")
        .gte("acq_at", since)
        .gte("lat", at.lat - pad).lte("lat", at.lat + pad)
        .gte("lon", at.lng - pad).lte("lon", at.lng + pad)
        .range(from, from + 999);
      if (e || !data?.length) break;
      hotspots.push(...(data as HotspotPt[]));
      if (data.length < 1000) break;
    }
  }

  const result = forecastStation(readings ?? [], hotspots, at);
  if ("error" in result) return Response.json(result, { status: 422 });
  return Response.json(
    { station, hotspot_feature: at ? "dipakai" : "tidak tersedia (stasiun tanpa bacaan 6 jam terakhir)", ...result },
    { headers: { "Cache-Control": "public, s-maxage=900" } },
  );
}
