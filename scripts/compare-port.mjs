// Pixel-compares the prototype frame (iframe canvas) with the port canvas for every pair on /art.
import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.setViewport({ width: 1150, height: 900, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.log('pageerror:', e.message));
await page.goto('http://localhost:5199/art', { waitUntil: 'networkidle0' });
await new Promise((r) => setTimeout(r, 800));
await page.evaluate(async () => { await document.fonts.ready; for (const f of document.querySelectorAll('iframe')) await f.contentDocument.fonts.ready; });
await new Promise((r) => setTimeout(r, 1500));
const res = await page.evaluate(async () => {
  const out = [];
  for (const sec of document.querySelectorAll('section')) {
    const fr = sec.querySelector('iframe');
    const a = fr.contentDocument.getElementById('cv'), b = sec.querySelector('canvas');
    const da = a.getContext('2d').getImageData(0, 0, a.width, a.height).data;
    const db = b.getContext('2d').getImageData(0, 0, b.width, b.height).data;
    let n = 0, max = 0, x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
    for (let i = 0; i < da.length; i += 4) {
      const d = Math.max(Math.abs(da[i] - db[i]), Math.abs(da[i + 1] - db[i + 1]), Math.abs(da[i + 2] - db[i + 2]));
      if (d > 8) { n++; const px = (i / 4) % a.width, py = Math.floor(i / 4 / a.width); x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py); }
      if (d > max) max = d;
    }
    out.push(`${sec.id}: ${n} differing pixels of ${da.length / 4}, max channel diff ${max}, done=${fr.contentWindow.__done} bbox(${x0},${y0})-(${x1},${y1})`);
  }
  return out;
});
console.log(res.join('\n'));
await browser.close();
