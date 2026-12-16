import { cronAuthorized } from "@/lib/cron-auth";
import { supabaseAdmin } from "@/lib/supabase";

// Ambil hotspot VIIRS (NASA FIRMS) untuk bounding box Indonesia, simpan ke Supabase.
// Dokumentasi API: https://firms.modaps.eosdis.nasa.gov/api/area/
// SNPP kadang tidak mengirim data NRT; NOAA-20 dan NOAA-21 diambil juga (kolom satellite membedakan).
const SOURCES = ["VIIRS_SNPP_NRT", "VIIRS_NOAA20_NRT", "VIIRS_NOAA21_NRT"];
const BBOX = "95,-11,141,6"; // west,south,east,north
const DAY_RANGE = 2; // API area: 1–5 hari

function parseCsv(csv: string) {
  const [head, ...lines] = csv.trim().split("\n");
  const cols = head.split(",");
  return lines.map((l) => {
    const v = l.split(",");
    return Object.fromEntries(cols.map((c, i) => [c.trim(), v[i]?.trim()]));
  });
}

export async function GET(req: Request) {
  if (!cronAuthorized(req)) return new Response("Unauthorized", { status: 401 });

  const key = process.env.FIRMS_MAP_KEY;
  if (!key) return Response.json({ error: "FIRMS_MAP_KEY belum diisi" }, { status: 500 });

  const texts: string[] = [];
  const perSource: Record<string, number> = {};
  for (const source of SOURCES) {
    const url = `https://firms.modaps.eosdis.nasa.gov/api/area/csv/${key}/${source}/${BBOX}/${DAY_RANGE}`;
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) {
      return Response.json({ error: `FIRMS ${source} ${res.status}` }, { status: 502 });
    }
    const text = await res.text();
    if (!text.startsWith("latitude")) {
      // FIRMS membalas teks biasa saat key salah / kuota habis
      return Response.json({ error: "Respons FIRMS tidak valid", source, detail: text.slice(0, 200) }, { status: 502 });
    }
    perSource[source] = Math.max(0, text.trim().split("\n").length - 1);
    texts.push(text);
  }

  const rows = texts.flatMap((t) => parseCsv(t)).map((r) => {
    const hhmm = (r.acq_time ?? "0000").padStart(4, "0");
    return {
      acq_at: `${r.acq_date}T${hhmm.slice(0, 2)}:${hhmm.slice(2)}:00Z`, // waktu UTC
      lat: r.latitude,
      lon: r.longitude,
      satellite: r.satellite,
      confidence: r.confidence,
      frp: r.frp,
      daynight: r.daynight,
    };
  });

  // Kirim per batch agar payload RPC tidak terlalu besar
  const db = supabaseAdmin();
  let inserted = 0;
  for (let i = 0; i < rows.length; i += 1000) {
    const { data, error } = await db.rpc("ingest_hotspots", { p_rows: rows.slice(i, i + 1000) });
    if (error) return Response.json({ error: error.message, inserted }, { status: 500 });
    inserted += Number(data ?? 0);
  }
  return Response.json({ fetched: rows.length, inserted, perSource });
}
