// Saves ads.html as assets/family-ads.webp. Serve the folder (npm start), then: NODE_PATH=$(npm root -g) node tools/art/ads/save.cjs
const { chromium } = require('playwright'), { writeFileSync } = require('fs'), { join } = require('path');
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 2688, height: 336 } });
  await p.goto('http://localhost:8080/tools/art/ads/ads.html'); await p.evaluate(() => document.fonts.ready);
  const png = (await p.screenshot()).toString('base64');
  const webp = await p.evaluate(async (d) => { const i = new Image(); i.src = 'data:image/png;base64,' + d; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; c.getContext('2d').drawImage(i, 0, 0); return c.toDataURL('image/webp', 0.88).split(',')[1]; }, png);
  writeFileSync(join(__dirname, '../../../assets/family-ads.webp'), Buffer.from(webp, 'base64')); await b.close();
})();
