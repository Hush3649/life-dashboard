// Tags, extra sections, post-its and important notes in Chrome. Run: node tests/browser/second-brain.mjs [folder for screenshots]
import { build, preview } from 'vite';
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';

const shots = process.argv[2];
process.env.VITE_SUPABASE_URL = '';
const outDir = '/tmp/life-dashboard-brain-test';
await build({ logLevel: 'error', build: { outDir, emptyOutDir: false } });
const server = await preview({ build: { outDir }, preview: { port: 4253, strictPort: true }, logLevel: 'error' });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
const wait = ms => new Promise(r => setTimeout(r, ms));
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(6000);
  // Players are stood in for, so the test needs no connection. The app's own security policy still applies.
  await page.setRequestInterception(true);
  page.on('request', r => {
    if (new URL(r.url()).hostname === 'localhost' || !/^https?:/.test(r.url())) return r.continue();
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
  await page.goto('http://localhost:4253/');
  await page.waitForSelector('.hello');

  const gone = () => page.waitForFunction(() => !document.querySelector('dialog[open]'));
  const tag = async (word, scope = '') => { await page.evaluate(s => [...document.querySelectorAll(`${s} .tag-bar .chip.new`)].at(-1).click(), scope); await page.waitForSelector('.tag-find input'); await page.type('.tag-find input', word); await wait(60); await page.keyboard.press('Enter'); await page.keyboard.press('Escape'); await wait(80); };
  const seg = async name => { await page.evaluate(n => [...document.querySelectorAll('.segmented button')].find(b => b.textContent.trim() === n).click(), name); await wait(120); };

  // An area with a goal to tag.
  await tab('areas');
  await click('Health'); await click('Health');
  await click('Goal'); await page.type('dialog input', 'Run a 10k'); await click('Save'); await gone();

  // A daily note with sections added for today only, and tags.
  await tab('notes');
  await page.type('textarea[aria-label=Notes]', 'Legs felt good #hills');
  await click('Thoughts'); await page.type('textarea[aria-label=Thoughts]', 'I like mornings.');
  await click('Feelings'); await click('Calm'); await click('Proud');
  await wait(700);
  await tag('run a'); await tag('health'); await tag('shoes');
  assert.deepEqual(await texts('.note-sheet .tag-bar .about'), ['Run a 10k', 'Health', 'shoes', 'hills']);
  assert((await texts('.feel-most li span')).includes('Calm'));
  await shot('brain-daily');
  await page.reload(); await page.waitForSelector('.note-sheet');
  assert.equal(await page.$eval('textarea[aria-label=Thoughts]', e => e.value), 'I like mornings.');
  await page.click('.note-sheet .tag-bar .chip.new'); await wait(80); await shot('brain-pick'); await page.keyboard.press('Escape');

  // Habits tick from the note, and the tick is the same one the Habits page shows.
  await tab('habits'); await click('Habit'); await page.type('dialog input', 'Stretch'); await click('Save'); await gone();
  await tab('notes'); await click('Stretch');
  assert.equal(await page.$eval('.note-part .hab-tick', e => e.getAttribute('aria-pressed')), 'true');
  await page.$eval('main', e => e.scrollTo(0, 200)); await shot('brain-habits');

  // A task added in the note is an ordinary task.
  await page.type('[aria-label="Add a task for today"]', 'Buy cat litter'); await page.keyboard.press('Enter'); await wait(100);
  await page.$eval('main', e => e.scrollTo(0, 0)); await shot('brain-tasks');
  await tab('todo'); assert((await texts('.todo-text')).includes('Buy cat litter'));
  // The day's three sit above the other tasks, and a picked one moves up to them.
  await tab('notes'); await click('Pick what matters most today'); await click('Pick Buy cat litter');
  assert.deepEqual([await texts('.three-name'), await texts('.day-tasks li > button')], [['Buy cat litter'], []]); await shot('brain-three');
  await click('Take Buy cat litter off the three');
  await tab('notes'); await click('Done: Buy cat litter').catch(() => page.click('[aria-label="Done: Buy cat litter"]')); await wait(80);
  assert.equal((await texts('.day-tasks .done')).length, 1);

  // It shows under the area and the goal, and another can be written from there.
  await tab('areas'); await page.evaluate(() => [...document.querySelectorAll('.area-name')].find(b => b.textContent.trim() === 'Health').click()); await wait(150);
  await page.evaluate(() => [...document.querySelectorAll('.segmented button')].find(b => b.textContent.startsWith('Notes')).click()); await wait(120);
  assert.equal((await texts('.tagged .note-line')).length, 1);
  await page.type('.tagged form input', 'Book a health check'); await page.keyboard.press('Enter'); await wait(150);
  assert.equal((await texts('.tagged .note-line')).length, 2);
  await shot('brain-area');

  // All notes by tag, renaming a word.
  await tab('notes'); await seg('All');
  assert.equal((await texts('.note-line')).length, 2);
  await page.evaluate(() => [...document.querySelectorAll('.choices .chip')].find(b => b.textContent.startsWith('hills')).click()); await wait(80);
  assert.equal((await texts('.note-line')).length, 1);
  await click('More for #hills'); await click('Rename'); await page.$eval('dialog input', e => e.select()); await page.type('dialog input', 'hill reps'); await page.keyboard.press('Enter'); await gone();
  assert((await texts('.choices .chip')).some(t => t.startsWith('hill-reps')));
  await shot('brain-all');

  // A post-it: made, dragged, resized, kept after a reload, and shown over other pages.
  await click('Add a sticky, checklist or reminder here');
  await page.type('dialog textarea', 'Ring the vet about Tuesday');
  await page.evaluate(() => [...document.querySelectorAll('dialog .toggle')].find(t => t.textContent.startsWith('Stick on')).click());
  await click('Add sticky'); await gone();
  const box = () => page.$eval('.post-it', e => { const o = e.offsetParent.getBoundingClientRect(); return { x: o.x + e.offsetLeft, y: o.y + e.offsetTop, w: e.offsetWidth, h: e.offsetHeight }; }); // As if it hung straight.
  const drag = async (x, y, dx, dy) => { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx / 2, y + dy / 2); await page.mouse.move(x + dx, y + dy); await page.mouse.up(); await wait(120); };
  let b = await box();
  await drag(b.x + 50, b.y + 14, -500, 200);
  let n = await box();
  assert(Math.abs(n.x - b.x + 500) < 3 && Math.abs(n.y - b.y - 200) < 3, `moved with the pointer: ${JSON.stringify([b, n])}`);
  await drag(n.x + n.w - 6, n.y + n.h - 6, 60, 40);
  b = await box();
  assert(Math.abs(b.w - n.w - 60) < 3 && Math.abs(b.h - n.h - 40) < 3 && Math.abs(b.x - n.x) < 3, `resized: ${JSON.stringify([n, b])}`);
  await page.type('.post-it textarea', ' at 9'); await wait(700);
  // Its colour, from the ready ones and then any other.
  const tint = () => page.$eval('.post-it', e => e.style.getPropertyValue('--tint'));
  await page.evaluate(() => document.querySelector('.post-it [aria-label^="Colour of"]').click()); await wait(80);
  await click('Pink'); assert.equal(await tint(), '#ffabd0'); await shot('brain-colour');
  await page.$eval('.post-it input[type=color]', e => { e.value = '#203060'; e.dispatchEvent(new Event('change', { bubbles: true })); }); await wait(80);
  assert.equal(await tint(), '#203060'); assert(await page.$('.post-it.dark-paper'));
  await click('Yellow'); await page.evaluate(() => document.querySelector('.post-it [aria-label^="Colour of"]').click()); await page.evaluate(() => document.activeElement.blur());
  await tab('home'); await shot('brain-home'); await page.reload(); await page.waitForSelector('.post-it');
  n = await box();
  assert(Math.abs(b.x - n.x) < 3 && Math.abs(b.w - n.w) < 3, 'keeps its place');
  assert((await page.$eval('.post-it textarea', e => e.value)).endsWith('at 9'));
  await page.evaluate(() => document.querySelector('.post-it [aria-label^="More for"]').click()); await wait(100); await shot('brain-menu');
  await click('Mark as important'); await wait(100);
  assert.equal((await texts('.important-line li')).length, 1);
  await shot('brain-important');
  await page.evaluate(() => document.querySelector('.post-it [aria-label^="More for"]').click()); await wait(100);
  await click('Show only on Home'); await tab('todo'); assert(!(await page.$('.post-it'))); await tab('home'); assert(await page.$('.post-it'));
  await page.evaluate(() => document.querySelector('.post-it [aria-label^="More for"]').click()); await wait(100); await click('Show on every page');
  await page.evaluate(() => document.querySelector('.post-it [aria-label^="Take "]').click()); await wait(100); assert(!(await page.$('.post-it')));
  await click('Undo'); assert(await page.$('.post-it'));

  // Phone: folded to a label until tapped.
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }); await wait(500);
  const fits = async what => { assert(await page.evaluate(() => document.querySelector('main').scrollWidth <= innerWidth), `${what} is too wide for a phone`); await shot(`brain-phone-${what}`); };
  await page.waitForSelector('.post-it.shut'); await fits('home');
  await page.tap('.post-it.shut'); await wait(150); assert(await page.$('.post-it textarea'), 'opens on a tap'); await fits('open');
  await page.evaluate(() => document.querySelector('.post-it [aria-label^="Fold"]').click()); await wait(80);
  await tab('notes'); await fits('daily'); await seg('All'); await fits('all');
  assert.deepEqual(errors, []);
  console.log('ok');
} finally {
  await browser.close();
  await server.close();
}
