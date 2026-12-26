import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import ChatPanel from '../components/ChatPanel.jsx';
import ChecklistPanel from '../components/ChecklistPanel.jsx';
import FormatChooser from '../components/FormatChooser.jsx';
import PreviewPanel from '../components/PreviewPanel.jsx';
import QuestionnaireWizard from '../components/QuestionnaireWizard.jsx';
import SessionSidebar from '../components/SessionSidebar.jsx';
import { api } from '../lib/api.js';
import { collectPlaceholders, persistLocal, readLocal } from '../lib/format.js';
import { consumePendingPrompt, sessionTitleFromPrompt } from '../lib/promptHandoff.js';

const EMPTY_PROGRESS = { total: 0, done: 0, manualRed: 0, pending: 0, percent: 0, resolvedPercent: 0 };
const SIDEBAR_KEY = 'helpurwork-history-collapsed';

/** Fallback 3 kartu format bila backend belum mengirim daftarnya. */
const DEFAULT_FORMAT_CHOICES = [
  {
    value: 'docx',
    label: 'Word (.docx)',
    title: 'Word',
    accent: '#063737',
    description: 'Proposals, official letters, contracts/MoUs, minutes, narrative reports, SOPs',
  },
  {
    value: 'pptx',
    label: 'PowerPoint (.pptx)',
    title: 'PowerPoint',
    accent: '#A25524',
    description: 'Business presentations, pitch decks, training modules, executive reports, slide infographics',
  },
  {
    value: 'xlsx',
    label: 'Excel (.xlsx)',
    title: 'Excel',
    accent: '#808000',
    description: 'Budgets, financial reports, project trackers, schedules, inventories, data summaries',
  },
];

/** Tiga kartu contoh ringan — inspirasi prompt, bukan template kaku. */
const EXAMPLES = [
  {
    format: 'docx',
    label: 'Word · .docx',
    dot: '#063737',
    prompt: 'Create a cooperation agreement / event proposal',
    hint: 'Proposals, official letters, contracts/MoUs, SOPs, papers, narrative reports.',
  },
  {
    format: 'pptx',
    label: 'PowerPoint · .pptx',
    dot: '#A25524',
    prompt: 'Create a company profile deck / training module',
    hint: 'Pitch decks, business presentations, teaching modules — complete with transitions & animations.',
  },
  {
    format: 'xlsx',
    label: 'Excel · .xlsx',
    dot: '#808000',
    prompt: 'Create a project budget / monthly cash flow report',
    hint: 'Budgets, financial reports, trackers, inventories — with live formulas & styling.',
  },
];

function HistoryIcon() {
  return (
    <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10 5.4V10l3.1 1.9" />
      <path d="M16.8 10a6.8 6.8 0 1 1-2.3-5.1" />
      <path d="M16.9 3.2v3.4h-3.4" />
    </svg>
  );
}

