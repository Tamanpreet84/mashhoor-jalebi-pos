import { Globe } from 'lucide-react';
import { LANGUAGES } from '../i18n/translations.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';

export default function LanguageSwitcher({ variant = 'header' }) {
  const { lang, setLang } = useLanguage();

  const isDark = variant === 'header';

  return (
    <div
      className={`inline-flex max-w-full overflow-x-auto no-scrollbar items-center gap-0.5 sm:gap-1 rounded-xl p-1 ${
        isDark
          ? 'bg-[#3A070C]/80 border border-[#F59E0B]/30'
          : 'bg-[#F6E9CE] border border-[#D97706]/30'
      }`}
      role="group"
      aria-label="Language Switcher"
    >
      <Globe
        className={`w-3.5 h-3.5 ml-1.5 shrink-0 hidden sm:block ${
          isDark ? 'text-[#F59E0B]' : 'text-[#5B0E14]'
        }`}
      />
      {LANGUAGES.map((item) => {
        const active = lang === item.code;
        return (
          <button
            key={item.code}
            type="button"
            aria-pressed={active}
            onClick={() => setLang(item.code)}
            className={`px-2 sm:px-2.5 py-1.5 rounded-lg text-[11px] sm:text-[13px] font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 min-h-[32px] sm:min-h-[34px] ${
              active
                ? 'bg-[#F59E0B] text-[#3B1E10] shadow-sm'
                : isDark
                  ? 'text-[#FDF6E7]/85 hover:text-white hover:bg-white/10'
                  : 'text-[#4A2511] hover:bg-white/70'
            }`}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
