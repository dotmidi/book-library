/**
 * axe accessibility check (WCAG 2.2 A + AA) on every main screen, in light, dark and on a phone.
 *
 * No Google account is involved: the app opens straight into the library when a copy is
 * saved on the device and nobody is signed in, so a small sample library is put in
 * IndexedDB first. Requests to other sites are blocked, so results don't depend on the network.
 */
import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { emptyBook, type Book } from '../src/lib/types';

const book = (b: Partial<Book>): Book => ({ ...emptyBook(), date_added: '2026-11-20', copies: 1, ...b });

const BOOKS: Book[] = [
  book({ id: 'novel', title: 'The Hobbit', authors: ['J. R. R. Tolkien'], isbn13: '9780261103344', year: 1937, pages: 310, language: 'English', category: 'Novel', location: 'Netherlands', tags: ['favourite'], read_status: 'Read', date_read: '2026-10-01', notes: 'Read it twice.', summary: 'Bilbo Baggins is a hobbit who enjoys a comfortable life, rarely travelling further than his pantry or cellar.\n\nBut his contentment is disturbed when the wizard Gandalf and a company of dwarves arrive on his doorstep one day to whisk him away on an adventure.' }),
  book({ id: 'manga', title: 'Horimiya, Vol. 5', authors: ['HERO'], isbn13: '9780316342070', language: 'English', category: 'Manga', read_status: 'Currently reading', date_added: '2026-12-01' }),
  book({ id: 'lent', title: 'Dune', authors: ['Frank Herbert'], isbn13: '9780441013593', language: 'English', category: 'Book', lent_to: 'Sam', lent_since: '2026-11-25' }),
  book({ id: 'cd', title: 'Overture', authors: ['Midnight Grand Orchestra'], barcode: '4988031825242', language: 'Japanese', category: 'CD' }),
  book({ id: 'todo', title: '', isbn13: '9780000000002', needs_details: true }),
  book({ id: 'wish', title: 'The Silmarillion', authors: ['J. R. R. Tolkien'], wishlist: true }),
];

async function seed(page: Page, books: Book[] = BOOKS) {
  await page.context().route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.evaluate(async (books) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('book-library', 1);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('kv', 'readwrite');
      tx.objectStore('kv').put({ spreadsheetId: 'test', books, warnings: [], savedAt: Date.now() }, 'library');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, books);
  // Start again so the app finds the saved library (a new #… alone doesn't reload the page).
  await page.reload();
  await expect(page.locator('main h1')).toBeVisible();
}

async function expectNoViolations(page: Page) {
  // Let the page settle (fonts, transitions) before checking.
  await page.waitForTimeout(300);
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  const summary = violations.map((v) => `${v.id}: ${v.help}\n  ${v.nodes.map((n) => n.target.join(' ')).join('\n  ')}`);
  expect(summary, summary.join('\n')).toEqual([]);
}

async function open(page: Page, hash: string) {
  await page.goto(`./${hash}`);
  await expect(page.locator('main h1')).toBeVisible();
}

test('sign-in screen', async ({ page }) => {
  await page.context().route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expectNoViolations(page);
});

test('library: coming back from a book keeps your place', async ({ page, isMobile }) => {
  // Wide screens open the book beside the covers (its own test below).
  if (!isMobile) await page.setViewportSize({ width: 1000, height: 720 });
  const many = Array.from({ length: 60 }, (_, i) => book({ id: `b${i}`, title: `Book ${i}`, authors: ['Someone'], category: 'Novel', date_added: '2026-11-20' }));
  await seed(page, many);
  const tile = page.locator('.grid a.tile').nth(30);
  await tile.scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => window.scrollY);
  expect(before).toBeGreaterThan(200);
  const title = (await tile.locator('.ttitle').innerText()).trim();
  await tile.click();
  await expect(page.locator('main h1')).toHaveText(title);
  // With the browser's back button…
  await page.goBack();
  await expect(page.locator('.grid')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before - 5);
  expect(await page.evaluate(() => window.scrollY)).toBeLessThan(before + 5);
  // …and with the page's own Library link.
  await tile.click();
  await expect(page.locator('main h1')).toHaveText(title);
  await page.getByRole('link', { name: '‹ Library' }).click();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before - 5);
  // Other pages still open at the top.
  await page.getByRole('link', { name: 'Stats' }).first().click();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
});

test('library: full page and back keeps your place', async ({ page, isMobile }) => {
  test.skip(isMobile, 'phones always open the full page');
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page, Array.from({ length: 60 }, (_, i) => book({ id: `b${i}`, title: `Book ${i}`, authors: ['Someone'], category: 'Novel' })));
  const tile = page.locator('.grid a.tile').nth(30);
  await tile.scrollIntoViewIfNeeded();
  await tile.click();
  const panel = page.locator('.bookpane');
  await expect(panel.locator('h2[data-title]')).toBeFocused();
  const open = page.locator('.grid a.tile[aria-current]');
  await expect(open).toBeInViewport();
  const place = await page.evaluate(() => window.scrollY);
  expect(place).toBeGreaterThan(200);
  await panel.getByRole('link', { name: 'Full page' }).click();
  await expect(panel).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await page.keyboard.press('Escape');
  await expect(panel).toBeVisible();
  await expect.poll(() => page.evaluate((y) => Math.abs(window.scrollY - y), place)).toBeLessThan(5);
  await expect(open).toBeInViewport();
});

