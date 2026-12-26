import { clampText } from './text.js';
import { deriveTitleFromPrompt, validateAnswers } from './questionnaire.js';
import { questionFocusFor } from '../ai/templateSkills.js';

/**
 * Alur baru 3 tahap: Prompt awal → pilih format → 6 pertanyaan dinamis → dokumen final.
 *
 * Modul ini murni (tanpa DB/LLM). Isinya:
 *  - `FORMAT_CHOICES`           → 3 kartu pilihan format wajib (Word / PowerPoint / Excel).
 *  - `buildLocalQuestionPlan`   → 6 pertanyaan dinamis cadangan (mode simulasi / LLM gagal),
 *                                 tetap spesifik terhadap prompt & format.
 *  - `normalizePlanQuestions`   → memaksa hasil rencana AI selalu TEPAT 6 pertanyaan valid.
 *  - `validatePlanAnswers`      → semua 6 pertanyaan wajib dijawab.
 *  - `summarizePlanAnswers`     → ringkasan jawaban untuk prompt AI.
 *  - `legacyAnswersFromPlan`    → memetakan jawaban dinamis ke paket jawaban generator
 *                                 deterministik (jaminan dokumen 100% lengkap).
 */

export const PLAN_TOTAL = 6;

/** Tiga kartu pilihan format wajib (dipakai UI + balasan fase `choose_format`). */
export const FORMAT_CHOICES = [
  {
    value: 'docx',
    label: 'Word (.docx)',
    title: 'Word',
    extension: '.docx',
    accent: '#063737',
    description: 'Proposal, surat resmi, kontrak/MoU, berita acara, laporan naratif, SOP',
    highlights: ['Kop surat & garis ganda', 'Blok tanda tangan + stempel', 'Tabel anggaran & terbilang'],
  },
  {
    value: 'pptx',
    label: 'PowerPoint (.pptx)',
    title: 'PowerPoint',
    extension: '.pptx',
    accent: '#A25524',
    description: 'Presentasi bisnis, pitch deck, modul pelatihan, laporan eksekutif, infografis slide',
    highlights: ['Layout cover → KPI → cards → closing', 'Transisi & animasi slideshow', 'Angka besar + tabel ringkas'],
  },
  {
    value: 'xlsx',
    label: 'Excel (.xlsx)',
    title: 'Excel',
    extension: '.xlsx',
    accent: '#808000',
    description: 'RAB, laporan keuangan, tracker proyek, jadwal, inventaris, rekap data',
    highlights: ['Banner judul + header kolom', 'Rumus hidup SUM/AVERAGE/IF', 'Badge status & blok pengesahan'],
  },
];

/** Label format untuk pesan balasan. */
export const FORMAT_LABEL = {
  docx: 'Word (.docx)',
  pptx: 'PowerPoint (.pptx)',
  xlsx: 'Excel (.xlsx)',
};

/* ------------------------------------------------------------------ *
 * Helper kecil
 * ------------------------------------------------------------------ */

const clean = (value, max = 240) => clampText(String(value ?? '').replace(/\s+/g, ' ').trim(), max);
const cleanMultiline = (value, max = 1200) => clampText(String(value ?? '').replace(/\r\n/g, '\n').trim(), max);

const INPUT_TYPES = ['choice', 'text', 'textarea', 'date', 'number'];

function optionList(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    const label = clean(typeof item === 'string' ? item : item?.label, 120);
    if (!label) continue;
    const value = clean(typeof item === 'string' ? label : (item?.value ?? item?.label), 80)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || `opsi-${out.length + 1}`;
    if (seen.has(value)) continue;
    seen.add(value);
    const description = clean(item?.description ?? item?.hint ?? '', 200);
    out.push({ value, label, ...(description ? { description } : {}) });
    if (out.length >= 5) break;
  }
  return out;
}

function slugId(raw, index) {
  const id = clean(raw, 40).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return id || `q${index + 1}`;
}

/**
 * Normalisasi satu pertanyaan dinamis hasil AI (atau lokal) agar aman dirender
 * frontend: `id`, `number`, `slot`, `title`, `question`, `hint`, `inputType`,
 * `options[]`, `allowCustom`, `customRequired`, `customLabel`, `customPlaceholder`.
 */
export function normalizePlanQuestion(raw, index = 0, docType = 'docx') {
  const src = raw && typeof raw === 'object' ? raw : {};
  const options = optionList(src.options ?? src.choices);
  const declared = String(src.inputType || '').toLowerCase();
  const inputType = INPUT_TYPES.includes(declared) ? declared : (options.length ? 'choice' : 'textarea');
  const allowCustom = src.allowCustom === undefined ? true : Boolean(src.allowCustom);
  const customRequired = src.customRequired === undefined
    ? inputType !== 'choice'
    : Boolean(src.customRequired);
  const focus = questionFocusFor(docType);
  return {
    id: slugId(src.id, index),
    number: index + 1,
    slot: clean(src.slot, 30).toLowerCase().replace(/[^a-z_]/g, '') || `slot_${index + 1}`,
    title: clean(src.title, 80) || `Pertanyaan ${index + 1}`,
    question: clean(src.question, 200) || focus?.[index] || `Detail ${index + 1} untuk dokumen Anda`,
    hint: clean(src.hint, 240),
    inputType,
    options: inputType === 'choice' ? options : [],
    allowCustom: inputType === 'choice' ? allowCustom : false,
    customRequired,
    customLabel: clean(src.customLabel, 100) || 'Jawaban Anda',
    customPlaceholder: clean(src.customPlaceholder, 200),
    maxLength: Math.min(4000, Math.max(60, Number(src.maxLength) || 400)),
    required: true,
  };
}

/** Paksa hasil rencana AI menjadi TEPAT 6 pertanyaan valid dengan id unik. */
export function normalizePlanQuestions(raw, docType = 'docx') {
  const list = Array.isArray(raw) ? raw.slice(0, PLAN_TOTAL) : [];
  const used = new Set();
  return list.map((item, index) => {
    const question = normalizePlanQuestion(item, index, docType);
    let id = question.id;
    let suffix = 2;
    while (used.has(id)) {
      id = `${question.id}-${suffix}`;
      suffix += 1;
    }
    used.add(id);
    return { ...question, id, number: index + 1 };
  });
}

/* ------------------------------------------------------------------ *
 * Pertanyaan dinamis LOKAL (fallback saat AI live tidak tersedia)
 * ------------------------------------------------------------------ */

const DOCX_TITLE_OPTIONS = [
  { value: 'auto', label: 'Sesuaikan otomatis dari permintaan awal saya' },
  { value: 'surat', label: 'Surat resmi — undangan, permohonan, pemberitahuan, pengantar' },
  { value: 'proposal', label: 'Proposal — kegiatan, kerja sama, pengajuan dana' },
  { value: 'laporan', label: 'Laporan / LPJ / notulen rapat' },
  { value: 'legal', label: 'Kontrak, MoU, berita acara, surat pernyataan, SK' },
];

