import { FORMAT_LABEL } from './formatFlow.js';
import { rupiah } from './finalDocument.js';
import { DEFAULT_LANG, normalizeLang } from './lang.js';

/**
 * Pesan penutup default setelah dokumen final 100% jadi.
 *
 * Selalu mengikuti FORMAT yang dipilih: XLSX menyebut sheet + rumus, PPTX
 * menyebut slide, DOCX menyebut naskah. Blok tanda tangan/pengesahan hanya
 * disebut bila memang diminta user (mode `none` → dinyatakan tanpa blok itu).
 * Bahasa mengikuti `lang` aktif (`id` default, `en` opsional).
 */
export function finalReplyMessage(ctx, plan, document = null, lang = DEFAULT_LANG) {
  const docType = ctx.docType || document?.doc_type || 'docx';
  const formatLabel = FORMAT_LABEL[docType] || FORMAT_LABEL.docx;
  const total = Number(plan?.total) || 0;
  const hasNumbers = Boolean(plan?.hasNumbers && total);
  const totalLabel = plan?.anchorLabel || 'Total';
  const signMode = ctx.penandatangan?.mode || '1';
  const active = normalizeLang(lang);
  const isEn = active === 'en';

  const lines = [
    isEn
      ? `The final **${ctx.judul}** document in **${formatLabel}** format is finished and 100% complete — no red placeholders or empty sections.`
      : `Dokumen final **${ctx.judul}** dalam format **${formatLabel}** sudah selesai dan 100% lengkap — tanpa placeholder merah atau bagian kosong.`,
  ];

  if (docType === 'xlsx') {
    const sheets = Array.isArray(document?.xlsx?.sheets) ? document.xlsx.sheets : [];
    const names = sheets.map((sheet) => `"${sheet?.name || 'Sheet'}"`).join(', ');
    if (isEn) {
      const parts = [`${sheets.length || 1} ready-to-use sheets${names ? ` (${names})` : ''} with live formulas (=SUM, =COUNT, =AVERAGE, =C5*E5)`];
      if (hasNumbers) parts.push(`with a ${totalLabel} of **${rupiah(total)}**`);
      lines.push(`${parts.join(', ')}.`);
      lines.push(signMode === 'none'
        ? 'No status or endorsement block, as you selected — raw data ready to analyze.'
        : `The ${signMode}-party endorsement block (name, position, ID number) is included on the Summary sheet.`);
    } else {
      const parts = [`${sheets.length || 1} sheet siap pakai${names ? ` (${names})` : ''} dengan rumus langsung (=SUM, =COUNT, =AVERAGE, =C5*E5)`];
      if (hasNumbers) parts.push(`dengan ${totalLabel} sebesar **${rupiah(total)}**`);
      lines.push(`${parts.join(', ')}.`);
      lines.push(signMode === 'none'
        ? 'Tanpa blok status atau pengesahan sesuai pilihan Anda — data mentah siap dianalisis.'
        : `Blok pengesahan ${signMode} pihak (nama, jabatan, NIP) disertakan pada sheet Ringkasan.`);
    }
  } else if (docType === 'pptx') {
    const slides = Array.isArray(document?.pptx?.slides) ? document.pptx.slides.length : 0;
    if (isEn) {
      const numbers = hasNumbers
        ? `including the ${totalLabel.toLowerCase()} figure of ${rupiah(total)}`
        : 'with no invented amounts';
      lines.push(`${slides || 1} slides ready to present with transitions & animations, ${numbers}.`);
      lines.push(signMode === 'none'
        ? 'No signature block, as you selected.'
        : `The ${signMode}-party signature block is complete (name, position, ID number, leader stamp space).`);
    } else {
      const numbers = hasNumbers
        ? `termasuk angka ${totalLabel.toLowerCase()} sebesar ${rupiah(total)}`
        : 'tanpa mengarang nominal';
      lines.push(`${slides || 1} slide siap dipaparkan dengan transisi & animasi, ${numbers}.`);
      lines.push(signMode === 'none'
        ? 'Tanpa blok tanda tangan, sesuai pilihan Anda.'
        : `Blok tanda tangan ${signMode} pihak sudah lengkap (nama, jabatan, NIP, ruang stempel pimpinan).`);
    }
  } else if (isEn) {
    const numbers = hasNumbers
      ? `The budget table is fully filled with a ${totalLabel.toLowerCase()} of ${rupiah(total)} and the amount written out automatically.`
      : 'The narrative is complete without inventing any amounts.';
    const signature = signMode === 'none'
      ? 'No signature block, as you selected; the document closes with an electronic publication statement.'
      : `The ${signMode}-party signature block is complete (name, position, ID number, leader stamp space).`;
    lines.push(`${numbers} ${signature}`);
  } else {
    const numbers = hasNumbers
      ? `Tabel anggaran sudah terisi lengkap dengan ${totalLabel.toLowerCase()} sebesar ${rupiah(total)} dan nominal dalam huruf dihitung otomatis.`
      : 'Narasinya sudah lengkap tanpa mengarang nominal.';
    const signature = signMode === 'none'
      ? 'Tanpa blok tanda tangan sesuai pilihan Anda; dokumen ditutup dengan pernyataan penerbitan elektronik.'
      : `Blok tanda tangan ${signMode} pihak sudah lengkap (nama, jabatan, NIP, ruang stempel pimpinan).`;
    lines.push(`${numbers} ${signature}`);
  }

  lines.push(isEn
    ? 'Please review it in the Live Preview (you can edit it inline like Microsoft Office), then click the Export button in the right toolbar. Need a revision? Just write the request in the chat box, for example "double the budget".'
    : 'Silakan periksa di Live Preview (bisa diedit langsung seperti di Microsoft Office), lalu klik tombol Ekspor di toolbar kanan. Perlu revisi? Tulis saja permintaannya di kotak chat, misalnya "gandakan anggaran".');
  return lines.join('\n\n');
}

/** The AI reply must not mention a signature/ID/stamp when the user chose "no endorsement". */
export function replyContradictsSignatureChoice(reply, ctx) {
  if (!reply) return false;
  if ((ctx.penandatangan?.mode || '1') !== 'none') return false;
  return /(tanda\s*tangan|signature|nip\s*\/?\s*nik|\bstamp\b|stempel|endorsement|pengesahan|approved\s+by|prepared\s+by|disetujui|dibuat\s+oleh)/i.test(reply);
}
