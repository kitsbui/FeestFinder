'use client';
/**
 * A banner ad: always labelled, counted once when shown and on a click, and hideable. It is
 * never picked from what someone saved (routes/discovery.ts says why on the ad itself).
 */
import { useEffect, useState } from 'react';
import { ArrowUpRightIcon, XIcon } from '@phosphor-icons/react/ssr';
import { FF } from '@/runtime/ff';
import { pick, type Lang, type Pair, tx } from '../../copy';
import { useKd } from '../../runtime';
import { buttonClass, IconButton } from '../../ui/actions';
import { inLang, KdLink } from '../../link';
import { LIST } from './copy';
import { imgAttrs, square } from '../../img';

export interface Ad { id: string; brand: string; logo: string | null; logoUrl?: string | null; image?: string | null; headline: Pair; body: Pair; cta: Pair; url: string | null; sponsoredLabel: Pair; why: Pair }

export function AdBanner({ ad, lang }: { ad: Ad; lang: Lang }) {
  const kd = useKd();
  const T = pick(LIST, lang);
  const [hidden, setHidden] = useState(false);
  useEffect(() => { FF.fire(FF.post('/ads/' + ad.id + '/impression')); }, [ad.id]);
  if (hidden) return null;
  const click = () => { FF.fire(FF.post('/ads/' + ad.id + '/click')); };
  const hide = async () => {
    setHidden(true);
    if (kd.user) {
      const out = await FF.maybe(FF.post('/ads/' + ad.id + '/hide'), null);
      if (out?.message) kd.toast(FF.text(out.message, lang));
    }
  };
  return (
    <aside aria-label={tx(ad.sponsoredLabel, lang)} className="kd-card flex flex-wrap items-center gap-4 p-5">
      <span className="kd-av kd-av-sq h-12 w-12 text-base" aria-hidden="true">
        <span>{ad.logo || ad.brand.slice(0, 2)}</span>
        {/* The brand's logo is a link it gave; the initials show under it if it does not open. */}
        {ad.logoUrl ? <img {...imgAttrs(ad.logoUrl, square(48), true)} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" /> : null}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="kd-m" title={tx(ad.why, lang)}>{tx(ad.sponsoredLabel, lang)} · {ad.brand}</span>
        <span className="kd-h">{tx(ad.headline, lang)}</span>
        <span className="kd-s">{tx(ad.body, lang)}</span>
      </div>
      {ad.image ? (
         
        <img {...imgAttrs(ad.image, square(96), true)} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" className="hidden h-16 w-24 shrink-0 rounded-seg object-cover tab:block" />
      ) : null}
      {ad.url ? (
        <a className={buttonClass({ size: 'sm' })} href={ad.url} target={ad.url.startsWith('/') ? undefined : '_blank'} rel={ad.url.startsWith('/') ? undefined : 'noopener sponsored'} onClick={click}>
          {tx(ad.cta, lang)}<ArrowUpRightIcon size={14} aria-hidden="true" />
        </a>
      ) : null}
      <IconButton label={T.adHide} size="sm" onClick={hide}><XIcon size={16} aria-hidden="true" /></IconButton>
    </aside>
  );
}

/** The banner's empty slot: a line and one button to book a place (a signed-in organiser's goes to Studio's ads). */
export function AdvertiseRow({ lang }: { lang: Lang }) {
  const kd = useKd();
  const T = pick(LIST, lang);
  const own = !!kd.session?.organizers?.length;
  return (
    <section className="kd-wrap pt-14">
      <div className="kd-card flex flex-wrap items-center justify-between gap-4 p-5">
        <span className="kd-h">{T.advertiseHere}</span>
        <KdLink href={own ? '/studio/ads' : inLang('/advertise', lang)} className={buttonClass({})}>{T.advertiseAction}</KdLink>
      </div>
    </section>
  );
}
