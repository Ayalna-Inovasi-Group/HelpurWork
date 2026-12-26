import RichText from './RichText.jsx';

const INK = '#2B4142';
const MUTED = '#5C6E6E';

const alignClass = (align) => (align === 'center' ? 'text-center' : align === 'right' ? 'text-right' : 'text-left');

function SectionHeading({ label, index }) {
  return (
    <div className="mb-3 flex items-baseline gap-2.5 border-b border-[#E8C9CF] pb-1.5">
      <span className="text-[0.68rem] font-semibold tabular-nums text-rust">{String(index).padStart(2, '0')}</span>
      <h2 className="font-sans text-[0.8rem] font-semibold uppercase tracking-[0.14em] text-teal">{label}</h2>
    </div>
  );
}

function KvSection({ items }) {
  return (
    <dl className="grid gap-x-6 gap-y-1.5 sm:grid-cols-[minmax(7rem,9.5rem)_1fr]">
      {(items || []).map((item, index) => (
        <div key={index} className="contents">
          <dt className="text-[0.78rem] font-semibold text-teal">{item.label}</dt>
          <dd className="text-[0.86rem] leading-relaxed" style={{ color: INK }}>
            {item.value ? <RichText text={item.value} /> : '—'}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function TextSection({ paragraphs }) {
  return (
    <div className="space-y-3">
      {(paragraphs || []).map((paragraph, index) => (
        <p key={index} className="text-justify text-[0.88rem] leading-[1.8]" style={{ color: INK }}>
          <RichText text={paragraph} />
        </p>
      ))}
    </div>
  );
}

function ListSection({ items, accent }) {
  return (
    <ul className="space-y-2">
      {(items || []).map((item, index) => (
        <li key={index} className="flex gap-2.5 text-[0.88rem] leading-relaxed" style={{ color: INK }}>
          <span className="mt-[0.52rem] h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: accent }} />
          <span><RichText text={item} /></span>
        </li>
      ))}
    </ul>
  );
}

function TableSection({ table, accent }) {
  const columns = table?.columns || [];
  const rows = table?.rows || [];
  const totals = table?.totals || [];
  if (!columns.length) return null;

  return (
    <div>
      <div className="overflow-hidden rounded-lg border border-[#E8C9CF]">
        <table className="doc-table">
          <thead>
            <tr>
              {columns.map((col) => (
                <th
                  key={col.key}
                  className={alignClass(col.align)}
                  style={{ background: accent, width: col.width ? `${col.width}%` : undefined }}
                >
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rowIndex) => (
              <tr key={rowIndex}>
                {columns.map((col) => (
                  <td key={col.key} className={alignClass(col.align)}>
                    <RichText text={row?.[col.key] ?? ''} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          {totals.length > 0 && (
            <tfoot>
              {totals.map((total, index) => (
                <tr key={index} className="bg-[#F7F5F2]">
                  <td
                    colSpan={Math.max(1, columns.length - 1)}
                    className="text-right text-[0.78rem] font-semibold text-teal"
                  >
                    {total.label}
                  </td>
                  <td className="text-right text-[0.78rem] font-semibold text-teal">
                    <RichText text={total.value} />
                  </td>
                </tr>
              ))}
            </tfoot>
          )}
        </table>
      </div>
      {table?.note && <p className="mt-1.5 text-[0.7rem] italic" style={{ color: MUTED }}>{table.note}</p>}
    </div>
  );
}

function SignatureSection({ signature }) {
  const blocks = signature?.blocks?.length ? signature.blocks : [];
  const placeDate = [signature?.place, signature?.date].filter(Boolean).join(', ');
  return (
    <div>
      {placeDate && (
        <p className="mb-5 text-[0.84rem]" style={{ color: INK }}>
          <RichText text={placeDate} />
        </p>
      )}
      <div className="flex flex-wrap gap-x-12 gap-y-6">
        {blocks.map((block, index) => (
          <div key={index} className="min-w-[11rem]">
            <p className="text-[0.8rem] font-semibold text-teal"><RichText text={block.role || ''} /></p>
            <div className="h-14" />
            <p className="inline-block border-b border-teal/40 pb-0.5 text-[0.84rem] font-semibold text-teal">
              <RichText text={block.name || ''} />
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function DocumentView({ document: doc, mode = 'A4' }) {
  const accent = doc?.design?.accent || '#063737';
  const isSlide = mode === 'slide';
  const sections = doc?.sections || [];

  return (
    <article className={isSlide ? 'px-11 py-9' : 'px-10 py-11 sm:px-14 sm:py-14'}>
      <header className={isSlide ? 'mb-6' : 'mb-9'}>
        <div className="mb-3.5 h-1.5 w-14 rounded-full" style={{ background: accent }} />
        <h1 className={`font-display leading-[1.12] text-teal ${isSlide ? 'text-[2rem]' : 'text-[1.9rem]'}`}>
          <RichText text={doc?.title || 'Document'} />
        </h1>
        {doc?.subtitle && (
          <p className={`mt-2 ${isSlide ? 'text-[0.95rem]' : 'text-[0.98rem]'}`} style={{ color: MUTED }}>
            <RichText text={doc.subtitle} />
          </p>
        )}
      </header>

      <div className={isSlide ? 'space-y-5' : 'space-y-7'}>
        {sections.map((section, index) => (
          <section key={section.id || index}>
            <SectionHeading label={section.label} index={index + 1} />
            {section.kind === 'kv' && <KvSection items={section.items} />}
            {section.kind === 'list' && <ListSection items={section.list} accent={accent} />}
            {section.kind === 'table' && <TableSection table={section.table} accent={accent} />}
            {section.kind === 'signature' && <SignatureSection signature={section.signature} />}
            {(section.kind === 'text' || !['kv', 'list', 'table', 'signature'].includes(section.kind)) && (
              <TextSection paragraphs={section.paragraphs} />
            )}
          </section>
        ))}
      </div>
    </article>
  );
}
