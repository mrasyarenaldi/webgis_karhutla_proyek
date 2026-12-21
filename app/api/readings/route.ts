import { supabaseRead } from "@/lib/supabase";

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const station = Number(q.get("station"));
  const hours = Math.min(Number(q.get("hours")) || 72, 720);
  if (!Number.isFinite(station) || station <= 0) {
    return Response.json({ error: "station tidak valid" }, { status: 400 });
  }
  const since = new Date(Date.now() - hours * 3600_000).toISOString();
  const { data, error } = await supabaseRead()
    .from("readings")
    .select("measured_at, pm25, ispu")
    .eq("station_id", station)
    .gte("measured_at", since)
    .order("measured_at", { ascending: true })
    .limit(1000);
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json(data, { headers: { "Cache-Control": "public, s-maxage=300" } });
}
