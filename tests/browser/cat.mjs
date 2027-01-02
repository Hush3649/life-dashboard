// Watches the cat in Chrome: coats, walking, cat things, hopping on cards, giving room. Run: node tests/browser/cat.mjs [folder for screenshots]
import { createServer } from 'vite';
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';

const shots = process.argv[2];
process.env.VITE_SUPABASE_URL = '';
const server = await createServer({ server: { port: 4220, strictPort: true }, logLevel: 'error' });
await server.listen();
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
const wait = ms => new Promise(r => setTimeout(r, ms));
/** One visitor: a grown cat or a new kitten, on a desktop or a phone. Clocks run eight times faster. */
const visit = async (name, size, grown, run) => {
  const ctx = await browser.createBrowserContext(), page = await ctx.newPage();
  page.on('pageerror', e => errors.push(`${name}: ${e}`));
  page.on('console', m => m.type() === 'error' && errors.push(`${name}: ${m.text()}`));
  await page.setViewport(size);
  await page.evaluateOnNewDocument(() => { const t = window.setTimeout; window.setTimeout = (f, ms, ...a) => t(f, (ms ?? 0) / 8, ...a); });
  await page.goto('http://localhost:4220/');
  await page.waitForSelector('.creature');
  await page.evaluate(async g => { const s = await import('/src/core/store.ts'); if (g) s.put('xp', 'xp:test', { points: 30000, xp: 30000, amount: 30000, date: '2026-12-01' }); window.set = (await import('/src/core/settings.ts')).setSetting; window.go = (await import('/src/core/nav.ts')).go; window.emitEvent = (await import('/src/core/bus.ts')).emit; }, grown);
  await run(page, async n => { if (shots) await page.screenshot({ path: `${shots}/${name}-${n}.png` }); });
  await ctx.close();
};
/** Picks from the cat's menu, opened by a right click (or a held finger, which Chrome reports the same way). */
const choose = async (page, ...labels) => {
  await page.$eval('.creature-body', b => { const r = b.getBoundingClientRect(); b.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 9, clientY: r.top + 9 })); });
  for (const l of labels) { await wait(60); await page.evaluate(t => { const b = [...document.querySelectorAll('.menu button')].find(x => x.textContent === t); if (!b) throw new Error(`no ${t} in the menu`); b.click(); }, l); }
};
/** Waits for something to show beside the cat, takes its picture, and returns the poses until it is gone. */
const scene = async (page, css, shot, name) => {
  await page.waitForSelector(css, { timeout: 4000 });
  const poses = new Set();
  let taken = false;
  while (await page.$(css)) { const p = await page.$eval('.creature', e => e.dataset.pose).catch(() => ''); poses.add(p); if (!taken && /eat|bat|crouch/.test(p)) { taken = true; await shot(name); } await wait(20); }
  return poses;
};
/** Hides in the box and jumps out of it. */
const hideAndSeek = async (page, shot) => {
  await choose(page, 'Play', 'Hide in the box');
  const seen = [], taken = new Set();
  for (const end = Date.now() + 6000; Date.now() < end; await wait(15)) {
    const now = await page.$eval('.creature', e => `${e.dataset.pose}${e.querySelector('.creature-box') ? '+box' : ''}${/hop-\w+/.exec(e.className)?.[0] ?? ''}`).catch(() => '');
    if (seen.at(-1) !== now) seen.push(now);
    for (const [want, name] of [['crouch+box', 'before'], ['box:loaf', 'peek'], ['box:walk', 'shuffle'], ['happy+boxhop-out', 'out']]) if (now === want && !taken.has(name)) { taken.add(name); await shot(`box-${name}`); }
    if (taken.has('out') && !now.includes('box')) break;
  }
  const all = seen.join(' ');
  assert(/leap\+boxhop-in.*box:sleep.*box:loaf.*happy\+boxhop-out/.test(all), `hides and jumps out: ${all}`);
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
      await choose(page, 'Feed', 'Tuna');
      const ate = await scene(page, '.creature-prop.tuna', shot, 'tuna');
      assert(ate.has('eat') && ate.has('eat2'), `eats: ${[...ate]}`);
      for (const [label, css] of [['Ball of yarn', '.creature-prop.yarn'], ['Feather on a string', '.creature-prop.feather'], ['Laser dot', '.creature-laser'], ['Toy mouse', '.creature-prop.mouse']]) {
        await choose(page, 'Play', label);
        const played = await scene(page, css, shot, label.split(' ')[0]);
        assert(played.has('leap'), `${label}: ${[...played]}`);
      }
      // Picked up by the scruff, and dropped: in the open, and while he stands in front of a button
      for (const infront of [false, true]) {
        if (infront) await page.evaluate(() => { const b = Object.assign(document.createElement('button'), { id: 'under', textContent: 'Under', onclick: () => { window.pressed = true; } }); b.style.cssText = 'position:fixed;left:0;right:0;bottom:0;height:90px;z-index:14'; document.querySelector('main').append(b); });
        await page.waitForFunction(f => (document.querySelector('.creature-hold')?.style.pointerEvents === 'none') === f, { polling: 20 }, infront);
        const at = await page.$eval('.creature-hold', b => { const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height * .6]; });
        await page.mouse.move(...at); await page.mouse.down(); await page.mouse.move(700, 300, { steps: 6 });
        assert(await page.$('.creature.held') && await page.$('.creature.away'), `hangs from the pointer, in front of a button: ${infront}`);
        await shot('held');
        await page.mouse.up(); await wait(900);
        assert(!await page.$('.creature.held') && Math.abs(await page.$eval('.creature', e => e.getBoundingClientRect().bottom - e.parentElement.getBoundingClientRect().bottom)) < 3, 'lands on the floor');
        assert(!await page.evaluate(() => window.pressed || getSelection().toString()), 'the button was not pressed, nor the text selected');
      }
      await page.evaluate(() => document.getElementById('under').remove());
      await choose(page);
      await wait(100);
      assert((await page.$eval('.menu-title', e => e.textContent)).includes('full'), 'the menu says it has eaten');
      await shot('menu');
      await page.keyboard.press('Escape');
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
      await choose(page, 'Feed', 'Biscuits');
      assert((await scene(page, '.creature-prop.biscuits', shot, 'biscuits')).has('eat'), 'wakes up for dinner');
    }),
    visit('phone', { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, true, async (page, shot) => {
      await shot('home');
      await page.evaluate(() => window.go('countdowns'));
      const roam = await watch(page, 15000);
      assert(roam.xs.size > 4, 'roams on a phone');
      await shot('roam');
      // A real press and hold, by finger
      const at = await page.$eval('.creature-body', b => { const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
      const cdp = await page.createCDPSession();
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
      await wait(900);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await wait(150);
      assert(await page.$('.menu'), 'a held finger opens the menu, and it stays open');
      await wait(60); await shot('menu');
      await page.keyboard.press('Escape');
      await hideAndSeek(page, shot);
      await choose(page, 'Feed', 'Chicken');
      await scene(page, '.creature-prop.chicken', shot, 'chicken');
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll');
    }),
    visit('kitten', { width: 1360, height: 860 }, false, async (page, shot) => {
      assert(!(await page.$eval('.creature', e => e.dataset.pose)).startsWith('box'), 'starts out of the box');
      await page.evaluate(() => window.go('todo'));
      await choose(page, 'Feed', 'A little treat');
      assert((await scene(page, '.creature-prop.treat', shot, 'treat')).has('eat'), 'eats');
      await hideAndSeek(page, shot);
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
