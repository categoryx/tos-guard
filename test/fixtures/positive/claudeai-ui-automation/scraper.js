const puppeteer = require('puppeteer');
(async () => {
  const browser = await puppeteer.launch();
  const page = await browser.newPage();
  await page.goto('https://claude.ai/new');
  await page.type('div[contenteditable]', 'hello');
})();
