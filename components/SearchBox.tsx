"use client";

import { useState } from "react";

export default function SearchBox({ onPick }: { onPick: (lng: number, lat: number) => void }) {
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function search(e: React.FormEvent) {
    e.preventDefault();
    if (!q.trim() || busy) return;
    setBusy(true);
    setMsg("");
    try {
      const r = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=id&q=${encodeURIComponent(q)}`,
      );
      const d: { lat: string; lon: string; display_name: string }[] = await r.json();
      if (!d[0]) setMsg("Lokasi tidak ditemukan. Coba nama kota atau kabupaten lain.");
      else {
        setMsg(`Menuju ${d[0].display_name.split(",").slice(0, 2).join(",")}`);
        onPick(Number(d[0].lon), Number(d[0].lat));
      }
    } catch {
      setMsg("Pencarian gagal. Periksa koneksi lalu coba lagi.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={search} role="search" className="space-y-1">
      <div className="flex gap-1.5">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Cari kota atau kabupaten"
          aria-label="Cari lokasi"
          className="min-w-0 flex-1 rounded-lg border border-line bg-white px-3 py-2 text-sm text-ink placeholder:text-slate-soft focus:border-air"
        />
        <button
          disabled={busy}
          className="rounded-lg bg-ink px-3 text-sm font-medium text-white transition hover:bg-black active:scale-95 disabled:opacity-60"
        >
          {busy ? "Mencari" : "Cari"}
        </button>
      </div>
      {msg && <p role="status" className="text-xs text-slate-soft">{msg}</p>}
    </form>
  );
}
