/**
 * Verifikasi anti silent-fallback + validator kontrak output + observabilitas.
 *
 * Menguji:
 *  1. `validateGeneratedOutput()` — format salah, placeholder, tanda tangan tak
 *     diminta (dibersihkan/ditolak), nominal user.
 *  2. `evaluateReplyMessage()` — ringkasan harus sesuai format & judul.
 *  3. `generateFinalWithAi()` dengan `complete` palsu — retry 1× saat JSON rusak,
 *     lalu 502/504 yang jujur (TIDAK pernah mengembalikan dokumen dummy).
 *  4. `recordAiFailure()` — log terstruktur tanpa membocorkan API key.
 *
 * Jalankan: node src/scripts/checkAntiFallback.js
 */
import {
  legacyAnswersFromPlan,
  normalizePlanQuestions,
  validatePlanAnswers,
} from '../lib/formatFlow.js';
import { buildFinalDocument, rupiah } from '../lib/finalDocument.js';
import { generateFinalWithAi } from '../lib/finalGenerator.js';
import {
  evaluateReplyMessage,
  structuralErrors,
  validateGeneratedOutput,
} from '../lib/outputValidator.js';
import { AiProviderError } from '../lib/aiProvider.js';
import { getAiFailureStats, recordAiFailure, redactSecrets } from '../lib/telemetry.js';

let failures = 0;
const assert = (cond, label) => {
  if (cond) console.log(`  ✓ ${label}`);
  else {
    failures += 1;
    console.error(`  ✗ ${label}`);
  }
};

/* ------------------------------------------------------------------ *
 * Konteks skenario Excel 2026 (107.000.000.000, tanpa pengesahan)
 * ------------------------------------------------------------------ */

const prompt = 'Buat laporan keuangan operasional 2026 dalam Excel';
const questions = normalizePlanQuestions([
  { id: 'judul', slot: 'title', title: 'Judul', question: 'Judul?', inputType: 'choice', options: [{ value: 'auto', label: 'Otomatis' }], allowCustom: true },
  { id: 'pemilik', slot: 'owner', title: 'Instansi', question: 'Instansi?', inputType: 'choice', options: [{ value: 'perusahaan', label: 'Perusahaan' }], allowCustom: true, customRequired: true },
  { id: 'komponen', slot: 'columns', title: 'Komponen', question: 'Komponen?', inputType: 'choice', options: [{ value: 'custom', label: 'Saya tentukan komponen sendiri' }], allowCustom: true },
  { id: 'skala', slot: 'scale', title: 'Nominal', question: 'Nominal?', inputType: 'choice', options: [{ value: 'isi', label: 'Saya isi angka sendiri' }], allowCustom: true },
  { id: 'sheet', slot: 'sheets', title: 'Sheet', question: 'Sheet?', inputType: 'choice', options: [{ value: 'standar', label: 'Standar' }], allowCustom: false },
  { id: 'pengesahan', slot: 'approval', title: 'Pengesahan', question: 'Pengesahan?', inputType: 'choice', options: [{ value: 'tanpa-status-dan-pengesahan', label: 'Tanpa Status dan Pengesahan' }], allowCustom: true },
], 'xlsx');
const answers = {
  judul: { value: 'auto', custom: 'Laporan Keuangan Operasional 2026' },
  pemilik: { value: 'perusahaan', custom: 'PT Nusantara Operasional · Kendari' },
  komponen: { value: 'custom', custom: 'Pendapatan, Pengeluaran, Utang, Aset, Pajak' },
  skala: { value: 'isi', custom: 'Total pendapatan: 107.000.000.000' },
  sheet: { value: 'standar', custom: '' },
  pengesahan: { value: 'tanpa-status-dan-pengesahan', custom: '' },
};
const mapped = legacyAnswersFromPlan({ docType: 'xlsx', prompt, questions, answers: validatePlanAnswers(questions, answers).answers });
const baseline = buildFinalDocument({ answers: mapped.answers, prompt });
const ctx = baseline.ctx;
const plan = baseline.plan;
const goodDoc = baseline.document;
const fmt = (amount) => rupiah(amount);


console.log('— Validator struktur & format —');
{
  assert(structuralErrors(goodDoc, 'xlsx').length === 0, 'XLSX sah → tanpa error struktur');
  const wrong = { doc_type: 'docx', docx: { html: '<p>'.padEnd(120, 'x') + '</p>' } };
  const errors = structuralErrors(wrong, 'xlsx');
  assert(errors.some((item) => item.code === 'doc_type_mismatch' || item.code === 'format_payload_mismatch'), 'DOCX dikirim untuk permintaan XLSX → ditolak');
  assert(structuralErrors({ doc_type: 'xlsx', xlsx: { sheets: [] } }, 'xlsx').some((item) => item.code === 'missing_sheets'), 'XLSX tanpa sheet → ditolak');
  assert(structuralErrors({ doc_type: 'pptx', pptx: { slides: [] } }, 'pptx').some((item) => item.code === 'missing_slides'), 'PPTX tanpa slide → ditolak');
  assert(structuralErrors({ doc_type: 'docx', docx: { html: '' } }, 'docx').some((item) => item.code === 'missing_docx_html'), 'DOCX tanpa HTML → ditolak');
}

