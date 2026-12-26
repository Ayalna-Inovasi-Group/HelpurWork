import { motion } from 'framer-motion';
import { useEffect, useMemo, useRef, useState } from 'react';

/**
 * GeneratingPreview — panel kanan selama dokumen final disusun.
 *
 * Menggantikan Live Preview saat `isGenerating === true`: menampilkan adaptasi
 * visual format (Word/PowerPoint/Excel) yang dirakit dengan shimmer, persentase
 * besar, progress bar, timer, dan 5 tahapan progres yang berjalan bertahap
 * hingga backend selesai (`done` → 100% semua tahap hijau).
 */

const FORMAT_META = {
  docx: {
    name: 'Word',
    ext: '.docx',
    badge: 'Word · .docx',
    layoutDetail: 'Composing the letterhead, chapters, headings, and endorsement blocks.',
    contentDetail: 'Filling in all data, amounts, tables, and endorsement blocks.',
  },
  pptx: {
    name: 'PowerPoint',
    ext: '.pptx',
    badge: 'PowerPoint · .pptx',
    layoutDetail: 'Composing slide layout variations, story flow, and transitions.',
    contentDetail: 'Filling in all data, KPI figures, and slide notes.',
  },
  xlsx: {
    name: 'Excel',
    ext: '.xlsx',
    badge: 'Excel · .xlsx',
    layoutDetail: 'Composing sheets, column headers, styling, and KPI blocks.',
    contentDetail: 'Filling in all data, amounts, and =SUM / =AVERAGE formulas.',
  },
};

/** Rentang waktu tiap tahap (ms). Tahap 5 bertahan hingga respons backend tiba. */
const STAGE_TIMING = [
  { start: 0, end: 900 },
  { start: 900, end: 2300 },
  { start: 2300, end: 4200 },
  { start: 4200, end: 7300 },
  { start: 7300, end: Infinity },
];
const STAGE_PROGRESS_START = [0, 14, 34, 58, 82];
const STAGE_PROGRESS_END = [14, 34, 58, 82, 95];

function buildStages(format, answered, total) {
  const meta = FORMAT_META[format] || FORMAT_META.docx;
  const filled = Math.max(0, Number(answered) || 0);
  const safeTotal = Math.max(1, Number(total) || 6);
  return [
    {
      title: 'Validating answers & context',
      detail: `Confirming that ${filled}/${safeTotal} of your answers are complete and comply with the guardrails.`,
    },
    {
      title: 'Absorbing skills & reference standards',
      detail: `Applying the best structure for the ${meta.name} format.`,
    },
    {
      title: 'Designing the outline & layout',
      detail: meta.layoutDetail,
    },
    {
      title: 'Filling content, tables & calculations',
      detail: meta.contentDetail,
    },
    {
      title: 'Finalizing & last checks',
      detail: 'Making sure there are no empty or red placeholders and everything is ready to export.',
    },
  ];
}

function stageIndexAt(elapsed) {
  for (let i = STAGE_TIMING.length - 1; i >= 0; i -= 1) {
    if (elapsed >= STAGE_TIMING[i].start) return i;
  }
  return 0;
}

function progressAt(elapsed, stageIndex) {
  if (stageIndex >= STAGE_TIMING.length - 1) {
    const held = Math.max(0, elapsed - STAGE_TIMING[STAGE_TIMING.length - 1].start);
    // Naik asimtotis menuju 95% dan bertahan sampai backend selesai.
    return Math.min(95, 82 + 13 * (1 - Math.exp(-held / 2600)));
  }
  const { start, end } = STAGE_TIMING[stageIndex];
  const span = Math.max(1, end - start);
  const ratio = Math.min(1, Math.max(0, (elapsed - start) / span));
  const from = STAGE_PROGRESS_START[stageIndex];
  const to = STAGE_PROGRESS_END[stageIndex];
  return from + (to - from) * ratio;
}

