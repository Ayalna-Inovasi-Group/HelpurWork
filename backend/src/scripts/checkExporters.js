/**
 * Uji exporter DOCX/PPTX/XLSX untuk dokumen final hasil wizard.
 * Jalankan: node src/scripts/checkExporters.js
 */
import { buildFinalDocument } from '../lib/finalDocument.js';
import { validateAnswers } from '../lib/questionnaire.js';
import { buildDocx } from '../lib/exporters/docx.js';
import { buildPptx } from '../lib/exporters/pptx.js';
import { buildXlsx } from '../lib/exporters/xlsx.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const base = {
  format: { value: 'docx', fields: {} },
  jenis: { value: 'proposal', fields: {} },
  judul: { value: 'auto', fields: {} },
  instansi: { value: 'perusahaan', fields: { nama: 'PT Nusantara Karya', alamat: 'Jl. Ahmad Yani 12, Kendari', kontak: 'Telp 0401-123456' } },
  penerima: { value: 'klien', fields: { tujuan: 'Direktur PT Sinar Abadi', lokasi: 'Kendari' } },
  waktu: { value: 'hari_ini', fields: { kota: 'Kendari', nomor: '' } },
  gaya: { value: 'formal', fields: {} },
  data: { value: 'estimasi', fields: {} },
  panjang: { value: 'komprehensif', fields: {} },
  penandatangan: {
    value: '2',
    fields: { nama: 'Andi', jabatan: 'Manajer', nip: '123', dua_nama: 'Budi', dua_jabatan: 'Direktur', dua_nip: '456' },
  },
};

const outDir = path.join(os.tmpdir(), 'helpurwork-check');
fs.mkdirSync(outDir, { recursive: true });

const builders = { docx: buildDocx, pptx: buildPptx, xlsx: buildXlsx };
let failures = 0;

for (const type of ['docx', 'pptx', 'xlsx']) {
  const validation = validateAnswers({ ...base, format: { value: type, fields: {} } });
  if (!validation.ok) {
    failures += 1;
    console.error(`✗ validasi ${type}`, validation.errors);
    continue;
  }
  const { document } = buildFinalDocument({ answers: validation.answers, prompt: 'Buat proposal pelatihan literasi digital' });
  const buffer = await builders[type](document);
  const file = path.join(outDir, `${type}-check.${type}`);
  fs.writeFileSync(file, buffer);
  const ok = buffer.length > 5000;
  if (!ok) failures += 1;
  console.log(`${ok ? '✓' : '✗'} ${type}: ${(buffer.length / 1024).toFixed(1)} KB → ${file}`);
}

console.log(failures ? 'Ada berkas gagal dibuat.' : 'Semua exporter berhasil.');
process.exit(failures ? 1 : 0);
