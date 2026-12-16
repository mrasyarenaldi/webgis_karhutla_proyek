import { getStationsGeoJSON } from "@/lib/data";

export async function GET() {
  try {
    const data = await getStationsGeoJSON();
    return Response.json(data, { headers: { "Cache-Control": "public, s-maxage=300" } });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
}
