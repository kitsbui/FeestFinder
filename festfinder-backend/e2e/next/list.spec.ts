import { expect, test, type Page } from '@playwright/test';
import { watch } from '../checks.ts';

/*
 * The home page (festfinder-web/src/kd/web/list; /list redirects here): the nights by day (owner,
 * 2026-11-12). The highlight and the banner come first, then the chips (tonight, the weekend, free)
 * and the list by day, a heading per day and per month after the first week. The map and the
 * calendar of the same nights are on /map (map.spec.ts). The demo clock is 2026-09-14 10:00.
 */

async function open(page: Page, path: string) {
  const problems = watch(page);
  await page.goto(path);
  await page.locator('html[data-kd-session]').waitFor({ state: 'attached' });
  return problems;
}

test.describe('the home page: the nights by day', () => {
  const byDay = (page: Page) => page.getByRole('group', { name: 'Theo ngày' });
  /** A night's card in the list, by its page's address. */
  const night = (page: Page, slug: string) => page.locator(`main a[href="/e/${slug}"]`).first();

  test('the nights are in the HTML, by day, with the title and no map or calendar', async ({ page, request }) => {
    const html = await (await request.get('/')).text();
    // The nights are in the server's HTML before any script runs.
    expect(html).toContain('href="/e/hozo"');
    expect(html).toContain('href="/e/ravo-warmup"');
    const problems = await open(page, '/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tất cả sự kiện');
    // The demo clock is 14 September: its two nights are today's, and the heading says so.
    await expect(page.locator('#day-2026-09-14-h')).toContainText('Hôm nay');
    // The nights after the first week sit under their month.
    await expect(page.locator('#day-2026-09-h')).toContainText('Tháng 9');
    await expect(page.getByRole('region', { name: 'Bản đồ sự kiện' })).toHaveCount(0);
    await expect(page.locator('#cal-h')).toHaveCount(0);
    await expect(page.getByRole('group', { name: 'Chế độ xem' })).toHaveCount(0);
    await expect(page.locator('table')).toHaveCount(0);
    expect(problems).toEqual([]);
  });

  test('the old /list address redirects here', async ({ page }) => {
    const moved = await page.request.get('/list?style=techno', { maxRedirects: 0 });
    expect(moved.headers().location).toBe('/?style=techno');
    await page.goto('/list?style=techno');
    await expect(page).toHaveURL(/\?style=techno/);
  });

  test('the chips choose tonight, the weekend or the free nights; a chosen chip again clears it', async ({ page }) => {
    const problems = await open(page, '/');
    await byDay(page).getByRole('link', { name: 'Tối nay', exact: true }).click();
    await expect(page).toHaveURL(/\?time=tonight$/);
    await expect(byDay(page).getByRole('link', { name: 'Tối nay', exact: true })).toHaveAttribute('aria-current', 'true');
    await expect(night(page, 'blues')).toBeVisible();
    await expect(page.locator('main a[href="/e/hozo"]')).toHaveCount(0);
    await byDay(page).getByRole('link', { name: 'Tối nay', exact: true }).click();
    await expect(page).toHaveURL(/\/$/);

    await byDay(page).getByRole('link', { name: 'Cuối tuần', exact: true }).click();
    await expect(page).toHaveURL(/\?time=weekend$/);
    await expect(night(page, 'hozo')).toBeVisible();
    await expect(page.locator('main a[href="/e/blues"]')).toHaveCount(0);
    await byDay(page).getByRole('link', { name: 'Cuối tuần', exact: true }).click();
    await expect(page).toHaveURL(/\/$/);

    await byDay(page).getByRole('link', { name: 'Miễn phí', exact: true }).click();
    await expect(page).toHaveURL(/\?price=free$/);
    await expect(byDay(page).getByRole('link', { name: 'Miễn phí', exact: true })).toHaveAttribute('aria-current', 'true');
    await expect(night(page, 'hozo')).toBeVisible();
    await expect(page.locator('main a[href="/e/ravo"]')).toHaveCount(0);
    expect(problems).toEqual([]);
  });

  test('a search narrows the list, drops the highlight, and an answer with no night says so', async ({ page }) => {
    const problems = await open(page, '/?q=hozo');
    await expect(night(page, 'hozo')).toBeVisible();
    await expect(page.locator('main a[href="/e/ravo"]')).toHaveCount(0);
    await expect(page.locator('[data-surface]')).toHaveCount(0);
    await open(page, '/?q=khongcosukiennao');
    await expect(page.getByText('Không có sự kiện nào khớp')).toBeVisible();
    expect(problems).toEqual([]);
  });

  test('a city’s page is its list with no highlight, and its title names the city', async ({ page }) => {
    const problems = await open(page, '/?city=ho-chi-minh');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Tất cả sự kiện · TP\.HCM$/);
    await expect(page.locator('[data-surface]')).toHaveCount(0);
    await expect(night(page, 'blues')).toBeVisible();
    expect(problems).toEqual([]);
  });

  test('the banner slot holds an ad, or the way to book one', async ({ page }) => {
    const problems = await open(page, '/');
    await expect(page.getByRole('complementary').or(page.getByText('Quảng cáo ở đây')).first()).toBeVisible();
    expect(problems).toEqual([]);
  });

  test('in English at ?lang=en, the chips and their links stay in English', async ({ page }) => {
    const problems = await open(page, '/?lang=en');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Every event');
    const byDayEn = page.getByRole('group', { name: 'By day' });
    await expect(byDayEn.getByRole('link', { name: 'Tonight', exact: true })).toHaveAttribute('href', /lang=en/);
    await expect(byDayEn.getByRole('link', { name: 'Weekend', exact: true })).toBeVisible();
    await expect(byDayEn.getByRole('link', { name: 'Free', exact: true })).toBeVisible();
    expect(problems).toEqual([]);
  });

  test('the nav names Sự kiện for the home page, and no Khám phá link is left', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const problems = await open(page, '/a');
    const nav = page.getByRole('navigation', { name: 'Chính' });
    await expect(nav.getByRole('link', { name: 'Khám phá' })).toHaveCount(0);
    await nav.getByRole('link', { name: 'Sự kiện' }).click();
    await expect(page).toHaveURL(/\/$/);
    expect(problems).toEqual([]);
  });
});
