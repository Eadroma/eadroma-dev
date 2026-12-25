import React from 'react';
import { useTranslation } from 'react-i18next';
import { Monitor, Moon, Sun } from 'lucide-react';
import { applyThemeColor, nextPreference } from '@/lib/theme';
import { useTheme } from './theme-context';

const icons = { system: Monitor, light: Sun, dark: Moon };

/** One button that cycles system, light, dark; its icon and name say the current choice. */
const ThemeToggle: React.FC = () => {
  const { t } = useTranslation();
  const { preference, setPreference } = useTheme();
  const next = nextPreference(preference);
  const Icon = icons[preference];

  return (
    <button
      type="button"
      onClick={() => {
        setPreference(next);
        applyThemeColor(next);
      }}
      aria-label={t('theme.toggle', {
        current: t(`theme.${preference}`),
        next: t(`theme.${next}`),
      })}
      className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-md bg-secondary text-secondary-foreground hover:bg-accent focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <Icon aria-hidden="true" className="size-5" />
    </button>
  );
};

export default ThemeToggle;