const PPTX_TITLE_OPTIONS = [
  { value: 'auto', label: 'Sesuaikan otomatis dari permintaan awal saya' },
  { value: 'pitch', label: 'Pitch deck / proposal investasi' },
  { value: 'company', label: 'Company profile / profil perusahaan' },
  { value: 'laporan', label: 'Laporan eksekutif / paparan kinerja' },
  { value: 'pelatihan', label: 'Modul pelatihan / onboarding' },
];

const XLSX_TITLE_OPTIONS = [
  { value: 'auto', label: 'Sesuaikan otomatis dari permintaan awal saya' },
  { value: 'rab', label: 'RAB / anggaran proyek' },
  { value: 'keuangan', label: 'Laporan keuangan — kas, laba rugi, neraca, pajak' },
  { value: 'tracker', label: 'Tracker proyek / jadwal / timesheet' },
  { value: 'inventaris', label: 'Inventaris, stok, atau aset' },
];

const SENDER_KIND_OPTIONS = [
  { value: 'perusahaan', label: 'Perusahaan / PT / CV' },
  { value: 'instansi', label: 'Instansi pemerintah / dinas / sekolah' },
  { value: 'organisasi', label: 'Organisasi / panitia / komunitas' },
  { value: 'pribadi', label: 'Pribadi / perorangan' },
];

const RECIPIENT_KIND_OPTIONS = [
  { value: 'klien', label: 'Klien / mitra bisnis / sponsor' },
  { value: 'internal', label: 'Pimpinan internal / direksi' },
  { value: 'pemerintah', label: 'Instansi pemerintah / lembaga publik' },
  { value: 'umum', label: 'Umum / peserta acara / investor' },
];

const STYLE_OPTIONS = [
  { value: 'formal', label: 'Resmi & formal nasional', description: 'Baku, berkop, penomoran I./A./1.' },
  { value: 'modern', label: 'Modern & profesional', description: 'Korporat bersih, mudah dipindai.' },
  { value: 'ringkas_eksekutif', label: 'Ringkas & eksekutif', description: 'To-the-point, 1–2 halaman.' },
  { value: 'kreatif', label: 'Kreatif & persuasif', description: 'Cocok untuk pitching dan sponsor.' },
];

const SIGNER_OPTIONS = [
  { value: '1', label: '1 pihak — pemimpin/pengirim saja' },
  { value: '2', label: '2 pihak — pembuat dan menyetujui' },
  { value: '3', label: '3 pihak — pemohon, ketua, dan menyetujui pemimpin' },
  { value: 'none', label: 'Tanpa blok tanda tangan (pernyataan elektronik)' },
];

/** 6 pertanyaan dinamis Word — spesifik terhadap prompt user. */
function docxQuestionPlan(prompt) {
  const topic = clean(deriveTitleFromPrompt(prompt, ''), 120);
  return [
    {
      slot: 'title',
      title: 'Judul & Jenis Dokumen',
      question: topic
        ? `Dokumen Word seperti apa yang ingin dibuat untuk "${topic}"?`
        : 'Dokumen Word apa yang ingin dibuat dan bagaimana judul/perihalnya?',
      hint: 'Pilihan cepat menentukan struktur naskah (surat 1 halaman, proposal beberapa bab, atau dokumen legal).',
      inputType: 'choice',
      options: DOCX_TITLE_OPTIONS,
      allowCustom: true,
      customRequired: false,
      customLabel: 'Judul/perihal khusus (opsional)',
      customPlaceholder: 'cth. Proposal Kerja Sama Pelatihan Literasi Digital 2026',
      maxLength: 200,
    },
    {
      slot: 'sender',
      title: 'Identitas Pengirim / Kop Surat',
      question: 'Siapa pengirim dokumen ini? Lengkapi nama instansi, alamat kop, dan kontak.',
      hint: 'Dipakai untuk kop surat (nama 13pt bold + alamat + telepon/email) dan garis ganda di bawahnya.',
      inputType: 'choice',
      options: SENDER_KIND_OPTIONS,
      allowCustom: true,
      customRequired: true,
      customLabel: 'Nama instansi — alamat — telepon/email',
      customPlaceholder: 'PT Nusantara Karya Mandiri\nJl. Ahmad Yani No. 12, Kendari 93111\nTelp. (0401) 123456 · info@nusantara.id',
      maxLength: 400,
    },
    {
      slot: 'recipient',
      title: 'Tujuan, Kota & Tanggal',
      question: 'Kepada siapa dokumen ditujukan, dan di kota mana/tanggal berapa diterbitkan?',
      hint: 'Dipakai pada blok "Kepada Yth." serta metadata kanan atas "Kota, DD Bulan YYYY".',
      inputType: 'choice',
      options: RECIPIENT_KIND_OPTIONS,
      allowCustom: true,
      customRequired: false,
      customLabel: 'Detail penerima, kota, tanggal, nomor surat (opsional)',
      customPlaceholder: 'Direktur PT Sinar Abadi · di Kendari · 26 Desember 2026 · Nomor 012/PROP/NKM/XII/2026',
      maxLength: 300,
    },
    {
      slot: 'content',
      title: 'Poin Inti & Nominal',
      question: 'Apa poin inti, ruang lingkup, atau nominal anggaran yang wajib masuk ke dokumen?',
      hint: 'Tulis satu poin per baris. Contoh: "Konsumsi 50 porsi x Rp 35.000".',
      inputType: 'choice',
      options: [
        { value: 'estimasi', label: 'Gunakan estimasi angka realistis + tabel anggaran lengkap', description: 'AI menyusun tabel RAB, total, dan terbilang otomatis.' },
        { value: 'isi', label: 'Saya isi rincian sendiri', description: 'Tulis poin/nominal pada kolom di bawah.' },
        { value: 'narasi', label: 'Tanpa angka — susun narasi lengkap', description: 'Naskah kualitatif dengan indikator terukur.' },
      ],
      allowCustom: true,
      customRequired: false,
      customLabel: 'Rincian poin / jadwal / nominal (opsional)',
      customPlaceholder: 'Konsumsi peserta 50 porsi x Rp 35.000\nHonor narasumber 2 orang x Rp 750.000\nSewa venue Rp 2.500.000',
      maxLength: 2000,
    },
    {
      slot: 'style',
      title: 'Gaya Bahasa & Panjang Naskah',
      question: 'Gaya bahasa dan panjang halaman seperti apa yang Anda inginkan?',
      hint: 'Menentukan diksi, kepadatan bab, dan aksen warna dokumen.',
      inputType: 'choice',
      options: STYLE_OPTIONS,
      allowCustom: true,
      customRequired: false,
      customLabel: 'Catatan gaya/panjang tambahan (opsional)',
      customPlaceholder: 'cth. ringkas 1 halaman, nada hangat, tambahkan tabel jadwal',
      maxLength: 240,
    },
    {
      slot: 'signer',
      title: 'Penanda Tangan & Stempel',
      question: 'Siapa yang menandatangani dokumen ini? Tulis nama, jabatan, dan NIP/NIK.',
      hint: 'Blok tanda tangan terkunci di akhir dokumen: nama bergaris bawah, jabatan, NIP/NIK, dan ruang stempel pada kolom pemimpin.',
      inputType: 'choice',
      options: SIGNER_OPTIONS,
      allowCustom: true,
      customRequired: true,
      customLabel: 'Nama lengkap, jabatan, NIP/NIK (satu pihak per baris)',
      customPlaceholder: 'Andi Saputra, S.E. — Sekretaris Panitia — 19900101 202001 1 001\nDr. Budi Hartono, M.M. — Direktur Utama — 19750512 200501 1 002',
      maxLength: 500,
    },
  ];
}

