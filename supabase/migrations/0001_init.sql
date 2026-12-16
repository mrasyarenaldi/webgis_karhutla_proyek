-- web-gis-kalhutra: skema awal (PostGIS)
-- Jalankan HANYA di project Supabase khusus proyek ini (bukan Omni/POS/Bonaventura/dll).

create extension if not exists postgis;

-- ───────────── Batas wilayah (diisi lewat scripts/load-admin.mjs) ─────────────
create table if not exists admin_areas (
  id bigserial primary key,
  level text not null check (level in ('provinsi', 'kabupaten')),
  name text not null,
  parent text not null default '',   -- nama provinsi untuk level kabupaten ('' untuk provinsi)
  geom geometry(MultiPolygon, 4326) not null,
  unique (level, name, parent)
);
create index if not exists admin_areas_geom_idx on admin_areas using gist (geom);

-- ───────────── Hotspot (NASA FIRMS) ─────────────
create table if not exists hotspots (
  id bigserial primary key,
  acq_at timestamptz not null,
  lat double precision not null,
  lon double precision not null,
  geom geometry(Point, 4326) not null,
  satellite text,
  confidence text,                   -- VIIRS: l / n / h
  frp numeric,                       -- Fire Radiative Power (MW)
  daynight text,
  provinsi text,
  kabupaten text,
  unique (acq_at, lat, lon, satellite)
);
create index if not exists hotspots_geom_idx on hotspots using gist (geom);
create index if not exists hotspots_acq_idx on hotspots (acq_at desc);

-- ───────────── Stasiun & bacaan kualitas udara ─────────────
create table if not exists stations (
  id bigint primary key,             -- id lokasi OpenAQ
  name text not null,
  provider text,
  geom geometry(Point, 4326) not null,
  provinsi text,
  kabupaten text
);
create index if not exists stations_geom_idx on stations using gist (geom);

create table if not exists readings (
  id bigserial primary key,
  station_id bigint not null references stations (id) on delete cascade,
  measured_at timestamptz not null,
  pm25 numeric not null,
  ispu int not null,                 -- estimasi dari PM2.5 (lihat lib/ispu.ts)
  category text not null,
  unique (station_id, measured_at)
);
create index if not exists readings_station_time_idx on readings (station_id, measured_at desc);

-- ───────────── Isi nama wilayah otomatis (spatial join) ─────────────
create or replace function fill_region() returns trigger language plpgsql as $$
begin
  select a.name into new.provinsi
    from admin_areas a where a.level = 'provinsi' and st_intersects(a.geom, new.geom) limit 1;
  select a.name into new.kabupaten
    from admin_areas a where a.level = 'kabupaten' and st_intersects(a.geom, new.geom) limit 1;
  return new;
end $$;

drop trigger if exists hotspots_fill_region on hotspots;
create trigger hotspots_fill_region before insert on hotspots
  for each row execute function fill_region();

drop trigger if exists stations_fill_region on stations;
create trigger stations_fill_region before insert or update of geom on stations
  for each row execute function fill_region();

-- ───────────── RLS: publik hanya boleh baca ─────────────
alter table admin_areas enable row level security;
alter table hotspots enable row level security;
alter table stations enable row level security;
alter table readings enable row level security;

create policy "public read admin_areas" on admin_areas for select using (true);
create policy "public read hotspots" on hotspots for select using (true);
create policy "public read stations" on stations for select using (true);
create policy "public read readings" on readings for select using (true);
-- Tidak ada policy insert/update/delete: penulisan hanya lewat service role.

-- ───────────── Fungsi baca (dipakai API & chatbot) ─────────────
create or replace function get_hotspots_geojson(p_hours int default 24)
returns jsonb language sql stable as $$
  select jsonb_build_object(
    'type', 'FeatureCollection',
    'features', coalesce(jsonb_agg(jsonb_build_object(
      'type', 'Feature',
      'geometry', st_asgeojson(h.geom)::jsonb,
      'properties', jsonb_build_object(
        'acq_at', h.acq_at, 'satellite', h.satellite, 'confidence', h.confidence,
        'frp', h.frp, 'provinsi', h.provinsi, 'kabupaten', h.kabupaten)
    )), '[]'::jsonb))
  from hotspots h
  where h.acq_at >= now() - make_interval(hours => p_hours);
