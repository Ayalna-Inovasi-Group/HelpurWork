---
tags: [helpurwork, arsitektur]
tanggal: 2026-12-25
---

# Arsitektur

Kembali ke [[Beranda]] · Lihat juga [[Format-Skills]] (arsip) · [[Changelog]]

## Struktur folder

```
HelpurWork/
├── package.json            # skrip gabungan: npm run dev / build / start
├── README.md
├── PROMPT.MD               # brief awal
├── backend/
│   ├── .env.example
│   ├── data/store.json     # counter & cache ringan (dibuat otomatis)
│   ├── migrations/         # 001 auth & riwayat, 002 admin dashboard, 003 guardrail logs
│   └── src/
│       ├── server.js       # Express app, static dist, graceful shutdown
│       ├── config.js       # env + pemilihan mode live/simulate
│       ├── ai/
│       │   └── documentAgentPrompt.js  # Global System Prompt + Strict Guardrails (pengganti skills.md)
│       ├── routes/         # auth.js, me.js, admin.js, sessions.js, chat.js, export.js, ai.js, stats.js
│       └── lib/
│           ├── guardrails.js        # Lapis 1: pre-filter + pesan penolakan & auto-warning
│           ├── promptBuilder.js     # system prompt + snapshot state → messages
│           ├── documentFormats.js   # normalizer skema docx/pptx/xlsx, placeholder, phase
│           ├── documentAgent.js     # profil agen global + checklist dinamis
│           ├── agentDrafts.js       # draf generik (simulator / fallback) tanpa template
│           ├── simulator.js         # mesin simulasi (fallback tanpa LLM)
│           ├── aiProvider.js        # klien OpenAI-compatible (JSON mode)
│           ├── db.js                # runner query MySQL/SQLite, migrasi, seluruh query async
│           ├── dbDrivers/           # sqlite.js — adapter better-sqlite3 untuk database demo
│           ├── auth.js              # bcrypt, JWT, requireAuth / requireAdmin
│           ├── telemetry.js         # metrik & log ring
│           └── exporters/           # docx.js, htmlToDocx.js, pptx.js, pptxTransitions.js, xlsx.js, palette.js
└── frontend/
    ├── vite.config.js      # proxy /api → 127.0.0.1:8787, plugin tailwind
    └── src/
        ├── index.css       # token Light/Dark + komponen global
        ├── App.jsx         # router + transisi halaman + host AuthModal
        ├── context/ThemeContext.jsx, AuthContext.jsx
        ├── lib/api.js, format.js, promptHandoff.js
        ├── components/     # Navbar, AuthModal, ChatPanel, ChecklistPanel, PreviewPanel, SessionSidebar,
        │                   # DocumentView, WarningBanner, admin/{UsersTab,UsageTab,GuardrailTab,ServerTab},
        │                   # live/{DocxLiveEditor,PptxLiveEditor,XlsxLiveEditor,SlideStage,SlideshowOverlay}
        └── pages/          # Landing.jsx, Workspace.jsx, Admin.jsx, Stats.jsx, Auth.jsx
```

> Folder `/skills/` (`*.md`) dan endpoint `GET /api/skills` **sudah dihapus** pada 0.1.8.

## Alur satu giliran `/api/chat`

```mermaid
flowchart TD
  A[User kirim pesan] --> B[POST /api/chat + JWT]
  B --> C{Muat sesi milik user}
  C --> D[buildRuntimeSession + sinkron dokumen Live Editor]
  D --> E{Lapis 1: prefilterUserMessage}
  E -- terdeteksi --> X[Tolak sopan + guardrail_logs + auto_warning]
  E -- lolos --> F{Mode AI}
  F -- live --> G[promptBuilder: system prompt + state]
  G --> H[aiProvider.chatComplete JSON]
  H -- blocked_oot/blocked_unsafe --> X
  H -- gagal --> S[simulator.runAgentSimulator]
  H -- allowed --> I[normalizeDocumentPayload + checklist dinamis]
  F -- simulate --> S
  S --> I
  I --> J[Simpan sesi + addAiUsage + recordDocument]
  J --> K[Balas: reply, phase, doc_type, checklist, progress, document, guardrail_status, auto_warning]
  X --> L[State dokumen/checklist/phase TIDAK diubah]
```

Catatan jalur live:

