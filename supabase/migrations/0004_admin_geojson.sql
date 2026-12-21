-- Batas wilayah (disederhanakan) untuk layer peta. Jalankan di SQL Editor Supabase.
create or replace function get_admin_geojson(p_level text default 'provinsi')
returns jsonb language sql stable as $$
  select jsonb_build_object(
    'type', 'FeatureCollection',
    'features', coalesce(jsonb_agg(jsonb_build_object(
      'type', 'Feature',
      'geometry', st_asgeojson(st_simplifypreservetopology(a.geom, case when p_level = 'provinsi' then 0.02 else 0.01 end), 4)::jsonb,
      'properties', jsonb_build_object('name', a.name, 'parent', a.parent, 'level', a.level)
    )), '[]'::jsonb))
  from admin_areas a where a.level = p_level;
$$;
grant execute on function get_admin_geojson(text) to anon, authenticated;
