-- Hak akses tabel untuk project Supabase yang tidak memberi grant otomatis
-- pada tabel baru di schema public (error: "permission denied for table ...").
-- RLS tetap berlaku untuk anon/authenticated: hanya policy select yang ada.
grant usage on schema public to anon, authenticated, service_role;

grant select on admin_areas, hotspots, stations, readings to anon, authenticated;

grant select, insert, update, delete on admin_areas, hotspots, stations, readings to service_role;
grant usage, select on all sequences in schema public to service_role;
