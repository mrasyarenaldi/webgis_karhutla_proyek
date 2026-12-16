// Muat batas wilayah (GeoJSON) ke tabel admin_areas.
// Format yang didukung: GADM (NAME_1 / NAME_2) dan geoBoundaries (shapeName).
// Pemakaian:
//   node --env-file=.env.local scripts/load-admin.mjs provinsi  path/provinsi.geojson
//   node --env-file=.env.local scripts/load-admin.mjs kabupaten path/kabupaten.geojson [path/provinsi.geojson]
// File provinsi (argumen ke-3) wajib untuk kabupaten bila datanya tidak punya nama provinsi
// (geoBoundaries): provinsi induk dihitung dari letak kabupaten di dalam poligon provinsi.
// Target database = project Supabase di .env.local — pastikan itu project khusus Kalhutra.
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { booleanPointInPolygon } from "@turf/boolean-point-in-polygon";
import { point } from "@turf/helpers";

const [level, file, provFile] = process.argv.slice(2);
if (!["provinsi", "kabupaten"].includes(level) || !file) {
  console.error("Pemakaian: load-admin.mjs <provinsi|kabupaten> <file.geojson> [provinsi.geojson]");
  process.exit(1);
}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("Isi NEXT_PUBLIC_SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY di .env.local");
console.log(`Target: ${new URL(url).host}`);

const nameOf = (p, n) => p[`NAME_${n}`] ?? p.shapeName;

const ringsOf = (g) =>
  g.type === "Polygon" ? [g.coordinates[0]] : g.coordinates.map((poly) => poly[0]);

const bboxOf = (g) => {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const ring of ringsOf(g)) for (const [x, y] of ring) {
    if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y;
  }
  return [x0, y0, x1, y1];
};

// Provinsi induk: sampel titik di batas kabupaten, suara terbanyak menang.
let provs = null;
if (level === "kabupaten" && provFile) {
  const pc = JSON.parse(readFileSync(provFile, "utf8"));
  provs = pc.features.map((f) => ({ name: nameOf(f.properties, 1), f, bbox: bboxOf(f.geometry) }));
}
const parentOf = (geom) => {
  const pts = ringsOf(geom).flat();
  const step = Math.max(1, Math.floor(pts.length / 25));
  const votes = new Map();
  for (let i = 0; i < pts.length; i += step) {
    const [x, y] = pts[i];
    const hit = provs.find(
      (p) => x >= p.bbox[0] && x <= p.bbox[2] && y >= p.bbox[1] && y <= p.bbox[3] &&
        booleanPointInPolygon(point([x, y]), p.f),
    );
    if (hit) votes.set(hit.name, (votes.get(hit.name) ?? 0) + 1);
  }
  return [...votes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
};

// Bulatkan ke 4 desimal (~11 m) dan buang titik kembar berurutan: geometri lebih ringan
// sehingga tidak kena statement timeout di database (mis. Kutai Kartanegara).
// Poligon sangat besar (>20.000 titik) dibulatkan lebih kasar, 3 desimal (~110 m).
const countPts = (c) => (typeof c[0] === "number" ? 1 : c.reduce((a, x) => a + countPts(x), 0));
const slim = (coords, dec = 4) => {
  if (typeof coords[0][0] !== "number") return coords.map((c) => slim(c, dec));
  const m = 10 ** dec;
  return coords
    .map(([x, y]) => [Math.round(x * m) / m, Math.round(y * m) / m])
    .filter((c, i, a) => i === 0 || c[0] !== a[i - 1][0] || c[1] !== a[i - 1][1]);
};

// Luas ring (shoelace); 0 bila ring mengempis jadi garis setelah dibulatkan.
const area = (ring) => {
  let a = 0;
  for (let i = 0; i < ring.length - 1; i++) a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  return Math.abs(a / 2);
};

const db = createClient(url, key, { auth: { persistSession: false } });
const fc = JSON.parse(readFileSync(file, "utf8"));
// Lewati wilayah yang sudah termuat, supaya skrip bisa dijalankan ulang.
const { data: have, error: haveErr } = await db.from("admin_areas").select("name,parent").eq("level", level);
if (haveErr) { console.error(haveErr.message); process.exit(1); }
const done = new Set(have.map((r) => `${r.name}|${r.parent}`));
let n = 0, noParent = 0;
for (const f of fc.features) {
  const name = level === "provinsi" ? nameOf(f.properties, 1) : nameOf(f.properties, 2);
  let parent = "";
  if (level === "kabupaten") {
    parent = f.properties.NAME_1 ?? (provs ? parentOf(f.geometry) : "");
    if (!parent) noParent++;
  }
  if (done.has(`${name}|${parent}`)) { n++; continue; }
  const coordsRaw = slim(f.geometry.coordinates, countPts(f.geometry.coordinates) > 20000 ? 3 : 4);
  const polys = (f.geometry.type === "Polygon" ? [coordsRaw] : coordsRaw)
    .map((poly) => poly.filter((ring, i) => (i === 0 ? ring.length >= 4 && area(ring) > 0 : ring.length >= 4 && area(ring) > 0)))
    .filter((poly) => poly.length > 0);
  const geom = { type: "MultiPolygon", coordinates: polys };
  const { error } = await db.rpc("upsert_admin_area", {
    p_level: level, p_name: name, p_parent: parent, p_geojson: geom,
  });
  if (error) { console.error(name, error.message); process.exit(1); }
  if (++n % 50 === 0) console.log(`${n}/${fc.features.length}`);
}
console.log(`Selesai: ${n} wilayah (${level})`);
if (noParent) console.warn(`Peringatan: ${noParent} kabupaten tanpa provinsi induk (parent kosong).`);