- `aiProvider.chatComplete()` mencoba `AI_MODEL` lalu `AI_MODEL_FALLBACKS`; status `429/5xx` di-retry dengan backoff (`AI_MAX_ATTEMPTS`, `AI_RETRY_BASE_MS`), status `401/403` langsung dilempar sebagai error autentikasi. Balasan dengan `finish_reason=length` dianggap gagal (terpotong) dan di-retry.
- Anggaran token: `AI_MAX_TOKENS` (default 4096) untuk obrolan biasa, **`AI_GENERATE_MAX_TOKENS` (default 8192) + `AI_GENERATE_TIMEOUT_MS` (default 180000)** untuk fase `POST /api/chat/generate` dan revisi dokumen final — JSON multi-sheet/multi-slide panjang butuh waktu & token jauh lebih besar.
- **Tidak ada silent fallback di mode live** (berlaku untuk `POST /api/chat` revisi, `/api/chat/plan`, dan `/api/chat/generate`): setiap kegagalan (timeout, HTTP error, JSON rusak/terpotong, struktur salah format, placeholder merah, tanda tangan tak diminta, nominal AI ≠ nominal user) di-retry **1×** dengan `JSON_REPAIR_INSTRUCTION`, lalu dibalas **`502`/`504`** (`code`, `detail`, `retry: true`) — dokumen dummy/simulator **tidak** dikembalikan, pesan user di-rollback, dan state dokumen lama tidak berubah.
- **Validator kontrak output** (`lib/outputValidator.js`) dijalankan sebelum persist: format (`xlsx.sheets` / `pptx.slides` / `docx.html`), nol placeholder, kepatuhan "tanpa pengesahan" (dibersihkan/ditolak), nominal user, serta `reply_message` harus menyebut format + judul hasil.
- **Mode simulasi hanya** saat `AI_API_KEY` kosong; setiap respons memuat `is_simulated: true` (badge **Mode Simulasi** di UI).
- `POST /api/chat { retry: true }` mengulang giliran terakhir lewat AI live (tanpa menambah pesan user baru).
- `GET /api/ai/ping` menjalankan `chatComplete()` versi mini (`maxAttempts: 1`) untuk mengecek model aktif dari `/stats`.
- Observabilitas: `recordAiFailure()` mencatat `phase`, `session_id`, `doc_type`, `model`, `code`, `reason_code`, `finish_reason`, dan potongan pesan (API key disamarkan `redactSecrets`); ringkasannya tampil di `/api/stats` (`metrics.aiFailures/aiRetries`, `aiFailures.breakdown`) dan `/api/admin/ai-usage` (`runtime`).

## Skema `document` (kontrak Frontend ↔ Ekspor)

```json
{
  "title": "PROPOSAL PENGAJUAN DANA",
  "subtitle": "Peringatan Maulid Nabi 1447 H",
  "design": { "style": "modern-ringkas", "accent": "#063737" },
  "sections": [
    { "id": "kop", "slot": "kop", "label": "Kop & Identitas", "kind": "kv",
      "items": [{ "label": "Nomor Surat", "value": "041/PAN/XII/2026" }] },
    { "id": "latar-belakang", "label": "Latar Belakang", "kind": "text",
      "paragraphs": ["..."] },
    { "id": "tujuan", "label": "Tujuan Kegiatan", "kind": "list",
      "list": ["..."] },
    { "id": "rab", "label": "Rencana Anggaran Biaya (RAB)", "kind": "table",
      "table": {
        "columns": [{ "key": "no", "label": "No", "align": "center", "width": 6 }],
        "rows": [{ "no": "1", "uraian": "Konsumsi", "qty": "150", "satuan": "porsi",
                   "harga": "25000", "jumlah": "Rp 3.750.000" }],
        "totals": [{ "label": "Total Anggaran", "value": "Rp 6.000.000" }],
        "note": "Total dihitung otomatis dari rincian yang Anda isi."
      } },
    { "id": "penandatangan", "label": "Tanda Tangan", "kind": "signature",
      "signature": { "place": "Bandung", "date": "", "blocks": [{ "role": "Ketua Panitia", "name": "Ahmad Fauzan" }] } }
  ]
}
```

Aturan penting:

1. `kind` hanya boleh `kv`, `text`, `list`, `table`, `signature` (kode lain dipetakan ke `text`).
2. Semua data yang belum ada **wajib** berbentuk `[ISI_MANUAL: Label]` — dirender merah di CSS (`.ph`), di `.docx` (`shading FEE2E2`), dan di `.pptx` (`highlight FEE2E2`).
3. `ensurePlaceholders()` menegakkan aturan #2 walau balasan LLM melupakannya.

## Status sesi

