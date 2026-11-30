'use client';
/**
 * The floating notifications bell (owner, 2026-11-30): a round button bottom-right, above the tab bar and the
 * event dock on a phone, for a signed-in person, with the unread count in an info-coloured badge. A tap opens
 * the sheet (bell-sheet.tsx, loaded on the tap). The frame (web/chrome.tsx) mounts it only once someone is
 * signed in, so a signed-out visitor loads none of its code.
 */
import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { BellIcon } from '@phosphor-icons/react/ssr';
import { FF } from '@/runtime/ff';
import { fill, pick, type Lang } from '../copy';
import { IconButton } from './actions';

const BellSheet = dynamic(() => import('./bell-sheet').then((m) => m.BellSheet), { ssr: false });

const COPY = {
  label: { en: 'Notifications', vi: 'Thông báo' },
  unread: { en: '{n} unread', vi: '{n} chưa đọc' },
};

export function Bell({ lang }: { lang: Lang }) {
  const T = pick(COPY, lang);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);
  // The total: the API's `unread` counts every unread notification, so one row is enough.
  useEffect(() => {
    FF.maybe(FF.get('/me/notifications?limit=1'), { unread: 0 }).then((out: { unread: number }) => setUnread(out.unread));
  }, []);
  // Focus goes back to the bell once the sheet closes (Safari does not focus a button on tap, so the sheet
  // may have had nothing to give back).
  useEffect(() => {
    if (wasOpen.current && !open) box.current?.querySelector<HTMLButtonElement>('button')?.focus();
    wasOpen.current = open;
  }, [open]);
  const label = unread > 0 ? `${T.label}, ${fill(T.unread, { n: unread })}` : T.label;
  return (
    <>
      <div ref={box} className="kd-bell flex items-center rounded-pill border border-line-2 bg-surface-1">
        <IconButton label={label} className="relative" onClick={() => setOpen(true)}>
          <BellIcon size={22} aria-hidden="true" />
          {unread > 0 ? (
            <span aria-hidden="true" className="kd-num absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-pill bg-info px-1 text-xs font-bold text-on-accent">
              {unread > 99 ? '99+' : unread}
            </span>
          ) : null}
        </IconButton>
      </div>
      {open ? <BellSheet lang={lang} onClose={() => setOpen(false)} onUnread={setUnread} /> : null}
    </>
  );
}
