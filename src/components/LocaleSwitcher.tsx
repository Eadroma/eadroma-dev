import React from 'react';
import { useTranslation } from 'react-i18next';
import { Globe2 } from 'lucide-react';

/**
 * From the portfolio's LocaleSwitcher: one button that shows the other language and switches to
 * it. i18next-browser-languagedetector keeps the choice in localStorage (`i18nextLng`) and i18n.ts
 * sets <html lang>. Its name says the current language too, as ThemeToggle does.
 */
const LocaleSwitcher: React.FC = () => {
  const { t, i18n } = useTranslation();
  const current = i18n.resolvedLanguage === 'fr' ? 'fr' : 'en';
  const next = current === 'fr' ? 'en' : 'fr';

  return (
    <button
      type="button"
      onClick={() => void i18n.changeLanguage(next)}
      aria-label={t('locale.switch', {
        current: t(`locale.${current}`),
        next: t(`locale.${next}`),
        code: next.toUpperCase(),
      })}
      className="flex h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md bg-secondary px-3 text-sm font-semibold text-secondary-foreground hover:bg-accent focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <Globe2 aria-hidden="true" className="hidden size-4 text-primary sm:block" />
      <span>{next.toUpperCase()}</span>
    </button>
  );
};

export default LocaleSwitcher;
