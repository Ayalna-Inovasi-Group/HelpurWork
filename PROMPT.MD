# MASTER PROMPT: AI Document & Proposal Generator (Skills-Driven Workspace)

## 1. Gambaran Proyek
Bangun sebuah aplikasi web full-stack **AI Document & Proposal Generator** berbasis **Skills (`skills.md`)**. Aplikasi ini memungkinkan pengguna membuat dokumen profesional (proposal pengajuan dana, penawaran IT, event, dll.) tanpa perlu menulis prompt rumit dari nol.

Sistem bekerja dengan pola **Iterative Slot-Filling / Interactive Drafting**: AI berperan sebagai konsultan aktif yang membuat kerangka awal, melacak kolom/data yang kurang, mengajukan pertanyaan lanjutan secara bertahap, memperbarui dokumen secara live, hingga semua kebutuhan terpenuhi dan siap di-export ke `.docx` atau `.pptx`.

---

## 2. Alur Kerja Utama (Core Workflow)
1. **Prompt Awal & Pemilihan Template:**
   - User mengetik permintaan awal (contoh: *"Buatkan proposal pengajuan dana kegiatan"*), atau memilih template dari galeri preview yang masing-masing terhubung ke file `skills.md`.
2. **Draft Awal + Audit Kekurangan:**
   - AI langsung men-generate draft dokumen pertama ke panel **Live Preview**.
   - AI memeriksa daftar slot wajib & opsional dari `skills.md`, lalu memberikan feedback dan bertanya maksimal **2–3 hal sekaligus** (isi kolom, model/gaya bahasa, desain/layout, dll.) agar user tidak kewalahan.
3. **Looping Update:**
   - User menjawab → Backend menggabungkan chat + state saat ini + aturan `skills.md` → AI memperbarui isi dokumen dan status checklist.
   - Jika masih ada kolom yang belum diisi, AI otomatis bertanya kembali hingga semua terpenuhi.
4. **Aturan Skip & Placeholder Merah:**
   - AI **dilarang keras** mengarang data faktual (angka, nominal RAB, nama, tanggal, nomor surat).
   - Jika user mengetik *"skip"*, *"belum ada"*, atau belum mengisi data tertentu, AI wajib menyisipkan placeholder yang ditandai **warna merah** secara jelas (contoh: `[ISI_MANUAL: Nomor Surat]`) agar user tahu bagian tersebut harus diganti secara manual.
5. **Output & Export:**
   - Dokumen selalu ter-render secara real-time di **Live Preview** (A4 untuk dokumen/proposal, 16:9 untuk presentasi).
   - Tersedia tombol export langsung ke **`.docx`** dan **`.pptx`** yang mempertahankan layout, font, dan struktur dari Live Preview (termasuk penanda merah pada placeholder yang belum diganti).

---

## 3. Desain UI, Warna & Tipografi

### A. Palet Warna (Midcentury Touch)
Gunakan empat warna utama berikut secara konsisten di seluruh antarmuka:
- `#E8C9CF` (Dusty Blush / Pink Pastel)
- `#063737` (Deep Teal / Pine Green)
- `#A25524` (Burnt Sienna / Rust)
- `#808000` (Olive Green)

### B. Tema Light Mode & Dark Mode
Sediakan toggle **Light Mode / Dark Mode** yang tersimpan di `localStorage`:

| Elemen UI | Light Mode (Default) | Dark Mode |
| :--- | :--- | :--- |
| Background Utama | `#F7F5F2` (Off-white hangat) | `#063737` (Deep Teal) |
| Card / Panel Chat | `#FFFFFF` dengan border `#E8C9CF` | `#094A4A` |
| Teks Utama | `#063737` | `#F7F5F2` |
| Teks Sekunder | `#4A5D5D` | `#E8C9CF` |
| Primary Button | `#063737` (teks `#FFFFFF`) | `#E8C9CF` (teks `#063737`) |
| Aksen / Active State | `#A25524` | `#A25524` |
| Checklist Selesai | `#808000` | `#A3A31C` |
| Placeholder Merah | Teks `#DC2626`, BG `#FEE2E2` | Teks `#F87171`, BG `#450A0A` |

### C. Tipografi (Google Fonts)
Wajib pasang tag berikut di `<head>`:
```html
<link rel="preconnect" href="[https://fonts.googleapis.com](https://fonts.googleapis.com)">
<link rel="preconnect" href="[https://fonts.gstatic.com](https://fonts.gstatic.com)" crossorigin>
<link href="[https://fonts.googleapis.com/css2?family=Lexend:wght@100..900&family=Shippori+Antique+B1&display=swap](https://fonts.googleapis.com/css2?family=Lexend:wght@100..900&family=Shippori+Antique+B1&display=swap)" rel="stylesheet">

```

* **`Lexend`**: Digunakan untuk seluruh teks UI (chat, checklist, tombol, navigasi, tabel `/stats`).
* **`Shippori Antique B1`**: Digunakan untuk Display/Heading utama (nama aplikasi, judul galeri template, dan angka statistik besar di `/stats`).

---

## 4. Layout Halaman Utama (Split-Screen Workspace)

1. **Top Navbar:**
* Logo/Nama aplikasi (`Shippori Antique B1`), link ke Galeri Template (`/`), link ke Status Server (`/stats`), serta toggle Dark/Light Mode.


