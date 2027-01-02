// Quick capture in Chrome, typed and shared. Run: node tests/browser/capture.mjs [folder for screenshots]
import { build, preview } from 'vite';
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';

const shots = process.argv[2];
process.env.VITE_SUPABASE_URL = '';
const outDir = '/tmp/life-dashboard-capture-test';
await build({ logLevel: 'error', build: { outDir, emptyOutDir: false } });
const server = await preview({ build: { outDir }, preview: { port: 4237, strictPort: true }, logLevel: 'error' });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
const wait = ms => new Promise(r => setTimeout(r, ms));
const root = 'http://localhost:4237/';
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(6000);
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  const shot = async n => { if (shots) { await wait(300); await page.screenshot({ path: `${shots}/${n}.png` }); } };
  const click = async text => {
    const h = await page.evaluateHandle(t => [...document.querySelectorAll('button')].filter(b => b.getClientRects().length).reverse().find(b => b.textContent.trim() === t || b.getAttribute('aria-label') === t), text);
    assert(h.asElement(), `no button "${text}"`);
    await h.asElement().click();
    await wait(80);
  };
  const texts = sel => page.$$eval(sel, l => l.map(e => e.textContent));
  const chosen = () => page.$eval('.capture-places [aria-pressed=true]', e => e.textContent);
  const tab = async id => { await page.evaluate(x => { location.hash = x; }, id); await wait(150); };

  // Typed on a computer: the suggestion follows the words, Enter saves.
  await page.setViewport({ width: 1360, height: 860 });
  await page.goto(root);
  await page.waitForSelector('.hello');
  await page.keyboard.down('Alt'); await page.keyboard.press('KeyN'); await page.keyboard.up('Alt');
  // The box takes the cursor a moment after it opens, sooner than a person can type but not than this can.
  const ready = () => page.waitForFunction(() => document.activeElement?.matches('.capture textarea'));
  await ready();
  // Filing is there when it is wanted, and out of the way until then.
  assert(!(await page.$('.capture-places'))); await click('File it now'); await ready();
  assert(await page.$eval('.capture-places button:nth-child(3)', b => b.disabled), 'a bookmark needs a link');
  await page.keyboard.type('Ring the garage tomorrow');
  assert.equal(await chosen(), 'Task');
  assert(await page.$eval('.capture input[type=date]', e => e.value), 'the day is filled in');
  await shot('capture-desktop');
  await page.keyboard.press('Enter');
  await wait(100);
  assert(!(await page.$('.capture')));
  await click('Open');
  await wait(100);
  assert.deepEqual(await texts('.todo-text'), ['Ring the garage']);

  // A reminder and an event take their day and time from the words.
  await click('Quick capture'); await click('File it now'); await ready();
  await page.keyboard.type('Dentist at 3pm on Friday');
  assert.equal(await chosen(), 'Event');
  assert.equal(await page.$eval('.capture input[type=time]', e => e.value), '15:00');
  await shot('capture-event');
  await page.keyboard.press('Enter'); await wait(100);
  await click('Quick capture'); await click('File it now'); await ready();
  await page.keyboard.type('Remind me to ring mum tomorrow at 10am');
  assert.equal(await chosen(), 'Reminder');
  await page.keyboard.press('Enter'); await wait(100);
  await tab('todo'); await click('Everything');
  assert((await texts('.todo.other')).some(t => t.startsWith('ring mumTomorrow at 10:00')), 'the reminder is kept');

  await click('Quick capture'); await click('File it now'); await ready();
  await page.keyboard.type('Desk lamp £45');
  assert.equal(await chosen(), 'Wishlist');
  await click('Note');
  await page.keyboard.press('Escape');
  await wait(100);
  assert(!(await page.$('.capture')), 'escape closes it');
  await tab('inbox');
  assert.equal((await texts('.mail-title')).filter(t => t.includes('lamp')).length, 0, 'closing saves nothing');

  // Shared on a phone, with the service worker in charge as it is once installed.
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await page.goto(root);
  await page.evaluate(() => navigator.serviceWorker.ready);
  const manifest = await page.evaluate(async () => (await fetch('./manifest.webmanifest')).json());
  const { action, method, params } = manifest.share_target;
  assert.equal(method, 'GET');
  const sent = new URL(action, root);
  sent.search = new URLSearchParams({ [params.title]: 'How to sharpen a knife', [params.text]: 'https://example.com/knife?a=1&b=2' });
  await page.goto(sent.href);
  await page.waitForSelector('.capture');
  await page.reload();
  await page.waitForSelector('.capture');
  assert.equal(await page.$eval('.capture textarea', e => e.value), 'How to sharpen a knife\nhttps://example.com/knife?a=1&b=2', 'a reload keeps it');
  assert.equal(await chosen(), 'Bookmark');
  await shot('capture-phone-share');
  await click('Save');
  assert.equal(await page.evaluate(() => location.search), '', 'the address is clean again');
  await tab('bookmarks');
  assert((await page.$eval('main', e => e.textContent)).includes('How to sharpen a knife'));
  await page.reload();
  await page.waitForSelector('.page-head');
  assert(!(await page.$('.capture')), 'it does not come back');
  await shot('capture-phone-button');
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll');

  // The app icon's own menu.
  await page.goto(new URL(manifest.shortcuts[0].url, root).href);
  await page.waitForSelector('.capture');
  await click('File it now');
  await page.type('.capture textarea', 'The sea was flat calm');
  assert.equal(await chosen(), 'Note');
  await click('Save');
  await tab('inbox');
  assert((await texts('.mail-title')).includes('The sea was flat calm'));

  // Saved without filing: it waits in the pile, with a way to say what it is.
  await click('Quick capture'); await ready(); await page.keyboard.type('Try the new path by the river'); await click('Save');
  assert((await texts('.sort-pile p')).some(t => t.startsWith('Try the new path by the river')));
  assert(!(await texts('.mail-title')).some(t => t.includes('river')), 'it is not listed twice');
  assert.deepEqual(errors, []);
  console.log('Quick capture works');
} finally {
  await browser.close();
  await server.close();
}
