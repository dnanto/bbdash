// Export every team card from bbdash.html, for compare_team_cards.py.
// Usage: node export_team_cards.js /abs/path/bbdash.html teams.json   (needs Playwright and Chrome)
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'], executablePath: process.env.CHROME || undefined });
  const page = await browser.newPage(); const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto('file://' + process.argv[2] + '#cards/teams');
  await page.waitForFunction(() => window.BB && BB.page === 'cards', null, { timeout: 60000 });
  const out = await page.evaluate(() => teamData().list.filter(t => !t.soon).map(t => Object.assign({ id: t.id, name: t.name, season: t.season }, teamCard(t.id))));
  fs.writeFileSync(process.argv[3], JSON.stringify(out));
  console.log('teams', out.length, errs.join('\n') || 'no errors');
  await browser.close();
})();
