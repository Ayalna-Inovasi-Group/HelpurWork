# HelpurWork — AI Document Agent

**Rancang dokumen Word, PowerPoint, dan Excel dari nol — cukup pilih format, jawab 6 pertanyaan dinamis, dan dokumen final 100% jadi.**

[![Public Demo](https://img.shields.io/badge/status-public%20demo-063737)](https://github.com/Ayalna-Inovasi-Group/HelpurWork)
![React](https://img.shields.io/badge/React-19-063737?logo=react&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A520.19-0F766E?logo=node.js&logoColor=white)
![Output](https://img.shields.io/badge/output-DOCX%20%C2%B7%20PPTX%20%C2%B7%20XLSX-A25524)
![UI](https://img.shields.io/badge/design-Midcentury%20Touch-808000)
![License](https://img.shields.io/badge/license-portfolio%20demo%20%C2%B7%20all%20rights%20reserved-4A5D5D)

> Proyek open-source portofolio **Ayalna Inovasi Group** — silakan lihat, coba, fork, dan berkontribusi.
> Repository ini menyertakan **database demo SQLite** (`backend/data/demo.sqlite`) berisi data dummy,
> sehingga aplikasi bisa dijalankan lengkap hanya dengan `npm install` + `npm run dev` — **tanpa memasang MySQL**.

---

## Apa itu HelpurWork?

HelpurWork adalah *AI Document Agent* yang menyusun dokumen kerja profesional **dari nol** — bukan dari template kaku:

| Format | Cakupan |
| :--- | :--- |
| **DOCX (Word)** | Proposal, surat resmi berkop, kontrak/MoU, SOP, laporan, notulen — lengkap dengan kop surat, penomoran bab I./A./1., tabel anggaran + terbilang, serta blok tanda tangan dan ruang stempel |
| **PPTX (PowerPoint)** | Pitch deck, company profile, laporan eksekutif, modul pelatihan — layout `cover` / `split` / `cards` / `kpi` / `timeline` / `closing` dengan **transisi dan animasi slideshow** |
| **XLSX (Excel)** | Laporan keuangan, arus kas, RAB, tracker proyek, inventaris — multi-sheet, header berwarna, **rumus hidup** (`=SUM`, `=AVERAGE`, `=COUNT`, `=C5-D5`), format Rupiah, badge status |

Alur kerjanya selalu sama dan sulit salah pakai:

```
Pilih Format     →   6 Pertanyaan Dinamis         →   Generate Final 100% Jadi
Word/PPT/Excel       (pilihan cepat + isian bebas)    (Live Preview + Live Editor + Export)
```

---

## Fitur Utama

### 1. Public Landing Page + auto popup login/register + auto-resume prompt
- `/` terbuka tanpa akun: hero composer satu kalimat, chip inspirasi DOCX/PPTX/XLSX, penjelasan cara kerja 3 langkah.
- Kirim prompt dari Landing → modal **Masuk / Daftar** muncul tanpa reload → setelah login, prompt langsung dibuatkan sesi dan dikirim ke agen (**auto-resume prompt**).

### 2. Alur cerdas 3 tahap (Pure AI Document Agent)
1. **Tahap 1 — pilih format wajib.** Tiga kartu pilihan (`POST /api/chat` → `phase: "choose_format"` + `format_choices`). AI tidak menebak format berkas.
2. **Tahap 2 — 6 pertanyaan dinamis.** `POST /api/chat/plan` menggabungkan prompt + format terpilih + profil skill template, lalu menghasilkan **tepat 6 pertanyaan** yang menyebut topik nyata Anda (selalu divalidasi 6/6). Rencana disimpan di sesi (`document_json.plan`) sehingga wizard tetap muncul setelah reload.
3. **Tahap 3 — dokumen final 100% lengkap.** `POST /api/chat/generate` mewajibkan 6/6 jawaban (kurang satu → `422`), lalu memetakannya ke generator deterministik + LLM live. Hasilnya **tanpa placeholder merah dan tanpa bagian kosong**.

### 3. Full Inline Rich Editor
- **`DocxLiveEditor`** — sunting teks, tabel, kop surat, dan blok tanda tangan langsung di halaman (mirip Word).
- **`PptxLiveEditor`** — ubah layout, transisi, dan animasi tiap slide, plus **Slideshow** interaktif untuk mencoba perpindahan slide seperti presentasi sungguhan.
- **`XlsxLiveEditor`** — edit sel dan rumus; nilai formula dievaluasi langsung di browser.
- Semua edit manual disinkronkan balik ke backend (checklist & progress ikut menyesuaikan).

### 4. Strict Guardrails (anti out-of-topic & anti prompt-injection)
- **Lapis 1 — pre-filter** (`backend/src/lib/guardrails.js`) berjalan **sebelum** LLM dipanggil (hemat token): menolak permintaan coding/script, permintaan berbahaya, dan upaya jailbreak/prompt injection.
- **Lapis 2 — `guardrail_status`** pada system prompt: LLM menilai sendiri saat mode live.
- Setiap pelanggaran otomatis dicatat ke `guardrail_logs`, membuat **peringatan otomatis** di `user_warnings`, dan tampil sebagai banner di layar user. State dokumen tidak diubah; **ban hanya manual oleh admin**.

### 5. Admin Dashboard (`/admin` & `/stats`)
- **Manajemen User** — CRUD user, pencarian, filter role/status, **ban/unban** dengan alasan, kirim & riwayat peringatan.
- **Usage AI Statistic** — 4 KPI, grafik harian 7/30 hari, top user, breakdown per model (token & latensi).
- **Log Guardrail / Pelanggaran** — daftar pelanggaran (`out_of_topic` / `unsafe_command` / `prompt_injection`, lapis deteksi, isi prompt, penolakan AI) + tombol cepat **Ban User**.
- **Server Stats** (`/stats`) — status layanan, CPU/RAM/Disk, uptime, metrik AI, dan 10 log terakhir (polling otomatis).

### 6. Midcentury Touch Design System
- Palet: `#E8C9CF` (dusty blush) · `#063737` (deep teal) · `#A25524` (burnt sienna) · `#808000` (olive).
- **Light / Dark Mode** tersimpan di `localStorage`.
- Tipografi: **`Shippori Antique B1`** untuk display/heading, **`Lexend`** untuk seluruh teks UI.

---

## Teknologi

| Bagian | Stack |
| :--- | :--- |
| **Frontend** | React 19 · Vite 7 · Tailwind CSS 4 · Framer Motion 15 · React Router 7 |
| **Backend** | Node.js ≥ 20.19 · Express 5 (ESM) · `docx` 9 · `pptxgenjs` 4 · `exceljs` 4 · `bcryptjs` · `jsonwebtoken` |
| **Database** | **SQLite demo** (`better-sqlite3`, berkas `backend/data/demo.sqlite`) · opsional **MySQL 8+/9** (`mysql2`) untuk environment live |
| **AI** | Endpoint apa pun yang kompatibel OpenAI Chat Completions · **simulator dokumen lokal** otomatis aktif bila `AI_API_KEY` kosong |

---

## Quick Start (langsung jalan, tanpa MySQL)

Butuh **Node.js ≥ 20.19**.

```bash
# 1) Clone & pasang dependensi
git clone https://github.com/Ayalna-Inovasi-Group/HelpurWork.git
cd HelpurWork
npm install            # concurrently (root)
npm run install:all    # dependensi backend + frontend

# 2) Siapkan konfigurasi backend
cp backend/.env.example backend/.env
#    Default di file contoh sudah:  DB_DRIVER=sqlite  +  SQLITE_PATH=./data/demo.sqlite
#    jadi tidak perlu mengubah apa pun untuk mencoba demo.

# 3) Jalankan aplikasi (API + web sekaligus)
npm run dev
```

| Layanan | Alamat |
| :--- | :--- |
| Web (Vite) | http://localhost:5173 |
| API (Express) | http://localhost:8787/api |
| Database | `backend/data/demo.sqlite` (SQLite, sudah terisi data dummy) |

Buka **http://localhost:5173** lalu masuk memakai salah satu akun demo di bawah ini.

### Reset database demo

```bash
npm run db:seed:demo
```

Perintah ini **membuat ulang** `backend/data/demo.sqlite` dari nol (menghapus berkas lama lalu mengisi ulang
data dummy: user, sesi, dokumen DOCX/PPTX/XLSX, log AI, guardrail, dan warning).
Skrip ini **tidak pernah menyentuh database MySQL** — ia hanya menulis berkas `.sqlite`.

Verifikasi isi database demo kapan pun:

```bash
cd backend && node src/scripts/checkDemoDatabase.js
```

> ℹ️ `backend/data/demo.sqlite` ikut ter-commit, jadi berkas ini **berubah** bila Anda memakai aplikasi
> (mendaftar akun, membuat dokumen, dsb.). Sebelum membuat Pull Request, kembalikan ke kondisi bersih dengan
> `npm run db:seed:demo` agar diff hanya berisi perubahan kode Anda.

---

## Akun Demo

| Peran | Email | Password | Status |
| :--- | :--- | :--- | :--- |
| **Admin** | `admin@demo.helpurwork.local` | `DemoAdmin123!` | active |
| User | `budi.santoso@demo.local` | `DemoUser123!` | active (punya 2 dokumen demo) |
| User | `siti.rahma@demo.local` | `DemoUser123!` | active (punya 1 dokumen demo) |
| User | `andi.pratama@demo.local` | `DemoUser123!` | banned — contoh alur ban & warning |

> Kredensial di atas **hanya untuk database demo lokal**. Jangan pernah memakai password contoh ini di server produksi.

### Yang sudah tersedia di database demo

- **1 dokumen DOCX selesai (100%)** — *Proposal Pengajuan Dana Kegiatan Pelatihan Digital 2026*: kop surat + garis ganda, 5 bab bernomor, tabel anggaran Rp 21.500.000 + terbilang, blok tanda tangan dan ruang stempel.
- **1 dokumen PPTX selesai (100%)** — *Pitch Deck Profil Perusahaan Ayalna Inovasi Group*: 7 slide dengan layout `cover`, `kpi`, `split`, `cards`, `content`, `timeline`, `closing` beserta transisi & animasi.
- **1 dokumen XLSX selesai (100%)** — *Laporan Keuangan & Arus Kas Operasional 2026*: 3 sheet (`Ringkasan`, `Arus Kas`, `Realisasi`), header berwarna, 21 sel rumus (`=SUM`, `=AVERAGE`, `=COUNT`, `=C5-D5`), format Rupiah, dan blok pengesahan.
- **20 baris log pemakaian AI** tersebar di 7 hari terakhir → grafik **Usage AI Statistic** di `/admin` langsung terlihat hidup.
- **5 log guardrail** (`out_of_topic` dan `prompt_injection`) + **5 peringatan user** → tab **Log Guardrail / Pelanggaran** terisi rapi.


---

## Database: SQLite demo vs MySQL live

Backend memilih driver lewat variabel `DB_DRIVER`:

| `DB_DRIVER` | Keterangan |
| :--- | :--- |
| `sqlite` *(default di `.env.example`)* | Memakai berkas `SQLITE_PATH` (default `./data/demo.sqlite`). Tanpa server database, cocok untuk demo, review kode, dan kontribusi. Jika berkas masih kosong, backend otomatis mengisi data dummy saat pertama dijalankan. |
| `mysql` | Untuk environment live/produksi. Jalankan `npm run db:setup` di folder `backend` (membuat database + user + migrasi + admin default). |

Tabel yang dipakai (skema MySQL: `backend/migrations/001..003`, skema demo SQLite: `backend/migrations/sqlite_demo_schema.sql`):

| Tabel | Isi |
| :--- | :--- |
| `users` | `id`, `name`, `email` (unik), `password_hash` (bcrypt), `role` (`user`/`admin`), `status` (`active`/`banned`), `ban_reason`, `banned_at`, `created_at` |
| `chat_sessions` | Sesi dokumen: `skill_id` (`document-agent`), `title`, `checklist_json`, `document_json`, `progress_percent`, `created_at`, `updated_at` |
| `chat_messages` | Riwayat percakapan: `role` (`user`/`assistant`), `content`, urutan stabil lewat kolom `seq` |
| `user_warnings` | Peringatan admin **dan** peringatan otomatis guardrail (`is_read`) |
| `ai_usage_logs` | Token & latensi per panggilan AI (dasar grafik Usage AI Statistic) |
| `guardrail_logs` | Pelanggaran guardrail: jenis, lapis deteksi (`prefilter`/`llm`), prompt user, penolakan AI |

> **Catatan penting untuk kolaborator:** berkas `backend/data/store.json`, `backend/.env`, dan seluruh data live **tidak pernah** ikut ter-commit (lihat `.gitignore`). Yang sengaja di-commit hanyalah `backend/data/demo.sqlite` — database dummy yang aman dipakai bersama.

### Beralih ke MySQL

```bash
# backend/.env
DB_DRIVER=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=your_mysql_user
DB_PASSWORD=your_mysql_password
DB_NAME=helpurwork

cd backend && npm run db:setup   # buat database + user + migrasi + admin default
```

---

## Struktur proyek

```
backend/src           API Express: auth JWT, chat/agen dokumen, admin, stats, exporter DOCX/PPTX/XLSX
backend/src/ai        documentAgentPrompt.js — system prompt global + strict guardrails
backend/src/ai/template  berkas referensi tata naskah & palet (dibaca sebagai skill template, tidak pernah diubah)
backend/src/lib       db.js (driver MySQL/SQLite), guardrails, formatFlow (6 pertanyaan), finalDocument, simulator, telemetri
backend/src/lib/dbDrivers  adapter SQLite (better-sqlite3) untuk database demo
backend/src/scripts   dbSetup.js (MySQL), seedDemoSqlite.js, checkDemoDatabase.js, skrip pemeriksaan lain
backend/migrations    skema SQL MySQL (001..003) + sqlite_demo_schema.sql
backend/data          demo.sqlite (di-commit) · store.json (lokal, di-ignore)
frontend/src          React: Landing, Auth, Workspace + Live Editor, Admin, Stats, tema Light/Dark
docs/                 catatan arsitektur, changelog, panduan menjalankan (vault Obsidian)
```

---

## Ringkasan API

| Method | Endpoint | Fungsi |
| :--- | :--- | :--- |
| `POST` | `/api/auth/register` · `/api/auth/login` | Daftar / masuk → `{ token, user }` (login akun banned → `403` + `ban_reason`) |
| `GET` | `/api/auth/me` | Profil user yang sedang login |
| `GET` | `/api/sessions` · `/api/sessions/:id` | Daftar & detail dokumen milik user (pesan, checklist, dokumen, progress) |
| `POST` | `/api/sessions` | Buat sesi dokumen baru (`{ title? }`) |
| `PATCH` | `/api/sessions/:id` · `/api/sessions/:id/document` | Ganti judul · simpan hasil edit manual dari Live Editor |
| `DELETE` | `/api/sessions/:id` | Hapus sesi beserta pesannya |
| `POST` | `/api/chat` | Guardrails → agen AI → simpan pesan/checklist/dokumen. Mengembalikan `phase: "choose_format"` + `format_choices` bila dokumen final belum ada |
| `POST` | `/api/chat/plan` | `{ session_id, doc_type }` → `phase: "questions_ready"` + **tepat 6 pertanyaan dinamis** |
| `POST` | `/api/chat/generate` | `{ session_id, doc_type, questions?, answers }` → dokumen final 100% lengkap (6/6 jawaban wajib) |
| `POST` | `/api/export/docx` · `/pptx` · `/xlsx` | Unduh berkas dari `{ document }` atau `{ sessionId }` milik user |
| `GET` | `/api/me/warnings` · `PATCH /api/me/warnings/:id/read` | Peringatan untuk user & tandai sudah dibaca |
| `GET` | `/api/admin/users` (+ CRUD, `/ban`, `/unban`, `/warn`) | Manajemen user (khusus admin) |
| `GET` | `/api/admin/ai-usage?days=7\|30` | Ringkasan + harian + top user + per model |
| `GET` | `/api/admin/guardrail-logs` | Log pelanggaran guardrail + jumlah per jenis |
| `GET` | `/api/stats` · `/api/health` | Metrik server (admin) · health check publik |


---

## Mode AI live (opsional)

Tanpa `AI_API_KEY`, aplikasi berjalan dalam **mode simulasi** (simulator dokumen lokal) — semua fitur UI, guardrail,
export, dan database tetap bisa dicoba gratis.

Untuk memakai LLM sungguhan, isi di `backend/.env`:

```bash
AI_API_BASE_URL=https://api.openai.com/v1   # atau endpoint lain yang kompatibel OpenAI
AI_API_KEY=your_api_key_here
AI_MODEL=gpt-4o-mini
# AI_MODEL_FALLBACKS=model-cadangan-1,model-cadangan-2
```

Lalu restart `npm run dev`. Cek koneksi provider lewat tombol **Tes koneksi AI** di `/stats` atau:

```bash
curl http://localhost:8787/api/ai/ping
```

**Mode live tidak pernah diam-diam memakai data dummy.** Bila provider gagal (timeout, `429/5xx`, JSON terpotong,
output tidak lolos validator), backend mengulang dengan instruksi perbaikan lalu membalas `502`/`504` berisi alasan
aslinya — dokumen palsu tidak disimpan dan jawaban 6/6 Anda tetap utuh untuk diulang.

---

## Mode satu port (setelah build)

```bash
npm run build   # build frontend ke frontend/dist
npm start       # backend menyajikan dist + API di http://localhost:8787
```

---

## Mengubah perilaku agen

Tidak ada berkas template per-dokumen. Seluruh aturan agen terpusat:

- `backend/src/ai/documentAgentPrompt.js` — `AGENT_PROMPT_CORE` + `buildSystemPrompt` (gaya dokumen, fase, aturan visual).
- `backend/src/lib/guardrails.js` — `INJECTION_RULES`, `UNSAFE_HARD_RULES`, `CODING_RULES`, `REFUSAL_MESSAGES`, `AUTO_WARNING_MESSAGES`.
- `backend/src/lib/formatFlow.js` — 6 pertanyaan dinamis, validasi jawaban, pemetaan jawaban → generator.
- `backend/src/lib/documentFormats.js` — normalisasi & sanitasi payload dokumen DOCX/PPTX/XLSX.
- `backend/src/lib/finalDocument.js` — generator dokumen deterministik (naskah resmi Indonesia, slide, spreadsheet).

---

## Contributing

Kontribusi sangat diterima — issue, ide fitur, perbaikan bug, maupun dokumentasi.

1. **Fork** repository ini lalu clone hasil fork Anda.
2. Buat branch baru dengan nama yang jelas:
   ```bash
   git checkout -b feat/nama-fitur-anda
   ```
3. Jalankan aplikasi dengan database demo (`npm run db:seed:demo` bila perlu reset) dan pastikan tidak ada error di console.
4. Jaga agar berkas rahasia tetap rahasia: **jangan commit** `backend/.env`, `backend/data/store.json`, atau data pribadi apa pun.
5. Commit dengan pesan yang deskriptif, lalu push dan buka **Pull Request**:
   ```bash
   git commit -m "feat: tambah dukungan format PDF"
   git push origin feat/nama-fitur-anda
   ```
6. Jelaskan di PR: masalah yang diselesaikan, pendekatan yang dipakai, dan cara mengujinya.

Butuh bantuan menentukan mulai dari mana? Buka **Issue** dengan label pertanyaan — kami senang membantu.

---

## Lisensi & hak cipta

Dirilis sebagai demo portofolio publik untuk keperluan review, pembelajaran, dan kolaborasi.
Kode boleh dipelajari dan di-fork untuk eksperimen; lihat catatan di bawah untuk penggunaan komersial.

**© 2026 Ayalna Inovasi Group. All rights reserved.**

Nama, logo, dan identitas visual Ayalna Inovasi Group tidak boleh dipakai untuk mengesankan afiliasi atau
endorsement tanpa izin tertulis.

