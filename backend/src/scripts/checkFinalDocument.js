/**
 * Verifikasi mandiri generator dokumen final (tanpa DB / LLM).
 * Jalankan: node src/scripts/checkFinalDocument.js
 */
import { buildFinalDocument, cleanFinalCandidate, reviseFinalDocument, hasResidualPlaceholder } from '../lib/finalDocument.js';
import { validateAnswers, WIZARD_QUESTIONS } from '../lib/questionnaire.js';

const base = {
  format: { value: 'docx', fields: {} },
  jenis: { value: 'proposal', fields: {} },
  judul: { value: 'custom', fields: { judul: 'Proposal Pelatihan Literasi Digital 2026', tema: 'Peningkatan kapasitas UMKM berbasis digital' } },
  instansi: { value: 'perusahaan', fields: { nama: 'PT Nusantara Karya Mandiri', alamat: 'Jl. Ahmad Yani No. 12, Kendari 93111', kontak: 'Telp. (0401) 123456 · info@nusantara.id' } },
  penerima: { value: 'klien', fields: { tujuan: 'Direktur PT Sinar Abadi', lokasi: 'Kendari' } },
  waktu: { value: 'tanggal_khusus', fields: { tanggal: '2026-12-26', kota: 'Kendari', nomor: '012/PROP/NKM/XII/2026' } },
  gaya: { value: 'modern', fields: {} },
  data: { value: 'estimasi', fields: {} },
  panjang: { value: 'komprehensif', fields: {} },
  penandatangan: {
    value: '3',
    fields: {
      nama: 'Andi Saputra, S.E.', jabatan: 'Sekretaris Panitia', nip: '19900101 202001 1 001',
      dua_nama: 'Rina Wulandari', dua_jabatan: 'Ketua Panitia', dua_nip: '',
      tiga_nama: 'Dr. Budi Hartono, M.M.', tiga_jabatan: 'Direktur Utama', tiga_nip: '19750512 200501 1 002',
    },
  },
};

const prompt = 'Buat proposal pelatihan literasi digital untuk UMKM';

let failures = 0;
const assert = (cond, label) => {
  if (cond) console.log(`  ✓ ${label}`);
  else { failures += 1; console.error(`  ✗ ${label}`); }
};

const run = (docType, extra = {}) => {
  const raw = { ...base, format: { value: docType, fields: {} }, ...extra };
  const validation = validateAnswers(raw);
  assert(validation.ok, `validasi 10/10 (${docType}${extra.panjang ? `/${extra.panjang.value}` : ''})`);
  if (!validation.ok) console.error(validation.errors);
  return buildFinalDocument({ answers: validation.answers, prompt });
};

console.log('— Schema wizard —');
assert(WIZARD_QUESTIONS.length === 10, '10 pertanyaan wajib');
assert(validateAnswers({}).filled === 0, 'jawaban kosong ditolak');

console.log('— DOCX komprehensif —');
{
  const { document, plan } = run('docx');
  const html = document.docx.html;
  assert(!hasResidualPlaceholder(document), 'tanpa placeholder merah');
  assert(document.phase === 'complete', 'phase complete');
  assert(/class="kop"/.test(html) && /kop-rule/.test(html), 'kop surat + garis ganda');
  assert(html.includes('PT Nusantara Karya Mandiri'), 'nama instansi masuk kop');
  assert(/Kendari, 26 Desember 2026/.test(html), 'kota & tanggal Indonesia');
  assert(html.includes('012/PROP/NKM/XII/2026'), 'nomor surat dipakai');
  assert(/class="signature"/.test(html) && /stamp-box/.test(html), 'blok tanda tangan + stempel');
  assert(html.includes('Dr. Budi Hartono') && html.includes('Rina Wulandari'), 'semua pihak tanda tangan');
  assert(html.includes('Terbilang:'), 'terbilang terisi');
  assert(plan.total > 0 && html.includes(plan.total.toLocaleString('id-ID')), 'total anggaran konsisten');
  assert(/<strong>I\. PENDAHULUAN<\/strong>/.test(html), 'penomoran I./A./1.');
}

console.log('— PPTX standar —');
{
  const { document } = run('pptx', { panjang: { value: 'standar', fields: {} } });
  const slides = document.pptx.slides;
  assert(!hasResidualPlaceholder(document), 'tanpa placeholder merah');
  assert(slides.length >= 8 && slides.length <= 12, `jumlah slide standar (${slides.length})`);
  assert(slides[0].layout === 'cover', 'slide 1 cover');
  assert(slides.at(-1).layout === 'closing', 'slide terakhir closing');
  assert(new Set(slides.map((s) => s.layout)).size >= 5, 'variasi layout >= 5');
  assert(slides.every((s) => s.transition && s.animation), 'transisi & animasi terisi');
}

