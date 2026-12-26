/**
 * Verifikasi skenario bug kritis: Excel 2026 dengan nominal user
 * `Total pendapatan: 107.000.000.000` + pilihan "Tanpa Status dan Pengesahan".
 *
 * Memastikan hasil TIDAK jatuh ke fallback `Rp 22.650.000` + blok tanda tangan,
 * dan bahwa penjaga balasan LLM (truncate / nominal beda / placeholder) bekerja.
 * Jalankan: node src/scripts/checkScenarioExcel2026.js
 */
import {
  legacyAnswersFromPlan,
  validatePlanAnswers,
  normalizePlanQuestions,
} from '../lib/formatFlow.js';
import {
  buildFinalDocument,
  documentMentionsTotal,
  hasResidualPlaceholder,
  rupiah,
} from '../lib/finalDocument.js';
import { finalReplyMessage } from '../lib/finalReply.js';
import { extractJson } from '../lib/aiProvider.js';

let failures = 0;
const assert = (cond, label) => {
  if (cond) console.log(`  ✓ ${label}`);
  else {
    failures += 1;
    console.error(`  ✗ ${label}`);
  }
};

const prompt = 'Buat laporan keuangan operasional 2026 dalam Excel';

/* Rencana 6 pertanyaan gaya AI (slot xlsx) */
const questions = normalizePlanQuestions([
  {
    id: 'judul',
    slot: 'title',
    title: 'Judul Laporan & Periode',
    question: 'Judul dan periode laporan keuangan operasional 2026?',
    inputType: 'choice',
    options: [{ value: 'auto', label: 'Sesuaikan otomatis dari permintaan awal saya' }],
    allowCustom: true,
  },
  {
    id: 'pemilik',
    slot: 'owner',
    title: 'Instansi Pemilik Data',
    question: 'Instansi atau unit mana yang memiliki data keuangan ini?',
    inputType: 'choice',
    options: [{ value: 'perusahaan', label: 'Perusahaan / PT / CV' }],
    allowCustom: true,
    customRequired: true,
  },
  {
    id: 'komponen',
    slot: 'columns',
    title: 'Komponen Data',
    question: 'Komponen apa saja yang wajib ada di laporan?',
    inputType: 'choice',
    options: [{ value: 'saya-tentukan-komponen-sendiri', label: 'Saya tentukan komponen sendiri' }],
    allowCustom: true,
  },
  {
    id: 'skala',
    slot: 'scale',
    title: 'Nominal & Skala Data',
    question: 'Berapa nominal utama dan bagaimana perhitungannya?',
    inputType: 'choice',
    options: [{ value: 'saya-isikan-angka-sendiri', label: 'Saya isi angka sendiri' }],
    allowCustom: true,
  },
  {
    id: 'sheet',
    slot: 'sheets',
    title: 'Jumlah Sheet',
    question: 'Berapa sheet yang dibutuhkan?',
    inputType: 'choice',
    options: [{ value: 'standar', label: 'Standar — 2–3 sheet + ringkasan KPI' }],
    allowCustom: false,
  },
  {
    id: 'pengesahan',
    slot: 'approval',
    title: 'Status & Pengesahan',
    question: 'Perlu kolom status dan blok pengesahan?',
    inputType: 'choice',
    options: [
      { value: 'tanpa-status-dan-pengesahan', label: 'Tanpa Status dan Pengesahan' },
      { value: '2', label: 'Ya — kolom status + Disetujui & Dibuat Oleh' },

    ],
    allowCustom: true,
  },
], 'xlsx');

const answers = {
  judul: { value: 'auto', custom: 'Laporan Keuangan Operasional 2026' },
  pemilik: { value: 'perusahaan', custom: 'PT Nusantara Operasional · Kendari' },
  komponen: { value: 'saya-tentukan-komponen-sendiri', custom: 'Pendapatan, Pengeluaran, Utang, Aset, Pajak' },
  skala: { value: 'saya-isikan-angka-sendiri', custom: 'Total pendapatan: 107.000.000.000' },
  sheet: { value: 'standar', custom: '' },
  pengesahan: { value: 'tanpa-status-dan-pengesahan', custom: '' },
};
console.log('— Skenario Excel 2026 (6/6 jawaban) —');
const validation = validatePlanAnswers(questions, answers);
assert(validation.ok && validation.filled === 6, '6/6 jawaban valid');

