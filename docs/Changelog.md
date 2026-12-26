---
tags: [helpurwork, changelog, obsidian]
tanggal: 2026-12-26
versi: 0.2.0
status: rilis-publik
---

# Changelog — HelpurWork

> [!info] Cara baca
> Semua rilis dicatat terbaru di atas. Format mengikuti Keep a Changelog dan penomoran SemVer.
> Sejak **0.2.0** dokumentasi ini bersifat **publik** (ikut di repo GitHub); yang di-ignore hanya
> `docs/.obsidian/`, berkas `.env`, dan data live.

Navigasi: [[Beranda]] · [[Arsitektur]] · [[Format-Skills]] · [[Panduan-Menjalankan]] · [[Catatan-Pengujian]]

---

## [0.2.0] — 2026-12-26 · Public demo release

### Added — Database demo SQLite (terpisah total dari MySQL live)

- **Dukungan dua driver database** (`backend/src/config.js`): `DB_DRIVER=mysql` (default environment live)
  atau `DB_DRIVER=sqlite` + `SQLITE_PATH=./data/demo.sqlite` untuk demo publik.
- **Adapter SQLite** (`backend/src/lib/dbDrivers/sqlite.js`, `better-sqlite3`): kontrak query dibuat sama dengan
  `mysql2/promise` (`[rows]` untuk SELECT, `[{ affectedRows, insertId }]` untuk tulis) sehingga seluruh query
  aplikasi tidak berubah. Dialek yang dijembatani: `DATE_FORMAT` ↔ `strftime`, `VERSION()/DATABASE()` ↔
  `sqlite_version()`, parameter `Date` → ISO-8601.
- **Skema demo** `backend/migrations/sqlite_demo_schema.sql` (idempoten) — `users`, `chat_sessions`,
  `chat_messages` (`seq` autoincrement), `user_warnings`, `ai_usage_logs`, `guardrail_logs`.
- **Seeder data dummy** `backend/src/lib/demoSeed.js` + script `npm run db:seed:demo`
  (`src/scripts/seedDemoSqlite.js`): membuat ulang `backend/data/demo.sqlite` dari nol berisi
  **1 akun admin demo**, **3 akun user demo** (1 banned), **3 dokumen final 100%** (DOCX proposal berkop +
  tanda tangan/stempel, PPTX 7 slide dengan transisi & animasi, XLSX 3 sheet dengan 21 sel rumus + Rupiah),
  **20 baris log pemakaian AI** (7 hari terakhir), **5 log guardrail** dan **5 peringatan user**.
  Dokumen dibangun lewat `normalizeDocumentPayload()` + `buildAgentChecklist()` milik aplikasi agar strukturnya
  identik dengan hasil agen asli.
- **Auto-seed saat start**: bila `DB_DRIVER=sqlite` dan tabel `users` masih kosong, `initDatabase()` mengisi
  data dummy otomatis (clone baru langsung bisa dipakai).
- **`src/scripts/checkDemoDatabase.js`**: pemeriksaan cepat isi database demo (jumlah tabel, kelengkapan
  dokumen, bebas placeholder merah, sebaran log AI 7 hari).

### Changed

- `.env.example` memakai `DB_DRIVER=sqlite` + `SQLITE_PATH=./data/demo.sqlite` sebagai default publik;
  kredensial MySQL diganti placeholder, `JWT_SECRET` diganti `change_this_secret`.
- `/api/stats` & `/api/health` melaporkan driver database aktif (`SQLite`/`MySQL`); pesan startup/eror backend
  menyesuaikan driver dan menyebut akun demo pada mode SQLite.
- `npm run db:setup` langsung keluar dengan panduan `npm run db:seed:demo` bila `DB_DRIVER=sqlite`.
- Migrasi MySQL tidak lagi menjalankan berkas berprefiks `sqlite_`.
- `.gitignore`: mengizinkan `backend/data/demo.sqlite`, meng-ignore `backend/data/*` lainnya (termasuk
  `store.json`), seluruh varian `.env`, serta `docs/.obsidian/`.
- `README.md` ditulis ulang sebagai halaman portofolio publik: badge, fitur, quick start tanpa MySQL,
  tabel akun demo, ringkasan API, panduan kontribusi, dan hak cipta Ayalna Inovasi Group.

### Security

- Audit pra-rilis: `.env` live, `store.json`, `node_modules`, `frontend/dist`, dan konfigurasi Obsidian
  dipastikan tidak ikut ter-commit; tidak ada API key/JWT secret/IP privat di berkas yang diunggah.
- Catatan pengujian internal tidak lagi memuat URL gateway LLM privat.

---

## [0.1.15] — 2026-12-26

### Added — Anti silent-fallback, validator kontrak output & observabilitas kegagalan AI

- **Validator kontrak output** (`backend/src/lib/outputValidator.js`): dijalankan sebelum dokumen hasil AI
  disimpan/dikirim. Memeriksa (1) **struktur sesuai format** (`xlsx → sheets[].rows`, `pptx → slides[]`,
  `docx → html`; payload format lain yang "menumpang" ditolak), (2) **nol placeholder merah**
  (`[ISI_MANUAL: …]`/`manual-placeholder`), (3) **kepatuhan "Tanpa Status dan Pengesahan"** — artefak
  tanda tangan/NIP/NIK/stempel dibersihkan otomatis (`stripSignatureArtifacts`), bila tetap tersisa kandidat
  DITOLAK, (4) **nominal user** wajib jadi basis perhitungan, (5) **`reply_message`** harus menyebut format +
  judul yang benar-benar dihasilkan (bila tidak → diganti ringkasan format deterministik).
- **Orkestrator generasi** (`backend/src/lib/finalGenerator.js`): `generateFinalWithAi()` + `reviseWithAi()` —
  retry **1×** dengan instruksi perbaikan JSON (`JSON_REPAIR_INSTRUCTION`), deteksi balasan terpotong
  (`finish_reason=length`), taksonomi kode kegagalan (`timeout`, `json_parse_error`, `truncated`,
  `validation_failed`, `provider_error`), dan **tidak pernah** mengembalikan dokumen dummy di mode live.
- **`POST /api/chat`, `/api/chat/plan`, `/api/chat/generate`**: semua jalur live kini membalas **`502`/`504`**
  dengan pesan bahasa Indonesia yang jelas + `retry: true` + `detail` alasan asli; pesan user yang gagal
  di-rollback, state dokumen lama tidak berubah, jawaban 6/6 tetap tersimpan.
- **Mode simulasi eksplisit**: setiap respons menyertakan `is_simulated` (`true` hanya bila `AI_API_KEY` kosong).
  Frontend menampilkan badge **Mode Simulasi** (header workspace + panel chat).
- **Frontend**: wizard mempertahankan jawaban 1–6 saat gagal, menampilkan tombol **Coba Generate Ulang 🔁**,
  kembali ke tab Obrolan di layar sempit, dan mengunci ulang input hanya selama request berjalan.
- **Observabilitas**: `recordAiFailure()` (telemetri) mencatat kegagalan terstruktur — `phase`, `session_id`,
  `doc_type`, `model`, `code`, `reason_code`, `finish_reason`, potongan pesan **tanpa API key**
  (`redactSecrets`). `/api/stats` menambah `metrics.aiSuccess/aiFailures/aiRetries` + `aiFailures.breakdown`,
  `/api/admin/ai-usage` menambah blok `runtime` (sukses vs gagal/retry + riwayat), dan tab **Usage AI** di
  `/admin` menampilkan panel "Kesehatan provider AI".
- **Verifikasi**: `backend/src/scripts/checkAntiFallback.js` (validator + retry + error jujur + redaksi rahasia),
  uji E2E mode live sukses, uji E2E provider rusak (502/504 tanpa dokumen palsu), dan uji E2E mode simulasi
  (`is_simulated: true`).

---

## [0.1.14] — 2026-12-26

### Fixed — Dokumen final tidak lagi jatuh ke data dummy (`Rp 22.650.000` + blok tanda tangan)

- **Akar masalah 1 — satu field gagal = semua jawaban dibuang** (`backend/src/lib/formatFlow.js`):
  `legacyAnswersFromPlan` dulu memvalidasi paket 10 slot lalu, bila ada satu slot gagal (mis. alamat instansi kosong),
  mengganti **seluruh** paket dengan `defaultLegacyAnswers()`. Paket darurat itu sendiri tidak lolos validasi
  (alamat kosong) sehingga hasil akhirnya selalu: jenis `laporan` + `panjang standar` → bank estimasi
  `tabel anggaran Rp 22.650.000` dan `penandatangan` `1` pihak. Kini ada `repairLegacyAnswers()` yang memperbaiki
  **per slot** saja, `defaultLegacyAnswers()` dijamin lolos `validateAnswers`, dan `kontak` instansi tidak lagi wajib.
