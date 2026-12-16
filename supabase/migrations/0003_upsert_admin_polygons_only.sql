-- st_makevalid bisa mengembalikan GeometryCollection (poligon + garis) untuk geometri besar.
-- Ambil hanya bagian poligonnya (tipe 3) supaya cocok dengan kolom MultiPolygon.
create or replace function upsert_admin_area(p_level text, p_name text, p_parent text, p_geojson jsonb)
returns void language sql as $$
  insert into admin_areas (level, name, parent, geom)
  values (p_level, p_name, p_parent,
          st_multi(st_collectionextract(
            st_makevalid(st_setsrid(st_geomfromgeojson(p_geojson::text), 4326)), 3)))
  on conflict (level, name, parent) do update set geom = excluded.geom;
$$;

revoke execute on function upsert_admin_area(text, text, text, jsonb) from public, anon, authenticated;
grant execute on function upsert_admin_area(text, text, text, jsonb) to service_role;
