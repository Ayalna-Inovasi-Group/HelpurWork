import { motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import BrandMark from './BrandMark.jsx';
import MarkdownLite from './MarkdownLite.jsx';

function TypingBubble() {
  return (
    <div className="flex items-start gap-2.5">
      <BrandMark className="mt-0.5 h-7 w-7 shrink-0 text-fg opacity-80" />
      <div className="flex items-center gap-2 rounded-2xl rounded-tl-md border border-line bg-surface2 px-4 py-3">
        <span className="flex gap-1">
          {[0, 1, 2].map((index) => (
            <motion.span
              key={index}
              className="h-1.5 w-1.5 rounded-full bg-accent"
              animate={{ y: [0, -4, 0], opacity: [0.4, 1, 0.4] }}
              transition={{ duration: 0.9, repeat: Infinity, delay: index * 0.14, ease: 'easeInOut' }}
            />
          ))}
        </span>
        <span className="text-[0.8rem] text-muted">Assembling &amp; reviewing the document…</span>
      </div>
    </div>
  );
}

function Message({ message }) {
  const isUser = message.role === 'user';
  if (isUser) {
    return (
      <div className="flex justify-end">
        <div className="max-w-[88%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-primary px-3.5 py-2.5 text-[0.86rem] leading-relaxed text-primaryfg">
          {message.content}
        </div>
      </div>
    );
  }
  return (
    <div className="flex items-start gap-2.5">
      <BrandMark className="mt-0.5 h-7 w-7 shrink-0 text-fg opacity-80" />
      <div className="min-w-0 max-w-[92%] flex-1 rounded-2xl rounded-tl-md border border-line bg-surface2 px-4 py-3">
        <MarkdownLite text={message.content} />
      </div>
    </div>
  );
}

export default function ChatPanel({
  messages = [],
  loading = false,
  onSend,
  meta = null,
  isSimulated = false,
  restoredDraft = null,
}) {
  const [draft, setDraft] = useState('');
  const scrollRef = useRef(null);
  const textareaRef = useRef(null);

  // Teks yang gagal terkirim (mis. jaringan putus) dikembalikan ke input agar tidak hilang.
  useEffect(() => {
    if (!restoredDraft?.text) return;
    setDraft(restoredDraft.text);
    textareaRef.current?.focus();
  }, [restoredDraft]);

  useEffect(() => {
    const element = scrollRef.current;
    if (element) element.scrollTo({ top: element.scrollHeight, behavior: 'smooth' });
  }, [messages.length, loading]);

  useEffect(() => {
    const element = textareaRef.current;
    if (!element) return;
    element.style.height = 'auto';
    element.style.height = `${Math.min(element.scrollHeight, 170)}px`;
  }, [draft]);

  const submit = () => {
    const value = draft.trim();
    if (!value || loading) return;
    onSend?.(value);
    setDraft('');
  };

  const handleKeyDown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
        <div className="min-w-0">
          <p className="truncate text-[0.9rem] font-semibold">AI Document Agent</p>
          <p className="truncate text-[0.68rem] text-muted">
            Word · PowerPoint · Excel
            {meta?.mode ? ` · ${meta.mode === 'live' ? `Live AI (${meta.model || 'LLM'})` : 'Local simulation'}` : ''}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {isSimulated && (
            <span
              className="whitespace-nowrap rounded-pill border border-accent/60 bg-accent/10 px-2.5 py-1 text-[0.62rem] font-semibold text-accent"
              title="AI_API_KEY is empty — documents are assembled by the local simulation engine (offline mode)."
            >
              Simulation Mode
            </span>
          )}
          <span
            className="shrink-0 whitespace-nowrap rounded-pill border border-olive/60 bg-olive/10 px-3 py-1.5 text-[0.68rem] font-medium text-olive"
            title="Only creates DOCX, PPTX, and XLSX documents"
          >
            Guardrails active
          </span>
        </div>
      </div>

      <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {messages.map((message, index) => (
          <motion.div
            key={message.at ? `${message.at}-${index}` : index}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
          >
            <Message message={message} />
          </motion.div>
        ))}
        {loading && <TypingBubble />}
        {!messages.length && !loading && (
          <div className="rounded-card border border-dashed border-line p-4 text-sm text-muted">
            Write your document request. Once it passes the guardrails, you choose a required format — Word, PowerPoint,
            or Excel — then the AI plans the structure and asks 6 dynamic questions. A 100% complete final
            document is assembled right away from scratch.
          </div>
        )}
      </div>

      <div className="border-t border-line px-4 pb-4 pt-3">
        <div className="rounded-card border border-line bg-surface p-2 shadow-card focus-within:border-accent">
          <textarea
            ref={textareaRef}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={handleKeyDown}
            rows={1}
            maxLength={4000}
            placeholder="Write a revision (e.g. “double the budget”) or a new document request…"
            aria-label="Write a message"
            className="max-h-[170px] w-full resize-none bg-transparent px-2 py-1.5 text-[0.86rem] leading-relaxed outline-none placeholder:text-muted/70"
          />
          <div className="mt-1 flex items-center justify-between gap-2">
            <span className="text-[0.64rem] leading-tight text-muted">
              Revisions are processed without red placeholders.
            </span>
            <button
              type="button"
              onClick={submit}
              disabled={loading || !draft.trim()}
              aria-label="Send message"
              className="inline-flex whitespace-nowrap items-center gap-1.5 rounded-pill bg-primary px-4 py-2 text-[0.78rem] font-medium text-primaryfg transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Send
              <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3.5 10h12M11 5.5l4.5 4.5L11 14.5" />
              </svg>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

