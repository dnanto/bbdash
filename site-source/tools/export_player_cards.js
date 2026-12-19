// Export the runner and goalie card of every player from bbdash.html, for compare_player_cards.py.
// Usage: node export_player_cards.js /abs/path/bbdash.html cards.json   (needs Playwright and Chrome)
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const page = await browser.newPage(); const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto('file://' + process.argv[2] + '#cards');
  await page.waitForFunction(() => window.BB && BB.page === 'cards', null, { timeout: 60000 });
  const out = await page.evaluate(() => {
    const D = cardData(), o = { runners: {}, goalies: {} };
    Object.keys(D.runner).forEach(n => { o.runners[n] = runnerCard(n); });
    Object.keys(D.goalie).forEach(n => { o.goalies[n] = goalieCard(n); });
    return o;
  });
  fs.writeFileSync(process.argv[3], JSON.stringify(out));
  console.log('runners', Object.keys(out.runners).length, 'goalies', Object.keys(out.goalies).length);
  console.log(errs.join('\n') || 'no errors');
  await browser.close();
})();
