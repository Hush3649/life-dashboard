// Goals in the Money area showing in Finance, as one thing with the savings goal made for them. Run: node tests/browser/money-goals.mjs [folder for screenshots]
import { build, preview } from 'vite';
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';

const shots = process.argv[2];
process.env.VITE_SUPABASE_URL = '';
const outDir = '/tmp/life-dashboard-money-goals-test';
await build({ logLevel: 'error', build: { outDir, emptyOutDir: false } });
const server = await preview({ build: { outDir }, preview: { port: 4261, strictPort: true }, logLevel: 'error' });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
const wait = ms => new Promise(r => setTimeout(r, ms));
const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
try {
  const page = await browser.newPage();
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  const shot = async n => { if (shots) { await wait(350); await page.screenshot({ path: `${shots}/${n}.png` }); } };
  const click = async (text, within = '') => {
    const h = await page.evaluateHandle((t, w) => { const r = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document; return [...r.querySelectorAll(`${w} button`)].filter(b => b.getClientRects().length).reverse().find(b => b.textContent.trim() === t || b.getAttribute('aria-label') === t); }, text, within);
    assert(h.asElement(), `no button "${text}"`); await h.asElement().click(); await wait(100);
  };
  const texts = sel => page.$$eval(sel, l => l.map(e => e.textContent));
  const has = async (sel, t) => (await texts(sel)).some(x => x.includes(t));
  const go = async id => { await page.evaluate(x => { location.hash = x; }, id); await wait(200); };
  const fill = async (label, value) => {
    await page.evaluate((l, v) => {
      const r = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document;
      const el = [...r.querySelectorAll('.field')].find(f => f.querySelector('span').textContent.startsWith(l))?.querySelector('input,select,textarea') ?? r.querySelector(`[aria-label^="${l}"]`);
      if (!el) throw new Error(`no field ${l}`);
      const value = el.tagName === 'SELECT' ? [...el.options].find(o => o.textContent.trim() === v).value : v;
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, value);
      el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }));
    }, label, value); await wait(30);
  };
  const goal = async (title, area, target) => { await click('Goal'); await fill('Goal', title); if (area) await fill('Area of life', area); if (target) await fill('Target date', day(target)); await click('Save'); };

  await page.setViewport({ width: 1360, height: 950 });
  await page.goto('http://localhost:4261/#areas');
  await page.waitForSelector('.page-head');
  for (const a of ['Career', 'Health', 'Money', 'Home']) await click(a);
  await go('goals');
  for (const g of [['Get promoted', 'Career', 300], ['Run a 10k', 'Health', 80], ['Buy a house', 'Money', 900], ['Build a £1,500 safety cushion', 'Money'], ['Clear out the loft', 'Home'], ['See the northern lights']]) await goal(...g);
  assert.deepEqual(await texts('.goal-tabs [role=tab]'), ['All 6', 'Career 1', 'Health 1', 'Money 2', 'Home 1', 'No area 1']);
  await click('Money 2');
  assert.deepEqual(await texts('.goals .goal-title'), ['Buy a house', 'Build a £1,500 safety cushion']);

  // Both are in Finance before an amount is known, and setting one makes a single card.
  await go('finance'); await click('Save', '.fin-tabs');
  assert.deepEqual(await texts('.card.goal h2'), ['Buy a house', 'Build a £1,500 safety cushion']);
  await click('Set an amount', '.card.goal');
  assert.equal(await page.$eval('dialog[open] form', f => [...f.querySelectorAll('input')].some(i => /1,?500/.test(i.value))), true, 'the amount in its name is filled in');
  await fill('Saved so far', '600'); await click('Save');
  assert.deepEqual((await texts('.card.goal h2')).sort(), ['Build a £1,500 safety cushion', 'Buy a house'], 'never two cards for one goal');
  assert(await has('.card.goal', '40%'));
  await shot('money-save');
  await click('See its path', '.card.goal.card:first-child');
  await wait(200);
  assert(await has('.big-goal.open', '£600.00 of £1,500.00'), 'the goal fills from its savings');
  await go('finance'); await click('Overview', '.fin-tabs');
  if (await page.$('.empty')) { await click('Type my balance'); await fill('Name', 'Monzo'); await fill('Balance right now', '900'); await click('Save'); }
  assert(await has('.goals-here .goal-open', 'Buy a house') && await has('.goals-here .goal-open', '£600.00 of £1,500.00'), 'and both are on the overview');
  await shot('money-overview');
  await go('fitness'); await page.evaluate(() => [...document.querySelectorAll('[role=tab], .segmented button')].find(b => b.textContent.trim() === 'Goals').click()); await wait(150);
  assert(await has('.goals-here', 'Run a 10k'), 'Fitness shows the goals of its area');

  // Deleting the savings goal leaves the goal, asking for an amount again.
  await go('finance'); await click('Save', '.fin-tabs');
  await click('More for Build a £1,500 safety cushion'); await click('Delete');
  assert.equal((await texts('.card.goal h2')).length, 2);
  await click('Undo');
  assert(await has('.card.goal', '40%'));

  await go('goals'); await page.evaluate(() => document.querySelector('.goal-tabs button').click()); await wait(80);
  await page.evaluate(() => document.querySelector('.goal-board').scrollIntoView()); await shot('goals-all');
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await page.waitForSelector('.goal-tabs'); await wait(200);
  for (const p of ['goals', 'finance']) { await go(p); assert(await page.evaluate(() => document.querySelector('main').scrollWidth <= innerWidth), `${p} fits a phone`); }
  await go('goals'); await page.evaluate(() => document.querySelector('.goal-board').scrollIntoView()); await shot('goals-phone');
  assert.deepEqual(errors, []);
  console.log('ok');
} finally { await browser.close(); await server.close(); }
