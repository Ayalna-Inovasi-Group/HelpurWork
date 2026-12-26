import { motion, useReducedMotion } from 'framer-motion';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { setPendingPrompt } from '../lib/promptHandoff.js';

/* ------------------------------------------------------------------ *
 * Data halaman
 * ------------------------------------------------------------------ */

const INSPIRATIONS = [
  {
    format: 'DOCX',
    label: 'Word · .docx',
    dot: '#063737',
    prompt: 'Buat proposal penawaran jasa pembuatan website',
  },
  {
    format: 'PPTX',
    label: 'PowerPoint · .pptx',
    dot: '#A25524',
    prompt: 'Buat presentasi pitch deck startup teknologi 8 slide',
  },
  {
    format: 'XLSX',
    label: 'Excel · .xlsx',
    dot: '#808000',
    prompt: 'Buat RAB pembangunan rumah dengan rumus otomatis',
  },
];

const STEPS = [
  {
    no: '01',
    title: 'Ceritakan Kebutuhanmu',
    body: 'AI memahami maksudmu dalam satu kalimat dan menanyakan format yang paling cocok: Word, PowerPoint, atau Excel.',
  },
  {
    no: '02',
    title: 'Draft Otomatis & Tanya Bagian Kurang',
    body: 'Dokumen dirancang dari nol — bukan template kaku. Data yang belum kamu berikan ditandai merah agar tidak ada angka atau nama yang dikarang.',
  },
  {
    no: '03',
    title: 'Edit Langsung & Export',
    body: 'Edit teks, font, warna, slide, hingga rumus langsung di browser, lalu unduh sebagai .docx, .pptx, atau .xlsx.',
  },
];

/* ------------------------------------------------------------------ *
 * Ikon kecil (inline SVG)
 * ------------------------------------------------------------------ */

function ArrowIcon({ className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 20 20" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 10h11M10.5 5.5 15 10l-4.5 4.5" />
    </svg>
  );
}

function SparkIcon() {
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10 3.2 11.5 6.9 15.2 8.4 11.5 9.9 10 13.6 8.5 9.9 4.8 8.4 8.5 6.9 10 3.2Z" />
      <path d="M15.4 13.4v2.4M14.2 14.6h2.4" />
    </svg>
  );
}

function PenIcon() {
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M13.4 4.6l2 2L8 14l-2.6.6.6-2.6 7.4-7.4Z" />
      <path d="M4 16.4h6" />
    </svg>
  );
}

function ClockIcon() {
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="10" cy="10" r="6.6" />
      <path d="M10 6.4V10l2.6 1.6" />
    </svg>
  );
}

function ShieldIcon() {
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10 3.2 15.4 5v4.4c0 3.2-2.1 5.5-5.4 6.8-3.3-1.3-5.4-3.6-5.4-6.8V5L10 3.2Z" />
      <path d="M7.7 9.8l1.7 1.7 3.1-3.3" />
    </svg>
  );
}

const FEATURES = [
  {
    icon: <SparkIcon />,
    title: 'Pure AI Generation',
    body: 'Tanpa template kaku. AI merancang struktur, isi, dan gaya dokumen sesuai kebutuhanmu.',
  },
  {
    icon: <PenIcon />,
    title: 'Full Inline Rich Editor',
    body: 'Rasakan mengedit seperti Word, PowerPoint, dan Excel — teks, slide, gaya, sampai rumus hidup.',
  },
  {
    icon: <ClockIcon />,
    title: 'Auto-Save & Riwayat Dokumen',
    body: 'Setiap perubahan tersimpan otomatis dan rapi di /workspace, siap dilanjutkan kapan saja.',
  },
  {
    icon: <ShieldIcon />,
    title: 'Fokus Dokumen & Guardrails',
    body: 'Hanya melayani DOCX, PPTX, dan XLSX. Permintaan di luar topik ditolak sopan dan tercatat.',
  },
];

