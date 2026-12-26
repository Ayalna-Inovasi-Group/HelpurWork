/**
 * Verifikasi mandiri alur baru 3 tahap (tanpa DB / LLM):
 *   pilih format → 6 pertanyaan dinamis → 6 jawaban → dokumen final 100% lengkap.
 * Jalankan: node src/scripts/checkFormatFlow.js
 */
import {
  FORMAT_CHOICES,
  PLAN_TOTAL,
  buildLocalQuestionPlan,
  legacyAnswersFromPlan,
  normalizePlanQuestions,
  summarizePlanAnswers,
  validatePlanAnswers,
} from '../lib/formatFlow.js';
import { buildFinalDocument, hasResidualPlaceholder } from '../lib/finalDocument.js';
import { skillsPromptFor, TEMPLATE_REFERENCE_FILES } from '../ai/templateSkills.js';
import { WIZARD_QUESTIONS } from '../lib/questionnaire.js';

let failures = 0;
const assert = (cond, label) => {
  if (cond) console.log(`  ✓ ${label}`);
  else {
    failures += 1;
    console.error(`  ✗ ${label}`);
  }
};

const prompt = 'Buat proposal pelatihan literasi digital untuk UMKM di Kendari';

const sampleAnswers = (questions) => {
  const answers = {};
  for (const question of questions) {
    const option = (question.options || [])[0];
    answers[question.id] = {
      value: option ? option.value : '',
      custom: question.customRequired || !option ? 'Isian lengkap contoh untuk pengujian' : '',
    };
  }
  return answers;
};

console.log('— Skill template —');
for (const type of ['docx', 'pptx', 'xlsx']) {
  const text = skillsPromptFor(type);
  assert(text.includes('PENEMPATAN & TATA LETAK'), `skill ${type} memuat penempatan`);
  assert(text.includes('TIPOGRAFI'), `skill ${type} memuat tipografi`);
  assert(TEMPLATE_REFERENCE_FILES[type].length > 0, `referensi ${type} terdaftar (${TEMPLATE_REFERENCE_FILES[type].length} berkas)`);
}
assert(skillsPromptFor('pptx').includes('TRANSISI & ANIMASI SLIDE'), 'skill pptx memuat transisi & animasi');

console.log('— Kartu pilihan format —');
assert(FORMAT_CHOICES.length === 3, '3 kartu format (docx/pptx/xlsx)');
assert(FORMAT_CHOICES.every((choice) => choice.label && choice.description), 'tiap kartu punya label & deskripsi');

console.log('— Rencana 6 pertanyaan dinamis —');
for (const type of ['docx', 'pptx', 'xlsx']) {
  const questions = buildLocalQuestionPlan({ docType: type, prompt });
  assert(questions.length === PLAN_TOTAL, `${type}: tepat ${PLAN_TOTAL} pertanyaan`);
  assert(questions.every((q) => q.question.includes(prompt.split(' ')[1]) || q.question.length > 10), `${type}: pertanyaan spesifik`);
  assert(questions.every((q) => q.options.length >= 2 || q.inputType !== 'choice'), `${type}: tiap pertanyaan punya pilihan cepat`);
  assert(new Set(questions.map((q) => q.id)).size === PLAN_TOTAL, `${type}: id pertanyaan unik`);

  const empty = validatePlanAnswers(questions, {});
  assert(empty.ok === false && empty.filled === 0, `${type}: jawaban kosong ditolak`);

  const answers = sampleAnswers(questions);
  const validation = validatePlanAnswers(questions, answers);
  assert(validation.ok, `${type}: 6/6 jawaban valid`);

  const summary = summarizePlanAnswers({ docType: type, prompt, questions, answers: validation.answers });
  assert(summary.includes('PAKET JAWABAN WAJIB (6/6)'), `${type}: ringkasan jawaban dibuat`);

  const mapped = legacyAnswersFromPlan({ docType: type, prompt, questions, answers: validation.answers });
  const { document, ctx, plan } = buildFinalDocument({ answers: mapped.answers, prompt });
  assert(document.doc_type === type, `${type}: dokumen final bertipe ${type}`);
  assert(!hasResidualPlaceholder(document), `${type}: nol placeholder merah`);
  assert(ctx.judul.length > 3, `${type}: judul terisi (${ctx.judul.slice(0, 40)})`);
  if (type === 'docx') assert(document.docx.html.includes('class="signature"'), 'docx: blok tanda tangan ada');
  if (type === 'pptx') assert(document.pptx.slides.length >= 5, `pptx: ${document.pptx.slides.length} slide dibuat`);
  if (type === 'xlsx') assert(document.xlsx.sheets.length >= 1, `xlsx: ${document.xlsx.sheets.length} sheet dibuat`);
  assert(plan.rows.length > 0, `${type}: baris data/anggaran terisi (${plan.rows.length})`);
}

console.log('— Normalisasi rencana AI —');
const aiQuestions = normalizePlanQuestions([
  { question: 'Apa judul surat?', options: [{ value: 'A', label: 'Pilihan A' }, 'Pilihan B'] },
  { question: 'Siapa penerima?', inputType: 'text' },
  { question: 'Kota?', options: ['Kendari', 'Jakarta'] },
  { question: 'Tanggal?', inputType: 'date' },
  { question: 'Nominal?', inputType: 'number' },
  { question: 'Penanda tangan?', options: ['Saya sendiri', 'Direktur'] },
  { question: 'Pertanyaan ke-7 harus dipotong' },
], 'docx');
assert(aiQuestions.length === PLAN_TOTAL, 'rencana AI dipaksa tepat 6 pertanyaan');
assert(aiQuestions.every((q) => q.id && q.number >= 1 && q.number <= PLAN_TOTAL), 'id & nomor pertanyaan valid');
assert(WIZARD_QUESTIONS.length === 10, 'questionnaire.js lama tetap utuh (dipakai generator deterministik)');

console.log(failures === 0 ? '\nSEMUA PEMERIKSAAN LULUS' : `\n${failures} PEMERIKSAAN GAGAL`);
process.exit(failures === 0 ? 0 : 1);
