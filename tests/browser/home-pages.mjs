// Countdowns, wishlist, maintenance, recipes and shopping in Chrome. Built without a server, so there is no sign-in. Run: node tests/browser/home-pages.mjs [folder for screenshots]
import { build, preview } from 'vite';
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import { oneBoard } from './one-board.mjs';

const shots = process.argv[2];
process.env.VITE_SUPABASE_URL = '';
const outDir = '/tmp/life-dashboard-home-pages-test';
await build({ logLevel: 'error', build: { outDir, emptyOutDir: false } });
const server = await preview({ build: { outDir }, preview: { port: 4224, strictPort: true }, logLevel: 'error' });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
const wait = ms => new Promise(r => setTimeout(r, ms));
const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
try {
  const page = await browser.newPage();
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  const shot = async n => { if (shots) { await wait(250); await page.screenshot({ path: `${shots}/${n}.png` }); } };
  const click = async text => {
    const h = await page.evaluateHandle(t => [...document.querySelectorAll('button,summary')].filter(b => b.getClientRects().length).reverse().find(b => b.textContent.trim() === t || b.getAttribute('aria-label') === t), text);
    assert(h.asElement(), `no button "${text}"`);
    await h.asElement().click();
    await wait(80);
  };
  const texts = sel => page.$$eval(sel, l => l.map(e => e.textContent));
  const open = async id => { await page.evaluate(x => { location.hash = x; }, id); await wait(120); };
  /** Sets a field by its label, the way typing does. */
  const fill = (label, v) => page.evaluate((l, val) => {
    const box = [...document.querySelectorAll('.field')].find(f => f.querySelector('span').textContent === l);
    const el = box.querySelector('input,select,textarea');
    el.value = val;
    el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  }, label, v).then(() => wait(20));

  await page.setViewport({ width: 1360, height: 860 });
  await page.goto('http://localhost:4224/');
  await page.waitForSelector('.hello, .app'); await oneBoard(page);
  await page.waitForSelector('.hello');

  await open('countdowns');
  const countdown = async (title, on, more = {}) => {
    await click('New countdown');
    await fill('Title', title);
    await fill('Date', on);
    for (const [k, v] of Object.entries(more)) await fill(k, v);
    await click('Save');
  };
  await countdown('Half marathon', day(40), { 'Time (optional)': '09:30', 'Progress bar starts': day(-50), Notes: 'Bib and gels in the blue bag' });
  await countdown('Weekend in Wales', day(6), { 'Progress bar starts': day(-20) });
  await countdown('Gig night', day(0));
  await countdown('Moved in', day(-2));
  assert.deepEqual(await texts('.cd-title'), ['Gig night', 'Weekend in Wales', 'Half marathon'], 'soonest first, past ones left out');
  const tick = () => page.$eval('.cd:nth-child(2) .cd-timer', e => e.textContent);
  const a = await tick();
  await wait(1100);
  assert.notEqual(await tick(), a, 'the timer is live');
  await shot('countdowns-grid');
  await click('List');
  await shot('countdowns-list');
  await click('History 1');
  assert((await texts('.cd-past b')).includes('Moved in'));
  await shot('countdowns-history');

  // Goals and plans follow the chosen view too, and the choice is kept.
  await click('Grid');
  await open('goals');
  await click('Goal');
  await fill('Goal', 'Run a 10k');
  await fill('Target date (optional)', day(70));
  await click('Save');
  await open('countdowns');
  assert.equal((await texts('.cd-goals .cd')).length, 1);
  await shot('countdowns-goals-grid');
  await click('List');
  await open('home');
  await open('countdowns');
  assert.equal((await texts('.cd-goals .cd')).length, 0);
  assert.equal((await texts('.cd-ends li')).length, 1);
  await click('Grid');

  await open('wishlist');
  const wish = async (name, price, priority) => {
    await click('New wish');
    await fill('What is it?', name);
    await fill('Price in £ (optional)', price);
    await fill('Priority', priority);
    await fill('Link (optional)', 'example.com/thing');
    await click('Save');
  };
  await wish('Running shoes', '£120', '1');
  await wish('Desk lamp', '34.50', '2');
  await wish('Film camera', '', '3');
  const wishNames = () => texts('.todos[data-sort-list] .todo-text');
  await click('Move Desk lamp up');
  assert.deepEqual(await wishNames(), ['Desk lamp', 'Running shoes', 'Film camera']);
  assert.deepEqual(await texts('.wish-totals dd'), ['£154.50', '£120', '£0']);
  await page.click('[aria-label="Bought: Desk lamp"]');
  await wait(60);
  assert.deepEqual(await texts('.wish-totals dd'), ['£120', '£120', '£34.50']);
  await click('Bought (1)');
  await shot('wishlist');
  await click('New wish');
  await fill('What is it?', 'Bad');
  await fill('Price in £ (optional)', 'lots');
  await click('Save');
  assert((await texts('.error')).length === 1, 'a price that is not a number is refused');
  await click('Cancel');

  await open('maintenance');
  await shot('maintenance-empty');
  const job = async (title, every, unit, due) => {
    await click('New job');
    await fill('What needs doing?', title);
    await fill('Every', every);
    await fill('Days, weeks, months or years', unit);
    await fill('Next due', due);
    await click('Save');
  };
  await job('Change the water filter', '3', 'month', day(-4));
  await job('Dentist check-up', '6', 'month', day(9));
  await job('Boiler service', '1', 'year', day(200));
  assert.deepEqual(await texts('.mt-group h2'), ['Overdue 1', 'Due soon 1', 'Later 1']);
  await shot('maintenance');
  await click('Done: Change the water filter');
  assert.deepEqual(await texts('.mt-group h2'), ['Due soon 1', 'Later 2']);
  await click('Undo');
  assert.deepEqual(await texts('.mt-group h2'), ['Overdue 1', 'Due soon 1', 'Later 1']);
  await click('Dentist check-up');
  await fill('Done on', day(-180));
  await click('Log it');
  await shot('maintenance-history');
  await click('Close');

  await open('recipes');
  await click('New recipe');
  await fill('Name', 'Weeknight dal');
  await fill('Serves (optional)', '2');
  await fill('Minutes (optional)', '35');
  await fill('Ingredients, one on each line', '200g red lentils\n1 onion\n2 cloves garlic\n1½ tsp cumin\n400ml coconut milk');
  await fill('Steps, one on each line', '1. Soften the onion and garlic\n2. Toast the cumin\n3. Add the lentils and coconut milk\n4. Simmer for 25 minutes');
  await shot('recipe-editor');
  await click('Save');
  await click('One more');
  await click('One more');
  assert.deepEqual(await texts('.rc-ings li'), ['400g red lentils', '2 onion', '4 cloves garlic', '3 tsp cumin', '800ml coconut milk']);
  await page.click('.rc-ings li:nth-child(2) input');
  await page.click('.rc-steps li:nth-child(1) button');
  await wait(60);
  await click('Add 4 to shopping list');
  await shot('recipe');
  await click('All recipes');
  await shot('recipes');
  await open('shopping');
  assert.equal((await texts('.shop')).length, 4);
  await page.type('.add-bar input', 'Bread');
  await page.keyboard.press('Enter');
  await wait(60);
  await page.click('.shop .tick');
  await wait(60);
  await shot('shopping');
  await click('Clear bought');
  assert.equal((await texts('.shop')).length, 4);
  await open('deleted');
  assert((await texts('.mail-title')).includes('400g red lentils'), 'cleared items can be restored');

  // Everything reaches the home page, calendar and search.
  await open('home');
  await wait(100);
  await shot('home');
  assert((await texts('.checkin h3')).some(t => t.includes('Change the water filter')));
  assert((await texts('.today-card .line')).some(t => t.includes('Gig night')));
  await open('calendar');
  assert((await texts('.pip')).some(t => t.includes('Gig night')));

  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  for (const p of ['countdowns', 'wishlist', 'maintenance', 'recipes', 'shopping', 'home']) {
    await open(p);
    if (p === 'recipes') { await shot('phone-recipes'); await page.click('.rc-card button'); await wait(100); }
    const wide = await page.evaluate(() => { const m = document.querySelector('main'); return m.scrollWidth > m.clientWidth; });
    assert(!wide, `${p} is too wide for a phone`);
    await shot(`phone-${p === 'recipes' ? 'recipe' : p}`);
  }
  await open('countdowns');
  await click('List');
  await shot('phone-countdowns-list');
  assert.deepEqual(errors, []);
  console.log('ok');
} finally {
  await browser.close();
  await server.close();
}