/* ------------------------------------------------------------------ *
 * Helper animasi & judul section
 * ------------------------------------------------------------------ */

function Reveal({ children, delay = 0, className = '' }) {
  const reduced = useReducedMotion();
  if (reduced) return <div className={className}>{children}</div>;
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.15 }}
      transition={{ duration: 0.45, ease: 'easeOut', delay }}
    >
      {children}
    </motion.div>
  );
}

function SectionHead({ eyebrow, title, body }) {
  return (
    <div className="max-w-2xl">
      <p className="text-[0.62rem] font-semibold uppercase tracking-[0.24em] text-accent dark:text-blush">
        {eyebrow}
      </p>
      <h2 className="mt-2.5 text-[1.7rem] leading-tight sm:text-[2.1rem]">{title}</h2>
      {body && <p className="mt-3 text-[0.9rem] leading-relaxed text-muted">{body}</p>}
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Mockup mini 3 format (selalu tampak seperti kertas terang)
 * ------------------------------------------------------------------ */

function DocxMock() {
  return (
    <div
      className="rounded-xl bg-white p-3.5 text-[#063737] shadow-card"
      style={{ '--ph-fg': '#DC2626', '--ph-bg': '#FEE2E2' }}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="rounded-pill bg-[#063737] px-2 py-0.5 text-[0.52rem] font-bold uppercase tracking-[0.12em] text-white">
          Proposal
        </span>
        <span className="text-[0.55rem] font-semibold uppercase tracking-[0.12em] text-[#4A5D5D]">
          Halaman 1 / 4
        </span>
      </div>

      <p className="mt-3 font-display text-[0.98rem] leading-snug">
        Proposal Penawaran Jasa Pembuatan Website
      </p>
      <div className="mt-2 space-y-1.5" aria-hidden="true">
        <span className="block h-1.5 w-full rounded-full bg-[#063737]/10" />
        <span className="block h-1.5 w-[92%] rounded-full bg-[#063737]/10" />
        <span className="block h-1.5 w-[76%] rounded-full bg-[#063737]/10" />
      </div>

      <div className="mt-3 rounded-r-lg border-l-4 border-[#A25524] bg-[#F7F5F2] px-3 py-2">
        <p className="text-[0.56rem] font-bold uppercase tracking-[0.12em] text-[#A25524]">
          Ringkasan eksekutif
        </p>
        <p className="mt-1 text-[0.62rem] leading-relaxed text-[#4A5D5D]">
          Lingkup: desain, pengembangan, dan pelatihan. Klien:{' '}
          <span className="font-semibold text-[#063737]">PT Sinar Abadi</span> · Kendari, 26 Desember 2026
        </p>
      </div>

      <table className="mt-3 w-full border-collapse text-[0.58rem]">
        <thead>
          <tr>
            <th className="border border-[#E8C9CF] bg-[#063737] px-1.5 py-1 text-left font-semibold text-white">
              Tahap
            </th>
            <th className="border border-[#E8C9CF] bg-[#063737] px-1.5 py-1 text-right font-semibold text-white">
              Biaya
            </th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="border border-[#E8C9CF] px-1.5 py-1">Discovery &amp; desain</td>
            <td className="border border-[#E8C9CF] px-1.5 py-1 text-right">Rp 6.500.000</td>
          </tr>
          <tr className="bg-[#FBF9F6]">
            <td className="border border-[#E8C9CF] px-1.5 py-1">Build &amp; QA</td>
            <td className="border border-[#E8C9CF] px-1.5 py-1 text-right">Rp 9.750.000</td>
          </tr>
          <tr>
            <td className="border border-[#E8C9CF] bg-[#F7F5F2] px-1.5 py-1 font-bold">Total anggaran</td>
            <td className="border border-[#E8C9CF] bg-[#F7F5F2] px-1.5 py-1 text-right font-bold">Rp 16.250.000</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function PptxMock() {
  return (
    <div className="flex flex-col gap-2">
      <div className="relative aspect-video overflow-hidden rounded-xl bg-[#063737] p-3.5 text-[#F7F5F2] shadow-card">
        <span className="absolute -right-7 -top-9 h-24 w-24 rounded-full bg-[#E8C9CF]/20" aria-hidden="true" />
        <span className="absolute -bottom-4 -left-4 h-14 w-14 rounded-full border-4 border-[#808000]/50" aria-hidden="true" />
        <span className="absolute bottom-3 right-3 h-5 w-5 rounded-full bg-[#A25524]" aria-hidden="true" />

        <p className="text-[0.5rem] font-bold uppercase tracking-[0.22em] text-[#E8C9CF]">
          Pitch Deck · 2026
        </p>
        <p className="mt-1.5 max-w-[85%] font-display text-[0.95rem] leading-snug">
          Startup Teknologi: Masalah, Solusi, Pasar
        </p>
        <div className="mt-3 space-y-1.5">
          {['Masalah & peluang pasar', 'Solusi produk & demo', 'Model bisnis & proyeksi'].map((line) => (
            <p key={line} className="flex items-center gap-1.5 text-[0.58rem] text-[#F7F5F2]/80">
              <span className="h-1 w-1 shrink-0 rounded-full bg-[#E8C9CF]" />
              {line}
            </p>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-pill border border-line bg-surface2 px-3 py-1.5">
        <span className="inline-flex items-center gap-2 text-[0.6rem] font-semibold text-muted">
          <span className="live-dot text-ok" aria-hidden="true" />
          Transisi &amp; Animasi Slideshow Aktif
        </span>
        <span className="text-[0.56rem] font-semibold text-muted">8 slide</span>
      </div>
    </div>
  );
}

function XlsxMock() {
  const rows = [
    ['Pondasi & cor', '12 m³', '1,2 jt', '14,4 jt'],
    ['Rangka atap', '18 m²', '850 rb', '15,3 jt'],
    ['Finishing', '1 ls', '22,5 jt', '22,5 jt'],
  ];

  return (
    <div className="rounded-xl bg-white p-3 text-[#063737] shadow-card">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[0.56rem] font-bold uppercase tracking-[0.1em] text-[#4A5D5D]">
          <span className="h-2 w-2 rounded-sm bg-[#808000]" />
          RAB_Proyek.xlsx
        </span>
        <span className="rounded-pill bg-[#EDF0D6] px-2 py-0.5 text-[0.5rem] font-bold uppercase tracking-[0.08em] text-[#5C5C00]">
          Rumus aktif
        </span>
      </div>

      <table className="mt-2.5 w-full border-collapse text-[0.56rem]">
        <thead>
          <tr>
            {['Uraian', 'Vol', 'Harga', 'Total'].map((head, index) => (
              <th
                key={head}
                className={`border border-[#E8C9CF] bg-[#063737] px-1.5 py-1 font-semibold text-white ${
                  index === 0 ? 'text-left' : 'text-center'
                }`}
              >
                {head}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={row[0]} className={rowIndex % 2 ? 'bg-[#FBF9F6]' : ''}>
              {row.map((cell, cellIndex) => (
                <td
                  key={`${row[0]}-${cellIndex}`}
                  className={`border border-[#E8C9CF] whitespace-nowrap px-1.5 py-1 ${
                    cellIndex === 0 ? 'text-left' : 'text-right'
                  }`}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
          <tr>
            <td className="border border-[#E8C9CF] bg-[#F7F5F2] px-1.5 py-1 font-bold">TOTAL</td>
            <td className="border border-[#E8C9CF] bg-[#F7F5F2] px-1.5 py-1 text-center" colSpan={2}>
              <span className="font-mono text-[0.52rem] text-[#A25524]">=SUM(D2:D4)</span>
            </td>
            <td className="border border-[#E8C9CF] bg-[#F7F5F2] px-1.5 py-1 text-right font-bold">
              52,2 jt
            </td>
          </tr>
        </tbody>
      </table>

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[0.5rem] font-bold">
        <span className="rounded bg-[#EDF0D6] px-1.5 py-0.5 text-[#5C5C00]">SELESAI</span>
        <span className="rounded bg-[#F8E7DA] px-1.5 py-0.5 text-[#8A4318]">PROSES</span>
        <span className="rounded bg-[#FCE4E4] px-1.5 py-0.5 text-[#991B1B]">TERTUNDA</span>
        <span className="ml-auto font-mono text-[0.52rem] text-[#4A5D5D]">Rp 52.200.000</span>
      </div>
    </div>
  );
}

const SHOWCASE = [
  {
    key: 'docx',
    label: 'Word · .docx',
    dot: '#063737',
    status: 'Siap export',
    caption: 'Dokumen profesional dengan heading, callout box, tabel rapi, dan penanda merah untuk data yang belum ada.',
    mock: <DocxMock />,
  },
  {
    key: 'pptx',
    label: 'PowerPoint · .pptx',
    dot: '#A25524',
    status: '16:9 · 8 slide',
    caption: 'Slide elegan lengkap dengan transisi & animasi slideshow yang ikut ter-export ke .pptx.',
    mock: <PptxMock />,
  },
  {
    key: 'xlsx',
    label: 'Excel · .xlsx',
    dot: '#808000',
    status: 'Rumus hidup',
    caption: 'Tabel RAB atau laporan keuangan dengan rumus =SUM, zebra striping, dan badge status pekerjaan.',
    mock: <XlsxMock />,
  },
];

/* ------------------------------------------------------------------ *
 * Halaman Landing (publik)
 * ------------------------------------------------------------------ */

export default function Landing({ onOpenAuth }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [prompt, setPrompt] = useState('');
  const [pulsingChip, setPulsingChip] = useState(null);
  const composerRef = useRef(null);
  const textareaRef = useRef(null);

  // Textarea tumbuh mengikuti isi (maks. 280px).
  useEffect(() => {
    const element = textareaRef.current;
    if (!element) return;
    element.style.height = 'auto';
    element.style.height = `${Math.min(element.scrollHeight, 280)}px`;
  }, [prompt]);

  // Kirim prompt: simpan ke sessionStorage lalu minta login (belum masuk) atau langsung ke workspace.
  const submitPrompt = useCallback(() => {
    const value = prompt.trim();
    if (!value) {
      textareaRef.current?.focus();
      return;
    }
    setPendingPrompt(value);
    if (user) {
      navigate('/workspace');
      return;
    }
    if (onOpenAuth) onOpenAuth('login');
    else navigate('/login');
  }, [prompt, user, navigate, onOpenAuth]);

  const handleSubmit = (event) => {
    event.preventDefault();
    submitPrompt();
  };

  const handleKeyDown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submitPrompt();
    }
  };

  // Chip inspirasi mengisi kotak prompt (tetap bisa diedit sebelum dikirim).
  const applyInspiration = useCallback((text, format) => {
    setPrompt(text);
    setPulsingChip(format);
    window.setTimeout(() => setPulsingChip(null), 1100);
    requestAnimationFrame(() => {
      const element = textareaRef.current;
      if (!element) return;
      element.focus();
      element.setSelectionRange(text.length, text.length);
    });
  }, []);

  const focusComposer = useCallback(() => {
    composerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    window.setTimeout(() => textareaRef.current?.focus({ preventScroll: true }), 420);
  }, []);

  return (
    <div className="relative">
      {/* ============================== HERO ============================== */}
      <section className="relative overflow-hidden border-b border-line/70">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <div className="absolute -left-24 top-2 h-72 w-72 rounded-full bg-blush/45 dark:bg-blush/10" />
          <div className="absolute -left-12 top-12 h-72 w-72 rounded-full border border-rust/25" />
          <div className="absolute right-[-5.5rem] top-14 h-56 w-56 rounded-full border-[10px] border-rust/15 dark:border-rust/25" />
          <div className="absolute right-[17%] top-9 h-2.5 w-2.5 rounded-full bg-accent/70" />
          <div className="absolute left-[9%] top-[64%] h-3 w-3 rounded-full bg-olive/60" />
          <div className="absolute right-[7%] top-[56%] h-16 w-16 rounded-full border-4 border-olive/25 dark:border-olive/40" />
        </div>

        <div className="relative mx-auto w-full max-w-4xl px-4 pb-14 pt-12 sm:px-6 sm:pb-20 sm:pt-16">
          <span className="inline-flex items-center gap-2 rounded-pill border border-line bg-surface px-3.5 py-1.5 text-[0.6rem] font-semibold uppercase tracking-[0.18em] text-muted shadow-card">
            <span className="h-1.5 w-1.5 rounded-full bg-accent" />
            AI Document Agent • DOCX • PPTX • XLSX
          </span>

          <h1 className="mt-5 font-display text-[2.15rem] leading-[1.08] sm:text-[2.9rem] lg:text-[3.2rem]">
            Buat Dokumen, Presentasi, dan Spreadsheet{' '}
            <span className="relative inline-block text-accent dark:text-blush">
              Cukup dari Satu Kalimat.
              <svg
                className="absolute -bottom-1.5 left-0 h-2.5 w-full text-blush dark:text-blush/50"
                viewBox="0 0 200 10"
                preserveAspectRatio="none"
                fill="none"
                aria-hidden="true"
              >
                <path d="M3 7.5C45 2.8 106 1.6 197 5.2" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
              </svg>
            </span>
          </h1>

          <p className="mt-6 max-w-2xl text-[0.95rem] leading-relaxed text-muted sm:text-[1.02rem]">
            Ceritakan kebutuhanmu dalam satu kalimat. AI memeriksa guardrails lebih dulu, lalu kamu tinggal{' '}
            <strong className="font-semibold text-fg">memilih format</strong> (Word, PowerPoint, atau Excel) —
            setelah itu AI merencanakan struktur dan menanyakan{' '}
            <strong className="font-semibold text-fg">6 pertanyaan dinamis</strong>. Begitu semuanya terjawab,
            dokumen langsung tersusun <strong className="font-semibold text-fg">100% lengkap</strong> (tanpa
            kolom merah maupun bagian kosong), bisa diedit seperti Microsoft Office, dan diekspor ke{' '}
            <strong className="font-semibold text-fg">.docx</strong>,{' '}
            <strong className="font-semibold text-fg">.pptx</strong>, atau{' '}
            <strong className="font-semibold text-fg">.xlsx</strong>.
          </p>

          {/* ---------------------- Hero composer ---------------------- */}
          <form
            onSubmit={handleSubmit}
            className="mt-8 scroll-mt-24 rounded-card border border-line bg-surface p-2 shadow-card transition-[border-color,box-shadow] duration-200 focus-within:border-accent focus-within:shadow-page"
          >
            <div ref={composerRef}>
              <label htmlFor="landing-prompt" className="sr-only">
                Permintaan dokumen
              </label>
              <textarea
                ref={textareaRef}
                id="landing-prompt"
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                onKeyDown={handleKeyDown}
                rows={3}
                maxLength={4000}
                placeholder="Mau buat dokumen apa hari ini? Misal: Buat proposal pengajuan dana kegiatan, deck presentasi bisnis, atau RAB proyek..."
                className="max-h-[280px] w-full resize-none bg-transparent px-2.5 py-2.5 text-[0.98rem] leading-relaxed outline-none placeholder:text-muted/70"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-line/70 px-2 pb-1 pt-2.5 sm:px-2.5">
              <span className="text-[0.7rem] leading-snug text-muted">
                Mendukung Word (.docx), PowerPoint (.pptx), Excel (.xlsx)
              </span>
              <button
                type="submit"
                disabled={!prompt.trim()}
                className="inline-flex items-center gap-2 rounded-pill bg-primary px-4 py-2 text-[0.82rem] font-semibold text-primaryfg transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Buat Dokumen
                <ArrowIcon className="h-3.5 w-3.5" />
              </button>
            </div>
          </form>

          {/* ---------------------- Chip inspirasi ---------------------- */}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="text-[0.66rem] font-semibold uppercase tracking-[0.18em] text-muted">
              Inspirasi
            </span>
            {INSPIRATIONS.map((item) => (
              <button
                key={item.format}
                type="button"
                onClick={() => applyInspiration(item.prompt, item.format)}
                title={item.label}
                className={[
                  'inline-flex max-w-full items-center gap-2 rounded-pill border bg-surface px-3 py-1.5 text-left text-[0.74rem] font-medium text-muted transition hover:border-accent hover:text-fg',
                  pulsingChip === item.format
                    ? 'border-accent shadow-card ring-2 ring-accent/25'
                    : 'border-line',
                ].join(' ')}
              >
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: item.dot }} />
                <span className="shrink-0 text-[0.62rem] font-bold uppercase tracking-[0.12em] text-accent dark:text-blush">
                  {item.format}
                </span>
                <span className="truncate">{item.prompt}</span>
              </button>
            ))}
          </div>

          <p className="mt-3 text-[0.7rem] text-muted">
            <kbd className="rounded border border-line bg-surface2 px-1.5 py-0.5 text-[0.64rem] font-semibold text-fg">
              Enter
            </kbd>{' '}
            kirim ·{' '}
            <kbd className="rounded border border-line bg-surface2 px-1.5 py-0.5 text-[0.64rem] font-semibold text-fg">
              Shift + Enter
            </kbd>{' '}
            baris baru
          </p>
        </div>
      </section>

      {/* ======================== SHOWCASE 3 FORMAT ======================== */}
      <section className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
        <Reveal>
          <SectionHead
            eyebrow="Hasil nyata"
            title="Satu prompt, tiga format dokumen siap kirim."
            body="Pratinjau di bawah menggambarkan hasil yang kamu dapat di workspace — bisa langsung diedit seperti aplikasi Office lalu di-export tanpa aplikasi tambahan."
          />
        </Reveal>

        <div className="mt-9 grid gap-4 lg:grid-cols-3 lg:gap-5">
          {SHOWCASE.map((item, index) => (
            <Reveal key={item.key} delay={index * 0.07} className="h-full">
              <article className="flex h-full flex-col gap-3 rounded-card border border-line bg-surface p-3.5 shadow-card transition hover:-translate-y-0.5 hover:border-accent sm:p-4">
                <div className="flex items-center justify-between gap-2 px-0.5">
                  <span className="inline-flex items-center gap-2 text-[0.66rem] font-semibold uppercase tracking-[0.14em] text-muted">
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: item.dot }} />
                    {item.label}
                  </span>
                  <span className="rounded-pill border border-line bg-surface2 px-2 py-0.5 text-[0.58rem] font-semibold text-muted">
                    {item.status}
                  </span>
                </div>
                <div className="canvas-dots flex-1 overflow-hidden rounded-xl p-2.5">{item.mock}</div>
                <p className="px-0.5 text-[0.74rem] leading-relaxed text-muted">{item.caption}</p>
              </article>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ======================== CARA KERJA ======================== */}
      <section className="border-y border-line/70 bg-surface2/60">
        <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
          <Reveal>
            <SectionHead
              eyebrow="Cara kerja"
              title="Tiga langkah dari ide ke dokumen final."
              body="Kamu tetap memegang kendali — AI hanya mempercepat bagian yang melelahkan."
            />
          </Reveal>

          <div className="mt-9 grid gap-4 md:grid-cols-3 lg:gap-5">
            {STEPS.map((step, index) => (
              <Reveal key={step.no} delay={index * 0.07} className="h-full">
                <article className="relative h-full overflow-hidden rounded-card border border-line bg-surface p-5 shadow-card sm:p-6">
                  <span
                    aria-hidden="true"
                    className="absolute -right-2 -top-5 font-display text-[5.5rem] leading-none text-blush/45 dark:text-blush/10"
                  >
                    {step.no}
                  </span>
                  <p className="relative text-[0.62rem] font-semibold uppercase tracking-[0.22em] text-accent dark:text-blush">
                    Langkah {step.no}
                  </p>
                  <h3 className="relative mt-3 text-[1.1rem] leading-snug">{step.title}</h3>
                  <p className="relative mt-2 text-[0.84rem] leading-relaxed text-muted">{step.body}</p>
                </article>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ======================== KEUNGGULAN ======================== */}
      <section className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
        <Reveal>
          <SectionHead
            eyebrow="Kenapa HelpurWork"
            title="Dibuat untuk dokumen yang benar-benar jadi."
            body="Bukan sekadar generator teks — hasilnya bisa kamu edit detail sampai siap dikirim ke klien, dosen, atau atasan."
          />
        </Reveal>

        <div className="mt-9 grid gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:gap-5">
          {FEATURES.map((feature, index) => (
            <Reveal key={feature.title} delay={index * 0.06} className="h-full">
              <article className="flex h-full flex-col gap-3 rounded-card border border-line bg-surface p-5 shadow-card">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-blush/70 text-teal dark:bg-blush/15 dark:text-blush">
                  {feature.icon}
                </span>
                <h3 className="text-[1rem] leading-snug">{feature.title}</h3>
                <p className="text-[0.8rem] leading-relaxed text-muted">{feature.body}</p>
              </article>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ======================== CTA BAWAH ======================== */}
      <section className="mx-auto w-full max-w-6xl px-4 pb-16 sm:px-6 sm:pb-20">
        <Reveal>
          <div className="relative overflow-hidden rounded-card border border-line bg-teal px-6 py-9 text-[#F7F5F2] shadow-card dark:bg-surface2 sm:px-10 sm:py-11">
            <span aria-hidden="true" className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-[#E8C9CF]/15" />
            <span aria-hidden="true" className="pointer-events-none absolute -bottom-24 left-1/3 h-56 w-56 rounded-full border border-[#E8C9CF]/20" />

            <div className="relative flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
              <div className="max-w-xl">
                <p className="text-[0.62rem] font-semibold uppercase tracking-[0.24em] text-[#E8C9CF]">
                  Siap mulai?
                </p>
                <h2 className="mt-2.5 text-[1.65rem] leading-tight sm:text-[2rem]">
                  Satu kalimat, satu dokumen siap kirim.
                </h2>
                <p className="mt-3 text-[0.86rem] leading-relaxed text-[#E8C9CF]">
                  Tulis prompt pertamamu di atas — bila belum punya akun, cukup masuk atau daftar dan
                  promptmu langsung diproses otomatis.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {user ? (
                  <Link
                    to="/workspace"
                    className="inline-flex items-center gap-2 rounded-pill bg-[#E8C9CF] px-5 py-2.5 text-[0.84rem] font-semibold text-[#063737] transition hover:bg-white"
                  >
                    Buka Workspace
                    <ArrowIcon className="h-3.5 w-3.5" />
                  </Link>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={focusComposer}
                      className="inline-flex items-center gap-2 rounded-pill bg-[#E8C9CF] px-5 py-2.5 text-[0.84rem] font-semibold text-[#063737] transition hover:bg-white"
                    >
                      Tulis Prompt Sekarang
                      <ArrowIcon className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => (onOpenAuth ? onOpenAuth('register') : navigate('/register'))}
                      className="rounded-pill border border-[#E8C9CF]/50 px-5 py-2.5 text-[0.84rem] font-medium text-[#F7F5F2] transition hover:border-[#E8C9CF] hover:bg-[#E8C9CF] hover:text-[#063737]"
                    >
                      Daftar Gratis
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </Reveal>
      </section>
    </div>
  );
}



