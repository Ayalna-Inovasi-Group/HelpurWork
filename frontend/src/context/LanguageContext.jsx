import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_LANG,
  LANGS,
  LANG_STORAGE_KEY,
  rawValue,
  readStoredLang,
  translate,
} from '../i18n/translate.js';

/**
 * Language provider HelpurWork — Bahasa Indonesia (`id`) adalah DEFAULT,
 * English (`en`) bisa dipilih lewat toggle di Navbar / Landing / AuthModal.
 *
 * Pilihan bahasa disimpan di `localStorage` (`helpurwork_lang`) dan ikut dikirim
 * ke backend pada setiap request (`X-HelpUrWork-Lang` + field `lang` pada body
 * `/api/chat*`) agar balasan AI, 6 pertanyaan dinamis, penolakan guardrail, dan
 * peringatan otomatis memakai bahasa yang sama dengan UI.
 */

export { DEFAULT_LANG, LANGS, LANG_STORAGE_KEY, readStoredLang, translate };

const LanguageContext = createContext(null);

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState(readStoredLang);

  useEffect(() => {
    try {
      localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      /* localStorage diblokir */
    }
    if (typeof document !== 'undefined') document.documentElement.lang = lang;
  }, [lang]);

  const setLang = useCallback((next) => {
    setLangState(LANGS.includes(next) ? next : DEFAULT_LANG);
  }, []);

  const toggleLang = useCallback(() => {
    setLangState((prev) => (prev === 'id' ? 'en' : 'id'));
  }, []);

  const t = useCallback((key, vars) => translate(lang, key, vars), [lang]);
  const raw = useCallback((key) => rawValue(lang, key), [lang]);

  const value = useMemo(
    () => ({ lang, setLang, toggleLang, t, raw, isId: lang === 'id', isEn: lang === 'en' }),
    [lang, setLang, toggleLang, t, raw],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLang() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLang() harus dipakai di dalam <LanguageProvider>.');
  return ctx;
}
