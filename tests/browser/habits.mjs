// Habits and keeping up, in Chrome on a pretend Wednesday evening, built without a server so that it opens with no sign-in. Run: node tests/browser/habits.mjs [folder for screenshots]
import { build, preview } from 'vite';
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import { oneBoard } from './one-board.mjs';

const shots = process.argv[2];
process.env.VITE_SUPABASE_URL = '';
const outDir = '/tmp/life-dashboard-habits-test';
await build({ logLevel: 'error', build: { outDir, emptyOutDir: false } });
const server = await preview({ build: { outDir }, preview: { port: 4251, strictPort: true }, logLevel: 'error' });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
const wait = ms => new Promise(r => setTimeout(r, ms));
try {
  const page = await browser.newPage();
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  await page.evaluateOnNewDocument(() => {
    const Real = Date, shift = new Real(2027, 0, 6, 18).getTime() - Real.now();
    window.Date = class extends Real { constructor(...a) { super(...(a.length ? a : [Real.now() + shift])); } static now() { return Real.now() + shift; } };
  });
  const shot = async (n, full) => { if (!shots) return; await wait(500); const v = page.viewport(); if (full) { await page.setViewport({ ...v, height: await page.evaluate(() => document.querySelector('main').scrollHeight) }); await wait(300); } await page.screenshot({ path: `${shots}/${n}.png` }); if (full) await page.setViewport(v); };
  const click = async text => {
    const h = await page.evaluateHandle(t => [...document.querySelectorAll('button,summary')].filter(b => b.getClientRects().length).reverse().find(b => b.textContent.trim() === t || b.getAttribute('aria-label') === t), text);
    assert(h.asElement(), `no button "${text}"`);
    await h.asElement().click();
    await wait(150);
  };
  const texts = sel => page.$$eval(sel, l => l.map(e => e.textContent));
  const open = async id => { await page.evaluate(x => { location.hash = x; }, id); await wait(250); };
  const idea = async t => { await page.evaluate(x => [...document.querySelectorAll('.hab-ideas button')].find(b => b.querySelector('b').textContent === x).click(), t); await wait(150); };
  const cell = label => page.$eval(`.hab-row [aria-label^="${label}"]`, e => e.getAttribute('aria-label').split(': ')[1]);

  await page.setViewport({ width: 1360, height: 900, deviceScaleFactor: shots ? 2 : 1 });
  await page.goto('http://localhost:4251/');
  await page.waitForSelector('.hello, .app'); await oneBoard(page);
  await page.waitForSelector('.hello');
  await open('habits');
  assert((await texts('.empty')).some(t => t.includes('No habits yet')));
  await click('Keeping up');
  assert((await texts('.empty')).some(t => t.includes('Nothing to measure yet')));
  await open('fitness');
  await page.evaluate(() => [...document.querySelectorAll('button')].find(b => /example/i.test(b.textContent)).click());
  await wait(500);
  await open('habits');
  for (const t of ['Go for a run', 'Reach my steps', 'Read ten pages', 'Drink enough water']) await idea(t);
  assert((await page.$$('.hab-row .hab-cell.is-done')).length > 0, 'runs and steps already recorded tick their habits');

  // By hand, and undone again.
  await page.click('.hab-row [aria-label^="Read ten pages, Wednesday 6 January"]');
  await wait(100);
  assert.equal(await cell('Read ten pages, Wednesday 6 January'), 'done');

  // A new one that follows the diary.
  await click('Habit');
  await page.type('.dialog input[placeholder="Read before bed"]', 'Keep a diary');
  await click('Times a week');
  await page.select('.dialog form select', 'note');
  assert((await texts('.dialog')).some(t => t.includes('when you write in the diary')));
  await shot('editor');
  await click('Save');
  assert.equal(await cell('Keep a diary, Wednesday 6 January'), 'not done yet');
  await page.evaluate(() => new Promise((ok, no) => {
    const o = indexedDB.open('life-dashboard'); o.onerror = no;
    o.onsuccess = () => { const db = o.result, tx = db.transaction([...db.objectStoreNames], 'readwrite'), s = tx.objectStore('records'), n = Date.now();
      s.put({ id: 'd1', kind: 'note', data: { type: 'diary', day: '2027-01-06', title: 'A day', parts: { story: 'Something' } }, createdAt: n, updatedAt: n, deletedAt: null, dirty: 1 }); tx.oncomplete = ok; tx.onerror = no; };
  }));
  await page.reload();
  await page.waitForSelector('.hab-row');
  assert.equal(await cell('Keep a diary, Wednesday 6 January'), 'done', 'writing in the diary ticks it');

  // Skipping from the menu.
  await page.click('.hab-row [aria-label^="Drink enough water, Wednesday 6 January"]', { button: 'right' });
  await click('Skip this day');
  assert.equal(await cell('Drink enough water, Wednesday 6 January'), 'skipped');
  assert(await page.$$eval('.hab-week', l => l.every(w => new Set([...w.children].map(c => Math.round(c.getBoundingClientRect().top))).size === 1)), 'the seven days stay in one row');
  await shot('habits', true);

  await page.click('.hab-row .hab-name');
  await wait(150);
  assert.equal((await texts('.hab-figures .figure')).length, 3);
  await shot('habit');
  await click('Done');

  await click('Keeping up');
  const names = await texts('.keep-item h2');
  for (const n of ['Habits', 'Diary and daily notes', 'Workouts', 'Steps', 'Sleep']) assert(names.includes(n), `${n} is measured`);
  await click('More for Diary and daily notes');
  await click('Change the aim');
  await page.$eval('.dialog input', e => { e.value = ''; });
  await page.type('.dialog input', '5');
  await click('Save');
  assert((await texts('.keep-item')).some(t => t.includes('5 days a week')));
  await shot('keeping', true);
  await click('More for Steps');
  await click('Leave this out');
  assert(!(await texts('.keep-item h2')).includes('Steps'));
  await page.evaluate(() => [...document.querySelectorAll('.chip.new')].find(b => b.textContent === 'Steps').click());
  await wait(100);
  assert((await texts('.keep-item h2')).includes('Steps'));

  await open('home');
  assert((await texts('.slot h2')).includes('Habits') && (await texts('.slot h2')).includes('Keeping up'), 'both cards are on Home');
  await page.click('.slot [aria-label="Done: Read ten pages"]');
  await wait(100);
  await shot('home', true);
  await open('habits');
  assert.equal(await cell('Read ten pages, Wednesday 6 January'), 'not done yet', 'Home and the page share one tick');

  // Put away and brought back.
  await click('More for Drink enough water');
  await click('Archive');
  await page.click('.done-list summary');
  await page.$eval('[aria-label="Bring back Drink enough water"]', e => e.click()); // the message about archiving may lie over it
  await wait(150);
  assert((await texts('.hab-row b')).includes('Drink enough water'));

  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await page.reload();
  await page.waitForSelector('.hab-row');
  const fits = () => page.evaluate(() => document.querySelector('main').scrollWidth <= innerWidth);
  assert(await fits(), 'too wide for a phone');
  await shot('habits-phone', true);
  await click('Keeping up');
  assert(await fits(), 'too wide for a phone');
  await shot('keeping-phone', true);
  assert.deepEqual(errors, []);
  console.log('ok');
} finally {
  await browser.close();
  await server.close();
}