2. **Panel Kiri (Chat + Animated Progress Bar & Checklist):**
* **Header Progress Tracker:** Progress bar animasi (persentase kelengkapan 0%–100%) + daftar checklist kolom/bagian dokumen (misal: *Kop & Identitas*, *Latar Belakang*, *Tujuan*, *Anggaran/RAB*, *Penutup*, *Desain/Layout*).
* Status item checklist: `pending` (abu-abu), `done` (animasi centang warna `#808000`), `manual_red` (peringatan merah — perlu diisi manual).
* **Area Chat:** Riwayat percakapan interaktif antara user dan AI, dilengkapi tombol cepat *"Skip / Isi Nanti"*.


3. **Panel Kanan (Live Preview & Export):**
* Render dokumen secara real-time (mode halaman A4 atau rasio slide 16:9).
* Semua placeholder `[ISI_MANUAL: ...]` otomatis disorot warna merah mencolok.
* Toolbar atas preview: Zoom in/out, switch mode kertas/slide, tombol **Export `.docx`**, dan tombol **Export `.pptx`**.



---

## 5. Halaman `/stats` (Status Server Real-Time)

Buat halaman khusus pada route `/stats` dengan desain serasi (Dark/Light Mode + Lexend & Shippori Antique B1):

* **Status Layanan (Polling tiap 5–10 detik):** Backend API, Database, AI Provider/LLM Endpoint, dan Engine Export (`.docx`/`.pptx`). Gunakan badge `#808000` (Online), `#A25524` (High Load/Degraded), dan Merah (Offline).
* **Resource Server:** Progress bar & metrik CPU, RAM, Disk, dan Uptime.
* **Metrik AI & Dokumen:** Total dokumen ter-generate, rata-rata waktu respons AI, total token terpakai, dan jumlah sesi aktif.
* **Log Ringkas:** 10 log error/aktivitas terakhir untuk mempermudah monitoring.

---

## 6. Sistem `skills.md` (Otak & Batasan AI)

Buat folder `/skills/` yang berisi file `.md` terstruktur sebagai sumber aturan untuk setiap template dokumen (sertakan minimal 1 template awal siap pakai: `skills/proposal-pengajuan-dana.md`).

Setiap file `skills.md` wajib memiliki 4 bagian:

1. **Metadata Template:** `id`, `name`, `category`, `default_output` (`docx` / `pptx`), `description`.
2. **Daftar Slot/Checklist (Wajib & Opsional):** Key unik, label tampil, tipe data, dan status wajib/opsional.
3. **Aturan Tanya & Batasan (Guardrails):**
* Jangan mengarang angka, nama, alamat, tanggal, atau nomor surat.
* Tanyakan maksimal 2–3 slot kosong per giliran.
* Jika user melewati suatu data, isi dengan `[ISI_MANUAL: <label>]` dan tandai statusnya `manual_red`.


4. **Strict Output Schema:** Format JSON baku yang harus dikembalikan oleh AI agar Frontend bisa langsung memisahkan:
* `reply_message`: Pesan & pertanyaan lanjutan untuk panel chat.
* `checklist`: Array status terbaru (`id`, `label`, `status`: `pending` | `done` | `manual_red`).
* `document`: Struktur lengkap konten dokumen untuk di-render di Live Preview & export.



---

## 7. Struktur Teknis & Rekomendasi Stack

* **Frontend:** React (Vite) + Tailwind CSS + Framer Motion (untuk animasi progress bar, checklist, dan transisi panel).
* **Backend:** Node.js (Express/Fastify) dengan endpoint:
* `GET /api/skills` — Daftar template dari folder `/skills/`.
* `POST /api/chat` — Memproses prompt user, menggabungkan `skills.md` + state checklist, dan mengembalikan structured JSON dari LLM.
* `POST /api/export/docx` — Menghasilkan file `.docx` (menggunakan library `docx`).
* `POST /api/export/pptx` — Menghasilkan file `.pptx` (menggunakan library `pptxgenjs`).
* `GET /api/stats` — Mengembalikan metrik server (CPU/RAM/Uptime via `os` module), status layanan, dan statistik AI.


* **Konfigurasi:** Gunakan `.env` untuk `AI_API_BASE_URL`, `AI_API_KEY`, `AI_MODEL`, dan `PORT`. Sertakan mode fallback/simulasi bersih jika API key belum diisi agar UI tetap bisa diuji.

---

## 8. Langkah Pengerjaan

1. Buat struktur folder proyek (`frontend/`, `backend/`, `skills/`).
2. Implementasikan `skills/proposal-pengajuan-dana.md` sebagai template awal.
3. Bangun backend API lengkap beserta generator `.docx`, `.pptx`, dan endpoint `/api/stats`.
4. Bangun frontend lengkap dengan tema Midcentury Touch (Dark & Light Mode), Google Fonts (`Lexend` + `Shippori Antique B1`), Split-Screen Workspace, animasi Progress Bar/Checklist, Live Preview dengan highlight merah, dan halaman `/stats`.
5. Pastikan semua fitur berjalan mulus tanpa error di console, dan berikan `README.md` singkat berisi cara install dan menjalankan proyek secara lokal.
