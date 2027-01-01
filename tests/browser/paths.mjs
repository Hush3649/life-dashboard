// Paths with milestones inside milestones, tasks that move between them, and things pinned to a page or to Home. Run: node tests/browser/paths.mjs [folder for screenshots]
import { build, preview } from 'vite';
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';

const shots = process.argv[2];
process.env.VITE_SUPABASE_URL = '';
const outDir = '/tmp/life-dashboard-paths-test';
await build({ logLevel: 'error', build: { outDir, emptyOutDir: false } });
const server = await preview({ build: { outDir }, preview: { port: 4229, strictPort: true }, logLevel: 'error' });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
const wait = ms => new Promise(r => setTimeout(r, ms));
const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
try {
  const page = await browser.newPage();
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  const shot = async (n, fullPage) => { if (shots) { await wait(350); await page.screenshot({ path: `${shots}/${n}.png`, fullPage }); } };
  const find = text => page.evaluateHandle(t => { const root = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document; return [...root.querySelectorAll('button,summary,input[type=checkbox],label')].filter(b => b.getClientRects().length).reverse().find(b => b.textContent.trim() === t || b.getAttribute('aria-label') === t); }, text);
  const click = async (text, button = 'left') => { const h = await find(text); assert(h.asElement(), `no button "${text}"`); await h.asElement().click({ button }); await wait(90); };
  const texts = sel => page.$$eval(sel, l => l.map(e => e.textContent));
  const has = async (sel, t) => (await texts(sel)).some(x => x.includes(t));
  const go = async id => { await page.evaluate(x => { location.hash = x; }, id); await wait(150); };
  const fill = async (label, value) => {
    await page.evaluate((l, v) => {
      const root = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document;
      const el = [...root.querySelectorAll('.field')].find(f => f.querySelector('span').textContent.startsWith(l))?.querySelector('input,select,textarea') ?? root.querySelector(`[aria-label^="${l}"]`);
      if (!el) throw new Error(`no field ${l}`);
      const value = el.tagName === 'SELECT' ? [...el.options].find(o => o.textContent.trim() === v).value : v;
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, value);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }, label, value);
    await wait(30);
  };
  const stop = async (host, title, due) => { await fill(`New milestone for ${host}`, title); if (due !== undefined) await fill(`Due date for the new milestone for ${host}`, day(due)); await page.$eval(`[aria-label="New milestone for ${host}"]`, e => e.form.requestSubmit()); await wait(60); };
  const task = async (host, title, due) => { await fill(`New task for ${host}`, title); if (due !== undefined) await fill(`Due date for the new task for ${host}`, day(due)); await page.$eval(`[aria-label="New task for ${host}"]`, e => e.form.requestSubmit()); await wait(60); };
  const tasksIn = title => page.evaluate(t => [...document.querySelectorAll(`.stop-panel[aria-label="${t}"] > .path-tasks > [data-tasks] .todo-text`)].map(e => e.textContent), title);
  const centre = async h => { await h.evaluate(e => e.scrollIntoView({ block: 'center' })); await wait(60); const b = await h.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };

  await page.setViewport({ width: 1360, height: 1000 });
  await page.goto('http://localhost:4229/#goals');
  await page.waitForSelector('.page-head');
  for (const [t, d] of [['Run a marathon', 110], ['Learn Spanish', 200]]) { await click('Goal'); await fill('Goal', t); await fill('Start', day(-30)); await fill('Target date', day(d)); await click('Save'); }
  await page.evaluate(() => document.querySelector('.path-flip').click());
  await wait(100);
  for (const [t, d] of [['Get kitted out', -5], ['Build a base', 20], ['First half marathon', 55], ['Peak weeks', 80], ['Taper', 100]]) await stop('Run a marathon', t, d);
  assert.equal((await page.$$('button.route-stop')).length, 5);
  await click('Done: Get kitted out');
  assert(await has('.stop-panel', 'Build a base'), 'the next milestone opens by itself');
  await task('Build a base', 'Plan three runs a week', 2);
  await task('Build a base', 'Book a gait check');
  await task('Build a base', 'Find a running club');
  await click('Milestones inside');
  for (const t of ['Run 5k without stopping', 'Run 10k', 'Run 15k']) await stop('Build a base', t);
  assert.equal((await page.$$('.route.inner button.route-stop')).length, 3);
  await click('Run 5k without stopping, 0%');
  await task('Run 5k without stopping', 'Three easy runs');
  await click('Done: Three easy runs');
  assert(await has('.ready', 'Everything in here is done'));
  await click('Finish this milestone');
  assert.equal(await page.$eval('.stop-panel .meta', e => /17% done/.test(e.textContent)), true, 'inner milestones and tasks count');

  // Drag a task up its list, onto another milestone, and onto another goal.
  const drag = async (name, to) => {
    const grip = await page.evaluateHandle(t => [...document.querySelectorAll('[data-task]')].find(r => r.querySelector('.todo-text').textContent === t).querySelector('.grip'), name);
    await centre(grip);
    const target = await page.evaluateHandle(to), t = await target.boundingBox(), g = await grip.boundingBox();
    await page.mouse.move(g.x + 8, g.y + 20); await page.mouse.down();
    await page.mouse.move(t.x + t.width / 2, t.y + 8, { steps: 8 });
    await wait(60);
  };
  await drag('Find a running club', () => [...document.querySelectorAll('[data-task]')].find(r => r.textContent.includes('Plan three')));
  await page.mouse.up(); await wait(120);
  assert.deepEqual(await tasksIn('Build a base'), ['Find a running club', 'Plan three runs a week', 'Book a gait check']);
  await drag('Book a gait check', () => document.querySelector('[data-drop][aria-label^="Peak weeks"]'));
  await shot('paths-drag');
  await page.mouse.up(); await wait(120);
  assert.deepEqual(await tasksIn('Build a base'), ['Find a running club', 'Plan three runs a week']);
  assert(await has('.toast', 'Moved to Peak weeks'));
  assert.equal((await page.$$('.big-goal')).length, 2, 'the goals did not move');

  // Assign by choosing.
  await click('More for Find a running club');
  await click('Move to');
  await fill('Belongs to', 'Taper');
  await click('Move');
  assert(!(await tasksIn('Build a base')).includes('Find a running club'));

  // Notes, lists and reminders inside a milestone and on a task.
  await click('Sticky'); await fill('Sticky', 'Coach says: slow is fine.'); await click('Add sticky');
  const panel = '.stop-panel[aria-label="Build a base"] > .stop-extras';
  await page.$eval(`${panel} .pin-adds button:nth-child(2)`, e => e.click()); await wait(80);
  await fill('Name', 'Shoes to try'); await fill('Items', 'Road\nTrail'); await click('Add checklist');
  assert.equal((await page.$$('.pin-grid .pin-card')).length, 2);
  await click('More for Plan three runs a week');
  await click('Add reminder'); await fill('Remind me to', 'Write the plan'); await fill('Day', day(0));
  await shot('paths-add');
  await click('Show on Home'); await click('Add reminder');
  assert(await has('.pin-strip', 'Write the plan'), 'pinned to the top of Goals');
  await click('Plan three runs a week');
  assert(await has('dialog[open]', 'Write the plan'), 'and on the task');
  await shot('paths-task');
  await click('Cancel');
  await page.evaluate(() => [...document.querySelectorAll('.big-goal')][0].scrollIntoView());
  await shot('paths-goal', false);
  await page.evaluate(() => document.querySelector('.stop-panel').scrollIntoView());
  await shot('paths-stop');

  // A second path.
  await click('Another path'); await fill('Name', 'Raise money for charity'); await click('Save');
  await page.$eval('.path-more .route-add input', e => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, 'Pick a charity'); e.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.$eval('.path-more .route-add', e => e.requestSubmit()); await wait(80);
  assert.equal((await page.$$('.path-more button.route-stop')).length, 1);

  // Everything reaches the other pages.
  await go('todo');
  assert(await has('.todo', 'Build a base'), 'To do says where a task belongs');
  await click('More for Plan three runs a week'); await click('Pin to Home');
  await go('inbox'); assert(await has('.mail', 'Write the plan'));
  await go('lists'); assert(await has('main', 'Shoes to try'));
  await go('notes'); await click('Quick'); assert(await has('.stickies', 'slow is fine'));
  await go('calendar'); await click('Timeline'); assert(await has('main', 'Write the plan') && await has('main', 'Plan three runs'));
  await go('home'); await wait(300);
  assert.deepEqual((await texts('main .pin-card.card .pin-tick button:first-child')).sort(), ['Plan three runs a week', 'Write the plan'], 'both are cards on Home');
  await page.evaluate(() => document.querySelector('main .pin-card.card').scrollIntoView({ block: 'center' }));
  await shot('paths-home');
  await go('todo');
  await click('Build a base');
  assert(await has('.stop-panel', 'Plan three runs a week'), 'the link opens the milestone');

  // Life areas show their own tasks and those on their goals.
  await go('areas'); await click('Health'); await click('Health');
  await page.evaluate(() => [...document.querySelectorAll('.segmented button')].find(b => b.textContent.startsWith('Tasks')).click()); await wait(80);
  await task('Health', 'Register with a dentist', 9);
  assert(await has('.path-task', 'Register with a dentist'));
  await shot('paths-area');
  await go('goals');

  // Saved, and fits a phone.
  await page.reload(); await page.waitForSelector('.page');
  assert(await has('.pin-strip', 'Write the plan'));
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await page.waitForSelector('.path-flip'); await page.evaluate(() => document.querySelector('.path-flip').click()); await wait(200);
  assert(await page.evaluate(() => document.querySelector('main').scrollWidth <= innerWidth), 'the path fits a phone');
  await shot('paths-phone-top');
  await page.evaluate(() => document.querySelector('.big-goal').scrollIntoView()); await shot('paths-phone-goal');
  await page.evaluate(() => document.querySelector('.stop-panel').scrollIntoView()); await shot('paths-phone-stop');

  // A finger drags by the grip.
  const row = await page.evaluateHandle(() => document.querySelector('.path-whole, .stop-panel').closest('.path-box').querySelector('[data-task] .grip'));
  const [x, y] = await centre(row), name = await row.evaluate(e => e.closest('[data-task]').querySelector('.todo-text').textContent);
  const list = await page.evaluateHandle(() => document.querySelector('.route.inner button.route-stop:last-of-type .route-dot'));
  const b = await list.boundingBox();
  if (b && b.y > 80 && b.y < 740) {
    await page.touchscreen.touchStart(x, y);
    for (let i = 1; i <= 6; i++) { await page.touchscreen.touchMove(x + ((b.x + 28 - x) * i) / 6, y + ((b.y + 28 - y) * i) / 6); await wait(20); }
    await page.touchscreen.touchEnd(); await wait(150);
    assert(!(await tasksIn('Build a base')).includes(name), 'a finger can drop a task on a milestone');
    console.log('touch drag checked');
  }
  assert.deepEqual(errors, []);
  console.log('ok');
} finally {
  await browser.close();
  await server.close();
}
