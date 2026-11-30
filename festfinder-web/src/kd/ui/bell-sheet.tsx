'use client';
/**
 * The bell's sheet (ui/bell.tsx, loaded on the tap): the recent notifications, read the way the app's
 * inbox reads them (app/inbox.tsx): a tap marks one read and opens what it is about, "Mark all read"
 * marks them all, and "See all" leads to /app/notifications.
 */
import { useEffect, useState } from 'react';
import { FF } from '@/runtime/ff';
import { pick, tx, type Lang } from '../copy';
import { cx } from '../cx';
import { inLang } from '../link';
import { hrefOf, type Note } from '../app/notes';
import { ago } from '../web/event/community';
import { Button, LinkButton } from './actions';
import { Sheet } from './sheet';

const COPY = {
  title: { en: 'Notifications', vi: 'Thông báo' },
  close: { en: 'Close', vi: 'Đóng' },
  readAll: { en: 'Mark all read', vi: 'Đánh dấu đã đọc' },
  seeAll: { en: 'See all', vi: 'Xem tất cả' },
  empty: { en: 'Nothing new yet', vi: 'Chưa có gì mới' },
};

/** The bell's list. `onUnread` tells the bell the total after each change, so its badge follows. */
export function BellSheet({ lang, onClose, onUnread }: { lang: Lang; onClose: () => void; onUnread: (n: number) => void }) {
  const T = pick(COPY, lang);
  const [items, setItems] = useState<Note[] | null>(null);
  const [unread, setUnread] = useState(0);
  const count = (n: number) => { setUnread(n); onUnread(n); };
  useEffect(() => {
    FF.maybe(FF.get('/me/notifications?limit=50'), null).then((out: { items: Note[]; unread: number } | null) => {
      setItems(out?.items ?? []);
      count(out?.unread ?? 0);
    });
    // Once, when the sheet opens: the bell passes its own setter, which never changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const readAll = () => {
    setItems((xs) => xs && xs.map((n) => ({ ...n, unread: false })));
    count(0);
    FF.fire(FF.post('/me/notifications/read-all'));
  };
  const openNote = (n: Note) => {
    if (!n.unread) return;
    setItems((xs) => xs && xs.map((x) => (x.id === n.id ? { ...x, unread: false } : x)));
    count(Math.max(0, unread - 1));
    FF.fire(FF.post('/me/notifications/' + n.id + '/read'));
  };
  return (
    <Sheet title={T.title} closeLabel={T.close} onClose={onClose}>
      {!items ? <div className="kd-skel h-40" aria-hidden="true" /> : items.length ? (
        <ul className="flex flex-col">
          {items.map((n) => (
            <li key={n.id}>
              <a className="kd-lrow min-h-17 items-start py-3" href={hrefOf(n)} onClick={() => openNote(n)}>
                <span className={cx('mt-1.5 h-2 w-2 shrink-0 rounded-full', n.unread ? 'bg-info' : 'bg-transparent')} aria-hidden="true" />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className={cx('kd-hs', !n.unread && 'text-fg-2')}>{tx(n.title, lang)}</span>
                  {n.body ? <span className="kd-s">{tx(n.body, lang)}</span> : null}
                </span>
                <span className="kd-m kd-num shrink-0">{ago(n.createdAt, lang)}</span>
              </a>
            </li>
          ))}
        </ul>
      ) : <p className="kd-t py-6">{T.empty}</p>}
      <div className="flex items-center justify-between gap-3 pt-4">
        {items?.some((n) => n.unread) ? <Button size="sm" tone="ghost" onClick={readAll}>{T.readAll}</Button> : <span />}
        <LinkButton href={inLang('/app/notifications', lang)} size="sm" tone="ghost">{T.seeAll}</LinkButton>
      </div>
    </Sheet>
  );
}