- **Akar masalah 2 — nominal user diabaikan** (`backend/src/lib/finalDocument.js`): `parseRincian()` kini mengenali
  `Label: 107.000.000.000` (tanpa "Rp") sebagai **basis total**, daftar komponen tanpa nominal
  (`Pendapatan, Pengeluaran, Utang, Aset, Pajak`) sebagai `components`, dan `buildPlan()` memakai nominal user
  sebagai basis perhitungan utama: baris komponen dibuat dari daftar user (bobot turunan konsisten), baris
  `Pendapatan` = nominal user, baris total & kartu KPI menunjuk baris itu (`=F5`) sehingga total + terbilang
  selalu cocok dengan angka user. Mode estimasi pun ikut diskalakan ke nominal user bila disebut.
- **Akar masalah 3 — "Tanpa Status dan Pengesahan" dianggap 1 pihak**: `detectSignatureMode()` mengenali label/teks
  bebas ("tanpa", "tidak perlu", "data murni", "Disetujui/Dibuat Oleh") sehingga pilihan tanpa pengesahan tidak lagi
  dipaksa `.value` `'1'`. Untuk XLSX, blok pengesahan (nama/jabatan/NIP) hanya ditulis bila memang diminta; bila
  `none`, hanya satu baris pernyataan tanpa NIP/NIK/stempel.
- **Akar masalah 4 — balasan AI timeout lalu diganti diam-diam** (`backend/src/routes/chat.js`, `aiProvider.js`,
  `config.js`): fase generate final kini memakai anggaran token & timeout khusus (`AI_GENERATE_MAX_TOKENS` default
  8192, `AI_GENERATE_TIMEOUT_MS` default 180000) — pada pengujian live skenario Excel 2026, balasan AI butuh ±94 detik
  sehingga timeout lama (60 detik) selalu memicu fallback. Ditambah: retry 1x, deteksi balasan terpotong
  (`finish_reason=length`), `extractJson()` tahan code fence/teks pembuka/koma menggantung/fence terpotong, dan
  **tidak ada lagi penggantian diam-diam** — bila provider benar-benar gagal, endpoint mengembalikan `502` dengan
  alasan asli (status HTTP, kode, pesan) dan dokumen tidak disimpan. Balasan AI yang memuat placeholder atau memakai
  angka selain nominal user (`documentMentionsTotal`) ditolak lalu di-retry.
- **Pesan ringkasan mengikuti format** (`backend/src/lib/finalReply.js`): XLSX menyebut sheet + rumus + total,
  PPTX menyebut jumlah slide, DOCX menyebut naskah; blok tanda tangan/pengesahan hanya disebut bila diminta
  (balasan AI yang menyebut NIP/stempel saat user memilih "tanpa pengesahan" diganti pesan format).
- **Prompt** (`backend/src/ai/documentAgentPrompt.js`): aturan baru "NOMINAL USER = BASIS PERHITUNGAN UTAMA" dan
  "BLOK TANDA TANGAN/PENGESAHAN HANYA BILA DIMINTA", plus panduan `reply_message` per format.
- **Verifikasi**: `backend/src/scripts/checkScenarioExcel2026.js` (skenario Excel 2026: total
  `107.000.000.000`, komponen Pendapatan/Pengeluaran/Utang/Aset/Pajak, tanpa tanda tangan, bukan `22.650.000`).

---

## [0.1.13] — 2026-12-26

### Changed — Alur 3 tahap: pilih format → AI rencanakan 6 pertanyaan dinamis → dokumen final 100%

- **Tahap 1 (`choose_format`)**: setelah lolos guardrails, AI tidak lagi menebak format file. `POST /api/chat`
  mengembalikan `format_choices` berisi **3 kartu wajib** — Word (.docx), PowerPoint (.pptx), Excel (.xlsx) —
  yang dirender `frontend/src/components/FormatChooser.jsx` dengan tema Midcentury Touch.
- **Tahap 2 (`questions_ready`)**: endpoint baru `POST /api/chat/plan` menggabungkan prompt user + format terpilih +
  **skill template** format tersebut, lalu AI berpikir ulang dan menyusun **TEPAT 6 pertanyaan dinamis** (selalu
  dipaksa 6 oleh `normalizePlanQuestions`). Rencana disimpan di `document_json.plan` sehingga wizard tetap ada
  setelah reload. Bila AI live gagal, rencana lokal (`buildLocalQuestionPlan`) tetap dinamis & spesifik per format.
- **Tahap 3 (`complete`)**: `POST /api/chat/generate` menerima 6/6 jawaban (`{ value, custom }`), memetakan ke
  `legacyAnswersFromPlan` → generator deterministik (`buildFinalDocument`), dan/atau LLM live dengan skill format.
  Jawaban kurang satu pun ditolak `422`. Dokumen final dijamin nol `[ISI_MANUAL: ...]`, progress 100%.
- **Skill template permanen** `backend/src/ai/templateSkills.js`: hasil analisa mendalam berkas di
  `backend/src/ai/template` (2 bundel DOCX + 1 PDF surat keluar, 11 deck PPTX, 3 workbook XLSX) — penempatan &
  tata letak, pola data/rumus, palet warna, tipografi, serta transisi & animasi slide — disuntikkan per format lewat
  `buildSystemPrompt({ mode, docType })`. Berkas referensi **tidak diubah** dan tetap menjadi standar kualitas,
  bukan template kaku.
- **Prompt** (`backend/src/ai/documentAgentPrompt.js`): `AGENT_PROMPT_CORE` kini menjelaskan alur 3 tahap,
  `AGENT_PLANNER_PROMPT` baru memandu perencanaan 6 pertanyaan (slot per format, opsi cepat + input kustom),
  kontrak JSON menambah field `questions` dan fase `choose_format|questions_ready|complete|refinement`.
- **Frontend**: `QuestionnaireWizard` ditulis ulang untuk pertanyaan dinamis (chips + input kustom sesuai
  `inputType`, progress `Pertanyaan 1 dari 6`, tombol `← Sebelumnya` / `Lanjut →` / `Generate Dokumen Final ✨`);
  `Workspace` menangani 3 tahap + indikator *"AI sedang merencanakan struktur [Word/PowerPoint/Excel] terbaik
  untukmu…"*; `PreviewPanel` menampilkan kartu Tahap 1 & Tahap 2.
- **Verifikasi**: `backend/src/scripts/checkFormatFlow.js` (unit) + uji HTTP end-to-end mode simulasi
  (prompt → 3 kartu → 6 pertanyaan → final nol placeholder untuk docx/pptx/xlsx) — semua lulus.

---

## [0.1.12] — 2026-12-26

### Changed — Alur baru: Wizard 10 Pertanyaan Wajib → Dokumen Final 100% Lengkap (tanpa placeholder merah)

- **Alur lama (draf berlubang `[ISI_MANUAL: ...]`) dihapus dari jalur utama.** Permintaan valid tidak lagi
  menghasilkan draf setengah jadi: `POST /api/chat` kini mengembalikan `questionnaire.required = true` beserta
  definisi 10 pertanyaan, dan frontend menampilkan **QuestionnaireWizard** di panel kiri `/workspace`.
- **Guardrails tetap jalan lebih dulu**: pre-filter (`guardrails.js`) + klasifier LLM ringan
  (`GUARDRAIL_CLASSIFIER_PROMPT`, mode live) menilai permintaan sebelum wizard tampil. Pelanggaran tetap
  ditolak sopan, dicatat ke `guardrail_logs`, dan memicu `user_warnings` otomatis.
- **Perbaikan false positive guardrail**: "buat … program" (mis. *"Buat deck presentasi program literasi"*) tidak
  lagi dianggap permintaan kode; hanya diblokir bila ada kata teknis pemrograman.
- **10 pertanyaan wajib** (`backend/src/lib/questionnaire.js`, sumber tunggal untuk UI + AI): format file, jenis &
  tujuan, judul & tema, identitas instansi (kop), penerima & lokasi, kota/tanggal/nomor, gaya bahasa & visual,
  data kunci/nominal, panjang dokumen, serta penanda tangan + jabatan + NIP/NIK + stempel pemimpin.
  Validasi menolak jawaban tidak lengkap (`422` + `fields` per pertanyaan).
- **Endpoint baru `POST /api/chat/generate`**: menerima paket jawaban 10/10 → dokumen final (DOCX/PPTX/XLSX)
  disimpan `phase: complete`, `missing_placeholders: []`, checklist/progress 100%. Mode live memakai blok
  "PAKET JAWABAN WAJIB" di system prompt; mode simulasi/fallback memakai generator deterministik
  `backend/src/lib/finalDocument.js` (kop surat + garis ganda, metadata, penomoran I./A./1., tabel anggaran +
  terbilang, jadwal, blok tanda tangan, variasi layout PPTX + transisi/animasi, XLSX dengan banner, kartu KPI
  berrumus hidup, zebra/border, badge status, Rupiah).
