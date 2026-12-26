---
tags: [helpurwork, skills, panduan]
tanggal: 2026-12-25
---

# Format `skills.md` (ARSIP — sudah tidak dipakai sejak 0.1.8)

> [!warning] Arsip
> Sejak rilis **0.1.8** folder `skills/*.md`, `skillsLoader.js`, dan endpoint `GET /api/skills` **dihapus**.
> Aturan agen kini satu Global System Prompt di `backend/src/ai/documentAgentPrompt.js`
> (lihat [[Arsitektur]] bagian *Pure AI Document Agent + strict guardrails*). Catatan ini disimpan hanya
> sebagai referensi historis.

Kembali ke [[Beranda]] · Konteks teknis di [[Arsitektur]]

Satu berkas `.md` di folder `skills/` = satu template. Berkas inilah yang **dibaca utuh oleh AI** (mode live) dan **diparse oleh backend** (mode simulasi + validasi).

## 1. Frontmatter (metadata)

```yaml
---
id: proposal-pengajuan-dana
name: Proposal Pengajuan Dana
category: Proposal & Pengajuan
default_output: docx        # docx | pptx
paper: A4                   # A4 | 16:9
accent: "#063737"
keywords: [pengajuan dana, proposal dana, sponsor, hibah]
starter_prompt: Buatkan proposal pengajuan dana kegiatan
description: Ringkasan satu kalimat untuk kartu galeri.
---
```

- `keywords` dipakai `matchSkill()` di galeri untuk mencocokkan prompt user dengan template.
- `default_output` menentukan tombol ekspor utama & mode pratinjau default (`paper: 16:9` → mode slide).

## 2. Daftar Slot / Checklist

Heading yang mengandung kata **Slot** atau **Checklist**, berisi tabel markdown dengan kolom:

| key | label | type | wajib | bagian | kind | pertanyaan |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |

- `key` — id unik, dipakai di `checklist[].id`.
- `label` — teks di checklist & nama placeholder default.
- `type` — bebas (`teks`, `paragraf`, `daftar`, `tabel`, `pilihan`) sebagai petunjuk bagi AI.
- `wajib` — diawali `wajib` → `required: true`; selain itu opsional.
- `bagian` — nama bagian dokumen.
- `kind` — salah satu: `kv`, `text`, `list`, `table`, `signature`, `preference` (preferensi desain; tidak dirender ke dokumen).
- `pertanyaan` — kalimat pertanyaan yang dipakai mesin simulasi.

> [!warning] Jangan pakai karakter `|` di dalam sel
> Tabel markdown akan terpotong. Gunakan `;` pada contoh format jawaban, misalnya `"Konsumsi ; 50 ; porsi ; 15000"`.

## 3. Aturan Tanya & Batasan (Guardrails)

Heading yang mengandung **Aturan/Guardrail/Batasan**, berisi daftar `- ...`. Daftar ini dikirim ke LLM di dalam prompt dan ditampilkan di drawer *Lihat skills.md*.

Guardrail minimal yang disarankan:

- jangan mengarang angka, nama, alamat, tanggal, nomor surat;
- maksimal 2–3 pertanyaan per giliran;
- data yang dilewati → `[ISI_MANUAL: <label>]` + status `manual_red`;
- jangan menambah bagian di luar blueprint.

## 4. Strict Output Schema

Heading **Output Schema** berisi satu blok ```` ```json ```` contoh balasan:

```json
{ "reply_message": "...", "checklist": [{ "id": "kop", "status": "manual_red" }], "document": { "sections": [] } }
```

Mode live meminta `response_format: json_object`, jadi contoh ini penting agar LLM tahu bentuk yang harus dikembalikan.

## 5. Blueprint Dokumen (opsional tetapi disarankan)

Heading **Blueprint** berisi blok JSON kerangka dokumen. Backend memakainya untuk **draf awal**, urutan bagian, kolom tabel, dan label total.

```json
{
  "title": "PROPOSAL PENGAJUAN DANA",
  "subtitleLabel": "Nama Kegiatan",
  "sections": [
    { "id": "kop", "slot": "kop", "label": "Kop & Identitas", "kind": "kv",
      "items": ["Nomor Surat", "Hal", "Lampiran", "Tanggal Surat"] },
    { "id": "rab", "slot": "rab", "label": "Rencana Anggaran Biaya (RAB)", "kind": "table",
      "columns": [{ "key": "no", "label": "No", "align": "center", "width": 6 },
                  { "key": "uraian", "label": "Uraian", "align": "left", "width": 40 }],
      "totalLabel": "Total Anggaran", "computeColumn": "jumlah" }
  ]
}
```

- `slot` menghubungkan bagian ke slot pada tabel bagian 2.
- `optional: true` menandai bagian opsional (tetap ditampilkan sebagai placeholder sampai diisi/dilewati).
- `computeColumn` + `totalLabel`: backend menghitung jumlah baris (`qty × harga`) lalu menjumlahkan total **hanya dari angka yang diberikan user**; kalau tidak lengkap → placeholder `[ISI_MANUAL: Total Anggaran]`.
- Kolom indeks otomatis: kolom pertama yang `align: center` dengan `width ≤ 12` (mis. `no` / `tahap`) diisi nomor urut.

## Menambah template baru (3 langkah)

1. Salin salah satu berkas di `skills/` → ubah `id`, `name`, `keywords`, `default_output`, `accent`.
2. Sesuaikan tabel slot + blueprint; pastikan setiap `slot` di blueprint ada di tabel slot.
3. Muat ulang halaman — loader memeriksa mtime berkas, jadi server tidak perlu direstart. Template langsung muncul di galeri `/`.

> [!tip] Uji cepat tanpa browser
> `curl -s localhost:8787/api/skills | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>console.log(JSON.parse(d).skills.map(s=>s.id)))"`
