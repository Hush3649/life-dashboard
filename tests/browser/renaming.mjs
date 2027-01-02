// Renaming, editing and deleting things that once could only be added. Run: node tests/browser/renaming.mjs [folder for screenshots]
import { build, preview } from 'vite';
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';

const shots = process.argv[2];
process.env.VITE_SUPABASE_URL = '';
const outDir = '/tmp/life-dashboard-renaming-test';
await build({ logLevel: 'error', build: { outDir, emptyOutDir: false } });
const server = await preview({ build: { outDir }, preview: { port: 4252, strictPort: true }, logLevel: 'error' });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
const wait = ms => new Promise(r => setTimeout(r, ms));
const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
try {
  const page = await browser.newPage();
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
  const shot = async n => { if (shots) { await wait(350); await page.screenshot({ path: `${shots}/${n}.png` }); } };
  const find = text => page.evaluateHandle(t => { const root = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document; return [...root.querySelectorAll('button,summary,input[type=checkbox],label')].filter(b => b.getClientRects().length).reverse().find(b => b.textContent.trim() === t || b.getAttribute('aria-label') === t); }, text);
  const click = async text => { const h = await find(text); assert(h.asElement(), `no button "${text}"`); await h.asElement().click(); await wait(90); };
  const press = async sel => { await page.$eval(sel, e => e.click()); await wait(120); };
  const texts = sel => page.$$eval(sel, l => l.map(e => e.textContent));
  const has = async (sel, t) => (await texts(sel)).some(x => x.includes(t));
  const go = async id => { await page.evaluate(x => { location.hash = x; }, id); await wait(200); };
  const fill = async (label, value) => {
    await page.evaluate((l, v) => {
      const root = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document;
      const el = [...root.querySelectorAll('.field')].find(f => f.querySelector('span').textContent.startsWith(l))?.querySelector('input,select,textarea') ?? root.querySelector(`[aria-label^="${l}"]`);
      if (!el) throw new Error(`no field ${l}`);
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, v);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }, label, value);
    await wait(40);
  };
  const submit = async () => { await page.evaluate(() => [...document.querySelectorAll('dialog[open]')].at(-1).querySelector('form').requestSubmit()); await wait(100); };
  /** Opens the menu of whatever matches, the way a right click or a held finger does. */
  const menuOn = async (sel, text = '') => {
    await page.evaluate((s, t) => {
      const el = [...document.querySelectorAll(s)].find(e => e.textContent.includes(t));
      if (!el) throw new Error(`nothing matches ${s} ${t}`);
      el.scrollIntoView({ block: 'center' });
      const b = el.getBoundingClientRect();
      el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: b.left + 8, clientY: b.top + 8 }));
    }, sel, text);
    await wait(90);
  };
  const rename = async (to, item = 'Rename') => { await click(item); await fill('Name', to); await click('Save'); };

  await page.setViewport({ width: 1360, height: 1000 });
  await page.goto('http://localhost:4252/#home');
  await page.waitForSelector('.sidebar');

  // Pages and sections.
  await menuOn('.pin', 'Shopping list');
  await rename('Groceries');
  assert(await has('.pin', 'Groceries') && !await has('.pin', 'Shopping list'), 'the sidebar shows the new name');
  await go('shopping');
  assert.equal((await texts('h1'))[0], 'Groceries');
  assert.equal(await page.title(), 'Groceries · Life');
  await menuOn('.group-head', 'Notes');
  await shot('menu');
  await rename('My brain');
  assert(await has('.group-head', 'My brain'));
  await menuOn('h1', 'Groceries');
  await click('Rename');
  await shot('rename');
  await click('Back to Shopping list');
  assert.equal((await texts('h1'))[0], 'Shopping list');

  // A card on Home.
  await go('inbox');
  await fill('Quick note', 'Ring the vet');
  await click('Save note');
  await go('home');
  await page.click('[data-tab=more]'); await wait(200);
  await menuOn('[data-card="page:inbox"] .card');
  await rename('Post');
  assert(await has('[data-card="page:inbox"] h2', 'Post'));
  assert(await has('.tab, .pin', 'Inbox'), 'only the card changed');

  // A quick note opens from the inbox, to be edited.
  await go('inbox');
  await menuOn('.mail', 'Ring the vet');
  await click('Edit');
  await wait(200);
  assert(await page.evaluate(() => [...document.querySelectorAll('dialog[open] textarea, dialog[open] input')].some(e => e.value === 'Ring the vet')), 'the note can be edited');
  await click('Close');

  // Money.
  await go('finance');
  await click('Show me examples');
  await wait(300);
  await press('#fin-expenses');
  await click('Categories');
  await shot('categories');
  await click('Edit Groceries');
  await fill('Name', 'Food shop');
  await click('Save');
  await click('Done');
  assert(await has('.cat-bars', 'Food shop'));
  const shop = await page.$eval('.tx button span', e => e.firstChild.textContent);
  await press('.tx button');
  await shot('payment');
  await fill('Name', 'My usual place');
  await click('Save');
  assert(await has('.tx', 'My usual place') && !(await texts('.tx span')).some(x => x.startsWith(shop)), 'every payment to that shop changed');
  await press('#fin-savings');
  const saved = () => page.$eval('.goal .goal-sum b', e => e.textContent);
  const before = await saved();
  await click('History');
  assert.equal((await page.$$('dialog[open] .line')).length, 4);
  await press('dialog[open] .line button');
  await fill('Amount', '100.00');
  await click('Save');
  await shot('history');
  await press('dialog[open] .row-tools .icon-btn');
  await click('Delete');
  assert.equal((await page.$$('dialog[open] .line')).length, 3);
  await click('Close');
  assert.notEqual(await saved(), before);
  await press('#fin-plan');
  await click('A 5% pay rise');
  await click('Keep this what if');
  await fill('Name', 'Rise');
  await click('Save');
  await click('More for Rise');
  await rename('Pay rise');
  assert(await has('.line', 'Pay rise'));

  // Lists, slips and things done.
  await go('lists');
  await click('New list');
  await fill('Name', 'Films');
  await submit();
  await menuOn('.list-index li', 'Films');
  await click('Name and style');
  await fill('Name', 'Films to see');
  await submit();
  assert(await has('.list-index', 'Films to see'));
  await go('not-todo');
  await click('Something to stop');
  await fill('I want to stop', 'Late snacks');
  await fill('Clean since', day(-30));
  await click('Save');
  await click('More for Late snacks');
  await click('I slipped on another day');
  await fill('Day', day(-5));
  await click('Save');
  assert.equal((await texts('.habit-count b'))[0], '5');
  await click('More for Late snacks');
  await click('Change my slips');
  await fill('Slipped on', day(-9));
  await shot('slips');
  await click('Done');
  assert.equal((await texts('.habit-count b'))[0], '9');
  await go('maintenance');
  await press('.page-head .btn.primary');
  await fill('What needs doing?', 'Change the filter');
  await submit();
  await click('Change the filter');
  await fill('Note', 'Wrong day');
  await click('Log it');
  await press('dialog[open] .mt-logs [aria-label^="Edit"]');
  await fill('Note', 'Blue one');
  await fill('Done on', day(-3));
  await click('Save');
  assert(await has('dialog[open] .mt-logs', 'Blue one'));
  await click('Close');

  // The pretend house.
  await go('house');
  await click('Try an example house');
  await wait(300);
  const room = (await texts('.hs-room h2'))[0], thing = (await texts('.hs-dev b'))[0];
  await click(`More for ${room}`);
  await rename('Snug', 'Rename room');
  const rooms = await texts('.hs-room h2');
  assert(rooms.includes('Snug') && !rooms.includes(room));
  await menuOn('.hs-dev', thing);
  await rename('Big light');
  await menuOn('.hs-dev', 'Big light');
  await click('Open');
  await shot('device');
  await click('Close');
  await shot('house');

  // On a phone.
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await wait(300);
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing hangs off the side');
  await shot('phone-house');
  await click('All pages');
  await menuOn('.app-tile', 'Bookmarks');
  await shot('phone-menu');
  await rename('Saved links');
  assert(await has('.app-tile', 'Saved links'));
  await click('Close');
  await go('finance');
  await press('#fin-savings');
  await shot('phone-savings');
  await click('History');
  await shot('phone-history');
  assert(await page.evaluate(() => [...document.querySelectorAll('dialog[open] .dialog-body *')].every(e => e.getBoundingClientRect().right <= innerWidth + 1)), 'the history fits a phone');
  assert.deepEqual(errors, []);
  console.log('Renaming works');
} finally {
  await browser.close();
  await server.close();
}
process.exit(0);
