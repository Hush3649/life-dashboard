// Books, films and music in Chrome, with the public databases stood in for. Run: node tests/browser/shelves.mjs [folder for screenshots]
import { build, preview } from 'vite';
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import { oneBoard } from './one-board.mjs';
import { writeFileSync } from 'node:fs';

const shots = process.argv[2];
process.env.VITE_SUPABASE_URL = '';
const outDir = '/tmp/life-dashboard-shelves-test';
await build({ logLevel: 'error', build: { outDir, emptyOutDir: false } });
const server = await preview({ build: { outDir }, preview: { port: 4241, strictPort: true }, logLevel: 'error' });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
const wait = ms => new Promise(r => setTimeout(r, ms));
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(6000);
  // The app's own security policy still applies to these.
  await page.setRequestInterception(true);
  const asked = [];
  const J = (r, j) => r.respond({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(j) });
  const COLOURS = ['#2f4858', '#7a4b3a', '#3d5a45', '#54406b', '#8a6d3b'];
  const books = [['Dune', 'Frank Herbert', 1965], ['Dune Messiah', 'Frank Herbert', 1969], ['The Left Hand of Darkness', 'Ursula K. Le Guin', 1969], ['Piranesi', 'Susanna Clarke', 2020]];
  let broken = false;
  page.on('request', r => {
    const u = new URL(r.url());
    if (u.hostname === 'localhost' || !/^https?:/.test(r.url())) return r.continue();
    asked.push(r.url());
    if (broken) return r.respond({ status: 503, headers: { 'access-control-allow-origin': '*' }, body: '' });
    const q = (u.searchParams.get('q') ?? u.searchParams.get('query') ?? u.searchParams.get('gsrsearch') ?? '').toLowerCase();
    if (u.hostname === 'openlibrary.org') return J(r, { docs: books.map(([title, by, y], i) => ({ key: `/works/OL${i}W`, title, author_name: [by], first_publish_year: y, cover_i: i + 1 })).filter(b => q.startsWith('isbn:') ? b.title === 'Piranesi' : `${b.title} ${b.author_name}`.toLowerCase().includes(q.split(' ')[0])) });
    if (u.hostname === 'musicbrainz.org') return J(r, { 'release-groups': [{ id: 'g1', title: 'Dummy', 'first-release-date': '1994', 'primary-type': 'Album', 'artist-credit': [{ name: 'Portishead' }] }, { id: 'missing', title: 'Third', 'first-release-date': '2008', 'primary-type': 'Album', 'artist-credit': [{ name: 'Portishead' }] }] });
    if (u.hostname === 'en.wikipedia.org') return J(r, { query: { pages: { 1: { pageid: 1, index: 1, title: 'Alien (film)', description: '1979 film by Ridley Scott', thumbnail: { source: 'https://upload.wikimedia.org/alien.jpg' } }, 2: { pageid: 2, index: 2, title: 'Aliens (film)', description: '1986 film by James Cameron', thumbnail: { source: 'https://upload.wikimedia.org/aliens.jpg' } } } } });
    if (r.url().includes('missing')) return r.respond({ status: 404, body: '' });
    const n = [...r.url()].reduce((a, c) => a + c.charCodeAt(0), 0) % 5;
    return r.respond({ contentType: 'image/svg+xml', body: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 300" width="200" height="300"><rect width="200" height="300" fill="${COLOURS[n]}"/><circle cx="100" cy="130" r="60" fill="#fff" opacity=".25"/></svg>` });
  });
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => m.type() === 'error' && !/status of (404|503)/.test(m.text()) && errors.push(m.text()));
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
  await page.goto('http://localhost:4241/');
  await page.waitForSelector('.hello');

  const pick = async name => { await page.evaluate(n => [...document.querySelectorAll('.segmented button, [role=radiogroup] button, [role=tab], .segmented label')].find(b => b.textContent.trim() === n).click(), name); await wait(120); };
  const search = async t => { await page.$eval('.shelf-find input', e => { e.value = ''; }); await page.type('.shelf-find input', t); await page.keyboard.press('Enter'); await page.waitForFunction(() => !/Looking/.test(document.querySelector('.shelf-find').textContent) && document.querySelector('.shelf-hits li')); await wait(150); };
  const gone = () => page.waitForFunction(() => !document.querySelector('dialog[open]'));
  const titles = () => texts(':is(.shelf-covers, .shelf-rows) .shelf-words b');

  await tab('lists');
  assert(await page.$('.list-split'), 'ordinary lists come first');
  await pick('Books');
  await shot('books-empty');

  // Several books in a row, with the format chosen once.
  await click('Add');
  await click('Paperback');
  await search('dune');
  await shot('books-add');
  await click('Add Dune, 1965');
  await click('Add Dune Messiah, 1969');
  await search('9781635575637');
  await click('Paperback'); await click('To read');
  await click('Add Piranesi, 2020');
  // The same book as a second format joins the first.
  await search('dune'); await click('To read'); await click('Hardback');
  await click('Add Dune, 1965');
  // Nothing found, or the database is down: it can still be added.
  broken = true;
  await page.$eval('.shelf-find input', e => { e.value = ''; }); await page.type('.shelf-find input', 'My own zine'); await page.keyboard.press('Enter');
  await page.waitForSelector('dialog .error');
  await click('Add "My own zine" without a cover');
  broken = false;
  await page.keyboard.press('Escape'); await gone();
  assert.deepEqual((await titles()).sort(), ['Dune', 'Dune Messiah', 'My own zine', 'Piranesi']);
  assert.deepEqual((await texts('.chips .chip')), ['All 4', 'Owned 3', 'To read 1', 'Reading 0', 'Read 0']);

  // Finish and rate one.
  const open = async t => { await page.evaluate(x => [...document.querySelectorAll('.shelf-open')].find(b => b.querySelector('b:not(.sleeve b)')?.textContent === x).click(), t); await page.waitForSelector('.shelf-edit', { visible: true }); };
  await open('Dune');
  assert.equal(await page.$$eval('.shelf-edit .chip[aria-pressed=true]', l => l.map(e => e.textContent).join()), 'Paperback,Hardback');
  await click('Read'); await click('5 out of 5'); await click('5 out of 5');
  await page.type('.shelf-edit textarea', 'Worth reading twice.');
  await shot('book-edit');
  await click('Save'); await gone();
  assert(await page.$('.shelf-covers [aria-label="4.5 out of 5"]'));
  assert.equal(await page.$eval('.shelf-year .figure', e => e.textContent), '1');

  // A pasted list, with one that is already here, then covers for what came without.
  await click('More for Books'); await click('Bring in a list or file');
  await page.type('dialog textarea', 'Dune by Frank Herbert\nThe Left Hand of Darkness by Ursula K. Le Guin');
  await click('Add 2'); await gone();
  assert.equal((await titles()).length, 5);
  await click('More for Books'); await click('Find missing covers (2)');
  await page.waitForFunction(() => /1 of 2 found/.test(document.body.textContent), { timeout: 15000 });
  await shot('books');

  // Menu: rename a shelf, mark, delete and undo.
  await page.click('.shelf-covers li:last-child .shelf-open', { button: 'right' }); await wait(100);
  await shot('books-menu');
  await click('Delete'); await wait(100);
  assert.equal((await titles()).length, 4);
  await click('Undo');
  assert.equal((await titles()).length, 5);

  await pick('Films and TV');
  await click('Add'); await click('To watch'); await search('alien');
  await click('Add Alien, 1979'); await click('Add Aliens, 1986');
  await page.keyboard.press('Escape'); await gone();
  await click('Pick for me');
  await wait(300); await shot('films');
  await click('Show as a list'); assert(await page.$('.shelf-rows')); await shot('films-rows');
  await click('More for Films and TV'); await click('Show on the home page');

  // A cover that does not exist leaves the title on a plain sleeve.
  await pick('Music');
  await click('Add'); await click('Vinyl'); await search('portishead');
  await click('Add Dummy, 1994'); await click('Add Third, 2008');
  await page.keyboard.press('Escape'); await gone(); await wait(200);
  assert.equal(await page.$$eval('.shelf-covers img', l => l.length), 1);
  await shot('music');

  await tab('home'); await oneBoard(page);
  await page.waitForSelector('.shelf-covers.mini');
  await page.$eval('.shelf-covers.mini', e => e.scrollIntoView({ block: 'center' })); await shot('home-card');
  await page.click('.mini .shelf-open'); await page.waitForSelector('.shelf-edit');
  await page.keyboard.press('Escape'); await gone();

  await tab('home'); await tab('lists');
  assert(await page.$('.shelf-rows'), 'the page opens where it was left');

  // Kept after a reload.
  await page.reload(); await page.waitForSelector('.hello, .page-head, main');
  await tab('home'); await tab('lists'); await pick('Books');
  assert.equal((await titles()).length, 5);

  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const fits = async n => { assert(await page.evaluate(() => document.querySelector('main').scrollWidth <= innerWidth), `${n} is too wide for a phone`); await shot(`phone-${n}`); };
  await wait(400); await tab('home'); await tab('lists'); await pick('Books'); await fits('books');
  await open('Dune'); await fits('book-edit'); await page.keyboard.press('Escape'); await gone();
  await click('Add'); await search('dune'); await fits('add'); await click('Close'); await gone();
  await pick('Films and TV'); await fits('films');
  assert(asked.every(u => !/%40|@/.test(u)), 'nothing personal is sent');
  assert.deepEqual(errors, []);
  console.log('ok');
} finally {
  await browser.close();
  await server.close();
}
