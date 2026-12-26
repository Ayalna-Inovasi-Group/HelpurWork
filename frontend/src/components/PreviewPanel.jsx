import { AnimatePresence, motion } from 'framer-motion';
import DocumentView from './DocumentView.jsx';
import GeneratingPreview from './GeneratingPreview.jsx';
import DocxLiveEditor from './live/DocxLiveEditor.jsx';
import PptxLiveEditor from './live/PptxLiveEditor.jsx';
import XlsxLiveEditor from './live/XlsxLiveEditor.jsx';

const TYPE_META = {
  docx: 'Word · .docx',
  pptx: 'PowerPoint · .pptx',
  xlsx: 'Excel · .xlsx',
};

const PHASE_LABEL = {
  discovery: 'Choosing Format',
  choose_format: 'Choosing Format',
  questions_ready: '6 Dynamic Questions',
  drafting: 'Drafting',
  refinement: 'Revision',
  complete: 'Final · Ready to Export',
};

const EXPORTS = [
  { format: 'docx', label: 'Export .docx' },
  { format: 'pptx', label: 'Export .pptx' },
  { format: 'xlsx', label: 'Export .xlsx' },
];

function SaveIndicator({ status }) {
  if (status === 'saving') return <span className="text-[0.68rem] font-medium text-muted">Saving…</span>;
  if (status === 'saved') return <span className="text-[0.68rem] font-medium text-ok">✓ Saved</span>;
  if (status === 'error') return <span className="text-[0.68rem] font-medium text-danger">Failed to save</span>;
  return null;
}

function DiscoveryCard({ quickOptions = [], loading = false, onQuickOption, hasDocument = false }) {
  return (
    <div className="flex min-h-0 flex-1 items-center justify-center p-6">
      <div className="w-full max-w-lg rounded-card border border-line bg-surface p-6 text-center shadow-card">
        <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-blush/70 text-lg font-bold text-teal">
          ?
        </span>
        <p className="mt-3 text-[0.62rem] font-semibold uppercase tracking-[0.22em] text-accent">Discovery Phase</p>
        <h3 className="mt-2 font-display text-[1.45rem] leading-tight">
          {loading ? 'The AI is reading your request…' : 'The AI understands the need first before drafting.'}
        </h3>
        <p className="mt-2 text-[0.84rem] leading-relaxed text-muted">
          {hasDocument
            ? 'Your previous document is still saved, but there is no new draft in this session yet.'
            : 'No document has been created yet. Answer the questions in the chat panel — choose Word, PowerPoint, or Excel first.'}
        </p>
        {quickOptions.length > 0 && (
          <div className="mt-5 grid gap-2 sm:grid-cols-3">
            {quickOptions.map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => onQuickOption?.(option)}
                disabled={loading}
                className="rounded-xl border border-line bg-surface2 px-3 py-3 text-[0.78rem] font-medium text-fg transition hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-50"
              >
                {option}
              </button>
            ))}
          </div>
        )}
        <p className="mt-4 text-[0.7rem] text-muted">
          Once the format is confirmed, the first draft appears here and can be edited immediately like an Office app.
        </p>
      </div>
    </div>
  );
}

function QuestionnaireCard({ answered = 0, total = 6, loading = false, formatLabel = '', planBusy = false }) {
  const percent = Math.round((answered / Math.max(1, total)) * 100);
  return (
    <div className="flex min-h-0 flex-1 items-center justify-center p-6">
      <div className="w-full max-w-lg rounded-card border border-line bg-surface p-6 text-center shadow-card">
        <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-blush/70 font-display text-lg text-teal">
          {total}
        </span>
        <p className="mt-3 text-[0.62rem] font-semibold uppercase tracking-[0.22em] text-accent">
          Step 2 · Dynamic Questions{formatLabel ? ` · ${formatLabel}` : ''}
        </p>
        <h3 className="mt-2 font-display text-[1.45rem] leading-tight">
          {planBusy
            ? 'The AI is planning the best structure for you…'
            : loading
              ? 'Preparing 6 dynamic questions…'
              : `Answer ${total} dynamic questions, then the final document is assembled 100% complete.`}
        </h3>
        <p className="mt-2 text-[0.84rem] leading-relaxed text-muted">
          There is no skip button: every question must be answered so the result has no red fields or empty
          sections — ready to print, send, and export.
        </p>

        <div className="mt-5 rounded-card border border-line bg-surface2 px-4 py-3 text-left">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[0.7rem] font-semibold uppercase tracking-[0.16em] text-muted">Answer progress</span>
            <span className="font-display text-[0.95rem] tabular-nums text-fg">
              {answered}/{total}
            </span>
          </div>
          <div className="mt-2 flex h-1.5 w-full overflow-hidden rounded-full bg-line/70">
            <span className="block h-full rounded-full bg-accent transition-[width] duration-300" style={{ width: `${Math.max(4, percent)}%` }} />
          </div>
          <p className="mt-2 text-[0.68rem] leading-relaxed text-muted">
            Fill it in on the left panel. Once {total}/{total} are answered, click <strong className="font-semibold text-fg">Generate Final Document ✨</strong>.
          </p>
        </div>

        <p className="mt-4 text-[0.7rem] leading-relaxed text-muted">
          The final result appears immediately in the Live Preview and can be edited manually just like Microsoft Office.
        </p>
      </div>
    </div>
  );
}