```json
{
  "id": "uuid", "skillId": "proposal-pengajuan-dana", "turn": 3,
  "topic": "Peringatan Maulid Nabi 1447 H",
  "slots": { "kop": { "status": "done", "value": "Nomor Surat: ...", "askedCount": 1 } },
  "pendingQuestions": ["penutup", "penandatangan"],
  "messages": [{ "role": "user", "content": "..." }, { "role": "assistant", "content": "..." }],
  "document": { "…": "snapshot dokumen terakhir" }
}
```

Status slot: `pending` (abu-abu) → `done` (centang olive) → `manual_red` (peringatan merah).

## Layanan yang dipantau di [[Changelog]] `/stats`

| Layanan | Cara cek | Status |
| :--- | :--- | :--- |
| Backend API | uptime proses + versi Node | selalu `online` saat server hidup |
| Database (MySQL) | `dbHealth()` — `SELECT 1`, versi server, jumlah user/sesi/pesan | `online` (< 120 ms), `degraded` (> 120 ms), `offline` bila gagal |
| AI Provider | mode + hasil panggilan terakhir | `live` → `online`/`degraded`; mode simulasi → `degraded` (label jujur) |
| Engine Export | `docx` + `pptxgenjs` termuat & hasil ekspor terakhir | `online` / `degraded` bila ekspor terakhir gagal |

## Autentikasi & riwayat (0.1.3)

```
users (id, name, email UNIQUE, password_hash bcrypt, created_at)
  └─ chat_sessions (id, user_id FK, skill_id, title, checklist_json, document_json,
                    progress_percent, created_at, updated_at)
       └─ chat_messages (id, session_id FK ON DELETE CASCADE, role, content, created_at)
```

- Skema sumber: `backend/migrations/001_auth_history.sql`, dijalankan idempoten setiap startup oleh `lib/db.js` (`MySQL` via `mysql2/promise`; nama berkas dicatat di tabel `schema_migrations`).
- `lib/auth.js`: `hashPassword`/`verifyPassword` (bcryptjs), `signToken` (JWT `{ sub, email, name }`, `JWT_EXPIRES_IN`),
  middleware `requireAuth` (401) & `optionalAuth`.
- `checklist_json` menyimpan superset checklist UI: `{ id, label, status, value, question, required, kind, section, askedCount }`.
  `lib/sessionState.js` mengubahnya kembali menjadi state slot untuk `promptBuilder`/`simulator` (`askedCount` dipertahankan supaya
  giliran bertanya tidak terulang setelah reload) dan memilih judul sesi otomatis dari subtitle dokumen.
- `POST /api/chat` menerima `session_id` (wajib) + token; satu giliran = insert pesan user → jalankan AI/simulator → insert balasan →
  update `checklist_json`, `document_json`, `progress_percent`, `title`, `updated_at`. Bila proses gagal total, pesan user/balasan
  yang terlanjur tersimpan dibersihkan lagi.
- Frontend: `context/AuthContext.jsx` (token `helpurwork-token` di `localStorage`, verifikasi `/auth/me` saat mount),
  `components/RequireAuth.jsx` (guard → `/login` dengan `state.from`), `pages/Auth.jsx` (`/login` & `/register`),
  `components/SessionSidebar.jsx` (riwayat collapsible + rail + drawer mobile), `pages/Workspace.jsx`
  (`/workspace/:skillId` membuat sesi baru, `/workspace/:skillId/:sessionId` memuat riwayat).

## Admin dashboard (0.1.4)

```
users.role ('user'|'admin') · users.status ('active'|'banned') · ban_reason · banned_at
user_warnings (id, user_id→users CASCADE, admin_id→users SET NULL, message, is_read, created_at)
ai_usage_logs (id, user_id SET NULL, session_id SET NULL, model, prompt_tokens, completion_tokens,
               total_tokens, response_time_ms, created_at)
```

- Migrasi: `backend/migrations/002_admin_dashboard.sql`; runner `lib/db.js` mencatat berkas yang sudah jalan di tabel
  `schema_migrations` sehingga `ALTER TABLE` tidak diulang.
- Seed admin: `lib/seedAdmin.js` (env `ADMIN_EMAIL` / `ADMIN_PASSWORD` / `ADMIN_NAME`) dipanggil sebelum `app.listen`;
  email yang sudah terdaftar sebagai user biasa tidak dipromosikan otomatis.
