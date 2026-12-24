import React from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight } from 'lucide-react';
import { portfolioUrl } from '@/config/links';
import ThemeToggle from './ThemeToggle';

// Brand marks, the same in every language.
const MONOGRAM = 'SB';
const BRAND = 'eadroma.dev';

const focus = 'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring';

const Header: React.FC = () => {
  const { t } = useTranslation();

  return (
    <header className="border-b border-border">
      <div className="mx-auto flex max-w-[70rem] items-center gap-2 px-3 py-2 sm:gap-3 sm:px-6">
        <a
          href="/"
          aria-label={t('header.home')}
          className={`flex min-h-11 min-w-0 items-center gap-3 rounded-md ${focus}`}
        >
          <span
            aria-hidden="true"
            className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-primary text-[13px] font-bold text-primary-foreground"
          >
            {MONOGRAM}
          </span>
          <span aria-hidden="true" className="truncate font-bold">
            {BRAND}
          </span>
        </a>
        <span className="flex-1" />
        {/* The footer has the same link: on a phone the header keeps room for theme and sign-in. */}
        <a
          href={portfolioUrl}
          className={`hidden min-h-11 items-center gap-1.5 rounded-md px-3 text-sm font-semibold text-muted-foreground hover:bg-accent hover:text-foreground sm:flex ${focus}`}
        >
          {t('header.portfolio')}
          <ArrowUpRight aria-hidden="true" className="size-4" />
        </a>
        <ThemeToggle />
        {/* Placeholder until the owner's Discord sign-in (#4): focusable, announced as unavailable. */}
        <button
          type="button"
          aria-disabled="true"
          aria-describedby="login-soon"
          className={`min-h-11 shrink-0 cursor-not-allowed rounded-md border border-border px-3 text-sm font-semibold text-foreground ${focus}`}
        >
          {t('header.login')}
        </button>
        <span id="login-soon" hidden>
          {t('header.loginSoon')}
        </span>
      </div>
    </header>
  );
};

export default Header;