const mapped = legacyAnswersFromPlan({ docType: 'xlsx', prompt, questions, answers: validation.answers });
const { document, ctx, plan } = buildFinalDocument({ answers: mapped.answers, prompt });

assert(mapped.meta.modeTtd === 'none', 'pilihan "Tanpa Status dan Pengesahan" → mode tanda tangan none');
assert(ctx.data.mode === 'isi', 'mode data = isi (nominal user dipakai)');
assert(ctx.judul === 'Laporan Keuangan Operasional 2026', `judul dari jawaban user (${ctx.judul})`);
assert(plan.total === 107_000_000_000, `total = ${rupiah(plan.total)}`);
assert(plan.total !== 22_650_000, 'BUKAN fallback Rp 22.650.000');
const names = plan.rows.map((row) => row.name.toLowerCase());
for (const component of ['pendapatan', 'pengeluaran', 'utang', 'aset', 'pajak']) {
  assert(names.includes(component), `komponen "${component}" menjadi baris data`);
}
assert(plan.rows[0].total === 107_000_000_000, 'baris Pendapatan = nominal user');

const mainSheet = document.xlsx.sheets[0];
const flat = mainSheet.rows.map((row) => row.map((cell) => cell?.value ?? '').join('|')).join('\n');
assert(flat.includes('Rp 107.000.000.000'), 'nominal 107.000.000.000 tertulis di sheet Ringkasan');
assert(!flat.includes('22.650.000'), 'tidak ada angka dummy 22.650.000');
assert(/Total pendapatan\|\|\|\|\|=F5/.test(flat), 'baris total menunjuk baris Pendapatan (=F5)');
assert(flat.includes('Seratus tujuh miliar rupiah'), 'terbilang sesuai nominal user');
assert(/=COUNT\(|=AVERAGE\(|=SUM\(/.test(flat), 'rumus hidup tetap dipakai');

const whole = JSON.stringify(document);
assert(!/NIP\/NIK/.test(whole), 'tidak ada kolom NIP/NIK');
assert(!/stempel/i.test(whole), 'tidak ada ruang stempel');
assert(!/tanda\s+tangan/i.test(whole), 'tidak ada blok tanda tangan');
assert(!hasResidualPlaceholder(document), 'nol placeholder merah');

console.log('— Pesan ringkasan (reply_message) —');
const reply = finalReplyMessage(ctx, plan, document);
assert(reply.includes('Excel (.xlsx)'), 'menyebut format Excel (.xlsx)');
assert(reply.includes('107.000.000.000'), 'menyebut total 107.000.000.000');
assert(reply.includes('sheet'), 'menyebut sheet + rumus (bukan tabel anggaran)');
assert(!reply.includes('22.650.000'), 'tidak menyebut angka dummy');
assert(!/terbilang otomatis/i.test(reply), 'tidak menyebut "terbilang otomatis" untuk XLSX');
assert(!/Blok tanda tangan/i.test(reply), 'tidak menyebut blok tanda tangan untuk XLSX');
assert(/Tanpa blok status dan pengesahan/i.test(reply), 'menyatakan tanpa blok pengesahan');
console.log(`  · ${reply.split('\n').filter(Boolean).slice(0, 2).join(' / ').slice(0, 220)}`);


console.log('— DOCX "Tanpa blok tanda tangan" tetap bersih —');
{
  const docxPrompt = 'Buat proposal pelatihan literasi digital untuk UMKM';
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
    sender: { value: '', custom: 'PT Nusantara Karya Mandiri\nJl. Ahmad Yani No. 12, Kendari 93111\nTelp. (0401) 123456' },
    recipient: { value: '', custom: 'Direktur PT Sinar Abadi · di Kendari · 26 Desember 2026' },
    content: { value: '', custom: 'Total anggaran: Rp 250.000.000' },
    style: { value: '', custom: 'Ringkas 2 halaman' },
    signer: { value: '', custom: 'Tanpa blok tanda tangan' },
  };
  const docxValidation = validatePlanAnswers(docxQuestions, docxAnswers);
  const docxMapped = legacyAnswersFromPlan({ docType: 'docx', prompt: docxPrompt, questions: docxQuestions, answers: docxValidation.answers });
  const docx = buildFinalDocument({ answers: docxMapped.answers, prompt: docxPrompt });
  const html = docx.document.docx.html;
  assert(docxMapped.meta.modeTtd === 'none', 'mode tanda tangan docx none terdeteksi dari teks bebas');
  assert(docx.plan.total === 250_000_000, `total docx memakai nominal user (${rupiah(docx.plan.total)})`);
  assert(!/class="signature"/.test(html), 'tanpa tabel tanda tangan');
  assert(!/NIP\/NIK/.test(html) && !/stamp-box/.test(html), 'tanpa NIP/NIK & stempel');
  assert(/diterbitkan secara elektronik/i.test(html), 'penutup pernyataan elektronik');
}

console.log('— Penjaga balasan LLM —');
assert(extractJson('```json\n{"guardrail_status":"allowed","document":{"doc_type":"xlsx"}}\n```').document.doc_type === 'xlsx', 'code fence json dibersihkan');
assert(extractJson('Berikut hasilnya:\n```json\n{"a":1,}\n```\nSemoga membantu').a === 1, 'teks pembuka/penutup + koma menggantung ditoleransi');
assert(extractJson('```json\n{"a":{"b":[1,2,3]}}').a.b.length === 3, 'fence terpotong (tanpa penutup) tetap terbaca');
assert(documentMentionsTotal(document, 107_000_000_000), 'penjaga nominal: dokumen sah lolos');
const dummy = { doc_type: 'xlsx', xlsx: { sheets: [{ name: 'Ringkasan', rows: [[{ value: 'Total Anggaran' }, { value: 'Rp 22.650.000' }]] }] } };
assert(!documentMentionsTotal(dummy, 107_000_000_000), 'penjaga nominal: angka dummy 22.650.000 ditolak');

console.log('— Regresi mode estimasi multi-sheet —');
{
  const estQuestions = normalizePlanQuestions([
    { id: 'title', slot: 'title', title: 'Judul', question: 'Judul?', inputType: 'text' },
    { id: 'owner', slot: 'owner', title: 'Pemilik', question: 'Pemilik?', inputType: 'text' },
    { id: 'columns', slot: 'columns', title: 'Kolom', question: 'Kolom?', inputType: 'text' },
    { id: 'scale', slot: 'scale', title: 'Skala', question: 'Skala?', inputType: 'text' },
    { id: 'sheets', slot: 'sheets', title: 'Sheet', question: 'Sheet?', inputType: 'text' },
    { id: 'approval', slot: 'approval', title: 'Pengesahan', question: 'Pengesahan?', inputType: 'text' },
  ], 'xlsx');
  const estAnswers = {
    title: { value: '', custom: 'RAB Renovasi Gudang 2026' },
    owner: { value: '', custom: 'PT Nusantara Karya Mandiri · Kendari' },
    columns: { value: '', custom: 'Uraian, Volume, Satuan, Harga Satuan, Jumlah' },
    scale: { value: '', custom: 'Estimasi angka realistis otomatis' },
    sheets: { value: '', custom: 'Komprehensif — 4 sheet' },
    approval: { value: '', custom: 'Disetujui: Dr. Budi Hartono — Direktur Utama\nDibuat: Rina Lestari — Staf Keuangan' },
  };
  const estValidation = validatePlanAnswers(estQuestions, estAnswers);
  const estMapped = legacyAnswersFromPlan({ docType: 'xlsx', prompt: 'Buat RAB renovasi gudang', questions: estQuestions, answers: estValidation.answers });
  const est = buildFinalDocument({ answers: estMapped.answers, prompt: 'Buat RAB renovasi gudang' });
  const sheetFlat = est.document.xlsx.sheets[0].rows.map((row) => row.map((c) => c?.value ?? '').join('|')).join('\n');
  assert(est.plan.source.startsWith('estimasi'), 'mode estimasi tetap memakai bank estimasi');
  assert(/=SUM\(/.test(sheetFlat), 'mode estimasi memakai SUM untuk total');
  assert(est.document.xlsx.sheets.length >= 3, 'permintaan multi-sheet dihormati');
  assert(/Pengesahan/.test(sheetFlat) && /Dr\. Budi Hartono/.test(sheetFlat), 'blok pengesahan muncul saat diminta');
}

console.log(failures === 0 ? '\nSEMUA PEMERIKSAAN LULUS' : `\n${failures} PEMERIKSAAN GAGAL`);
process.exit(failures === 0 ? 0 : 1);