const FORMAT_ICONS = {
  docx: (
    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10A.5.5 0 0 1 7 20V4a.5.5 0 0 1 .5-.5z" />
      <path d="M14 3.5V8h4" />
      <path d="M9.5 12h5M9.5 15h5M9.5 18h3" />
    </svg>
  ),
  pptx: (
    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3.5" y="4.5" width="17" height="11" rx="1.6" />
      <path d="M12 15.5V20M9 20h6" />
      <path d="M7 8h5M7 11h3" />
    </svg>
  ),
  xlsx: (
    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3.5" y="4.5" width="17" height="15" rx="1.6" />
      <path d="M3.5 9.5h17M3.5 14.5h17M9 4.5v15M14.5 4.5v15" />
    </svg>
  ),
};

function CheckIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3.4 8.4l3 3 6.2-7" />
    </svg>
  );
}

function SpinnerIcon() {
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
      <path d="M10 3.2a6.8 6.8 0 1 0 6.8 6.8" />
    </svg>
  );
}

function SkeletonBar({ width = '100%', height = '0.42rem' }) {
  return <span className="gen-skeleton block rounded-full" style={{ width, height }} />;
}

/** Kartu pratinjau format yang dirakit dengan shimmer. */
function DocumentSkeleton({ format }) {
  const safeFormat = FORMAT_META[format] ? format : 'docx';

  if (safeFormat === 'pptx') {
    return (
      <div className="gen-float relative mx-auto w-full max-w-[16rem]">
        <div className="relative overflow-hidden rounded-[0.8rem] border border-line bg-surface p-2.5 shadow-card">
          <div className="gen-scanline" aria-hidden="true" />
          <div className="relative aspect-[16/9] overflow-hidden rounded-[0.5rem] border border-line bg-surface2 p-3">
            <SkeletonBar width="58%" height="0.62rem" />
            <div className="mt-2.5 space-y-1.5">
              <SkeletonBar width="88%" height="0.32rem" />
              <SkeletonBar width="72%" height="0.32rem" />
              <SkeletonBar width="80%" height="0.32rem" />
            </div>
            <div className="mt-3 flex gap-1.5">
              <span className="gen-skeleton block h-7 flex-1 rounded-[0.35rem]" />
              <span className="gen-skeleton block h-7 flex-1 rounded-[0.35rem]" />
            </div>
          </div>
          <div className="mt-2 grid grid-cols-3 gap-1.5">
            {[0, 1, 2].map((item) => (
              <span key={item} className="gen-skeleton block h-7 rounded-[0.35rem]" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (safeFormat === 'xlsx') {
    return (
      <div className="gen-float relative mx-auto w-full max-w-[16rem]">
        <div className="relative overflow-hidden rounded-[0.8rem] border border-line bg-surface p-2.5 shadow-card">
          <div className="gen-scanline" aria-hidden="true" />
          <div className="relative grid grid-cols-4 gap-[5px]">
            {Array.from({ length: 20 }).map((_, index) => {
              const headerRow = index < 4;
              return (
                <span
                  key={index}
                  className={[
                    'block h-3.5 rounded-[0.25rem]',
                    headerRow ? 'bg-primary/80' : 'gen-skeleton',
                    index % 4 === 0 && !headerRow ? 'opacity-80' : '',
                  ].join(' ')}
                />
              );
            })}
          </div>
          <div className="mt-3 grid grid-cols-3 gap-1.5">
            {[0, 1, 2].map((item) => (
              <div key={item} className="rounded-[0.4rem] border border-line bg-surface2 px-2 py-2">
                <SkeletonBar width="55%" height="0.3rem" />
                <span className="mt-1.5 block">
                  <SkeletonBar width="82%" height="0.5rem" />
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="gen-float relative mx-auto w-full max-w-[16rem]">
      <div className="relative overflow-hidden rounded-[0.8rem] border border-line bg-surface p-3 shadow-card">
        <div className="gen-scanline" aria-hidden="true" />
        <div className="relative flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-accent/70" aria-hidden="true" />
          <SkeletonBar width="42%" height="0.4rem" />
          <span className="ml-auto">
            <SkeletonBar width="2rem" height="0.32rem" />
          </span>
        </div>
        <div className="mt-2 border-t-2 border-b border-line pb-1" aria-hidden="true" />
        <div className="relative mt-2.5 space-y-1.5">
          <SkeletonBar width="62%" height="0.58rem" />
          <SkeletonBar width="100%" height="0.3rem" />
          <SkeletonBar width="92%" height="0.3rem" />
          <SkeletonBar width="78%" height="0.3rem" />
        </div>
        <div className="relative mt-3 grid grid-cols-3 gap-1">
          {Array.from({ length: 6 }).map((_, index) => (
            <span key={index} className="gen-skeleton block h-3 rounded-[0.25rem]" />
          ))}
        </div>
        <div className="relative mt-3 flex gap-2">
          <span className="gen-skeleton block h-8 flex-1 rounded-[0.35rem]" />
          <span className="gen-skeleton block h-8 flex-1 rounded-[0.35rem]" />
        </div>
      </div>
    </div>
  );
}


/** Cincin spinner aksen di sekeliling ikon format dokumen. */
function FormatRing({ format, done }) {
  return (
    <div className="relative flex h-[4.6rem] w-[4.6rem] shrink-0 items-center justify-center">
      {done ? (
        <span className="absolute inset-0 rounded-full border-[3px] border-[color:var(--ok)]" aria-hidden="true" />
      ) : (
        <>
          <motion.span
            className="absolute inset-0 text-accent dark:text-[#E8C9CF]"
            animate={{ rotate: 360 }}
            transition={{ repeat: Infinity, duration: 1.25, ease: 'linear' }}
            aria-hidden="true"
          >
            <svg viewBox="0 0 80 80" className="h-full w-full">
              <circle cx="40" cy="40" r="35" fill="none" stroke="var(--line)" strokeWidth="3" opacity="0.55" />
              <circle
                cx="40"
                cy="40"
                r="35"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
                strokeDasharray="58 162"
              />
            </svg>
          </motion.span>
          <motion.span
            className="absolute inset-[0.45rem] rounded-full border border-line/70"
            animate={{ scale: [1, 1.06, 1], opacity: [0.55, 0.9, 0.55] }}
            transition={{ repeat: Infinity, duration: 1.9, ease: 'easeInOut' }}
            aria-hidden="true"
          />
        </>
      )}
      <span
        className={[
          'relative flex h-12 w-12 items-center justify-center rounded-full bg-surface2 transition-colors',
          done ? 'text-[color:var(--ok)]' : 'text-fg',
        ].join(' ')}
      >
        {done ? <CheckIcon /> : (FORMAT_ICONS[format] || FORMAT_ICONS.docx)}
      </span>
    </div>
  );
}

export default function GeneratingPreview({
  format = 'docx',
  done = false,
  answered = 0,
  total = 6,
}) {
  const safeFormat = FORMAT_META[format] ? format : 'docx';
  const meta = FORMAT_META[safeFormat];
  const [elapsed, setElapsed] = useState(0);
  const startRef = useRef(null);

  useEffect(() => {
    if (done) return undefined;
    if (startRef.current == null) startRef.current = Date.now();
    const timer = setInterval(() => {
      setElapsed(Date.now() - startRef.current);
    }, 100);
    return () => clearInterval(timer);
  }, [done]);

  const stages = useMemo(
    () => buildStages(safeFormat, answered, total),
    [safeFormat, answered, total],
  );

  const activeIndex = done ? stages.length : stageIndexAt(elapsed);
  const progress = done ? 100 : Math.round(progressAt(elapsed, activeIndex));
  const seconds = Math.max(0, Math.floor(elapsed / 1000));


  return (
    <section
      className="canvas-dots min-h-0 flex-1 overflow-y-auto p-4 sm:p-5"
      aria-label="Document generation process"
      aria-live="polite"
      aria-busy={!done}
    >
      <div className="mx-auto flex w-full max-w-[32rem] flex-col gap-4 rounded-card border border-line bg-surface px-4 py-5 shadow-card sm:px-5">
        {/* Header: cincin ikon format + judul */}
        <div className="flex items-center gap-3.5">
          <FormatRing format={safeFormat} done={done} />
          <div className="min-w-0">
            <p className="text-[0.6rem] font-semibold uppercase tracking-[0.2em] text-accent">
              {done ? 'Document Complete' : 'Generating Final Document'}
            </p>
            <h2 className="mt-0.5 font-display text-[1.12rem] leading-tight text-fg">
              {done ? `${meta.name} is ready to display` : `Assembling your ${meta.name} ${meta.ext}…`}
            </h2>
            <p className="mt-1 text-[0.72rem] leading-relaxed text-muted">
              {done
                ? 'All steps complete — opening the Live Preview of the final document.'
                : 'Please wait, the AI is assembling a 100% complete document with no red placeholders.'}
            </p>
          </div>
        </div>

        {/* Animasi pratinjau dokumen */}
        <DocumentSkeleton format={safeFormat} />

        {/* Persentase besar + progress bar + timer */}
        <div className="w-full rounded-card border border-line bg-surface2 px-4 py-3">
          <div className="flex items-end justify-between gap-2">
            <span className="font-display text-[2.7rem] leading-none tabular-nums text-fg">
              {progress}%
            </span>
            <span className="pb-1.5 text-[0.7rem] font-medium tabular-nums text-muted">
              {done ? `Finished in ${seconds}s` : `Running ${seconds}s`}
            </span>
          </div>
          <div
            className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-line/70"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
          >
            <div
              className="h-full rounded-full transition-all duration-500 ease-out"
              style={{
                width: `${Math.max(4, progress)}%`,
                background: 'linear-gradient(90deg, #A25524, #E8C9CF)',
              }}
            />
          </div>
          <p className="mt-2 text-[0.66rem] leading-relaxed text-muted">
            Format <span className="font-semibold text-fg">{meta.badge}</span> · progress advances step by step following the backend process.
          </p>
        </div>

        {/* Checklist 5 tahap */}
        <ol className="w-full space-y-2">
          {stages.map((stage, index) => {
            const status = done || index < activeIndex
              ? 'done'
              : index === activeIndex
                ? 'active'
                : 'pending';
            return (
              <li
                key={stage.title}
                className={[
                  'flex items-start gap-2.5 rounded-xl border px-3 py-2 transition-colors',
                  status === 'active'
                    ? 'border-accent/50 bg-blush/25 dark:bg-blush/10'
                    : 'border-line bg-surface2/70',
                  status === 'pending' ? 'opacity-55' : '',
                ].join(' ')}
              >
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center">
                  {status === 'done' ? (
                    <motion.span
                      initial={{ scale: 0.5, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ duration: 0.2, ease: 'easeOut' }}
                      className="flex h-5 w-5 items-center justify-center rounded-full text-[color:var(--ok)]"
                    >
                      <CheckIcon />
                    </motion.span>
                  ) : status === 'active' ? (
                    <motion.span
                      className="flex h-5 w-5 items-center justify-center text-accent dark:text-[#E8C9CF]"
                      animate={{ rotate: 360 }}
                      transition={{ repeat: Infinity, duration: 1, ease: 'linear' }}
                      aria-hidden="true"
                    >
                      <SpinnerIcon />
                    </motion.span>
                  ) : (
                    <span className="h-2 w-2 rounded-full bg-linestrong" aria-hidden="true" />
                  )}
                </span>
                <span className="min-w-0">
                  <span
                    className={[
                      'block text-[0.78rem] leading-snug',
                      status === 'active'
                        ? 'font-semibold text-fg'
                        : status === 'done'
                          ? 'font-medium text-fg'
                          : 'font-medium text-muted',
                    ].join(' ')}
                  >
                    Step {index + 1} — {stage.title}
                  </span>
                  <span className="mt-0.5 block text-[0.68rem] leading-relaxed text-muted">{stage.detail}</span>
                </span>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}

