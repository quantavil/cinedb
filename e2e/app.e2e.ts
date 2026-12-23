import { expect, test } from '@playwright/test';

// Poster images come from IMDb's CDN; the app works without them.
test.beforeEach(({ page }) => page.route('https://m.media-amazon.com/**', (r) => r.abort()));

test('lists titles and opens one', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.cell').first()).toBeVisible();
  await page.locator('.frame').first().click();
  const detail = page.getByRole('dialog');
  await expect(detail).toBeVisible();
  await expect(detail.getByRole('link', { name: /IMDb/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(detail).toBeHidden();
});

test('Close leaves the title even after opening similar ones; Back steps one at a time', async ({ page }) => {
  await page.goto('/');
  await page.locator('.frame').first().click();
  const detail = page.getByRole('dialog');
  const first = await detail.locator('h2').innerText();
  await detail.getByRole('region', { name: 'More like this' }).getByRole('button').first().click();
  await expect(detail.locator('h2')).not.toHaveText(first);
  await page.goBack();
  await expect(detail.locator('h2')).toHaveText(first);
  await detail.getByRole('region', { name: 'More like this' }).getByRole('button').first().click();
  await detail.getByRole('button', { name: 'Close' }).click();
  await expect(detail).toBeHidden();
});

test('search forgives a typo and shares through the URL', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('searchbox', { name: 'Search' }).fill('breking bad');
  await expect(page.locator('.cell')).toHaveCount(1);
  await expect(page.locator('.tt')).toHaveText('Breaking Bad');
  await expect.poll(() => page.url()).toContain('q=breking+bad');
});

test('language filter narrows the list and clears', async ({ page }) => {
  await page.goto('/');
  const total = page.locator('.total');
  await expect(total).toHaveText(/^\d{3,} titles$/);
  const all = (await total.textContent())!;
  await page.getByRole('button', { name: /^Language/ }).click();
  await page.getByRole('option', { name: /^Japanese \d/ }).click();
  await expect(total).not.toHaveText(all!);
  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(total).toHaveText(all!);
});

test('marks survive a reload', async ({ page }) => {
  await page.goto('/');
  await page.locator('.frame').first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Watchlist' }).click();
  await page.keyboard.press('Escape');
  await page.reload();
  await expect(page.getByRole('button', { name: /^Watchlist 1/ })).toBeVisible();
});

test('default settings are remembered and start a fresh visit', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /settings/i }).click();
  await page.locator('.settings .chips').getByRole('button', { name: 'Series', exact: true }).click();
  await page.reload();
  await expect(page.locator('.cell').first()).toBeVisible();
  await expect(page.locator('.total')).toHaveText(/^[1-9]\d* titles$/);
  await expect(page.locator('.total')).not.toHaveText('5000 titles');
  await page.getByRole('button', { name: /settings/i }).click();
  await expect(page.locator('.settings .chips').getByRole('button', { name: 'Series', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('pages of 500, and search reaches titles on every page', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.cell')).toHaveCount(500);
  const pages = page.getByRole('navigation', { name: 'Pages' });
  await pages.getByRole('button', { name: 'Next' }).click();
  await expect(pages).toContainText('501–');
  const far = await page.locator('.tt').first().innerText();
  await page.getByRole('searchbox', { name: 'Search' }).fill(far);
  await expect(page.locator('.tt', { hasText: far }).first()).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Pages' })).toBeHidden();
});

test('clicking cast, keyword, or country in detail view filters titles and closes modal', async ({ page }) => {
  await page.goto('/');
  await page.locator('.frame').first().click();
  const detail = page.getByRole('dialog');
  await expect(detail).toBeVisible();

  const castBtn = detail.locator('.role button').first();
  const castName = (await castBtn.textContent())!.trim();
  await castBtn.click();

  await expect(detail).toBeHidden();
  await expect(page.getByRole('searchbox', { name: 'Search' })).toHaveValue(castName);
  await expect(page.locator('.cell').first()).toBeVisible();
});

test('works offline after the first visit', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('.cell').first()).toBeVisible();
});

test('a filter card opens with focus on the current choice', async ({ page }) => {
  await page.goto('/?l=Japanese');
  await expect(page.locator('.cell').first()).toBeVisible();
  await page.getByRole('button', { name: /^Japanese/ }).click();
  await expect(page.getByRole('option', { name: /^Japanese \d/ })).toBeFocused();
});

test('unmarking a title inside the watchlist keeps it open and the arrows working', async ({ page }) => {
  await page.goto('/');
  for (const i of [0, 1]) {
    await page.locator('.frame').nth(i).click();
    await page.keyboard.press('w');
    await page.keyboard.press('Escape');
  }
  await page.getByRole('button', { name: /^Watchlist 2/ }).click();
  await page.locator('.frame').first().click();
  const title = page.getByRole('dialog').locator('h2');
  const first = await title.innerText();
  await page.keyboard.press('w'); // leaves the watchlist view
  await expect(title).toHaveText(first);
  await page.keyboard.press('ArrowRight');
  await expect(title).not.toHaveText(first);
});

test('a title that left the list can be unmarked and marked again', async ({ page }) => {
  await page.goto('/');
  await page.locator('.frame').first().click();
  await page.keyboard.press('w');
  await page.keyboard.press('Escape');
  // an id the data does not have stands in for a title that dropped out
  await page.evaluate(() => {
    const marks = JSON.parse(localStorage.getItem('marks')!) as Record<string, { snap: { id: string } }>;
    const entry = Object.values(marks)[0]!;
    entry.snap.id = 'tt0000001';
    localStorage.setItem('marks', JSON.stringify({ tt0000001: entry }));
  });
  await page.goto('/?m=w');
  await page.locator('.frame').first().click();
  const watch = page.getByRole('dialog').getByRole('button', { name: 'Watchlist' });
  await watch.click();
  await expect(watch).toHaveAttribute('aria-pressed', 'false');
  await watch.click();
  await expect(watch).toHaveAttribute('aria-pressed', 'true');
});

test('Esc steps back through similar titles, then closes', async ({ page }) => {
  await page.goto('/');
  await page.locator('.frame').first().click();
  const detail = page.getByRole('dialog');
  const title = detail.locator('h2');
  const more = detail.getByRole('region', { name: 'More like this' }).getByRole('button').first();
  const first = await title.innerText();
  await more.click();
  await expect(title).not.toHaveText(first);
  const second = await title.innerText();
  await more.click();
  await expect(title).not.toHaveText(second);
  await page.keyboard.press('Escape');
  await expect(title).toHaveText(second);
  await page.keyboard.press('Escape');
  await expect(title).toHaveText(first);
  await page.keyboard.press('Escape');
  await expect(detail).toBeHidden();
});

test('the search box has its own clear button', async ({ page }) => {
  await page.goto('/?q=breaking+bad');
  await expect(page.locator('.cell')).toHaveCount(1);
  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(page.locator('.cell')).toHaveCount(500);
});

test('a card can be bookmarked from the grid and undone', async ({ page, isMobile }) => {
  test.skip(isMobile, 'mouse shortcut');
  await page.goto('/');
  await page.locator('.cell').first().hover();
  await page
    .getByRole('button', { name: /^Add to watchlist/ })
    .first()
    .click();
  await expect(page.getByRole('button', { name: /^Watchlist 1/ })).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('button', { name: 'Watchlist', exact: true })).toBeVisible();
});
