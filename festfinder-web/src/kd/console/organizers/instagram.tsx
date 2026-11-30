'use client';
import { useState } from 'react';
import { PlusIcon } from '@phosphor-icons/react/ssr';
import { FF } from '@/runtime/ff';
import { fill, pick, type Lang } from '../../copy';
import { KdLink } from '../../link';
import { Button } from '../../ui/actions';
import { Input, TextArea } from '../../ui/forms';
import { ErrorBox, Field, Pill, stamp, useLoad } from '../kit';
import { ORGS } from './copy';

interface State { handle: string | null; graph: boolean; lastRun: { at: string; by: string } | null }
interface Result {
  created: { id: string; title: string; startsOn: string | null; possibleDuplicate: boolean }[];
  merged: { id: string }[];
  manual: { url: string | null; reason: keyof typeof REASON; excerpt: string }[];
  skipped: number;
}
const REASON = { no_date: 'igNoDate', weekday_mismatch: 'igWeekdayMismatch', no_title: 'igNoTitle' } as const;
const BLANK = { caption: '', url: '' };

/** An organiser's Instagram posts into the review queue: read through Business Discovery, or captions pasted by hand. */
export function InstagramImport({ orgId, lang }: { orgId: string; lang: Lang }) {
  const T = pick(ORGS, lang);
  const path = `/admin/organizers/${orgId}/instagram-import`;
  const load = useLoad<State>(path);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [posts, setPosts] = useState([BLANK]);
  const run = async (body: object) => {
    setBusy(true);
    setError(null);
    try {
      setResult(await FF.post(path, body));
      load.reload();
      return true;
    } catch (e) {
      setError(e);
      return false;
    } finally { setBusy(false); }
  };
  const s = load.data;
  if (!s) return load.error ? <ErrorBox error={load.error} retry={load.reload} /> : null;
  const edit = (i: number, k: keyof typeof BLANK, v: string) => setPosts((ps) => ps.map((p, j) => (j === i ? { ...p, [k]: v } : p)));
  return (
    <section aria-labelledby="ig-h" className="flex flex-col gap-3 border-t border-line-1 pt-4">
      <h3 id="ig-h" className="kd-hs">{T.instagram}</h3>
      {s.handle
        ? <a href={`https://www.instagram.com/${s.handle}/`} target="_blank" rel="noopener noreferrer" className="kd-hit self-start text-info">@{s.handle}</a>
        : <p className="kd-s">{T.igNoHandle}</p>}
      {s.graph && s.handle ? <Button tone="acc" className="self-start" disabled={busy} onClick={() => void run({})}>{busy ? T.igImporting : T.igImport}</Button> : null}
      {error ? <ErrorBox error={error} /> : null}
      {result ? (
        <div className="flex flex-col gap-2" role="status">
          <p className="kd-s kd-num">{fill(T.igResult, { created: result.created.length, merged: result.merged.length, manual: result.manual.length, skipped: result.skipped })}</p>
          {result.created.length ? <KdLink href="/console" className="kd-hit self-start text-info">{T.igOpenQueue}</KdLink> : null}
          <ul className="flex flex-col gap-1">
            {result.created.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-x-3">
                <KdLink href={'/console?id=' + c.id} className="kd-hit min-w-0 text-info">{c.title}</KdLink>
                <span className="kd-s kd-num">{stamp(c.startsOn, lang, false)}</span>
                {c.possibleDuplicate ? <Pill tone="warn">{T.igDuplicate}</Pill> : null}
              </li>
            ))}
            {result.manual.map((m, i) => (
              <li key={i} className="flex flex-col">
                <span className="kd-s">
                  {m.url ? <a href={m.url} target="_blank" rel="noopener noreferrer" className="kd-hit text-info">{T[REASON[m.reason]]}</a> : T[REASON[m.reason]]}
                </span>
                <span className="kd-s line-clamp-2 text-fg-3">{m.excerpt}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {s.lastRun ? <p className="kd-s text-fg-3">{fill(T.igLastRun, { time: stamp(s.lastRun.at, lang), by: s.lastRun.by })}</p> : null}
      <details open={!s.graph}>
        <summary className="kd-hit kd-s cursor-pointer text-info">{T.igPaste}</summary>
        <form
          className="mt-3 flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void run({ posts: posts.map((p) => ({ caption: p.caption.trim(), ...(p.url.trim() ? { url: p.url.trim() } : {}) })) })
              .then((ok) => { if (ok) setPosts([BLANK]); });
          }}
        >
          {posts.map((p, i) => (
            <div key={i} className="flex flex-col gap-2">
              <Field label={T.igCaption} htmlFor={`ig-caption-${i}`}>
                <TextArea id={`ig-caption-${i}`} rows={4} required maxLength={5000} value={p.caption} onChange={(e) => edit(i, 'caption', e.target.value)} />
              </Field>
              <Field label={T.igUrl} htmlFor={`ig-url-${i}`}>
                <Input id={`ig-url-${i}`} type="url" inputMode="url" placeholder="https://www.instagram.com/p/…" value={p.url} onChange={(e) => edit(i, 'url', e.target.value)} />
              </Field>
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            {posts.length < 25 ? <Button size="sm" tone="ghost" onClick={() => setPosts((ps) => [...ps, BLANK])}><PlusIcon size={16} aria-hidden="true" />{T.igAddMore}</Button> : null}
            <Button type="submit" size="sm" disabled={busy}>{busy ? T.igImporting : T.igSubmit}</Button>
          </div>
        </form>
      </details>
    </section>
  );
}
