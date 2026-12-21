import { getForecastSummary } from "@/lib/forecast-summary";

export async function GET() {
  try {
    return Response.json(await getForecastSummary(), { headers: { "Cache-Control": "public, s-maxage=900" } });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
}
