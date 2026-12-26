/**
 * Language awareness — Bahasa Indonesia (`id`) adalah bahasa DEFAULT HelpurWork,
 * English (`en`) adalah pilihan kedua.
 *
 * Frontend mengirim bahasa aktif pada setiap request:
 *  - header `X-HelpUrWork-Lang: id|en`
 *  - field `lang` pada body `POST /api/chat`, `/api/chat/plan`, `/api/chat/generate`
 *
 * Nilai ini dipakai untuk menentukan bahasa balasan AI, 6 pertanyaan dinamis,
 * pesan penolakan guardrail, dan peringatan otomatis.
 */

export const LANGS = ['id', 'en'];
export const DEFAULT_LANG = 'id';

/** Normalisasi input bebas (`id`, `in`, `en`, `en-US`, …) → `id` | `en`. */
export function normalizeLang(value) {
  const raw = String(value ?? '').trim().toLowerCase();
  if (!raw) return DEFAULT_LANG;
  if (raw === 'en' || raw.startsWith('en-') || raw.startsWith('en_')) return 'en';
  // `in` adalah kode lama ISO untuk Bahasa Indonesia.
  if (raw === 'id' || raw === 'in' || raw.startsWith('id-') || raw.startsWith('in-')) return 'id';
  return DEFAULT_LANG;
}

/** Ambil bahasa dari body request atau header (fallback: default `id`). */
export function langFromRequest(req, body = null) {
  const fromBody = body && typeof body === 'object' ? body.lang : null;
  const fromHeader = typeof req?.get === 'function'
    ? (req.get('x-helpurwork-lang') || req.get('accept-language'))
    : null;
  return normalizeLang(fromBody || fromHeader);
}

/** Instruksi bahasa yang disuntikkan ke system prompt AI (per bahasa aktif). */
export function languageDirective(lang) {
  if (normalizeLang(lang) === 'en') {
    return `=== ACTIVE LANGUAGE: ENGLISH (en) ===
- Write EVERY assistant reply, all 6 dynamic questions, and the generated document content in clear, professional English.
- If the user explicitly requests another language for the document (e.g. Indonesian or Japanese), follow the user's request for the document content only; keep assistant replies in English.`;
  }
  return `=== BAHASA AKTIF: BAHASA INDONESIA (id) ===
- Tulis SEMUA balasan asisten, keenam pertanyaan dinamis, dan isi dokumen yang dihasilkan dalam Bahasa Indonesia yang jelas, formal, dan profesional.
- Istilah teknis (DOCX, PPTX, XLSX, KPI) tetap boleh memakai bentuk aslinya.
- Jika user secara eksplisit meminta dokumen dalam bahasa lain (mis. Inggris), ikuti permintaan user untuk isi dokumen saja; balasan asisten tetap Bahasa Indonesia.`;
}

/** Teks balasan chat yang dipakai backend (mengikuti bahasa aktif). */
export const CHAT_COPY = {
  id: {
    revisionHint: [
      'Saya belum menemukan perubahan yang bisa saya terapkan otomatis dari pesan itu.',
      'Contoh revisi yang bisa diproses langsung: "gandakan anggaran", "tambahkan slide kesimpulan", "tambahkan bab risiko", atau "ubah judulnya menjadi ...".',
      'Anda juga bisa menyunting teks langsung di Live Preview seperti di Microsoft Office, lalu klik Ekspor.',
    ].join('\n\n'),
    revisionUpdated: 'Dokumen di Live Preview sudah diperbarui. Periksa hasilnya, lalu ekspor ulang bila sudah sesuai.',
    revisionDefault: 'Dokumen sudah diperbarui sesuai permintaan. Silakan periksa Live Preview dan ekspor ulang bila perlu.',
    formatChosen: (label) => `Format dipilih: ${label}`,
    answersSubmitted: (summary) => `Jawaban 6/6 terkirim:\n${summary}`,
  },
  en: {
    revisionHint: [
      'I could not find a change I can apply automatically from that message.',
      'Examples of revisions that can be processed directly: "double the budget", "add a conclusion slide", "add a risk chapter", or "change the title to ...".',
      'You can also edit any text directly in the Live Preview like Microsoft Office, then click Export.',
    ].join('\n\n'),
    revisionUpdated: 'The document in the Live Preview has been updated. Review the result, then export again if it looks right.',
    revisionDefault: 'The document has been updated as requested. Please review the Live Preview and export again if needed.',
    formatChosen: (label) => `Format selected: ${label}`,
    answersSubmitted: (summary) => `6/6 answers submitted:\n${summary}`,
  },
};

export function chatCopy(lang) {
  return CHAT_COPY[normalizeLang(lang)] || CHAT_COPY[DEFAULT_LANG];
}
