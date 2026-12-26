import fs from 'node:fs';
import Database from 'better-sqlite3';
import { config } from '../config.js';

/**
 * `node src/scripts/checkDemoDatabase.js`
 *
 * Verifikasi cepat **database demo SQLite**: kelengkapan tabel, jumlah baris,
 * dan struktur dokumen demo (DOCX/PPTX/XLSX) yang dipakai Live Preview.
 * Skrip ini hanya membaca berkas demo — tidak membuka koneksi MySQL.
 */

const target = config.db.sqlitePath;
let failures = 0;

function check(label, ok, detail = '') {
  if (!ok) failures += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${label}${detail ? ` — ${detail}` : ''}`);
}

if (!fs.existsSync(target)) {
  console.error(`✗ Berkas demo tidak ditemukan: ${target}\n  Jalankan: npm run db:seed:demo`);
  process.exit(1);
}

const db = new Database(target, { readonly: true });

console.log(`\n  Verifikasi database demo: ${target}\n`);

const TABLES = ['users', 'chat_sessions', 'chat_messages', 'user_warnings', 'ai_usage_logs', 'guardrail_logs'];
const counts = {};
for (const table of TABLES) {
  const row = db.prepare(`SELECT COUNT(*) AS total FROM ${table}`).get();
  counts[table] = Number(row?.total) || 0;
  check(`Tabel ${table} terisi`, counts[table] > 0, `${counts[table]} baris`);
}

check('Akun admin demo ada', Boolean(db.prepare(
  "SELECT 1 FROM users WHERE email = 'admin@demo.helpurwork.local' AND role = 'admin'",
).get()));
check('Akun user aktif demo ada', Boolean(db.prepare(
  "SELECT 1 FROM users WHERE email = 'budi.santoso@demo.local' AND status = 'active'",
).get()));
check('Akun demo berstatus banned ada', Boolean(db.prepare(
  "SELECT 1 FROM users WHERE status = 'banned' AND ban_reason IS NOT NULL",
).get()));

const sessions = db.prepare('SELECT id, title, progress_percent, checklist_json, document_json FROM chat_sessions').all();
check('Ada 3 dokumen final demo', sessions.length === 3, `${sessions.length} sesi`);

for (const session of sessions) {
  const doc = JSON.parse(session.document_json);
  const checklist = JSON.parse(session.checklist_json);
  const label = `[${String(doc.doc_type || '?').toUpperCase()}] ${session.title}`;
  check(`${label} · progress 100%`, Number(session.progress_percent) === 100, `${session.progress_percent}%`);
  check(`${label} · checklist selesai`, checklist.every((item) => item.status === 'done'), `${checklist.length} bagian`);
  check(`${label} · bebas placeholder merah`, !session.document_json.includes('ISI_MANUAL'));
  if (doc.doc_type === 'docx') {
    check(`${label} · kop surat + garis ganda`, /class="kop"/.test(doc.docx.html) && /kop-rule/.test(doc.docx.html));
    check(`${label} · blok tanda tangan + stempel`, /class="signature"/.test(doc.docx.html) && /stamp-box/.test(doc.docx.html));
    check(`${label} · tabel anggaran & total`, /Total Anggaran/.test(doc.docx.html) && /21\.500\.000/.test(doc.docx.html));
  }
  if (doc.doc_type === 'pptx') {
    const slides = doc.pptx.slides || [];
    const layouts = new Set(slides.map((slide) => slide.layout));
    check(`${label} · jumlah slide`, slides.length >= 5, `${slides.length} slide`);
    check(`${label} · layout cover/kpi/cards/split/closing`, ['cover', 'kpi', 'cards', 'split', 'closing'].every((item) => layouts.has(item)));
    check(`${label} · transisi & animasi terisi`, slides.every((slide) => slide.transition && slide.animation));
  }
  if (doc.doc_type === 'xlsx') {
    const sheets = doc.xlsx.sheets || [];
    const formulas = sheets.flatMap((sheet) => sheet.rows.flat()).filter((cell) => String(cell.value).startsWith('='));
    const rupiahCells = sheets.flatMap((sheet) => sheet.rows.flat()).filter((cell) => /^Rp\s?\d/.test(String(cell.value)));
    check(`${label} · jumlah sheet`, sheets.length >= 2, `${sheets.length} sheet`);
    check(`${label} · rumus hidup (=SUM/=AVERAGE/=COUNT)`, formulas.some((cell) => /SUM\(/.test(cell.value)) && formulas.length >= 2, `${formulas.length} sel formula`);
    check(`${label} · format Rupiah`, rupiahCells.length >= 5, `${rupiahCells.length} sel Rupiah`);
  }
}

const days = db.prepare(
  "SELECT COUNT(DISTINCT substr(created_at, 1, 10)) AS total FROM ai_usage_logs",
).get();
check('Log AI tersebar ≥ 5 hari', Number(days.total) >= 5, `${days.total} hari`);

const guardrailTypes = db.prepare('SELECT DISTINCT violation_type AS type FROM guardrail_logs').all().map((row) => row.type);
check('Log guardrail memuat out_of_topic & prompt_injection', guardrailTypes.includes('out_of_topic') && guardrailTypes.includes('prompt_injection'), guardrailTypes.join(', '));

db.close();

console.log(failures === 0
  ? `\n  ✓ Semua pemeriksaan lolos — database demo siap di-commit.\n`
  : `\n  ✗ ${failures} pemeriksaan gagal.\n`);
process.exitCode = failures === 0 ? 0 : 1;
