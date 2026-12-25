import React from 'react';
import { Footer, Header, ThemeProvider } from '@/components';
import Home from '@/pages/Home';

const App: React.FC = () => {
  return (
    <ThemeProvider>
      <div className="flex min-h-dvh flex-col overflow-x-clip">
        <Header />
        <main className="mx-auto w-full max-w-[70rem] flex-1 px-3 pt-8 pb-10 sm:px-6">
          <Home />
        </main>
        <Footer />
      </div>
    </ThemeProvider>
  );
};

export default App;
