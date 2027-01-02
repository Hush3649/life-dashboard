// Renewals (MOT, insurance, passport) in Chrome. Built without a server, so there is no sign-in. Run: node tests/browser/renewals.mjs [folder for screenshots]
import { build, preview } from 'vite';
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import { oneBoard } from './one-board.mjs';

const shots = process.argv[2];
process.env.VITE_SUPABASE_URL = '';
const outDir = '/tmp/life-dashboard-renewals-test';
await build({ logLevel: 'error', build: { outDir, emptyOutDir: false } });
const server = await preview({ build: { outDir }, preview: { port: 4245, strictPort: true }, logLevel: 'error' });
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
  await page.goto('http://localhost:4245/');
  await page.waitForSelector('.hello, .app'); await oneBoard(page);
  await page.waitForSelector('.hello');

  await open('renewals');
  await shot('empty');
  const add = async (sort, on, more = {}) => {
    await click('New reminder');
    await fill('What is it?', sort);
    await fill('Runs out on', on);
    for (const [k, v] of Object.entries(more)) await fill(k, v);
    await click('Save');
  };
  await add('mot', day(20), { Name: 'MOT for the car' });
  await add('car-insurance', day(6), { 'Who with (optional)': 'Example Insurance', 'Policy or document number (optional)': 'EX-12345' });
  await add('passport', day(200));
  await add('certificate', day(-3), { Name: 'First aid certificate' });
  await click('Driving licence');
  await fill('Runs out on', day(1500));
  await shot('editor');
  await click('Save');
  const groups = () => texts('.rn-group h2');
  assert.deepEqual(await groups(), ['Run out', 'Time to sort', 'Coming up', 'All good']);
  await shot('page');

  // A scan can be kept with it and shown again.
  await click('More for MOT for the car');
  await click('Edit');
  const png = '/tmp/life-dashboard-renewals-scan.png';
  await page.screenshot({ path: png, clip: { x: 0, y: 0, width: 200, height: 120 } });
  await (await page.$('.rn-file input')).uploadFile(png);
  await click('Save');
  await wait(200);
  await click('Open the file for MOT for the car');
  await page.waitForSelector('.rn-scan-big');
  await click('Close');

  // It reaches the inbox, home page and calendar.
  await open('inbox');
  const mail = await texts('.mail-title');
  assert(mail.includes('Car insurance runs out in 6 days') && mail.includes('Passport runs out in 200 days') && !mail.some(m => m.includes('licence')), mail.join());
  await open('home');
  assert((await texts('.checkin h3')).some(x => x.includes('First aid certificate has run out')));
  await shot('home');
  await open('calendar');
  await click('Timeline');
  assert((await page.$eval('main', e => e.textContent)).includes('MOT for the car runs out'));

  // In hand is quiet; renewing moves it on, and can be undone.
  await open('renewals');
  await click('In hand: Passport');
  assert.deepEqual(await groups(), ['Run out', 'Time to sort', 'All good']);
  await click('Renewed: First aid certificate');
  await shot('renewed');
  await click('Save');
  assert.deepEqual(await groups(), ['Time to sort', 'All good']);
  await click('Undo');
  assert.deepEqual(await groups(), ['Run out', 'Time to sort', 'All good']);

  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await wait(100);
  assert(await page.evaluate(() => { const m = document.querySelector('main'); return m.scrollWidth <= m.clientWidth; }), 'too wide for a phone');
  await shot('phone');
  await page.click('.rn.now .rn-title');
  await wait(150);
  await shot('phone-editor');
  assert.deepEqual(errors, []);
  console.log('ok');
} finally {
  await browser.close();
  await server.close();
}
