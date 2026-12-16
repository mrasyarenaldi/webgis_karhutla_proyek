import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Dibuat lazy supaya `next build` tidak gagal saat env belum diisi.
let anon: SupabaseClient | null = null;
let admin: SupabaseClient | null = null;

function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Env ${name} belum diisi (lihat .env.local.example)`);
  return v;
}

/** Klien baca (anon key) — hanya bisa SELECT berkat RLS. */
export function supabaseRead(): SupabaseClient {
  anon ??= createClient(need("NEXT_PUBLIC_SUPABASE_URL"), need("NEXT_PUBLIC_SUPABASE_ANON_KEY"), {
    auth: { persistSession: false },
  });
  return anon;
}

/** Klien tulis (service role) — HANYA dipakai di server (cron/ingest). */
export function supabaseAdmin(): SupabaseClient {
  admin ??= createClient(need("NEXT_PUBLIC_SUPABASE_URL"), need("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false },
  });
  return admin;
}