- **Jaminan nol placeholder**: `cleanFinalCandidate()` mengganti sisa token dengan data jawaban atau jatuh ke
  dokumen deterministik; `hasResidualPlaceholder()` dipakai untuk memastikan hasil akhir bersih 100%.
- **Revisi lanjutan via chat**: `reviseFinalDocument()` (mode simulasi/fallback) menangani "2x lipat",
  "tambahkan slide …", "tambahkan bab …", dan "ganti judul menjadi …"; mode live memakai LLM dengan dokumen
  terbaru sebagai konteks.
- **UI**: komponen baru `frontend/src/components/QuestionnaireWizard.jsx` (progress bar tipis `1/10 → 10/10`,
  animasi halus, tombol `← Sebelumnya` / `Lanjut →`, tombol akhir `Generate Dokumen Final ✨` dengan aksen
  `#A25524` di Light Mode dan `#E8C9CF` + teks `#063737` di Dark Mode), tombol *Skip / Isi Nanti* dihapus dari
  `ChatPanel`, kartu kuesioner di `PreviewPanel`, indikator `100% Final • Siap Export` (olive) di `ChecklistPanel`,
  copy Landing & Workspace diperbarui.
- **Detail sesi** (`GET /api/sessions/:id`) kini menyertakan `questionnaire` (`required`, `total`, `questions`);
  riwayat sesi lama dengan draf ber-placeholder otomatis menampilkan wizard agar bisa dibuat ulang bersih.
- **Skrip verifikasi**: `backend/src/scripts/checkFinalDocument.js`, `checkGuardrails.js`, `checkExporters.js`.

---

## [0.1.11] — 2026-12-26

### Added — Standar dokumen resmi Indonesia + blok tanda tangan & stempel pemimpin

- **Aturan tata naskah baru di Global System Prompt** (`backend/src/ai/documentAgentPrompt.js`): setiap DOCX resmi
  (surat, permohonan, proposal, pengajuan dana, berita acara, SK, kontrak/MoU, laporan dinas, notulen) WAJIB memakai
  **kop surat** (teks tengah + placeholder `[LOGO]` di kiri), **garis ganda** `<hr class="kop-rule">`, **blok metadata**
  (Nomor/Lampiran/Perihal di kiri, kota & tanggal Indonesia di kanan, `Kepada Yth.` + `Dengan hormat,`), paragraf
  `text-align:justify`, penomoran hierarkis `I./II./A./B./1./2./a./b.`, tabel RAB dengan nominal `Rp 1.000.000`
  rata kanan + baris **Total** + **Terbilang**, dan **blok tanda tangan** `class="signature"` di akhir dokumen.
  Aturan placeholder merah (`[ISI_MANUAL: ...]`) tetap berlaku: dilarang mengarang nama, NIP/NIK, nomor surat, nominal,
  alamat, maupun tanggal.
- **Kontrak markup tanda tangan** (1 / 2 / 3 pihak): tabel tanpa garis dengan urutan label persetujuan → jabatan →
  ruang tanda tangan → kotak `class="stamp-box"` (`[Tanda Tangan & Stempel]`) untuk kolom pemimpin → nama terang
  `<u><strong>[ISI_MANUAL: Nama Lengkap …]</strong></u>` → `NIP/NIK`. Contoh 3 pihak memakai `colspan="2"` untuk baris
  Mengetahui/Menyetujui.
- **Sanitizer HTML** (`backend/src/lib/documentFormats.js`): mempertahankan class `kop`, `kop-rule`, `no-border`,
  `signature`, `stamp-box`, atribut `colspan`/`rowspan` pada sel, serta style `width` dan `vertical-align`.
  Dokumen berkop tidak lagi otomatis diberi blok sampul `<h1>` tambahan.
- **Exporter DOCX** (`backend/src/lib/exporters/htmlToDocx.js`): tabel borderless untuk kop/metadata/tanda tangan
  (semua border `none`, layout `fixed`, lebar kolom persen agar tidak bergeser di Word), sel multi-paragraf
  (`<p>&nbsp;</p>` menjadi ruang tanda tangan basah), `vertical-align`, `colspan`/`rowspan`, `hr.kop-rule` menjadi
  border **double**, dan `<p class="stamp-box">` menjadi kotak **dashSmallGap** abu-abu. Nama terang keluar sebagai run
  **bold + underline**; placeholder tetap merah dengan latar `FEE2E2`.
- **Live Preview** (`frontend/src/index.css`): kop & tabel tanda tangan tanpa garis/zebra, teks sel rata tengah,
  baris kosong menjaga tinggi ruang tanda tangan, garis ganda `hr.kop-rule`, dan kotak putus-putus `p.stamp-box`
  yang tetap bisa diedit/dihapus user di `DocxLiveEditor`.
- **Simulator/fallback** (`backend/src/lib/agentDrafts.js`): draf DOCX tanpa API key kini memakai struktur resmi yang
  sama (kop, metadata, penomoran I–VI, RAB + terbilang, tanda tangan 3 pihak), sehingga mode simulasi pun konsisten.
- **Snapshot refinement** (`compactDocumentForPrompt`): HTML DOCX panjang dipotong di **tengah** (maks. 12.000 karakter,
  kop di awal & blok tanda tangan di akhir selalu ikut terkirim ke AI) agar struktur resmi tidak hilang saat revisi.

## [0.1.10] — 2026-12-26

### Changed — UI polishing: Workspace compact, font Office lengkap, footer bersih

- **Kelengkapan Draf jadi compact progress bar** (`components/ChecklistPanel.jsx`): blok tinggi diganti strip tipis
  (`shrink-0`, `px-3 py-2`) berisi label `Kelengkapan Draf` + persentase, progress bar `h-1.5` (hijau `--ok` + aksen
  `--accent`), dan badge ringkas `0 terisi • 0 manual • 0 menunggu` + jumlah slot. Daftar slot/checklist detail kini
  **tertutup secara default** dan dibuka lewat tombol **Detail ▾** (`aria-expanded` + `aria-controls`; daftar
  `max-h-[24vh]` scroll) sehingga area chat AI Document Agent mendapat tinggi maksimal.
- **Dropdown font standar Microsoft Word / Office** (`components/live/editorUtils.js`, `EditorControls.jsx`,
  `DocxLiveEditor.jsx`, `PptxLiveEditor.jsx`): daftar font dipusatkan di `FONT_GROUPS` / `FONT_FAMILIES` — 26 font dalam
  5 grup: **Aplikasi** (Lexend, Shippori Antique B1) · **Sans-Serif** (Calibri, Aptos, Arial, Helvetica, Verdana, Tahoma,
  Trebuchet MS, Segoe UI, Century Gothic, Franklin Gothic Medium, Gill Sans, Lucida Sans Unicode) · **Serif** (Times New
  Roman, Cambria, Georgia, Garamond, Palatino Linotype, Book Antiqua, Baskerville) · **Monospace** (Courier New, Consolas,
  Lucida Console) · **Display & lainnya** (Impact, Comic Sans MS).
- **`ToolFontSelect`** baru di `EditorControls.jsx`: dropdown kustom (bukan `<select>`) dengan `max-h-64 overflow-y-auto`,
  header grup sticky, tiap opsi ditulis dengan *font-family*-nya sendiri sebagai preview, auto-scroll ke font aktif,
  tutup lewat klik luar / `Escape`, dan `onMouseDown` di-preventDefault agar seleksi di contentEditable tidak hilang.
  Dipakai bersama oleh toolbar `DocxLiveEditor` dan `PptxLiveEditor`.
- **Export tetap meneruskan font pilihan user**: DOCX (`htmlToDocx.js` → `TextRun.font` dari inline `font-family`) dan
  PPTX (`pptx.js` → `fontFace` pada `slideTextStyles` + run inline) — tanpa perubahan backend.
- **Footer bersih** (`components/Footer.jsx`): teks kode hex warna beserta titik warnanya dihapus, diganti
  `© 2026 Ayalna Inovasi Group. All rights reserved.` (stack di mobile, rata kiri-kanan di desktop, Light & Dark Mode).

## [0.1.9] — 2026-12-26

### Added — Landing Page publik, popup login, dan auto-resume prompt

- **Landing Page publik** `frontend/src/pages/Landing.jsx` di rute `/` (tanpa `<RequireAuth>`): badge
  *"AI Document Agent • DOCX • PPTX • XLSX"*, headline `Shippori Antique B1`, **hero composer** auto-resize
  (`Enter` kirim / `Shift + Enter` baris baru) + tombol **Buat Dokumen**, 3 chip inspirasi (DOCX / PPTX / XLSX),
  showcase mockup 3 format (DOCX callout + tabel + placeholder merah, PPTX slide 16:9 + badge transisi slideshow,
  XLSX RAB dengan `=SUM(...)` + badge status), **Cara Kerja 3 Langkah** (01/02/03), grid 4 keunggulan, dan CTA bawah
  (scroll ke composer atau buka `/workspace`). Memakai token **Midcentury Touch** + Light/Dark Mode yang sudah ada.
