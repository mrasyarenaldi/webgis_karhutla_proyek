"use client";

import { ISPU_CATEGORIES, ispuCategory } from "@/lib/ispu";
import type { Selection } from "./Map";
import TrendChart from "./TrendChart";
import { ago, cx, useCountUp } from "./ui";

const CONF: Record<string, { label: string; color: string; hint: string }> = {
  h: { label: "Tinggi", color: "#d62828", hint: "Satelit sangat yakin ini anomali panas." },
  n: { label: "Normal", color: "#f77f00", hint: "Keyakinan satelit sedang." },
  l: { label: "Rendah", color: "#fcbf49", hint: "Keyakinan satelit rendah; bisa positif palsu." },
};

const fmtTime = (iso: unknown) =>
  new Date(String(iso)).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function Fact({ label, value, sub }: { label: string; value: React.ReactNode; sub?: string }) {
  return (
    <div className="rounded-lg bg-mist px-3 py-2">
      <div className="tabnum text-lg font-semibold leading-tight">{value}</div>
      <div className="text-xs text-slate-soft">{label}</div>
      {sub && <div className="text-xs text-slate-soft">{sub}</div>}
    </div>
  );
}

export default function DetailCard({
  selection, onClose, onAsk, className,
}: { selection: Selection; onClose: () => void; onAsk: (text: string) => void; className?: string }) {
  const p = selection.props;
  const isStation = selection.kind === "station";
  const pm = useCountUp(Number(p.pm25) || 0, 600);
  const place = [p.kabupaten, p.provinsi].filter(Boolean).join(", ");

  return (
    <section
      aria-label={isStation ? `Detail stasiun ${p.name}` : "Detail hotspot"}
      className={cx("anim-rise flex max-h-[min(78dvh,40rem)] flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-xl", className)}
    >
      <header className="flex items-start gap-3 border-b border-line px-4 py-3">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-semibold">{isStation ? String(p.name) : "Hotspot satelit"}</h2>
          <p className="truncate text-sm text-slate-soft">{place || "Wilayah belum teridentifikasi"}</p>
        </div>
        <button
          onClick={onClose}
          aria-label="Tutup detail"
          className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-xl leading-none text-slate-soft transition hover:bg-mist hover:text-ink"
        >
          ×
        </button>
      </header>

      <div className="space-y-3 overflow-y-auto px-4 py-3">
        {isStation ? (
          <StationBody p={p} pm={pm} />
        ) : (
          <HotspotBody p={p} />
        )}

        {isStation && (
          <>
            <div className="border-t border-line pt-3">
              <h3 className="mb-2 text-sm font-semibold">Tren dan prediksi PM2.5</h3>
              <TrendChart station={{ id: Number(p.id), name: String(p.name) }} />
            </div>
            <button
              onClick={() => onAsk(`Bagaimana kondisi udara sekarang dan prediksinya besok di ${p.kabupaten ?? p.name}?`)}
              className="w-full rounded-lg bg-air px-3 py-2 text-sm font-medium text-white transition hover:brightness-110 active:scale-[0.99]"
            >
              Tanya asisten tentang {String(p.kabupaten ?? p.name)}
            </button>
          </>
        )}
      </div>
    </section>
  );
}

function StationBody({ p, pm }: { p: Record<string, unknown>; pm: number }) {
  const ispu = Number(p.ispu);
  const cat = Number.isFinite(ispu) ? ispuCategory(ispu) : ISPU_CATEGORIES[0];
  const n50 = Number(p.hotspots_50km ?? 0);
  const n100 = Number(p.hotspots_100km ?? 0);
  const nearest = p.nearest_hotspot_km == null ? null : Number(p.nearest_hotspot_km);
  return (
    <>
      <div className="flex items-end gap-4">
        <div>
          <div className="tabnum text-5xl font-semibold leading-none">{pm.toFixed(1)}</div>
          <div className="mt-1 text-xs text-slate-soft">PM2.5 µg/m³ · diukur {ago(p.measured_at)}</div>
        </div>
        <div className="mb-1 rounded-full px-3 py-1 text-sm font-semibold text-white" style={{ background: cat.color }}>
          {cat.label} · ISPU {ispu}
        </div>
      </div>
      <p className="rounded-lg border-l-4 bg-mist px-3 py-2 text-sm" style={{ borderColor: cat.color }}>
        {cat.advice}
      </p>
      <div className="grid grid-cols-3 gap-2">
        <Fact label="hotspot ≤ 50 km" value={n50} />
        <Fact label="hotspot ≤ 100 km" value={n100} />
        <Fact label="terdekat" value={nearest == null ? "-" : `${nearest} km`} />
      </div>
      <p className="text-xs text-slate-soft">
        Hotspot dihitung 24 jam terakhir dalam garis lurus, bukan jalur asap. ISPU adalah estimasi dari PM2.5 per jam.
      </p>
    </>
  );
}

function HotspotBody({ p }: { p: Record<string, unknown> }) {
  const c = CONF[String(p.confidence)] ?? CONF.l;
  return (
    <>
      <div className="flex items-center gap-2">
        <span className="h-3 w-3 rounded-full" style={{ background: c.color }} />
        <span className="text-sm font-semibold">Keyakinan {c.label.toLowerCase()}</span>
      </div>
      <p className="text-sm text-slate-soft">{c.hint}</p>
      <div className="grid grid-cols-2 gap-2">
        <Fact label="terdeteksi" value={ago(p.acq_at)} sub={fmtTime(p.acq_at)} />
        <Fact label="daya radiatif (FRP)" value={`${p.frp ?? "-"} MW`} sub="semakin besar, semakin panas" />
      </div>
      <p className="text-xs text-slate-soft">
        Satelit: {String(p.satellite ?? "-")} (NASA FIRMS VIIRS). Ini titik anomali panas, belum tentu kebakaran hutan atau lahan.
      </p>
    </>
  );
}
