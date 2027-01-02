// Notes, lists and bookmarks in Chrome. Run: node tests/browser/mind.mjs [folder for screenshots]
import { build, preview } from 'vite';
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import { oneBoard } from './one-board.mjs';
import { writeFileSync } from 'node:fs';

const shots = process.argv[2];
process.env.VITE_SUPABASE_URL = '';
const outDir = '/tmp/life-dashboard-mind-test';
await build({ logLevel: 'error', build: { outDir, emptyOutDir: false } });
const server = await preview({ build: { outDir }, preview: { port: 4229, strictPort: true }, logLevel: 'error' });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
const wait = ms => new Promise(r => setTimeout(r, ms));
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(6000);
  // Players are stood in for, so the test needs no connection. The app's own security policy still applies.
  await page.setRequestInterception(true);
  const players = [];
  page.on('request', r => {
    if (new URL(r.url()).hostname === 'localhost' || !/^https?:/.test(r.url())) return r.continue();
    players.push(r.url());
    return r.respond({ contentType: 'text/html', body: '<body style="background:#333">' });
  });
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
  const tab = async id => { await page.evaluate(x => { location.hash = x; }, id); await wait(120); };
  const paste = (sel, text) => page.$eval(sel, (el, t) => { const d = new DataTransfer(); d.setData('text', t); el.focus(); el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }, text);

  await page.setViewport({ width: 1360, height: 900 });
  await page.goto('http://localhost:4229/');
  await page.waitForSelector('.hello, .app'); await oneBoard(page);
  await page.waitForSelector('.hello');

  // A daily note saves as it is written, and keeps the last words when the page is left at once.
  await tab('notes');
  await page.type('[aria-label="Add a task for today"]', 'Long run');
  await page.keyboard.press('Enter');
  await page.type('textarea[aria-label=Notes]', 'Cold and bright. Ran along the river.');
  await click('4 out of 5');
  await paste('[aria-label="Song of the day"]', 'https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT?si=1');
  await page.type('[aria-label="One good thing"]', 'The view');
  await tab('home');
  await tab('notes');
  assert.equal(await page.$eval('[aria-label="One good thing"]', e => e.value), 'The view');
  assert.equal(await page.$eval('textarea[aria-label=Notes]', e => e.value), 'Cold and bright. Ran along the river.');
  await wait(200);
  assert(players.some(u => u === 'https://open.spotify.com/embed/track/4cOdK2wGLETKBW3PvgPWqT'), 'the player loads');
  await shot('notes-daily');

  // Format: remove one section, add another.
  await click('Change format');
  await click('Remove One good thing');
  await page.select('[aria-label="Kind of section"]', 'number');
  await click('Add section');
  await page.type('.format li:last-child input', 'Cups of tea');
  await shot('notes-format');
  await click('Save format');
  assert((await texts('.note-part h3')).some(t => t === 'Cups of tea'));
  assert((await texts('.note-part h3')).some(t => t.startsWith('One good thing (no longer')), 'what was written stays');
  await click('Day before');
  assert(!(await texts('.note-part h3')).some(t => t.startsWith('One good thing')));
  await click('Day after');

  // Delete straight after typing: the late save must not bring it back.
  await page.type('textarea[aria-label=Notes]', ' More.');
  await click('More for this note');
  await click('Delete');
  await wait(700);
  assert.equal(await page.$eval('textarea[aria-label=Notes]', e => e.value), '');
  await click('Undo');
  assert.match(await page.$eval('textarea[aria-label=Notes]', e => e.value), /^Cold and bright/);

  await click('Diary');
  await click('Write an entry');
  await page.type('[aria-label=Title]', 'New year');
  await page.type('textarea[aria-label="What happened"]', 'Fireworks from the hill, then home.');
  await paste('[aria-label="Song of the day"]', 'https://youtu.be/dQw4w9WgXcQ');
  await shot('notes-diary');
  await click('All entries');
  assert.equal((await texts('.note-row b'))[0], 'New year');

  await click('Quick');
  await page.type('[aria-label="New quick note"]', 'Ask about the allotment');
  await click('Save note');
  await page.type('[aria-label="New quick note"]', 'Gift idea: a proper tin opener');
  await click('Save note');
  await shot('notes-quick');
  await tab('inbox');
  assert.equal((await texts('.mail')).filter(t => t.includes('allotment')).length, 1, 'quick notes reach the inbox');
  await click('Clear all');
  await page.click('dialog .btn.danger');
  await wait(100);
  assert.equal((await texts('.mail')).length, 0);
  await tab('notes');
  await click('Quick');
  assert.equal((await texts('.stickies li')).length, 2, 'clearing the inbox keeps the notes');
  await click('Songs');
  assert.equal((await texts('.song-row')).length, 2);

  // Lists.
  await tab('lists');
  await click('New list');
  await page.type('dialog input', 'Packing');
  await page.type('dialog textarea', 'Passport\nCharger\nRunning shoes\nBook');
  await click('Make list');
  assert.deepEqual(await texts('.todo-text'), ['Passport', 'Charger', 'Running shoes', 'Book']);
  await paste('[aria-label="New item"]', '- Socks\n- Rain jacket');
  await wait(80);
  await page.click('[aria-label="Done: Charger"]');
  const grips = await page.$$('.list-detail .grip');
  const a = await grips[0].boundingBox(), b = await grips[2].boundingBox();
  await page.mouse.move(a.x + 5, a.y + 10);
  await page.mouse.down();
  await page.mouse.move(a.x + 5, a.y + 40, { steps: 4 });
  await page.mouse.move(b.x + 5, b.y + b.height, { steps: 6 });
  await page.mouse.up();
  await wait(100);
  assert.deepEqual(await texts('.todo-text'), ['Running shoes', 'Book', 'Passport', 'Socks', 'Rain jacket', 'Charger']);
  await click('Show on the home page');
  await shot('lists');

  // Bookmarks.
  await tab('bookmarks');
  const add = async t => { await page.type('.add-bar input', t); await page.keyboard.press('Enter'); await wait(80); };
  await add('developer.mozilla.org/en-US/docs/Web');
  await add('milk');
  assert.equal((await texts('.mark-row')).length, 1);
  await page.$eval('.add-bar input', e => { e.value = ''; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await add('https://developer.mozilla.org/en-US/docs/Web/');
  assert((await texts('.toast')).some(t => t.startsWith('Already saved')));
  const file = '/tmp/mind-bookmarks.html';
  writeFileSync(file, '<!DOCTYPE NETSCAPE-Bookmark-file-1><DL><p><DT><H3>Running</H3><DL><p><DT><A HREF="https://www.parkrun.org.uk/">parkrun</A><DT><A HREF="https://example.com/plan" TAGS="training,10k" TOREAD="1">A ten week plan for a faster 10k</A></DL><p><DT><A HREF="https://example.org/">Example</A></DL><p>');
  await (await page.$('input[type=file]')).uploadFile(file);
  await wait(200);
  assert.equal((await texts('.mark-row')).length, 4);
  await click('Running');
  assert.equal((await texts('.mark-row')).length, 2);
  await shot('bookmarks');
  await click('More for parkrun');
  await click('Edit');
  await page.select('dialog select', 'new');
  await page.type('dialog .row label:last-child input', 'Races');
  await click('training');
  await shot('bookmark-edit');
  await page.click('dialog .btn.primary');
  await wait(100);
  assert((await texts('.chip')).includes('Races'));
  await click('Read later 1');
  await click('Read later: A ten week plan for a faster 10k');
  assert.equal((await texts('.mark-row')).length, 0);

  // Search finds all of it and opens the right place.
  await page.keyboard.down('Control'); await page.keyboard.press('f'); await page.keyboard.up('Control');
  await wait(100);
  await page.type('.search-box input', 'rain jacket');
  await page.keyboard.press('Enter');
  await wait(150);
  assert.equal(await page.$eval('.list-detail h2', e => e.textContent), 'Packing');
  await tab('home');
  assert((await texts('.home-grid h2')).includes('Packing'));
  await shot('mind-home');

  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
  await tab('notes'); await shot('notes-dark');
  await tab('home');
  await page.reload();
  await page.waitForSelector('.home-grid');
  assert((await texts('.note-peek'))[0].includes('Cold and bright'), 'kept after a reload');

  // Phone.
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const fits = async n => { assert(await page.evaluate(() => document.querySelector('main').scrollWidth <= innerWidth), `${n} is too wide for a phone`); await shot(`phone-${n}`); };
  await tab('notes'); await fits('notes');
  await page.$eval('main', e => e.scrollTo(0, 1200)); await shot('phone-notes-low');
  await click('Diary'); await fits('diary');
  await click('Quick'); await fits('quick');
  await tab('bookmarks'); await fits('bookmarks');
  await tab('lists'); await fits('lists');
  await page.click('.list-index button'); await wait(100); await fits('list-open');
  await page.goBack(); await wait(150);
  assert(await page.$eval('.list-index', e => e.getClientRects().length > 0), 'back returns to all lists');
  assert.equal(await page.evaluate(() => location.hash), '#lists');
  assert.deepEqual(errors, []);
  console.log('ok');
} finally {
  await browser.close();
  await server.close();
}
