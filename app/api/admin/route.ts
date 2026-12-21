import { supabaseRead } from "@/lib/supabase";

export async function GET(req: Request) {
  const level = new URL(req.url).searchParams.get("level") === "kabupaten" ? "kabupaten" : "provinsi";
  const { data, error } = await supabaseRead().rpc("get_admin_geojson", { p_level: level });
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json(data, { headers: { "Cache-Control": "public, s-maxage=86400" } });
}