/** 6 pertanyaan dinamis PowerPoint — fokus presentasi. */
function pptxQuestionPlan(prompt) {
  const topic = clean(deriveTitleFromPrompt(prompt, ''), 120);
  return [
    {
      slot: 'title',
      title: 'Judul Deck & Pesan Utama',
      question: topic
        ? `Deck "${topic}" mau menonjolkan pesan utama apa di slide pembuka?`
        : 'Apa judul deck presentasi dan pesan utama yang ingin disampaikan?',
      hint: 'Slide cover memuat eyebrow uppercase, judul besar 2 baris, dan satu kalimat pesan utama.',
      inputType: 'choice',
      options: PPTX_TITLE_OPTIONS,
      allowCustom: true,
      customRequired: false,
      customLabel: 'Judul deck & pesan utama (opsional)',
      customPlaceholder: 'cth. KopiKini — Jaringan mesin kopi pintar otomatis berbasis IoT',
      maxLength: 240,
    },
    {
      slot: 'audience',
      title: 'Pembicara & Audiens',
      question: 'Siapa pembicara/instansi yang presentasi dan siapa audiens targetnya?',
      hint: 'Dipakai pada slide profil, footer kontak, dan pemilihan istilah yang pas untuk audiens.',
      inputType: 'choice',
      options: [
        { value: 'investor', label: 'Investor / pendana / komite investasi' },
        { value: 'klien', label: 'Klien / calon mitra bisnis' },
        { value: 'internal', label: 'Internal — direksi, manajemen, karyawan' },
        { value: 'publik', label: 'Publik / peserta pelatihan / forum umum' },
      ],
      allowCustom: true,
      customRequired: true,
      customLabel: 'Nama pembicara/instansi + audiens target',
      customPlaceholder: 'PT Nusantara Karya Mandiri · Direktur Utama · audiens: Komite Investasi',
      maxLength: 300,
    },
    {
      slot: 'length',
      title: 'Jumlah & Alur Slide',
      question: 'Seberapa panjang deck dan bagaimana alur slide yang Anda inginkan?',
      hint: 'Standar 8 slide: cover → ikhtisar KPI → 3–4 slide tematik → rencana aksi → closing.',
      inputType: 'choice',
      options: [
        { value: 'ringkas', label: 'Ringkas — 5–7 slide', description: 'Cover, 3–4 slide inti, closing.' },
        { value: 'standar', label: 'Standar — 8–10 slide', description: 'Cover, KPI, tematik, tabel, rencana aksi, closing.' },
        { value: 'komprehensif', label: 'Lengkap — 12 slide atau lebih', description: 'Menambahkan analisis, risiko, dan peta jalan.' },
      ],
      allowCustom: false,
      customRequired: false,
    },
    {
      slot: 'data',
      title: 'Data, KPI & Angka Kunci',
      question: 'Angka/KPI apa yang wajib ditonjolkan sebagai hero di slide?',
      hint: 'Contoh: "Realisasi 91,4% dari pagu", "ROAS 4,8x", "18,4 Jt jangkauan".',
      inputType: 'choice',
      options: [
        { value: 'estimasi', label: 'Gunakan KPI & angka realistis hasil estimasi AI', description: 'AI menyusun angka konsisten dengan konteks presentasi.' },
        { value: 'isi', label: 'Saya isi angka kunci sendiri', description: 'Tulis KPI pada kolom di bawah.' },
        { value: 'narasi', label: 'Tanpa angka — fokus narasi & pencapaian kualitatif' },
      ],
      allowCustom: true,
      customRequired: false,
      customLabel: 'KPI / angka kunci (opsional)',
      customPlaceholder: 'Realisasi anggaran 91,4% dari pagu Rp 1,84 T\nRealisasi fisik 88,7%\nPendapatan asli daerah 104,2% target',
      maxLength: 1200,
    },
    {
      slot: 'style',
      title: 'Gaya Visual & Nuansa Warna',
      question: 'Nuansa visual slide seperti apa yang paling cocok untuk audiens Anda?',
      hint: 'Palet dari skill template: satu tinta gelap + satu aksen tajam + kertas lembut.',
      inputType: 'choice',
      options: [
        { value: 'teal', label: 'Teal tenang & korporat', description: 'Latar kertas #F7F5F2, judul #063737, aksen #A25524.' },
        { value: 'rust', label: 'Rust hangat & ekspresif', description: 'Aksen #A25524 dominan untuk pitching kreatif.' },
        { value: 'olive', label: 'Olive bersahaja & institusional', description: 'Aksen #808000 untuk paparan pemerintah/lembaga.' },
        { value: 'emerald', label: 'Emerald mewah & premium', description: 'Kombinasi #063737 + #0F766E untuk brand korporat.' },
      ],
      allowCustom: true,
      customRequired: false,
      customLabel: 'Catatan gaya visual tambahan (opsional)',
      customPlaceholder: 'cth. minimalis, banyak ruang kosong, kartu membulat',
      maxLength: 200,
    },
    {
      slot: 'closing',
      title: 'Transisi, Animasi & Penutup',
      question: 'Efek perpindahan slide seperti apa, dan apa isi halaman penutup/kontak?',
      hint: 'Transisi & animasi dipetakan ke <p:transition> dan berjalan di Slide Show maupun PptxLiveEditor.',
      inputType: 'choice',
      options: [
        { value: 'campuran', label: 'Rekomendasi AI — fade untuk cover/closing, slide-left untuk isi, zoom untuk KPI', description: 'Animasi bertahap pop/slide-in/rise-up.' },
        { value: 'fade', label: 'Semua fade halus', description: 'Paling tenang dan formal.' },
        { value: 'slide-left', label: 'Geser kiri (push) berurutan', description: 'Terasa dinamis mengikuti alur cerita.' },
        { value: 'zoom', label: 'Zoom pada tiap slide', description: 'Enerjik untuk pitch deck.' },
      ],
      allowCustom: true,
      customRequired: false,
      customLabel: 'Halaman penutup: kontak / ajakan / narahubung (opsional)',
      customPlaceholder: 'cth. founders@kopikini.id • Jakarta Selatan • sesi tanya jawab',
      maxLength: 300,
    },
  ];
}

