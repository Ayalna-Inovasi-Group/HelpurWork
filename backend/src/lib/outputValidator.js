import { documentPlaceholderLabels, escapeHtml, normalizeDocType } from './documentFormats.js';
import { documentMentionsTotal } from './finalDocument.js';

/**
 * Validator kontrak output AI (STRICT POST-GENERATION VALIDATOR).
 *
 * Dijalankan SEBELUM dokumen hasil LLM disimpan ke database / dikirim ke
 * frontend. Tujuannya menutup celah "dokumen palsu / melenceng":
 *  1. struktur harus sesuai format yang dipilih user (xlsx/pptx/docx),
 *  2. tidak boleh ada placeholder merah `[ISI_MANUAL: ...]`,
 *  3. bila user memilih "Tanpa Status dan Pengesahan", tidak boleh muncul blok
 *     tanda tangan, NIP/NIK, atau kotak stempel — bila muncul, dibersihkan; bila
 *     tetap tersisa, kandidat DITOLAK (memicu retry / error jujur),
 *  4. nominal yang ditulis user wajib jadi basis perhitungan (bila ada),
 *  5. `reply_message` harus merangkum format & judul yang benar-benar dihasilkan.
 */

const SIG_PATTERNS = [
  /class=["']signature["']/i,
  /class=["']stamp-box["']/i,
  /stamp-box/i,
  /NIP\s*\/?\s*NIK/i,
  /\[?\s*Tanda\s*Tangan\s*(?:&|dan)?\s*Stempel\s*\]?/i,
  /ruang\s+tanda\s+tangan/i,
  /\bstempel\b/i,
];

function deepClone(value) {
  try {
    return JSON.parse(JSON.stringify(value));
  } catch {
    return value;
  }
}

/* ------------------------------------------------------------------ *
 * 1. Validasi struktur sesuai format terpilih
 * ------------------------------------------------------------------ */

/** Daftar error struktur (kosong = format benar). */
export function structuralErrors(document, docType) {
  const errors = [];
  if (!document || typeof document !== 'object') {
    return [{ code: 'empty_document', message: 'Dokumen hasil AI kosong.' }];
  }
  const type = normalizeDocType(docType) || normalizeDocType(document.doc_type);
  if (!type) {
    return [{ code: 'unknown_doc_type', message: 'Unrecognized document format (doc_type).' }];
  }
  const declared = normalizeDocType(document.doc_type);
  if (declared && declared !== type) {
    errors.push({
      code: 'doc_type_mismatch',
      message: `Dokumen berformat ${declared}, padahal user memilih ${type}.`,
    });
  }
  // Payload format lain tidak boleh "menumpang" (mis. html DOCX pada permintaan XLSX).
  if (type === 'xlsx' && (document.docx?.html || document.pptx?.slides?.length)) {
    errors.push({ code: 'format_payload_mismatch', message: 'Dokumen XLSX memuat payload DOCX/PPTX.' });
  }
  if (type === 'pptx' && (document.docx?.html || document.xlsx?.sheets?.length)) {
    errors.push({ code: 'format_payload_mismatch', message: 'Dokumen PPTX memuat payload DOCX/XLSX.' });
  }
  if (type === 'docx' && (document.pptx?.slides?.length || document.xlsx?.sheets?.length)) {
    errors.push({ code: 'format_payload_mismatch', message: 'Dokumen DOCX memuat payload PPTX/XLSX.' });
  }

  if (type === 'xlsx') {
    const sheets = document?.xlsx?.sheets;
    if (!Array.isArray(sheets) || sheets.length === 0) {
      errors.push({ code: 'missing_sheets', message: 'The XLSX document contains no sheets.' });
    } else {
      const empty = sheets.findIndex((sheet) => !Array.isArray(sheet?.rows) || sheet.rows.length === 0);
      if (empty !== -1) {
        errors.push({ code: 'empty_sheet', message: `Sheet ${empty + 1} has no data rows.` });
      }
      const cells = sheets.reduce((sum, sheet) => sum + (sheet?.rows || []).reduce((acc, row) => acc + (Array.isArray(row) ? row.length : 0), 0), 0);
      if (!cells) errors.push({ code: 'empty_sheets', message: 'Seluruh sel XLSX kosong.' });
    }
  } else if (type === 'pptx') {
    const slides = document?.pptx?.slides;
    if (!Array.isArray(slides) || slides.length === 0) {
      errors.push({ code: 'missing_slides', message: 'The PPTX document contains no slides.' });
    } else {
      const blank = slides.findIndex((slide) => !String(slide?.title || '').trim() && !String(slide?.content || '').trim());
      if (blank !== -1) {
        errors.push({ code: 'empty_slide', message: `Slide ke-${blank + 1} kosong.` });
      }
    }
  } else if (type === 'docx') {
    const html = document?.docx?.html;
    if (typeof html !== 'string' || !html.trim()) {
      errors.push({ code: 'missing_docx_html', message: 'The DOCX document contains no HTML content.' });
    } else if (html.replace(/<[^>]+>/g, '').trim().length < 40) {
      errors.push({ code: 'docx_too_short', message: 'The DOCX content is too short to be considered complete.' });
    }
  }
  return errors;
}

/* ------------------------------------------------------------------ *
 * 2. Placeholder merah
 * ------------------------------------------------------------------ */

export function placeholderErrors(document) {
  const errors = [];
  const labels = documentPlaceholderLabels(document);
  if (labels.length) {
    errors.push({
      code: 'placeholder_left',
      message: `Masih ada placeholder merah: ${labels.slice(0, 4).join(', ')}${labels.length > 4 ? '…' : ''}.`,
    });
  }
  if (JSON.stringify(document ?? {}).includes('manual-placeholder')) {
    errors.push({ code: 'placeholder_class', message: 'Masih ada class "manual-placeholder" (teks merah).' });
  }
  return errors;
}

/* ------------------------------------------------------------------ *
 * 3. Kepatuhan "Tanpa Status dan Pengesahan"
 * ------------------------------------------------------------------ */

function textMatchesSignature(text, patterns = SIG_PATTERNS) {
  const value = String(text ?? '');
  return patterns.some((pattern) => pattern.test(value));
}

/** Hitung kemunculan artefak tanda tangan/NIP/stempel di seluruh dokumen. */
export function countSignatureArtifacts(document, patterns = SIG_PATTERNS) {
  let hits = 0;
  const visit = (value) => {
    if (typeof value === 'string') {
      if (textMatchesSignature(value, patterns)) hits += 1;
      return;
    }
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    if (value && typeof value === 'object') Object.values(value).forEach(visit);
  };
  visit(document);
  return hits;
}

const REMOVE_BLOCK_RES = [
  /<table[^>]*class=["']signature["'][\s\S]*?<\/table>/gi,
  /<p[^>]*class=["']stamp-box["'][^>]*>[\s\S]*?<\/p>/gi,
  /<(p|li|tr)[^>]*>(?:(?!<\/\1>)[\s\S])*?(?:NIP\s*\/?\s*NIK|tanda\s+tangan|stempel|disetujui\s+oleh|dibuat\s+oleh)(?:(?!<\/\1>)[\s\S])*?<\/\1>/gi,
];

function stripHtmlArtifacts(html, patterns) {
  let next = String(html || '');
  let removed = 0;
  for (const re of REMOVE_BLOCK_RES) {
    next = next.replace(re, (match) => {
      if (textMatchesSignature(match, patterns)) {
        removed += 1;
        return '';
      }
      return match;
    });
  }
  if (textMatchesSignature(next, patterns)) {
    // Sisa teks lepas (bukan elemen): buang kalimat yang memuat artefak.
    next = next
      .split(/(?<=[.!?])\s+/)
      .filter((sentence) => {
        if (!textMatchesSignature(sentence, patterns)) return true;
        removed += 1;
        return false;
      })
      .join(' ');
  }
  return { html: next, removed };
}

/**
 * Bersihkan artefak tanda tangan/NIP/stempel yang TIDAK diminta user.
 * @returns {{document: object, removed: number}}
 */
export function stripSignatureArtifacts(document, docType, ctx = null, patterns = SIG_PATTERNS) {
  const next = deepClone(document);
  let removed = 0;
  const type = normalizeDocType(docType) || normalizeDocType(next?.doc_type);

  if (type === 'docx' && typeof next?.docx?.html === 'string') {
    const stripped = stripHtmlArtifacts(next.docx.html, patterns);
    removed += stripped.removed;
    if (stripped.removed) {
      const instansi = ctx?.instansi?.nama || next?.title || 'instansi';
      const kota = ctx?.waktu?.kota || '';
      const tanggal = ctx?.waktu?.tanggalLabel || '';
      const statement = `<p style="text-align:justify">This document was issued electronically by <strong>${escapeHtml(instansi)}</strong>${kota ? ` in ${escapeHtml(kota)}` : ''}${tanggal ? ` on ${escapeHtml(tanggal)}` : ''} and is valid without a wet signature.</p>`;
      next.docx.html = `${stripped.html}\n${statement}`;
    }
  } else if (type === 'xlsx' && Array.isArray(next?.xlsx?.sheets)) {
    next.xlsx.sheets = next.xlsx.sheets.map((sheet) => {
      const rows = Array.isArray(sheet?.rows) ? sheet.rows : [];
      const filtered = rows.filter((row) => {
        const joined = (Array.isArray(row) ? row : []).map((cell) => String(cell?.value ?? '')).join(' ');
        if (!joined.trim()) return true;
        if (!textMatchesSignature(joined, patterns)) return true;
        removed += 1;
        return false;
      });
      return { ...sheet, rows: filtered };
    });
  } else if (type === 'pptx' && Array.isArray(next?.pptx?.slides)) {
    next.pptx.slides = next.pptx.slides.map((slide) => {
      const content = String(slide?.content || '');
      if (!textMatchesSignature(content, patterns)) return slide;
      const stripped = stripHtmlArtifacts(content, patterns);
      removed += stripped.removed;
      return { ...slide, content: stripped.html };
    });
  }
  return { document: next, removed };
}


/* ------------------------------------------------------------------ *
 * 4. Validator utama (gabungan)
 * ------------------------------------------------------------------ */

/**
 * Validasi kontrak output sebelum disimpan/dikirim ke frontend.
 *
 * @param {object} opts
 * @param {object} opts.document    dokumen hasil LLM (sudah dinormalisasi)
 * @param {'docx'|'pptx'|'xlsx'} opts.docType format yang dipilih user
 * @param {object} [opts.ctx]       konteks wizard (instansi, waktu, penandatangan)
 * @param {object} [opts.plan]      rencana deterministik (total/hasNumbers)
 * @returns {{ok: boolean, errors: Array<{code:string,message:string}>, document: object, sanitized: boolean, removedArtifacts: number}}
 */
export function validateGeneratedOutput({ document, docType, ctx = null, plan = null } = {}) {
  const type = normalizeDocType(docType) || normalizeDocType(document?.doc_type);
  const errors = [...structuralErrors(document, type)];

  let working = document;
  let sanitized = false;
  let removedArtifacts = 0;

  // Signature compliance — hanya boleh ada bila user meminta.
  const signatureMode = ctx?.penandatangan?.mode || null;
  if (signatureMode === 'none' && type) {
    const before = countSignatureArtifacts(working);
    if (before > 0) {
      const stripped = stripSignatureArtifacts(working, type, ctx);
      working = stripped.document;
      removedArtifacts = stripped.removed;
      sanitized = stripped.removed > 0;
    }
    const after = countSignatureArtifacts(working);
    if (after > 0) {
      errors.push({
        code: 'signature_not_requested',
        message: 'The document contains a signature/ID/stamp block even though the user chose "No status and endorsement".',
      });
    }
  }

  errors.push(...placeholderErrors(working));
  if (working && typeof working === 'object') working.doc_type = type || working.doc_type;

  // Nominal user wajib jadi basis perhitungan.
  const total = Number(plan?.total) || 0;
  if (plan?.hasNumbers && total > 0 && working && !documentMentionsTotal(working, total)) {
    errors.push({
      code: 'amount_mismatch',
      message: `The amount ${total.toLocaleString('en-US')} from the user answers was not found in the AI document.`,
    });
  }

  return {
    ok: errors.length === 0,
    errors,
    document: working,
    sanitized,
    removedArtifacts,
  };
}

/* ------------------------------------------------------------------ *
 * 5. Kesesuaian reply_message dengan dokumen yang benar-benar dibuat
 * ------------------------------------------------------------------ */

const FORMAT_WORDS = {
  xlsx: { must: /(excel|xlsx|sheet|spreadsheet)/i, forbid: /\bslide\b/i, label: 'Excel (.xlsx)' },
  pptx: { must: /(powerpoint|pptx|slide|presentasi)/i, forbid: /\bsheet\b/i, label: 'PowerPoint (.pptx)' },
  docx: { must: /(word|docx|naskah|surat|proposal|laporan|dokumen)/i, forbid: /\bslide\b.*\bsheet\b/i, label: 'Word (.docx)' },
};

/**
 * Periksa (dan bila perlu ganti) `reply_message` agar benar-benar merangkum
 * format + judul yang dihasilkan, tanpa klaim blok tanda tangan yang tak diminta.
 *
 * @returns {{ok: boolean, reply: string, errors: Array<{code:string,message:string}>, replaced: boolean}}
 */
export function evaluateReplyMessage({ reply, docType, title = '', ctx = null, document = null, fallback = '' } = {}) {
  const type = normalizeDocType(docType) || normalizeDocType(document?.doc_type) || 'docx';
  const errors = [];
  const text = String(reply || '').trim();
  const words = FORMAT_WORDS[type] || FORMAT_WORDS.docx;

  if (!text) {
    errors.push({ code: 'reply_empty', message: 'reply_message kosong.' });
  } else {
    if (/\[ISI_MANUAL/i.test(text)) {
      errors.push({ code: 'reply_placeholder', message: 'reply_message memuat placeholder merah.' });
    }
    if (!words.must.test(text)) {
      errors.push({ code: 'reply_format_missing', message: `reply_message does not mention the ${words.label} format.` });
    }
    if (words.forbid.test(text)) {
      errors.push({ code: 'reply_format_conflict', message: `reply_message menyebut struktur format lain (${words.label}).` });
    }
    // Judul harus benar-benar disebut (minimal separuh kata kunci judul muncul).
    const titleWords = String(title || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word.length >= 4);
    const replyLower = text.toLowerCase();
    if (titleWords.length) {
      const present = titleWords.filter((word) => replyLower.includes(word)).length;
      if (present < Math.ceil(titleWords.length / 2)) {
        errors.push({ code: 'reply_title_missing', message: 'reply_message does not mention the generated document title.' });
      }
    }
    // Frasa "tanpa blok pengesahan" bukan klaim tanda tangan — abaikan sebelum menilai.
    const claimText = text.replace(/\b(?:tanpa|tidak\s+(?:perlu|ada))\b[^.;\n]{0,60}?\b(?:tanda\s*tangan|pengesahan|nip\s*\/?\s*nik|stempel)\b/gi, '');
    if ((ctx?.penandatangan?.mode || '') === 'none'
      && /(tanda\s*tangan|nip\s*\/?\s*nik|stempel|pengesahan|disetujui\s+oleh|dibuat\s+oleh)/i.test(claimText)) {
      errors.push({
        code: 'reply_signature_claim',
        message: 'reply_message menyebut tanda tangan/pengesahan padahal user memilih "tanpa pengesahan".',
      });
    }
  }

  const ok = errors.length === 0;
  if (ok) return { ok: true, reply: text, errors, replaced: false };
  return { ok: false, reply: fallback || text, errors, replaced: Boolean(fallback) };
}

