// Usage: node scripts/shot.mjs <url> <out.png> [selector] [width] [dpr]
import puppeteer from 'puppeteer-core';
const [url, out, selector, width = '1100', dpr = '2'] = process.argv.slice(2);
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.setViewport({ width: +width, height: 900, deviceScaleFactor: +dpr });
page.on('console', (m) => console.log('console:', m.text()));
page.on('pageerror', (e) => console.log('pageerror:', e.message));
await page.goto(url, { waitUntil: 'networkidle0' });
await new Promise((r) => setTimeout(r, 500));
if (selector) {
  const el = await page.$(selector);
  if (!el) throw new Error('no element ' + selector);
  await el.screenshot({ path: out });
} else await page.screenshot({ path: out, fullPage: true });
await browser.close();