/** 6 pertanyaan dinamis Excel — fokus spreadsheet kerja. */
function xlsxQuestionPlan(prompt) {
  const topic = clean(deriveTitleFromPrompt(prompt, ''), 120);
  return [
    {
      slot: 'title',
      title: 'Judul Laporan & Periode',
      question: topic
        ? `Spreadsheet "${topic}" mau diberi judul dan periode apa?`
        : 'Spreadsheet apa yang ingin dibuat — judul dan periode waktunya?',
      hint: 'Baris 1 banner judul, baris 2 subjudul/periode pada semua sheet.',
      inputType: 'choice',
      options: XLSX_TITLE_OPTIONS,
      allowCustom: true,
      customRequired: false,
      customLabel: 'Judul & periode khusus (opsional)',
      customPlaceholder: 'cth. Rencana Anggaran Biaya (RAB) Renovasi Gudang — Triwulan IV 2026',
      maxLength: 240,
    },
    {
      slot: 'owner',
      title: 'Instansi / Unit Pemilik Data',
      question: 'Instansi, unit, atau proyek mana yang memiliki data ini?',
      hint: 'Muncul di subjudul banner dan blok "Dibuat Oleh".',
      inputType: 'choice',
      options: SENDER_KIND_OPTIONS,
      allowCustom: true,
      customRequired: true,
      customLabel: 'Nama instansi/unit/proyek + lokasi',
      customPlaceholder: 'PT Nusantara Karya Mandiri · Divisi Operasional · Kendari',
      maxLength: 300,
    },
    {
      slot: 'columns',
      title: 'Komponen / Kolom Data',
      question: 'Komponen, kategori, atau kolom utama apa yang wajib ada di sheet?',
      hint: 'Contoh: "Uraian, Volume, Satuan, Harga Satuan, Jumlah, Status".',
      inputType: 'choice',
      options: [
        { value: 'standar', label: 'Pakai komponen standar sesuai jenis laporan', description: 'AI menyusun kolom, uraian, dan baris data lengkap.' },
        { value: 'isi', label: 'Saya tentukan komponen sendiri', description: 'Tulis daftar komponen pada kolom di bawah.' },
      ],
      allowCustom: true,
      customRequired: false,
      customLabel: 'Daftar kategori/kolom/komponen (opsional)',
      customPlaceholder: 'Uraian pekerjaan\nVolume\nSatuan\nHarga satuan\nJumlah\nStatus',
      maxLength: 1200,
    },
    {
      slot: 'scale',
      title: 'Skala Data, Mata Uang & Rumus',
      question: 'Bagaimana skala data dan perhitungannya: estimasi otomatis atau angka Anda sendiri?',
      hint: 'Semua total memakai rumus hidup (=SUM, =AVERAGE, =COUNT, =IF) dan format Rupiah "Rp "#,##0.',
      inputType: 'choice',
      options: [
        { value: 'estimasi', label: 'Estimasi angka realistis otomatis + rumus lengkap', description: 'AI mengisi data, total, KPI, dan terbilang.' },
        { value: 'isi', label: 'Saya isi angka sendiri', description: 'Tulis angka/komponen bernilai pada kolom di bawah.' },
        { value: 'formula', label: 'Kosongkan angka — siapkan struktur & rumus saja', description: 'Rumus tetap hidup, angka dasar diisi 0.' },
      ],
      allowCustom: true,
      customRequired: false,
      customLabel: 'Skala data / catatan mata uang (opsional)',
      customPlaceholder: 'cth. nilai dalam Rupiah, tanpa PPN, skala puluhan juta',
      maxLength: 600,
    },
    {
      slot: 'sheets',
      title: 'Jumlah Sheet & Ringkasan KPI',
      question: 'Berapa sheet yang dibutuhkan dan apakah perlu ringkasan KPI di sheet pertama?',
      hint: 'Ringkasan selalu memuat KPI: banyak item, rata-rata, total, plus "Terbilang".',
      inputType: 'choice',
      options: [
        { value: 'ringkas', label: 'Ringkas — 1 sheet fokus', description: 'Semua data + total + KPI dalam satu sheet.' },
        { value: 'standar', label: 'Standar — 2–3 sheet + ringkasan KPI', description: 'Ringkasan, data utama, dan jadwal/realisasi.' },
        { value: 'komprehensif', label: 'Komprehensif — 4 sheet atau lebih', description: 'Ringkasan, data, jadwal, realisasi, dan rekap status.' },
      ],
      allowCustom: false,
      customRequired: false,
    },
    {
      slot: 'approval',
      title: 'Status, Badge & Blok Pengesahan',
      question: 'Apakah perlu kolom status berwarna dan blok pengesahan/penanggung jawab?',
      hint: 'Nilai status baku: SELESAI/LUNAS (hijau), PROSES/PENDING (kuning), BELUM/OVERDUE (merah).',
      inputType: 'choice',
      options: [
        { value: '2', label: 'Ya — kolom status + "Disetujui Oleh" & "Dibuat Oleh"' },
        { value: '1', label: 'Ya — kolom status + satu penanggung jawab saja' },
        { value: 'none', label: 'Tanpa blok pengesahan (data murni)' },
      ],
      allowCustom: true,
      customRequired: false,
      customLabel: 'Nama, jabatan, NIP/NIK penanggung jawab (opsional)',
      customPlaceholder: 'Disetujui: Dr. Budi Hartono, M.M. — Direktur Utama\nDibuat: Rina Lestari — Staf Keuangan',
      maxLength: 400,
    },
  ];
}

/** 6 pertanyaan dinamis LOKAL sesuai format terpilih. */
export function buildLocalQuestionPlan({ docType = 'docx', prompt = '' } = {}) {
  const type = ['docx', 'pptx', 'xlsx'].includes(docType) ? docType : 'docx';
  const raw = type === 'pptx'
    ? pptxQuestionPlan(prompt)
    : type === 'xlsx'
      ? xlsxQuestionPlan(prompt)
      : docxQuestionPlan(prompt);
  return normalizePlanQuestions(raw, type);
}

/* ------------------------------------------------------------------ *
 * Validasi jawaban 6/6
 * ------------------------------------------------------------------ */

/** Bentuk jawaban baku: `{ value: opsi terpilih, custom: isian bebas }`. */
export function normalizeAnswer(raw) {
  if (raw == null) return { value: '', custom: '' };
  if (typeof raw === 'string') return { value: '', custom: clampText(raw, 4000) };
  const value = clean(raw.value ?? raw.option ?? '', 120);
  const custom = cleanMultiline(raw.custom ?? raw.note ?? raw.text ?? '', 4000);
  return { value, custom };
}

/** Apakah satu pertanyaan sudah terjawab lengkap? */
export function isAnswerFilled(question, rawAnswer) {
  if (!question) return false;
  const answer = normalizeAnswer(rawAnswer);
  const options = question.options || [];
  if (question.inputType === 'choice' && options.length) {
    const hit = options.some((option) => option.value === answer.value);
    if (!hit) return false;
    if (question.customRequired && !answer.custom) return false;
    return true;
  }
  return Boolean(answer.custom);
}

