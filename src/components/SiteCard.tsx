import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight } from 'lucide-react';
import type { SiteView, SiteViewState } from '@/lib/sortSites';
import UptimeBars from './UptimeBars';

interface SiteCardProps {
  site: SiteView;
  /** The check has not answered yet: a gray block stands where the state goes. */
  loading?: boolean;
  /** 30 days of availability from /api/history; absent when stale, failed or not yet read. */
  uptime?: { days: readonly string[]; daily: readonly (number | null)[] };
}

const stateDots: Record<SiteViewState, string> = {
  up: 'bg-online',
  slow: 'bg-idle',
  down: 'bg-destructive',
  soon: 'bg-soon',
  unknown: 'bg-soon',
};

/** "184 ms" under a second, "1,4 s" above. */
function formatMs(ms: number, lng: string): string {
  return ms < 1000
    ? new Intl.NumberFormat(lng, { style: 'unit', unit: 'millisecond' }).format(ms)
    : new Intl.NumberFormat(lng, {
        style: 'unit',
        unit: 'second',
        maximumFractionDigits: 1,
      }).format(ms / 1000);
}

/** Keep the last two labels together when a narrow card needs a line break. */
function breakableHost(host: string): React.ReactNode[] {
  const labels = host.split('.');
  const domain = labels.splice(-2).join('.');
  return [...labels, domain].flatMap((part, index) =>
    index === 0 ? [part] : [<wbr key={index} />, `.${part}`],
  );
}

const SiteCard: React.FC<SiteCardProps> = ({ site, loading = false, uptime }) => {
  const { t, i18n } = useTranslation();
  const { config, state } = site;
  const soon = state === 'soon';
  // A missing file falls back to the letter: Vercel answers index.html, so the image breaks.
  const [failedIcon, setFailedIcon] = useState<string>();
  const icon = config.icon && config.icon.src !== failedIcon ? config.icon : undefined;
  const details = [
    site.httpStatus,
    site.ms === undefined ? undefined : formatMs(site.ms, i18n.resolvedLanguage ?? 'en'),
  ].filter((value) => value !== undefined);

  return (
    <article
      className={`relative flex gap-2.5 rounded-[10px] border p-4 ${
        soon
          ? 'border-dashed border-border max-sm:flex-row max-sm:items-center max-sm:justify-between max-sm:py-2.5 sm:flex-col'
          : 'flex-col border-transparent bg-card'
      }`}
    >
      <div className="flex min-w-0 items-center gap-3">
        {icon ? (
          // Near black under a transparent icon in both themes. Pixel art keeps its own tile.
          <span
            className={`size-10 shrink-0 overflow-hidden rounded-xl ${icon.pixelated ? '' : 'bg-icon-tile'}`}
          >
            {/* The name is written next to it: the icon is decorative. */}
            <img
              src={icon.src}
              alt=""
              width={40}
              height={40}
              onError={() => {
                setFailedIcon(icon.src);
              }}
              className={`size-full ${
                icon.pixelated ? 'object-contain [image-rendering:pixelated]' : 'object-cover'
              } ${soon ? 'grayscale' : ''}`}
            />
          </span>
        ) : (
          <span
            aria-hidden="true"
            className={`grid size-10 shrink-0 place-items-center rounded-xl font-bold ${
              soon ? 'bg-secondary text-muted-foreground' : 'text-primary-foreground'
            }`}
            style={soon ? undefined : { backgroundColor: config.color }}
          >
            {config.name.charAt(0)}
          </span>
        )}
        <div className="min-w-0">
          <h3 className="text-base leading-tight font-bold">{config.name}</h3>
          <p className="font-mono text-[13px] break-words text-muted-foreground sm:tracking-tight">
            {breakableHost(config.host)}
          </p>
        </div>
      </div>
      <p className={`text-sm text-muted-foreground ${soon ? 'max-sm:hidden' : ''}`}>
        {config.description[i18n.resolvedLanguage === 'fr' ? 'fr' : 'en']}
      </p>
      {loading ? (
        <div aria-hidden="true" className="flex h-[21px] items-center gap-2">
          <span className="size-2.5 rounded-full bg-secondary" />
          <span
            className={`h-3.5 animate-pulse rounded bg-secondary ${soon ? 'w-32 max-sm:w-10' : 'w-32'}`}
          />
        </div>
      ) : (
        <p className="flex shrink-0 flex-wrap items-center gap-x-2 text-sm font-semibold">
          <span
            aria-hidden="true"
            className={`size-2.5 shrink-0 rounded-full ${stateDots[state]}`}
          />
          {t(`home.sites.state.${state}`)}
          {details.length > 0 && (
            <span className="font-mono text-[13px] font-normal text-muted-foreground">
              {details.join(' · ')}
            </span>
          )}
        </p>
      )}
      {!soon && !loading && uptime && <UptimeBars days={uptime.days} daily={uptime.daily} />}
      {!soon && (
        // The ::after covers the whole card, so the card is one big target with one name.
        <a
          href={`https://${config.host}/`}
          aria-label={t('home.sites.openLabel', { name: config.name })}
          className="mt-auto inline-flex min-h-11 items-center gap-1 self-start text-sm font-semibold text-link after:absolute after:inset-0 after:rounded-[10px] hover:underline focus-visible:outline-none focus-visible:after:outline-3 focus-visible:after:outline-offset-2 focus-visible:after:outline-ring"
        >
          {t('home.sites.open')}
          <ArrowUpRight aria-hidden="true" className="size-4" />
        </a>
      )}
    </article>
  );
};

export default SiteCard;
