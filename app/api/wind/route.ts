// Angin permukaan (10 m) dari Open-Meteo (gratis, tanpa API key) pada grid kasar di atas Indonesia.
const LATS = [-10, -7, -4, -1, 2, 5];
const LNGS = Array.from({ length: 16 }, (_, i) => 95 + i * 3); // 95..140

type Cur = { current?: { wind_speed_10m: number; wind_direction_10m: number } };

export async function GET() {
  const pts = LATS.flatMap((lat) => LNGS.map((lng) => ({ lat, lng })));
  const url =
    "https://api.open-meteo.com/v1/forecast" +
    `?latitude=${pts.map((p) => p.lat).join(",")}&longitude=${pts.map((p) => p.lng).join(",")}` +
    "&current=wind_speed_10m,wind_direction_10m&wind_speed_unit=ms";
  try {
    const res = await fetch(url, { next: { revalidate: 1800 } });
    if (!res.ok) return Response.json({ error: `Open-Meteo ${res.status}` }, { status: 502 });
    const raw = (await res.json()) as Cur | Cur[];
    const arr = Array.isArray(raw) ? raw : [raw];
    const features = arr.flatMap((d, i) =>
      d.current
        ? [
            {
              type: "Feature" as const,
              geometry: { type: "Point" as const, coordinates: [pts[i].lng, pts[i].lat] },
              properties: {
                speed: d.current.wind_speed_10m, // m/s
                from: d.current.wind_direction_10m, // arah ASAL angin (derajat)
                bearing: (d.current.wind_direction_10m + 180) % 360, // arah TUJUAN, dipakai untuk panah
              },
            },
          ]
        : [],
    );
    return Response.json(
      { type: "FeatureCollection", features },
      { headers: { "Cache-Control": "public, s-maxage=1800" } },
    );
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
}
