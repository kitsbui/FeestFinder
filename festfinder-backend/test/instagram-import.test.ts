import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { setup, type TestEnv } from './helpers.ts';
import { fakeImageFull } from '../src/services/remote-images.ts';

const META = { meta: { token: 'test-token', igUserId: '17841400000000000' } };

describe('importing an organiser’s Instagram posts', () => {
  let env: TestEnv;
  let admin: string;
  let cine: string;
  before(async () => {
    env = await setup({ fetchImageFull: fakeImageFull, config: META });
    admin = await env.admin();
    cine = (await env.as(admin).post('/admin/organizers', { name: 'CINÉ Saigon', type: 'venue', ownerEmail: 'owner@cine.example' })).body.id;
    const res = await env.as(admin).patch(`/admin/organizers/${cine}/profile`, { instagram: 'https://www.instagram.com/cinesaigon/?igsh=abc' });
    assert.equal(res.status, 200, JSON.stringify(res.body));
  });
  after(async () => { await env.close(); });

  it('files the nights in the review queue under the organiser, the poster as a 16:9 cover', async () => {
    const res = await env.as(admin).post(`/admin/organizers/${cine}/instagram-import`, {});
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.handle, 'cinesaigon');
    assert.deepEqual(res.body.created.map((e: any) => [e.title, e.startsOn, e.possibleDuplicate]), [
      ['ROADTRIP TO CINÉ #20 - BASSJACKERS', '2026-09-18', false],
      ['TECHNO SATURDAY with ADAM BEYER', '2026-09-26', false],
      ['DEEP HOUSE SUNDAY', '2026-09-20', false],
    ]);
    assert.deepEqual(res.body.manual, [{ url: 'https://www.instagram.com/p/FIXTURE1005/', reason: 'weekday_mismatch', excerpt: 'HALLOWEEN AT CINÉ - THU 31.10' }]);
    assert.equal(res.body.skipped, 1); // the menu
    const rows = (await env.ctx.db.query<any>(
      `select e.status, e.organizer_id, e.start_time, s.authority, s.evidence,
              (select array[width, height] from uploads u where u.url = e.cover_url limit 1) as size
         from events e join event_sources s on s.event_id = e.id and s.provider = 'instagram' where e.id = any($1) order by e.starts_on`, [res.body.created.map((e: any) => e.id)])).rows;
    assert.equal(rows.length, 3);
    for (const r of rows) {
      assert.equal(r.status, 'in_review');
      assert.equal(r.organizer_id, cine);
      assert.equal(r.authority, 'official');
      // Reel, carousel and picture alike: the poster is the listing's own cover, never Meta's link.
      assert.deepEqual(r.size, [1920, 1080]);
    }
    assert.equal(rows[0].start_time.slice(0, 5), '22:00');
    assert.match(rows[0].evidence, /^ROADTRIP TO CINÉ #20/);
  });

  it('never reads a post twice, whatever became of its listing', async () => {
    await env.ctx.db.query(`update events set status = 'rejected' where title = 'DEEP HOUSE SUNDAY'`);
    const res = await env.as(admin).post(`/admin/organizers/${cine}/instagram-import`, {});
    assert.equal(res.status, 200);
    assert.deepEqual([res.body.created.length, res.body.merged.length, res.body.manual.length, res.body.skipped], [0, 0, 1, 4]);
  });

  it('the Console sees the handle and the last run', async () => {
    const res = await env.as(admin).get(`/admin/organizers/${cine}/instagram-import`);
    assert.equal(res.body.handle, 'cinesaigon');
    assert.equal(res.body.graph, true);
    assert.deepEqual([res.body.lastRun.created, res.body.lastRun.manual, res.body.lastRun.skipped], [0, 1, 4]);
    assert.equal((await env.as(admin).get(`/admin/organizers/${cine}`)).body.instagram, 'https://www.instagram.com/cinesaigon/?igsh=abc');
  });

  it('a pasted caption of a night already listed adds a source; a near one is filed as a possible duplicate', async () => {
    const ravo = (await env.as().get('/events/ravo')).body.event ?? (await env.as().get('/events/ravo')).body;
    const merged = await env.as(admin).post(`/admin/organizers/${env.ids.org.ravoent}/instagram-import`, {
      posts: [{ caption: 'Ravolution Music Festival - SAT 19.09 - 16:00', url: 'https://www.instagram.com/p/RAVO1/' }],
    });
    assert.equal(merged.status, 200, JSON.stringify(merged.body));
    assert.deepEqual(merged.body.merged.map((e: any) => e.id), [ravo.id]);
    // CINÉ's last venue is none: the same name and date at no place is only possibly the same night.
    const near = await env.as(admin).post(`/admin/organizers/${cine}/instagram-import`, { posts: [{ caption: 'RAVOLUTION MUSIC FESTIVAL · 19.09 · 16:00' }] });
    assert.equal(near.body.created.length, 1);
    assert.equal(near.body.created[0].possibleDuplicate, true);
    const again = await env.as(admin).post(`/admin/organizers/${cine}/instagram-import`, { posts: [{ caption: 'RAVOLUTION MUSIC FESTIVAL · 19.09 · 16:00' }] });
    assert.equal(again.body.skipped, 1);
  });

  it('only admins import, and an organiser without a link has nothing to read', async () => {
    assert.equal((await env.as(await env.organizer()).post(`/admin/organizers/${cine}/instagram-import`, {})).status, 403);
    const none = await env.as(admin).post(`/admin/organizers/${env.ids.org.sunside}/instagram-import`, {});
    assert.equal(none.status, 400);
    assert.equal(none.body.error.code, 'no_instagram');
    assert.equal((await env.as(admin).patch(`/admin/organizers/${cine}/profile`, { instagram: 'https://example.com/cine' })).body.error.code, 'invalid_link');
  });
});

describe('when Meta says no', () => {
  let env: TestEnv;
  let admin: string;
  let org: string;
  before(async () => {
    env = await setup({ config: META, fetchGraph: async () => ({ status: 400, body: { error: { code: 190, message: 'Error validating access token' } } }) });
    admin = await env.admin();
    org = env.ids.org.sunside;
    await env.as(admin).patch(`/admin/organizers/${org}/profile`, { instagram: 'https://www.instagram.com/sunsideclub/' });
  });
  after(async () => { await env.close(); });

  it('an expired token says so and files nothing', async () => {
    const res = await env.as(admin).post(`/admin/organizers/${org}/instagram-import`, {});
    assert.equal(res.status, 502);
    assert.equal(res.body.error.code, 'meta_token');
    assert.equal((await env.as(admin).get(`/admin/organizers/${org}/instagram-import`)).body.lastRun, null);
  });

  it('without the Meta keys only pasting works', async () => {
    env.ctx.config.meta = null;
    assert.equal((await env.as(admin).get(`/admin/organizers/${org}/instagram-import`)).body.graph, false);
    assert.equal((await env.as(admin).post(`/admin/organizers/${org}/instagram-import`, {})).body.error.code, 'meta_off');
    const pasted = await env.as(admin).post(`/admin/organizers/${org}/instagram-import`, { posts: [{ caption: 'SUNSIDE POOL PARTY - SAT 03.10 - 14:00' }] });
    assert.equal(pasted.status, 200, JSON.stringify(pasted.body));
    assert.equal(pasted.body.created.length, 1);
  });
});
