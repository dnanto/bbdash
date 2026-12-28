// Export every season card from bbdash.html, for compare_season_cards.py.
// Usage: node export_season_cards.js /abs/path/bbdash.html seasons.json   (needs Playwright and Chrome)
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'], executablePath: process.env.CHROME || undefined });
  const page = await browser.newPage(); const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto('file://' + process.argv[2] + '#cards/seasons');
  await page.waitForFunction(() => window.BB && BB.page === 'cards', null, { timeout: 60000 });
  const out = await page.evaluate(() => seasonData().list.filter(s => !s.soon).map(s => Object.assign({ id: s.id, name: s.label }, seasonCard(s.id))));
  fs.writeFileSync(process.argv[3], JSON.stringify(out));
  console.log('seasons', out.length, errs.join('\n') || 'no errors');
  await browser.close();
})();