/** Tahap 1: 3 kartu pilihan format wajib ada di panel kiri. */
function FormatStageCard({ planBusy = false }) {
  return (
    <div className="flex min-h-0 flex-1 items-center justify-center p-6">
      <div className="w-full max-w-lg rounded-card border border-line bg-surface p-6 text-center shadow-card">
        <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-blush/70 text-lg font-bold text-teal">
          3
        </span>
        <p className="mt-3 text-[0.62rem] font-semibold uppercase tracking-[0.22em] text-accent">Step 1 · Choose Format</p>
        <h3 className="mt-2 font-display text-[1.45rem] leading-tight">
          {planBusy ? 'The AI is planning the best structure for you…' : 'Choose Word, PowerPoint, or Excel on the left panel.'}
        </h3>
        <p className="mt-2 text-[0.84rem] leading-relaxed text-muted">
          The AI no longer guesses the file format. Once you choose, the AI rethinks the structure using that format's
          template skill and then shows <strong className="font-semibold text-fg">6 dynamic questions</strong>.
        </p>
        <div className="mt-5 grid gap-2 sm:grid-cols-3">
          {[
            { label: 'Word', hint: 'Letters, proposals, contracts' },
            { label: 'PowerPoint', hint: 'Decks, pitches, modules' },
            { label: 'Excel', hint: 'Budgets, finance, trackers' },
          ].map((item) => (
            <div key={item.label} className="rounded-xl border border-dashed border-linestrong/70 bg-surface2 px-3 py-3">
              <p className="text-[0.8rem] font-semibold text-fg">{item.label}</p>
              <p className="mt-0.5 text-[0.66rem] leading-relaxed text-muted">{item.hint}</p>
            </div>
          ))}
        </div>
        <p className="mt-4 text-[0.7rem] text-muted">
          The final document appears here once all 6 questions are answered — 100% final and ready to export.
        </p>
      </div>
    </div>
  );
}