$$;

create or replace function get_stations_geojson()
returns jsonb language sql stable as $$
  select jsonb_build_object(
    'type', 'FeatureCollection',
    'features', coalesce(jsonb_agg(jsonb_build_object(
      'type', 'Feature',
      'geometry', st_asgeojson(s.geom)::jsonb,
      'properties', jsonb_build_object(
        'id', s.id, 'name', s.name, 'provinsi', s.provinsi, 'kabupaten', s.kabupaten,
        'pm25', r.pm25, 'ispu', r.ispu, 'category', r.category, 'measured_at', r.measured_at)
    )), '[]'::jsonb))
  from stations s
  join lateral (
    select * from readings r where r.station_id = s.id
    order by r.measured_at desc limit 1
  ) r on r.measured_at >= now() - interval '6 hours';
$$;

-- Ringkasan per wilayah (nama provinsi/kabupaten, pencarian longgar)
create or replace function area_summary(p_area text, p_hours int default 24)
returns jsonb language sql stable as $$
  with h as (
    select * from hotspots
    where acq_at >= now() - make_interval(hours => p_hours)
      and (provinsi ilike '%' || p_area || '%' or kabupaten ilike '%' || p_area || '%')
  ), st as (
    select s.id, s.name, s.kabupaten, s.provinsi, r.pm25, r.ispu, r.category, r.measured_at
    from stations s
    join lateral (select * from readings r where r.station_id = s.id
                  order by r.measured_at desc limit 1) r on r.measured_at >= now() - interval '6 hours'
    where s.provinsi ilike '%' || p_area || '%' or s.kabupaten ilike '%' || p_area || '%'
  )
  select jsonb_build_object(
    'area', p_area,
    'window_hours', p_hours,
    'hotspot_total', (select count(*) from h),
    'hotspot_high_confidence', (select count(*) from h where confidence = 'h'),
    'hotspot_by_kabupaten', coalesce((select jsonb_agg(x) from (
        select kabupaten, count(*) as n from h group by kabupaten order by n desc limit 10) x), '[]'::jsonb),
    'stations', coalesce((select jsonb_agg(to_jsonb(st)) from st), '[]'::jsonb)
  );
$$;

-- ───────────── Fungsi tulis (hanya service role) ─────────────
create or replace function ingest_hotspots(p_rows jsonb) returns int
language plpgsql as $$
declare n int;
begin
  insert into hotspots (acq_at, lat, lon, geom, satellite, confidence, frp, daynight)
  select (r->>'acq_at')::timestamptz, (r->>'lat')::float8, (r->>'lon')::float8,
         st_setsrid(st_makepoint((r->>'lon')::float8, (r->>'lat')::float8), 4326),
         r->>'satellite', r->>'confidence', nullif(r->>'frp','')::numeric, r->>'daynight'
  from jsonb_array_elements(p_rows) r
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function ingest_station(p_id bigint, p_name text, p_provider text, p_lat float8, p_lon float8)
returns void language sql as $$
  insert into stations (id, name, provider, geom)
  values (p_id, p_name, p_provider, st_setsrid(st_makepoint(p_lon, p_lat), 4326))
  on conflict (id) do update set name = excluded.name, provider = excluded.provider, geom = excluded.geom;
$$;

create or replace function upsert_admin_area(p_level text, p_name text, p_parent text, p_geojson jsonb)
returns void language sql as $$
  insert into admin_areas (level, name, parent, geom)
  values (p_level, p_name, p_parent,
          st_multi(st_makevalid(st_setsrid(st_geomfromgeojson(p_geojson::text), 4326))))
  on conflict (level, name, parent) do update set geom = excluded.geom;
$$;

revoke execute on function ingest_hotspots(jsonb) from public, anon, authenticated;
revoke execute on function ingest_station(bigint, text, text, float8, float8) from public, anon, authenticated;
revoke execute on function upsert_admin_area(text, text, text, jsonb) from public, anon, authenticated;
grant execute on function ingest_hotspots(jsonb) to service_role;
grant execute on function ingest_station(bigint, text, text, float8, float8) to service_role;
grant execute on function upsert_admin_area(text, text, text, jsonb) to service_role;
