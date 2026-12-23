import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { STORAGE_LANG_KEY, SUPPORTED_LANGUAGES, translateKey } from './translations';

export function readStoredLanguage() {
  if (typeof window === 'undefined') return 'en';
  try {
    const saved = window.localStorage.getItem(STORAGE_LANG_KEY);
    if (saved && SUPPORTED_LANGUAGES.includes(saved)) {
      return saved;
    }
  } catch {
    // Ignore storage read blocks
  }
  return 'en';
}

const defaultFallbackContext = {
  lang: 'en',
  isTamil: false,
  setLang: () => {},
  toggleLang: () => {},
  t: (key, vars) => translateKey('en', key, vars),
};

const LanguageContext = createContext(defaultFallbackContext);

export function LanguageProvider({ initialLang, children }) {
  const [lang, setLangState] = useState(() =>
    initialLang && SUPPORTED_LANGUAGES.includes(initialLang) ? initialLang : readStoredLanguage()
  );

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
    }
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(STORAGE_LANG_KEY, lang);
      } catch {
        // Ignore storage write blocks
      }
    }
  }, [lang]);

  const setLang = useCallback((nextLang) => {
    if (SUPPORTED_LANGUAGES.includes(nextLang)) {
      setLangState(nextLang);
    }
  }, []);

  const toggleLang = useCallback(() => {
    setLangState((prev) => (prev === 'ta' ? 'en' : 'ta'));
  }, []);

  const t = useCallback((key, vars) => translateKey(lang, key, vars), [lang]);

  const value = useMemo(
    () => ({
      lang,
      isTamil: lang === 'ta',
      setLang,
      toggleLang,
      t,
    }),
    [lang, setLang, toggleLang, t]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  return useContext(LanguageContext) || defaultFallbackContext;
}
