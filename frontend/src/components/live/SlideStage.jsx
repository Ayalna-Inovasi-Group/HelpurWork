import { useMemo } from 'react';
import { motion } from 'framer-motion';
import { elementMotion, parseSlideContent, statPairs } from './slideUtils.js';

/**
 * Render satu slide 16:9 (kanvas desain 960×540) sesuai `layout`:
 * cover / split / cards / kpi / timeline / closing / content.
 * Dipakai oleh Slideshow interaktif dengan animasi masuk per elemen
 * memakai Framer Motion.
 */

const DARK_BG = '#063737';
const SHADOW = '0 18px 34px -26px rgba(6,55,55,0.5)';

function luminance(hex) {
  const raw = String(hex || '').replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(raw)) return 0.4;
  const r = parseInt(raw.slice(0, 2), 16) / 255;
  const g = parseInt(raw.slice(2, 4), 16) / 255;
  const b = parseInt(raw.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function isDark(hex) {
  return luminance(hex) < 0.5;
}

function RichHtml({ html, style }) {
  return <span style={style} dangerouslySetInnerHTML={{ __html: html }} />;
}

function SlideTable({ table, dark, accent }) {
  if (!table?.rows?.length) return null;
  const [head, ...body] = table.rows;
  const ink = dark ? '#F7F5F2' : '#063737';
  const line = dark ? 'rgba(255,255,255,0.18)' : '#E8C9CF';
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, color: ink }}>
      <thead>
        <tr>
          {head.map((cell, i) => (
            <th
              key={i}
              style={{
                background: dark ? accent : '#063737',
                color: '#FFFFFF',
                padding: '8px 10px',
                textAlign: 'left',
                border: `1px solid ${line}`,
                fontWeight: 600,
              }}
            >
              {cell}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {body.map((row, r) => (
          <tr key={r} style={{ background: r % 2 ? (dark ? 'rgba(255,255,255,0.06)' : '#FBF9F6') : 'transparent' }}>
            {head.map((_, c) => (
              <td
                key={c}
                style={{
                  padding: '7px 10px',
                  border: `1px solid ${line}`,
                  textAlign: /^[\dRp]/i.test(row[c] || '') ? 'right' : 'left',
                }}
              >
                {row[c] ?? ''}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function SlideStage({ slide, accent = '#A25524', eyebrow = '' }) {
  const layout = slide?.layout || 'content';
  const animation = slide?.animation || 'rise-up';
  const parsed = useMemo(() => parseSlideContent(slide?.content), [slide?.content]);
  const stats = useMemo(() => statPairs(parsed.items), [parsed]);
  const items = parsed.items;

  const rawBg = slide?.styles?.bgColor || '#f7f5f2';
  const darkLayout = layout === 'cover' || layout === 'closing';
  const bg = darkLayout ? (isDark(rawBg) ? rawBg : DARK_BG) : rawBg;
  const dark = isDark(bg);
  const soft = dark ? '#E8C9CF' : '#4A5D5D';
  const line = dark ? 'rgba(255,255,255,0.16)' : '#F1E6E3';
  const cardBg = dark ? 'rgba(255,255,255,0.07)' : '#FFFFFF';
  const cardStyle = { background: cardBg, borderColor: line, boxShadow: dark ? 'none' : SHADOW };

  const ts = {
    fontFamily: 'Shippori Antique B1, Lexend, serif',
    fontWeight: 700,
    lineHeight: 1.12,
    color: '#063737',
    ...(slide?.styles?.titleStyle || {}),
  };
  const bs = {
    fontFamily: 'Lexend, sans-serif',
    fontSize: 17,
    lineHeight: 1.5,
    color: '#063737',
    ...(slide?.styles?.bodyStyle || {}),
  };
  ts.color = dark
    ? (luminance(ts.color) > 0.6 ? ts.color : '#F7F5F2')
    : (luminance(ts.color) > 0.72 ? '#063737' : ts.color);
  bs.color = dark
    ? (luminance(bs.color) > 0.6 ? bs.color : '#E8C9CF')
    : (luminance(bs.color) > 0.72 ? '#063737' : bs.color);

  let order = 0;
  const m = () => elementMotion(animation, order++);

  const bulletList = (
    <ul className="space-y-3">
      {items.map((item, i) => (
        <motion.li key={i} {...m()} className="flex gap-3">
          <span className="mt-[0.45rem] h-2 w-2 shrink-0 rounded-full" style={{ background: accent }} aria-hidden="true" />
          <RichHtml html={item.html} style={bs} />
        </motion.li>
      ))}
    </ul>
  );

  const titleBlock = (
    <>
      <motion.h2 {...m()} style={{ ...ts, fontSize: 30 }}>
        <RichHtml html={slide?.title || ''} />
      </motion.h2>
      <motion.span {...m()} className="mt-3 block rounded-full" style={{ width: 64, height: 6, background: accent }} aria-hidden="true" />
    </>
  );

  return (
    <div className="relative h-full w-full overflow-hidden" style={{ background: bg }}>
      {dark ? (
        <>
          <span className="pointer-events-none absolute -right-24 -top-28 h-72 w-72 rounded-full" style={{ background: '#E8C9CF' }} aria-hidden="true" />
          <span className="pointer-events-none absolute bottom-6 right-10 h-28 w-28 rounded-full" style={{ background: accent }} aria-hidden="true" />
        </>
      ) : (
        <span className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full" style={{ background: 'rgba(232,201,207,0.75)' }} aria-hidden="true" />
      )}
      {!darkLayout && <span className="absolute left-0 top-0 h-full w-[6px]" style={{ background: accent }} aria-hidden="true" />}

      {layout === 'cover' && (
        <div className="relative flex h-full flex-col justify-center px-16">
          <motion.div {...m()} className="mb-5 flex items-center gap-3">
            <span className="block h-[4px] w-12 rounded-full" style={{ background: accent }} aria-hidden="true" />
            {eyebrow && (
              <span className="text-[12px] font-semibold uppercase tracking-[0.24em]" style={{ color: '#E8C9CF' }}>{eyebrow}</span>
            )}
          </motion.div>
          <motion.h2 {...m()} style={{ ...ts, fontSize: Math.min(52, Math.max(34, Number(ts.fontSize) || 40)) }}>
            <RichHtml html={slide?.title || ''} />
          </motion.h2>
          {items.length > 0 && (
            <motion.div {...m()} className="mt-6 max-w-[78%]">
              {items.map((item, i) => (
                <p key={i} style={{ ...bs, fontSize: 19, color: '#E8C9CF' }}><RichHtml html={item.html} /></p>
              ))}
            </motion.div>
          )}
        </div>
      )}

      {layout === 'closing' && (
        <div className="relative flex h-full flex-col items-center justify-center px-20 text-center">
          <motion.span {...m()} className="mb-6 block rounded-full" style={{ width: 64, height: 6, background: accent }} aria-hidden="true" />
          <motion.h2 {...m()} style={{ ...ts, fontSize: Math.min(48, Math.max(32, Number(ts.fontSize) || 40)) }}>
            <RichHtml html={slide?.title || ''} />
          </motion.h2>
          {items.length > 0 && (
            <motion.div {...m()} className="mt-6 max-w-[80%]">
              {items.map((item, i) => (
                <p key={i} style={{ ...bs, fontSize: 18, color: '#E8C9CF' }}><RichHtml html={item.html} /></p>
              ))}
            </motion.div>
          )}
        </div>
      )}

      {layout === 'split' && (
        <div className="relative flex h-full flex-col px-14 py-10">
          <div>{titleBlock}</div>
          <div className="mt-6 flex min-h-0 flex-1 gap-8">
            <div className="min-w-0 flex-1">{bulletList}</div>
            <motion.div
              {...m()}
              className="flex w-[34%] shrink-0 flex-col items-center justify-center rounded-2xl border px-6 text-center"
              style={cardStyle}
            >
              <span className="block font-bold leading-none" style={{ fontFamily: 'Shippori Antique B1, serif', fontSize: 46, color: accent }}>
                {stats[0]?.stat || String(items.length || parsed.table?.rows?.length || 0)}
              </span>
              <span className="mt-3 text-[15px]" style={{ color: soft }}>
                {stats[0]?.label || (items.length ? 'Key points' : 'Data table')}
              </span>
            </motion.div>
          </div>
        </div>
      )}

      {layout === 'cards' && (
        <div className="relative flex h-full flex-col px-14 py-10">
          <div>{titleBlock}</div>
          <div
            className="mt-7 grid min-h-0 flex-1 gap-4"
            style={{ gridTemplateColumns: `repeat(${Math.min(3, Math.max(1, items.length))}, minmax(0, 1fr))` }}
          >
            {items.slice(0, 6).map((item, i) => (
              <motion.div key={i} {...m()} className="flex flex-col rounded-2xl border px-5 py-5" style={cardStyle}>
                <span className="text-[12px] font-bold tracking-[0.14em]" style={{ color: accent }}>
                  {String(i + 1).padStart(2, '0')}
                </span>
                <span className="mt-2 block h-[3px] w-8 rounded-full" style={{ background: accent }} aria-hidden="true" />
                <div className="mt-3 text-[15px]" style={bs}><RichHtml html={item.html} /></div>
              </motion.div>
            ))}
          </div>
        </div>
      )}

      {layout === 'kpi' && (
        <div className="relative flex h-full flex-col px-14 py-10">
          <div>{titleBlock}</div>
          <div className="mt-7 flex min-h-0 flex-1 gap-5">
            {(stats.length ? stats : items.slice(0, 3).map((item) => ({ stat: '—', label: item.text }))).map((stat, i) => (
              <motion.div key={i} {...m()} className="flex flex-1 flex-col items-center justify-center rounded-2xl border px-5 text-center" style={cardStyle}>
                <span className="block h-[4px] w-10 rounded-full" style={{ background: accent }} aria-hidden="true" />
                <span className="mt-1 block font-bold leading-none" style={{ fontFamily: 'Shippori Antique B1, serif', fontSize: 48, color: accent }}>
                  {stat.stat}
                </span>
                <span className="mt-3 text-[15px]" style={{ color: soft }}>{stat.label}</span>
              </motion.div>
            ))}
          </div>
        </div>
      )}

      {layout === 'timeline' && (
        <div className="relative flex h-full flex-col px-14 py-10">
          <div>{titleBlock}</div>
          <div className="mt-8 flex min-h-0 flex-1 items-start gap-3">
            {items.slice(0, 4).map((item, i) => (
              <motion.div key={i} {...m()} className="relative flex flex-1 flex-col items-center text-center">
                {i < items.length - 1 && (
                  <span className="absolute left-1/2 top-[22px] h-[3px] w-full" style={{ background: line }} aria-hidden="true" />
                )}
                <span
                  className="relative z-10 flex h-11 w-11 items-center justify-center rounded-full text-[15px] font-bold text-white"
                  style={{ background: accent }}
                >
                  {i + 1}
                </span>
                <span className="mt-4 text-[15px]" style={bs}><RichHtml html={item.html} /></span>
              </motion.div>
            ))}
          </div>
        </div>
      )}

      {layout === 'content' && (
        <div className="relative flex h-full flex-col px-14 py-10">
          <div>{titleBlock}</div>
          <motion.div {...m()} className="mt-5 min-h-0 flex-1 overflow-hidden rounded-2xl border px-6 py-5" style={cardStyle}>
            {bulletList}
            {parsed.table && (
              <div className={items.length ? 'mt-4' : ''}>
                <SlideTable table={parsed.table} dark={dark} accent={accent} />
              </div>
            )}
          </motion.div>
        </div>
      )}
    </div>
  );
}
