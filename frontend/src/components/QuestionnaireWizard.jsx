import { AnimatePresence, motion } from 'framer-motion';
import { useMemo, useState } from 'react';

/**
 * QuestionnaireWizard — 6 pertanyaan DINAMIS hasil rencana AI (bukan statis).
 *
 * Definisi pertanyaan datang dari backend (`questionnaire.questions`) yang
 * disusun AI setelah user memilih format Word / PowerPoint / Excel. Setiap
 * pertanyaan punya pilihan jawaban cepat (chips) + opsi input kustom, dan
 * semuanya WAJIB dijawab agar dokumen final 100% lengkap tanpa placeholder.
 *
 * Bentuk jawaban: `{ value: opsi terpilih, custom: isian bebas }`.
 */

function blankAnswer() {
  return { value: '', custom: '' };
}

function answerOf(answers, id) {
  const raw = answers?.[id];
  if (!raw) return blankAnswer();
  if (typeof raw === 'string') return { value: '', custom: raw };
  return {
    value: String(raw.value ?? ''),
    custom: String(raw.custom ?? raw.note ?? raw.text ?? ''),
  };
}

/** Cermin logika backend `isAnswerFilled`. */
function isAnswered(question, answer) {
  if (!question) return false;
  const value = String(answer?.value || '').trim();
  const custom = String(answer?.custom || '').trim();
  const options = question.options || [];
  if (question.inputType === 'choice' && options.length) {
    if (!options.some((option) => option.value === value)) return false;
    if (question.customRequired && !custom) return false;
    return true;
  }
  return Boolean(custom);
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3.4 8.4l3 3 6.2-7" />
    </svg>
  );
}

/** Input kustom sesuai `inputType` pertanyaan. */
function CustomField({ question, value, onChange, disabled = false }) {
  const shared = 'w-full rounded-xl border border-line bg-surface px-3 py-2 text-[0.82rem] leading-relaxed text-fg outline-none transition focus:border-accent placeholder:text-muted/60 disabled:cursor-not-allowed disabled:bg-surface2 disabled:text-muted disabled:opacity-70';
  const label = (
    <span className="text-[0.7rem] font-medium text-muted">
      {question.customLabel || 'Your answer'}
      {question.customRequired
        ? <span className="text-accent"> *</span>
        : <span className="text-muted/70"> (optional)</span>}
    </span>
  );
  const maxLength = question.maxLength || 400;

  if (question.inputType === 'textarea') {
    return (
      <label className="block">
        {label}
        <textarea
          value={value}
          onChange={(event) => onChange(event.target.value)}
          rows={3}
          maxLength={maxLength}
          placeholder={question.customPlaceholder}
          disabled={disabled}
          className={`mt-1 resize-y ${shared}`}
        />
      </label>
    );
  }
  return (
    <label className="block">
      {label}
      <input
        type={question.inputType === 'date' ? 'date' : question.inputType === 'number' ? 'number' : 'text'}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        maxLength={maxLength}
        placeholder={question.customPlaceholder}
        disabled={disabled}
        className={`mt-1 ${shared}`}
      />
    </label>
  );
}

