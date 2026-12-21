import type { ReactNode } from "react";

// Renderer markdown kecil untuk jawaban chatbot: judul, daftar, tebal/miring, garis pemisah.
// Sengaja tanpa dangerouslySetInnerHTML: semua teks menjadi node React.
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|\*[^*\s][^*]*\*)/g).map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) return <em key={i}>{part.slice(1, -1)}</em>;
    return part;
  });
}

export default function Markdown({ text }: { text: string }) {
  const out: ReactNode[] = [];
  let list: { ordered: boolean; items: ReactNode[] } | null = null;
  const flush = () => {
    if (!list) return;
    const Tag = list.ordered ? "ol" : "ul";
    out.push(
      <Tag key={out.length} className={`my-1 space-y-0.5 pl-5 ${list.ordered ? "list-decimal" : "list-disc"}`}>
        {list.items.map((it, i) => <li key={i}>{it}</li>)}
      </Tag>,
    );
    list = null;
  };
  for (const raw of text.split("\n")) {
    const line = raw.trimEnd();
    const h = /^#{1,6}\s+(.*)/.exec(line);
    const ul = /^\s*[*-]\s+(.*)/.exec(line);
    const ol = /^\s*\d+\.\s+(.*)/.exec(line);
    if (ul || ol) {
      const ordered = !!ol;
      if (list && list.ordered !== ordered) flush();
      list ??= { ordered, items: [] };
      list.items.push(inline((ul ?? ol)![1]));
      continue;
    }
    flush();
    if (h) out.push(<p key={out.length} className="mb-0.5 mt-2 font-semibold">{inline(h[1])}</p>);
    else if (/^-{3,}$/.test(line.trim())) out.push(<hr key={out.length} className="my-2 border-line" />);
    else if (line.trim()) out.push(<p key={out.length} className="my-1">{inline(line)}</p>);
  }
  flush();
  return <>{out}</>;
}
