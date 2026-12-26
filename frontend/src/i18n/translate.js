import id from './id.js';
import en from './en.js';

/**
 * Inti i18n HelpurWork (murni, tanpa React) — dipakai LanguageContext dan
 * helper non-komponen seperti `lib/format.js`.
 *
 * Bahasa Indonesia (`id`) adalah DEFAULT; English (`en`) bisa dipilih user.
 */
export const LANG_STORAGE_KEY = 'helpurwork_lang';
export const LANGS = ['id', 'en'];
export const DEFAULT_LANG = 'id';

const DICTS = { id, en };

export function lookup(dict, key) {
  return String(key || '')
    .split('.')
    .reduce((acc, part) => (acc && typeof acc === 'object' ? acc[part] : undefined), dict);
}

function interpolate(template, vars) {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name) => (
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match
  ));
}

/** Terjemahan string dengan fallback ke Bahasa Indonesia (bahasa utama). */
export function translate(lang, key, vars) {
  const active = LANGS.includes(lang) ? lang : DEFAULT_LANG;
  let value = lookup(DICTS[active], key);
  if (typeof value !== 'string') value = lookup(DICTS[DEFAULT_LANG], key);
  if (typeof value !== 'string') value = lookup(DICTS.en, key);
  if (typeof value !== 'string') return key;
  return interpolate(value, vars);
}

/** Nilai mentah (array/objek) — dipakai untuk daftar seperti highlight format. */
export function rawValue(lang, key) {
  const active = LANGS.includes(lang) ? lang : DEFAULT_LANG;
  const value = lookup(DICTS[active], key);
  if (value === undefined) return lookup(DICTS[DEFAULT_LANG], key);
  return value;
}

/** Bahasa aktif yang tersimpan di localStorage (default: `id`). */
export function readStoredLang() {
  try {
    const raw = localStorage.getItem(LANG_STORAGE_KEY);
    return LANGS.includes(raw) ? raw : DEFAULT_LANG;
  } catch {
    return DEFAULT_LANG;
  }
}

/** Shorthand terjemahan untuk modul non-React. */
export function tStatic(key, vars, lang = readStoredLang()) {
  return translate(lang, key, vars);
}
