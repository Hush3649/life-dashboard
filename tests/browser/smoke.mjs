// Walks through the app in Chrome, built without a server so that it opens with no sign-in. Run: node tests/browser/smoke.mjs [folder for screenshots]
import { build, preview } from 'vite';
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import { oneBoard } from './one-board.mjs';

const shots = process.argv[2];
process.env.VITE_SUPABASE_URL = '';
const outDir = '/tmp/life-dashboard-smoke-test';
await build({ logLevel: 'error', build: { outDir, emptyOutDir: false } });
const server = await preview({ build: { outDir }, preview: { port: 4231, strictPort: true }, logLevel: 'error' });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
const wait = ms => new Promise(r => setTimeout(r, ms));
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
  const tab = async id => { await page.click(`.sidebar [data-sort-id=${id}] .tab-go`); await wait(100); };

  await page.setViewport({ width: 1360, height: 860 });
  await page.goto('http://localhost:4231/');
  await page.waitForSelector('.hello, .app'); await oneBoard(page);
  await page.waitForSelector('.hello');
  await click('Show me examples');
  await shot('home');

  // Check-in cards save to their page and go away.
  const before = (await texts('.checkin h3')).length;
  await page.type('.checkin form input', 'Ring mum');
  await page.keyboard.press('Enter');
  await wait(100);
  const after = await texts('.checkin h3');
  assert(!after.some(t => t.includes('one thing')) && after.length < before + 1, 'answered card goes away');
  assert((await texts('.brief .three li')).some(t => t.includes('Ring mum')));

  // To do: drag, menu, delete, undo.
  await tab('todo');
  const first = (await texts('.todo-text'))[0];
  const grips = await page.$$('.todos .grip');
  const a = await grips[0].boundingBox(), b = await grips[2].boundingBox();
  await page.mouse.move(a.x + 5, a.y + 10);
  await page.mouse.down();
  await page.mouse.move(a.x + 5, a.y + 40, { steps: 4 });
  await page.mouse.move(b.x + 5, b.y + b.height, { steps: 6 });
  await shot('drag');
  await page.mouse.up();
  await wait(100);
  assert.equal((await texts('.todo-text')).indexOf(first), 2, 'drag moved it to third');
  await shot('todo');
  await page.click('.todos .todo-text', { button: 'right' });
  await wait(80);
  assert.deepEqual(await texts('.menu button'), ['Copy', 'Edit', 'Mark done', 'Move', "Add to today's three", 'Put on a goal or area', 'Add sticky', 'Add checklist', 'Add reminder', 'Write a note about this', 'Pin to the top of To do', 'Pin to Home', 'Stick on the screen', 'Mark as important', 'Add to the sidebar', 'Archive', 'Delete']);
  await shot('menu');
  const open = '.todos[data-sort-list] .todo';
  const count = (await texts(open)).length;
  await click('Delete');
  assert.equal((await texts(open)).length, count - 1);
  await click('Undo');
  assert.equal((await texts(open)).length, count);

  // Search opens with Ctrl+F and jumps to a record.
  await page.keyboard.down('Control');
  await page.keyboard.press('f');
  await page.keyboard.up('Control');
  await wait(100);
  await page.type('.search-box input', 'dentist');
  await wait(100);
  await shot('search');
  await page.keyboard.press('Enter');
  await wait(150);
  assert.equal(await page.$eval('.dialog h2', e => e.textContent), 'Edit event');
  await shot('event');
  await click('Cancel');
  await page.type('.day-add input', 'Added from the calendar');
  await page.keyboard.press('Enter');
  await wait(100);
  assert((await texts('.day-panel .line')).some(t => t.includes('Added from the calendar')));
  // Tapping something in the month opens it: an event to edit, anything else to rename or delete.
  await page.evaluate(() => [...document.querySelectorAll('.pip[data-type=event]')].find(b => b.textContent.includes('Added from')).click());
  await wait(100);
  assert.equal(await page.$eval('.dialog h2', e => e.textContent), 'Edit event');
  await click('Cancel');
  await page.evaluate(() => document.querySelector('.pip[data-type=task]').click());
  await wait(100);
  await shot('calendar-peek');
  await page.$eval('.dialog input', e => { e.value = 'Renamed here'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await click('Save');
  await wait(100);
  assert((await texts('.pip[data-type=task]')).includes('Renamed here'));
  await page.evaluate(() => [...document.querySelectorAll('.pip')].find(b => b.textContent === 'Renamed here').click());
  await wait(100);
  await click('Delete');
  await wait(100);
  assert(!(await texts('.pip')).includes('Renamed here'));
  await click('Undo');
  await wait(100);
  await click('Tasks');
  assert.equal((await texts('.pip[data-type=task]')).length, 0);
  await click('Tasks');
  await shot('calendar-month');
  await click('Week');
  await shot('calendar-week');
  await click('Timeline');
  await shot('calendar-timeline');

  await tab('inbox');
  await page.type('.add-bar input', 'Idea for the garden');
  await page.keyboard.press('Enter');
  await wait(100);
  await shot('inbox');
  const mails = (await texts('.mail')).length;
  await page.click('.mail [title=Snooze]');
  await wait(80);
  await click('3 days');
  assert.equal((await texts('.mail')).length, mails - 1, 'snoozed item leaves the inbox');
  await click('Undo');
  await page.click('.mail:has(button[title="Turn into a task"]) [title=Delete]'); // the quick note goes to recently deleted
  await wait(80);
  await click('Clear all');
  await page.click('dialog .btn.danger');
  await wait(100);
  assert.equal((await texts('.mail')).length, 0);

  await tab('deleted');
  await shot('deleted');
  assert((await texts('.mail')).some(t => t.includes('Idea for the garden')));
  await click('Restore');

  await tab('preferences');
  await click('Light');
  await shot('settings-light');
  await tab('home');
  await shot('home-light');

  // Everything is still there after a reload, and the app opens with no connection.
  await page.evaluate(() => navigator.serviceWorker.ready);
  await wait(500);
  await page.reload();
  await page.waitForSelector('.today-card');
  await page.setOfflineMode(true);
  await page.reload();
  await page.waitForSelector('.today-card');
  await page.setOfflineMode(false);

  // Phone.
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await page.reload();
  await page.waitForSelector('.bottom-bar');
  await shot('phone-home');
  for (const p of ['todo', 'calendar', 'inbox', 'preferences', 'deleted']) {
    await page.evaluate(x => { location.hash = x; }, p);
    await wait(150);
    assert(await page.evaluate(() => document.querySelector('main').scrollWidth <= innerWidth), `${p} is too wide for a phone`);
    await shot(`phone-${p}`);
  }
  await click('All pages');
  await shot('phone-more');
  assert.deepEqual(errors.filter(e => !/ERR_INTERNET_DISCONNECTED/.test(e)), []);
  console.log('ok');
} finally {
  await browser.close();
  await server.close();
}
