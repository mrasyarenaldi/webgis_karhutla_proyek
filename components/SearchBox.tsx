"use client";

import { useState } from "react";

export default function SearchBox({ onPick }: { onPick: (lng: number, lat: number) => void }) {
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState("");

  async function search(e: React.FormEvent) {
    e.preventDefault();
    if (!q.trim()) return;
    setMsg("Mencari…");
    try {
      const r = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=id&q=${encodeURIComponent(q)}`,
      );
      const d: { lat: string; lon: string; display_name: string }[] = await r.json();
      if (!d[0]) return setMsg("Lokasi tidak ditemukan");
      setMsg(d[0].display_name.split(",").slice(0, 2).join(","));
      onPick(Number(d[0].lon), Number(d[0].lat));
    } catch {
      setMsg("Pencarian gagal");
    }
  }

  return (
    <form onSubmit={search} className="space-y-1">
      <div className="flex gap-1">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Cari kota/kabupaten…"
          className="min-w-0 flex-1 rounded border border-zinc-400 bg-white px-2 py-1 text-zinc-900 placeholder:text-zinc-600"
        />
        <button className="rounded bg-blue-600 px-2 text-white">Cari</button>
      </div>
      {msg && <p className="text-xs text-zinc-700">{msg}</p>}
    </form>
  );
}
