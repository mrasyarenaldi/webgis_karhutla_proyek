import { cronAuthorized } from "@/lib/cron-auth";
import { ispuCategory, pm25ToIspu } from "@/lib/ispu";
import { supabaseAdmin } from "@/lib/supabase";

// Ambil PM2.5 terbaru dari OpenAQ v3 untuk stasiun di Indonesia.
// Dokumentasi: https://docs.openaq.org  (butuh API key gratis)
const API = "https://api.openaq.org/v3";
const BBOX = "95,-11,141,6"; // minLon,minLat,maxLon,maxLat
const PM25_PARAMETER_ID = 2;

type OaqLocation = {
  id: number;
  name: string | null;
  provider?: { name?: string };
  coordinates: { latitude: number; longitude: number };
  datetimeLast?: { utc?: string } | null;
  sensors: { id: number; parameter: { id: number } }[];
};

type OaqHour = { value: number; period: { datetimeTo: { utc: string } } };

/** Isi riwayat PM2.5 per jam. Dipanggil bertahap (skip/take) agar tiap request tidak kena timeout. */
async function backfill(req: Request, key: string) {
  const q = new URL(req.url).searchParams;
  const days = Math.min(Math.max(Number(q.get("backfill_days")) || 7, 1), 30);
  const skip = Math.max(Number(q.get("skip")) || 0, 0);
  const take = Math.min(Math.max(Number(q.get("take")) || 5, 1), 20);
  const from = new Date(Date.now() - days * 86400_000).toISOString();
  const activeSince = new Date(Date.now() - 2 * 86400_000).toISOString();

  const locs = await oaq<{ results: OaqLocation[] }>(
    `/locations?bbox=${BBOX}&parameters_id=${PM25_PARAMETER_ID}&limit=1000`,
    key,
  );
  // hanya stasiun yang masih aktif; urutan tetap (by id) agar skip/take konsisten antar panggilan
  const active = locs.results
    .filter((l) => (l.datetimeLast?.utc ?? "") >= activeSince && l.sensors.some((s) => s.parameter.id === PM25_PARAMETER_ID))
    .sort((a, b) => a.id - b.id);

  const db = supabaseAdmin();
  let readings = 0;
  const errors: string[] = [];
  for (const loc of active.slice(skip, skip + take)) {
    const sensor = loc.sensors.find((s) => s.parameter.id === PM25_PARAMETER_ID)!;
    try {
      const hours = await oaq<{ results: OaqHour[] }>(
        `/sensors/${sensor.id}/hours?datetime_from=${from}&limit=1000`,
        key,
      );
      await db.rpc("ingest_station", {
        p_id: loc.id,
        p_name: loc.name ?? `Lokasi ${loc.id}`,
        p_provider: loc.provider?.name ?? null,
        p_lat: loc.coordinates.latitude,
        p_lon: loc.coordinates.longitude,
      });
      const rows = hours.results
        .filter((h) => h.value >= 0)
        .map((h) => {
          const ispu = pm25ToIspu(h.value);
          return {
            station_id: loc.id,
            measured_at: h.period.datetimeTo.utc,
            pm25: h.value,
            ispu,
            category: ispuCategory(ispu).label,
          };
        });
      if (rows.length) {
        const { error } = await db
          .from("readings")
          .upsert(rows, { onConflict: "station_id,measured_at", ignoreDuplicates: true });
        if (error) errors.push(`${loc.id}: ${error.message}`);
        else readings += rows.length;
      }
    } catch (e) {
      errors.push(`${loc.id}: ${(e as Error).message}`);
    }
  }
  const next = skip + take < active.length ? skip + take : null;
  return { activeStations: active.length, skip, take, next, days, readings, errors: errors.slice(0, 5) };
}

async function oaq<T>(path: string, key: string): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    headers: { "X-API-Key": key },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`OpenAQ ${res.status} ${path}`);
  return res.json() as Promise<T>;
}

export async function GET(req: Request) {
  if (!cronAuthorized(req)) return new Response("Unauthorized", { status: 401 });

  const key = process.env.OPENAQ_API_KEY;
  if (!key) return Response.json({ error: "OPENAQ_API_KEY belum diisi" }, { status: 500 });

  if (new URL(req.url).searchParams.has("backfill_days")) {
    try {
      return Response.json(await backfill(req, key));
    } catch (e) {
      return Response.json({ error: (e as Error).message }, { status: 502 });
    }
  }

  const db = supabaseAdmin();
  try {
    const locs = await oaq<{ results: OaqLocation[] }>(
      `/locations?bbox=${BBOX}&parameters_id=${PM25_PARAMETER_ID}&limit=1000`,
      key,
    );

    // /latest mengembalikan nilai terbaru semua sensor; petakan sensorId → lokasi
    let stations = 0;
    let readings = 0;
    const errors: string[] = [];
    for (const loc of locs.results) {
      const sensor = loc.sensors.find((s) => s.parameter.id === PM25_PARAMETER_ID);
      if (!sensor) continue;
      try {
        const latest = await oaq<{
          results: { value: number; sensorsId: number; datetime: { utc: string } }[];
        }>(`/locations/${loc.id}/latest`, key);
        const r = latest.results.find((x) => x.sensorsId === sensor.id);
        if (!r || r.value < 0) continue;

        await db.rpc("ingest_station", {
          p_id: loc.id,
          p_name: loc.name ?? `Lokasi ${loc.id}`,
          p_provider: loc.provider?.name ?? null,
          p_lat: loc.coordinates.latitude,
          p_lon: loc.coordinates.longitude,
        });
        stations++;

        const ispu = pm25ToIspu(r.value);
        const { error } = await db.from("readings").upsert(
          {
            station_id: loc.id,
            measured_at: r.datetime.utc,
            pm25: r.value,
            ispu,
            category: ispuCategory(ispu).label,
          },
          { onConflict: "station_id,measured_at", ignoreDuplicates: true },
        );
        if (error) errors.push(`${loc.id}: ${error.message}`);
        else readings++;
      } catch (e) {
        errors.push(`${loc.id}: ${(e as Error).message}`);
      }
    }
    return Response.json({ locations: locs.results.length, stations, readings, errors: errors.slice(0, 5) });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
}
