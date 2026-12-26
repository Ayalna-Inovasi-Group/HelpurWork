import JSZip from 'jszip';

/**
 * Injeksi transisi slide standar OOXML ke arsip `.pptx` hasil `pptxgenjs`.
 *
 * `pptxgenjs` tidak menuliskan tag `<p:transition>`, sehingga efek transisi
 * pilihan user (fade / geser kiri / geser atas / zoom) tidak aktif saat file
 * dibuka di Microsoft PowerPoint. Modul ini menambahkan elemen tersebut ke
 * `ppt/slides/slideN.xml` sesuai urutan slide pada `presentation.xml`.
 *
 * Urutan anak elemen `p:sld` menurut ECMA-376: `p:cSld`, `p:clrMapOvr`,
 * `p:transition`, `p:timing`, `p:extLst` — transisi disisipkan sebelum
 * `p:timing` (bila ada) atau sebelum penutup `</p:sld>`.
 */

const TRANSITION_XML = {
  fade: '<p:transition spd="med"><p:fade/></p:transition>',
  'slide-left': '<p:transition spd="med"><p:push dir="l"/></p:transition>',
  'slide-up': '<p:transition spd="med"><p:push dir="u"/></p:transition>',
  zoom: '<p:transition spd="med"><p:zoom dir="in"/></p:transition>',
};

export function transitionXmlFor(name) {
  return TRANSITION_XML[String(name || '').toLowerCase()] || null;
}

/** Urutan berkas slide (`ppt/slides/slideN.xml`) sesuai `p:sldIdLst`. */
async function slidePathsInOrder(zip) {
  const presFile = zip.file('ppt/presentation.xml');
  const relsFile = zip.file('ppt/_rels/presentation.xml.rels');
  if (!presFile || !relsFile) return [];
  const pres = await presFile.async('string');
  const rels = await relsFile.async('string');

  const targets = new Map();
  const relRe = /<Relationship\b[^>]*>/g;
  let relMatch;
  while ((relMatch = relRe.exec(rels)) !== null) {
    const tag = relMatch[0];
    const id = (tag.match(/\bId="([^"]+)"/) || [])[1];
    const target = (tag.match(/\bTarget="([^"]+)"/) || [])[1];
    if (id && target) targets.set(id, target.replace(/^\/?ppt\//, '').replace(/^\//, ''));
  }

  const order = [];
  const idRe = /<p:sldId\b[^>]*\br:id="([^"]+)"[^>]*\/>/g;
  let match;
  while ((match = idRe.exec(pres)) !== null) {
    const target = targets.get(match[1]);
    if (!target) continue;
    const path = target.startsWith('ppt/') ? target : `ppt/${target.replace(/^\.?\//, '')}`;
    if (zip.file(path)) order.push(path);
  }
  if (order.length) return order;

  // Fallback: urutkan berdasarkan nomor berkas.
  return Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
    .sort((a, b) => Number(a.match(/slide(\d+)\.xml/)[1]) - Number(b.match(/slide(\d+)\.xml/)[1]));
}

/** Sisipkan `<p:transition>` pada posisi yang benar di dalam `<p:sld>`. */
export function insertTransition(slideXml, transitionXml) {
  const timingIdx = slideXml.indexOf('<p:timing');
  if (timingIdx !== -1) return `${slideXml.slice(0, timingIdx)}${transitionXml}${slideXml.slice(timingIdx)}`;
  const closeIdx = slideXml.lastIndexOf('</p:sld>');
  if (closeIdx === -1) return slideXml;
  return `${slideXml.slice(0, closeIdx)}${transitionXml}${slideXml.slice(closeIdx)}`;
}

/**
 * @param {Buffer} buffer  isi `.pptx`
 * @param {string[]} transitions  transisi per slide (`none` = tanpa transisi)
 * @returns {Promise<Buffer>} buffer `.pptx` baru (atau buffer asal bila tidak ada transisi)
 */
export async function injectSlideTransitions(buffer, transitions = []) {
  const wanted = (transitions || []).map((name) => transitionXmlFor(name));
  if (!wanted.some(Boolean)) return buffer;

  const zip = await JSZip.loadAsync(buffer);
  const paths = await slidePathsInOrder(zip);
  if (!paths.length) return buffer;

  let changed = 0;
  for (let i = 0; i < paths.length; i += 1) {
    const xml = wanted[i];
    if (!xml) continue;
    const file = zip.file(paths[i]);
    if (!file) continue;
    const content = await file.async('string');
    if (/<p:transition[\s/>]/.test(content)) continue;
    zip.file(paths[i], insertTransition(content, xml));
    changed += 1;
  }
  if (!changed) return buffer;

  const out = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  return Buffer.isBuffer(out) ? out : Buffer.from(out);
}
