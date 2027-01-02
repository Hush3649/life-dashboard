// Goals, bucket list, not to do and life areas in Chrome, built without a server so that it opens with no sign-in. Run: node tests/browser/goals-areas.mjs [folder for screenshots]
import { build, preview } from 'vite';
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import { oneBoard } from './one-board.mjs';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';

const shots = process.argv[2];
process.env.VITE_SUPABASE_URL = '';
const outDir = '/tmp/life-dashboard-goals-test';
await build({ logLevel: 'error', build: { outDir, emptyOutDir: false } });
const server = await preview({ build: { outDir }, preview: { port: 4223, strictPort: true }, logLevel: 'error' });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
const wait = ms => new Promise(r => setTimeout(r, ms));
const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
try {
  const page = await browser.newPage();
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  const shot = async n => { if (shots) { await wait(300); await page.screenshot({ path: `${shots}/${n}.png` }); } };
  const click = async text => {
    const h = await page.evaluateHandle(t => [...document.querySelectorAll('button,summary,input[type=checkbox]')].filter(b => b.getClientRects().length).reverse().find(b => b.textContent.trim() === t || b.getAttribute('aria-label') === t), text);
    assert(h.asElement(), `no button "${text}"`);
    await h.asElement().click();
    await wait(90);
  };
  const texts = sel => page.$$eval(sel, l => l.map(e => e.textContent));
  const has = async (sel, t) => (await texts(sel)).some(x => x.includes(t));
  const tab = async id => { await page.click(`.sidebar [data-sort-id="${id}"] .tab-go`); await wait(120); };
  // Dates and other fields are set directly: typing into a date box depends on the computer's language.
  const fill = async (label, value) => {
    await page.evaluate((l, v) => {
      const root = [...document.querySelectorAll('dialog')].at(-1) ?? document;
      const el = [...root.querySelectorAll('.field')].find(f => f.querySelector('span').textContent.startsWith(l))?.querySelector('input,select,textarea') ?? root.querySelector(`[aria-label^="${l}"]`);
      if (!el) throw new Error(`no field ${l}`);
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, v);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }, label, value);
    await wait(30);
  };

  await page.setViewport({ width: 1360, height: 900 });
  await page.goto('http://localhost:4223/');
  await page.waitForSelector('.hello, .app'); await oneBoard(page);
  await page.waitForSelector('.hello');

  // Areas first, so that goals can belong to one.
  await tab('areas');
  await shot('areas-empty');
  for (const a of ['Career', 'Education', 'Health']) await click(a);
  await click('Career');
  await click('Goal');
  await fill('Goal', 'Move into a senior role');
  await fill('Start', day(-60));
  await fill('Target date', day(120));
  await click('Save');
  await page.click('.path-flip'); await wait(90);
  for (const [m, d] of [['Update the CV', -20], ['Finish the leadership course', 25], ['Apply for three roles', 70]]) {
    await fill('New milestone for', m);
    await fill('Due date for the new milestone', day(d));
    await click('Add milestone');
  }
  assert.equal((await page.$$('button.route-stop')).length, 3);
  await click('Done: Update the CV');
  await click('Finish the leadership course');
  await fill('Add a step', 'Week one');
  await page.focus('dialog [aria-label="Add a step"]');
  await page.keyboard.press('Enter');
  await fill('Add a step', 'Week two');
  await click('Save');
  await page.click('.stop-panel .steps input');
  await wait(80);
  assert(await has('.goal-facts', '1 of 3 milestones') && await has('.goal-ring', '50%'), 'steps count towards progress');
  await page.click('.feel-pips button:nth-child(4)');
  assert(await has('.big-goal .days-left', '120 days to go'), 'a goal with an end date counts down');
  await shot('area-path');
  await click('Timeline');
  assert.equal((await page.$$('.gantt-stop')).length, 3);
  await shot('area-timeline');
  await click('Notes');
  await click('Note');
  await fill('Title', 'Interview stories');
  await fill('Note', 'The project that nearly went wrong, and what I did about it.');
  await click('Save');
  assert(await has('.area-notes', 'Interview stories'));
  await page.evaluate(() => [...document.querySelectorAll('.segmented button')].find(b => b.textContent.startsWith('Files')).click());
  await wait(80);
  const file = `${tmpdir()}/life-test-note.txt`;
  writeFileSync(file, 'hello');
  await (await page.$('.file-btn input')).uploadFile(file);
  await wait(300);
  assert(await has('.area-files', 'life-test-note.txt'));
  await shot('area-files');
  await click('All areas');
  await shot('areas');

  // Goals: swipe, arrows, buttons, undo, levels.
  await tab('goals');
  await click('Deal me five ideas');
  const swipe = async dx => {
    const b = await (await page.$('.quest-card')).boundingBox();
    const x = b.x + b.width / 2, y = b.y + b.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y, { steps: 6 });
    if (dx > 100) await shot('goals-swipe');
    await wait(120);
    await page.mouse.up();
    await wait(300);
  };
  const total = async () => parseInt((await texts('.level-head small'))[0], 10);
  // The milestone ticked earlier is worth some, which arrives after a quiet moment.
  await wait(1700);
  const had = await total();
  await swipe(30);
  assert.equal(await total(), had, 'a small nudge does nothing');
  await swipe(160);
  assert.equal(await total(), had + 50, 'right completes');
  await swipe(-160);
  assert.equal(await total(), had + 50, 'left skips');
  assert(await has('.quest-deck .board-head', '3 left'));
  await page.focus('.quest-card');
  await page.keyboard.press('ArrowRight');
  await wait(300);
  assert.equal(await total(), had + 100);
  await click('Undo');
  assert.equal(await total(), had + 50);
  await click('Complete');
  await wait(300);
  await click('Goal');
  await fill('Goal', 'Run a half marathon');
  await fill('Target date', day(-1));
  await fill('Start', day(-50));
  await click('Save');
  assert.deepEqual(await texts('.goal-tabs [role=tab]'), ['All 2', 'Career 1', 'No area 1']);
  await click('Career 1');
  assert.deepEqual(await texts('.goals .goal-title'), ['Move into a senior role'], 'a tab shows only its area');
  await click('No area 1');
  await page.$eval('.path-flip', e => e.click()); await wait(90); // messages can lie over it
  await click('Done: Run a half marathon');
  assert.equal(await total(), had + 200);
  assert(await has('.level', 'Level 2'));
  await shot('goals');
  await click('More for Move into a senior role');
  await click('Edit');
  await click('Cancel');

  // Dates reach the calendar, and a milestone there opens its goal.
  await tab('calendar');
  await click('Timeline');
  assert(await has('main', 'Finish the leadership course'));
  await page.keyboard.down('Control');
  await page.keyboard.press('f');
  await page.keyboard.up('Control');
  await wait(100);
  await page.type('.search-box input', 'three roles');
  await wait(100);
  await page.keyboard.press('Enter');
  await wait(200);
  assert(await has('.stop-panel', 'Apply for three roles'), 'search opens the path');

  // Bucket list.
  await tab('bucket');
  await click('Goal');
  await fill('Goal', 'See the northern lights');
  await fill('Category', 'Travel');
  await fill('Place', 'Tromso');
  await fill('Priority', 'high');
  await fill('Target date', day(400));
  await click('Save');
  await click('Import many');
  await fill('One goal per line', 'Title,Category,Place,Date\nGo see the Northern Lights!,Travel,Norway,\nLearn to surf,Skills,Cornwall,2028\nWrite a short story,Skills,,');
  assert(await has('.import-rows .twin', 'already on your list'));
  await shot('bucket-import');
  await click('Add 2');
  assert.equal((await texts('.bucket')).length, 3);
  await click('Move Learn to surf to in motion');
  await click('Move Learn to surf to achieved');
  await shot('bucket-grid');
  await click('List');
  await shot('bucket-list');

  // Not to do.
  await tab('not-todo');
  for (const [t, n] of [['Scrolling in bed', -40], ['Takeaways on a weeknight', -9]]) {
    await click('Something to stop');
    await fill('I want to stop', t);
    await fill('Clean since', day(n));
    await click('Save');
  }
  assert.deepEqual(await texts('.habit-count b'), ['40', '9']);
  await click('I slipped: Scrolling in bed');
  await shot('not-todo-confirm');
  await click('Cancel');
  assert.deepEqual(await texts('.habit-count b'), ['40', '9'], 'cancel changes nothing');
  await click('I slipped: Scrolling in bed');
  await click('Yes, I slipped');
  assert.deepEqual(await texts('.habit-count b'), ['0', '9']);
  assert(await has('.habit .meta', 'Best 40 days'));
  await shot('not-todo');

  await tab('home');
  await shot('home-widgets');
  // Everything is still there after a reload.
  await page.reload();
  await page.waitForSelector('.today-card');
  await tab('areas');
  assert(await has('.area', 'Move into a senior role'));

  // Deleting an area keeps its goals, and restoring it brings back what it held.
  await click('More for Career');
  await click('Delete');
  await click('Delete area');
  await tab('goals');
  assert(await has('.big-goal', 'Move into a senior role'));
  await tab('deleted');
  await click('Restore');
  await tab('areas');
  assert(await has('.area', 'Move into a senior role'));

  // Phone, light and dark.
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  for (const mode of ['dark', 'light']) {
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: mode }]);
    for (const p of ['goals', 'bucket', 'not-todo', 'areas']) {
      await page.evaluate(x => { location.hash = x; }, p);
      await wait(200);
      assert(await page.evaluate(() => document.querySelector('main').scrollWidth <= innerWidth), `${p} is too wide for a phone`);
      await shot(`phone-${p}-${mode}`);
    }
  }
  await click('Career');
  await page.click('.path-flip'); await wait(90);
  await page.evaluate(() => document.querySelector('.big-goal').scrollIntoView());
  await shot('phone-path');
  await page.evaluate(() => document.querySelector('main').scrollTo(0, 0));
  await click('Timeline');
  assert(await page.evaluate(() => document.querySelector('main').scrollWidth <= innerWidth), 'the timeline scrolls inside its card');
  await shot('phone-timeline');

  // A real finger swipe.
  await page.evaluate(() => { location.hash = 'goals'; });
  await wait(200);
  const before = await total(), b = await (await page.$('.quest-card')).boundingBox();
  const x = b.x + 120, y = b.y + 60;
  await page.touchscreen.touchStart(x, y);
  for (const d of [30, 70, 120]) { await page.touchscreen.touchMove(x + d, y); await wait(20); }
  await shot('phone-swipe');
  await page.touchscreen.touchEnd();
  await wait(300);
  assert.equal(await total(), before + 50, 'a finger swipe completes');

  // Forty days on: streaks have grown, ratings make a chart, and the unfinished milestone is late.
  await page.evaluateOnNewDocument(() => {
    const Real = Date, skip = 40 * 864e5;
    window.Date = class extends Real { constructor(...a) { a.length ? super(...a) : super(Real.now() + skip); } static now() { return Real.now() + skip; } };
  });
  await page.setViewport({ width: 1360, height: 1000 });
  await page.reload();
  await page.waitForSelector('.page');
  await tab('not-todo');
  assert.deepEqual(await texts('.habit-count b'), ['40', '49']);
  await tab('areas');
  await click('Career');
  await page.click('.feel-pips button:nth-child(2)');
  await wait(80);
  assert.equal((await page.$$('.feel-plot i')).length, 2);
  await click('Timeline');
  assert.equal((await page.$$('.gantt-stop.late')).length, 1);
  await page.hover('.gantt-stop.late');
  assert(await has('.gantt-name', '80 days to go'), 'and keeps counting');
  await shot('area-later');
  await tab('inbox');
  await shot('inbox-later');
  assert(await has('.mail', 'Finish the leadership course'));
  assert.deepEqual(errors, []);
  console.log('ok');
} finally {
  await browser.close();
  await server.close();
}
