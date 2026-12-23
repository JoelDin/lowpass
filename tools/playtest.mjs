// A bot plays every mode faster than real time and reports what happened.
// node tools/playtest.mjs <url> [game seconds per run] [seeds,comma,separated] [modes,comma,separated] [extra query, like &d=15000]
import { chromium } from 'playwright-core';
const [url, seconds = '90', seeds = '1,2', modes = 'endless,race,rockfall,daily,zen'] = process.argv.slice(2);
const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--use-angle=vulkan', '--ozone-platform=x11', '--ignore-gpu-blocklist'],
  ignoreDefaultArgs: ['--enable-unsafe-swiftshader', '--disable-gpu'],
});
let failed = false;
await Promise.all(seeds.split(',').map(async (seed) => {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  page.on('pageerror', (e) => { failed = true; console.log('[pageerror]', e.stack || e.message); });
  page.on('console', (m) => m.type() === 'error' && console.log('[console]', m.text()));
  await page.goto(`${url}?seed=${seed}&bot${process.argv[6] ?? ''}&quality=low`);
  await page.waitForFunction(() => window.lowpass?.state === 'menu', null, { timeout: 60000 });
  for (const mode of modes.split(',')) {
    const r = await page.evaluate(([mode, seconds]) => {
      const g = window.lowpass;
      g.renderer.setAnimationLoop(null);
      const hits = {};
      const damage = g.damage.bind(g);
      g.damage = (point, normal, source) => {
        const counted = damage(point, normal, source);
        if (counted) hits[source] = (hits[source] ?? 0) + 1;
        return counted;
      };
      const passes = {};
      const handle = g.handleObstacleEvents.bind(g);
      g.handleObstacleEvents = () => {
        for (const e of g.obstacles.events) {
          const k = e.kind ? `${e.type}:${e.kind}` : e.type;
          passes[k] = (passes[k] ?? 0) + 1;
        }
        handle();
      };
      g.play(mode);
      let worst = 0;
      const t0 = performance.now();
      let n = 0;
      while (n < seconds * 60 && g.state === 'playing') {
        const t = performance.now();
        g.step(1 / 60, false);
        worst = Math.max(worst, performance.now() - t);
        n++;
      }
      delete g.damage;
      delete g.handleObstacleEvents;
      const s = g.score;
      const info = g.renderer.info;
      return { state: g.state, reason: g.deathReason, time: +g.runTime.toFixed(1), km: +((g.flight.d - g.startD) / 1000).toFixed(2), score: Math.round(s.score),
        mult: s.bestMultiplier, near: s.nearMisses, passes: s.bridges, hits, events: passes, frameMs: +((performance.now() - t0) / n).toFixed(2), worstMs: +worst.toFixed(1),
        geometries: info.memory.geometries, textures: info.memory.textures, finite: Number.isFinite(g.flight.position.x + g.flight.position.y + s.score) };
    }, [mode, Number(seconds)]);
    if (!r.finite) failed = true;
    console.log(seed, mode, JSON.stringify(r));
  }
  await page.close();
}));
await browser.close();
process.exit(failed ? 1 : 0);
