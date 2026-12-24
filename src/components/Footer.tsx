import React from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight } from 'lucide-react';
import { portfolioUrl, sourceUrl } from '@/config/links';

// Muted, not text-link: --link reaches only 4.16:1 on the light --background (contrast.test.ts).
const link =
  'inline-flex min-h-11 items-center gap-1 rounded-md text-muted-foreground underline hover:text-foreground underline-offset-4 hover:decoration-2 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring';

const Footer: React.FC = () => {
  const { t } = useTranslation();

  return (
    <footer className="mx-auto w-full max-w-[70rem] px-3 pb-6 sm:px-6">
      <nav aria-label={t('footer.label')}>
        <ul className="flex flex-wrap gap-x-6 text-sm">
          <li>
            <a href={portfolioUrl} className={link}>
              {t('footer.portfolio')}
              <ArrowUpRight aria-hidden="true" className="size-4" />
            </a>
          </li>
          <li>
            <a href={sourceUrl} className={link}>
              {t('footer.source')}
              <ArrowUpRight aria-hidden="true" className="size-4" />
            </a>
          </li>
        </ul>
      </nav>
    </footer>
  );
};

export default Footer;
