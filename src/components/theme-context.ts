import { createContext, useContext } from 'react';
import type { Theme, ThemePreference } from '@/lib/theme';

export interface ThemeContextValue {
  preference: ThemePreference;
  /** The theme on screen: `preference`, or the system's when it is `system`. */
  theme: Theme;
  setPreference: (preference: ThemePreference) => void;
}

export const ThemeContext = createContext<ThemeContextValue>({
  preference: 'system',
  theme: 'light',
  setPreference: () => undefined,
});

export const useTheme = () => useContext(ThemeContext);