export default function QuestionnaireWizard({
  questions = [],
  answers = {},
  onChange,
  onSubmit,
  submitting = false,
  error = null,
  failed = false,
  prompt = '',
  formatLabel = '',
  onSwitchFormat,
}) {
  const [index, setIndex] = useState(0);

  const total = questions.length || 6;
  const safeIndex = Math.min(index, Math.max(0, questions.length - 1));
  const question = questions[safeIndex] || null;
  const answer = answerOf(answers, question?.id);
  const completed = useMemo(
    () => questions.map((item) => isAnswered(item, answerOf(answers, item.id))),
    [questions, answers],
  );
  const doneCount = completed.filter(Boolean).length;
  const currentDone = Boolean(completed[safeIndex]);
  const percent = total ? Math.round((doneCount / total) * 100) : 0;
  const isLast = safeIndex === total - 1;
  const allDone = doneCount === total;
  const selectedOption = useMemo(
    () => (question?.options || []).find((option) => option.value === answer.value) || null,
    [question, answer.value],
  );

  if (!question) return null;

  const updateAnswer = (patch) => {
    if (submitting) return;
    onChange?.(question.id, { ...answer, ...patch });
  };

  const goNext = () => {
    if (!currentDone || submitting) return;
    if (isLast) {
      if (allDone) onSubmit?.();
      return;
    }
    setIndex(Math.min(total - 1, safeIndex + 1));
  };
  const goPrev = () => {
    if (submitting) return;
    setIndex(Math.max(0, safeIndex - 1));
  };

  const showCustom = question.inputType !== 'choice' || question.allowCustom;

  return (
    <section
      className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-card border border-line bg-surface shadow-card"
      aria-label="Six dynamic questions before the document is generated"
      aria-busy={submitting}
    >
      {/* Header + progress bar tipis */}
      <div className="border-b border-line px-4 pb-3 pt-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[0.6rem] font-semibold uppercase tracking-[0.2em] text-accent">
              Dynamic Questions{formatLabel ? ` · ${formatLabel}` : ''}
            </p>
            <h2 className="mt-0.5 truncate font-display text-[1.02rem] leading-tight">
              Question {safeIndex + 1} of {total}
            </h2>
            {onSwitchFormat && (
              <button
                type="button"
                onClick={onSwitchFormat}
                disabled={submitting}
                className="mt-1 text-[0.66rem] font-medium text-muted underline decoration-dotted underline-offset-2 transition hover:text-accent disabled:cursor-not-allowed disabled:opacity-40 disabled:pointer-events-none"
              >
                Switch format…
              </button>
            )}
          </div>
          <motion.span
            key={percent}
            initial={{ opacity: 0.4, y: 3 }}
            animate={{ opacity: 1, y: 0 }}
            className="shrink-0 font-display text-[1.05rem] leading-none tabular-nums text-fg"
          >
            {percent}%
          </motion.span>
        </div>
        <div className="mt-2 flex h-1.5 w-full overflow-hidden rounded-full bg-line/70" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
          <motion.div
            className="h-full rounded-full"
            style={{ background: 'var(--accent)' }}
            initial={{ width: 0 }}
            animate={{ width: `${Math.max(6, percent)}%` }}
            transition={{ type: 'spring', stiffness: 140, damping: 22 }}
          />
        </div>
        <div className="mt-2 flex flex-wrap gap-1">
          {questions.map((item, step) => {
            const ok = completed[step];
            const active = step === safeIndex;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => (ok || step <= safeIndex ? setIndex(step) : null)}
                disabled={submitting || (!ok && step > safeIndex)}
                title={`${item.number}. ${item.title}`}
                aria-label={`Question ${item.number}`}
                className={[
                  'flex h-6 w-6 items-center justify-center rounded-full text-[0.62rem] font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 disabled:pointer-events-none',
                  active
                    ? 'bg-primary text-primaryfg'
                    : ok
                      ? 'border border-olive/60 bg-olive/15 text-ok'
                      : 'border border-dashed border-linestrong text-muted',
                ].join(' ')}
              >
                {ok && !active ? <CheckIcon /> : item.number}
              </button>
            );
          })}
        </div>
      </div>

      {/* Penanda kunci sementara saat dokumen disusun */}
      {submitting && (
        <div
          className="flex items-center gap-2 border-b border-accent/30 bg-blush/30 px-4 py-2 text-[0.7rem] leading-relaxed text-fg dark:bg-blush/10"
          role="status"
        >
          <motion.span
            className="inline-flex h-3.5 w-3.5 shrink-0 text-accent dark:text-[#E8C9CF]"
            animate={{ rotate: 360 }}
            transition={{ repeat: Infinity, duration: 1, ease: 'linear' }}
            aria-hidden="true"
          >
            <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <path d="M10 3.2a6.8 6.8 0 1 0 6.8 6.8" />
            </svg>
          </motion.span>
          <span>Generating the document — input is temporarily locked to keep the result consistent.</span>
        </div>
      )}

      {/* Body — satu pertanyaan per langkah */}
      <div
        className={`relative min-h-0 flex-1 px-4 py-4 ${submitting ? 'overflow-hidden' : 'overflow-y-auto'}`}
        aria-busy={submitting}
      >
        {submitting && (
          <div
            className="pointer-events-none absolute inset-0 z-10 cursor-not-allowed bg-surface/40 backdrop-blur-[1px]"
            aria-hidden="true"
          />
        )}
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={question.id}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
          >
            <p className="text-[0.66rem] font-semibold uppercase tracking-[0.16em] text-muted">{question.title}</p>
            <h3 className="mt-1 font-display text-[1.16rem] leading-snug text-fg">{question.question}</h3>
            {question.hint && <p className="mt-1.5 text-[0.76rem] leading-relaxed text-muted">{question.hint}</p>}

            {question.options?.length > 0 && (
              <div className="mt-3.5 space-y-2">
                {question.options.map((option) => {
                  const active = answer.value === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => updateAnswer({ value: option.value })}
                      aria-pressed={active}
                      disabled={submitting}
                      className={[
                        'flex w-full items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left transition disabled:cursor-not-allowed disabled:opacity-50 disabled:pointer-events-none',
                        active
                          ? 'border-accent bg-blush/35 shadow-[inset_0_0_0_1px_var(--accent)] dark:bg-blush/15'
                          : 'border-line bg-surface2 hover:border-accent/70',
                      ].join(' ')}
                    >
                      <span
                        className={[
                          'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border',
                          active ? 'border-accent bg-accent text-white' : 'border-linestrong',
                        ].join(' ')}
                        aria-hidden="true"
                      >
                        {active && <CheckIcon />}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-[0.84rem] font-medium leading-snug text-fg">{option.label}</span>
                        {option.description && (
                          <span className="mt-0.5 block text-[0.7rem] leading-relaxed text-muted">{option.description}</span>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {showCustom && (
              <div className="mt-3">
                <CustomField
                  question={question}
                  value={answer.custom}
                  onChange={(value) => updateAnswer({ custom: value })}
                  disabled={submitting}
                />
              </div>
            )}

            {question.inputType === 'choice' && question.allowCustom && !question.customRequired && (
              <p className="mt-2 text-[0.66rem] leading-relaxed text-muted">
                Feel free to add your own details in the field above if the quick options do not cover your needs.
              </p>
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Footer navigasi */}
      <div className="border-t border-line px-4 pb-4 pt-3">
        {error && (
          <div
            role="alert"
            className="mb-2 rounded-xl border border-danger/40 bg-phbg px-3 py-2 text-[0.74rem] leading-relaxed text-phfg"
          >
            <p>{error}</p>
            {failed && (
              <p className="mt-1 text-[0.7rem] text-phfg/90">
                Your answers 1–{total} are still saved in this form. Fix anything if needed, then click
                <span className="font-semibold"> Retry Generation</span> — no fake document will be stored.
              </p>
            )}
          </div>
        )}
        {!currentDone && (
          <p className="mb-2 text-[0.68rem] leading-relaxed text-muted">
            {question.inputType === 'choice' && !selectedOption
              ? 'Select one of the quick answer options above to enable the next button.'
              : question.customRequired
                ? `Complete the "${question.customLabel || 'your answer'}" field to enable the next button.`
                : 'This question must be answered to enable the next button.'}
          </p>
        )}
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={goPrev}
            disabled={safeIndex === 0 || submitting}
            className="rounded-pill border border-line bg-surface px-3.5 py-2 text-[0.76rem] font-medium text-fg transition hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-40 disabled:pointer-events-none"
          >
            ← Previous
          </button>
          <button
            type="button"
            onClick={goNext}
            disabled={!currentDone || submitting || (isLast && !allDone)}
            className={[
              'inline-flex items-center gap-1.5 rounded-pill px-4 py-2 text-[0.78rem] font-semibold transition disabled:cursor-not-allowed disabled:opacity-40',
              isLast
                ? 'bg-accent text-white hover:opacity-90 dark:bg-blush dark:text-teal'
                : 'bg-primary text-primaryfg hover:opacity-90',
            ].join(' ')}
          >
            {submitting ? 'Generating document…' : (failed && isLast) ? 'Retry Generation 🔁' : isLast ? 'Generate Final Document ✨' : 'Next →'}
          </button>
        </div>
      </div>
    </section>
  );
}