- **`AuthModal.jsx`**: popup Masuk/Daftar di atas Landing (overlay `backdrop-blur-sm`, animasi Framer Motion,
  `Escape` + klik backdrop + tombol X untuk menutup). Tab Masuk | Daftar, toggle lihat/sembunyi password,
  pesan error inline termasuk `ban_reason`, kotak info *"permintaanmu tersimpan"* dan label tombol
  **Masuk & Lanjutkan Prompt** / **Daftar & Lanjutkan Prompt** saat ada prompt tertunda.
- **`lib/promptHandoff.js`**: `setPendingPrompt` / `peekPendingPrompt` / `consumePendingPrompt` / `clearPendingPrompt`
  + `sessionTitleFromPrompt` untuk key `sessionStorage` **`helpurwork_pending_prompt`**.
- **Auto-resume di `Workspace.jsx`**: saat mount, prompt tertunda dikonsumsi (dihapus dari storage) dengan guard
  `useRef` anti double-submit StrictMode → `POST /api/sessions` (judul dari potongan awal prompt) →
  `navigate('/workspace/:id', { state: { initialPrompt } })` → `POST /api/chat` otomatis. Bila pembuatan sesi gagal,
  teks prompt dikembalikan ke kolom input workspace; bila pengiriman chat gagal, `ChatPanel` menerima
  `restoredDraft` sehingga teks kembali ke input chat. Keduanya disertai toast error — ketikan user tidak hilang.
- **Navbar** untuk user belum login: tombol **Masuk** dan **Daftar** (membuka modal); untuk user login tetap
  `Workspace` (aksen `#A25524`), `Admin` & `Stats Server` (role admin), nama user, dan `Logout`.

### Changed

- Rute `/` tidak lagi redirect ke `/workspace`; `/workspace`, `/workspace/:sessionId` tetap `RequireAuth` dan
  `/admin`, `/stats` tetap `AdminRoute`. `/login` dan `/register` dipertahankan sebagai fallback.
- `AgentLanding` di Workspace kini controlled (`draft` / `onDraftChange`) agar prompt bisa dipulihkan saat auto-resume gagal;
  judul sesi baru memakai potongan awal prompt.
- Tidak ada perubahan skema database SQL; guardrails, `/admin`, `/stats`, dan exporter tidak disentuh.

## [0.1.8] — 2026-12-26

### Changed — Refactor ke Pure AI Document Agent (DOCX · PPTX · XLSX) + Strict Guardrails

- **Paradigma baru**: aplikasi tidak lagi berbasis template/`skills.md`. AI merancang dan menyusun dokumen langsung
  dari nol untuk tiga ranah: **DOCX (Word)**, **PPTX (PowerPoint, termasuk transisi & animasi slideshow)**, dan
  **XLSX (Excel, termasuk rumus hidup & styling)**.
- **Global System Prompt** `backend/src/ai/documentAgentPrompt.js` (`AGENT_PROMPT_CORE`, `buildSystemPrompt()`,
  `AGENT_EXAMPLE_PROMPTS`) menggantikan `skillsLoader.js` + `skills/*.md`; `promptBuilder.js` kini hanya menyusun
  prompt global + snapshot state sesi + riwayat chat.
- **Alur 3 fase dipertahankan**: `DISCOVERY` (rekomendasi format + maksimal 2–3 pertanyaan klarifikasi, belum membuat draf)
  → `DRAFTING` (struktur dokumen dirancang sendiri, data belum ada ditulis `[ISI_MANUAL: Label]`) → `REFINEMENT`
  (2–3 placeholder merah per giliran, sinkron dua arah dengan `DocxLiveEditor`, `PptxLiveEditor`, `XlsxLiveEditor`).
