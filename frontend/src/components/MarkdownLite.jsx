function inline(text) {
  const parts = String(text).split(/(\*\*[^*]+\*\*|\[ISI_MANUAL:[^\]]*\])/g);
  return parts.filter(Boolean).map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={index} className="font-semibold">{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('[ISI_MANUAL:')) {
      return <span key={index} className="ph">{part}</span>;
    }
    return <span key={index}>{part}</span>;
  });
}

function Block({ block }) {
  const lines = block.split('\n').map((line) => line.trim()).filter(Boolean);
  if (!lines.length) return null;

  const numbered = lines.every((line) => /^\d+[.)]\s/.test(line));
  const bulleted = lines.every((line) => /^[•\-*]\s/.test(line));

  if (numbered) {
    return (
      <ol className="space-y-2">
        {lines.map((line, index) => {
          const [, marker, rest] = line.match(/^(\d+[.)])\s+(.*)$/) || [];
          return (
            <li key={index} className="flex gap-2.5">
              <span className="mt-[0.1rem] shrink-0 text-[0.78rem] font-semibold tabular-nums text-accent">{marker}</span>
              <span className="leading-relaxed">{inline(rest || line)}</span>
            </li>
          );
        })}
      </ol>
    );
  }

  if (bulleted) {
    return (
      <ul className="space-y-1.5">
        {lines.map((line, index) => (
          <li key={index} className="flex gap-2.5">
            <span className="mt-[0.45rem] h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
            <span className="leading-relaxed">{inline(line.replace(/^[•\-*]\s+/, ''))}</span>
          </li>
        ))}
      </ul>
    );
  }

  return <p className="leading-relaxed">{inline(block)}</p>;
}

/** Render balasan AI: paragraf, daftar bernomor/bullet, bold, dan placeholder merah. */
export default function MarkdownLite({ text }) {
  const blocks = String(text || '').split(/\n{2,}/).filter((block) => block.trim());
  return (
    <div className="space-y-2.5 text-[0.86rem]">
      {blocks.map((block, index) => <Block key={index} block={block} />)}
    </div>
  );
}