console.log('— XLSX komprehensif —');
{
  const { document, plan } = run('xlsx');
  const sheets = document.xlsx.sheets;
  assert(!hasResidualPlaceholder(document), 'tanpa placeholder merah');
  assert(sheets.length >= 3, `multi-sheet (${sheets.map((s) => s.name).join(', ')})`);
  const main = sheets[0];
  const flat = main.rows.map((row) => row.map((cell) => cell?.value ?? '').join('|')).join('\n');
  assert(/=SUM\(/.test(flat) && /=AVERAGE\(/.test(flat) && /=COUNT\(/.test(flat), 'KPI berrumus hidup');
  assert(/=C\d+\*E\d+/.test(flat), 'rumus jumlah baris =C*E');
  assert(flat.includes('Selesai') || flat.includes('Proses'), 'badge status');
  assert(flat.includes('Terbilang'), 'terbilang ada');
  assert(plan.rows.length > 0 && flat.includes('Rp '), 'nominal Rupiah');
}

console.log('— Mode narasi (tanpa angka) —');
{
  const { document } = run('docx', { data: { value: 'narasi', fields: {} }, panjang: { value: 'ringkas', fields: {} } });
  assert(!hasResidualPlaceholder(document), 'tanpa placeholder merah');
  assert(!/RINCIAN ANGGARAN/.test(document.docx.html), 'tanpa tabel anggaran');
  assert(/I\. PENDAHULUAN/.test(document.docx.html), 'tetap terstruktur');
}

console.log('— Mode isi (rincian user) —');
{
  const { document, plan } = run('docx', {
    data: { value: 'isi', fields: { rincian: 'Konsumsi peserta 150 porsi x Rp 25.000\nHonor narasumber Rp 1.500.000\nAudit desain & revisi 2 hari' } },
    panjang: { value: 'standar', fields: {} },
  });
  assert(plan.rows.length === 2, `2 item anggaran terdeteksi (${plan.rows.length})`);
  assert(document.docx.html.includes('Rp 3.750.000'), 'jumlah item dihitung benar');
  assert(document.docx.html.includes('Audit desain'), 'poin naratif masuk');
}

console.log('— Penanda tangan 1 pihak & none —');
{
  const one = run('docx', { penandatangan: { value: '1', fields: { nama: 'Siti Aminah', jabatan: 'Kepala Bagian', nip: '' } } });
  assert(/class="signature"/.test(one.document.docx.html) && one.document.docx.html.includes('Siti Aminah'), '1 pihak terisi');
  const none = run('pptx', { penandatangan: { value: 'none', fields: {} } });
  assert(!hasResidualPlaceholder(none.document), 'tanpa blok tanda tangan tetap bersih');
}

console.log('— Sanitasi kandidat LLM —');
{
  const built = buildFinalDocument({ answers: validateAnswers(base).answers, prompt });
  const dirty = {
    ...built.document,
    docx: { html: '<p>Nomor: [ISI_MANUAL: Nomor Surat]</p><p class="manual-placeholder">[ISI_MANUAL: Sesuatu Aneh]</p>' },
  };
  const cleaned = cleanFinalCandidate(dirty, { ctx: built.ctx, plan: built.plan, fallback: built.document });
  assert(!hasResidualPlaceholder(cleaned), 'kandidat kotor → fallback bersih');
  const partial = { ...built.document, docx: { html: '<p>Nomor: [ISI_MANUAL: Nomor Surat]</p>' } };
  const filled = cleanFinalCandidate(partial, { ctx: built.ctx, plan: built.plan, fallback: built.document });
  assert(filled.docx.html.includes('012/PROP/NKM/XII/2026'), 'placeholder dikenal terisi data jawaban');
}

console.log('— Revisi chat (simulasi) —');
{
  const { document } = run('xlsx', { panjang: { value: 'standar', fields: {} } });
  const scaled = reviseFinalDocument({ document, message: 'ubah bagian anggaran jadi 2x lipat' });
  assert(Boolean(scaled), 'revisi 2x lipat dikenali');
  const priceCell = scaled.document.xlsx.sheets[0].rows.find((row) => row.some((c) => /^Rp /.test(String(c?.value ?? ''))));
  assert(Boolean(priceCell), 'nominal diperbarui');
  const titled = reviseFinalDocument({ document, message: 'ganti judul menjadi Laporan Keuangan Tahunan 2026' });
  assert(titled.document.title === 'Laporan Keuangan Tahunan 2026', 'judul berubah');
  const pptxDoc = run('pptx');
  const added = reviseFinalDocument({ document: pptxDoc.document, message: 'tambahkan slide kesimpulan' });
  assert(added.document.pptx.slides.length === pptxDoc.document.pptx.slides.length + 1, 'slide baru ditambahkan');
  assert(added.document.pptx.slides.at(-1).layout === 'closing', 'closing tetap terakhir');
  console.log(`  · ringkasan revisi: ${scaled.summary}`);
}

console.log('— Semua jenis dokumen (docx) —');
for (const jenis of ['surat', 'laporan', 'presentasi', 'legal', 'lainnya']) {
  const extra = jenis === 'lainnya' ? { jenis: { value: 'lainnya', fields: { jenis_lain: 'Modul Pelatihan Internal' } } } : { jenis: { value: jenis, fields: {} } };
  const { document } = run('docx', extra);
  assert(!hasResidualPlaceholder(document) && document.docx.html.length > 800, `jenis ${jenis} lengkap & bersih`);
}


console.log(failures ? `\n${failures} pemeriksaan GAGAL.` : `\nSemua pemeriksaan LULUS.`);
process.exit(failures ? 1 : 0);