test.describe('with a library', () => {
  test.beforeEach(async ({ page }) => seed(page));

  test('library: covers, filter panel, list, select', async ({ page, isMobile }) => {
    // Wide screens have the sidebar instead of the panel (next test).
    if (!isMobile) await page.setViewportSize({ width: 1000, height: 720 });
    await open(page, '#/');
    await expectNoViolations(page);
    await page.getByRole('button', { name: 'Filter' }).click();
    await expectNoViolations(page);
    // Several values in one filter, plus a second filter.
    await page.getByRole('button', { name: 'Category', exact: true }).click();
    await page.getByRole('group', { name: 'Category' }).getByRole('button', { name: 'Manga' }).click();
    await page.getByRole('group', { name: 'Category' }).getByRole('button', { name: 'Novel' }).click();
    await expect(page.getByRole('group', { name: 'Category' }).getByRole('button', { name: 'Novel' })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Language', exact: true }).click();
    await page.getByRole('group', { name: 'Language' }).getByRole('button', { name: 'English' }).click();
    await expect(page.locator('.count-line')).toContainText('of');
    await expectNoViolations(page);
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await page.getByRole('button', { name: 'List', exact: true }).click();
    await expectNoViolations(page);
    await page.getByRole('button', { name: 'Select' }).click();
    // A tap on the row ticks its (visually hidden) tick box.
    await page.locator('label.lrow').first().click();
    await expect(page.getByRole('checkbox').first()).toBeChecked();
    await expectNoViolations(page);
  });

  test('library: sidebar on a wide screen', async ({ page, isMobile }) => {
    test.skip(isMobile, 'phones have the filter panel');
    await open(page, '#/');
    await expect(page.getByRole('button', { name: 'Filter', exact: true })).toHaveCount(0);
    // Every filter starts folded, and stays the way you left it.
    const category = page.getByRole('button', { name: /^Category/ });
    await expect(category).toHaveAttribute('aria-expanded', 'false');
    await expectNoViolations(page);
    await category.click();
    const choices = page.getByRole('group', { name: 'Category' });
    await choices.getByRole('button', { name: /^Manga/ }).click();
    await choices.getByRole('button', { name: /^Novel/ }).click();
    await expect(page.locator('.grid > li')).toHaveCount(2);
    await expectNoViolations(page);
    await category.click();
    await expect(category.getByLabel('2 chosen')).toBeVisible();
    await category.click();
    await page.reload();
    await expect(category).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('.grid > li')).toHaveCount(2);
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expect(page.locator('.grid > li')).toHaveCount(5);
    await page.getByRole('button', { name: 'List', exact: true }).click();
    await expectNoViolations(page);
    await page.getByRole('button', { name: 'Select' }).click();
    await page.locator('label.lrow').first().click();
    await expect(page.getByRole('checkbox').first()).toBeChecked();
    await expectNoViolations(page);
  });

  test('library: hiding the sidebar', async ({ page, isMobile }) => {
    test.skip(isMobile, 'phones have no sidebar');
    await open(page, '#/');
    await page.getByRole('button', { name: 'Hide sidebar' }).click();
    const show = page.getByRole('button', { name: 'Show sidebar' });
    await expect(show).toBeFocused();
    await expect(page.getByRole('button', { name: 'Filter', exact: true })).toBeVisible();
    await expectNoViolations(page);
    await page.reload();
    await show.click();
    await expect(page.getByRole('button', { name: 'Hide sidebar' })).toBeFocused();
    await expect(page.getByRole('button', { name: 'Filter', exact: true })).toHaveCount(0);
  });

  // 1280: the panel lies over the covers. 1600: the covers make room.
  for (const width of [1280, 1600]) {
    test(`library: a book beside the covers at ${width}px`, async ({ page, isMobile }) => {
      test.skip(isMobile, 'phones open the book as a page');
      await page.setViewportSize({ width, height: 900 });
      await open(page, '#/');
      const titles = await page.locator('.grid .ttitle').allInnerTexts();
      const panel = page.locator('.bookpane');
      const title = panel.locator('h2[data-title]');
      await page.locator('.grid a.tile').first().click();
      await expect(title).toHaveText(titles[0]);
      await expect(title).toBeFocused();
      await expect(page.locator('main h1')).toHaveText('Library');
      await expectNoViolations(page);
      // The arrows go through the books, but not while typing.
      await page.keyboard.press('ArrowRight');
      await expect(title).toHaveText(titles[1]);
      await panel.getByRole('textbox', { name: 'Notes' }).press('ArrowRight');
      await expect(title).toHaveText(titles[1]);
      await title.focus();
      await page.keyboard.press('ArrowLeft');
      await expect(title).toHaveText(titles[0]);
      // Esc closes an open menu first, then the panel.
      await panel.getByRole('button', { name: 'Shop' }).click();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('link', { name: 'Amazon.nl' })).toBeHidden();
      await expect(panel).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(panel).toHaveCount(0);
      await expect(page.locator('.grid a.tile').first()).toBeFocused();
    });
  }

  test('book page: full page on a wide screen, also after Edit', async ({ page, isMobile }) => {
    test.skip(isMobile, 'phones always open the full page');
    await open(page, '#/book/novel?full');
    await expect(page.locator('main h1')).toHaveText('The Hobbit');
    await expectNoViolations(page);
    await page.getByRole('link', { name: 'Edit', exact: true }).click();
    await page.getByRole('button', { name: 'Cancel' }).first().click();
    await expect(page.locator('main h1')).toHaveText('The Hobbit');
    await page.getByRole('link', { name: 'Show beside the library' }).click();
    await expect(page.locator('.bookpane').locator('h2[data-title]')).toHaveText('The Hobbit');
  });

  test('wishlist', async ({ page }) => {
    await open(page, '#/');
    await page.getByRole('button', { name: /Wishlist/ }).click();
    await expectNoViolations(page);
  });

  for (const [name, hash] of [
    ['add', '#/add'],
    ['book page', '#/book/novel'],
    ['lent book page', '#/book/lent'],
    ['edit', '#/book/novel/edit'],
    ['stats', '#/stats'],
    ['more', '#/more'],
    ['friends', '#/friends'],
    ['what\'s new', '#/whats-new'],
  ] as const) {
    test(name, async ({ page }) => {
      await open(page, hash);
      await expectNoViolations(page);
    });
  }

  test('book page: summary box opens the whole text in a pop-up', async ({ page }) => {
    await open(page, '#/book/novel');
    await page.getByRole('button', { name: /Bilbo Baggins/ }).click();
    const box = page.getByRole('dialog', { name: 'Summary' });
    await expect(box).toBeVisible();
    await expect(box).toContainText('whisk him away');
    await expectNoViolations(page);
    await box.getByRole('button', { name: 'Close' }).click();
    await expect(box).toBeHidden();
  });

  test('after an update: the message offers What\'s new', async ({ page }) => {
    await page.evaluate(() => localStorage.setItem('shelfkeeper-seen-version', '0.9.0'));
    await page.reload();
    await expect(page.locator('.toast')).toContainText(/^Updated to \d+\.\d+\.\d+/);
    await expectNoViolations(page);
    await page.getByRole('button', { name: 'What’s new' }).click();
    await expect(page.locator('main h1')).toHaveText('What’s new');
  });

  test('what\'s new, one version opened', async ({ page }) => {
    await open(page, '#/whats-new');
    await page.locator('summary').first().click();
    await expect(page.locator('details').first()).toHaveAttribute('open', '');
    await expectNoViolations(page);
  });

  test('shop menu open', async ({ page }) => {
    await open(page, '#/book/novel');
    await page.getByRole('button', { name: 'Shop' }).click();
    await expect(page.getByRole('link', { name: 'Amazon.nl' })).toBeVisible();
    await expectNoViolations(page);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('link', { name: 'Amazon.nl' })).toBeHidden();
  });

  test('title search with the kind switch', async ({ page }) => {
    await open(page, '#/add');
    await page.getByRole('textbox').first().fill('dune');
    await page.getByRole('textbox').first().press('Enter');
    await page.getByRole('button', { name: 'Vinyl', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Vinyl', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('section.results')).toHaveAttribute('aria-busy', 'false');
    await expectNoViolations(page);
  });

  test('book page: status and notes without Edit', async ({ page }) => {
    await open(page, '#/book/novel');
    await page.getByRole('button', { name: 'Currently reading' }).click();
    await expect(page.getByLabel('Date read')).toHaveCount(0);
    await page.getByRole('button', { name: /^Read/ }).click();
    await expect(page.getByRole('button', { name: /^Read/ })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByLabel('Date read')).toHaveCount(1);
    await page.getByRole('textbox', { name: 'Notes' }).fill('A note');
    await page.getByRole('textbox', { name: 'Notes' }).blur();
    await expectNoViolations(page);
  });

  test('library: lent out shelf', async ({ page }) => {
    await open(page, '#/');
    await page.getByRole('button', { name: /^Lent out/ }).click();
    await expect(page.getByRole('button', { name: 'Returned: Dune' })).toBeVisible();
    await expectNoViolations(page);
    await page.getByRole('button', { name: 'Returned: Dune' }).click();
    await expect(page.getByText('Everything is back home.')).toBeVisible();
    await expectNoViolations(page);
  });

  test('tap-twice delete, armed', async ({ page }) => {
    await open(page, '#/book/lent');
    await page.getByRole('button', { name: 'Delete' }).click();
    await expectNoViolations(page);
  });
});
