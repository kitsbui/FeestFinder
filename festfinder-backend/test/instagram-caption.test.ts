import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { captionDate } from '../src/services/ingest/when.ts';
import { keepQuoted, readByRules } from '../src/services/ingest/extract.ts';
import { igHandle } from '../src/services/ingest/instagram.ts';

describe('reading an Instagram caption', () => {
  it('a date without its year is its first day on or after the post, within 180 days', () => {
    assert.deepEqual(captionDate('ROADTRIP - FRIDAY 18.09\nDoors 22:00', '2026-09-12'), { date: '2026-09-18', time: '22:00' });
    assert.deepEqual(captionDate('NYE warm-up 06.01', '2026-12-20'), { date: '2027-01-06', time: null });
    assert.deepEqual(captionDate('Opening 01.05', '2026-09-14'), { miss: 'no_date' });
    assert.deepEqual(captionDate('Closing party 20.11.2025', '2026-09-14'), { date: '2025-11-20', time: null });
  });

  it('reads the ways clubs write a date and a time', () => {
    const on = (caption: string) => captionDate(caption, '2026-09-14');
    assert.deepEqual(on('Thứ Bảy 26/09 · 22h30'), { date: '2026-09-26', time: '22:30' });
    assert.deepEqual(on('T7 26.09'), { date: '2026-09-26', time: null });
    assert.deepEqual(on('CN 27-09'), { date: '2026-09-27', time: null });
    assert.deepEqual(on('Tối 20 tháng 11, 9pm'), { date: '2026-11-20', time: '21:00' });
    assert.deepEqual(on('Friday, Nov 20th · 10PM'), { date: '2026-11-20', time: '22:00' });
    assert.deepEqual(on('20 November 2026'), { date: '2026-11-20', time: null });
  });

  it('a weekday that does not match the date, or no date at all, goes to a person', () => {
    assert.deepEqual(captionDate('HALLOWEEN AT CINÉ - THU 31.10', '2026-09-12'), { miss: 'weekday_mismatch' });
    assert.deepEqual(captionDate('FRI 06.11', '2026-09-14'), { date: '2026-11-06', time: null });
    assert.deepEqual(captionDate('See you tonight! 1.5k of you last week', '2026-09-14'), { miss: 'no_date' });
    // "SUNSIDE" and "month" are not weekdays.
    assert.deepEqual(captionDate('SUNSIDE POOL PARTY - this month 26.09', '2026-09-14'), { date: '2026-09-26', time: null });
  });

  it('the rules take the name from the first line, without what only says when', () => {
    assert.equal(readByRules('ROADTRIP TO CINÉ #20 - BASSJACKERS - FRIDAY 18.09\nDoors 22:00').title, 'ROADTRIP TO CINÉ #20 - BASSJACKERS');
    assert.equal(readByRules('\nDEEP HOUSE SUNDAY - SUN 20.09 - 21:00').title, 'DEEP HOUSE SUNDAY');
    assert.equal(readByRules('TECHNO SATURDAY with ADAM BEYER\nSAT 26.09').title, 'TECHNO SATURDAY with ADAM BEYER');
  });

  it('a name Claude gives is kept only if the caption says it', () => {
    const read = keepQuoted({ isEvent: true, title: 'Techno Saturday', lineup: ['Adam Beyer', 'Charlotte de Witte'], venue: 'CINÉ', description: null },
      'TECHNO SATURDAY with ADAM BEYER at Cine Saigon');
    assert.equal(read.title, 'Techno Saturday');
    assert.deepEqual(read.lineup, ['Adam Beyer']);
    assert.equal(read.venue, 'CINÉ');
    assert.equal(keepQuoted({ ...read, title: 'Adam Beyer Live in Saigon' }, 'TECHNO SATURDAY with ADAM BEYER').title, null);
  });

  it('the handle is read from the organiser’s Instagram link', () => {
    assert.equal(igHandle('https://www.instagram.com/cinesaigon/?igsh=abc'), 'cinesaigon');
    assert.equal(igHandle('https://instagram.com/cine.saigon_'), 'cine.saigon_');
    assert.equal(igHandle('https://www.instagram.com/p/ABC123/'), null);
    assert.equal(igHandle(null), null);
  });
});
