import React, { createContext, useContext, useState, useEffect } from 'react';

const LanguageContext = createContext();

export const LanguageProvider = ({ children }) => {
  // Marathi is strictly the default language as requested
  const [lang, setLangState] = useState(() => {
    return localStorage.getItem('messmate_lang') || 'mr';
  });

  const setLang = (newLang) => {
    const validLang = newLang === 'en' ? 'en' : 'mr';
    setLangState(validLang);
    localStorage.setItem('messmate_lang', validLang);
  };

  const toggleLang = () => {
    setLang(lang === 'mr' ? 'en' : 'mr');
  };

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  return (
    <LanguageContext.Provider value={{ lang, setLang, toggleLang, isMarathi: lang === 'mr' }}>
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = () => useContext(LanguageContext);
export default LanguageContext;
