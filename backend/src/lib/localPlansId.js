import { clampText } from './text.js';
import { deriveTitleFromPrompt } from './questionnaire.js';

/**
 * Rencana 6 pertanyaan LOKAL dalam Bahasa Indonesia (bahasa default HelpurWork).
 *
 * Dipakai mode simulasi (AI_API_KEY kosong) dan saat AI live gagal, sehingga
 * wizard tetap terasa dinamis & spesifik per format. Struktur (slot + `value`
 * opsi) sengaja identik dengan versi Inggris di `formatFlow.js` supaya
 * pemetaan jawaban → generator deterministik tetap berjalan sama.
 */

const clean = (value, max = 240) => clampText(String(value ?? '').replace(/\s+/g, ' ').trim(), max);

const TITLE_OPTIONS_ID = {
  docx: [
    { value: 'auto', label: 'Sesuaikan otomatis dari permintaan awal saya' },
    { value: 'surat', label: 'Surat resmi — undangan, permohonan, pemberitahuan, surat pengantar' },
    { value: 'proposal', label: 'Proposal — kegiatan, kerja sama, pengajuan dana' },
    { value: 'laporan', label: 'Laporan / laporan kegiatan / notulen rapat' },
    { value: 'legal', label: 'Kontrak, MoU, berita acara, surat pernyataan, surat keputusan' },
  ],
  pptx: [
    { value: 'auto', label: 'Sesuaikan otomatis dari permintaan awal saya' },
    { value: 'pitch', label: 'Pitch deck / proposal investasi' },
    { value: 'company', label: 'Company profile / profil organisasi' },
    { value: 'laporan', label: 'Laporan eksekutif / paparan kinerja' },
    { value: 'pelatihan', label: 'Modul pelatihan / onboarding' },
  ],
  xlsx: [
    { value: 'auto', label: 'Sesuaikan otomatis dari permintaan awal saya' },
    { value: 'rab', label: 'Anggaran / rencana anggaran biaya proyek' },
    { value: 'keuangan', label: 'Laporan keuangan — arus kas, laba rugi, neraca, pajak' },
    { value: 'tracker', label: 'Tracker proyek / jadwal / timesheet' },
    { value: 'inventaris', label: 'Inventaris, stok, atau aset' },
  ],
};

const SENDER_OPTIONS_ID = [
  { value: 'perusahaan', label: 'Perusahaan / korporasi / PT' },
  { value: 'instansi', label: 'Instansi pemerintah / dinas / sekolah' },
  { value: 'organisasi', label: 'Organisasi / kepanitiaan / komunitas' },
  { value: 'pribadi', label: 'Perorangan / pribadi' },
];

const RECIPIENT_OPTIONS_ID = [
  { value: 'klien', label: 'Klien / mitra bisnis / sponsor' },
  { value: 'internal', label: 'Pimpinan internal / direksi' },
  { value: 'pemerintah', label: 'Instansi pemerintah / lembaga publik' },
  { value: 'umum', label: 'Masyarakat umum / peserta kegiatan / investor' },
];

const STYLE_OPTIONS_ID = [
  { value: 'formal', label: 'Formal & resmi', description: 'Bahasa baku, kop surat, penomoran I./A./1.' },
  { value: 'modern', label: 'Modern & profesional', description: 'Gaya korporat bersih, mudah dipindai.' },
  { value: 'ringkas_eksekutif', label: 'Ringkas & eksekutif', description: 'Langsung ke inti, 1–2 halaman.' },
  { value: 'kreatif', label: 'Kreatif & persuasif', description: 'Cocok untuk pitch dan sponsor.' },
];

const SIGNER_OPTIONS_ID = [
  { value: '1', label: '1 pihak — pimpinan/pengirim saja' },
  { value: '2', label: '2 pihak — pembuat dan penyetuju' },
  { value: '3', label: '3 pihak — pemohon, ketua, dan pimpinan penyetuju' },
  { value: 'none', label: 'Tanpa blok tanda tangan (pernyataan elektronik)' },
];


