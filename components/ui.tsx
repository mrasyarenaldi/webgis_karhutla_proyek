"use client";

import { useEffect, useRef, useState } from "react";

export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(" ");

/** Angka yang bergerak naik/turun ke nilai baru (tanpa animasi bila pengguna meminta gerak dikurangi). */
export function useCountUp(target: number, ms = 700): number {
  const [v, setV] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const start = from.current;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dur = reduce ? 0 : ms;
    const t0 = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const p = dur ? Math.min(1, (now - t0) / dur) : 1;
      const val = start + (target - start) * (1 - Math.pow(1 - p, 3));
      from.current = val;
      setV(val);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

export function ago(iso: unknown): string {
  const t = new Date(String(iso)).getTime();
  if (!Number.isFinite(t)) return "-";
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (m < 1) return "baru saja";
  if (m < 60) return `${m} menit lalu`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} jam lalu`;
  return `${Math.round(h / 24)} hari lalu`;
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cx(
        "relative h-5 w-9 shrink-0 rounded-full transition-colors duration-200",
        checked ? "bg-air" : "bg-zinc-300",
      )}
    >
      <span
        className={cx(
          "absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform duration-200",
          checked && "translate-x-4",
        )}
      />
    </button>
  );
}

/** Pilihan satu-dari-banyak dengan penanda aktif yang bergeser. */
export function Segmented<T extends number | string>({
  value, options, onChange, label,
}: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  const idx = Math.max(0, options.findIndex((o) => o.value === value));
  return (
    <div role="radiogroup" aria-label={label} className="relative flex rounded-lg bg-mist p-0.5">
      <span
        aria-hidden
        className="absolute inset-y-0.5 rounded-md bg-white shadow-sm transition-transform duration-200 ease-out"
        style={{ width: `calc(${100 / options.length}% - 2px)`, transform: `translateX(calc(${idx * 100}% + ${idx * 2}px))`, left: 2 }}
      />
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={cx(
            "relative z-10 flex-1 whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium transition-colors",
            o.value === value ? "text-ink" : "text-slate-soft hover:text-ink",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
