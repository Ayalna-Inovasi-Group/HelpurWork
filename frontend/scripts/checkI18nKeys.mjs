import id from '../src/i18n/id.js';
import en from '../src/i18n/en.js';

/** Pemeriksaan cepat paritas kunci kamus i18n (id ↔ en). */
const flatten = (obj, prefix = '') => Object.entries(obj).reduce((acc, [key, value]) => {
  const full = prefix ? `${prefix}.${key}` : key;
  const isPlainObject = typeof value === 'object' && value !== null && Array.isArray(value) === false;
  return isPlainObject ? Object.assign(acc, flatten(value, full)) : Object.assign(acc, { [full]: value });
}, {});

const idKeys = flatten(id);
const enKeys = flatten(en);
const missingInEn = Object.keys(idKeys).filter((key) => Object.prototype.hasOwnProperty.call(enKeys, key) === false);
const missingInId = Object.keys(enKeys).filter((key) => Object.prototype.hasOwnProperty.call(idKeys, key) === false);

console.log(`id keys: ${Object.keys(idKeys).length} · en keys: ${Object.keys(enKeys).length}`);
console.log(`missing in en: ${missingInEn.join(', ') || 'none'}`);
console.log(`missing in id: ${missingInId.join(', ') || 'none'}`);
process.exit(missingInEn.length || missingInId.length ? 1 : 0);