/** Semua 6 pertanyaan wajib dijawab — tanpa skip. */
export function validatePlanAnswers(questions, rawAnswers) {
  const list = Array.isArray(questions) ? questions : [];
  const source = rawAnswers && typeof rawAnswers === 'object' ? rawAnswers : {};
  const errors = {};
  const answers = {};
  let filled = 0;
  for (const question of list) {
    const answer = normalizeAnswer(source[question.id]);
    answers[question.id] = answer;
    if (isAnswerFilled(question, answer)) filled += 1;
    else errors[question.id] = 'Pertanyaan ini wajib dijawab.';
  }
  return {
    ok: list.length === PLAN_TOTAL && filled === list.length,
    errors,
    answers,
    filled,
  };
}

/* ------------------------------------------------------------------ *
 * Ringkasan jawaban untuk prompt AI
 * ------------------------------------------------------------------ */

function slotEntry(questions, answers, slot) {
  const list = Array.isArray(questions) ? questions : [];
  const question = list.find((item) => item.slot === slot) || null;
  if (!question) return { question: null, answer: { value: '', custom: '' }, option: null, text: '', value: '', custom: '' };
  const answer = normalizeAnswer(answers?.[question.id]);
  const option = (question.options || []).find((item) => item.value === answer.value) || null;
  const parts = [];
  if (option && option.value !== 'auto' && option.value !== 'standar') parts.push(option.label);
  if (answer.custom) parts.push(answer.custom);
  return { question, answer, option, text: parts.join(' — '), value: answer.value, custom: answer.custom };
}

/** Ringkasan jawaban 6/6 untuk prompt AI (blok "PAKET JAWABAN DINAMIS"). */
export function summarizePlanAnswers({ docType = 'docx', prompt = '', questions = [], answers = {} } = {}) {
  const type = ['docx', 'pptx', 'xlsx'].includes(docType) ? docType : 'docx';
  const lines = [
    `PAKET JAWABAN WAJIB (${PLAN_TOTAL}/${PLAN_TOTAL}) — FORMAT ${FORMAT_LABEL[type]} — SEMUA DATA WAJIB DIPAKAI:`,
  ];
  questions.forEach((question) => {
    const entry = slotEntry(questions, answers, question.slot);
    lines.push(`${question.number}. ${question.title}: ${entry.text || '(tidak diisi)'}`);
  });
  if (prompt) lines.push(`Permintaan awal user: ${prompt}`);
  return lines.join('\n');
}

/* ------------------------------------------------------------------ *
 * Pemetaan jawaban dinamis → paket jawaban generator deterministik
 * ------------------------------------------------------------------ */

const MONTHS_ID = [
  'januari', 'februari', 'maret', 'april', 'mei', 'juni',
  'juli', 'agustus', 'september', 'oktober', 'november', 'desember',
];

const CITY_STOP = /\b(?:tanggal|tgl|nomor|no\.?|perihal|hal|audiens|telp|email|nip|nik|oleh)\b/i;

/** Ambil tanggal Indonesia ("26 Desember 2026") atau ISO dari teks bebas. */
export function parseDateFromText(text) {
  const value = String(text || '');
  const iso = value.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (iso) return iso[0];
  const full = value.match(/(\d{1,2})\s+(Januari|Februari|Maret|April|Mei|Juni|Juli|Agustus|September|Oktober|November|Desember)\s+(\d{4})/i);
  if (!full) return null;
  const month = MONTHS_ID.indexOf(full[2].toLowerCase()) + 1;
  if (!month) return null;
  const day = String(Number(full[1])).padStart(2, '0');
  return `${full[3]}-${String(month).padStart(2, '0')}-${day}`;
}

function parseCity(text) {
  const value = String(text || '');
  const afterDate = value.match(/([A-Z][\p{L}'’\-]+(?:\s+[A-Z][\p{L}'’\-]+){0,2})\s*,\s*\d{1,2}\s+[A-Za-z]+\s+\d{4}/u);
  if (afterDate && !CITY_STOP.test(afterDate[1])) return clean(afterDate[1], 40);
  const afterDi = value.match(/\bdi\s+([A-Z][\p{L}'’\-]+(?:\s+[A-Z][\p{L}'’\-]+){0,2})/u);
  if (afterDi && !CITY_STOP.test(afterDi[1])) return clean(afterDi[1], 40);
  const bare = value.match(/\b(Kendari|Makassar|Jakarta|Bandung|Surabaya|Medan|Semarang|Yogyakarta|Denpasar|Manado|Ambon|Jayapura|Balikpapan|Banjarmasin|Palembang|Palu|Pontianak|Mataram|Kupang|Sorong|Ternate|Samarinda|Pekanbaru|Jambi|Bengkulu|Serang|Bogor|Depok|Bekasi|Malang|Surakarta)\b/i);
  return bare ? clean(bare[1], 40) : null;
}

function parseNomor(text) {
  const value = String(text || '');
  const labelled = value.match(/(?:nomor|no\.?)\s*[:.]?\s*([0-9]{1,4}\s?\/\s?[A-Za-z0-9.\-]+(?:\s?\/\s?[A-Za-z0-9.\-]+)*)/i);
  if (labelled) return labelled[1].replace(/\s+/g, '').toUpperCase();
  const bare = value.match(/\b(\d{1,4}\/[A-Za-z0-9.\-]+(?:\/[A-Za-z0-9.\-]+)+)\b/);
  return bare ? bare[1].toUpperCase() : '';
}

/** "PT X — Jl. Y — Telp Z" / multi-baris → `{ nama, alamat, kontak }`. */
export function parseIdentity(text) {
  const raw = String(text || '').replace(/\r/g, '\n').trim();
  if (!raw) return { nama: '', alamat: '', kontak: '' };
  let parts = raw.split(/\n+/).map((item) => item.trim()).filter(Boolean);
  if (parts.length === 1) {
    parts = raw.split(/\s*(?:\||;|·|—|–|\s-\s)\s*/).map((item) => item.trim()).filter(Boolean);
  }
  if (parts.length === 1) {
    parts = raw.split(/,\s*(?=(?:Jl\.|Jalan|Telp|Telepon|Email|Website|www|@|Divisi|Kec\.|Kel\.))/i)
      .map((item) => item.trim()).filter(Boolean);
  }
  const [nama = '', second = '', ...rest] = parts;
  const kontak = rest.join(' · ') || (/telp|telepon|email|@|www/i.test(second) ? secondaryContact(second) : '');
  return {
    nama: clean(nama.replace(/^([A-Za-z]+\s*:\s*)/, ''), 120),
    alamat: clean(/telp|telepon|email|@|www/i.test(second) ? '' : second, 200),
    kontak: clean(kontak, 160),
  };
}

function secondaryContact(value) {
  return /telp|telepon|email|@|www/i.test(value) ? value : '';
}

