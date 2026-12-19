import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { UI } from '../i18n/translations.js';

const LanguageContext = createContext(null);

export function LanguageProvider({ children }) {
  const [lang, setLang] = useState(() => {
    const saved = localStorage.getItem('pos_lang');
    return ['en', 'pa', 'te', 'hi'].includes(saved) ? saved : 'en';
  });

  useEffect(() => {
    localStorage.setItem('pos_lang', lang);
    document.documentElement.lang = lang;
  }, [lang]);

  const value = useMemo(
    () => ({
      lang,
      setLang,
      t: UI[lang] || UI.en,
    }),
    [lang]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used within LanguageProvider');
  return ctx;
}