export default function PreviewPanel({
  document: doc,
  phase = 'discovery',
  docType = null,
  quickOptions = [],
  missingPlaceholders = [],
  onQuickOption,
  onChange,
  onExport,
  exporting = null,
  saveStatus = 'idle',
  placeholderCount = 0,
  loading = false,
  wizardRequired = false,
  wizardAnswered = 0,
  wizardTotal = 6,
  formatStage = false,
  planBusy = false,
  formatLabel = '',
  generating = false,
  generatingDone = false,
  generatingFormat = null,
  generatingAnswered = 0,
  generatingTotal = 6,
}) {
  const effectivePhase = wizardRequired || formatStage
    ? 'discovery'
    : (phase || doc?.phase || 'discovery');
  const type = docType || doc?.doc_type || null;
  const generatingType = generatingFormat || type || null;
  const hasEditorDoc = !wizardRequired && !formatStage && Boolean(
    (type === 'docx' && doc?.docx)
    || (type === 'pptx' && doc?.pptx)
    || (type === 'xlsx' && doc?.xlsx),
  );
  const legacyDoc = !wizardRequired && !formatStage && !hasEditorDoc && Array.isArray(doc?.sections) && doc.sections.length > 0;

  return (
    <section className="flex min-h-0 flex-1 flex-col" aria-label="Document preview">
      <div className="flex flex-wrap items-center gap-2 border-b border-line bg-surface px-3 py-2.5">
        <span className="rounded-pill border border-line bg-surface2 px-2.5 py-1 text-[0.68rem] font-semibold text-fg">
          {PHASE_LABEL[effectivePhase] || 'Discovery'}
        </span>
        {generating && (
          <span className="inline-flex items-center gap-1.5 rounded-pill bg-accent px-2.5 py-1 text-[0.68rem] font-semibold text-white dark:bg-blush dark:text-teal">
            <span className="live-dot" aria-hidden="true" />
            Generating Document…
          </span>
        )}
        {TYPE_META[type] && (
          <span className="rounded-pill bg-primary px-2.5 py-1 text-[0.68rem] font-semibold text-primaryfg">
            {TYPE_META[type]}
          </span>
        )}
        <SaveIndicator status={saveStatus} />
        {loading && <span className="text-[0.68rem] text-muted">AI is updating…</span>}

        <div className="ml-auto flex flex-wrap items-center gap-2">
          {placeholderCount > 0 && (
            <span
              className="rounded-pill px-2.5 py-1 text-[0.68rem] font-semibold"
              style={{ background: 'var(--ph-bg)', color: 'var(--ph-fg)' }}
              title={`Remaining red placeholders: ${missingPlaceholders.join(', ') || '-'}`}
            >
              {placeholderCount} red placeholders
            </span>
          )}
          {EXPORTS.map(({ format, label }) => {
            const primary = format === type;
            return (
              <button
                key={format}
                type="button"
                onClick={() => onExport?.(format)}
                disabled={!doc || Boolean(exporting) || effectivePhase === 'discovery' || wizardRequired || generating}
                className={[
                  'inline-flex items-center gap-1.5 rounded-pill px-3 py-1.5 text-[0.72rem] font-medium transition disabled:cursor-not-allowed disabled:opacity-40',
                  primary
                    ? 'bg-primary text-primaryfg hover:opacity-90'
                    : 'border border-line bg-surface text-fg hover:border-accent hover:text-accent',
                ].join(' ')}
                title={primary ? `Download the latest edits (${format.toUpperCase()})` : `Convert to ${format.toUpperCase()}`}
              >
                {exporting === format ? 'Preparing…' : label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="relative flex min-h-0 flex-1 flex-col">
        <AnimatePresence mode="wait" initial={false}>
          {generating ? (
            <motion.div
              key="generating"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22, ease: 'easeOut' }}
              className="flex min-h-0 flex-1 flex-col"
            >
              <GeneratingPreview
                format={generatingType}
                done={generatingDone}
                answered={generatingAnswered}
                total={generatingTotal}
              />
            </motion.div>
          ) : (
            <motion.div
              key="preview"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.28, ease: 'easeOut' }}
              className="flex min-h-0 flex-1 flex-col"
            >
              {wizardRequired ? (
                <QuestionnaireCard
                  answered={wizardAnswered}
                  total={wizardTotal}
                  loading={loading}
                  formatLabel={formatLabel}
                  planBusy={planBusy}
                />
              ) : formatStage ? (
                <FormatStageCard planBusy={planBusy} />
              ) : effectivePhase === 'discovery' && !hasEditorDoc ? (
                <DiscoveryCard
                  quickOptions={quickOptions}
                  loading={loading}
                  onQuickOption={onQuickOption}
                  hasDocument={legacyDoc}
                />
              ) : type === 'docx' && doc?.docx ? (
                <DocxLiveEditor
                  html={doc.docx.html || ''}
                  onChange={(html) => onChange?.({ ...doc, docx: { ...doc.docx, html } })}
                />
              ) : type === 'pptx' && doc?.pptx ? (
                <PptxLiveEditor
                  slides={doc.pptx.slides || []}
                  accent={doc?.design?.accent || '#A25524'}
                  eyebrow={doc?.title || ''}
                  onChange={(slides) => onChange?.({ ...doc, pptx: { ...doc.pptx, slides } })}
                />
              ) : type === 'xlsx' && doc?.xlsx ? (
                <XlsxLiveEditor
                  sheets={doc.xlsx.sheets || []}
                  onChange={(sheets) => onChange?.({ ...doc, xlsx: { ...doc.xlsx, sheets } })}
                />
              ) : legacyDoc ? (
                <div className="canvas-dots min-h-0 flex-1 overflow-auto p-5">
                  <div className="mx-auto w-full max-w-[860px]">
                    <div className="paper rounded-[10px] px-8 py-10">
                      <DocumentView document={doc} mode="A4" />
                    </div>
                    <p className="mt-3 text-center text-[0.68rem] text-muted">
                      Legacy document (read-only). Start a new conversation to edit it inline.
                    </p>
                  </div>
                </div>
              ) : (
                <DiscoveryCard quickOptions={quickOptions} loading={loading} onQuickOption={onQuickOption} />
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </section>
  );
}

