// Headless screenshots with the real GPU, for looking at the game while working on it.
// node tools/shot.mjs <url> <out-prefix> <ms,ms,...> [js run after load] [WxH]
import { chromium } from 'playwright-core';
const [url, out, times = '2000', js = '', size = '1280x720'] = process.argv.slice(2);
const [width, height] = size.split('x').map(Number);
const browser = await chromium.launch({
  executablePath: process.env.CHROME || undefined,
  channel: process.env.CHROME ? undefined : 'chrome',
  headless: true,
  args: ['--use-angle=vulkan', '--ozone-platform=x11', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
  ignoreDefaultArgs: ['--enable-unsafe-swiftshader', '--disable-gpu'],
});
const page = await browser.newPage({ viewport: { width, height } });
page.on('console', (m) => ['error', 'warning', 'log'].includes(m.type()) && console.log(`[${m.type()}]`, m.text()));
page.on('pageerror', (e) => console.log('[pageerror]', e.stack || e.message));
await page.goto(url, { waitUntil: 'load' });
if (js) { const r = await page.evaluate(js); if (r !== undefined) console.log('result:', JSON.stringify(r)); }
let last = 0;
for (const t of times.split(',').map(Number)) {
  await page.waitForTimeout(t - last); last = t;
  await page.screenshot({ path: `${out}-${t}.png` });
}
await browser.close();
