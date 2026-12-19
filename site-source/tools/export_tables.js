// Export every table, match card and assist network of bbdash.html for the compare scripts.
// Usage: node export_tables.js /abs/path/bbdash.html tables.json   (needs Playwright and Chrome)
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await page.goto('file://' + process.argv[2]);
  await page.waitForSelector('.home-hero', { timeout: 30000 });
  const ids = await page.evaluate(() => seasonsPlayed().map(s => s.id));
  const out = {}, times = [];
  for (const id of ids) {
    await page.evaluate(i => { location.hash = '#season/' + i; }, id);
    await page.waitForFunction(i => BB.page === 'season' && BB.current === i, id);
    out[id] = await page.evaluate(() => Object.assign(BB.exportTables(), { network: BB.exportNetwork() }));
    times.push([id, await page.evaluate(() => Math.round(BB.timings.page))]);
  }
  await page.evaluate(() => { location.hash = '#stats'; }); await page.waitForFunction(() => document.title.startsWith('Stats'));
  out.stats = await page.evaluate(() => ({ datatables: TABLES.map(t => t.data) }));
  await page.evaluate(() => { location.hash = ''; }); await page.waitForFunction(() => document.querySelector('.home-hero'));
  out.home = await page.evaluate(() => Array.from(document.querySelectorAll('#app table')).map(t => Array.from(t.querySelectorAll('tr')).map(tr => Array.from(tr.children).map(c => c.innerHTML.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, '\u00a0').replace(/&amp;/g, '&').replace(/[ \t\n\r]+/g, ' ').trim()))));
  await page.evaluate(() => { location.hash = '#design'; }); await page.waitForFunction(() => document.title.startsWith('Design'));
  out.design = await page.evaluate(() => document.querySelector('#overview').textContent.replace(/\s+/g, ' '));
  fs.writeFileSync(process.argv[3], JSON.stringify(out));
  console.log('seasons', ids.length, 'page ms', times.map(t => t[1]).join(' '));
  console.log(errs.slice(0, 10).join('\n') || 'no errors');
  await browser.close();
})();
