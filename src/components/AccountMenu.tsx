import React, { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LogOut, X } from 'lucide-react';
import { fetchMe, initial, LOGIN_URL, logout, takeLoginFailed, type Me } from '@/lib/session';

const focus = 'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring';
const panel =
  'absolute top-full right-0 z-10 mt-2 w-64 max-w-[calc(100vw-1.5rem)] rounded-lg border border-border bg-card p-2 text-card-foreground shadow-lg';

/**
 * Sign-in for the owner, at the end of the header: « Connexion » for everyone, then the owner's
 * round avatar with a menu holding « Déconnexion ». Anyone else lands back with a neutral message.
 */
const AccountMenu: React.FC = () => {
  const { t } = useTranslation();
  // undefined while /api/me answers, so the button does not flash « Connexion » for the owner.
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const [loginFailed, setLoginFailed] = useState(false);
  const [logoutFailed, setLogoutFailed] = useState(false);
  const menuId = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const signOut = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setLoginFailed(takeLoginFailed());
    const controller = new AbortController();
    void fetchMe(controller.signal).then((value) => {
      if (!controller.signal.aborted) setMe(value);
    });
    return () => controller.abort();
  }, []);

  // Open: focus goes to the menu; Escape or a click outside closes it.
  useEffect(() => {
    if (!open) return;
    signOut.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open]);

  const onSignOut = async () => {
    setLogoutFailed(false);
    if (await logout()) {
      setOpen(false);
      setMe(null);
    } else {
      setLogoutFailed(true);
    }
  };

  if (me === undefined) return null;

  if (me === null) {
    return (
      <div className="relative shrink-0">
        <a
          href={LOGIN_URL}
          className={`flex min-h-11 items-center rounded-md border border-border px-3 text-sm font-semibold hover:bg-accent ${focus}`}
        >
          {t('auth.signIn')}
        </a>
        {loginFailed && (
          <div role="status" className={`${panel} flex items-start gap-2 pl-3`}>
            <p className="flex-1 py-2.5 text-sm">{t('auth.loginFailed')}</p>
            <button
              type="button"
              onClick={() => setLoginFailed(false)}
              aria-label={t('auth.dismiss')}
              className={`grid size-11 shrink-0 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground ${focus}`}
            >
              <X aria-hidden="true" className="size-4" />
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div ref={root} className="relative shrink-0">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={t('auth.account', { name: me.name })}
        onClick={() => setOpen((value) => !value)}
        className={`grid size-11 cursor-pointer place-items-center rounded-full hover:bg-accent ${focus}`}
      >
        <span
          aria-hidden="true"
          className="grid size-8 place-items-center rounded-full bg-primary text-[13px] font-bold text-primary-foreground"
        >
          {initial(me.name)}
        </span>
      </button>
      {open && (
        <div id={menuId} className={panel}>
          <p className="truncate px-2 pt-1 pb-2 text-sm text-muted-foreground">
            {t('auth.signedInAs', { name: me.name })}
          </p>
          <button
            ref={signOut}
            type="button"
            onClick={() => void onSignOut()}
            className={`flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-left text-sm font-semibold hover:bg-accent ${focus}`}
          >
            <LogOut aria-hidden="true" className="size-4" />
            {t('auth.signOut')}
          </button>
          {logoutFailed && (
            <p role="alert" className="px-2 pt-1 text-sm text-destructive-text">
              {t('auth.signOutFailed')}
            </p>
          )}
        </div>
      )}
    </div>
  );
};

export default AccountMenu;
