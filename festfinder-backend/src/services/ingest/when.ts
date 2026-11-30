import { addDays } from '../../lib/time.ts';

/*
 * The night a caption names, read by rules, never guessed: "FRIDAY 18.09", "SAT 26/09 · 22h",
 * "20 tháng 11", "Nov 20th". A date without its year is its first day on or after the post's own
 * date (in the city), within 180 days; a weekday next to it must agree, or a person looks.
 */

export type DateMiss = 'no_date' | 'weekday_mismatch';
export interface CaptionDate { date: string; time: string | null }

/** Lower case without accents, punctuation kept: "THỨ BẢY 18.09" → "thu bay 18.09". */
const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[đĐ]/g, 'd').toLowerCase();

const MONTH = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** Each pattern gives day, month and maybe year, by group name. */
const DATES = [
  /(?<![\d./-])(?<d>\d{1,2})[./-](?<m>\d{1,2})(?:[./-](?<y>\d{4}|\d{2}))?(?![\d/%k])/g,
  /(?<d>\d{1,2})\s*thang\s*(?<m>\d{1,2})(?:\s*(?:nam\s*)?(?<y>\d{4}))?/g,
  new RegExp(`\\b(?<d>\\d{1,2})(?:st|nd|rd|th)?\\s+(?<mn>${MONTH})\\b\\.?(?:,?\\s+(?<y>\\d{4}))?`, 'g'),
  new RegExp(`\\b(?<mn>${MONTH})\\b\\.?\\s+(?<d>\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s+(?<y>\\d{4}))?`, 'g'),
];
/** getUTCDay's numbers: Sunday 0. Vietnamese first, so "thu 7" is Saturday, not Thursday. */
const VI_DAY: Record<string, number> = { 2: 1, hai: 1, 3: 2, ba: 2, 4: 3, tu: 3, 5: 4, nam: 4, 6: 5, sau: 5, 7: 6, bay: 6 };
const EN_DAY: Record<string, number> = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
const WEEKDAYS = /\b(?:thu\s*(?<vi>[2-7]|hai|ba|tu|nam|sau|bay)|t(?<t>[2-7])|(?<cn>chu\s*nhat|cn)|(?<en>mon|tue|wed|thu|fri|sat|sun)(?:day|s|sday|nesday|rs|rsday|urday)?)\b/g;

const pad = (n: number) => String(n).padStart(2, '0');

function weekdayNear(line: string, at: number): number | null {
  let best: { day: number; far: number } | null = null;
  for (const m of line.matchAll(WEEKDAYS)) {
    const g = m.groups!;
    const day = g.vi ? VI_DAY[g.vi] : g.t ? VI_DAY[g.t] : g.cn ? 0 : EN_DAY[g.en!];
    const far = Math.abs(m.index! - at);
    if (!best || far < best.far) best = { day, far };
  }
  return best?.day ?? null;
}

function timeIn(text: string): string | null {
  const ampm = /\b(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(am|pm)\b/.exec(text);
  if (ampm) return `${pad((Number(ampm[1]) % 12) + (ampm[3] === 'pm' ? 12 : 0))}:${ampm[2] ?? '00'}`;
  const h24 = /\b([01]?\d|2[0-3])(?::([0-5]\d)|h([0-5]\d)?)(?![\da-z])/.exec(text);
  return h24 ? `${pad(Number(h24[1]))}:${h24[2] ?? h24[3] ?? '00'}` : null;
}

/** The first date the caption names, line by line, with the first time it names. */
export function captionDate(caption: string, postedOn: string): CaptionDate | { miss: DateMiss } {
  const lines = fold(caption).split('\n');
  for (const line of lines) {
    const found = DATES.flatMap((re) => [...line.matchAll(re)]).sort((a, b) => a.index! - b.index!);
    for (const m of found) {
      const g = m.groups!;
      const day = Number(g.d);
      const month = g.mn ? MONTHS.indexOf(g.mn.slice(0, 3)) + 1 : Number(g.m);
      const named = g.y ? Number(g.y.length === 2 ? '20' + g.y : g.y) : null;
      const valid = (y: number) => { const d = new Date(Date.UTC(y, month - 1, day)); return d.getUTCMonth() === month - 1 && d.getUTCDate() === day; };
      let year = named ?? Number(postedOn.slice(0, 4));
      if (!valid(year) && !named) year++; // 29.02
      if (!valid(year)) continue;
      let date = `${year}-${pad(month)}-${pad(day)}`;
      if (!named && date < postedOn) date = `${++year}-${pad(month)}-${pad(day)}`;
      if (!named && date > addDays(postedOn, 180)) continue;
      const said = weekdayNear(line, m.index!);
      if (said !== null && said !== new Date(`${date}T00:00:00Z`).getUTCDay()) return { miss: 'weekday_mismatch' };
      const rest = fold(caption).replace(m[0], ' ');
      return { date, time: timeIn(rest) };
    }
  }
  return { miss: 'no_date' };
}

/** True for a part of a title that only says when: "FRIDAY 18.09", "SAT · 22h", "20 Nov". */
export function onlyWhen(part: string): boolean {
  const f = fold(part);
  if (DATES.some((re) => new RegExp(re.source).test(f))) return true;
  return !f.replace(new RegExp(WEEKDAYS.source, 'g'), ' ').replace(/\b\d{1,2}(?::\d{2}|h\d{0,2}|\s*[ap]m)\b/g, ' ').replace(/[\s·•,.]+/g, '');
}
