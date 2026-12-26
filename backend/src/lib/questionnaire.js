import { clampText } from './text.js';

/**
 * Pre-Generation Guided Questionnaire — 10 pertanyaan wajib sebelum dokumen
 * final dibuat. Modul ini adalah satu sumber kebenaran untuk backend (validasi
 * + prompt AI) dan frontend (render wizard), sehingga definisi pertanyaan
 * tidak pernah berbeda antara UI dan AI.
 */

export const WIZARD_TOTAL = 10;

const MONTHS_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

const ROMAN_MONTHS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

/* ------------------------------------------------------------------ *
 * Helper tanggal
 * ------------------------------------------------------------------ */

/** Tanggal lokal (bukan UTC) dalam format `YYYY-MM-DD` untuk `<input type=date>`. */
export function todayIso(now = new Date()) {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** `2026-12-26` → `26 Desember 2026` (format naskah resmi Indonesia). */
export function formatTanggalIndo(iso, fallback = '') {
  const match = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return fallback;
  const [, year, month, day] = match;
  const monthName = MONTHS_ID[Number(month) - 1];
  if (!monthName) return fallback;
  return `${Number(day)} ${monthName} ${year}`;
}

/* ------------------------------------------------------------------ *
 * Definisi 10 pertanyaan wajib
 * ------------------------------------------------------------------ */

const INSTANSI_INPUTS = [
  {
    key: 'nama',
    label: 'Nama instansi / perusahaan / organisasi',
    type: 'text',
    required: true,
    placeholder: 'cth. PT Nusantara Karya Mandiri',
    maxLength: 120,
  },
  {
    key: 'alamat',
    label: 'Alamat lengkap (untuk kop surat)',
    type: 'text',
    required: true,
    placeholder: 'cth. Jl. Ahmad Yani No. 12, Kendari 93111',
    maxLength: 200,
  },
  {
    key: 'kontak',
    label: 'Telepon / Email / Website',
    type: 'text',
    required: false,
    placeholder: 'cth. Telp. (0401) 123456 · info@perusahaan.id',
    maxLength: 160,
  },
];

const PENERIMA_INPUTS = [
  {
    key: 'tujuan',
    label: 'Nama / jabatan yang dituju',
    type: 'text',
    required: true,
    placeholder: 'cth. Direktur PT Sinar Abadi / Kepala Dinas Pendidikan',
    maxLength: 160,
  },
  {
    key: 'lokasi',
    label: 'Kota / lokasi tujuan (opsional)',
    type: 'text',
    required: false,
    placeholder: 'cth. Kendari',
    maxLength: 80,
  },
];

const WAKTU_KOTA_INPUT = {
  key: 'kota',
  label: 'Nama kota penerbitan',
  type: 'text',
  required: true,
  placeholder: 'cth. Kendari',
  maxLength: 80,
};

const WAKTU_NOMOR_INPUT = {
  key: 'nomor',
  label: 'Nomor surat / dokumen (opsional — dibuat otomatis bila kosong)',
  type: 'text',
  required: false,
  placeholder: 'cth. 012/PROP/NKM/XII/2026',
  maxLength: 80,
};

const partyInputs = (roleLabel, prefix = '') => [
  {
    key: `${prefix}nama`,
    label: `Nama lengkap ${roleLabel}`,
    type: 'text',
    required: true,
    placeholder: 'cth. Andi Saputra, S.E.',
    maxLength: 100,
  },
  {
    key: `${prefix}jabatan`,
    label: `Jabatan ${roleLabel}`,
    type: 'text',
    required: true,
    placeholder: 'cth. Ketua Panitia',
    maxLength: 100,
  },
  {
    key: `${prefix}nip`,
    label: `NIP / NIK ${roleLabel} (opsional)`,
    type: 'text',
    required: false,
    placeholder: 'cth. 19870512 201001 1 003',
    maxLength: 60,
  },
];

export const WIZARD_QUESTIONS = [
  {
    id: 'format',
    number: 1,
    title: 'Format File Output',
    question: 'Format dokumen apa yang ingin dibuat?',
    hint: 'Hasil akhir selalu bisa diedit manual seperti Microsoft Office lalu diekspor.',
    options: [
      {
        value: 'docx',
        label: 'Word (.docx)',
        description: 'Proposal, surat resmi, berita acara, kontrak/MoU, laporan naratif, SOP',
      },
      {
        value: 'pptx',
        label: 'PowerPoint (.pptx)',
        description: 'Presentasi bisnis, pitch deck, modul pelatihan, laporan eksekutif',
      },
      {
        value: 'xlsx',
        label: 'Excel (.xlsx)',
        description: 'RAB, laporan keuangan, tracker proyek, jadwal, inventaris, rekap data',
      },
    ],
  },
  {
    id: 'jenis',
    number: 2,
    title: 'Jenis & Tujuan Utama Dokumen',
    question: 'Dokumen ini digunakan untuk kebutuhan apa?',
    hint: 'Menentukan struktur bab, gaya naskah, dan kelengkapan isi.',
    options: [
      { value: 'proposal', label: 'Proposal / Pengajuan Dana' },
      { value: 'surat', label: 'Surat Resmi / Undangan / Permohonan' },
      { value: 'laporan', label: 'Laporan / Pertanggungjawaban / Keuangan' },
      { value: 'presentasi', label: 'Presentasi / Pitch Deck / Materi Ajar' },
      { value: 'legal', label: 'Kontrak / Perjanjian / Berita Acara / SK' },
      {
        value: 'lainnya',
        label: 'Lainnya (ketik manual)',
        inputs: [
          {
            key: 'jenis_lain',
            label: 'Sebutkan jenis dokumen',
            type: 'text',
            required: true,
            placeholder: 'cth. Modul Pelatihan, Company Profile, SOP',
            maxLength: 120,
          },
        ],
      },
    ],
  },
  {
    id: 'judul',
    number: 3,
    title: 'Judul Utama Dokumen & Tema Singkat',
    question: 'Apa judul utama dokumen dan inti topik yang ingin dibahas?',
    hint: 'Judul otomatis diambil dari permintaan awal Anda bila memilih opsi pertama.',
    options: [
      {
        value: 'auto',
        label: 'Sesuaikan otomatis dari prompt awal saya',
        description: 'AI menyusun judul & tema paling tepat dari permintaan awal.',
      },
      {
        value: 'custom',
        label: 'Isi judul khusus',
        inputs: [
          {
            key: 'judul',
            label: 'Judul utama dokumen',
            type: 'text',
            required: true,
            placeholder: 'cth. Proposal Kegiatan Pelatihan Literasi Digital 2026',
            maxLength: 160,
          },
          {
            key: 'tema',
            label: 'Tema / inti topik singkat (opsional)',
            type: 'text',
            required: false,
            placeholder: 'cth. Peningkatan kapasitas UMKM berbasis digital',
            maxLength: 200,
          },
        ],
      },
    ],
  },
  {
    id: 'instansi',
    number: 4,
    title: 'Identitas Instansi / Perusahaan / Organisasi (Kop & Pengirim)',
    question: 'Siapa instansi/perusahaan/organisasi pembuat dokumen ini?',
    hint: 'Dipakai untuk kop surat, metadata dokumen, dan nama pengirim.',
    options: [
      { value: 'perusahaan', label: 'Perusahaan / PT / CV', description: 'Kop surat korporat + kontak resmi', inputs: INSTANSI_INPUTS },
      { value: 'instansi', label: 'Instansi Pemerintah / Dinas / Sekolah', description: 'Kop naskah dinas resmi', inputs: INSTANSI_INPUTS },
      { value: 'organisasi', label: 'Organisasi / Panitia / Komunitas', description: 'Kop sekretariat panitia/organisasi', inputs: INSTANSI_INPUTS },
      { value: 'pribadi', label: 'Pribadi / Individu', description: 'Identitas pengirim perorangan', inputs: INSTANSI_INPUTS },
    ],
  },
  {
    id: 'penerima',
    number: 5,
    title: 'Target Penerima / Audiens & Lokasi Tujuan',
    question: 'Dokumen ini ditujukan kepada siapa dan di mana?',
    hint: 'Dipakai pada blok "Kepada Yth." serta sapaan pembuka.',
    options: [
      { value: 'internal', label: 'Pimpinan Internal / Direksi / Atasan', inputs: PENERIMA_INPUTS },
      { value: 'klien', label: 'Klien / Mitra Bisnis / Sponsor', inputs: PENERIMA_INPUTS },
      { value: 'pemerintah', label: 'Instansi Pemerintah / Lembaga Publik', inputs: PENERIMA_INPUTS },
      { value: 'umum', label: 'Umum / Peserta Acara / Investor', inputs: PENERIMA_INPUTS },
    ],
  },

  {
    id: 'waktu',
    number: 6,
    title: 'Kota, Tanggal Dokumen & Nomor Referensi',
    question: 'Kapan dan di mana dokumen ini diterbitkan? (Opsional nomor surat jika perlu)',
    hint: 'Tanggal memakai format resmi Indonesia — contoh: Kendari, 26 Desember 2026.',
    options: [
      {
        value: 'hari_ini',
        label: 'Gunakan tanggal hari ini otomatis',
        inputs: [WAKTU_KOTA_INPUT, WAKTU_NOMOR_INPUT],
      },
      {
        value: 'tanggal_khusus',
        label: 'Pilih tanggal khusus',
        inputs: [
          { key: 'tanggal', label: 'Tanggal dokumen', type: 'date', required: true },
          WAKTU_KOTA_INPUT,
          WAKTU_NOMOR_INPUT,
        ],
      },
    ],
  },
  {
    id: 'gaya',
    number: 7,
    title: 'Gaya Bahasa & Nuansa Desain Visual',
    question: 'Gaya bahasa dan tampilan visual apa yang kamu inginkan?',
    hint: 'Menentukan diksi naskah sekaligus aksen warna & kepadatan visual.',
    options: [
      { value: 'formal', label: 'Resmi & Formal Nasional', description: 'Klasik instansi/PT Indonesia — baku, lengkap, berkop.' },
      { value: 'modern', label: 'Modern & Profesional', description: 'Elegan korporat/agensi — bersih, terstruktur, enak dibaca.' },
      { value: 'ringkas_eksekutif', label: 'Ringkas & Eksekutif', description: 'To-the-point, siap rapat & keputusan.' },
      { value: 'kreatif', label: 'Kreatif & Persuasif', description: 'Cocok untuk pitching, sponsor, dan event.' },
    ],
  },
  {
    id: 'data',
    number: 8,
    title: 'Data Kunci / Rincian Utama / Nominal (Jika Ada)',
    question: 'Apa poin-poin utama, rincian kegiatan, atau angka/anggaran penting yang wajib masuk?',
    hint: 'Tulis singkat per baris — contoh: "Konsumsi 150 porsi x Rp 25.000".',
    options: [
      {
        value: 'isi',
        label: 'Input rincian poin / jadwal / nominal sendiri',
        inputs: [
          {
            key: 'rincian',
            label: 'Rincian poin / jadwal / nominal',
            type: 'textarea',
            required: true,
            placeholder: 'Contoh:\nKonsumsi peserta 150 porsi x Rp 25.000\nHonor narasumber Rp 1.500.000\nAudit desain & revisi 2 hari',
            maxLength: 3000,
          },
        ],
      },
      {
        value: 'narasi',
        label: 'Tidak pakai angka spesifik — susun narasi & struktur lengkap siap pakai',
        description: 'AI menulis naskah kualitatif lengkap dengan indikator yang terukur.',
      },
      {
        value: 'estimasi',
        label: 'Gunakan estimasi angka realistis sesuai konteks & buatkan tabel/rumus lengkap',
        description: 'AI menyusun tabel anggaran/jadwal dengan angka estimasi yang konsisten.',
      },
    ],
  },
  {
    id: 'panjang',
    number: 9,
    title: 'Panjang / Kepadatan & Struktur Konten',
    question: 'Seberapa lengkap panjang dokumen yang dibutuhkan?',
    hint: 'Menentukan jumlah bab/slide/sheet dan kedalaman pembahasan.',
    options: [
      { value: 'ringkas', label: 'Ringkas', description: 'DOCX: 1–2 hal · PPTX: 5–7 slide · XLSX: 1 sheet fokus' },
      { value: 'standar', label: 'Standar', description: 'DOCX: 3–5 hal · PPTX: 8–12 slide · XLSX: 2–3 sheet + ringkasan KPI' },
      { value: 'komprehensif', label: 'Komprehensif / Lengkap', description: 'DOCX: 6+ hal · PPTX: 12+ slide · XLSX: multi-sheet lengkap + rumus' },
    ],
  },
  {
    id: 'penandatangan',
    number: 10,
    title: 'Penanda Tangan, Jabatan, NIP/NIK & Stempel Pemimpin',
    question: 'Siapa yang menandatangani dan menyetujui dokumen ini?',
    hint: 'Dipakai untuk tabel Nama, Jabatan, Tanda Tangan & ruang Stempel Pemimpin agar tidak kosong.',
    options: [
      {
        value: '1',
        label: '1 Pihak (Pemimpin / Pengirim saja)',
        inputs: partyInputs('penanda tangan'),
      },
      {
        value: '2',

        inputs: [...partyInputs('pihak pemohon (kiri)'), ...partyInputs('pihak pemimpin/penyetuju (kanan)', 'dua_')],
      },
      {
        value: '3',
        label: '3 Pihak (Pemohon/Sekretaris, Ketua, & Menyetujui Pemimpin)',
        inputs: [
          ...partyInputs('pihak 1 — Pemohon/Sekretaris'),
          ...partyInputs('pihak 2 — Ketua/Penanggung Jawab', 'dua_'),
          ...partyInputs('pihak 3 — Pemimpin yang menyetujui', 'tiga_'),
        ],
      },
      {
        value: 'none',
        label: 'Tidak perlu blok tanda tangan',
        description: 'Untuk file presentasi / spreadsheet murni tertentu.',
      },
    ],
  },
];


/* ------------------------------------------------------------------ *
 * Validasi paket jawaban (semua 10 pertanyaan wajib diisi)
 * ------------------------------------------------------------------ */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function optionOf(question, value) {
  return question.options.find((option) => option.value === value) || null;
}

function cleanFieldValue(input, raw) {
  const value = String(raw ?? '').replace(/\r\n/g, '\n').trim();
  if (input.type === 'textarea') return clampText(value, input.maxLength || 3000);
  return clampText(value.replace(/\s+/g, ' '), input.maxLength || 200);
}

/**
 * Validasi jawaban wizard. Semua 10 pertanyaan wajib dijawab; setiap input
 * wajib pada opsi terpilih juga harus terisi.
 * @returns {{ok: boolean, errors: Record<string,string>, answers: Record<string,{value: string, fields: Record<string,string>}>, filled: number}}
 */
export function validateAnswers(rawAnswers) {
  const source = rawAnswers && typeof rawAnswers === 'object' ? rawAnswers : {};
  const errors = {};
  const answers = {};
  let filled = 0;

  for (const question of WIZARD_QUESTIONS) {
    const raw = source[question.id];
    const entry = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : { value: raw };
    const value = String(entry?.value ?? '').trim();
    const fields = entry?.fields && typeof entry.fields === 'object' ? entry.fields : {};
    const note = clampText(String(entry?.note ?? '').replace(/\r\n/g, '\n').trim(), 400);
    if (!value) {
      errors[question.id] = 'Pertanyaan ini wajib dijawab.';
      answers[question.id] = { value: '', fields: {}, note };
      continue;
    }
    const option = optionOf(question, value);
    if (!option) {
      errors[question.id] = 'Pilihan tidak dikenali. Pilih salah satu opsi yang tersedia.';
      answers[question.id] = { value, fields: {}, note };
      continue;
    }

    const cleaned = {};
    let fieldError = null;
    for (const input of option.inputs || []) {
      const next = cleanFieldValue(input, fields[input.key]);
      cleaned[input.key] = next;
      if (fieldError) continue;
      if (input.required && !next) {
        fieldError = `${input.label.replace(/\s*\(.*?\)\s*$/, '')} wajib diisi.`;
      } else if (input.type === 'date' && next && !DATE_RE.test(next)) {
        fieldError = `${input.label} harus berupa tanggal yang valid.`;
      }
    }
    if (fieldError) errors[question.id] = fieldError;
    answers[question.id] = { value, fields: cleaned, note };
    if (!fieldError) filled += 1;
  }

  return { ok: Object.keys(errors).length === 0, errors, answers, filled };
}

/* ------------------------------------------------------------------ *
 * Konteks wizard (dipakai generator dokumen + prompt AI)
 * ------------------------------------------------------------------ */

const REQUEST_PREFIX = /^(tolong|mohon|bantu|bikinin|bikinkan|buatkan|buat|bikin|susun|susunkan|siapkan|generate|saya butuh|aku butuh|saya ingin|aku ingin|ingin)\s+/i;

function smartCase(value) {
  const text = String(value || '').trim();
  if (!text) return '';
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Judul dokumen dari permintaan awal user (dipakai saat opsi "sesuaikan otomatis"). */
export function deriveTitleFromPrompt(prompt, fallback = 'Dokumen Profesional') {
  let text = String(prompt || '').replace(/\s+/g, ' ').trim();
  if (!text) return fallback;
  const quoted = text.match(/["“”'‘’](.{3,120})["“”'‘’]/);
  if (quoted) return smartCase(quoted[1]);
  text = text
    .replace(REQUEST_PREFIX, '')
    .replace(/\b(dong|ya|yah|saja|ini|itu|baru)\b[\s?.!]*$/i, '')
    .replace(/^(?:yang|untuk|berupa|sebuah|suatu)\s+/i, '')
    .trim();
  if (!text) return fallback;
  if (text.length > 110) text = `${text.slice(0, 107).trimEnd()}…`;
  return smartCase(text);
}

/** Kode instansi untuk nomor surat otomatis (`PT Nusantara Karya` → `NK`). */
function instansiCode(nama) {
  const skip = ['PT', 'CV', 'UD', 'TBK', 'PERSERO', 'DINAS', 'KANTOR', 'BADAN', 'LEMBAGA', 'YAYASAN'];
  const words = String(nama || '')
    .toUpperCase()
    .replace(/[^A-Z\s]/g, ' ')
    .split(/\s+/)
    .filter((word) => word && !skip.includes(word));
  const code = words.map((word) => word[0]).join('').slice(0, 4);
  return code || 'HW';
}

const OPTION_LABEL = (() => {
  const map = {};
  for (const question of WIZARD_QUESTIONS) {
    for (const option of question.options) map[`${question.id}:${option.value}`] = option.label;
  }
  return map;
})();

/** Label opsi terpilih — `labelOf('format', 'docx')` → `Word (.docx)`. */
export function labelOf(questionId, value) {
  return OPTION_LABEL[`${questionId}:${value}`] || null;
}

/* ------------------------------------------------------------------ *
 * Konteks lengkap dari jawaban wizard
 * ------------------------------------------------------------------ */

function partyFromFields(fields, prefix, label, stamp) {
  return {
    label,
    nama: fields?.[`${prefix}nama`] || '',
    jabatan: fields?.[`${prefix}jabatan`] || '',
    nip: fields?.[`${prefix}nip`] || '',
    stamp,
  };
}

/**
 * Gabungkan paket jawaban menjadi konteks siap pakai (tanggal, nomor surat,
 * pihak penanda tangan, dsb). Aman dipanggil walau jawaban belum lengkap.
 */
export function buildWizardContext({ answers = {}, prompt = '', now = new Date() } = {}) {
  const pick = (id) => answers[id] || { value: '', fields: {} };
  const f = (id, key) => pick(id).fields?.[key] || '';

  const docType = ['docx', 'pptx', 'xlsx'].includes(pick('format').value) ? pick('format').value : 'docx';
  const jenis = pick('jenis').value || 'proposal';
  const jenisLain = f('jenis', 'jenis_lain') || String(pick('jenis').note || '').trim();
  const jenisLabel = jenis === 'lainnya'
    ? (jenisLain || 'Dokumen')
    : (labelOf('jenis', jenis) || 'Proposal / Pengajuan Dana');

  const judulCustom = pick('judul').value === 'custom' ? f('judul', 'judul') : '';
  const temaCustom = pick('judul').value === 'custom' ? f('judul', 'tema') : '';
  const derived = deriveTitleFromPrompt(prompt, '');
  const judul = judulCustom || derived || 'Dokumen Profesional';
  const tema = temaCustom || derived || judul;

  const instansi = {
    jenis: pick('instansi').value || 'perusahaan',
    jenisLabel: labelOf('instansi', pick('instansi').value) || 'Perusahaan / PT / CV',
    nama: f('instansi', 'nama') || 'Instansi',
    alamat: f('instansi', 'alamat') || '',
    kontak: f('instansi', 'kontak') || '',
  };

  const penerima = {
    jenis: pick('penerima').value || 'klien',
    jenisLabel: labelOf('penerima', pick('penerima').value) || 'Klien / Mitra Bisnis / Sponsor',
    tujuan: f('penerima', 'tujuan') || 'Pihak yang Berkepentingan',
    lokasi: f('penerima', 'lokasi') || '',
  };

  const waktuOption = pick('waktu').value || 'hari_ini';
  const tanggalIso = waktuOption === 'tanggal_khusus' && DATE_RE.test(f('waktu', 'tanggal'))
    ? f('waktu', 'tanggal')
    : todayIso(now);
  const kota = f('waktu', 'kota') || 'Jakarta';
  const tanggalLabel = formatTanggalIndo(tanggalIso, '') || formatTanggalIndo(todayIso(now), 'Hari ini');
  const tahun = tanggalIso.slice(0, 4);
  const romawi = ROMAN_MONTHS[Number(tanggalIso.slice(5, 7)) - 1] || 'I';
  const nomor = f('waktu', 'nomor') || `001/${instansiCode(instansi.nama)}/${romawi}/${tahun}`;
  penerima.lokasi = penerima.lokasi || kota;

  const gaya = pick('gaya').value || 'formal';
  const dataMode = pick('data').value || 'narasi';
  const panjang = pick('panjang').value || 'standar';

  const modeTtd = pick('penandatangan').value || '1';
  const fieldsTtd = pick('penandatangan').fields || {};
  let parties = [];
  if (modeTtd === '1') {
    parties = [partyFromFields(fieldsTtd, '', 'Hormat kami,', true)];
  } else if (modeTtd === '2') {
    parties = [
      partyFromFields(fieldsTtd, '', 'Hormat kami,', false),
      partyFromFields(fieldsTtd, 'dua_', 'Menyetujui,', true),
    ];
  } else if (modeTtd === '3') {
    parties = [
      partyFromFields(fieldsTtd, '', 'Pemohon,', false),
      partyFromFields(fieldsTtd, 'dua_', 'Ketua,', false),
      partyFromFields(fieldsTtd, 'tiga_', 'Mengetahui / Menyetujui,', true),
    ];
  }
  parties = parties.map((party) => ({
    ...party,
    nama: party.nama || instansi.nama,
    jabatan: party.jabatan || 'Pimpinan',
  }));

  return {
    docType,
    jenis,
    jenisLabel,
    judul,
    tema,
    instansi,
    penerima,
    waktu: { kota, tanggalIso, tanggalLabel, nomor, mode: waktuOption },
    gaya,
    gayaLabel: labelOf('gaya', gaya) || 'Resmi & Formal Nasional',
    data: {
      mode: dataMode,
      rincian: [f('data', 'rincian'), pick('data').note || ''].filter(Boolean).join('\n'),
    },
    panjang,
    panjangLabel: labelOf('panjang', panjang) || 'Standar',
    penandatangan: { mode: modeTtd, parties },
    prompt: String(prompt || '').trim(),
  };
}

/** Ringkasan paket jawaban untuk prompt AI & riwayat chat. */
export function summarizeAnswers(answers = {}, { prompt = '', now = new Date() } = {}) {
  const ctx = buildWizardContext({ answers, prompt, now });
  const lines = [
    'PAKET JAWABAN WAJIB (10/10) — SEMUA DATA DI BAWAH WAJIB DIPAKAI:',
    `1. Format file: ${labelOf('format', ctx.docType) || ctx.docType}`,
    `2. Jenis & tujuan: ${ctx.jenisLabel}`,
    `3. Judul & tema: "${ctx.judul}" — tema: ${ctx.tema}`,
    `4. Instansi (${ctx.instansi.jenisLabel}): ${ctx.instansi.nama} · ${ctx.instansi.alamat} · ${ctx.instansi.kontak}`,
    `5. Penerima (${ctx.penerima.jenisLabel}): ${ctx.penerima.tujuan} · di ${ctx.penerima.lokasi}`,
    `6. Kota & tanggal: ${ctx.waktu.kota}, ${ctx.waktu.tanggalLabel} · Nomor: ${ctx.waktu.nomor}`,
    `7. Gaya bahasa & visual: ${ctx.gayaLabel}`,
    `8. Data kunci (mode ${ctx.data.mode}): ${ctx.data.rincian ? ctx.data.rincian.replace(/\n+/g, ' | ') : '(tanpa angka spesifik — susun narasi lengkap)'}`,
    `9. Panjang: ${ctx.panjangLabel}`,
    `10. Penanda tangan (${ctx.penandatangan.mode === 'none' ? 'tanpa blok tanda tangan' : `${ctx.penandatangan.mode} pihak`}):`,
  ];
  ctx.penandatangan.parties.forEach((party, index) => {
    lines.push(`    - Pihak ${index + 1} (${party.label.replace(/,$/, '')}): ${party.nama} · ${party.jabatan}${party.nip ? ` · NIP/NIK ${party.nip}` : ''}`);
  });
  const notes = WIZARD_QUESTIONS
    .map((question) => ({ number: question.number, note: String(answers[question.id]?.note || '').trim() }))
    .filter((item) => item.note);
  if (notes.length) {
    lines.push('Catatan tambahan dari user (wajib dipatuhi):');
    notes.forEach((item) => lines.push(`    - Pertanyaan ${item.number}: ${item.note}`));
  }
  if (ctx.prompt) lines.push(`Permintaan awal user: ${ctx.prompt}`);
  return { text: lines.join('\n'), ctx };
}