function AgentLanding({ onSubmit, busy = false, draft = '', onDraftChange, resuming = false }) {
  const submit = (event) => {
    event.preventDefault();
    const value = draft.trim();
    if (!value || busy) return;
    onSubmit?.(value);
  };

  return (
    <section className="mx-auto flex w-full max-w-3xl flex-col px-4 py-10 sm:px-6 lg:py-16">
      <p className="text-[0.64rem] font-semibold uppercase tracking-[0.24em] text-accent">AI Document Agent</p>
      <h1 className="mt-2 text-[2.1rem] leading-tight sm:text-[2.5rem]">
        What document should we create <span className="text-accent">today?</span>
      </h1>
      <p className="mt-3 max-w-2xl text-[0.92rem] leading-relaxed text-muted">
        Describe what you need in one sentence. After the guardrails review your request, you
        <strong className="font-semibold text-fg"> choose the format yourself</strong> — Word, PowerPoint, or Excel — then the AI
        plans the structure and asks <strong className="font-semibold text-fg">6 dynamic questions</strong> so the final
        document is 100% complete with no red fields.
      </p>

      {resuming && (
        <p className="mt-5 rounded-card border border-line bg-blush/30 px-4 py-3 text-[0.8rem] leading-relaxed text-fg dark:bg-blush/10">
          Resuming the request from the landing page — a new session is being prepared and the prompt is sent to the AI immediately.
        </p>
      )}

      <form onSubmit={submit} className="mt-6 rounded-card border border-line bg-surface p-2 shadow-card focus-within:border-accent">
        <textarea
          value={draft}
          onChange={(event) => onDraftChange?.(event.target.value)}
          rows={3}
          maxLength={4000}
          placeholder="Example: Create a website development proposal for an SME client"
          aria-label="Document request"
          className="w-full resize-none bg-transparent px-3 py-2.5 text-[0.94rem] leading-relaxed outline-none placeholder:text-muted/70"
        />
        <div className="flex flex-wrap items-center justify-between gap-3 px-2 pb-1.5">
          <span className="text-[0.72rem] text-muted">Choose a format → answer 6 dynamic questions → a 100% complete final document.</span>
          <button
            type="submit"
            disabled={busy || !draft.trim()}
            className="inline-flex items-center gap-2 rounded-pill bg-primary px-4 py-2 text-[0.8rem] font-medium text-primaryfg transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {busy ? (resuming ? 'Resuming…' : 'Preparing…') : 'Start drafting'}
            <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 10h11M10.5 5.5L15 10l-4.5 4.5" />
            </svg>
          </button>
        </div>
      </form>

      <div className="mt-8 grid gap-3 sm:grid-cols-3">
        {EXAMPLES.map((example) => (
          <button
            key={example.format}
            type="button"
            onClick={() => onSubmit?.(example.prompt)}
            disabled={busy}
            className="group flex flex-col items-start gap-2 rounded-card border border-line bg-surface p-4 text-left shadow-card transition hover:border-accent disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span className="inline-flex items-center gap-2 text-[0.64rem] font-semibold uppercase tracking-[0.16em] text-muted">
              <span className="h-2 w-2 rounded-full" style={{ background: example.dot }} />
              {example.label}
            </span>
            <span className="text-[0.86rem] font-medium leading-snug text-fg group-hover:text-accent">
              “{example.prompt}”
            </span>
            <span className="text-[0.7rem] leading-relaxed text-muted">{example.hint}</span>
          </button>
        ))}
      </div>

      <p className="mt-6 rounded-card border border-dashed border-line bg-surface/60 px-4 py-3 text-[0.74rem] leading-relaxed text-muted">
        <strong className="font-semibold text-fg">Strict guardrails:</strong> I only create DOCX, PPTX, and XLSX
        documents. Requests for code, terminal commands, hacking, or off-topic chat will be politely declined and logged.
      </p>
    </section>
  );
}

