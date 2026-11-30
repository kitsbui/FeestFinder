'use client';
/**
 * The floating install button (owner, 2026-11-30): a pill bottom-left on a phone, from the first visit on
 * a browser that has not installed the site. A tap asks Chrome's own prompt, else opens the steps
 * (install.tsx, loaded on the tap); "×" puts it away for 7 days (install-gate.ts). The frame
 * (web/chrome.tsx) mounts it only where installButtonShows() says so, so no other page loads its code.
 */
import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { DownloadSimpleIcon, XIcon } from '@phosphor-icons/react/ssr';
import { promptInstall } from '@/runtime/pwa';
import { pick, type Lang } from '../copy';
import { IconButton } from './actions';
import { dismissInstallButton } from './install-gate';

const InstallSheet = dynamic(() => import('./install').then((m) => m.InstallSheet), { ssr: false });

const COPY = {
  row: { en: 'Install the app', vi: 'Cài ứng dụng' },
  dismiss: { en: 'Not now', vi: 'Để sau' },
};

/** A tap on "install": Chrome's own prompt when the browser has one (then true means nothing more to do), else true: open the steps. */
export async function tapInstall(): Promise<boolean> {
  return !(await promptInstall());
}

/** A phone's pill over the page, bottom-left above the tab bar; it goes once Chrome has installed the app here. */
export function InstallButton({ lang }: { lang: Lang }) {
  const T = pick(COPY, lang);
  const [gone, setGone] = useState(false);
  const [sheet, setSheet] = useState(false);
  useEffect(() => {
    const hide = () => setGone(true);
    window.addEventListener('ff:installed', hide);
    return () => window.removeEventListener('ff:installed', hide);
  }, []);
  if (gone) return null;
  return (
    <>
      <div className="kd-install-fab desk:hidden flex items-center rounded-pill border border-line-2 bg-surface-1">
        <button type="button" className="kd-h flex min-h-11 items-center gap-2 pl-4 pr-2 text-fg-1" onClick={async () => { if (await tapInstall()) setSheet(true); }}>
          <DownloadSimpleIcon size={18} className="shrink-0 text-info" aria-hidden="true" />
          {T.row}
        </button>
        <IconButton label={T.dismiss} onClick={() => { dismissInstallButton(); setGone(true); }}>
          <XIcon size={18} aria-hidden="true" />
        </IconButton>
      </div>
      {sheet ? <InstallSheet lang={lang} onClose={() => setSheet(false)} /> : null}
    </>
  );
}