/** 6 pertanyaan dinamis Word (Bahasa Indonesia). */
export function docxQuestionPlanId(prompt = '') {
  const topic = clean(deriveTitleFromPrompt(prompt, ''), 120);
  return [
    {
      slot: 'title',
      title: 'Judul & Jenis Dokumen',
      question: topic
        ? `Dokumen Word jenis apa yang perlu kami susun untuk "${topic}"?`
        : 'Dokumen Word apa yang perlu kami buat, dan apa judul/topiknya?',
      hint: 'Pilihan cepat menentukan struktur dokumen (surat 1 halaman, proposal multi-bab, atau dokumen legal).',
      inputType: 'choice',
      options: TITLE_OPTIONS_ID.docx,
      allowCustom: true,
      customRequired: false,
      customLabel: 'Judul/topik khusus (opsional)',
      customPlaceholder: 'mis. Proposal Kerja Sama Pelatihan Literasi Digital 2026',
      maxLength: 200,
    },
    {
      slot: 'sender',
      title: 'Identitas Pengirim / Kop Surat',
      question: 'Siapa yang mengirim dokumen ini? Sertakan nama organisasi, alamat kop surat, dan kontak.',
      hint: 'Dipakai untuk kop surat (nama 13pt tebal + alamat + telepon/email) dan garis ganda di bawahnya.',
      inputType: 'choice',
      options: SENDER_OPTIONS_ID,
      allowCustom: true,
      customRequired: true,
      customLabel: 'Nama organisasi — alamat — telepon/email',
      customPlaceholder:
        'Nusantara Karya Mandiri, PT\nJl. Ahmad Yani No. 12, Kendari 93111\nTel. (0401) 123456 · info@nusantara.id',
      maxLength: 400,
    },
    {
      slot: 'recipient',
      title: 'Penerima, Kota & Tanggal',
      question: 'Dokumen ditujukan kepada siapa, dan di kota/tanggal berapa diterbitkan?',
      hint: 'Dipakai pada blok "Kepada:" dan metadata kanan atas "Kota, DD Bulan YYYY".',
      inputType: 'choice',
      options: RECIPIENT_OPTIONS_ID,
      allowCustom: true,
      customRequired: false,
      customLabel: 'Detail penerima, kota, tanggal, nomor dokumen (opsional)',
      customPlaceholder: 'Direktur PT Sinar Abadi · di Kendari · 26 Desember 2026 · Nomor 012/PROP/NKM/XII/2026',
      maxLength: 300,
    },
    {
      slot: 'content',
      title: 'Poin Penting & Nominal',
      question: 'Poin penting, lingkup, atau nominal anggaran apa yang wajib muncul di dokumen?',
      hint: 'Tulis satu poin per baris. Contoh: "Konsumsi peserta 50 porsi x Rp 35.000".',
      inputType: 'choice',
      options: [
        { value: 'estimasi', label: 'Gunakan estimasi angka realistis + tabel anggaran lengkap', description: 'AI menyusun tabel anggaran, total, dan nominal dalam huruf secara otomatis.' },
        { value: 'isi', label: 'Saya akan memberikan detailnya', description: 'Tulis poin/nominal di kolom di bawah.' },
        { value: 'narasi', label: 'Tanpa angka — tulis narasi lengkap', description: 'Teks kualitatif dengan indikator keberhasilan terukur.' },
      ],
      allowCustom: true,
      customRequired: false,
      customLabel: 'Detail poin/jadwal/nominal (opsional)',
      customPlaceholder: 'Konsumsi peserta 50 porsi x Rp 35.000\nHonorarium narasumber 2 orang x Rp 750.000\nSewa venue Rp 2.500.000',
      maxLength: 2000,
    },
    {
      slot: 'style',
      title: 'Gaya Bahasa & Panjang Dokumen',
      question: 'Gaya bahasa dan panjang halaman seperti apa yang Anda inginkan?',
      hint: 'Menentukan diksi, kepadatan bab, dan warna aksen dokumen.',
      inputType: 'choice',
      options: STYLE_OPTIONS_ID,
      allowCustom: true,
      customRequired: false,
      customLabel: 'Catatan gaya/panjang tambahan (opsional)',
      customPlaceholder: 'mis. ringkas 1 halaman, nada hangat, tambahkan tabel jadwal',
      maxLength: 240,
    },
    {
      slot: 'signer',
      title: 'Penandatangan & Stempel',
      question: 'Siapa yang menandatangani dokumen ini? Sertakan nama, jabatan, dan NIP/NIK.',
      hint: 'Blok tanda tangan dikunci di akhir dokumen: nama bergaris bawah, jabatan, NIP/NIK, dan ruang stempel pada kolom pimpinan.',
      inputType: 'choice',
      options: SIGNER_OPTIONS_ID,
      allowCustom: true,
      customRequired: true,
      customLabel: 'Nama lengkap, jabatan, NIP/NIK (satu pihak per baris)',
      customPlaceholder:
        'Andi Saputra, S.E. — Sekretaris Panitia — 19900101 202001 1 001\nDr. Budi Hartono, M.M. — Direktur Utama — 19750512 200501 1 002',
      maxLength: 500,
    },
  ];
}