export default function Workspace() {
  const { sessionId: routeSessionId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const initialPrompt = location.state?.initialPrompt || '';

  const [messages, setMessages] = useState([]);
  const [checklist, setChecklist] = useState([]);
  const [progress, setProgress] = useState(EMPTY_PROGRESS);
  const [doc, setDoc] = useState(null);
  const [title, setTitle] = useState('');
  const [meta, setMeta] = useState(null);
  const [loading, setLoading] = useState(false);
  const [sessionLoading, setSessionLoading] = useState(Boolean(routeSessionId));
  const [notice, setNotice] = useState(null);
  const [warning, setWarning] = useState(null);
  const [phase, setPhase] = useState('discovery');
  const [docType, setDocType] = useState(null);
  const [quickOptions, setQuickOptions] = useState([]);
  const [missingPlaceholders, setMissingPlaceholders] = useState([]);
  const [saveStatus, setSaveStatus] = useState('idle');
  const [exporting, setExporting] = useState(null);
  const [tab, setTab] = useState('chat');
  const [historyVersion, setHistoryVersion] = useState(0);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => readLocal(SIDEBAR_KEY) === true);
  const [creating, setCreating] = useState(false);
  const [landingDraft, setLandingDraft] = useState('');
  const [chatRestoreDraft, setChatRestoreDraft] = useState(null);
  const [resuming, setResuming] = useState(false);
  const [questionnaire, setQuestionnaire] = useState(null);
  const [wizardAnswers, setWizardAnswers] = useState({});
  const [wizardSubmitting, setWizardSubmitting] = useState(false);
  const [generatingDone, setGeneratingDone] = useState(false);
  const [wizardError, setWizardError] = useState(null);
  const [generateFailed, setGenerateFailed] = useState(false);
  const [isSimulated, setIsSimulated] = useState(false);
  const [formatChoices, setFormatChoices] = useState([]);
  const [pickingFormat, setPickingFormat] = useState(false);
  const [planBusy, setPlanBusy] = useState(false);
  const [planBusyFormat, setPlanBusyFormat] = useState(null);
  const [planError, setPlanError] = useState(null);
  const [sessionPrompt, setSessionPrompt] = useState('');
  const resumingRef = useRef(false);
  const startedRef = useRef(null);
  const saveTimer = useRef(null);

  /* ---------- Muat detail sesi (riwayat chat + checklist + dokumen) ---------- */
  useEffect(() => {
    if (!routeSessionId) {
      setMessages([]);
      setChecklist([]);
      setProgress(EMPTY_PROGRESS);
      setDoc(null);
      setTitle('');
      setMeta(null);
      setNotice(null);
      setWarning(null);
      setPhase('discovery');
      setDocType(null);
      setQuickOptions([]);
      setMissingPlaceholders([]);
      setQuestionnaire(null);
      setWizardAnswers({});
      setWizardError(null);
      setGenerateFailed(false);
      setIsSimulated(false);
      setGeneratingDone(false);
      setFormatChoices([]);
      setPickingFormat(false);
      setPlanError(null);
      setSessionPrompt('');
      setSessionLoading(false);
      return undefined;
    }

    let alive = true;
    setSessionLoading(true);
    setNotice(null);

    api.sessions.get(routeSessionId)
      .then((data) => {
        if (!alive) return;
        const detail = data.session;
        setMessages(detail.messages || []);
        setChecklist(detail.checklist || []);
        setProgress(detail.progress || EMPTY_PROGRESS);
        setDoc(detail.document || null);
        setTitle(detail.title || '');
        setPhase(detail.phase || detail.document?.phase || 'discovery');
        setDocType(detail.doc_type || detail.document?.doc_type || null);
        setQuickOptions(detail.quick_options || detail.document?.quick_options || []);
        setMissingPlaceholders(detail.missing_placeholders || []);
        setQuestionnaire(detail.questionnaire || null);
        setFormatChoices(detail.format_choices || []);
        setPickingFormat(false);
        setWizardAnswers({});
        setWizardError(null);
        setPlanError(null);
        const firstUser = (detail.messages || []).find((item) => item.role === 'user');
        setSessionPrompt(firstUser?.content || detail.title || '');
        setSaveStatus('idle');
        setSessionLoading(false);
      })
      .catch((err) => {
        if (!alive) return;
        setSessionLoading(false);
        setNotice(err.message);
        if (err.status === 404) navigate('/workspace', { replace: true });
      });

    return () => { alive = false; };
  }, [routeSessionId, navigate]);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(null), 6500);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
  }, []);

  /* ---------- Buat sesi baru lalu langsung kirim prompt pertama ---------- */
  const startSession = useCallback(async (text = '') => {
    if (creating) return;
    setCreating(true);
    setNotice(null);
    try {
      const data = await api.sessions.create({ title: sessionTitleFromPrompt(text) });
      const created = data.session;
      setHistoryVersion((value) => value + 1);
      setLandingDraft('');
      navigate(`/workspace/${created.id}`, {
        state: text ? { initialPrompt: text } : undefined,
      });
    } catch (err) {
      setNotice(`Failed to create a new document: ${err.message}`);
    } finally {
      setCreating(false);
    }
  }, [creating, navigate]);

  /* ---------- Auto-resume prompt dari Landing Page (aman dari double-submit) ---------- */
  useEffect(() => {
    if (routeSessionId) return;
    if (resumingRef.current) return;
    // konsumsi langsung menghapus sessionStorage → giliran berikutnya tidak mungkin dobel.
    const pending = consumePendingPrompt();
    if (!pending) return;
    resumingRef.current = true;
    setResuming(true);
    setCreating(true);
    setNotice(null);

    (async () => {
      try {
        const data = await api.sessions.create({ title: sessionTitleFromPrompt(pending) });
        const created = data.session;
        setHistoryVersion((value) => value + 1);
        setLandingDraft('');
        // `initialPrompt` memicu efek pengiriman otomatis begitu sesi baru selesai dimuat.
        navigate(`/workspace/${created.id}`, { state: { initialPrompt: pending } });
      } catch (err) {
        // Backend gagal → kembalikan teks ke input chat supaya ketikan user tidak hilang.
        setLandingDraft(pending);
        setNotice(`The request was not sent: ${err.message}`);
      } finally {
        resumingRef.current = false;
        setResuming(false);
        setCreating(false);
      }
    })();
  }, [routeSessionId, navigate]);

  /* ---------- Terapkan respons chat/generate ke seluruh state workspace ---------- */
  const applyChatResponse = useCallback((res) => {
    setMessages(res.messages || []);
    setChecklist(res.checklist || []);
    setProgress(res.progress || EMPTY_PROGRESS);
    setDoc(res.document || null);
    setMeta(res.meta || null);
    // Flag eksplisit dari backend: true hanya bila AI_API_KEY kosong (mode offline).
    if (typeof res.is_simulated === 'boolean') setIsSimulated(res.is_simulated);
    else if (res.meta && typeof res.meta.simulated === 'boolean') setIsSimulated(Boolean(res.meta.simulated && res.meta.mode !== 'live'));
    setPhase(res.phase || res.document?.phase || 'discovery');
    setDocType(res.doc_type || res.document?.doc_type || null);
    setQuickOptions(res.quick_options || res.document?.quick_options || []);
    setMissingPlaceholders(res.missing_placeholders || []);
    setQuestionnaire(res.questionnaire || null);
    if (Array.isArray(res.format_choices)) setFormatChoices(res.format_choices);
    setSaveStatus('idle');
    if (res.title) setTitle(res.title);
    setHistoryVersion((value) => value + 1);

    // Peringatan otomatis dari guardrail → tampil real-time tanpa menunggu refresh.
    if (res.auto_warning) {
      setWarning(res.auto_warning);
      try {
        window.dispatchEvent(new CustomEvent('helpurwork:warning-created', { detail: res.auto_warning }));
      } catch {
        /* abaikan */
      }
    }
  }, []);

  /* ---------- Kirim satu giliran ke AI Document Agent ---------- */
  const send = useCallback(async (text, options = {}) => {
    const { retry = false } = options;
    if (!routeSessionId || loading) return;

    setLoading(true);
    setNotice(null);
    setSessionPrompt((prev) => prev || String(text || '').slice(0, 4000));
    const optimistic = retry ? null : { role: 'user', content: text, at: Date.now(), local: true };
    if (optimistic) setMessages((prev) => [...prev, optimistic]);
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }

    try {
      const payload = { session_id: routeSessionId };
      if (retry) payload.retry = true;
      else payload.message = text;
      // Sinkronisasi dua arah: kirim dokumen terbaru (termasuk hasil edit manual).
      if (doc && typeof doc === 'object' && Object.keys(doc).length) payload.document = doc;

      const res = await api.chat(payload);
      applyChatResponse(res);
      if (res.questionnaire?.required) {
        // 6 pertanyaan dinamis muncul → mulai dari jawaban kosong.
        setWizardAnswers({});
        setWizardError(null);
      }
      if (res.meta?.notice) setNotice(res.meta.notice);
      else if (retry && res.meta && !res.meta.fallback) {
        setNotice(`Live AI replied successfully via ${res.meta.model}${res.meta.fallbackModel ? ' (fallback model)' : ''}.`);
      }
    } catch (err) {
      if (optimistic) {
        setMessages((prev) => prev.filter((item) => item !== optimistic));
        // Jaringan gagal → kembalikan teks ke input chat supaya ketikan user tidak hilang.
        setChatRestoreDraft({ text, at: Date.now() });
      }
      setNotice(err.message);
    } finally {
      setLoading(false);
    }
  }, [routeSessionId, loading, doc, applyChatResponse]);

  /* ---------- TAHAP 2: user memilih format → AI merencanakan 6 pertanyaan dinamis ---------- */
  const chooseFormat = useCallback(async (value) => {
    if (!routeSessionId || planBusy) return;
    setPlanBusy(true);
    setPlanBusyFormat(value);
    setPlanError(null);
    setNotice(null);
    try {
      const res = await api.chatPlan({
        session_id: routeSessionId,
        doc_type: value,
        prompt: sessionPrompt || undefined,
      });
      applyChatResponse(res);
      setPickingFormat(false);
      setWizardAnswers({});
      setWizardError(null);
      if (res.meta?.notice) setNotice(res.meta.notice);
    } catch (err) {
      setPlanError(err.message);
    } finally {
      setPlanBusy(false);
      setPlanBusyFormat(null);
    }
  }, [routeSessionId, planBusy, sessionPrompt, applyChatResponse]);

  /* ---------- TAHAP 3: kirim 6/6 jawaban dinamis → dokumen final 100% lengkap ---------- */
  const submitWizard = useCallback(async () => {
    if (!routeSessionId || wizardSubmitting) return;
    setWizardSubmitting(true);
    setGeneratingDone(false);
    setWizardError(null);
    setGenerateFailed(false);
    setNotice(null);
    // Di layar sempit, langsung tampilkan panel kanan agar animasi progres terlihat.
    setTab('preview');
    try {
      const res = await api.chatGenerate({
        session_id: routeSessionId,
        doc_type: questionnaire?.doc_type || docType || undefined,
        questions: questionnaire?.questions || undefined,
        answers: wizardAnswers,
        prompt: sessionPrompt || undefined,
      });
      // Respons 200 OK → lompatkan progres ke 100% sebentar sebelum Live Preview final.
      setGeneratingDone(true);
      await new Promise((resolve) => setTimeout(resolve, 380));
      applyChatResponse(res);
      setWizardAnswers({});
      setWizardError(null);
      setGenerateFailed(false);
      setTab('preview');
      if (res.meta?.notice) setNotice(res.meta.notice);
      else setNotice('The 100% complete final document is ready to review, edit, and export.');
    } catch (err) {
      // ANTI SILENT FALLBACK: backend membalas 502/504 dengan pesan jujur.
      // Kunci input dilepas (finally), jawaban 1–6 TETAP tersimpan, dan wizard
      // menampilkan tombol "Coba Generate Ulang".
      setGenerateFailed(true);
      setTab('chat');
      const base = err.message || 'Failed to assemble the final document.';
      const safe = err.status === 502 || err.status === 504
        ? `${base} Your answers 1–6 are still saved.`
        : base;
      setWizardError(safe);
      if (err.fields) {
        const first = Object.values(err.fields)[0];
        if (first) setWizardError(`${safe} ${first}`);
      }
    } finally {
      setGeneratingDone(false);
      setWizardSubmitting(false);
    }
  }, [routeSessionId, wizardSubmitting, wizardAnswers, sessionPrompt, applyChatResponse, questionnaire, docType]);

  const handleWizardChange = useCallback((questionId, answer) => {
    setWizardAnswers((prev) => ({ ...prev, [questionId]: answer }));
    setWizardError(null);
  }, []);


  /* ---------- Auto-save edit manual dari Live Editor (debounce 900ms) ---------- */
  const handleDocChange = useCallback((nextDoc) => {
    setDoc(nextDoc);
    if (nextDoc?.phase) setPhase(nextDoc.phase);
    setDocType(nextDoc?.doc_type || null);
    if (!routeSessionId) return;
    setSaveStatus('saving');
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      try {
        const res = await api.sessions.saveDocument(routeSessionId, { document: nextDoc });
        setChecklist(res.checklist || []);
        setProgress(res.progress || EMPTY_PROGRESS);
        setMissingPlaceholders(res.missing_placeholders || []);
        if (res.phase) setPhase(res.phase);
        setDoc((prev) => (prev ? { ...prev, phase: res.phase || prev.phase, doc_type: res.doc_type ?? prev.doc_type } : prev));
        setSaveStatus('saved');
      } catch (err) {
        setSaveStatus('error');
        setNotice(err.message);
      }
    }, 900);
  }, [routeSessionId]);

  const handleQuickOption = useCallback((text) => {
    send(text);
  }, [send]);

  /* ---------- Prompt awal dari halaman landing dikirim otomatis sekali ---------- */
  useEffect(() => {
    if (!routeSessionId || sessionLoading) return;
    if (messages.length > 0) return;
    if (!initialPrompt) return;
    if (startedRef.current === routeSessionId) return;
    startedRef.current = routeSessionId;
    send(initialPrompt);
  }, [routeSessionId, sessionLoading, messages.length, initialPrompt, send]);

  const handleExport = async (format) => {
    if (!doc || exporting) return;
    setExporting(format);
    setNotice(null);
    try {
      const result = await api.exportDocument(format, {
        document: doc,
        sessionId: routeSessionId,
        filename: doc.title,
      });
      setNotice(`Downloaded ${result.filename} (${Math.max(1, Math.round(result.bytes / 1024))} KB).`);
    } catch (err) {
      setNotice(err.message);
    } finally {
      setExporting(null);
    }
  };

  const toggleCollapsed = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      persistLocal(SIDEBAR_KEY, next);
      return next;
    });
  }, []);

  const handleSelectSession = useCallback((item) => {
    navigate(`/workspace/${item.id}`);
  }, [navigate]);

  const handleDeleted = useCallback((id) => {
    if (id === routeSessionId) navigate('/workspace', { replace: true });
  }, [routeSessionId, navigate]);

  const handleNewDocument = useCallback(() => {
    navigate('/workspace');
  }, [navigate]);

  const placeholderCount = useMemo(() => collectPlaceholders(doc).length, [doc]);
  const wizardRequired = Boolean(questionnaire?.required && questionnaire?.questions?.length);
  // Tahap 1: user belum memilih format (atau minta ganti format) → 3 kartu format wajib.
  const formatStage = pickingFormat || (!wizardRequired && (phase === 'choose_format' || formatChoices.length > 0));
  const wizardAnswered = useMemo(
    () => Object.values(wizardAnswers || {}).filter((entry) => {
      const value = String(entry?.value || '').trim();
      const custom = String(entry?.custom || '').trim();
      return Boolean(value || custom);
    }).length,
    [wizardAnswers],
  );
  const wizardTotal = questionnaire?.total || 6;

  const sidebar = (
    <SessionSidebar
      activeSessionId={routeSessionId || null}
      version={historyVersion}
      collapsed={collapsed}
      onToggleCollapsed={toggleCollapsed}
      mobileOpen={historyOpen}
      onCloseMobile={() => setHistoryOpen(false)}
      onSelect={handleSelectSession}
      onNew={handleNewDocument}
      onChanged={() => setHistoryVersion((value) => value + 1)}
      onDeleted={handleDeleted}
    />
  );

  const historyButton = (
    <button
      type="button"
      onClick={() => setHistoryOpen(true)}
      className="inline-flex items-center gap-1.5 rounded-pill border border-line px-2.5 py-1.5 text-[0.7rem] font-medium text-muted transition hover:border-accent hover:text-accent"
    >
      <HistoryIcon />
      History
    </button>
  );

  const noticeToast = notice && (
    <div
      role="status"
      className="fixed bottom-5 left-1/2 z-50 w-[min(92vw,32rem)] -translate-x-1/2 rounded-card border border-line bg-surface px-4 py-3 text-[0.8rem] shadow-card"
    >
      {notice}
    </div>
  );

  /* ---------- Landing: sapaan + 3 kartu contoh, langsung siap chat ---------- */
  if (!routeSessionId) {
    return (
      <div className="flex min-h-[calc(100dvh-4rem)] w-full flex-col lg:h-[calc(100dvh-4rem)] lg:min-h-0 lg:flex-row">
        {sidebar}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="flex items-center gap-2 border-b border-line bg-surface px-4 py-2 lg:hidden">
            {historyButton}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <AgentLanding
              onSubmit={(text) => startSession(text)}
              busy={creating}
              draft={landingDraft}
              onDraftChange={setLandingDraft}
              resuming={resuming}
            />
          </div>
        </div>
        {noticeToast}
      </div>
    );
  }

  const restart = () => navigate('/workspace');

  return (
    <div className="flex min-h-[calc(100dvh-4rem)] w-full flex-col lg:h-[calc(100dvh-4rem)] lg:min-h-0 lg:flex-row">
      {sidebar}

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-1.5 border-b border-line bg-surface px-3 py-2 lg:hidden">
          {historyButton}
          <div className="ml-auto flex items-center gap-1">
            {[['chat', 'Chat'], ['preview', 'Preview']].map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                aria-pressed={tab === key}
                className={`rounded-pill px-3 py-1.5 text-[0.72rem] font-medium transition ${
                  tab === key ? 'bg-primary text-primaryfg' : 'text-muted hover:text-fg'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={restart}
            disabled={wizardSubmitting}
            className="ml-1 shrink-0 text-[0.68rem] text-muted transition hover:text-accent disabled:cursor-not-allowed disabled:opacity-40 disabled:pointer-events-none"
          >
            New
          </button>
        </div>

        <div className="flex min-h-0 min-w-0 flex-1 flex-col lg:flex-row">
          <aside
            className={`w-full flex-col gap-3 overflow-hidden border-line bg-bg p-3 lg:flex lg:h-full lg:w-[27rem] lg:shrink-0 lg:border-r lg:p-4 ${
              tab === 'preview' ? 'hidden lg:flex' : 'flex'
            }`}
          >
            <div className="flex items-center justify-between gap-2 px-1">
              <Link
                to="/workspace"
                aria-disabled={wizardSubmitting}
                tabIndex={wizardSubmitting ? -1 : undefined}
                className={`shrink-0 text-[0.72rem] text-muted transition hover:text-accent ${
                  wizardSubmitting ? 'pointer-events-none opacity-40' : ''
                }`}
              >
                ← New document
              </Link>
              <span
                className="min-w-0 flex-1 truncate text-center text-[0.7rem] font-medium text-muted"
                title={title || undefined}
              >
                {title || (sessionLoading ? 'Loading document…' : '')}
              </span>
              {isSimulated && (
                <span
                  className="shrink-0 whitespace-nowrap rounded-pill border border-accent/60 bg-accent/10 px-2 py-0.5 text-[0.58rem] font-semibold uppercase tracking-[0.08em] text-accent"
                  title="AI_API_KEY is not set in backend/.env — documents are assembled by the local simulation engine, not live AI."
                >
                  Simulation Mode
                </span>
              )}
              <button
                type="button"
                onClick={restart}
                disabled={wizardSubmitting}
                className="hidden shrink-0 text-[0.72rem] text-muted transition hover:text-accent disabled:cursor-not-allowed disabled:opacity-40 disabled:pointer-events-none lg:inline"
              >
                Start over
              </button>
            </div>

            {warning && (
              <div className="flex items-start justify-between gap-3 rounded-card border border-danger/40 bg-phbg px-4 py-2.5">
                <p className="text-[0.74rem] leading-relaxed text-phfg">
                  <span className="font-semibold">Automatic system warning.</span> {warning.message}
                </p>
                <button
                  type="button"
                  onClick={() => setWarning(null)}
                  className="shrink-0 text-[0.68rem] font-semibold text-phfg underline"
                >
                  Close
                </button>
              </div>
            )}

            {wizardRequired && !pickingFormat ? (
              <QuestionnaireWizard
                key={`${routeSessionId}-${questionnaire?.doc_type || 'plan'}`}
                questions={questionnaire.questions}
                answers={wizardAnswers}
                onChange={handleWizardChange}
                onSubmit={submitWizard}
                submitting={wizardSubmitting}
                error={wizardError}
                failed={generateFailed}
                prompt={sessionPrompt}
                formatLabel={questionnaire?.format_label || ''}
                onSwitchFormat={() => setPickingFormat(true)}
              />
            ) : formatStage ? (
              <FormatChooser
                key={`format-${routeSessionId}-${pickingFormat ? 'switch' : 'first'}`}
                choices={formatChoices.length ? formatChoices : DEFAULT_FORMAT_CHOICES}
                prompt={sessionPrompt}
                onChoose={chooseFormat}
                busy={planBusy || loading}
                busyFormat={planBusyFormat}
                error={planError}
              />
            ) : (
              <>
                <ChecklistPanel checklist={checklist} progress={progress} loading={loading} />

                <div className="flex min-h-[17rem] flex-1 flex-col overflow-hidden rounded-card border border-line bg-surface shadow-card">
                  {meta?.fallback && (
                    <div className="flex items-start justify-between gap-3 border-b border-line bg-surface2 px-4 py-2.5">
                      <p className="text-[0.72rem] leading-relaxed text-muted">
                        <span className="font-semibold text-accent">Live AI failed.</span>{' '}
                        {meta.fallbackReason ? `Cause: ${meta.fallbackReason}. ` : ''}
                        A temporary draft was assembled by the local simulation engine.
                      </p>
                      <button
                        type="button"
                        onClick={() => send('', { retry: true })}
                        disabled={loading}
                        className="shrink-0 whitespace-nowrap rounded-pill border border-accent px-3 py-1.5 text-[0.7rem] font-semibold text-accent transition hover:bg-accent hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {loading ? 'Trying…' : 'Retry with AI'}
                      </button>
                    </div>
                  )}
                  <ChatPanel
                    messages={messages}
                    loading={loading}
                    onSend={(text) => send(text)}
                    meta={meta}
                    isSimulated={isSimulated}
                    restoredDraft={chatRestoreDraft}
                  />
                </div>
              </>
            )}
          </aside>

          <div
            className={`min-h-[32rem] w-full min-w-0 flex-1 flex-col lg:min-h-0 lg:flex ${
              tab === 'chat' ? 'hidden lg:flex' : 'flex'
            }`}
          >
            <PreviewPanel
              document={doc}
              phase={phase}
              docType={docType}
              quickOptions={quickOptions}
              missingPlaceholders={missingPlaceholders}
              onQuickOption={handleQuickOption}
              onChange={handleDocChange}
              onExport={handleExport}
              exporting={exporting}
              saveStatus={saveStatus}
              placeholderCount={placeholderCount}
              loading={loading || sessionLoading}
              wizardRequired={wizardRequired && !pickingFormat}
              wizardAnswered={wizardAnswered}
              wizardTotal={wizardTotal}
              formatStage={formatStage}
              planBusy={planBusy}
              formatLabel={questionnaire?.format_label || ''}
              generating={wizardSubmitting}
              generatingDone={generatingDone}
              generatingFormat={questionnaire?.doc_type || docType || null}
              generatingAnswered={wizardAnswered}
              generatingTotal={wizardTotal}
            />
          </div>
        </div>
      </div>

      {noticeToast}
    </div>
  );
}