/** Satu pihak per baris: "Nama — Jabatan — NIP/NIK" (pemisah `|`, `;`, `—`, ` - `). */
export function parseSignerLines(text) {
  const lines = String(text || '').split(/\n+/).map((line) => line.trim()).filter(Boolean);
  const signers = [];
  for (const line of lines) {
    const cleaned = line
      .replace(/^(disetujui(?:\s+oleh)?|dibuat(?:\s+oleh)?|mengetahui|menyetujui|pemohon|ketua|hormat kami)\s*[:—-]\s*/i, '')
      .trim();
    const parts = cleaned.split(/\s*(?:\||;|—|–|\s-\s)\s*/).map((item) => item.trim()).filter(Boolean);
    if (!parts.length) continue;
    let nip = '';
    const rest = [];
    parts.forEach((part) => {
      if (/^\d[\d\s.]{5,}$/.test(part)) nip = clean(part, 60);
      else rest.push(part);
    });
    const unique = rest.filter((item, index) => rest.indexOf(item) === index && item);
    signers.push({
      nama: clean(unique[0] || '', 100),
      jabatan: clean(unique[1] || '', 100),
      nip,
    });
  }
  return signers;
}

/* ------------------------------------------------------------------ *
 * Paket jawaban default (jaminan validasi 10/10 untuk generator lokal)
 * ------------------------------------------------------------------ */

const GAYA_VALUES = ['formal', 'modern', 'ringkas_eksekutif', 'kreatif'];
const PANJANG_VALUES = ['ringkas', 'standar', 'komprehensif'];
const DATA_VALUES = ['isi', 'narasi', 'estimasi'];
const SENDER_VALUES = ['perusahaan', 'instansi', 'organisasi', 'pribadi'];
const RECIPIENT_VALUES = ['klien', 'internal', 'pemerintah', 'umum'];
const JENIS_VALUES = ['proposal', 'surat', 'laporan', 'presentasi', 'legal', 'lainnya'];

const RECIPIENT_FALLBACK = {
  klien: 'Klien / Mitra Bisnis',
  internal: 'Pimpinan Internal / Direksi',
  pemerintah: 'Instansi Pemerintah Terkait',
  umum: 'Peserta Acara / Investor',
};

const GAYA_BY_STYLE = {
  teal: 'formal',
  rust: 'modern',
  olive: 'ringkas_eksekutif',
  emerald: 'modern',
  navy: 'formal',
  plum: 'kreatif',
  amber: 'kreatif',
  formal: 'formal',
  modern: 'modern',
  ringkas_eksekutif: 'ringkas_eksekutif',
  kreatif: 'kreatif',
};

/** Aksen warna pilihan user (dipakai untuk `document.design.accent`). */
export function accentForStyle(docType, questions, answers) {
  const entry = slotEntry(questions, answers, 'style');
  const value = String(entry.value || '').toLowerCase();
  const map = {
    teal: '#063737',
    rust: '#A25524',
    olive: '#808000',
    emerald: '#0F766E',
    navy: '#1E3A8A',
    plum: '#581C87',
    amber: '#B45309',
    formal: '#063737',
    modern: '#A25524',
    ringkas_eksekutif: '#808000',
    kreatif: '#A25524',
  };
  if (map[value]) return map[value];
  return docType === 'pptx' ? '#063737' : null;
}

/** Paket jawaban 10/10 yang selalu valid — dipakai sebagai jaring pengaman. */
export function defaultLegacyAnswers({ docType = 'docx', prompt = '' } = {}) {
  const type = ['docx', 'pptx', 'xlsx'].includes(docType) ? docType : 'docx';
  const judul = clean(deriveTitleFromPrompt(prompt, ''), 110) || 'Dokumen Profesional';
  const jenis = type === 'pptx' ? 'presentasi' : (type === 'xlsx' ? 'laporan' : 'proposal');
  return {
    format: { value: type, fields: {}, note: '' },
    jenis: { value: jenis, fields: {}, note: '' },
    judul: { value: 'custom', fields: { judul, tema: judul }, note: '' },
    // Paket darurat ini WAJIB lolos `validateAnswers` (nama/alamat minimal terisi)
    // agar perbaikan per-slot tidak pernah membuang jawaban user yang lain.
    instansi: { value: 'perusahaan', fields: { nama: 'Instansi', alamat: 'Kantor Pusat', kontak: '' }, note: '' },
    penerima: { value: 'klien', fields: { tujuan: 'Pihak yang Berkepentingan', lokasi: 'Jakarta' }, note: '' },
    waktu: { value: 'hari_ini', fields: { kota: 'Jakarta', nomor: '' }, note: '' },
    gaya: { value: 'formal', fields: {}, note: '' },
    data: { value: 'estimasi', fields: {}, note: '' },
    panjang: { value: 'standar', fields: {}, note: '' },
    penandatangan: { value: '1', fields: { nama: 'Instansi', jabatan: 'Pimpinan', nip: '' }, note: '' },
  };
}

/* ------------------------------------------------------------------ *
 * Pemetaan jawaban dinamis → 10 jawaban generator deterministik
 * ------------------------------------------------------------------ */

function firstLine(text, max = 110) {
  return clean(String(text || '').split(/\n+/).map((item) => item.trim()).filter(Boolean)[0] || '', max);
}

function joinTexts(...values) {
  return values.filter(Boolean).join('\n');
}

function detectJenis(docType, titleValue, text) {
  const haystack = `${titleValue} ${text}`.toLowerCase();
  if (docType === 'pptx') return 'presentasi';
  if (docType === 'xlsx') {
    if (/\b(rab|anggaran|biaya|pengadaan)\b/.test(haystack)) return 'proposal';
    if (/\b(keuangan|kas|laba|rugi|neraca|pajak|invoice|faktur|payroll|gaji|tracker|jadwal|timesheet|monitoring|rekap)\b/.test(haystack)) return 'laporan';
    return 'lainnya';
  }
  if (titleValue === 'surat' || /\b(surat|undangan|permohonan|pemberitahuan|edaran|pengantar|kuasa|tugas)\b/.test(haystack)) return 'surat';
  if (titleValue === 'legal' || /\b(kontrak|perjanjian|mou|nda|berita acara|addendum|pernyataan)\b/.test(haystack)) return 'legal';
  if (titleValue === 'laporan' || /\b(laporan|lpj|notulen|pertanggungjawaban)\b/.test(haystack)) return 'laporan';
  return 'proposal';
}

function detectDataMode(value, custom, needNumbers) {
  const haystack = `${value} ${custom}`.toLowerCase();
  const hasAmount = hasUserAmount(custom);
  // Nominal yang benar-benar ditulis user selalu menang atas opsi pilihan.
  if (hasAmount) return 'isi';
  if (/\b(narasi|tanpa angka|kualitatif)\b/.test(haystack)) return 'narasi';
  if (/\b(isi|manual|saya tentukan|saya isi)\b/.test(haystack)) return 'isi';
  if (/\b(estimasi|realistis)\b/.test(haystack)) return 'estimasi';
  return needNumbers ? 'estimasi' : 'narasi';
}