console.log('— Placeholder & nominal —');
{
  const dirty = JSON.parse(JSON.stringify(goodDoc));
  dirty.xlsx.sheets[0].rows.push([{ value: '[ISI_MANUAL: Nama Penanggung Jawab]' }]);
  const res = validateGeneratedOutput({ document: dirty, docType: 'xlsx', ctx, plan });
  assert(!res.ok && res.errors.some((item) => item.code === 'placeholder_left'), 'placeholder merah → ditolak');

  const dummy = { doc_type: 'xlsx', title: 'Laporan', xlsx: { sheets: [{ name: 'Ringkasan', rows: [[{ value: 'Total Anggaran' }, { value: 'Rp 22.650.000' }]] }] } };
  const res2 = validateGeneratedOutput({ document: dummy, docType: 'xlsx', ctx, plan });
  assert(!res2.ok && res2.errors.some((item) => item.code === 'amount_mismatch'), 'nominal dummy 22.650.000 → ditolak (amount_mismatch)');
}

console.log('— Kepatuhan "Tanpa Status dan Pengesahan" —');
{
  const withSign = JSON.parse(JSON.stringify(goodDoc));
  withSign.xlsx.sheets[0].rows.push([{ value: 'Disetujui Oleh' }, { value: 'Dr. Budi Hartono' }, { value: 'Direktur Utama' }, { value: 'NIP/NIK: 19750512 200501 1 002' }]);
  withSign.xlsx.sheets[0].rows.push([{ value: 'Ruang tanda tangan & stempel pemimpin' }]);
  const res = validateGeneratedOutput({ document: withSign, docType: 'xlsx', ctx, plan });
  assert(res.ok, 'baris tanda tangan/NIP/stempel dibersihkan → dokumen tetap diterima');
  assert(res.sanitized && res.removedArtifacts >= 2, `artefak dibersihkan (${res.removedArtifacts} baris)`);
  const flat = JSON.stringify(res.document);
  assert(!/NIP\/NIK/.test(flat) && !/stempel/i.test(flat), 'hasil bersih tanpa NIP/NIK & stempel');

  // DOCX: tabel tanda tangan + NIP dibuang, diganti pernyataan elektronik.
  const docxPrompt = 'Buat proposal pelatihan literasi digital';
  const docxQuestions = normalizePlanQuestions([
    { id: 'title', slot: 'title', title: 'Judul', question: 'Judul?', inputType: 'text' },
    { id: 'sender', slot: 'sender', title: 'Pengirim', question: 'Pengirim?', inputType: 'text' },
    { id: 'recipient', slot: 'recipient', title: 'Penerima', question: 'Penerima?', inputType: 'text' },
    { id: 'content', slot: 'content', title: 'Poin', question: 'Poin?', inputType: 'text' },
    { id: 'style', slot: 'style', title: 'Gaya', question: 'Gaya?', inputType: 'text' },
    { id: 'signer', slot: 'signer', title: 'Penanda tangan', question: 'Penanda tangan?', inputType: 'text' },
  ], 'docx');
  const docxAnswers = {
    title: { value: '', custom: 'Proposal Pelatihan Literasi Digital 2026' },
    sender: { value: '', custom: 'PT Nusantara Karya Mandiri\nJl. Ahmad Yani No. 12, Kendari 93111' },
    recipient: { value: '', custom: 'Direktur PT Sinar Abadi · di Kendari · 26 Desember 2026' },
    content: { value: '', custom: 'Total anggaran: Rp 250.000.000' },
    style: { value: '', custom: 'Standar 4 halaman' },
    signer: { value: '', custom: 'Tanpa blok tanda tangan' },
  };
  const docxMapped = legacyAnswersFromPlan({ docType: 'docx', prompt: docxPrompt, questions: docxQuestions, answers: validatePlanAnswers(docxQuestions, docxAnswers).answers });
  const docxBase = buildFinalDocument({ answers: docxMapped.answers, prompt: docxPrompt });
  const dirty = JSON.parse(JSON.stringify(docxBase.document));
  dirty.docx.html += '<table class="signature"><tbody><tr><td><p>Menyetujui,</p><p class="stamp-box"><em>[Tanda Tangan &amp; Stempel]</em></p><p><u><strong>Dr. Budi Hartono</strong></u></p><p>NIP/NIK: 19750512 200501 1 002</p></td></tr></tbody></table>';
  const docxRes = validateGeneratedOutput({ document: dirty, docType: 'docx', ctx: docxBase.ctx, plan: docxBase.plan });
  assert(docxRes.ok && docxRes.sanitized, 'DOCX: blok tanda tangan tak diminta dibersihkan');
  assert(!/class="signature"|NIP\/NIK|stamp-box/.test(docxRes.document.docx.html), 'DOCX: tabel tanda tangan + NIP + stempel hilang');
  assert(/diterbitkan secara elektronik/i.test(docxRes.document.docx.html), 'DOCX: diganti pernyataan penerbitan elektronik');
}