/** 6 pertanyaan dinamis PowerPoint (Bahasa Indonesia). */
export function pptxQuestionPlanId(prompt = '') {
  const topic = clean(deriveTitleFromPrompt(prompt, ''), 120);
  return [
    {
      slot: 'title',
      title: 'Judul Deck & Pesan Kunci',
      question: topic
        ? `Pesan kunci apa yang harus ditonjolkan deck "${topic}" pada slide pembuka?`
        : 'Apa judul deck presentasi dan pesan kunci yang ingin disampaikan?',
      hint: 'Slide cover memuat eyebrow kapital, judul besar 2 baris, dan satu kalimat pesan kunci.',
      inputType: 'choice',
      options: TITLE_OPTIONS_ID.pptx,
      allowCustom: true,
      customRequired: false,
      customLabel: 'Judul deck & pesan kunci (opsional)',
      customPlaceholder: 'mis. KopiKini — jaringan mesin kopi pintar berbasis IoT',
      maxLength: 240,
    },
    {
      slot: 'audience',
      title: 'Pembicara & Audiens',
      question: 'Siapa pembicara/organisasi yang memaparkan, dan siapa target audiensnya?',
      hint: 'Dipakai pada slide profil, footer kontak, dan pemilihan istilah yang sesuai audiens.',
      inputType: 'choice',
      options: [
        { value: 'investor', label: 'Investor / pemberi dana / komite investasi' },
        { value: 'klien', label: 'Klien / calon mitra bisnis' },
        { value: 'internal', label: 'Internal — direksi, manajemen, karyawan' },
        { value: 'publik', label: 'Publik / peserta pelatihan / forum umum' },
      ],
      allowCustom: true,
      customRequired: true,
      customLabel: 'Nama pembicara/organisasi + target audiens',
      customPlaceholder: 'Nusantara Karya Mandiri, PT · Direktur Utama · audiens: Komite Investasi',
      maxLength: 300,
    },
    {
      slot: 'length',
      title: 'Jumlah Slide & Alur',
      question: 'Berapa panjang deck yang diinginkan, dan alur slide seperti apa?',
      hint: 'Standar 8 slide: cover → ringkasan KPI → 3–4 slide tematik → rencana aksi → penutup.',
      inputType: 'choice',
      options: [
        { value: 'ringkas', label: 'Ringkas — 5–7 slide', description: 'Cover, 3–4 slide inti, penutup.' },
        { value: 'standar', label: 'Standar — 8–10 slide', description: 'Cover, KPI, tematik, tabel, rencana aksi, penutup.' },
        { value: 'komprehensif', label: 'Lengkap — 12 slide atau lebih', description: 'Menambah analisis, risiko, dan roadmap.' },
      ],
      allowCustom: false,
      customRequired: false,
    },

    {
      slot: 'data',
      title: 'Data, KPI & Angka Kunci',
      question: 'Angka/KPI apa yang wajib ditonjolkan sebagai hero di slide?',
      hint: 'Contoh: "Realisasi anggaran 91,4%", "ROAS 4,8x", "jangkauan 18,4 juta".',
      inputType: 'choice',
      options: [
        { value: 'estimasi', label: 'Gunakan KPI & angka realistis yang diestimasi AI', description: 'AI menyusun angka yang konsisten dengan konteks presentasi.' },
        { value: 'isi', label: 'Saya akan memberikan angka kunci', description: 'Tulis KPI di kolom di bawah.' },
        { value: 'narasi', label: 'Tanpa angka — fokus narasi & capaian kualitatif' },
      ],
      allowCustom: true,
      customRequired: false,
      customLabel: 'KPI / angka kunci (opsional)',
      customPlaceholder: 'Realisasi anggaran 91,4% dari pagu Rp 1,84 T\nRealisasi fisik 88,7%\nPendapatan asli daerah 104,2% dari target',
      maxLength: 1200,
    },
    {
      slot: 'style',
      title: 'Gaya Visual & Mood Warna',
      question: 'Mood visual mana yang paling cocok untuk audiens Anda?',
      hint: 'Palet dari skill template: satu tinta gelap + satu aksen tegas + kertas lembut.',
      inputType: 'choice',
      options: [
        { value: 'teal', label: 'Teal korporat yang tenang', description: 'Latar kertas #F7F5F2, judul #063737, aksen #A25524.' },
        { value: 'rust', label: 'Rust hangat & ekspresif', description: 'Aksen #A25524 dominan untuk pitch kreatif.' },
        { value: 'olive', label: 'Olive institusional yang tenang', description: 'Aksen #808000 untuk paparan pemerintah/institusi.' },
        { value: 'emerald', label: 'Emerald premium', description: 'Kombinasi #063737 + #0F766E untuk brand korporat.' },
      ],
      allowCustom: true,
      customRequired: false,
      customLabel: 'Catatan gaya visual tambahan (opsional)',
      customPlaceholder: 'mis. minimalis, banyak ruang kosong, kartu bersudut bulat',
      maxLength: 200,
    },
    {
      slot: 'closing',
      title: 'Transisi, Animasi & Penutup',
      question: 'Efek transisi slide apa yang diinginkan, dan apa isi halaman penutup/kontak?',
      hint: 'Transisi & animasi dipetakan ke <p:transition> dan berfungsi di Slide Show maupun PptxLiveEditor.',
      inputType: 'choice',
      options: [
        { value: 'campuran', label: 'Rekomendasi AI — fade untuk cover/penutup, slide-left untuk konten, zoom untuk KPI', description: 'Animasi pop/slide-in/rise-up bertahap.' },
        { value: 'fade', label: 'Semua fade lembut', description: 'Paling tenang dan formal.' },
        { value: 'slide-left', label: 'Slide-left berurutan (push)', description: 'Terasa dinamis mengikuti alur cerita.' },
        { value: 'zoom', label: 'Zoom di setiap slide', description: 'Energik untuk pitch deck.' },
      ],
      allowCustom: true,
      customRequired: false,
      customLabel: 'Halaman penutup: kontak / call to action / contact person (opsional)',
      customPlaceholder: 'mis. founders@kopikini.id • Jakarta Selatan • sesi tanya jawab',
      maxLength: 300,
    },
  ];
}


