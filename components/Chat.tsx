"use client";

import { useChat } from "@ai-sdk/react";
import { useEffect, useRef, useState } from "react";
import Markdown from "./Markdown";
import { cx } from "./ui";

export type ChatFocus = { lng: number; lat: number; zoom: number };
export type ChatAsk = { text: string; nonce: number };

const SUGGESTIONS = [
  "Bagaimana kondisi udara di Jakarta?",
  "Bagaimana PM2.5 Jakarta besok?",
  "Bagaimana kondisi udara dan hotspot di Kalimantan Tengah?",
  "Apakah aman beraktivitas di luar di Palangka Raya hari ini?",
];

const FOCUS_TOOLS = new Set(["tool-get_area_summary", "tool-get_forecast"]);

export default function Chat({ onFocus, ask }: { onFocus?: (t: ChatFocus) => void; ask?: ChatAsk | null }) {
  const [input, setInput] = useState("");
  const { messages, sendMessage, status } = useChat();
  const busy = status === "submitted" || status === "streaming";
  const handled = useRef(new Set<string>());
  const lastAsk = useRef(0);
  const end = useRef<HTMLDivElement>(null);

  // Arahkan peta ke wilayah yang dibahas jawaban terbaru
  useEffect(() => {
    for (const m of messages) {
      for (const p of m.parts) {
        if (!FOCUS_TOOLS.has(p.type)) continue;
        const part = p as { toolCallId: string; state: string; output?: { map?: ChatFocus | null } };
        const t = part.output?.map;
        if (part.state === "output-available" && t && !handled.current.has(part.toolCallId)) {
          handled.current.add(part.toolCallId);
          onFocus?.({ lng: t.lng, lat: t.lat, zoom: t.zoom });
        }
      }
    }
  }, [messages, onFocus]);

  // Pertanyaan yang dikirim dari kartu stasiun
  useEffect(() => {
    if (ask && ask.nonce !== lastAsk.current) {
      lastAsk.current = ask.nonce;
      sendMessage({ text: ask.text });
    }
  }, [ask, sendMessage]);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    end.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "end" });
  }, [messages, busy]);

  const last = messages.at(-1);
  const waiting = busy && (!last || last.role === "user" || !last.parts.some((p) => p.type === "text" && p.text));

  return (
    <div className="flex h-full flex-col">
      <div className="flex-1 space-y-3 overflow-y-auto p-3 text-sm" aria-live="polite">
        {messages.length === 0 && (
          <div className="space-y-2">
            <p className="text-slate-soft">
              Tanya kondisi karhutla dan kualitas udara. Jawaban memakai data nyata, dan peta ikut menuju wilayah yang dibahas.
            </p>
            {SUGGESTIONS.map((s, i) => (
              <button
                key={s}
                onClick={() => sendMessage({ text: s })}
                style={{ animationDelay: `${i * 60}ms` }}
                className="anim-fade block w-full rounded-xl border border-line bg-white px-3 py-2 text-left transition hover:border-air hover:bg-air-soft active:scale-[0.99]"
              >
                {s}
              </button>
            ))}
          </div>
        )}
        {messages.map((m) => (
          <div key={m.id} className={cx("anim-fade flex", m.role === "user" && "justify-end")}>
            <div
              className={cx(
                "max-w-[92%] rounded-2xl px-3.5 py-2 leading-relaxed",
                m.role === "user" ? "whitespace-pre-wrap rounded-br-md bg-ink text-white" : "rounded-bl-md bg-mist text-ink",
              )}
            >
              {m.parts.map((p, i) =>
                p.type === "text" ? (
                  m.role === "user" ? <span key={i}>{p.text}</span> : <Markdown key={i} text={p.text} />
                ) : p.type.startsWith("tool-") ? (
                  <em key={i} className="block text-xs text-slate-soft">
                    mengambil data…
                  </em>
                ) : null,
              )}
            </div>
          </div>
        ))}
        {waiting && (
          <div className="anim-fade flex">
            <div className="typing rounded-2xl rounded-bl-md bg-mist px-3.5 py-3" aria-label="Asisten sedang mengetik">
              <span /><span /><span />
            </div>
          </div>
        )}
        <div ref={end} />
      </div>
      <form
        className="flex gap-2 border-t border-line p-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!input.trim() || busy) return;
          sendMessage({ text: input });
          setInput("");
        }}
      >
        <input
          className="min-w-0 flex-1 rounded-xl border border-line px-3 py-2 text-sm placeholder:text-slate-soft focus:border-air"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Tanya tentang wilayahmu"
          aria-label="Pertanyaan untuk asisten"
        />
        <button
          disabled={busy || !input.trim()}
          className="rounded-xl bg-air px-4 text-sm font-medium text-white transition hover:brightness-110 active:scale-95 disabled:opacity-50"
        >
          Kirim
        </button>
      </form>
    </div>
  );
}
