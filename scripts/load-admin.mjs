// Muat batas wilayah (GeoJSON GADM) ke tabel admin_areas.
// Pemakaian:
//   node --env-file=.env.local scripts/load-admin.mjs provinsi  path/gadm41_IDN_1.json
//   node --env-file=.env.local scripts/load-admin.mjs kabupaten path/gadm41_IDN_2.json
// Unduh GADM Indonesia (GeoJSON, level 1 & 2) dari https://gadm.org/download_country.html
// Target database = project Supabase di .env.local — pastikan itu project khusus Kalhutra.
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const [level, file] = process.argv.slice(2);
if (!["provinsi", "kabupaten"].includes(level) || !file) {
  console.error("Pemakaian: load-admin.mjs <provinsi|kabupaten> <file.geojson>");
  process.exit(1);
}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("Isi NEXT_PUBLIC_SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY di .env.local");
console.log(`Target: ${new URL(url).host}`);

const db = createClient(url, key, { auth: { persistSession: false } });
const fc = JSON.parse(readFileSync(file, "utf8"));
let n = 0;
for (const f of fc.features) {
  const name = level === "provinsi" ? f.properties.NAME_1 : f.properties.NAME_2;
  const parent = level === "kabupaten" ? f.properties.NAME_1 : "";
  const { error } = await db.rpc("upsert_admin_area", {
    p_level: level, p_name: name, p_parent: parent, p_geojson: f.geometry,
  });
  if (error) { console.error(name, error.message); process.exit(1); }
  if (++n % 50 === 0) console.log(`${n}/${fc.features.length}`);
}
console.log(`Selesai: ${n} wilayah (${level})`);
