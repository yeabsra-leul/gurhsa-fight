// Scripted screenshots of the real game (dev server): a clash, a hit and a round win, at 360 and 900 px wide.
// Usage: node scripts/game-shots.mjs [outDir]
import puppeteer from 'puppeteer-core';
const out = process.argv[2] ?? 'art-review';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
const sizes = [[360, 700], [900, 700]];
for (const [w, h] of sizes) {
  const page = await browser.newPage();
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 2 });
  page.on('pageerror', (e) => console.log('pageerror:', e.message));
  await page.goto('http://localhost:5199/', { waitUntil: 'networkidle0' });
  await page.evaluate(() => document.fonts.ready);
  if (process.env.HOME_SHOT) { await page.screenshot({ path: `${out}/home-${w}.png` }); }
  await page.click('.play');
  await page.evaluate(() => window.__gf.debugFreeze());
  const run = (js) => page.evaluate(js);
  const snap = async (name) => {
    await new Promise((r) => setTimeout(r, 400));
    await page.screenshot({ path: `${out}/${name}-${w}.png` });
    console.log('saved', `${name}-${w}`);
  };
  const untilEvent = (type, inputs, extra = 0) => page.evaluate((type, inputs, extra) => {
    const g = window.__gf; let n = 0;
    const f = new Function('t', 'return ' + inputs);
    for (; n < 400; n++) { const ev = g.debugRun(1, f); if (ev.some((e) => e.type === type)) break; }
    if (extra) g.debugRun(extra, f);
    return n;
  }, type, inputs, extra);
  await run(`window.__gf.debugRun(181, () => [{}, {}])`); // countdown
  // clash: both charge 0.75 s at the same height, release together
  const both = `[{ hold: (window.__t = (window.__t||0)+1) < 46 }, { hold: window.__t < 46 }]`;
  await run(`window.__t = 0`);
  // the tick just before the arms touch: gurshas about to meet
  await page.evaluate((inputs) => {
    const g = window.__gf; const f = new Function('t', 'return ' + inputs);
    for (let n = 0; n < 400; n++) { const [a, b] = g.engine.state.players; if (a.arm === 'out' && b.arm === 'out' && a.travel + b.travel >= 0.8) break; g.debugRun(1, f); }
  }, both);
  await snap('clash-meet');
  await untilEvent('clash', both, 1);
  await snap('clash');
  // reset: let everything settle
  await run(`window.__t = 0; window.__gf.debugRun(120, () => [{}, {}])`);
  // hit: Selam charges full, Dawit sits still at the same height
  await run(`window.__t = 0`);
  await untilEvent('hit', `[{ hold: (window.__t = (window.__t||0)+1) < 100 }, {}]`, 5);
  await snap('hit');
  await run(`window.__gf.debugRun(120, () => [{}, {}])`);
  // round win: Dawit is nearly full, one more hit finishes the round
  await run(`window.__gf.engine.state.players[1].belly = 92; window.__t = 0`);
  await untilEvent('roundWon', `[{ hold: (window.__t = (window.__t||0)+1) < 100 }, {}]`, 12);
  await snap('round-win');
  await page.close();
}
await browser.close();
