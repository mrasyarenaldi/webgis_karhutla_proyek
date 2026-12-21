"use client";

import { useChat } from "@ai-sdk/react";
import { useEffect, useRef, useState } from "react";

export type ChatFocus = { lng: number; lat: number; zoom: number };

const SUGGESTIONS = [
  "Bagaimana kondisi udara dan hotspot di Kalimantan Tengah?",
  "Apakah aman beraktivitas di luar di Palangka Raya hari ini?",
];

export default function Chat({ onFocus }: { onFocus?: (t: ChatFocus) => void }) {
  const [input, setInput] = useState("");
  const { messages, sendMessage, status } = useChat();
  const handled = useRef(new Set<string>());
  useEffect(() => {
    for (const m of messages) {
      for (const p of m.parts) {
        if (p.type !== "tool-get_area_summary") continue;
        const part = p as { toolCallId: string; state: string; output?: { map?: ChatFocus | null } };
        const t = part.output?.map;
        if (part.state === "output-available" && t && !handled.current.has(part.toolCallId)) {
          handled.current.add(part.toolCallId);
          onFocus?.({ lng: t.lng, lat: t.lat, zoom: t.zoom });
        }
      }
    }
  }, [messages, onFocus]);
  const busy = status === "submitted" || status === "streaming";

  return (
    <div className="flex h-full flex-col">
      <div className="flex-1 space-y-3 overflow-y-auto p-3 text-sm">
        {messages.length === 0 && (
          <div className="space-y-2 text-zinc-800">
            <p>Tanya kondisi karhutla dan kualitas udara. Jawaban memakai data nyata dari peta.</p>
            {SUGGESTIONS.map((s) => (
              <button
                key={s}
                onClick={() => sendMessage({ text: s })}
                className="block w-full rounded border border-zinc-300 bg-white p-2 text-left hover:bg-zinc-50"
              >
                {s}
              </button>
            ))}
          </div>
        )}
        {messages.map((m) => (
          <div key={m.id} className={m.role === "user" ? "text-right" : ""}>
            <div
              className={`inline-block max-w-[90%] whitespace-pre-wrap rounded-lg px-3 py-2 text-left ${
                m.role === "user" ? "bg-zinc-900 text-white" : "bg-zinc-100 text-zinc-900"
              }`}
            >
              {m.parts.map((p, i) =>
                p.type === "text" ? (
                  <span key={i}>{p.text}</span>
                ) : p.type.startsWith("tool-") ? (
                  <em key={i} className="block text-xs text-zinc-700">
                    mengambil data…
                  </em>
                ) : null,
              )}
            </div>
          </div>
        ))}
      </div>
      <form
        className="flex gap-2 border-t border-zinc-200 p-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!input.trim() || busy) return;
          sendMessage({ text: input });
          setInput("");
        }}
      >
        <input
          className="flex-1 rounded border border-zinc-300 px-3 py-2 text-sm"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Tanya tentang wilayahmu…"
        />
        <button disabled={busy} className="rounded bg-zinc-900 px-3 text-sm text-white disabled:opacity-50">
          Kirim
        </button>
      </form>
    </div>
  );
}