/** Teks jawaban memuat nominal nyata (mis. "Rp 1.500.000" / "Total pendapatan: 107.000.000.000"). */
function hasUserAmount(text) {
  const value = String(text || '');
  if (/rp\.?\s*\d/i.test(value)) return true;
  return /\d{1,3}(?:[.,]\d{3}){2,}/.test(value);
}

/**
 * Mode blok tanda tangan/pengesahan. Selain angka '1'/'2'/'3'/'none', kenali
 * juga label & teks bebas — termasuk "Tanpa Status dan Pengesahan" (→ none).
 */
function detectSignatureMode(rawValue, custom, optionLabel) {
  const value = String(rawValue || '').trim().toLowerCase();
  if (['1', '2', '3', 'none'].includes(value)) return value;
  const haystack = `${value} ${optionLabel || ''} ${custom || ''}`.toLowerCase();
  if (/\b(tanpa|tidak perlu|tidak ada|non)\b|data murni/.test(haystack)) return 'none';
  if (/\b3\b|tiga pihak/.test(haystack)) return '3';
  if (/\b2\b|dua pihak/.test(haystack)) return '2';
  // Teks bebas: "Disetujui: ... / Dibuat: ..." → dua pihak (pembuat + penyetuju).
  if (/\bdisetujui\b|\bmenyetujui\b/.test(haystack) && /\bdibuat\b|\bpemohon\b/.test(haystack)) return '2';
  return '1';
}

/**
 * Perbaiki paket jawaban per-slot. Hanya slot yang benar-benar gagal validasi
 * yang diganti — jawaban user lain (judul, nominal, mode tanda tangan) TIDAK
 * pernah ikut terbuang.
 */
function repairLegacyAnswers(raw, fallback) {
  const answers = { ...raw };
  const repairedIds = new Set();
  for (let round = 0; round < 4; round += 1) {
    const check = validateAnswers(answers);
    if (check.ok) return { answers: check.answers, repaired: repairedIds.size };
    let changed = false;
    for (const id of Object.keys(check.errors)) {
      if (repairedIds.has(id)) continue;
      answers[id] = fallback[id];
      repairedIds.add(id);
      changed = true;
    }
    if (!changed) break;
  }
  return { answers: validateAnswers(answers).answers, repaired: repairedIds.size };
}

function detectPanjang(text, fallback = 'standar') {
  const value = String(text || '').toLowerCase();
  if (/\b(ringkas|pendek|singkat|1-2|1–2|satu halaman|5-7|5–7)\b/.test(value)) return 'ringkas';
  if (/\b(komprehensif|lengkap|panjang|12|detail|mendalam|4 sheet|multi)\b/.test(value)) return 'komprehensif';
  if (/\b(standar|sedang|2-3|2–3|8-10|8–10)\b/.test(value)) return 'standar';
  return fallback;
}

const pickFrom = (value, allowed, fallback) => (allowed.includes(String(value || '')) ? String(value) : fallback);

/**
 * Ubah 6 jawaban dinamis menjadi paket jawaban 10/10 yang dipahami generator
 * deterministik (`buildFinalDocument`). Selalu mengembalikan paket yang lolos
 * `validateAnswers` sehingga dokumen final dijamin 100% lengkap.
 *
 * @returns {{answers: object, accent: string|null, meta: object}}
 */
export function legacyAnswersFromPlan({ docType = 'docx', prompt = '', questions = [], answers = {} } = {}) {
  const type = ['docx', 'pptx', 'xlsx'].includes(docType) ? docType : 'docx';
  const entry = (slot) => slotEntry(questions, answers, slot);

  const title = entry('title');
  const sender = entry('sender');
  const owner = entry('owner');
  const recipient = entry('recipient');
  const audience = entry('audience');
  const content = entry('content');
  const data = entry('data');
  const scale = entry('scale');
  const style = entry('style');
  const length = entry('length');
  const sheets = entry('sheets');
  const signer = entry('signer');
  const approval = entry('approval');
  const closing = entry('closing');
  const columns = entry('columns');

  const derivedTitle = clean(deriveTitleFromPrompt(prompt, ''), 110);
  const judul = clean(firstLine(title.custom, 110) || derivedTitle || 'Dokumen Profesional', 110);
  const tema = judul;

  const identityText = type === 'docx' ? sender.custom : type === 'pptx' ? audience.custom : owner.custom;
  const identity = parseIdentity(identityText);
  const instansiNama = identity.nama || 'Instansi';
  const instansiJenis = pickFrom(
    type === 'docx' ? sender.value : type === 'pptx' ? 'organisasi' : owner.value,
    SENDER_VALUES,
    'perusahaan',
  );

  const contextualText = joinTexts(
    type === 'docx' ? recipient.custom : '',
    type === 'pptx' ? `${audience.custom}\n${closing.custom}` : '',
    type === 'xlsx' ? `${scale.custom}\n${approval.custom}` : '',
    sender.custom,
    owner.custom,
  );
  const city = parseCity(contextualText) || parseCity(recipient.custom) || 'Jakarta';
  const tanggalIso = parseDateFromText(contextualText) || parseDateFromText(recipient.custom);
  const nomor = parseNomor(contextualText) || parseNomor(recipient.custom);

  const penerimaJenis = pickFrom(
    type === 'docx' ? recipient.value : type === 'pptx' ? audience.value : 'internal',
    RECIPIENT_VALUES,
    'klien',
  );
  const recipientTarget = type === 'docx'
    ? (firstLine(String(recipient.custom || '').split(/\s*(?:\||;|·|—|–)\s*/)[0] || '', 120) || RECIPIENT_FALLBACK[penerimaJenis])
    : RECIPIENT_FALLBACK[penerimaJenis];

  const jenis = detectJenis(type, title.value, `${prompt}\n${judul}\n${content.custom}`);
  const jenisLain = jenis === 'lainnya' ? (title.option?.label || 'Rekap Data Operasional') : '';

  const styleValue = type === 'docx'
    ? pickFrom(style.value, GAYA_VALUES, 'formal')
    : type === 'pptx'
      ? (GAYA_BY_STYLE[String(style.value || '').toLowerCase()] || 'modern')
      : 'modern';
  const gaya = GAYA_VALUES.includes(styleValue) ? styleValue : 'formal';

  const panjangRaw = type === 'pptx'
    ? (length.value || detectPanjang(length.custom, 'standar'))
    : type === 'xlsx'
      ? (sheets.value || detectPanjang(`${sheets.custom} ${sheets.option?.label || ''}`, 'standar'))
      : detectPanjang(`${style.custom} ${style.option?.description || ''}`, 'standar');
  const panjang = pickFrom(panjangRaw, PANJANG_VALUES, 'standar');

  const dataRaw = type === 'docx'
    ? detectDataMode(content.value, content.custom, true)
    : type === 'pptx'
      ? detectDataMode(data.value, data.custom, false)
      : detectDataMode(scale.value, scale.custom, true);
  const dataMode = pickFrom(dataRaw, DATA_VALUES, 'estimasi');
  // Rincian selalu memuat SEMUA data yang ditulis user (komponen + nominal),
  // apa pun opsi yang dipilih, agar angka user tidak pernah hilang.
  const rincian = type === 'docx'
    ? content.custom
    : type === 'pptx'
      ? joinTexts(data.custom, closing.custom)
      : joinTexts(columns.custom, scale.custom);

  const ttdRaw = type === 'docx' ? signer.value : type === 'xlsx' ? approval.value : '';
  const ttdOption = type === 'docx' ? signer.option : type === 'xlsx' ? approval.option : null;
  const modeTtd = type === 'pptx'
    ? 'none'
    : detectSignatureMode(ttdRaw, type === 'xlsx' ? approval.custom : signer.custom, ttdOption?.label || '');
  const signerText = type === 'docx' ? signer.custom : type === 'xlsx' ? approval.custom : '';
  const parsedSigners = parseSignerLines(signerText);
  const fallbackParty = { nama: instansiNama, jabatan: 'Pimpinan', nip: '' };
  const party = (index) => parsedSigners[index] || {};
  const partyFields = (prefix, source) => ({
    [`${prefix}nama`]: source.nama || fallbackParty.nama,
    [`${prefix}jabatan`]: source.jabatan || fallbackParty.jabatan,
    [`${prefix}nip`]: source.nip || '',
  });
  let fields = {};
  if (modeTtd === '1') fields = partyFields('', party(0));
  else if (modeTtd === '2') fields = { ...partyFields('', party(0)), ...partyFields('dua_', party(1)) };
  else if (modeTtd === '3') {
    fields = { ...partyFields('', party(0)), ...partyFields('dua_', party(1)), ...partyFields('tiga_', party(2)) };
  }

  const waktu = tanggalIso
    ? { value: 'tanggal_khusus', fields: { tanggal: tanggalIso, kota: city, nomor }, note: '' }
    : { value: 'hari_ini', fields: { kota: city, nomor }, note: '' };

  const raw = {
    format: { value: type, fields: {}, note: '' },
    jenis: {
      value: pickFrom(jenis, JENIS_VALUES, 'proposal'),
      fields: jenis === 'lainnya' ? { jenis_lain: jenisLain } : {},
      note: '',
    },
    judul: { value: 'custom', fields: { judul, tema }, note: '' },
    instansi: {
      value: instansiJenis,
      // Alamat minimal terisi dari kota yang disebut user agar paket jawaban
      // selalu lolos validasi tanpa membuang jawaban lain.
      fields: { nama: instansiNama, alamat: identity.alamat || city, kontak: identity.kontak || '' },
      note: '',
    },
    penerima: { value: penerimaJenis, fields: { tujuan: recipientTarget, lokasi: city }, note: '' },
    waktu,
    gaya: { value: gaya, fields: {}, note: '' },
    data: {
      value: dataMode,
      fields: dataMode === 'isi' ? { rincian } : {},
      note: dataMode === 'isi' ? '' : rincian,
    },
    panjang: { value: panjang, fields: {}, note: '' },
    penandatangan: { value: modeTtd, fields, note: '' },
  };

  const fallback = defaultLegacyAnswers({ docType: type, prompt });
  const { answers: answersOut, repaired } = repairLegacyAnswers(raw, fallback);

  return {
    answers: answersOut,
    accent: accentForStyle(type, questions, answers),
    meta: {
      docType: type,
      title: judul,
      city,
      tanggalIso: tanggalIso || null,
      nomor: nomor || null,
      modeTtd,
      parties: modeTtd === 'none' ? 0 : modeTtd === '3' ? 3 : modeTtd === '2' ? 2 : 1,
      repaired,
      columns: columns.custom || '',
    },
  };
}