- **UI workspace tanpa galeri template**: `/` redirect ke `/workspace`; landing workspace berisi satu kolom prompt +
  **3 kartu contoh ringan** (DOCX: *"Buat surat perjanjian kerja sama / proposal kegiatan"*, PPTX: *"Buat deck presentasi
  profil perusahaan / modul pelatihan"*, XLSX: *"Buat RAB proyek / laporan arus kas bulanan"*) + catatan guardrails.

### Added — Strict Guardrails (2 lapis), auto-log admin & auto-warning

- **Lapis 1 — pre-filter** `backend/src/lib/guardrails.js`: `prefilterUserMessage()` memeriksa pesan user **sebelum**
  LLM dipanggil (hemat token) untuk tiga kelas pelanggaran — `out_of_topic` (permintaan koding/script/di luar topik),
  `unsafe_command` (pola perintah berbahaya/destruktif & eksploitasi), `prompt_injection` (jailbreak / membocorkan instruksi).
  `DOC_INTENT_RE` menjaga pengecualian cerdas: permintaan **dokumen** bertopik IT tetap diizinkan, hanya permintaan
  **kodenya** yang ditolak. `softOffTopic()` juga dipakai sebelum LLM pada giliran pertama sesi live (`!hasDraft && userTurns <= 1`).
- **Lapis 2 — `guardrail_status`** pada system prompt: LLM wajib mengembalikan `allowed` / `blocked_oot` / `blocked_unsafe`;
  bila bukan `allowed`, AI menolak sopan & singkat dan **tidak** mengubah `document`, `checklist`, maupun `phase`.
- **Auto-log admin**: migrasi `backend/migrations/003_guardrail_logs.sql` menambah tabel `guardrail_logs`
  (`id`, `user_id`, `session_id`, `violation_type`, `user_prompt`, `ai_refusal_message`, `layer`, `created_at`).
  Hanya **menambah** tabel baru — data lama (`users`, `chat_sessions`, `chat_messages`, `user_warnings`, `ai_usage_logs`) utuh.
- **Auto-warning**: setiap pelanggaran otomatis INSERT 1 baris ke `user_warnings` (`admin_id: NULL`, pesan per jenis
  pelanggaran) dan respons `POST /api/chat` menyertakan properti `auto_warning` (id, message, violation_type, is_read,
  created_at) sehingga `WarningBanner` muncul real-time tanpa refresh. Tanpa auto-ban — blokir akun tetap manual oleh admin.
- **Endpoint admin baru** `GET /api/admin/guardrail-logs` (`requireAuth` + `requireAdmin`, support `search`, `violation_type`,
  `page`, `limit`) + `guardrailViolationCounts()` untuk chip jumlah per jenis.
- **Admin Dashboard**: tab **Log Guardrail / Pelanggaran** (`components/admin/GuardrailTab.jsx`) — tabel Waktu · Nama/Email User ·
  Jenis Pelanggaran (badge `#A25524` untuk `out_of_topic`, merah untuk `unsafe_command`/`prompt_injection`) · Isi Prompt User ·
  aksi cepat **Lihat User** & **Ban User**, dilengkapi pencarian, filter jenis, chip hitungan, dan pagination.
- **`/api/stats`**: metrik `metrics.guardrailLogs` + `agent.guardrails` ditampilkan juga di `/stats` dan `ServerTab`.
- **`/api/me/warnings`**: kini mencakup peringatan otomatis guardrail (selain peringatan manual admin).

### Fixed

- `POST /api/chat`: pesan off-topic ringan pada giliran pertama sesi live kini disaring pre-filter (tidak lagi memanggil LLM),
  sementara jawaban pendek di fase refinement tetap diteruskan ke LLM agar tidak salah diblokir.
- **Proxy Vite** (`frontend/vite.config.js`): saat backend mati, proxy kini membalas **503** dengan JSON
  `{ error: "Backend API belum berjalan di localhost:8787…", code: "BACKEND_OFFLINE" }` sehingga UI menampilkan
  penyebab yang jelas, bukan `"Permintaan gagal (500)"` tanpa keterangan.

### Docs

- `README.md`, `docs/Beranda.md`, `docs/Arsitektur.md` diperbarui ke arsitektur baru (tanpa `skills/`, dengan guardrails,
  `guardrail_logs`, dan tab admin baru); `docs/Format-Skills.md` ditandai sebagai arsip.

## [0.1.7] — 2026-12-25

### Added — Engine Visual Premium DOCX/PPTX/XLSX, Slideshow & Transisi PowerPoint

- **Palet bersama** `backend/src/lib/exporters/palette.js` — token *Midcentury Touch* (`#063737`, `#A25524`, `#808000`, `#E8C9CF`, `#F7F5F2`), fungsi `hexOf`/`tintOf`, dan `statusBadge()` untuk badge status (Selesai / Proses / Belum). Dipakai tiga exporter + preview.
- **DOCX (Word)**
  - `sectionsToHtml` kini menghasilkan blok sampul (`<h1>` + subjudul + `<hr>`), bab bernomor (`<h2>01 · …</h2>`), callout `<blockquote class="callout">` untuk blok KV/ringkasan, tabel ber-zebra, dan baris total bergaya.
  - `htmlToDocx`: `h1` → blok sampul (accent bar kiri 3pt + latar kertas lembut), `h2` → judul bab bergaris pemisah, `blockquote`/`.callout` → kotak callout (tabel 1 sel, latar `F7F5F2`, border kiri tebal aksen), `hr` → garis pemisah tipis, tabel → header solid `063737` + teks putih, zebra striping `FBF9F6`, angka rata kanan otomatis, baris `tfoot` bergaya total, `<span class="badge">` → badge blush, placeholder merah tetap mencolok.
  - `docx.js` blok sampul legacy ikut dirapikan (accent bar + divider).
- **PPTX (PowerPoint)**
  - Slide JSON mendapat field baru `layout` (`cover|split|cards|kpi|timeline|closing|content`), `transition` (`none|fade|slide-left|slide-up|zoom`), dan `animation` (`fade-in|rise-up|slide-in|pop`) — dinormalisasi di `documentFormats.normalizeSlides` (alias bahasa Indonesia/Inggris ikut diterima) sehingga tersimpan ke `document_json`.
  - `pptx.js`: renderer per layout (sampul gelap berornamen, split 2 kolom + kartu angka, grid kartu, KPI angka besar, timeline horizontal/vertikal, penutup terpusat, konten dengan panel + tabel PowerPoint asli), ekstraksi KPI otomatis dari pola `95% — Kepuasan Klien`, dan ekstraksi `<table>` menjadi `addTable` asli.
  - **Kanvas diperbaiki**: `pptx.layout` kini `LAYOUT_WIDE` (13.333 × 7.5 in). Sebelumnya `LAYOUT_16x9` hanya 10 × 5.625 in sehingga koordinat 13.333 in meluber keluar slide; seluruh ornamen dekoratif juga dijaga di dalam batas slide agar tampil di semua penampil.
  - **Transisi OOXML nyata**: modul baru `exporters/pptxTransitions.js` (`jszip`) menyuntikkan `<p:transition>` (`p:fade`, `p:push dir="l|u"`, `p:zoom dir="in"`) ke `ppt/slides/slideN.xml` sesuai urutan `p:sldIdLst`, pada posisi skema yang benar (setelah `p:clrMapOvr`, sebelum `p:timing`/penutup `p:sld`). Deck legacy mendapat `fade`.
  - **Slideshow interaktif** di Live Preview: `SlideshowOverlay.jsx` (overlay fullscreen 16:9, `AnimatePresence` + `SlideStage.jsx` untuk 7 layout, animasi elemen bertahap via `slideUtils.elementMotion`), navigasi `Space`/`→` lanjut, `←` kembali, `Home`/`End`, `Esc` keluar, indikator `n / total`.
  - `PptxLiveEditor`: dropdown **Layout**, **Transisi**, **Animasi** per slide (tersimpan ke `document_json`) + tombol **▶ Mulai Slideshow**; thumbnail menampilkan label layout.
- **XLSX (Excel)**
  - `xlsx.js` menulis banner judul 2 baris (merge + latar `#063737` + teks putih), baris **KPI dengan rumus hidup** (`=SUM(...)`, `=COUNT(...)`, `=AVERAGE(...)`) bila sheet belum memakai formula, header kolom solid, zebra striping, border tipis, freeze pane di bawah header, **badge warna** untuk kolom status, format `"Rp" #,##0` (termasuk konversi teks `Rp 1.500.000` → angka), lebar kolom auto-fit, `merges` dari dokumen (digeser mengikuti baris yang disuntikkan), `fullCalcOnLoad`, dan **pergeseran referensi formula** agar tetap menunjuk baris yang benar setelah banner/KPI disisipkan.
  - `XlsxLiveEditor` + `xlsxUtils.analyzeColumns/statusBadgeClass/formatRupiah`: header solid, zebra, badge status, dan tampilan Rupiah langsung di grid.
- **Prompt AI**: `promptBuilder.js` menambah blok **ATURAN VISUAL & EFEK (WAJIB)** (DOCX: sampul/callout/bab bernomor/tabel/badge; PPTX: layout + transisi + animasi + batas kata; XLSX: banner/KPI/merges/status/format Rupiah) serta schema `pptx.slides[].layout|transition|animation` dan `xlsx.sheets[].merges`.
- **Skills**: bagian **6. Panduan Visual** ditambahkan pada `skills/penawaran-it.md`, `skills/proposal-pengajuan-dana.md` (DOCX) dan `skills/proposal-event.md` (layout, transisi, animasi + contoh `pptx.slides`).
- **Frontend**: `slideUtils.js`, `SlideStage.jsx`, `SlideshowOverlay.jsx` (baru); `PreviewPanel` mengirim `design.accent` & judul dokumen ke editor PPTX; `index.css` menambah gaya blok sampul/callout/badge/divider DOCX dan header/zebra/badge XLSX; parser HTML kini mempertahankan `class="callout|badge"` + `border-left/padding/border-radius`.

### Changed

- `backend/package.json`: `jszip` ditambahkan sebagai dependensi langsung (dipakai injeksi `<p:transition>`).
- `documentFormats.normalizeSheets`: menyimpan `merges` (rentang `A1:F1`); `compactDocumentForPrompt` menyertakan `layout/transition/animation` + `merges` agar AI tidak menghapus pengaturan user.

---

## [0.1.6] — 2026-12-25

### Added — Discovery → Drafting → Refinement, Live Editor Office-like, Export XLSX

- **Navigasi Workspace**: tombol **Workspace** tampil di Top Navbar saat user login, CTA **Buka Workspace** di halaman Galeri,
  dan redirect setelah login/register diarahkan ke `/workspace`.
- **Fase percakapan AI**: `discovery → drafting → refinement → complete` disimpan di `document_json.phase`.
  Permintaan awal tidak lagi langsung memaksa template: AI merekomendasikan format, menanyakan pilihan
  Word/PPT/Excel + kebutuhan inti (maks. 3 pertanyaan), dan baru menyusun draf setelah format dikonfirmasi.
  `POST /api/sessions` kini memulai sesi dengan dokumen discovery kosong.
- **Looping placeholder merah**: setelah draf pertama, AI menanyakan 2–3 placeholder `[ISI_MANUAL: ...]` per giliran;
  user bisa menjawab lewat chat atau menggantinya langsung di Live Preview.
- **Structured JSON baru** di `POST /api/chat`: `phase`, `doc_type`, `reply_message`, `quick_options`, `checklist`,
  `missing_placeholders`, serta `document` bertipe (`docx.html`, `pptx.slides`, `xlsx.sheets`). Parser tetap toleran
  terhadap code fence / teks pembungkus dan memvalidasi ukuran data.
- **Live Preview interaktif**:
  - `DocxLiveEditor` — kertas A4 `contentEditable` dengan toolbar Undo/Redo, Heading, Font Family/Size,
    Bold/Italic/Underline/Strikethrough, warna teks & highlight, alignment, bullet/numbered list, dan tombol
    **Cari Placeholder Merah**.
  - `PptxLiveEditor` — kanvas 16:9 + thumbnail slide, tambah/duplikat/hapus slide, edit judul/isi langsung,
    toolbar font/format/warna/background/alignment.
  - `XlsxLiveEditor` — grid A/B/C × 1/2/3, edit sel (double-click/ketik), formula bar, toolbar gaya sel,
    tambah/hapus baris & kolom, tab sheet + Sheet Baru, evaluasi `=SUM(...)` / `=AVERAGE(...)`.
- **Auto-save dua arah**: endpoint baru `PATCH /api/sessions/:id/document` (terproteksi `requireAuth` + cek kepemilikan)
  dengan debounce 900 ms di frontend; checklist/progress ikut diperbarui saat placeholder merah diganti manual,
  dan `document_json` terbaru dikirim ulang bersama `POST /api/chat`.
- **Export nyata**:
  - `POST /api/export/docx` — konversi `document.docx.html` (bold/italic/underline/strike, font, size, warna, align, list, tabel) via `htmlToDocx`.
  - `POST /api/export/pptx` — konversi `document.pptx.slides` beserta `styles` (bgColor, titleStyle, bodyStyle).
  - `POST /api/export/xlsx` (baru, `exceljs`) — konversi `document.xlsx.sheets` beserta gaya sel & formula.
  - Semua endpoint export kini wajib token (`requireAuth`).

### Changed

- `backend/package.json`: tambah `exceljs` dan `node-html-parser`.
- `express.json` limit dinaikkan ke `4mb` untuk payload dokumen hasil edit manual.
- `backend/src/lib/promptBuilder.js` menegaskan aturan fase, guard discovery, pelestarian edit manual user, dan schema tiga tipe file.

---

## [0.1.5] — 2026-12-25

### Changed — database pindah ke MySQL

- **Driver MySQL**: `mysql2/promise` (connection pool) menggantikan `node:sqlite`. Semua fungsi `backend/src/lib/db.js` kini **async**;
  `lib/auth.js` (`authenticate`, `requireAuth`, `optionalAuth`), seluruh route, dan `seedAdmin` memakai `await`.
- **Env baru** di `backend/.env`: `DB_HOST` (127.0.0.1), `DB_PORT` (3306), `DB_USER` (`helpurwork`), `DB_PASSWORD`, `DB_NAME` (`helpurwork`),
  opsional `DB_POOL_SIZE`, `DB_SSL`, `DB_ADMIN_USER`/`DB_ADMIN_PASSWORD` untuk setup. `DATABASE_FILE` dihapus.
- **Skema MySQL** (`migrations/001_auth_history.sql`, `002_admin_dashboard.sql`): InnoDB + `utf8mb4_0900_ai_ci`, `CHAR(36)` UUID,
  `ENUM('user','admin')`/`ENUM('active','banned')`/`ENUM('user','assistant')`, `DATETIME(3)` UTC, kolom `JSON` untuk
  `checklist_json`/`document_json`, kolom `seq BIGINT AUTO_INCREMENT` di `chat_messages` sebagai urutan stabil (pengganti `rowid`),
  foreign key cascade/set null dipertahankan, index `(user_id, updated_at)`, `(session_id, seq)`, `(created_at)`.
- **Runner migrasi**: koneksi `multipleStatements` untuk tiap berkas, pencatatan di `schema_migrations`, dan `initDatabase()`
  dipanggil sebelum `app.listen` (gagal konek → pesan jelas + saran `npm run db:setup`).
- **`npm run db:setup`** (baru, di `backend`): membuat database + user aplikasi + grant (via `DB_ADMIN_USER`, default root),
  menerapkan migrasi, dan men-seed admin default. Idempoten.
- **`mysqlSecurityOptions`**: tanpa TLS memakai `allowPublicKeyRetrieval` agar `caching_sha2_password` MySQL 9 bekerja setelah
  restart/`FLUSH PRIVILEGES`; `DB_SSL=true` mengaktifkan TLS.
- `/api/stats` melaporkan layanan **Database MySQL** (`MySQL 9.x · host/db · jumlah user/sesi/pesan`); `dbHealth()` mengembalikan
  versi server & nama database.
- Syarat runtime diturunkan kembali ke **Node.js ≥ 20.19** (tidak lagi bergantung pada `node:sqlite`); file SQLite `backend/data/helpurwork.db`
  dihapus. `backend/data/store.json` (counter telemetri ringan) tetap dipakai.

### Catatan verifikasi

- Diuji pada MySQL 9.6 (Homebrew, `mysqld is alive`): `npm run db:setup` dari database kosong, lalu 53 pemeriksaan API
  (auth, sesi, chat, export, admin CRUD, warn/ban/unban, `ai-usage`, self-protection, isolasi antar-user) semuanya lulus;
  cascade `chat_messages` & `SET NULL` pada `ai_usage_logs` terverifikasi lewat query langsung.
- UI (Chrome headless): login admin → `/admin` (tabel user, tab Usage, tab Server menampilkan MySQL), user biasa chat di workspace
  (usage bertambah di MySQL), `/admin` & `/stats` tertolak 403, tanpa error konsol.

---

## [0.1.4] — 2026-12-25

### Added — Admin Dashboard

- **Skema admin** (`backend/migrations/002_admin_dashboard.sql`, dijalankan oleh runner migrasi baru berbasis tabel `schema_migrations`):
  kolom `users.role` (`user`/`admin`), `users.status` (`active`/`banned`), `users.ban_reason`, `users.banned_at`;
  tabel `user_warnings` (FK user cascade, admin set null) dan `ai_usage_logs` (user/session set null, token & durasi).
- **Seed admin default** dari env `ADMIN_EMAIL` / `ADMIN_PASSWORD` / `ADMIN_NAME` (`lib/seedAdmin.js`, dipanggil saat startup).
  Email yang sudah terdaftar sebagai user biasa **tidak** dipromosikan otomatis.
- **Middleware**: `requireAdmin` (403 untuk non-admin) dan penolakan akun `banned` di `requireAuth` **dan** `POST /api/auth/login`
  (403 + `code: ACCOUNT_BANNED` + `ban_reason`), sehingga token lama ikut ditolak.
- **`GET /api/stats`** kini `requireAuth + requireAdmin` (halaman `/stats` juga dijaga `AdminRoute`).
- **Endpoint admin** (`routes/admin.js`, semua `requireAuth + requireAdmin`):
  `GET/POST /api/admin/users` (search nama/email, filter role/status, pagination, agregat dokumen/token/warning),
  `PATCH/DELETE /api/admin/users/:id` (reset password opsional; larangan hapus/demote diri sendiri & admin terakhir),
  `POST /api/admin/users/:id/ban` (wajib `reason`), `POST /api/admin/users/:id/unban`,
  `POST/GET /api/admin/users/:id/warn(ings)`, `GET /api/admin/ai-usage?days=7|30` (ringkasan, harian, top user, per model).
- **Notifikasi user**: `GET /api/me/warnings` (belum dibaca) dan `PATCH /api/me/warnings/:id/read`.
- **Log pemakaian AI otomatis** di `POST /api/chat` (live maupun simulasi): model, prompt/completion/total token, durasi respons
  (`aiProvider` kini mengembalikan `promptTokens` & `completionTokens`).
- **Frontend**:
  - Navbar menampilkan **Admin** (`/admin`) dan **Stats Server** (`/stats`) hanya untuk role admin (plus badge kecil `admin`);
  - `AdminRoute` — user biasa yang membuka `/admin` atau `/stats` mendapat halaman **403 Akses Ditolak**;
  - `/admin` bertab: **Manajemen User** (search, filter status/role, tabel + modal Tambah/Edit, Ban, Warn + riwayat, Unban, Hapus),
    **Usage AI Statistic** (4 KPI, grafik harian 7/30 hari, top user, breakdown model), **Server Stats** (CPU/RAM/Disk/Uptime + status layanan);
  - `WarningBanner`: banner peringatan admin di atas halaman untuk user login + tombol **Mengerti**;
  - halaman `/login` menampilkan blok **Akun diblokir** berisi `ban_reason` (baik saat login ditolak maupun saat token lama ditolak).
- **Perbaikan loop navigasi**: guard (`RequireAuth`, `AdminRoute`) dan redirect di halaman Auth kini memakai effect satu kali
  (ref) alih-alih `<Navigate state={...}>` yang membuat objek state baru tiap render — sebelumnya memicu loop `replaceState`
  saat logout dari halaman yang dijaga/di dalam transisi `AnimatePresence`.

### Changed

- `/login` & `/register`: ornamen garis olive dan catatan kaki "Password di-hash …" dihapus agar halaman lebih bersih.
- `lib/userInput.js`: validasi nama/email/password dipakai bersama oleh route auth dan admin.
- `/api/stats` dan halaman `/stats` tidak lagi bisa diakses tamu; label navigasi "Status Server" → "Stats Server".

---

## [0.1.3] — 2026-12-25

### Added — autentikasi & riwayat dokumen

- **Database SQL (SQLite via `node:sqlite`)** di `backend/data/helpurwork.db`, skema dari `backend/migrations/001_auth_history.sql`:
  `users`, `chat_sessions`, `chat_messages` (FK `ON DELETE CASCADE`), index `(user_id, updated_at DESC)` dan `(session_id, created_at)`.
- **Autentikasi JWT**: `POST /api/auth/register` (validasi nama/email/password min. 6, hash `bcryptjs`), `POST /api/auth/login`,
  `GET /api/auth/me`; middleware `requireAuth` + `optionalAuth` di `lib/auth.js`; `JWT_SECRET` / `JWT_EXPIRES_IN` di `.env`
  (fallback dev secret + peringatan di log saat kosong).
- **Endpoint riwayat**: `GET/POST /api/sessions`, `GET/PATCH/DELETE /api/sessions/:id` — semua dibatasi ke `user_id` pemilik
  (upaya akses sesi orang lain → `404`).
- **`POST /api/chat` terproteksi & wajib `session_id`**: setiap giliran menyimpan pesan user, balasan asisten, `checklist_json`
  (status + nilai slot + `askedCount` agar mesin slot bisa lanjut setelah reload), `document_json`, `progress_percent`, judul
  otomatis dari topik dokumen, dan `updated_at`.
- **Frontend**: halaman `/login` & `/register` (kartu Midcentury di tengah layar, error inline, Light/Dark), `AuthContext`
  (token di `localStorage` `helpurwork-token` + verifikasi `/auth/me` saat refresh), guard `RequireAuth` untuk `/` dan `/workspace/*`,
  navbar menampilkan nama user + tombol Logout.
- **Sidebar riwayat collapsible** di workspace: tombol **+ Dokumen Baru**, grup Hari Ini / Kemarin / Lebih Lama, judul + nama
  template + mini progress bar (`#808000` saat 100%, `#A25524` saat berjalan), aksi Rename & Hapus (konfirmasi inline) saat hover,
  rail ringkas saat ditutup, dan drawer dengan backdrop di mobile. Klik item memuat ulang chat, checklist, dan Live Preview.
- Route workspace baru: `/workspace/:skillId/:sessionId` (buka riwayat) dan `/workspace/:skillId` (buat sesi baru otomatis).

### Changed

- `POST /api/export/:format` mengambil dokumen dari database hanya bila `sessionId` milik user yang login; exporter `.docx`/`.pptx` tidak berubah.
- `/api/stats` kini melaporkan **Database SQL (SQLite)** (jumlah user/sesi/pesan) dan menghitung sesi aktif dari tabel `chat_sessions`.
- `JsonStore` (`data/store.json`) tinggal menyimpan counter telemetri; sesi drafting tidak lagi ditulis ke sana.
- Syarat runtime naik ke **Node.js ≥ 24** (`package.json` root & backend) karena memakai `node:sqlite` tanpa flag.
- `frontend/src/lib/format.js`: helper `groupSessionsByDay()` dan `initialsOf()`; `frontend/src/lib/api.js` menambahkan header
  `Authorization` + penanganan `401` (bersihkan token, redirect `/login`).

### Catatan verifikasi

- Diuji end-to-end di Chrome headless (1440 / 768 / 390 px): register → redirect workspace, error inline (email terpakai,
  password salah), refresh mempertahankan sesi & riwayat, rename/hapus dari sidebar, logout + guard redirect, tanpa error konsol
  dan tanpa overflow horizontal.

---

## [0.1.2] — 2026-12-25

### Fixed — jalur AI live

- **`normalizeSection()` memakai `slugify` tanpa di-import** di `lib/document.js` → setiap balasan LLM sukses tetap gagal saat dinormalisasi (`slugify is not defined`) lalu jatuh ke simulator. Jalur simulasi tidak melewati fungsi ini, jadi bug hanya muncul di mode live. Import diperbaiki.
- **Draf pertama tidak lagi menandai semua slot `manual_red`**: `mergeChecklist(..., { firstTurn })` mengubah `manual_red → pending` pada giliran pertama (belum ada data yang di-skip), dan prompt sistem diperjelas soal perbedaan `pending` / `done` / `manual_red`. Progress kini mulai dari 0% yang benar.
- `log()` sekarang mencetak level `warn` ke terminal (`console.warn`), bukan hanya ke ring `/stats` — kegagalan provider langsung kelihatan di konsol server.

### Added — ketahanan provider

- **Retry + backoff** di `lib/aiProvider.js`: status `408/409/425/429/5xx/529` diulang hingga `AI_MAX_ATTEMPTS` (default 3) dengan jeda `AI_RETRY_BASE_MS × percobaan` (default 900 ms). Error autentikasi `401/403` tidak di-retry dan dilaporkan sebagai masalah `AI_API_KEY`.
- **Daftar model cadangan** lewat `AI_MODEL_FALLBACKS` (dipisah koma): model utama dicoba lebih dulu, lalu tiap cadangan; `modelCandidates()` dipakai di chat maupun tes koneksi.
- **Pesan kegagalan yang jujur**: response `/api/chat` kini membawa `meta.fallbackReason` (mis. `HTTP 429 · capacity_saturated`) + `meta.notice` yang menyebut penyebab aslinya, dan metadata pesan asisten menyimpan `fallbackReason`.
- **Tombol “Coba lagi dengan AI”** di workspace: banner `AI live gagal` (penyebab + tombol) muncul di atas panel chat; tombol memanggil `POST /api/chat { retry: true }`.
- **`POST /api/chat { retry: true }`**: membuang jawaban fallback terakhir dan mengulang giliran yang sama dengan AI live tanpa menduplikasi pesan user. Menolak `409` bila mode live tidak aktif, `404` bila sesi tidak ditemukan; bila sukses, `meta.mode` kembali `live` dan UI menampilkan toast “AI live berhasil membalas via …”.
- **`GET /api/ai/ping`** (`routes/ai.js`): tes koneksi model aktif (prompt mini, `maxAttempts: 1`, timeout ≤ 25 dtk) yang selalu membalas 200 `{ ok, model, latencyMs, candidates, error? }`; dipakai tombol **Tes koneksi AI** di `/stats`.
- `/stats` layanan AI kini menyebut jumlah model cadangan; `providerInfo()` mengekspos `fallbacks`; halaman `/stats` menampilkan daftar `cadangan: …`.

### Changed — konfigurasi

- `backend/.env.example`: menambahkan `AI_MODEL_FALLBACKS`, `AI_MAX_ATTEMPTS`, `AI_RETRY_BASE_MS`, dan mengembalikan default template (`AI_API_BASE_URL=https://api.openai.com/v1`, `AI_MODEL=gpt-4o-mini`) yang sempat tertimpa nilai lokal.
- `backend/.env` (konfigurasi lokal): `AI_MODEL=cx/gpt-6-luna` dengan `AI_MODEL_FALLBACKS=ali/deepseek-v4.1-flash,ant/claude-haiku-5-5` — keluarga `ant/claude-*` di gateway sedang `429 capacity_saturated` saat rilis ini dibuat.
- `config.ai` mengekspos `fallbacks`, `maxAttempts`, `retryBaseMs`.

> [!tip] Alur diagnosa yang dipakai
> `GET /api/stats` → `logs` menampilkan `Provider AI gagal (HTTP 429 · capacity_saturated …)`, `GET /api/ai/ping` untuk mengetes model tanpa memulai sesi, lalu pilih model sehat dari `GET /v1/models` gateway.

---

## [0.1.1] — 2026-12-25

### Changed — rebranding ke **HelpurWork**

- Nama aplikasi pada seluruh permukaan yang terlihat pengguna diganti menjadi **HelpurWork**:
  - judul & meta description halaman (`frontend/index.html`),
  - navbar (`Navbar.jsx`) dan footer (`Footer.jsx`),
  - teks langkah di galeri (`Gallery.jsx`),
  - banner/log server (`backend/src/server.js`) dan prompt sistem (`promptBuilder.js`: "aplikasi HelpurWork"),
  - metadata & footer berkas ekspor: `.docx` (`creator`, `description`, footer halaman) dan `.pptx` (`author`, `company`, `subject`, teks cover "Disusun dengan HelpurWork", footer slide).
- Kunci penyimpanan lokal ikut dinamai ulang: `helpurwork-theme` dan `helpurwork-session:<skillId>` (dokumentasi di [[Panduan-Menjalankan]] & [[Format-Skills]] sudah disesuaikan).
- Nama paket: `helpurwork-workspace`, `helpurwork-backend`, `helpurwork-frontend`; header respons ekspor menjadi `X-HelpurWork-Bytes`.
- Tag vault Obsidian (`helpurwork`) dan seluruh isi [[Beranda]], [[Arsitektur]], [[Panduan-Menjalankan]], [[Catatan-Pengujian]] diselaraskan.

> [!note] Tidak ada perubahan fungsional
> Logika drafting, aturan `skills.md`, ekspor `.docx`/`.pptx`, dan `/stats` tidak diubah — hanya identitas nama.

---

## [0.1.0] — 2026-12-25

Rilis awal yang bisa diuji penuh secara lokal: galeri template, workspace drafting iteratif,
ekspor `.docx` dan `.pptx`, serta halaman monitoring `/stats`.

### Added — Backend (`backend/src`)

- **Server Express 5 (ESM)** dengan CORS, `express.json({ limit: '1mb' })`, log request error, dan graceful shutdown (`store.flush()`). Berkas: `server.js`.
- **Loader skills** `lib/skillsLoader.js`: mem-parse frontmatter, tabel slot, guardrail, dan blok JSON blueprint dari tiap `skills/*.md`; cache berbasis mtime sehingga mengubah berkas `.md` langsung terbaca.
- **Mesin dokumen** `lib/document.js`:
  - placeholder baku `[ISI_MANUAL: Label]` + `placeholderFor()` / `hasPlaceholder()`;
  - `buildChecklist()` dan `computeProgress()` (`pending` / `done` / `manual_red`, `percent` & `resolvedPercent`);
  - parser nilai slot: `parseKvItems()` (pemisah `;` atau `:`), `parseListItems()`, `parseSignature()`, `parseTableValue()` (pemisah `|` / `;` / format bebas `"Konsumsi 150 porsi x 25000"`);
  - **hitung otomatis** kolom jumlah & total RAB hanya dari angka yang diberikan user;
  - `normalizeDocument()` + `ensurePlaceholders()` sebagai penjaga: slot yang belum selesai selalu memunculkan placeholder merah di dokumen.
- **Mesin simulasi slot-filling** `lib/simulator.js` (aktif saat `AI_API_KEY` kosong atau provider gagal): pertanyaan 2–3 slot per giliran, deteksi jawaban bernomor, jawaban berlabel (`Label: nilai`), `skip`/`belum ada` → `manual_red`, ekstraksi topik dari kalimat permintaan (`extractTopic`), derivasi subjudul dari isian `Nama Acara`/`Nama Kegiatan`, dan slot yang 3× ditanya otomatis ditandai `manual_red` agar loop tidak macet.
- **Klien AI** `lib/aiProvider.js`: kompatibel `[OI]` Chat Completions (`response_format: json_object`), `extractJson()` toleran terhadap code fence/teks pembuka, timeout via `AbortController`, estimasi token bila `usage` tidak tersedia.
- **Prompt builder** `lib/promptBuilder.js`: menyisipkan isi utuh `skills.md` + snapshot state sesi + format balasan wajib JSON.
- **Penyimpanan JSON** `lib/store.js`: sesi chat + counter statistik di `backend/data/store.json`, prune 60 sesi terakhir, `probe()` untuk uji tulis/baca layanan "Database".
- **Telemetri** `lib/telemetry.js`: counter AI/dokumen/ekspor, log ring 60 entri, sampler CPU 2 detik, RAM (`os.totalmem`), Disk (`fs.statfsSync`), `formatUptime()`.

### Added — API

| Metode | Endpoint | Fungsi |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Cek cepat server, mode AI, jumlah skills |
| `GET` | `/api/skills` | Daftar template dari folder `/skills/` |
| `GET` | `/api/skills/:id` | Detail template termasuk markdown mentah |
| `POST` | `/api/chat` | Giliran drafting: `{ skillId, sessionId?, message?, starter? }` |
| `POST` | `/api/export/docx` | Render `.docx` dari `{ document }` atau `{ sessionId }` |
| `POST` | `/api/export/pptx` | Render `.pptx` 16:9 (paginasi slide otomatis) |
| `GET` | `/api/stats` | Status layanan, resource, metrik AI, 10 log terakhir |

Respons `POST /api/chat` memuat `sessionId`, `reply`, `checklist`, `progress`, `document`, `messages`, dan `meta` (`mode`, `model`, `tokens`, `latencyMs`, `provider`).

### Added — Skills template (`skills/`)

- `skills/proposal-pengajuan-dana.md` — **wajib** sesuai prompt: 8 slot (6 wajib), `default_output: docx`, blueprint 7 bagian (Kop, Latar Belakang, Tujuan, Susunan Acara opsional, RAB bertotal, Penutup, Tanda Tangan).
- `skills/penawaran-it.md` — surat penawaran jasa IT (9 slot; rincian harga, timeline, syarat).
- `skills/proposal-event.md` — deck rencana event 16:9, `default_output: pptx` (8 slot; rundown + anggaran).
- Semua berkas memuat 5 bagian: metadata, daftar slot, guardrail, strict output schema, blueprint dokumen (lihat [[Format-Skills]]).

### Added — Frontend (`frontend/src`)

- **Tema Midcentury Touch** (`index.css`, `context/ThemeContext.jsx`): token CSS Light/Dark sesuai tabel prompt; toggle tersimpan di `localStorage` (`helpurwork-theme`); font `Lexend` (UI) dan `Shippori Antique B1` (display/angka besar) via Google Fonts.
- **Galeri `/`** (`pages/Gallery.jsx`): hero + form permintaan awal yang **mencocokkan prompt ke template** (`matchSkill`), tiga langkah cara kerja, dan grid kartu template dengan miniatur dokumen (`components/DocThumb.jsx`).
- **Workspace split-screen `/workspace/:skillId`** (`pages/Workspace.jsx`):
  - panel kiri: **progress bar animasi** + checklist status (`ChecklistPanel.jsx`) dan **panel chat** (`ChatPanel.jsx`) dengan tombol cepat *"Skip / Isi Nanti"* serta chip *"Isi cepat"* untuk label slot yang ditanyakan;
  - panel kanan: **Live Preview** (`PreviewPanel.jsx` + `DocumentView.jsx` + `RichText.jsx`) — halaman A4 atau slide 16:9, zoom otomatis agar pas panel (ResizeObserver), zoom manual ±;
  - toolbar: indikator jumlah *placeholder merah*, tombol **Export .docx** dan **Export .pptx**;
  - drawer **Lihat skills.md** (`SkillSheet.jsx`) untuk memeriksa aturan yang dipakai AI;
  - draf awal otomatis saat template dibuka; sesi dilanjutkan dari `localStorage` (`helpurwork-session:<skillId>`); tombol *Mulai ulang sesi*.
- **Halaman `/stats`** (`pages/Stats.jsx`): polling 7 detik, badge status (olive = Online, burnt sienna = High load/Degraded, merah = Offline), meter CPU/RAM/Disk, uptime & proses, 6 tile metrik AI/dokumen, dan 10 log terakhir.
- **Routing & shell**: React Router 7, navbar sticky dengan penanda aktif, footer palet, halaman 404, transisi halaman Framer Motion yang menghormati `prefers-reduced-motion`.

### Added — Ekspor

- **`.docx`** (`lib/exporters/docx.js`, library `docx` 9.x): A4 210×297 mm, margin 2 cm, judul `Shippori Antique B1`, isi `Lexend`, header tabel berwarna aksen template, baris zebra, baris total bergabung, footer nomor halaman, dan **placeholder merah** (`color DC2626`, `shading FEE2E2`).
- **`.pptx`** (`lib/exporters/pptx.js`, `pptxgenjs` 4.x): `LAYOUT_16x9`, cover gelap beraksen, chrome slide (label bagian, garis blush, nomor halaman), tabel dengan header berwarna + baris total, blok tanda tangan, pemenggalan slide untuk teks/tabel panjang, placeholder merah via run `color` + `highlight`.
- Nama berkas slug dari judul; unduhan dipicu di browser lewat `Blob` + `Content-Disposition`.

### Added — Dokumentasi lokal (vault ini)

- Vault Obsidian di folder `docs/`: [[Beranda]], [[Changelog]], [[Arsitektur]], [[Format-Skills]], [[Panduan-Menjalankan]], [[Catatan-Pengujian]].
- `README.md` di root proyek untuk cara install & menjalankan singkat.

### Fixed (selama pengembangan rintisan)

- Tabel markdown pada `skills/*.md` tidak boleh memuat karakter `|` di dalam sel — contoh format jawaban diubah memakai `;`.
- Pemisah `;` pada jawaban berlabel (`Nomor Surat: ... ; Hal: ...`) kini dipecah menjadi beberapa item KV (`kvSegments`).
- Jawaban multi-baris berlabel tidak lagi "menelan" label setelah baris pertama; blok tanda tangan menerima baris lanjutan `Kota/Tanggal/Jabatan/Nama`.
- Baris terstruktur (mengandung `;`/`|`) diarahkan ke slot tabel yang relevan walau slot itu sudah pernah terisi — memperbaiki kasus paste RAB setelah `skip`.
- `extractTopic` tidak lagi mengambil kalimat jawaban data sebagai subjudul dokumen.
- Uptime pada `/stats` tidak lagi ambigu (`13 mnt 33 dtk`, bukan `13d`).
- Judul kegiatan (subjudul) kini mengikuti isian `Nama Acara`/`Nama Kegiatan` pertama yang valid.
- Zoom pratinjau otomatis: slide 16:9 tidak lagi terpotong pada panel sempit (tampil ±85% di layar 1440 px).
- Kartu galeri: panggung miniatur bertinggi tetap (`h-56`) + lebar persentase, sehingga tinggi kartu seragam (461 px) dan tidak ada overflow horizontal di layar 390 px.

### Known limitations

- Mode **live** memerlukan endpoint OpenAI-compatible (`AI_API_BASE_URL`, `AI_API_KEY`, `AI_MODEL`); tanpa itu aplikasi berjalan di mode simulasi deterministik (bukan LLM).
- `.docx`/`.pptx` tidak menanam font — Word/PowerPoint memakai font pengganti bila `Lexend` / `Shippori Antique B1` belum terpasang di komputer pembuka.
- Paginasi slide memakai ambang jumlah baris/karakter, bukan pengukuran teks nyata.
- Penyimpanan sesi berupa berkas JSON tunggal; cocok untuk lokal, belum untuk multi-pengguna bersamaan.
- Rata-rata respons AI pada `/stats` dihitung dari semua giliran `/api/chat` (termasuk mode simulasi yang < 5 ms).

---

## Rencana berikutnya

- [ ] Mode streaming untuk balasan chat (SSE).
- [ ] Edit langsung di Live Preview → sinkron ke slot.
- [ ] Pemilihan model & batas token per sesi dari UI.
- [ ] Template tambahan: LPJ, surat resmi, laporan proyek.
- [ ] Ekspor PDF via mesin cetak browser.
