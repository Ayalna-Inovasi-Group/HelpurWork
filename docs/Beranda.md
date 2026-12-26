---
tags: [helpurwork, moc, obsidian]
tanggal: 2026-12-25
---

# Beranda — Vault HelpurWork

> [!abstract] Ringkasan proyek
> **HelpurWork** adalah **Pure AI Document Agent** — agen AI yang merancang dokumen `DOCX`, `PPTX`, dan `XLSX`
> **langsung dari nol** (tanpa template / `skills.md`). Pola kerjanya **Iterative 3 Fase**:
> `DISCOVERY` (rekomendasi format + 2–3 pertanyaan klarifikasi) → `DRAFTING` (draf pertama, data belum ada ditandai
> placeholder merah `[ISI_MANUAL: ...]`) → `REFINEMENT` (tanya 2–3 kolom merah per giliran, sinkron dua arah dengan Live Editor).
> Ruang lingkup dikunci **strict guardrails 2 lapis** (pre-filter sebelum LLM + `guardrail_status` pada system prompt).

> [!info] Vault dokumentasi publik
> Sejak rilis **0.2.0 (public demo)**, folder `docs/` ikut diunggah ke GitHub — yang tetap di-ignore hanya
> konfigurasi lokal Obsidian (`docs/.obsidian/`), `.env`, dan data live.
> Buka folder `docs/` sebagai vault di Obsidian untuk melihat tautan antar-catatan.

## Peta isi

| Catatan | Isi |
| :--- | :--- |
| [[Changelog]] | Riwayat rilis & perbaikan (versi aktif: 0.1.8, 2026-12-26) |
| [[Arsitektur]] | Struktur folder, alur data, skema dokumen, endpoint API, guardrails |
| [[Format-Skills]] | **Arsip** — cara kerja `skills.md` sebelum refactor (sudah tidak dipakai) |
| [[Panduan-Menjalankan]] | Instalasi, mode simulasi vs live, tutorial akses & uji manual |
| [[Catatan-Pengujian]] | Hasil verifikasi backend, ekspor, dan browser |

## Fakta cepat

- **Frontend**: React 19 + Vite 7 + Tailwind CSS 4 + Framer Motion 15 + React Router 7 → `http://localhost:5173`
- **Backend**: Express 5 (ESM, Node ≥ 20.19) → `http://localhost:8787`
- **Format didukung**: DOCX (Word), PPTX (PowerPoint + transisi & animasi), XLSX (Excel + rumus hidup) — tanpa template
- **Guardrails**: `backend/src/lib/guardrails.js` (pre-filter) + `backend/src/ai/documentAgentPrompt.js` (`guardrail_status`), log ke `guardrail_logs`, auto-warning ke `user_warnings`
- **Palet**: Deep Teal `#063737`, Dusty Blush `#E8C9CF`, Burnt Sienna `#A25524`, Olive `#808000`, latar terang `#F7F5F2`
- **Tipografi**: `Lexend` (UI) + `Shippori Antique B1` (display & angka statistik)
- **Tanpa API key?** Tetap jalan. Backend memakai simulator dokumen lokal.

## Alur pemakaian singkat

1. Buka `/` (Landing Page publik) → tulis permintaan (mis. *"Buat proposal penawaran pembuatan website"*) atau klik salah satu **chip inspirasi** (DOCX / PPTX / XLSX) lalu kirim. Belum login? Popup **Masuk / Daftar** muncul dan prompt langsung diproses otomatis setelah masuk. Sudah login? Langsung diarahkan ke `/workspace`.
2. Fase **DISCOVERY**: AI merekomendasikan format dan bertanya maksimal 2–3 hal — belum ada draf.
3. Konfirmasi format → fase **DRAFTING**: draf pertama tampil di panel kanan; panel kiri menunjukkan progress & checklist.
4. Fase **REFINEMENT**: jawab pertanyaan AI, atau edit langsung di Live Editor (DOCX/PPTX/XLSX) — perubahan manual dipertahankan.
5. Setelah tidak ada placeholder merah, klik **Export .docx / .pptx / .xlsx** pada toolbar pratinjau.
6. Pantau kesehatan sistem di `/stats` dan pelanggaran guardrail di `/admin` → tab **Log Guardrail / Pelanggaran**.
