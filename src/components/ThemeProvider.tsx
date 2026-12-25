import React, { useEffect, useState } from 'react';
import { readPreference, resolveTheme, storePreference, type ThemePreference } from '@/lib/theme';
import { ThemeContext } from './theme-context';

const DARK_QUERY = '(prefers-color-scheme: dark)';

const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [preference, setPreferenceState] = useState<ThemePreference>(readPreference);
  const [systemDark, setSystemDark] = useState(() => matchMedia(DARK_QUERY).matches);
  const theme = resolveTheme(preference, systemDark);

  // Follows the system live, so `system` changes with the OS (sunset, settings).
  useEffect(() => {
    const query = matchMedia(DARK_QUERY);
    const onChange = () => {
      setSystemDark(query.matches);
    };
    query.addEventListener('change', onChange);
    return () => {
      query.removeEventListener('change', onChange);
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('light', 'dark');
    root.classList.add(theme);
  }, [theme]);

  const value = {
    preference,
    theme,
    setPreference: (next: ThemePreference) => {
      storePreference(next);
      setPreferenceState(next);
    },
  };

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export default ThemeProvider;
