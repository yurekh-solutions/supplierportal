import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, ChevronDown, Globe } from 'lucide-react';
import { Button } from '@/pages/components/ui/button';
import { applyTranslation } from '@/lib/translationUtils';

// Windows and Android draw flag emoji as plain country codes, so a "🇺🇸 English" row showed
// up as a box reading "US". Each language is spelled out instead, with its own code beside it.
const languages = [
  { code: 'en', name: 'English', native: 'English', short: 'EN' },
  { code: 'hi', name: 'Hindi', native: 'हिन्दी', short: 'HI' },
];

interface Props {
  /** Open upward, for controls sitting at the bottom of the screen. */
  dropUp?: boolean;
  /** Which edge the panel lines up with. The sidebar needs 'left' or it runs off screen. */
  align?: 'left' | 'right';
}

const LanguageSwitcher = ({ dropUp = false, align = 'right' }: Props) => {
  const { i18n } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);

  const currentLang = languages.find(lang => lang.code === i18n.language) ?? languages[0];

  const handleLanguageChange = (languageCode: string) => {
    i18n.changeLanguage(languageCode);
    // Apply Google Translate for smooth bidirectional translation
    applyTranslation(languageCode, true);
    setIsOpen(false);
  };

  return (
    <div className="relative">
      <Button
        onClick={() => setIsOpen(open => !open)}
        variant="outline"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        className="gap-1.5 rounded-xl border-primary/25 px-2.5 text-primary hover:bg-primary/5"
      >
        <Globe className="h-4 w-4" />
        <span className="text-xs font-semibold tracking-wide">{currentLang.short}</span>
        <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} />
      </Button>

      {isOpen && (
        <div
          role="menu"
          className={`absolute ${align === 'left' ? 'left-0' : 'right-0'} z-50 w-52 overflow-hidden rounded-2xl border border-white/60 bg-white shadow-lg dark:border-white/10 dark:bg-gray-900 ${dropUp ? 'bottom-full mb-2' : 'top-full mt-2'}`}
        >
          <div className="p-1.5">
            {languages.map((lang) => {
              const active = i18n.language === lang.code;
              return (
                <button
                  key={lang.code}
                  role="menuitem"
                  onClick={() => handleLanguageChange(lang.code)}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left transition-colors ${
                    active ? 'bg-primary/10 text-primary' : 'text-foreground hover:bg-primary/5'
                  }`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{lang.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">{lang.native}</span>
                  </span>
                  <span className="shrink-0 rounded-md bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-primary">
                    {lang.short}
                  </span>
                  {active && <Check className="h-4 w-4 shrink-0 text-primary" />}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Close dropdown when clicking outside */}
      {isOpen && (
        <div
          className="fixed inset-0 z-40"
          onClick={() => setIsOpen(false)}
        ></div>
      )}
    </div>
  );
};

export default LanguageSwitcher;
