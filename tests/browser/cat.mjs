// Watches the cat in Chrome: coats, walking, cat things, hopping on cards, giving room. Run: node tests/browser/cat.mjs [folder for screenshots]
import { createServer } from 'vite';
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';

const shots = process.argv[2];
process.env.VITE_SUPABASE_URL = '';
const server = await createServer({ server: { port: 4207, strictPort: true }, logLevel: 'error' });
await server.listen();
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
const wait = ms => new Promise(r => setTimeout(r, ms));
/** One visitor: a grown cat or a new one in its box, on a desktop or a phone. Clocks run eight times faster. */
const visit = async (name, size, grown, run) => {
  const ctx = await browser.createBrowserContext(), page = await ctx.newPage();
  page.on('pageerror', e => errors.push(`${name}: ${e}`));
  page.on('console', m => m.type() === 'error' && errors.push(`${name}: ${m.text()}`));
  await page.setViewport(size);
  await page.evaluateOnNewDocument(() => { const t = window.setTimeout; window.setTimeout = (f, ms, ...a) => t(f, (ms ?? 0) / 8, ...a); });
  await page.goto('http://localhost:4207/');
  await page.waitForSelector('.creature');
  await page.evaluate(async g => { const s = await import('/src/core/store.ts'); if (g) s.put('xp', 'xp:test', { points: 30000, xp: 30000, amount: 30000, date: '2026-12-01' }); window.set = (await import('/src/core/settings.ts')).setSetting; window.go = (await import('/src/core/nav.ts')).go; window.emitEvent = (await import('/src/core/bus.ts')).emit; }, grown);
  await run(page, async n => { if (shots) await page.screenshot({ path: `${shots}/${name}-${n}.png` }); });
  await ctx.close();
};
/** Notes every pose and place for a while. */
const watch = async (page, ms) => {
  const poses = new Set(), xs = new Set(), ys = new Set();
  for (const end = Date.now() + ms; Date.now() < end; await wait(40)) {
    const c = await page.$eval('.creature', e => { const r = e.getBoundingClientRect(); return [e.dataset.pose, Math.round(r.left / 20), Math.round(r.bottom / 20)]; }).catch(() => null);
    if (c) { poses.add(c[0]); xs.add(c[1]); ys.add(c[2]); }
  }
  return { poses, xs, ys };
};
try {
  await Promise.all([
    visit('desktop', { width: 1360, height: 860 }, true, async (page, shot) => {
      const home = await watch(page, 9000);
      assert(home.xs.size > 3 && home.poses.has('walk') && home.poses.size > 8, `moves about at home: ${[...home.poses]}`);
      await shot('home');
      await page.evaluate(() => window.go('preferences'));
      await page.waitForSelector('.coats');
      assert.equal(await page.$eval('.coats [aria-pressed=true]', b => b.textContent), 'White with grey patches');
      await page.$eval('.coats', e => e.scrollIntoView({ block: 'center' }));
      await wait(300); await shot('coats');
      const bg = () => page.$eval('.creature-body', e => e.style.backgroundImage);
      const was = await bg();
      await page.evaluate(() => [...document.querySelectorAll('.coats button')].find(b => b.textContent === 'Ginger').click());
      await wait(100);
      assert.notEqual(await bg(), was, 'coat changes at once');
      await page.evaluate(() => window.set('creatureCoat', 'patches'));
      await page.evaluate(() => window.go('fitness'));
      const roam = await watch(page, 20000);
      assert(roam.xs.size > 10 && roam.poses.size > 10, `roams: ${roam.xs.size} places, ${[...roam.poses]}`);
      console.log('pages:', [...roam.poses].join(' '), '| heights', [...roam.ys].join(' '));
      await shot('roam');
      await page.evaluate(() => window.emitEvent('activity', { type: 'todo.done' }));
      await wait(40);
      assert.equal(await page.$eval('.creature', e => e.dataset.pose), 'happy', 'cheers when something is done');
      await page.evaluate(() => window.set('creatureRoom', true));
      await wait(100);
      assert.equal(await page.$('.creature'), null, 'gives room on pages');
      await page.evaluate(() => window.go('home'));
      await page.waitForSelector('.creature');
      const nap = await watch(page, 1500);
      assert.deepEqual([...nap.poses], ['sleep'], 'sleeps at home when asked for room');
    }),
    visit('phone', { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, true, async (page, shot) => {
      await shot('home');
      await page.evaluate(() => window.go('countdowns'));
      const roam = await watch(page, 9000);
      assert(roam.xs.size > 4, 'roams on a phone');
      await shot('roam');
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll');
    }),
    visit('box', { width: 1360, height: 860 }, false, async (page, shot) => {
      await page.evaluate(() => window.go('todo'));
      const seen = await watch(page, 9000);
      assert(seen.poses.has('walk') && !seen.poses.has('wash'), 'shuffles about in its box');
      await shot('roam');
    }),
    visit('calm', { width: 1360, height: 860 }, true, async page => {
      await page.evaluate(() => { window.set('reduceMotion', true); window.go('todo'); });
      await wait(300);
      const still = await watch(page, 4000);
      assert(!still.poses.has('walk') && still.xs.size < 3, `stays put when motion is reduced: ${[...still.poses]}`);
    }),
  ]);
  assert.deepEqual(errors, []);
  console.log('Cat test passed');
} finally { await browser.close(); await server.close(); }