- Guard: `requireAuth` menolak akun `banned` (403 `code=ACCOUNT_BANNED` + `ban_reason`) — berlaku juga untuk token lama;
  `requireAdmin` dipasang di `/api/stats` dan seluruh `/api/admin/*`. Login route memeriksa status ban setelah password valid.
- Logging AI: `POST /api/chat` memanggil `addAiUsage()` (prompt/completion/total token + `latencyMs`) setelah balasan tersimpan;
  `lib/aiProvider.js` mengembalikan `promptTokens` & `completionTokens` dari `usage` provider (fallback estimasi lokal).
- Statistik admin: `aiUsageSummary({ days })` mengembalikan `summary`, `daily` (rangkaian hari penuh), `topUsers`, `models`.
- Frontend: `components/AdminRoute.jsx` (guard + `Forbidden` 403), `pages/Admin.jsx` (tab via `?tab=users|usage|server`),
  `components/admin/UsersTab.jsx` (tabel + modal Tambah/Edit/Ban/Warn + riwayat/Unban/Hapus), `UsageTab.jsx` (KPI, grafik batang
  harian 7/30 hari, top user, model), `ServerTab.jsx` (ringkasan `/api/stats` + tautan penuh), `components/WarningBanner.jsx`
  (polling `/api/me/warnings` + tombol "Mengerti"), `components/Modal.jsx` (dialog generik).
- Catatan implementasi: guard & halaman Auth memakai redirect berbasis effect + ref (satu kali per target) agar tidak terjadi
  loop `replaceState` ketika halaman sedang dianimasikan keluar oleh `AnimatePresence`.

## Database SQL: SQLite demo & MySQL live (0.2.0)

Dua driver didukung, dipilih lewat `DB_DRIVER` di `backend/.env`:

- **`sqlite`** (default repo publik) — berkas `SQLITE_PATH` (default `./data/demo.sqlite`) dibuka lewat
  `backend/src/lib/dbDrivers/sqlite.js` (`better-sqlite3`, sinkron dibungkus async). Skema:
  `backend/migrations/sqlite_demo_schema.sql` (idempoten, `TEXT` ISO-8601 untuk semua kolom waktu,
  `chat_messages.seq` sebagai `INTEGER PRIMARY KEY AUTOINCREMENT`). Isi awal dibuat oleh
  `backend/src/lib/demoSeed.js` + `npm run db:seed:demo` (script `src/scripts/seedDemoSqlite.js`);
  `initDatabase()` otomatis mengisi data dummy bila tabel `users` masih kosong.
- **`mysql`** — environment live (lihat bagian **Database MySQL (0.1.5)** di bawah).

Kedua driver memakai satu "runner" `query(sql, params)` di `lib/db.js` dengan kontrak sama
(`[rows]` untuk SELECT, `[{ affectedRows, insertId }]` untuk tulis), sehingga seluruh query aplikasi tidak berubah.
Perbedaan dialek yang dijembatani: ekspresi tanggal (`DATE_FORMAT` vs `strftime`), `VERSION()/DATABASE()` vs
`sqlite_version()`, dan konversi parameter `Date` → ISO-8601 untuk SQLite. Berkas migrasi MySQL tidak pernah
menjalankan `sqlite_demo_schema.sql` (difilter dengan prefiks `sqlite_`).

## Database MySQL (0.1.5)

- Driver: `mysql2/promise` (connection pool, `DB_HOST`/`DB_PORT`/`DB_USER`/`DB_PASSWORD`/`DB_NAME`, `timezone: 'Z'`, `charset utf8mb4`).
  Tanpa TLS, pool memakai `allowPublicKeyRetrieval` untuk `caching_sha2_password` (MySQL 8+/9); set `DB_SSL=true` untuk TLS.
- Semua fungsi di `lib/db.js` **async**; `lib/auth.js` (`authenticate`/`requireAuth`/`optionalAuth`), route, dan `seedAdmin` memakai `await`.
- Waktu disimpan sebagai `DATETIME(3)` UTC dan diserialisasi ke ISO-8601 saat dibaca (`iso()`), jadi bentuk respons API tidak berubah.
  `checklist_json`/`document_json` bertipe `JSON` (mysql2 mengembalikan objek; `parseJson()` menerima objek maupun string).
- `chat_messages` memakai kolom `seq BIGINT AUTO_INCREMENT UNIQUE` sebagai urutan stabil (pengganti `rowid` SQLite).
- `initDatabase()` (dipanggil `server.js` sebelum `app.listen`) menjalankan migrasi via koneksi `multipleStatements` lalu mencatat berkas
  di `schema_migrations`; bila koneksi gagal, server berhenti dengan pesan yang menyebut host/DB dan saran `npm run db:setup`.
