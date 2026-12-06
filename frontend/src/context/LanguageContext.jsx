import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { translate } from '../i18n/translations';

const LanguageContext = createContext();

export const LanguageProvider = ({ children }) => {
  const [lang, setLang] = useState(() => {
    try {
      return localStorage.getItem('messmate_lang') || 'mr';
    } catch {
      return 'mr';
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('messmate_lang', lang);
    } catch {
      // ignore storage restrictions
    }
    document.documentElement.lang = lang === 'en' ? 'en' : 'mr';
  }, [lang]);

  const toggleLang = () => setLang((prev) => (prev === 'mr' ? 'en' : 'mr'));
  const isMarathi = lang === 'mr';
  const t = useCallback((key, params) => translate(lang, key, params), [lang]);

  return (
    <LanguageContext.Provider value={{ lang, setLang, toggleLang, isMarathi, t }}>
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = () => useContext(LanguageContext);
