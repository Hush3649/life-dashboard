// The home page's cards, the sidebar as a source of cards, pictures, and right-click menus. Run: node tests/browser/home.mjs [folder for screenshots]
import { build, preview } from 'vite';
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';

const shots = process.argv[2];
process.env.VITE_SUPABASE_URL = '';
const outDir = '/tmp/life-dashboard-home-test';
await build({ logLevel: 'error', build: { outDir, emptyOutDir: false } });
const server = await preview({ build: { outDir }, preview: { port: 4244, strictPort: true }, logLevel: 'error' });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
const wait = ms => new Promise(r => setTimeout(r, ms));
try {
  const page = await browser.newPage();
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  const shot = async n => { if (shots) { await wait(450); await page.screenshot({ path: `${shots}/${n}.png` }); } };
  const click = async (text, within = '') => {
    const h = await page.evaluateHandle((t, w) => [...document.querySelectorAll(`${w} button`)].filter(b => b.getClientRects().length).reverse().find(b => b.textContent.trim() === t || b.getAttribute('aria-label') === t), text, within);
    assert(h.asElement(), `no button "${text}"`);
    await h.asElement().click();
    await wait(120);
  };
  const texts = sel => page.$$eval(sel, l => l.map(e => e.textContent));
  const menu = async (sel, at) => { const h = await page.$(sel); assert(h, `nothing at ${sel}`); await h.click({ button: 'right', ...(at ? { offset: at } : {}) }); await wait(80); return texts('.menu button'); };
  const cards = () => page.$$eval('.home-grid > .slot', l => l.filter(e => e.offsetHeight).map(e => { const r = e.getBoundingClientRect(), g = e.parentElement.getBoundingClientRect(); return { id: e.dataset.card, x: Math.round(r.left - g.left), y: Math.round(r.top - g.top), w: Math.round(r.width), h: Math.round(r.height) }; }));
  const card = async id => (await cards()).find(c => c.id === id);
  /** Every card starts one gap under the card above it, or at the top. */
  const packed = async () => {
    const all = await cards();
    for (const c of all) {
      const over = all.filter(o => o !== c && o.y < c.y && o.x < c.x + c.w && o.x + o.w > c.x);
      const floor = over.length ? Math.max(...over.map(o => o.y + o.h)) + 14 : 0;
      assert(Math.abs(c.y - floor) <= 2, `${c.id} starts at ${c.y}, not ${floor}: ${JSON.stringify(all)}`);
    }
    assert(all.length > 2);
  };
  const box = async sel => (await page.$(sel)).boundingBox();
  const show = sel => page.$eval(sel, e => e.scrollIntoView({ block: 'center' }));
  const drag = async (from, to, mid) => {
    await page.mouse.move(from[0], from[1]);
    await page.mouse.down();
    await page.mouse.move(from[0] + 10, from[1] + 10, { steps: 2 });
    await page.mouse.move(to[0], to[1], { steps: 8 });
    await wait(60);
    if (mid) await mid();
    await page.mouse.up();
    await wait(450);
  };

  await page.setViewport({ width: 1560, height: 1000 });
  await page.goto('http://localhost:4244/');
  await page.waitForSelector('.hello');
  await click('Show me examples');
  await wait(500);
  await packed();
  await shot('home');

  // The wide cards at the top come off, which leaves plain columns for the rest of this.
  for (const id of ['own:weather', 'own:briefing']) {
    assert((await card(id)).w > 550);
    await menu(`[data-card="${id}"] > .card`, { x: 200, y: 8 });
    await click('Remove from Home', '.menu');
    assert(!(await card(id)));
  }
  await wait(450);
  await packed();

  // Drag a card to the top of another column. It stays there after a reload, and the click that ends a drag opens nothing.
  const other = (await card('page:inbox')).x ? 0 : 398;
  await show('[data-card="page:inbox"] h2');
  const grid = await box('.home-grid'), inbox = await box('[data-card="page:inbox"] h2');
  await drag([inbox.x + 8, inbox.y + 8], [grid.x + other + 30, Math.max(grid.y + 30, 120)], () => shot('drag-card'));
  assert.deepEqual([(await card('page:inbox')).x > 300, (await card('page:inbox')).y], [other > 0, 0]);
  await packed();
  await page.reload();
  await page.waitForSelector('.slot');
  await wait(500);
  assert.equal((await card('page:inbox')).y, 0);

  // A tab from the sidebar becomes a card, and stays in the sidebar in its old place.
  const order = await texts('.sidebar .tab-name');
  for (const [sel, id] of [['.tab[data-out="page:subscriptions"]', 'page:subscriptions'], ['.pin[data-out="page:calendar"]', 'page:calendar'], ['.group-head[data-out="group:money"]', 'group:money'], ['.tab[data-out="page:shopping"]', 'page:shopping']]) {
    await page.$eval(sel, e => e.scrollIntoView({ block: 'center' }));
    const b = await box(sel), g = await box('.home-grid');
    await drag([b.x + 30, b.y + b.height / 2], [g.x + 60, g.y + 40], id === 'group:money' ? () => shot('drag-section') : undefined);
    const c = await card(id);
    assert(c && c.h > 60 && c.x === 0 && c.y === 0, `${id} landed at ${JSON.stringify(c)}`);
  }
  assert.deepEqual(await texts('.sidebar .tab-name'), order);
  assert.equal(await page.evaluate(() => location.hash.slice(1) || 'home'), 'home');
  await packed();
  await shot('added');

  // Every card at once: bigger ones fit fewer to a row.
  const wide = async () => (await card('today')).w;
  const text = () => page.$eval('[data-card="today"] .line span', e => Math.round(e.getBoundingClientRect().height));
  const before2 = [await wide(), await text()];
  await click('Add cards');
  await click('Large', 'dialog');
  await click('Done', 'dialog');
  await wait(450);
  const big = [await wide(), await text()];
  assert(big[0] > before2[0] + 50 && big[1] > before2[1], `large cards are bigger: ${before2} then ${big}`);
  await packed();
  await shot('large');
  await menu('[data-card="group:money"] h2');
  await click('Size of all cards', '.menu');
  await click('Small', '.menu');
  await wait(450);
  await packed();
  await shot('small');
  await menu('[data-card="group:money"] h2');
  await click('Size of all cards', '.menu');
  await click('Medium', '.menu');
  await wait(450);

  // Width, moving from the menu, removing and undoing.
  assert((await menu('[data-card="group:money"] h2')).includes('Width'));
  await click('Width', '.menu');
  await click('Two columns', '.menu');
  await wait(450);
  assert((await card('group:money')).w > 550);
  await packed();
  await shot('wide');
  await menu('[data-card="page:subscriptions"] h2');
  await click('Remove from Home', '.menu');
  assert(!(await card('page:subscriptions')));
  await click('Undo');
  await wait(450);
  assert(await card('page:subscriptions'));
  await menu('[data-card="page:inbox"] h2');
  await click('Move', '.menu');
  await shot('menu-move');
  await click('Right', '.menu').catch(() => click('Left', '.menu'));
  await wait(450);
  await packed();

  // Pictures: another photo, an own one, none, and back.
  const pic = () => page.$eval('[data-card="page:calendar"]', e => e.style.getPropertyValue('--photo'));
  const was = await pic();
  await menu('[data-card="page:calendar"] h2');
  await shot('menu-card');
  await click('Change picture', '.menu');
  await shot('pictures');
  await click('Photo: forest');
  assert.notEqual(await pic(), was);
  await menu('[data-card="page:calendar"] h2');
  await click('Change picture', '.menu');
  await (await page.$('input[aria-label="My own picture"]')).uploadFile('src/art/photo/road.webp');
  await page.waitForFunction(() => document.querySelector('[data-card="page:calendar"]').style.getPropertyValue('--photo').includes('blob:'));
  await menu('[data-card="page:calendar"] h2');
  await click('Remove picture', '.menu');
  assert.equal(await pic(), 'none');
  await menu('[data-card="page:calendar"] h2');
  await click('Put the first picture back', '.menu');
  assert.equal(await pic(), was);

  // Arranging by buttons and keys, and the list of cards.
  await click('Arrange');
  await shot('arrange');
  await page.focus('[data-card="today"] [data-grip]');
  const y = (await card('today')).y;
  await page.keyboard.down('Alt');
  await page.keyboard.press(y ? 'ArrowUp' : 'ArrowDown');
  await page.keyboard.up('Alt');
  await wait(450);
  assert.notEqual((await card('today')).y, y);
  await click('Remove Today from Home');
  assert(!(await card('today')));
  await click('Done');
  await click('Add cards');
  await shot('add-cards');
  await click('Today', 'dialog');
  await click('Done', 'dialog');
  await wait(450);
  assert(await card('today'));
  await packed();

  // Menus away from home: a page heading, an empty space, the sidebar, a day, and the browser's own one while typing.
  await page.click('.sidebar [data-sort-id=calendar] .tab-go');
  await wait(150);
  assert((await menu('.page-head h1')).includes('Change picture'));
  await click('Remove picture', '.menu');
  assert.equal(await page.$eval('.page-head .photo', e => e.style.getPropertyValue('--photo')), 'none');
  assert((await menu('.cell .cell-day')).includes('New event'));
  await shot('menu-day');
  await page.keyboard.press('Escape');
  await wait(80);
  assert.equal(await page.$('.menu'), null);
  assert((await menu('.sidebar .side-foot', { x: 2, y: 2 })).length > 1);
  await page.keyboard.press('Escape');
  assert.deepEqual(await menu('.day-add input'), []);
  await page.click('.sidebar [data-sort-id=todo] .tab-go');
  await wait(150);
  assert((await menu('.page-head h1')).some(t => t.includes('task')));
  await shot('menu-page');
  await page.keyboard.press('Escape');

  // Phone: one column, cards moved by their grip, and menus that open over the list of pages.
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await page.evaluate(() => { location.hash = 'home'; });
  await page.reload();
  await page.waitForSelector('.slot');
  await wait(500);
  assert(await page.evaluate(() => document.querySelector('main').scrollWidth <= innerWidth), 'home is too wide for a phone');
  await packed();
  await shot('phone');
  await click('Arrange');
  const top = (await cards()).sort((a, b) => a.y - b.y);
  await page.$eval(`[data-card="${top[1].id}"]`, e => e.scrollIntoView({ block: 'center' }));
  const g2 = await box(`[data-card="${top[1].id}"] [data-grip]`);
  await shot('phone-arrange');
  const touch = await page.touchscreen.touchStart(g2.x + 15, g2.y + 15);
  for (let i = 1; i <= 10; i++) { await touch.move(g2.x + 15, g2.y + 15 - i * (top[0].h * 0.8 + 18) / 10); await wait(16); }
  await touch.end();
  await wait(450);
  assert.equal((await cards()).sort((a, b) => a.y - b.y)[0].id, top[1].id, 'a finger on the grip moves a card up');
  await packed();
  await click('Done');
  await click('More');
  await page.$eval('dialog .app-tile[aria-current], dialog .app-tile', e => e.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 50, clientY: 300 })));
  await wait(100);
  assert(await page.evaluate(() => { const r = document.querySelector('.menu button').getBoundingClientRect(); return !!document.elementFromPoint(r.left + 20, r.top + 10)?.closest('.menu'); }), 'the menu is on top of the list of pages');
  await shot('phone-menu');
  assert.deepEqual(errors, []);
  console.log('ok');
} finally {
  await browser.close();
  await server.close();
}