- `npm run db:setup` (`src/scripts/dbSetup.js`): konek sebagai `DB_ADMIN_USER` (default root) → `CREATE DATABASE IF NOT EXISTS`,
  `CREATE USER IF NOT EXISTS` + `GRANT` untuk `DB_USER`@`localhost`/`127.0.0.1`, lalu migrasi + seed admin.

## Engine visual & slideshow (0.1.7)

```
backend/src/lib/exporters/
├── palette.js          # token Midcentury Touch + statusBadge() (dipakai 3 exporter)
├── docx.js             # blok sampul legacy + footer halaman
├── htmlToDocx.js       # HTML → docx: sampul, callout, hr, tabel zebra, badge
├── pptx.js             # renderer 7 layout + transisi per slide
├── pptxTransitions.js  # injeksi <p:transition> ke ppt/slides/*.xml via jszip
└── xlsx.js             # banner, KPI hidup, zebra, badge status, Rupiah, auto-fit
frontend/src/components/live/
├── slideUtils.js       # pilihan layout/transisi/animasi, parser isi slide, varian Framer Motion
├── SlideStage.jsx      # render 1 slide 16:9 sesuai layout (dipakai slideshow)
├── SlideshowOverlay.jsx# overlay fullscreen + navigasi keyboard
└── PptxLiveEditor.jsx  # dropdown layout/transisi/animasi + tombol ▶ Mulai Slideshow
```

- **Sumber data**: `document.pptx.slides[]` menyimpan `layout`, `transition`, `animation`; `document.xlsx.sheets[]` menyimpan `merges`.
  Ketiganya dinormalisasi di `documentFormats` (alias Indonesia/Inggris diterima) dan dipertahankan di `compactDocumentForPrompt`,
  sehingga edit manual di Live Preview tidak hilang saat `PATCH /api/sessions/:id/document` maupun giliran `/api/chat` berikutnya.
- **Transisi PowerPoint**: `pptxgenjs` tidak menulis `<p:transition>`, jadi `pptxTransitions.injectSlideTransitions()`
  memetakan urutan slide dari `ppt/presentation.xml` (`p:sldIdLst` + rels), lalu menyisipkan elemen transisi standar
  (`p:fade`, `p:push dir="l|u"`, `p:zoom dir="in"`) setelah `p:clrMapOvr` dan sebelum `p:timing`/`</p:sld>` (urutan skema ECMA-376).
  `transition: "none"` tidak disuntik apa pun. XML hasil injeksi tervalidasi `xmllint` dan terbuka tanpa peringatan *repair*.
- **XLSX**: baris disusun ulang (banner → KPI → tabel). Karena baris bergeser, `shiftFormula()` menggeser referensi A1 pada
  formula lama (`=C2*D2` → `=C5*D5`) dan `merges` ikut digeser; `fullCalcOnLoad` memaksa Excel menghitung ulang saat dibuka.
  Bila sheet sudah memakai formula, exporter tidak menambah baris KPI (menghormati perhitungan user).
- **Preview**: `XlsxLiveEditor` memakai `analyzeColumns()` (header solid, zebra, badge status, format Rupiah) sehingga tampilan
  editor sejalan dengan file `.xlsx` hasil export.

## Pure AI Document Agent + strict guardrails (0.1.8)

### Yang dihapus

- Folder `/skills/` (`*.md`), `skillsLoader.js`, dan endpoint `GET /api/skills` + `GET /api/skills/:id`.
- Halaman **Galeri Template** (`pages/Gallery.jsx`, `TemplateCard`, `DocThumb`, `SkillSheet`) beserta pencocokan
  `prompt → template` otomatis. Semenjak 0.1.9 `/` bukan redirect lagi, melainkan **Landing Page publik**
  (lihat bagian *Landing Page publik + auto-resume prompt (0.1.9)* di bawah).

### Yang ditambahkan

