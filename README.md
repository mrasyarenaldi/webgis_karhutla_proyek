# Kalhutra — WebGIS Karhutla & Kualitas Udara

Platform pemantauan hotspot karhutla dan kualitas udara (PM2.5/ISPU) di Indonesia, dengan asisten AI.
Dibuat sebagai prototipe untuk karya tulis ilmiah: fitur sengaja minimum, tapi cukup untuk dievaluasi.

## Fitur (cakupan MVP)

| Fitur | Menjawab gap | Di mana |
|---|---|---|
| Layer hotspot 24 jam (NASA FIRMS VIIRS) | Pemantauan near real-time | `app/api/cron/hotspots`, `components/Map.tsx` |
| Layer stasiun PM2.5 + ISPU estimasi (OpenAQ) | Pemantauan kualitas udara | `app/api/cron/air`, `lib/ispu.ts` |
| Nama kabupaten/provinsi tiap titik | "Peta tanpa rincian wilayah" | trigger `fill_region` di PostGIS |
| Popup angka pasti (PM2.5, ISPU, FRP, waktu) | "Tidak ada nilai pasti" | `components/Map.tsx` |
| Ringkasan dampak/rekomendasi kesehatan berbasis aturan | "Tidak ada ringkasan dampak" | `lib/ispu.ts` |
| Chatbot AI dengan tool-calling ke database | "Informasi sulit dipahami" | `app/api/chat/route.ts` |

Ditunda (tulis sebagai pengembangan lanjutan di paper): model prediksi sendiri, dispersi asap (HYSPLIT), notifikasi WhatsApp/Telegram.

## Stack

Next.js 16 (App Router) · MapLibre GL · Supabase (PostgreSQL + PostGIS) · Vercel AI SDK + Claude · GitHub Actions (penjadwal ingest).

```
GitHub Actions (tiap 30 menit) → /api/cron/hotspots, /api/cron/air → Supabase PostGIS
Browser → /api/hotspots, /api/stations → MapLibre
Browser → /api/chat → Claude → tool → Supabase (area_summary)
```

## Setup

> **Penting:** buat project Supabase **baru** khusus proyek ini. Jangan arahkan ke project Omni, POS, Bonaventura, atau gym.
> Migrasi dan skrip di sini menulis data.

1. **Supabase baru** → SQL Editor → jalankan `supabase/migrations/0001_init.sql`.
2. `cp .env.local.example .env.local` dan isi semua nilainya
   (kunci FIRMS & OpenAQ gratis, daftar di tautan di file itu).
3. **Muat batas wilayah** (sekali saja). Unduh GeoJSON GADM Indonesia level 1 dan 2 dari https://gadm.org, lalu:
   ```bash
   node --env-file=.env.local scripts/load-admin.mjs provinsi  gadm41_IDN_1.json
   node --env-file=.env.local scripts/load-admin.mjs kabupaten gadm41_IDN_2.json
   ```
   Skrip mencetak host Supabase target sebelum menulis — cek dulu bahwa itu project yang benar.
   Lakukan **sebelum** ingest pertama, karena nama wilayah diisi saat data masuk.
4. `npm install && npm run dev` → http://localhost:3000
5. Isi data pertama (lokal):
   ```bash
   curl -H "Authorization: Bearer $CRON_SECRET" localhost:3000/api/cron/hotspots
   curl -H "Authorization: Bearer $CRON_SECRET" localhost:3000/api/cron/air
   ```
6. Deploy ke Vercel (isi env yang sama), lalu di repo GitHub isi secret `APP_URL` dan `CRON_SECRET`
   agar `.github/workflows/ingest.yml` menjalankan ingest otomatis.

## Catatan metode (penting untuk paper)

- **ISPU adalah estimasi.** Dihitung dari bacaan PM2.5 terbaru per jam memakai breakpoint Permen LHK P.14/2020,
  bukan rata-rata 24 jam resmi. Sebut ini sebagai keterbatasan.
- **Hotspot ≠ kebakaran.** Titik anomali panas dari satelit; tampilkan confidence-nya.
- **Latensi FIRMS** sekitar 3 jam; peta ini "near real-time", bukan real-time.
- **Hotspot di luar Indonesia** (Malaysia, PNG, dll.) ikut terambil oleh bounding box tapi `provinsi`-nya kosong.
- **Basemap OSM publik** hanya untuk dev/demo trafik kecil. Untuk publik, ganti ke MapTiler/Stadia/PMTiles sendiri.
- Chatbot hanya menjawab dari hasil tool; kalau data kosong, ia diminta berkata "belum ada data".

## Evaluasi yang disarankan

1. Studi kasus satu episode karhutla (hotspot vs lonjakan PM2.5).
2. Akurasi chatbot: 20–30 pertanyaan baku vs data sebenarnya.
3. Uji kegunaan SUS (±20–30 responden).
4. Tabel perbandingan fitur vs BRIN Hotspot dan BMKG AQ-PRED.

## Struktur

```
app/api/{hotspots,stations}   baca data (anon key, RLS read-only)
app/api/cron/{hotspots,air}   ingest (service role, butuh CRON_SECRET)
app/api/chat                  chatbot + tool-calling
components/{Map,Chat}.tsx     UI
lib/ispu.ts                   PM2.5→ISPU, kategori, rekomendasi kesehatan
supabase/migrations           skema PostGIS + RLS + fungsi
scripts/load-admin.mjs        muat batas wilayah
```
