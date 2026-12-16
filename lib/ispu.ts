// ISPU (Indeks Standar Pencemar Udara) — estimasi dari PM2.5.
// Breakpoint mengikuti Permen LHK No. P.14/2020 (PM2.5, rata-rata 24 jam, µg/m³).
// CATATAN: data sensor yang dipakai berupa bacaan terbaru (per jam), bukan rata-rata
// 24 jam, sehingga nilainya adalah ESTIMASI ISPU. Tulis keterbatasan ini di bagian metode.

export type IspuKey = "baik" | "sedang" | "tidak-sehat" | "sangat-tidak-sehat" | "berbahaya";

export type IspuCategory = {
  key: IspuKey;
  label: string;
  min: number;
  max: number;
  color: string;
  advice: string;
};

export const ISPU_CATEGORIES: IspuCategory[] = [
  {
    key: "baik", label: "Baik", min: 0, max: 50, color: "#2e9e4f",
    advice: "Kualitas udara baik. Aktivitas luar ruangan aman bagi semua orang.",
  },
  {
    key: "sedang", label: "Sedang", min: 51, max: 100, color: "#d4a017",
    advice: "Kelompok sangat sensitif (asma, penyakit jantung/paru, lansia, anak) sebaiknya mengurangi aktivitas berat di luar ruangan.",
  },
  {
    key: "tidak-sehat", label: "Tidak Sehat", min: 101, max: 200, color: "#e8731a",
    advice: "Kurangi aktivitas luar ruangan, gunakan masker (N95/KN95) bila harus keluar. Kelompok sensitif sebaiknya tetap di dalam ruangan.",
  },
  {
    key: "sangat-tidak-sehat", label: "Sangat Tidak Sehat", min: 201, max: 300, color: "#c0392b",
    advice: "Hindari aktivitas luar ruangan. Tutup jendela, gunakan masker N95/KN95, dan segera cari layanan kesehatan jika sesak napas atau batuk berat.",
  },
  {
    key: "berbahaya", label: "Berbahaya", min: 301, max: 500, color: "#6c1d45",
    advice: "Kondisi darurat. Tetap di dalam ruangan, gunakan masker N95/KN95, ikuti arahan otoritas setempat, dan cari bantuan medis bila bergejala.",
  },
];

// [pm25Lo, pm25Hi, ispuLo, ispuHi]
const PM25_BREAKPOINTS: [number, number, number, number][] = [
  [0, 15.5, 0, 50],
  [15.5, 55.4, 50, 100],
  [55.4, 150.4, 100, 200],
  [150.4, 250.4, 200, 300],
  [250.4, 500, 300, 500],
];

export function pm25ToIspu(pm25: number): number {
  const v = Math.max(0, pm25);
  for (const [cLo, cHi, iLo, iHi] of PM25_BREAKPOINTS) {
    if (v <= cHi) return Math.round(iLo + ((v - cLo) * (iHi - iLo)) / (cHi - cLo));
  }
  return 500;
}

export function ispuCategory(ispu: number): IspuCategory {
  return (
    ISPU_CATEGORIES.find((c) => ispu <= c.max) ?? ISPU_CATEGORIES[ISPU_CATEGORIES.length - 1]
  );
}

export function categoryByKey(key: string): IspuCategory | undefined {
  return ISPU_CATEGORIES.find((c) => c.key === key || c.label.toLowerCase() === key.toLowerCase());
}