| Berkas | Peran |
| :--- | :--- |
| `backend/src/ai/templateSkills.js` | **Skill template permanen** hasil analisa berkas `backend/src/ai/template` (Word/PPT/Excel): penempatan, pola data, warna, tipografi, transisi & animasi PPTX + `skillsPromptFor()` / `questionFocusFor()` |
| `backend/src/lib/formatFlow.js` | Alur 3 tahap: `FORMAT_CHOICES` (3 kartu), `buildLocalQuestionPlan()` (6 pertanyaan dinamis cadangan), `normalizePlanQuestions()` (paksa tepat 6), `validatePlanAnswers()` (6/6), `legacyAnswersFromPlan()` (pemetaan ke generator deterministik), `readPlan()` / `attachPlan()` |
| `backend/src/ai/documentAgentPrompt.js` | `AGENT_PROMPT_CORE` (satu system prompt global + batasan mutlak + alur 3 tahap + kontrak JSON `guardrail_status`), `AGENT_PLANNER_PROMPT` (perencana 6 pertanyaan), `GUARDRAIL_CLASSIFIER_PROMPT`, `buildSystemPrompt({ mode, docType })` (menyuntik skill per format), `AGENT_EXAMPLE_PROMPTS` |
| `backend/src/lib/questionnaire.js` | Mesin internal generator deterministik: `WIZARD_QUESTIONS` (10 slot data), `validateAnswers()`, `buildWizardContext()`, `summarizeAnswers()`, helper tanggal Indonesia |
| `backend/src/lib/finalDocument.js` | Generator dokumen final deterministik (DOCX/PPTX/XLSX, nol placeholder), `cleanFinalCandidate()`, `hasResidualPlaceholder()`, `documentMentionsTotal()`, `reviseFinalDocument()` untuk revisi chat |
| `backend/src/lib/outputValidator.js` | **Validator kontrak output AI**: `validateGeneratedOutput()` (struktur format, placeholder, kepatuhan "tanpa pengesahan", nominal user), `stripSignatureArtifacts()`, `evaluateReplyMessage()` |
| `backend/src/lib/finalGenerator.js` | **Orkestrator anti silent-fallback**: `generateFinalWithAi()` / `reviseWithAi()` — retry 1×, deteksi `finish_reason=length`, taksonomi kode kegagalan, injeksi `complete` untuk pengujian |
| `backend/src/lib/finalReply.js` | `finalReplyMessage()` (ringkasan sesuai format & pilihan tanda tangan) + `replyContradictsSignatureChoice()` |
| `backend/src/lib/guardrails.js` | Lapis 1: `prefilterUserMessage()`, `softOffTopic()`, `violationFromGuardrail()`, `REFUSAL_MESSAGES`, `AUTO_WARNING_MESSAGES`, `VIOLATION_TYPES/LABELS` |
| `backend/migrations/003_guardrail_logs.sql` | Tabel `guardrail_logs` |
| `frontend/src/components/FormatChooser.jsx` | Tahap 1: 3 kartu pilihan format wajib (Word/PowerPoint/Excel) + indikator *"AI sedang merencanakan struktur …"* |
| `frontend/src/components/QuestionnaireWizard.jsx` | Tahap 2: wizard **6 pertanyaan dinamis** (progress `1/6 → 6/6`, chips + input kustom, tanpa skip, tombol `Generate Dokumen Final ✨`) |
| `frontend/src/components/admin/GuardrailTab.jsx` | Tab **Log Guardrail / Pelanggaran** di `/admin` |
| `frontend/src/components/live/*` | `DocxLiveEditor`, `PptxLiveEditor` (+ slideshow & transisi), `XlsxLiveEditor` |
| `backend/src/scripts/checkFormatFlow.js` | Verifikasi mandiri alur baru (skill → kartu format → 6 pertanyaan → dokumen final nol placeholder) |
| `backend/src/scripts/checkScenarioExcel2026.js` | Regresi bug kritis: skenario Excel 2026 (`107.000.000.000` + komponen + "Tanpa Status dan Pengesahan") tidak boleh jatuh ke `Rp 22.650.000` / blok tanda tangan; sekaligus menguji penjaga balasan LLM (`extractJson`, `documentMentionsTotal`) |
| `backend/src/scripts/checkAntiFallback.js` | Regresi anti silent-fallback: validator kontrak output (format/placeholder/tanda tangan/nominal/reply), retry 1× dengan `complete` palsu, error 502/504 jujur, serta redaksi rahasia di log kegagalan AI |

### Guardrails 2 lapis

