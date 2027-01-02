// The weekly review in Chrome, on a pretend Sunday, built without a server so that it opens with no sign-in. Run: node tests/browser/review.mjs [folder for screenshots]
import { build, preview } from 'vite';
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import { oneBoard } from './one-board.mjs';

const shots = process.argv[2];
process.env.VITE_SUPABASE_URL = '';
const outDir = '/tmp/life-dashboard-review-test';
await build({ logLevel: 'error', build: { outDir, emptyOutDir: false } });
const server = await preview({ build: { outDir }, preview: { port: 4237, strictPort: true }, logLevel: 'error' });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
const wait = ms => new Promise(r => setTimeout(r, ms));
try {
  const page = await browser.newPage();
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  // The clock runs on from six in the evening of Sunday 3 January 2027.
  await page.evaluateOnNewDocument(() => {
    const Real = Date, shift = new Real(2027, 0, 3, 18).getTime() - Real.now();
    window.Date = class extends Real { constructor(...a) { super(...(a.length ? a : [Real.now() + shift])); } static now() { return Real.now() + shift; } };
  });
  const shot = async (n, fullPage) => { if (shots) { await wait(500); if (fullPage) { const h = await page.evaluate(() => document.querySelector('main').scrollHeight); const v = page.viewport(); await page.setViewport({ ...v, height: h }); await wait(300); await page.screenshot({ path: `${shots}/${n}.png` }); await page.setViewport(v); } else await page.screenshot({ path: `${shots}/${n}.png` }); } };
  const click = async text => {
    const h = await page.evaluateHandle(t => [...document.querySelectorAll('button,summary')].filter(b => b.getClientRects().length).reverse().find(b => b.textContent.trim() === t || b.getAttribute('aria-label') === t), text);
    assert(h.asElement(), `no button "${text}"`);
    await h.asElement().click();
    await wait(120);
  };
  const texts = sel => page.$$eval(sel, l => l.map(e => e.textContent));
  const open = async id => { await page.evaluate(x => { location.hash = x; }, id); await wait(200); };

  await page.setViewport({ width: 1360, height: 900, deviceScaleFactor: 1 });
  await page.goto('http://localhost:4237/');
  await page.waitForSelector('.hello, .app'); await oneBoard(page);
  await page.waitForSelector('.hello');
  await open('review');
  assert.equal((await texts('.rev-card')).length, 5, 'an empty week still shows every card');
  await shot('review-empty', true);
  await open('home');
  await click('Show me examples');
  for (const id of ['finance', 'fitness']) {
    await open(id);
    await page.evaluate(() => [...document.querySelectorAll('button')].find(b => /example|made-up/i.test(b.textContent)).click());
    await wait(400);
  }

  await open('inbox');
  assert((await texts('.mail')).some(t => t.includes('weekly review is ready')), 'the inbox says so on Sunday');
  await open('review');
  const figures = await texts('.rev-card .figure');
  assert.equal(figures.length, 3);
  assert.match(figures[1], /^£\d/);
  const ideas = (await texts('.rev-ideas button')).length;
  await page.click('.rev-ideas button');
  await wait(100);
  assert(await page.$eval('[aria-label="Priority 1"]', e => e.value.length > 0), 'picking one fills the first slot');
  assert((await texts('.rev-ideas button')).length <= ideas);
  await page.type('[aria-label="Priority 2"]', 'Ring mum and dad');
  await wait(700);
  await page.type('[aria-label="Priority 3"]', 'Two early nights');
  // Leaving at once must not lose what was typed.
  await open('todo');
  await open('review');
  assert.equal(await page.$eval('[aria-label="Priority 3"]', e => e.value), 'Two early nights');
  await shot('review', true);
  await click('Finish review');
  assert((await texts('.rev-end')).some(t => t.startsWith('Reviewed on 3 Jan')));
  await open('inbox');
  assert(!(await texts('.mail')).some(t => t.includes('weekly review')), 'the reminder goes once reviewed');

  // Looking at the week before, and back.
  await open('review');
  await click('Week before');
  assert((await texts('.rev-nav span'))[0].startsWith('21 to 27 Dec'));
  await click('Week after');

  // Phone.
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await page.reload();
  await page.waitForSelector('.rev-card');
  assert(await page.evaluate(() => document.querySelector('main').scrollWidth <= innerWidth), 'too wide for a phone');
  assert.equal(await page.$eval('[aria-label="Priority 2"]', e => e.value), 'Ring mum and dad', 'still there after a reload');
  await shot('review-phone', true);
  await open('home');
  assert(await page.$('.slot .rev-card'), 'a card on the home page');
  if (shots) { await page.$eval('.slot .rev-card', e => e.scrollIntoView({ block: 'center' })); await shot('review-home-card'); }
  assert.deepEqual(errors.filter(e => !/Failed to load resource: net::/.test(e)), []); // shop logos may be out of reach
  console.log('ok');
} finally {
  await browser.close();
  await server.close();
}
