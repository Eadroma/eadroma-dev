import React from 'react';
import { useTranslation } from 'react-i18next';
import { Footer, Header, ThemeProvider } from '@/components';

// The summary, site cards and repository table come with #3 (src/pages/Home.tsx).
const App: React.FC = () => {
  const { t } = useTranslation();

  return (
    <ThemeProvider>
      <div className="flex min-h-dvh flex-col overflow-x-clip">
        <Header />
        <main className="mx-auto w-full max-w-[70rem] flex-1 px-3 pt-8 pb-10 sm:px-6">
          <h1 className="mb-1.5 text-[26px] leading-tight font-bold sm:text-[34px]">
            {t('home.title')}
          </h1>
          <p className="text-muted-foreground">{t('home.subtitle')}</p>
        </main>
        <Footer />
      </div>
    </ThemeProvider>
  );
};

export default App;
