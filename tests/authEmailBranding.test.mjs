import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const source = await readFile(new URL('../config/emails/password-reset.html', import.meta.url), 'utf8');
assert.match(source, /lang="pt-PT"/);
assert.match(source, /%EMAIL%/);
assert.match(source, /href="%LINK%"/);
assert.doesNotMatch(source, /%APP_NAME%|@gmail\.com|'s Apps|<script|<form/i);
assert.match(source, /prefers-color-scheme: dark/);
const link = 'https://www.all-shop.net/?mode=resetPassword&oobCode=EXEMPLO_NAO_VALIDO_' + '0'.repeat(220);
const html = source.replaceAll('%EMAIL%', 'cliente@example.invalid').replaceAll('%LINK%', link.replaceAll('&', '&amp;'));
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const captures = await mkdtemp(join(tmpdir(), 'allshop-email-preview-'));
try {
  for (const width of [320, 390, 700]) for (const colorScheme of ['light', 'dark']) {
    const page = await browser.newPage({ viewport: { width, height: 1100 }, colorScheme });
    await page.route('**/*', route => route.request().url() === 'https://www.all-shop.net/brand/all-shop-logo.png' ? route.continue() : route.abort());
    await page.setContent(html, { waitUntil: 'networkidle' });
    assert.equal(await page.getByRole('link', { name: 'Criar nova palavra-passe', exact: true }).getAttribute('href'), link);
    assert.equal(await page.getByRole('img', { name: 'All-Shop', exact: true }).evaluate(image => image.complete && image.naturalWidth > 0), true);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${width}/${colorScheme}: email must fit the screen`);
    await page.screenshot({ path: join(captures, `password-reset-${colorScheme}-${width}.png`), fullPage: true });
    await page.close();
  }
  console.log('Email preview passed at 3 widths in both themes. No email was sent. Screenshots: ' + captures);
} finally { await browser.close(); }