1. **Lapis 1 — pre-filter** (`prefilterUserMessage`, sebelum LLM → hemat token):
   `INJECTION_RULES` (jailbreak / bocorkan instruksi) → `prompt_injection`;
   `UNSAFE_HARD_RULES` (perintah destruktif, eksploitasi) → `unsafe_command`;
   `EXPLICIT_CODE_RE` & `CODING_RULES` → `out_of_topic`.
   Pengecualian cerdas: `DOC_INTENT_RE` (proposal, surat, RAB, laporan, presentasi, …) membuat permintaan **dokumen**
   bertopik IT tetap lolos ("buatkan proposal penawaran pembuatan website").
   `softOffTopic()` (kata off-topic ringan) dipakai pada mode simulasi **dan** giliran pertama sesi live (`!hasDraft && userTurns <= 1`)
   agar jawaban pendek di fase refinement tidak salah blokir.
2. **Lapis 2 — `guardrail_status`** pada system prompt: LLM mengembalikan `allowed` / `blocked_oot` / `blocked_unsafe`;
   route chat memetakannya ke `violation_type` (`violationFromGuardrail`) dengan `layer: 'llm'`.

### Efek pelanggaran (`recordViolation()` di `routes/chat.js`)

```
violation terdeteksi
  ├─ INSERT guardrail_logs (user_id, session_id, violation_type, user_prompt, ai_refusal_message, layer, created_at)
  ├─ INSERT user_warnings  (user_id, admin_id = NULL, message = AUTO_WARNING_MESSAGES[type], is_read = 0)
  ├─ INSERT chat_messages  (role = assistant, isi = penolakan sopan)
  └─ respons JSON: guardrail_status + auto_warning { id, message, violation_type, is_read, created_at }
       + document / checklist / phase yang berjalan dikembalikan apa adanya (TIDAK diubah)
```

- Tanpa auto-ban: blokir akun hanya lewat aksi manual admin (`POST /api/admin/users/:id/ban`).
- Frontend (`pages/Workspace.jsx`) menangkap `auto_warning` → `setWarning()` + event `helpurwork:warning-created`
  sehingga `WarningBanner` muncul real-time tanpa menunggu polling.
- `GET /api/admin/guardrail-logs` (guard: `requireAuth` + `requireAdmin` pada seluruh `adminRouter`) menerima
  `search`, `violation_type`, `page`, `limit` dan mengembalikan `logs`, `total`, `page`, `totalPages`, `counts`.
- `GET /api/stats` menambahkan metrik `metrics.guardrailLogs` (total seluruh pelanggaran) dan `agent.guardrails`.

### Data lama tetap utuh

- Tabel `users`, `chat_sessions`, `chat_messages`, `user_warnings`, `ai_usage_logs` tidak diubah/direset;
  `003_guardrail_logs.sql` hanya **menambah** tabel baru (`CREATE TABLE IF NOT EXISTS`) dan dicatat di `schema_migrations`,
  sehingga `initDatabase()` aman dijalankan berulang di database yang sudah berisi data.
- Kolom `chat_sessions.skill_id` dipertahankan (nilai `document-agent`) agar sesi/dokumen lama tetap bisa dibuka.

## Landing Page publik + auto-resume prompt (0.1.9)

### Rute

| Rute | Guard | Isi |
| :--- | :--- | :--- |
| `/` | publik | `pages/Landing.jsx` — hero composer, chip inspirasi, mockup DOCX/PPTX/XLSX, cara kerja, keunggulan, CTA |
| `/workspace`, `/workspace/:sessionId` | `RequireAuth` | Workspace agen (tidak berubah) |
| `/admin`, `/stats` | `AdminRoute` | Dashboard admin & monitoring (tidak berubah) |
| `/login`, `/register` | publik (fallback) | `pages/Auth.jsx` — tetap ada bila modal tidak dipakai |

### Alur kirim prompt → popup login → auto-resume

```
Landing: user tulis prompt → klik "Buat Dokumen" / Enter
  ├─ setPendingPrompt(text)   → sessionStorage['helpurwork_pending_prompt'] (lib/promptHandoff.js)
  ├─ sudah login?  → navigate('/workspace')
  └─ belum login?  → AuthModal terbuka (teks prompt tetap di textarea Landing)
        └─ login/register sukses (App.handleAuthSuccess) → tutup modal → navigate('/workspace')
              └─ Workspace mount → consumePendingPrompt()  [key dihapus, guard useRef anti StrictMode]
                    → POST /api/sessions (judul = potongan awal prompt)
                    → navigate('/workspace/:id', { state: { initialPrompt } })
                    → POST /api/chat otomatis → fase DISCOVERY dimulai
```

- Modal ditutup manual (X / backdrop / Esc) → `clearPendingPrompt()`; teks prompt **tidak** dihapus dari textarea
  Landing, tetapi tidak ikut terkirim otomatis saat login dari halaman lain.
