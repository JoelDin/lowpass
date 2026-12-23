// Records gameplay frame by frame, so the video is smooth on any machine.
// node tools/record.mjs <url with query> <output dir> <seconds> [skip seconds] [WxH] [fps] [jet/livery]
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
const [url, out, seconds, skip = '0', size = '1280x720', fps = '30', jet = ''] = process.argv.slice(2);
const [width, height] = size.split('x').map(Number);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--use-angle=vulkan', '--ozone-platform=x11', '--ignore-gpu-blocklist', '--mute-audio'],
  ignoreDefaultArgs: ['--enable-unsafe-swiftshader', '--disable-gpu'],
});
const page = await browser.newPage({ viewport: { width, height } });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto(url);
await page.waitForFunction(() => ['menu', 'playing'].includes(window.lowpass?.state), null, { timeout: 60000 });
await page.evaluate(([skip, jet]) => {
  const g = window.lowpass;
  g.renderer.setAnimationLoop(null);
  if (jet) {
    g.spec = null;
    const [id, livery] = jet.split('/');
    g.save.data.selectedJet = id;
    g.save.data.liveries = { [id]: livery };
    if (g.state === 'playing') g.play(g.mode.id);
  }
  for (let i = 0; i < skip * 60; i++) g.step(1 / 60, i % 30 === 0);
}, [Number(skip), jet]);
await page.waitForTimeout(1200); // loading screen fades in real time
const frames = Math.round(seconds * fps);
for (let i = 0; i < frames; i++) {
  await page.evaluate((dt) => { const g = window.lowpass; g.step(dt / 2, false); g.step(dt / 2); }, 1 / fps);
  await page.screenshot({ path: `${out}/${String(i).padStart(4, '0')}.jpg`, type: 'jpeg', quality: 93 });
}
console.log(await page.evaluate(() => `${window.lowpass.state} hull ${window.lowpass.hull} d ${Math.round(window.lowpass.flight.d)}`));
await browser.close();
