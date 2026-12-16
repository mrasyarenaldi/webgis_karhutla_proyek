import { getHotspotsGeoJSON } from "@/lib/data";

export async function GET(req: Request) {
  const hours = Math.min(Number(new URL(req.url).searchParams.get("hours") ?? 24) || 24, 168);
  try {
    const data = await getHotspotsGeoJSON(hours);
    return Response.json(data, { headers: { "Cache-Control": "public, s-maxage=300" } });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
}
