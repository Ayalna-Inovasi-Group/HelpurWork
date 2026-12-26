import { FORMAT_LABEL } from './formatFlow.js';
import { rupiah, terbilang } from './finalDocument.js';

/**
 * Pesan penutup default setelah dokumen final 100% jadi.
 *
 * Selalu mengikuti FORMAT yang dipilih: XLSX menyebut sheet + rumus, PPTX
 * menyebut slide, DOCX menyebut naskah. Blok tanda tangan/pengesahan hanya
 * disebut bila memang diminta user (mode `none` → dinyatakan tanpa blok itu).
 */
export function finalReplyMessage(ctx, plan, document = null) {
  const docType = ctx.docType || document?.doc_type || 'docx';
  const formatLabel = FORMAT_LABEL[docType] || FORMAT_LABEL.docx;
  const total = Number(plan?.total) || 0;
  const hasNumbers = Boolean(plan?.hasNumbers && total);
  const totalLabel = plan?.anchorLabel || 'Total';
  const signMode = ctx.penandatangan?.mode || '1';
  const lines = [
    `Dokumen final **${ctx.judul}** dalam format **${formatLabel}** sudah selesai 100% lengkap — tanpa placeholder merah atau bagian kosong.`,
  ];

  if (docType === 'xlsx') {
    const sheets = Array.isArray(document?.xlsx?.sheets) ? document.xlsx.sheets : [];
    const names = sheets.map((sheet) => `"${sheet?.name || 'Sheet'}"`).join(', ');
    const parts = [`${sheets.length || 1} sheet siap pakai${names ? ` (${names})` : ''} dengan rumus hidup (=SUM, =COUNT, =AVERAGE, =C5*E5)`];
    if (hasNumbers) parts.push(`nilai ${totalLabel} **${rupiah(total)}** (terbilang: ${terbilang(total)})`);
    lines.push(`${parts.join(', ')}.`);
    lines.push(signMode === 'none'
      ? 'Tanpa blok status dan pengesahan sesuai pilihan Anda — data murni siap diolah.'
      : `Blok pengesahan ${signMode} pihak (nama, jabatan, NIP/NIK) sudah tercantum di sheet Ringkasan.`);
  } else if (docType === 'pptx') {
    const slides = Array.isArray(document?.pptx?.slides) ? document.pptx.slides.length : 0;
    const numbers = hasNumbers
      ? `termasuk angka ${totalLabel.toLowerCase()} ${rupiah(total)}`
      : 'tanpa nominal karangan';
    lines.push(`${slides || 1} slide siap tayang dengan transisi & animasi, ${numbers}.`);
    lines.push(signMode === 'none'
      ? 'Tanpa blok tanda tangan sesuai pilihan Anda.'
      : `Blok tanda tangan ${signMode} pihak sudah lengkap (nama, jabatan, NIP/NIK, ruang stempel pemimpin).`);
  } else {
    const numbers = hasNumbers
      ? `Tabel anggaran sudah terisi lengkap dengan ${totalLabel.toLowerCase()} ${rupiah(total)} dan terbilang otomatis.`
      : 'Narasi disusun lengkap tanpa mengarang nominal.';
    const tandaTangan = signMode === 'none'
      ? 'Tanpa blok tanda tangan sesuai pilihan Anda; dokumen ditutup pernyataan penerbitan elektronik.'
      : `Blok tanda tangan ${signMode} pihak sudah lengkap (nama, jabatan, NIP/NIK, ruang stempel pemimpin).`;
    lines.push(`${numbers} ${tandaTangan}`);
  }

  lines.push('Silakan periksa di Live Preview (bisa diedit langsung seperti Microsoft Office), lalu klik tombol Export di toolbar kanan. Ingin revisi? Cukup tulis permintaannya di kolom chat, misalnya "ubah anggaran jadi 2x lipat".');
  return lines.join('\n\n');
}

/** Balasan AI tidak boleh menyebut tanda tangan/NIP/stempel bila user memilih "tanpa pengesahan". */
export function replyContradictsSignatureChoice(reply, ctx) {
  if (!reply) return false;
  if ((ctx.penandatangan?.mode || '1') !== 'none') return false;
  return /(tanda\s*tangan|nip\s*\/?\s*nik|\bstempel\b|pengesahan|disetujui\s+oleh|dibuat\s+oleh)/i.test(reply);
}