/* ------------------------------------------------------------------ *
 * Penyimpanan rencana (plan) pada `document_json` sesi
 * ------------------------------------------------------------------ */

/** Bentuk rencana yang aman disimpan & dikirim ulang ke frontend. */
export function normalizeStoredPlan(raw, fallbackDocType = null) {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = String(raw.doc_type || fallbackDocType || '');
  const docType = ['docx', 'pptx', 'xlsx'].includes(candidate) ? candidate : null;
  if (!docType) return null;
  const questions = normalizePlanQuestions(raw.questions, docType);
  if (questions.length !== PLAN_TOTAL) return null;
  return {
    doc_type: docType,
    prompt: clampText(String(raw.prompt || '').replace(/\s+/g, ' ').trim(), 4000),
    questions,
    source: raw.source === 'ai' ? 'ai' : 'local',
    created_at: raw.created_at || new Date().toISOString(),
  };
}

/** Baca rencana dari `document_json` sesi (aman untuk sesi lama). */
export function readPlan(documentJson) {
  const raw = documentJson && typeof documentJson === 'object' ? documentJson.plan : null;
  return normalizeStoredPlan(raw);
}

/** Tempelkan rencana ke dokumen sebelum disimpan ke DB. */
export function attachPlan(document, plan) {
  if (!document || typeof document !== 'object') return document;
  return { ...document, plan: plan || null };
}

/* ------------------------------------------------------------------ *
 * Pesan balasan tiap fase
 * ------------------------------------------------------------------ */

/** Fase `choose_format`: AI paham perintah lalu meminta user memilih format. */
export function chooseFormatMessage(prompt) {
  const topic = clampText(String(prompt || '').replace(/\s+/g, ' ').trim(), 140);
  return [
    `Saya paham permintaan Anda${topic ? `: **${topic}**` : ''}. Sebelum menyusun, pilih dulu format file yang paling pas —`,
    'pilihan format menentukan tata letak, rumus, dan efek yang saya siapkan untuk dokumen Anda.',
    'Begitu format dipilih, saya akan berpikir ulang dan menyiapkan **6 pertanyaan dinamis** khusus untuk format tersebut.',
  ].join('\n\n');
}

/** Fase `questions_ready`: rencana 6 pertanyaan dinamis siap dijawab. */
export function planReadyMessage(docType, { source = 'local' } = {}) {
  const label = FORMAT_LABEL[docType] || FORMAT_LABEL.docx;
  const lines = [
    `Format **${label}** dipilih. Saya sudah merencanakan struktur terbaik mengikuti standar kualitas template HelpurWork${source === 'ai' ? ' dan permintaan Anda' : ''}.`,
    `Silakan jawab **${PLAN_TOTAL} pertanyaan dinamis** di panel kuesioner — semuanya wajib diisi agar dokumen final 100% lengkap tanpa placeholder merah.`,
    'Setelah 6/6 terjawab, klik **Generate Dokumen Final ✨** dan dokumen langsung tampil di Live Preview untuk diedit serta diekspor.',
  ];
  return lines.join('\n\n');
}

/** Ringkasan singkat rencana untuk log/telemetri. */
export function planSummary(plan) {
  if (!plan) return null;
  return {
    doc_type: plan.doc_type,
    source: plan.source,
    total: plan.questions.length,
    slots: plan.questions.map((question) => question.slot),
  };
}
