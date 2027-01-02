// The everyday loop: the one box, sorting thoughts, Home in tabs, the short sidebar, and the first screen of a phone. Run: node tests/browser/everyday.mjs [folder for screenshots]
import { build, preview } from 'vite';
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';

const shots = process.argv[2];
process.env.VITE_SUPABASE_URL = '';
const outDir = '/tmp/life-dashboard-everyday-test';
await build({ logLevel: 'error', build: { outDir, emptyOutDir: false } });
const server = await preview({ build: { outDir }, preview: { port: 4297, strictPort: true }, logLevel: 'error' });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [], wait = ms => new Promise(r => setTimeout(r, ms));
try {
  const page = await browser.newPage();
  page.on('pageerror', e => errors.push(String(e)));
  const shot = async n => { if (shots) { await wait(450); await page.screenshot({ path: `${shots}/${n}.png` }); } };
  const click = async (text, within = '') => {
    const h = await page.evaluateHandle((t, w) => [...document.querySelectorAll(`${w} button`)].filter(b => b.getClientRects().length).reverse().find(b => b.textContent.trim() === t || b.getAttribute('aria-label') === t), text, within);
    assert(h.asElement(), `no button "${text}"`);
    await h.asElement().click(); await wait(150);
  };
  const texts = sel => page.$$eval(sel, l => l.map(e => e.textContent));
  const has = async (sel, t) => (await texts(sel)).some(x => x.includes(t));
  const open = async id => { await page.evaluate(x => { location.hash = x; }, id); await wait(300); };
  const think = async t => { await page.type('.think textarea', t); await page.keyboard.press('Enter'); await wait(150); };
  const tabs = () => texts('.home-tabs [role=tab]'), at = () => page.$eval('[role=tab][aria-selected=true]', e => e.textContent);
  const cards = () => page.$$eval('.home-grid > .slot', l => l.filter(e => e.offsetHeight > 20).map(e => e.dataset.card));

  await page.setViewport({ width: 1440, height: 820 });
  await page.goto('http://localhost:4297/');
  await page.waitForSelector('.hello');
  await click('Show me examples'); await wait(400);

  // Typed, saved, and nothing else asked.
  await think('Ring the garage about the noise'); await think('A weekend by the sea'); await think('Felt better after a walk');
  assert.equal(await page.$eval('.think textarea', e => e.value), '');
  assert(await has('.sort-card', 'Ring the garage about the noise'), 'the oldest comes first');
  await click('Task', '.sort-card');
  assert(await has('.sort-card', 'A weekend by the sea'), 'the next one moves up');
  await click('Plan', '.sort-card'); await click('Diary', '.sort-card');
  assert(!(await cards()).includes('own:sort'), 'no card when nothing waits');
  await click('Undo'); assert(await has('.sort-card', 'Felt better after a walk'));
  await open('notes'); await click('Quick notes', 'main').catch(() => click('Quick', 'main'));
  for (const t of ['Ring the garage about the noise', 'A weekend by the sea', 'Felt better after a walk']) assert(await has('.stickies li', t), `${t} is kept`);
  assert(await has('.sticky-made', 'Made into')); await shot('notes');
  await open('todo'); assert(await has('.todo', 'Ring the garage about the noise'));
  await open('goals'); assert(await has('main', 'A weekend by the sea'));
  await open('review'); assert(await has('.sort-card', 'Felt better after a walk')); await open('home');

  // Tabs: each card on one of them, moved from its menu, and nothing lost when a tab goes.
  assert.deepEqual(await tabs(), ['Today', 'Health', 'Money', 'Plans', 'More']);
  assert.equal(await at(), 'Today'); assert((await cards()).includes('own:next'));
  const every = async () => { const out = []; for (const t of await tabs()) { await click(t, '.home-tabs'); await wait(350); out.push(...await cards()); } await click('Today', '.home-tabs'); await wait(350); return out.sort(); };
  const all = await every(); assert.equal(new Set(all).size, all.length, 'no card is on two tabs');
  await page.click('[data-card=today] h2', { button: 'right' }); await wait(150); await click('Move to tab', '.menu'); await click('Money', '.menu'); await wait(300);
  assert(!(await cards()).includes('today')); await click('Money', '.home-tabs'); await wait(300); assert((await cards()).includes('today'));
  await click('Add a tab'); await page.keyboard.type('Weekend'); await click('Save', 'dialog'); assert.equal(await at(), 'Weekend');
  await click('Choose some'); await shot('choose'); await click('Notes', 'dialog').catch(async () => { await page.evaluate(() => [...document.querySelectorAll('dialog .choice')].find(b => b.textContent.startsWith('Notes') && !b.textContent.includes('section')).click()); await wait(150); });
  await click('Done', 'dialog'); await wait(300); assert.deepEqual(await cards(), ['page:notes']);
  await click('Customise Home'); await click('Remove Weekend', '.menu'); await wait(300);
  assert.deepEqual(await every(), all, 'its card went to the tab beside it');
  await page.reload(); await page.waitForSelector('.home-tabs'); await wait(400); assert.equal(await at(), 'Today');

  // A tab too long for the screen offers to move what does not fit.
  await page.setViewport({ width: 1440, height: 560 }); await click('Plans', '.home-tabs'); await wait(900);
  const low = await page.$eval('.home-below', e => e.textContent); assert.match(low, /not fit on this screen/); await page.$eval('.home-below', e => e.scrollIntoView()); await shot('too-long');
  await click('Leave it long'); await wait(600); assert.equal(await page.$eval('.home-below', e => e.textContent), '');
  await page.setViewport({ width: 1440, height: 820 }); await wait(300);

  // Six lines. One opens at a time, and the last pages used sit below.
  const heads = () => texts('.sidebar .group-head span');
  assert.deepEqual(await heads(), ['Today', 'Goals', 'Money', 'Health', 'House', 'Notes']);
  await click('House', '.sidebar'); assert(await has('.sidebar .tab-group.on .tab', 'Recipes'));
  await click('Money', '.sidebar'); assert(!(await has('.sidebar .tab-group.on .tab', 'Recipes')) && await has('.sidebar .tab-group.on .tab', 'Finance')); await shot('sidebar');
  assert(await has('.sidebar .near', 'Notes'));
  const names = async () => (await click('All pages', '.sidebar'), texts('.all-pages .app-tile'));
  const pages = (await names()).length; await click('Close', 'dialog');
  await click('Edit the sidebar'); await click('One long list', 'dialog'); await click('Close', 'dialog');
  assert.equal((await page.$$('.sidebar .tab, .sidebar .pin, .side-foot .tab-go')).length, pages, 'every page is in either one');

  // On the street he stands on the pavement: his feet are at its top edge, give or take two pixels of the picture.
  await page.click('.banner', { button: 'right', offset: { x: 5, y: 120 } }); await wait(150); await click('Street', '.menu'); await wait(600);
  const feet = await page.evaluate(() => { const b = document.querySelector('.banner-scene').getBoundingClientRect(), c = document.querySelector('.creature'), s = parseFloat(getComputedStyle(c).getPropertyValue('--s')), z = b.height / 184; return (c.getBoundingClientRect().bottom - 4 * s - b.top) / z; });
  assert(feet >= 139 && feet <= 145, `feet at ${feet}`); await shot('street');

  // A phone: the box, the next three, and the shopping list without scrolling. A finger drawn sideways changes the tab.
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }); await open('shopping');
  await page.type('main .add-bar input', 'Milk'); await page.keyboard.press('Enter'); await wait(150);
  await page.evaluate(() => { location.hash = 'preferences'; }); await wait(200); await open('home'); await click('Remove the examples'); await page.reload(); await page.waitForSelector('.home-tabs'); await wait(500); await shot('phone');
  const end = await page.evaluate(() => document.querySelector('.bottom-bar').getBoundingClientRect().top);
  for (const s of ['.think', '[data-card="own:next"]', '[data-card="page:shopping"] .line']) assert(await page.$eval(s, e => e.getBoundingClientRect().bottom) <= end, `${s} is on the first screen`);
  assert.deepEqual(await texts('.bottom-bar button span'), ['Home', 'To do', 'Shopping list', 'Find', 'All pages']);
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const t = await page.touchscreen.touchStart(320, 420); for (let x = 300; x >= 120; x -= 30) await t.move(x, 424); await t.end(); await wait(400);
  assert.equal(await at(), 'Health');
  assert.deepEqual(errors, []);
  console.log('The everyday loop works');
} finally { await browser.close(); await server.close(); }