console.log('— Kesesuaian reply_message —');
{
  const good = evaluateReplyMessage({
    reply: `Sheet Excel untuk ${ctx.judul} sudah lengkap dengan total ${fmt(plan.total)}.`,
    docType: 'xlsx',
    title: ctx.judul,
    ctx,
    document: goodDoc,
  });
  assert(good.ok && !good.replaced, 'ringkasan sesuai format & judul → lolos');

  const wrongFormat = evaluateReplyMessage({
    reply: 'Blok tanda tangan 1 pihak sudah lengkap (NIP/NIK + stempel).',
    docType: 'xlsx',
    title: ctx.judul,
    ctx,
    document: goodDoc,
    fallback: 'FALLBACK-RINGKASAN',
  });
  assert(!wrongFormat.ok && wrongFormat.reply === 'FALLBACK-RINGKASAN', 'ringkasan template salah format → diganti ringkasan format');
  assert(wrongFormat.errors.some((item) => item.code === 'reply_format_missing'), 'error reply_format_missing terdeteksi');
  assert(wrongFormat.errors.some((item) => item.code === 'reply_signature_claim'), 'klaim tanda tangan saat mode none terdeteksi');

  const slideWord = evaluateReplyMessage({
    reply: `Semua slide untuk ${ctx.judul} siap.`,
    docType: 'xlsx',
    title: ctx.judul,
    ctx,
    document: goodDoc,
  });
  assert(!slideWord.ok && slideWord.errors.some((item) => item.code === 'reply_format_conflict'), 'XLSX menyebut "slide" → ditolak');

  const noTitle = evaluateReplyMessage({
    reply: 'Sheet Excel sudah siap dipakai dengan rumus lengkap.',
    docType: 'xlsx',
    title: ctx.judul,
    ctx,
    document: goodDoc,
  });
  assert(!noTitle.ok && noTitle.errors.some((item) => item.code === 'reply_title_missing'), 'ringkasan tanpa judul dokumen → ditolak');
}


console.log('— Retry & error jujur (complete palsu) —');
const okPayload = () => ({
  guardrail_status: 'allowed',
  doc_type: 'xlsx',
  reply_message: `Sheet Excel untuk ${ctx.judul} sudah siap dengan total ${fmt(plan.total)}.`,
  document: goodDoc,
});
const completionOf = (content, extra = {}) => ({
  content,
  tokens: 100,
  promptTokens: 60,
  completionTokens: 40,
  latencyMs: 10,
  model: 'fake-model',
  finishReason: 'stop',
  truncated: false,
  ...extra,
});
const runGenerate = (complete) => generateFinalWithAi({
  messagesFor: (attempt) => [{ role: 'user', content: `percobaan ${attempt}` }],
  ctx,
  plan,
  accent: '#808000',
  complete,
});

{
  let calls = 0;
  const res = await runGenerate(async () => {
    calls += 1;
    if (calls === 1) return completionOf('{"guardrail_status":"allowed","document":{"doc_type":"xlsx"');
    return completionOf(JSON.stringify(okPayload()));
  });
  assert(res.ok, 'JSON rusak → retry 1× → berhasil');
  assert(res.attempts === 2 && res.failures.length === 1, 'tercatat 2 percobaan (1 gagal)');
  assert(res.failures[0].code === 'json_parse_error', 'kegagalan pertama berkode json_parse_error');
  assert(res.document?.doc_type === 'xlsx' && !res.replyReplaced, 'dokumen + ringkasan valid dipakai');
}

{
  const res = await runGenerate(async () => completionOf('<html>bukan json</html>'));
  assert(!res.ok && res.status === 502, 'semua percobaan gagal → status 502');
  assert(res.failures.length === 2 && !res.document, 'tidak ada dokumen dummy yang dikembalikan');
}

{
  const wrongDoc = { doc_type: 'docx', title: 'Laporan', docx: { html: `<p>${'Isi dokumen salah format. '.repeat(6)}</p>` } };
  const res = await runGenerate(async () => completionOf(JSON.stringify({ guardrail_status: 'allowed', document: wrongDoc, reply_message: 'ini DOCX' })));
  assert(!res.ok && res.failures.every((item) => item.code === 'validation_failed'), 'format salah (DOCX untuk XLSX) → validation_failed di semua percobaan');
  assert(res.failures[0].reasonCode === 'doc_type_mismatch', 'kode spesifik doc_type_mismatch tersimpan di reasonCode');
}

