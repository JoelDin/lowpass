// Plays the game with fingers on an emulated phone, upright and sideways, and checks that the
// picture is always wide and that taps, drags and scrolling follow it.
// node tools/phone.mjs <url> [folder for screenshots]
import { chromium } from 'playwright-core';
const [url, out] = process.argv.slice(2);
const browser = await chromium.launch({
  executablePath: process.env.CHROME || undefined,
  channel: process.env.CHROME ? undefined : 'chrome',
  headless: true,
  args: ['--use-angle=vulkan', '--ozone-platform=x11', '--ignore-gpu-blocklist'],
  ignoreDefaultArgs: ['--enable-unsafe-swiftshader', '--disable-gpu'],
});
let failed = 0;
const near = (a, b, e = 0.12) => Math.abs(a - b) < e;

const PHONES = [
  { name: 'upright', w: 390, h: 844 },
  { name: 'upright-small', w: 360, h: 640 },
  { name: 'sideways', w: 844, h: 390 },
  { name: 'tablet-upright', w: 820, h: 1180 },
];
async function play({ name, w, h }) {
  const lines = [`${name} ${w}x${h}`];
  const check = (what, ok, detail = '') => {
    if (!ok) failed++;
    lines.push(`${ok ? '  ok  ' : ' FAIL '} ${what} ${detail}`);
  };
  const turned = h > w;
  const context = await browser.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  // Headless has no real screen to turn: remember what the game asks for.
  await page.addInitScript(() => {
    window.asked = [];
    ScreenOrientation.prototype.lock = (o) => { window.asked.push(o); return Promise.resolve(); };
  });
  const cdp = await context.newCDPSession(page);
  const shot = (s) => out && page.screenshot({ path: `${out}/${name}-${s}.png` });
  // Stage coordinates to the glass, the opposite of toStage() in src/core/stage.js.
  const glass = (x, y) => (turned ? { x: w - y, y: x } : { x, y });
  const W = Math.max(w, h);
  const H = Math.min(w, h);
  const finger = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y, id = 1]) => ({ ...glass(x, y), id })) });
  const tap = async (selector) => { await page.locator(selector).first().tap(); await page.waitForTimeout(450); };
  const stick = () => page.evaluate(() => ({ x: lowpass.input.touch.x, y: lowpass.input.touch.y, id: lowpass.input.touch.id, boost: lowpass.input.touch.boost }));

  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.lowpass?.state === 'menu', null, { timeout: 60000 });
  await page.waitForTimeout(900);
  const box = await page.evaluate(() => {
    const r = document.getElementById('stage').getBoundingClientRect();
    const c = document.getElementById('view');
    return { r: [r.left, r.top, r.width, r.height].map(Math.round), aspect: lowpass.camera.aspect, pixels: c.width / c.height, ow: document.documentElement.scrollWidth, oh: document.documentElement.scrollHeight };
  });
  check('stage fills the window', String(box.r) === String([0, 0, w, h]), String(box.r));
  check('picture is wide', near(box.aspect, W / H) && near(box.pixels, W / H), box.aspect.toFixed(2));
  await shot('menu');

  for (const screen of ['modes', 'hangar', 'settings', 'help']) {
    await tap(`[data-action="open"][data-screen="${screen}"]`);
    check(`opens ${screen}`, (await page.evaluate(() => lowpass.ui.current)) === screen);
    await shot(screen);
    if (screen === 'settings') {
      const at = await page.evaluate(() => {
        const s = document.querySelector('.slider i');
        const r = s.getBoundingClientRect();
        return { x: r.left, y: r.top, w: r.width, h: r.height };
      });
      const before = await page.evaluate(() => lowpass.save.data.settings.master);
      const q = turned ? [at.x + at.w / 2, at.y + at.h * 0.25] : [at.x + at.w * 0.25, at.y + at.h / 2];
      await page.touchscreen.tap(...q);
      const after = await page.evaluate(() => lowpass.save.data.settings.master);
      check('slider follows the finger', near(after, 0.25, 0.06), `${before} -> ${after}`);
      const room = await page.evaluate(() => { const s = document.querySelector('.scroll'); s.scrollTop = 0; return s.scrollHeight - s.clientHeight; });
      if (room > 40) {
        const x = 120; // over the captions, away from the sliders
        await finger('touchStart', [[x, H * 0.7]]);
        for (let i = 1; i <= 8; i++) { await finger('touchMove', [[x, H * (0.7 - i * 0.05)]]); await page.waitForTimeout(16); }
        await finger('touchEnd', []);
        await page.waitForTimeout(300);
        const top = await page.evaluate(() => document.querySelector('.scroll').scrollTop);
        check('panel scrolls with a drag', top > 20, `${Math.round(top)} of ${room}`);
      }
    }
    await tap('[data-action="back"]');
  }

  await tap('[data-action="play"]');
  const full = await page.evaluate(() => ({ full: !!document.fullscreenElement, asked: window.asked, state: lowpass.state }));
  check('plays in full screen and asks for landscape', full.full && full.asked.includes('landscape') && full.state === 'playing', JSON.stringify(full));

  // The stage's own axes: right is right and up is up, whatever way the glass is.
  const x0 = W * 0.2;
  const y0 = H * 0.6;
  await finger('touchStart', [[x0, y0]]);
  for (const [dx, dy, want] of [[50, 0, 'right'], [-50, 0, 'left'], [0, 50, 'down'], [0, -50, 'up']]) {
    for (let i = 1; i <= 6; i++) { await finger('touchMove', [[x0 + (dx * i) / 6, y0 + (dy * i) / 6]]); await page.waitForTimeout(16); }
    const s = await stick();
    check(`drag ${want}`, s.id !== null && near(s.x, dx / 70) && near(s.y, dy / 70), `${s.x.toFixed(2)}, ${s.y.toFixed(2)}`);
  }
  // Second finger on the boost button while the first one keeps flying.
  const b = await page.locator('#touch-boost').boundingBox();
  const c = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  const own = turned ? [c.y, w - c.x] : [c.x, c.y];
  await finger('touchStart', [[x0, y0 - 50], [...own, 2]]);
  const s = await stick();
  check('boost with a second finger', s.boost && s.id !== null);
  await page.waitForTimeout(300);
  await shot('play');
  await finger('touchEnd', []);
  const free = await stick();
  check('letting go frees both', !free.boost && free.id === null);

  // The phone does turn at last, in the middle of the flight.
  await page.setViewportSize({ width: h, height: w });
  await page.waitForTimeout(400);
  const later = await page.evaluate(() => {
    const r = document.getElementById('stage').getBoundingClientRect();
    return { a: lowpass.camera.aspect, w: r.width, h: r.height };
  });
  check('still wide after turning', near(later.a, W / H) && near(later.w, h, 1) && near(later.h, w, 1), later.a.toFixed(2));
  await shot('turned');
  check('no errors', !errors.length, errors.join(' | '));
  await context.close();
  console.log(lines.join('\n'));
}
await Promise.all(PHONES.map(play));
await browser.close();
console.log(failed ? `${failed} checks failed` : 'all good');
process.exitCode = failed ? 1 : 0;
