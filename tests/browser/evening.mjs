// The evening look back, and notes that mention a goal, in Chrome. Run: node tests/browser/evening.mjs [folder for screenshots]
import { build, preview } from 'vite';
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';

const shots = process.argv[2];
process.env.VITE_SUPABASE_URL = '';
const outDir = '/tmp/life-dashboard-evening-test';
await build({ logLevel: 'error', build: { outDir, emptyOutDir: false } });
const server = await preview({ build: { outDir }, preview: { port: 4301, strictPort: true }, logLevel: 'error' });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [], wait = ms => new Promise(r => setTimeout(r, ms));
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(6000);
  await page.setRequestInterception(true);
  page.on('request', r => (new URL(r.url()).hostname === 'localhost' || !/^https?:/.test(r.url()) ? r.continue() : r.respond({ contentType: 'application/json', body: '{}' })));
  page.on('pageerror', e => errors.push(String(e)));
  // Whatever time it really is, it starts at half past four in the afternoon, and `at` moves it on.
  await page.evaluateOnNewDocument(() => {
    const Real = Date, start = new Real(), base = Real.now();
    const shift = () => { const h = +(localStorage.getItem('test-hour') ?? 16); return new Real(start.getFullYear(), start.getMonth(), start.getDate(), h, 30).getTime() - base; };
    window.Date = class extends Real { constructor(...a) { a.length ? super(...a) : super(Real.now() + shift()); } static now() { return Real.now() + shift(); } };
  });
  const shot = async n => { if (shots) { await wait(400); await page.screenshot({ path: `${shots}/${n}.png` }); } };
  const click = async text => {
    const h = await page.evaluateHandle(t => [...document.querySelectorAll('button,summary')].filter(b => b.getClientRects().length).reverse().find(b => b.textContent.trim() === t || b.getAttribute('aria-label') === t), text);
    assert(h.asElement(), `no button "${text}"`);
    await h.asElement().click(); await wait(120);
  };
  const tab = async id => { await page.evaluate(x => { location.hash = x; }, id); await wait(200); };
  const text = sel => page.$eval(sel, e => e.textContent);
  const gone = () => page.waitForFunction(() => !document.querySelector('dialog[open]'));
  const at = async h => { await page.evaluate(x => localStorage.setItem('test-hour', x), h); await wait(300); await page.reload(); await page.waitForSelector('.hello'); await wait(300); };

  await page.setViewport({ width: 1360, height: 900 });
  await page.goto('http://localhost:4301/');
  await page.waitForSelector('.hello');
  await tab('todo');
  const box = 'main form input:not([type=checkbox])';
  for (const t of ['Post the parcel', 'Book the boiler check', 'Ring the garage']) { await page.click(box); await page.type(box, t); await page.keyboard.press('Enter'); await wait(100); }
  await page.click('input[aria-label="Done: Post the parcel"], main li input[type=checkbox]'); await wait(200);

  await tab('home');
  assert(!await page.$('.evening-card'), 'nothing in the afternoon');
  await at(20);
  assert.match(await text('.evening-did'), /Post the parcel|Ring the garage/);
  await shot('evening-pc');

  await page.type('input[aria-label="One line for the diary"]', 'Quiet day, got the parcel off.');
  await page.keyboard.press('Enter'); await wait(200);
  assert.match(await text('.evening-card'), /Quiet day/);
  await page.type('input[aria-label="First thing tomorrow"]', 'Call the dentist');
  await page.keyboard.press('Enter'); await wait(200);
  assert(!await page.$('input[aria-label="First thing tomorrow"]'), 'one is enough');
  // A line typed and not saved is kept when it is finished.
  await page.type('input[aria-label="One line for the diary"]', 'Early night.');
  await click('Done for today');
  assert(!await page.$('.evening-card'));
  await wait(400); await page.reload(); await page.waitForSelector('.hello'); await wait(200);
  assert(!await page.$('.evening-card'), 'stays finished');
  await tab('notes'); await click('Diary');
  assert.match(await page.$eval('main', e => e.textContent + [...e.querySelectorAll('textarea')].map(x => x.value)), /Quiet day[\s\S]*Early night/);

  // A note written before the goal is found beside it.
  await page.evaluate(() => { location.hash = 'notes'; }); await click('Quick');
  await page.evaluate(() => new Promise(ok => { const o = indexedDB.open('life-dashboard'); o.onsuccess = () => { const s = o.result.transaction('records', 'readwrite').objectStore('records'), n = Date.now(); const put = (id, kind, data) => s.put({ id, kind, data, createdAt: n, updatedAt: n, deletedAt: null });
    put('area-t', 'area', { name: 'Languages', icon: 'heart', vision: '', order: 1 }); put("goal-t", "goal", { title: "Learn Gaelic", area: "area-t", why: "", target: null, done: false, doneAt: null, order: 1 });
    put('n1', 'quick-note', { text: 'Evening class for Gaelic starts in spring', read: true, cleared: true, snoozedUntil: null }); put('n2', 'quick-note', { text: 'Gaelic coffee recipe', read: true, cleared: true, snoozedUntil: null });
    s.transaction.oncomplete = () => ok(); }; }));
  await page.reload(); await page.waitForSelector('main'); await wait(300);
  await tab('goals'); await page.click('#rec-goal-t .path-flip');
  await page.waitForSelector('.mentions');
  await page.click('.mentions summary'); await wait(200);
  await page.$eval('.mentions', e => e.scrollIntoView({ block: 'center' }));
  await shot('mentions-pc');
  await click('Not about Learn Gaelic: Gaelic coffee recipe');
  assert.match(await text('.mentions summary'), /1 other note mentions/);
  await click('Add to Learn Gaelic: Evening class for Gaelic starts in spring');
  assert(!await page.$('.mentions'), 'none left');
  assert.match(await text('.tagged'), /Evening class/);

  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  // Chrome loads the page again for a phone.
  await page.waitForSelector('#rec-goal-t .path-flip'); await wait(300);
  if (!await page.$('.tagged')) await page.click('#rec-goal-t .path-flip');
  await page.waitForSelector('.tagged');
  await page.$eval('.tagged', e => e.scrollIntoView({ block: 'center' }));
  await shot('mentions-phone');
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'fits a phone');
  // The next evening's card on a phone.
  await page.evaluate(() => new Promise(ok => { const o = indexedDB.open('life-dashboard'); o.onsuccess = () => { const t = o.result.transaction('records', 'readwrite'); t.objectStore('records').delete('setting:eveningDone'); t.oncomplete = () => ok(); }; }));
  await page.evaluate(() => { location.hash = 'home'; }); await page.reload(); await page.waitForSelector('.evening-card'); await wait(300);
  await page.$eval('.evening-card', e => e.scrollIntoView({ block: 'start' })); await page.evaluate(() => scrollBy(0, -80));
  await shot('evening-phone');
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'fits a phone');
  assert.deepEqual(errors, []);
  console.log('ok');
} finally { await browser.close(); await server.close(); }