{
  const res = await runGenerate(async () => completionOf('{"guardrail_status":"allowed"', { truncated: true, finishReason: 'length' }));
  assert(!res.ok && res.failures.every((item) => item.code === 'truncated'), 'balasan terpotong → ditolak (truncated)');
}

{
  const res = await runGenerate(async () => {
    throw new AiProviderError('Timeout setelah 180000 ms', { status: 0, code: 'timeout' });
  });
  assert(!res.ok && res.status === 504, 'timeout provider → status 504');
  assert(res.failures.every((item) => item.code === 'timeout'), 'kegagalan berkode timeout');
}

{
  const res = await runGenerate(async () => completionOf(JSON.stringify({ guardrail_status: 'blocked_unsafe', reply_message: 'Maaf, tidak bisa dibantu.' })));
  assert(res.blocked === true && res.violationType === 'blocked_unsafe', 'guardrail blocked diteruskan sebagai blocked, bukan dokumen');
}

{
  const dummy = { doc_type: 'xlsx', title: 'Laporan', xlsx: { sheets: [{ name: 'Ringkasan', rows: [[{ value: 'Total Anggaran' }, { value: 'Rp 22.650.000' }]] }] } };
  const res = await runGenerate(async () => completionOf(JSON.stringify({ guardrail_status: 'allowed', document: dummy, reply_message: 'Total Rp 22.650.000' })));
  assert(!res.ok && res.failures.some((item) => item.code === 'validation_failed' && item.reasonCode === 'amount_mismatch'), 'nominal dummy 22.650.000 → validation_failed (amount_mismatch), tidak lolos');
}

{
  const withSign = JSON.parse(JSON.stringify(goodDoc));
  withSign.xlsx.sheets[0].rows.push([{ value: 'Disetujui Oleh' }, { value: 'Dr. Budi' }, { value: 'Direktur' }, { value: 'NIP/NIK: 19750512' }]);
  const res = await runGenerate(async () => completionOf(JSON.stringify({
    guardrail_status: 'allowed',
    doc_type: 'xlsx',
    reply_message: `Sheet Excel untuk ${ctx.judul} siap.`,
    document: withSign,
  })));
  assert(res.ok && res.sanitized === true, 'tanda tangan tak diminta dibersihkan (sanitized) lalu diterima');
  assert(!/NIP\/NIK/.test(JSON.stringify(res.document)), 'dokumen tersimpan bersih dari NIP/NIK');
}

{
  const res = await runGenerate(async () => completionOf(JSON.stringify({
    guardrail_status: 'allowed',
    doc_type: 'xlsx',
    reply_message: 'Blok tanda tangan 1 pihak sudah lengkap (NIP/NIK + stempel).',
    document: goodDoc,
  })));
  assert(res.ok && res.replyReplaced === true, 'ringkasan AI salah format → diganti ringkasan format yang benar');
  assert(res.replyMessage.includes('107.000.000.000') && /tanpa blok status dan pengesahan/i.test(res.replyMessage), 'ringkasan pengganti menyebut total user + tanpa pengesahan');
}

console.log('— Observabilitas kegagalan AI —');
{
  const before = getAiFailureStats();
  recordAiFailure({
    phase: 'generate',
    sessionId: 'sess-uji-1',
    docType: 'xlsx',
    model: 'fake-model',
    code: 'timeout',
    finishReason: 'length',
    detail: 'Authorization: Bearer sk-abcdefghijklmnop123456 timeout',
    attempt: 1,
    retry: true,
  });
  const after = getAiFailureStats();
  assert(after.failures === before.failures + 1, 'counter kegagalan bertambah');
  assert(after.retries === before.retries + 1, 'counter retry bertambah');
  assert(after.breakdown.timeout >= 1, 'breakdown per kode terisi');
  assert(after.recent[0].session_id === 'sess-uji-1' && after.recent[0].phase === 'generate', 'entri terstruktur memuat session_id + phase');
  assert(after.recent[0].finish_reason === 'length' && after.recent[0].doc_type === 'xlsx', 'entri memuat finish_reason + doc_type');
  assert(!JSON.stringify(after.recent).includes('sk-abcdefghijklmnop123456'), 'API key tidak bocor ke log');
  assert(redactSecrets('Bearer sk-abcdefghijklmnop123456').includes('***'), 'redactSecrets menyamarkan token');
}

console.log(failures === 0 ? '\nSEMUA PEMERIKSAAN LULUS' : `\n${failures} PEMERIKSAAN GAGAL`);
process.exit(failures === 0 ? 0 : 1);

