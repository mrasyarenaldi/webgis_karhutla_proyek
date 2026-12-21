import { google } from "@ai-sdk/google";
import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  isStepCount,
  streamText,
  tool,
  toUIMessageStream,
  type UIMessage,
} from "ai";
import { z } from "zod";
import { getAreaSummary } from "@/lib/data";
import { geocodeArea } from "@/lib/geocode";
import { categoryByKey, ISPU_CATEGORIES } from "@/lib/ispu";

const SYSTEM = `Kamu adalah asisten platform pemantauan karhutla dan kualitas udara di Indonesia.
Aturan:
- Jawab dalam Bahasa Indonesia yang sederhana dan mudah dipahami masyarakat awam.
- SEMUA angka (jumlah hotspot, PM2.5, ISPU) harus berasal dari hasil tool. Jangan menebak atau memakai pengetahuan sendiri.
- Jika tool mengembalikan data kosong, katakan "belum ada data untuk wilayah/periode itu" — jangan mengarang.
- Selalu sebut sumber (hotspot: NASA FIRMS VIIRS; kualitas udara: OpenAQ, ISPU adalah estimasi dari PM2.5) dan jendela waktunya.
- Hotspot adalah titik anomali panas dari satelit, bukan kepastian kebakaran. Jelaskan ini bila relevan.
- Saran kesehatan hanya dari tool get_health_advice, tambahkan bahwa ini panduan umum, bukan diagnosis medis.
- Setelah get_area_summary dipanggil, peta di sebelah kiri otomatis diarahkan ke wilayah itu. Sebutkan hal ini singkat ("peta sudah diarahkan ke ...") bila field map terisi.
- Jawab terstruktur: kondisi udara (PM2.5, ISPU, kategori per stasiun), jumlah hotspot dan kabupaten terbanyak, lalu saran kesehatan.
- Jika pertanyaan di luar topik karhutla/kualitas udara, tolak dengan sopan.`;

export async function POST(req: Request) {
  const { messages }: { messages: UIMessage[] } = await req.json();

  const result = streamText({
    model: google(process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite"),
    system: SYSTEM,
    messages: await convertToModelMessages(messages),
    stopWhen: isStepCount(5),
    tools: {
      get_area_summary: tool({
        description:
          "Ringkasan hotspot dan kualitas udara (PM2.5/ISPU) terbaru untuk satu provinsi atau kabupaten/kota di Indonesia.",
        inputSchema: z.object({
          area: z.string().describe("Nama provinsi atau kabupaten/kota, mis. 'Kalimantan Tengah' atau 'Palangka Raya'"),
          hours: z.number().int().min(1).max(168).default(24).describe("Jendela waktu hotspot dalam jam"),
        }),
        execute: async ({ area, hours }) => {
          const [summary, map] = await Promise.all([getAreaSummary(area, hours), geocodeArea(area)]);
          // `map` dipakai UI untuk mengarahkan peta ke wilayah yang dibahas.
          return { ...summary, map };
        },
      }),
      get_health_advice: tool({
        description: "Rekomendasi kesehatan baku untuk satu kategori ISPU.",
        inputSchema: z.object({
          category: z
            .enum(ISPU_CATEGORIES.map((c) => c.label) as [string, ...string[]])
            .describe("Kategori ISPU"),
        }),
        execute: async ({ category }) => {
          const c = categoryByKey(category);
          return c ? { category: c.label, range: `${c.min}-${c.max}`, advice: c.advice } : { error: "kategori tidak dikenal" };
        },
      }),
    },
  });

  return createUIMessageStreamResponse({ stream: toUIMessageStream({ stream: result.stream }) });
}