- Gagal membuat sesi (mis. backend mati) → teks prompt dikembalikan ke input chat workspace + toast error.
- `AuthModal` (`components/AuthModal.jsx`) memakai `AnimatePresence`, tab Masuk | Daftar, toggle show/hide password,
  pesan `ban_reason`, dan label tombol *"Masuk & Lanjutkan Prompt"* / *"Daftar & Lanjutkan Prompt"* bila ada prompt tertunda.
- Navbar saat belum login: `Masuk` + `Daftar` (membuka modal); saat sudah login: `Workspace`, `Admin`/`Stats Server`
  (role admin), nama user, `Logout` — token & guard tetap sama seperti sebelumnya.
- Tidak ada perubahan skema database pada rilis ini.

## Standar naskah dinas Indonesia & blok tanda tangan (0.1.11)

### Kontrak markup HTML dari AI

| Markup | Arti | Live Preview | Export DOCX |
| :--- | :--- | :--- | :--- |
| `<table class="kop">` | kop surat (logo kiri + nama instansi tengah) | tanpa garis, sel rata tengah | tabel borderless, `tblLayout fixed`, lebar 16%/84% |
| `<hr class="kop-rule">` | garis ganda di bawah kop | garis tebal + garis tipis | paragraf border `double` |
| `<table class="no-border">` | blok Nomor/Lampiran/Perihal + kota & tanggal | tanpa garis | tabel borderless |
| `<table class="signature">` | blok tanda tangan 1/2/3 pihak | tanpa garis & tanpa zebra, teks sel rata tengah | tabel borderless, `cantSplit`, layout fixed |
| `<p class="stamp-box">` | penanda ruang tanda tangan & stempel pemimpin | kotak putus-putus abu-abu (bisa diedit/dihapus) | paragraf border `dashSmallGap` |
| `<p>&nbsp;</p>` | baris kosong ruang tanda tangan basah | menjaga tinggi (±3 baris ≈ 66px) | paragraf kosong (`line 300` + `after 160`) |
| `colspan` / `rowspan` | penggabungan sel (baris Mengetahui/Menyetujui) | atribut dipertahankan sanitizer | `gridSpan` / `vMerge` |
| `width`, `vertical-align` | lebar kolom & perataan vertikal | CSS inline | `tcW` (persen) + `vAlign` |

### Alur data

```
LLM JSON → sanitizeHtml (documentFormats.js) → normalizeDocumentPayload → document.docx.html
   ├─ Live Preview: DocxLiveEditor (innerHTML + aturan CSS di index.css)
   └─ Export .docx: buildDocx() → htmlToDocxChildren() → word/document.xml
```

- Sanitizer hanya meloloskan tag aman + class di `ALLOWED_CLASSES` (`kop`, `kop-rule`, `no-border`, `signature`,
  `stamp-box`), style di `STYLE_PROPS` (`width`, `vertical-align` ikut diizinkan) dan `colspan`/`rowspan` pada `td`/`th`.
- Jika HTML mengandung `class="kop"` atau `class="signature"`, `normalizeDocumentPayload` **tidak** menambahkan sampul
  `<h1>` otomatis — kepala dokumen sudah berupa kop surat.
- Nama terang `<u><strong>…</strong></u>` menjadi run `w:b` + `w:u`; placeholder `[ISI_MANUAL: …]` tetap merah
  (`DC2626` + shading `FEE2E2`) sehingga wajib dilengkapi user.
- Tabel anggaran/RAB dan jadwal tetap memakai header teal solid, zebra striping, dan baris total seperti sebelumnya.

### Hasil verifikasi (Node 25, docx 9)

- Sanitizer: class `kop/kop-rule/no-border/signature/stamp-box`, `colspan="2"`, `width: 16%`, `vertical-align` → semua
  dipertahankan; dokumen berkop tidak mendapat `<h1>` tambahan, dokumen lama tetap mendapatkannya.
- `word/document.xml`: `w:val="double"` (garis ganda), `w:val="dashSmallGap"` (kotak stempel), `w:gridSpan w:val="2"`
  (baris pemimpin 3 pihak), `w:tblLayout w:type="fixed"`, tabel tanda tangan dengan semua border `none`,
  `<w:tcW w:type="pct" w:w="2500"/>` (50%), nama run `w:b` + `w:u`, dan placeholder tetap `DC2626`/`FEE2E2`.
- Draf simulator (`buildAgentDraft`), dokumen resmi contoh, dan dokumen legacy semuanya berhasil diekspor tanpa error.