/** 6 pertanyaan dinamis Excel (Bahasa Indonesia). */
export function xlsxQuestionPlanId(prompt = '') {
  const topic = clean(deriveTitleFromPrompt(prompt, ''), 120);
  return [
    {
      slot: 'title',
      title: 'Judul Laporan & Periode',
      question: topic
        ? `Judul dan periode apa yang harus dimiliki spreadsheet "${topic}"?`
        : 'Spreadsheet apa yang perlu kami buat — judul dan periode waktunya?',
      hint: 'Banner judul di baris 1, subtitle/periode di baris 2 pada setiap sheet.',
      inputType: 'choice',
      options: TITLE_OPTIONS_ID.xlsx,
      allowCustom: true,
      customRequired: false,
      customLabel: 'Judul & periode khusus (opsional)',
      customPlaceholder: 'mis. Anggaran Renovasi Gudang — Q4 2026',
      maxLength: 240,
    },
    {
      slot: 'owner',
      title: 'Organisasi / Pemilik Data',
      question: 'Organisasi, unit, atau proyek mana yang memiliki data ini?',
      hint: 'Muncul di subtitle banner dan blok "Disusun Oleh".',
      inputType: 'choice',
      options: SENDER_OPTIONS_ID,
      allowCustom: true,
      customRequired: true,
      customLabel: 'Nama organisasi/unit/proyek + lokasi',
      customPlaceholder: 'Nusantara Karya Mandiri, PT · Divisi Operasional · Kendari',
      maxLength: 300,
    },
    {
      slot: 'columns',
      title: 'Komponen / Kolom Data',
      question: 'Komponen, kategori, atau kolom penting apa yang harus ada di sheet?',
      hint: 'Contoh: "Uraian, Volume, Satuan, Harga Satuan, Jumlah, Status".',
      inputType: 'choice',
      options: [
        { value: 'standar', label: 'Gunakan komponen standar untuk jenis laporan ini', description: 'AI menyusun kolom, uraian, dan baris data secara lengkap.' },
        { value: 'isi', label: 'Saya akan menentukan komponennya sendiri', description: 'Tulis daftar komponen di kolom di bawah.' },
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
      hint: 'Semua total memakai rumus langsung (=SUM, =AVERAGE, =COUNT, =IF) dan format mata uang "Rp "#,##0.',
      inputType: 'choice',
      options: [
        { value: 'estimasi', label: 'Estimasi realistis otomatis + rumus lengkap', description: 'AI mengisi data, total, KPI, dan nominal dalam huruf.' },
        { value: 'isi', label: 'Saya akan memberikan angkanya sendiri', description: 'Tulis nominal/komponen bernilai di kolom di bawah.' },
        { value: 'formula', label: 'Biarkan angka kosong — hanya struktur & rumus', description: 'Rumus tetap aktif, angka dasar diisi 0.' },
      ],
      allowCustom: true,
      customRequired: false,
      customLabel: 'Catatan skala data / mata uang (opsional)',
      customPlaceholder: 'mis. nominal rupiah, tanpa PPN, skala puluhan juta',
      maxLength: 600,
    },
    {
      slot: 'sheets',
      title: 'Jumlah Sheet & Ringkasan KPI',
      question: 'Berapa sheet yang dibutuhkan, dan perlukah ringkasan KPI di sheet pertama?',
      hint: 'Ringkasan selalu memuat KPI: jumlah item, rata-rata, total, plus "Dalam huruf".',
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
      title: 'Status, Badge & Blok Persetujuan',
      question: 'Apakah perlu kolom status berwarna dan blok persetujuan/penanggung jawab?',
      hint: 'Nilai status standar: SELESAI/DIBAYAR (hijau), BERJALAN/MENUNGGU (kuning), BELUM DIMULAI/TERLAMBAT (merah).',
      inputType: 'choice',
      options: [
        { value: '2', label: 'Ya — kolom status + "Disetujui Oleh" & "Disusun Oleh"' },
        { value: '1', label: 'Ya — kolom status + satu penanggung jawab' },
        { value: 'none', label: 'Tanpa blok persetujuan (data mentah)' },
      ],
      allowCustom: true,
      customRequired: false,
      customLabel: 'Nama penanggung jawab, jabatan, NIP/NIK (opsional)',
      customPlaceholder: 'Disetujui: Dr. Budi Hartono, M.M. — Direktur Utama\nDisusun: Rina Lestari — Staf Keuangan',
      maxLength: 400,
    },
  ];
}

