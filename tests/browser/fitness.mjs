// The fitness page in Chrome, built without a server so that it opens with no sign-in. Run: node tests/browser/fitness.mjs [folder for screenshots]
import { build, preview } from 'vite';
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import { oneBoard } from './one-board.mjs';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const shots = process.argv[2];
process.env.VITE_SUPABASE_URL = '';
const outDir = '/tmp/life-dashboard-fitness-test';
await build({ logLevel: 'error', build: { outDir, emptyOutDir: false } });
const server = await preview({ build: { outDir }, preview: { port: 4222, strictPort: true }, logLevel: 'error' });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
const wait = ms => new Promise(r => setTimeout(r, ms));
try {
  const page = await browser.newPage();
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  const shot = async n => { if (shots) { await wait(500); await page.screenshot({ path: `${shots}/${n}.png` }); } };
  const click = async (text, scope = 'body') => {
    const h = await page.evaluateHandle((t, s) => [...document.querySelectorAll(`${s} button, ${s} summary`)].filter(b => b.getClientRects().length).reverse().find(b => b.textContent.trim() === t || b.getAttribute('aria-label') === t), text, scope);
    assert(h.asElement(), `no button "${text}"`);
    await h.asElement().click();
    await wait(120);
  };
  const body = () => page.$eval('main', e => e.textContent);
  const field = async (label, value) => {
    const h = await page.evaluateHandle(l => [...document.querySelectorAll('dialog .field')].find(f => f.querySelector('span').textContent.startsWith(l)).querySelector('input,select,textarea'), label);
    await h.evaluate((e, v) => { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }, value);
    await wait(50);
  };
  const ring = name => page.$eval(`[aria-label^="${name}:"]`, e => e.getAttribute('aria-label'));
  const day = n => page.evaluate(k => { const d = new Date(); d.setDate(d.getDate() + k); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }, n);

  await page.setViewport({ width: 1360, height: 900 });
  await page.goto('http://localhost:4222/#fitness');
  await page.waitForSelector('.hello, .app'); await oneBoard(page);
  await page.waitForSelector('.page-head');
  await page.evaluate(() => { location.hash = 'fitness'; });
  await wait(200);

  // Logging fills the rings.
  await page.click('[aria-label^="Steps:"]');
  await field('Steps', '8500');
  await click('Save', 'dialog');
  assert.match(await ring('Steps'), /8,500 of 8,000. Target reached/);
  await page.click('[aria-label^="Calories:"]');
  await field('What did you eat', 'Porridge'); await field('Calories', '350');
  await click('Save', 'dialog');
  assert.match(await ring('Calories'), /350 of 2,200. 1,850 left/);
  await page.click('[aria-label^="Sleep:"]');
  await field('Went to bed', '23:00'); await field('Woke up', '06:30');
  await click('Good', 'dialog'); await click('Save', 'dialog');
  assert.match(await ring('Sleep'), /7h 30m of 8h/);

  // Details about the person turn into calories to eat, and a goal turns into a forecast.
  await click('Add my details');
  await field('Height (feet)', '5'); await field('and inches', '8'); await field('Weight today', '70'); await field('Year you were born', '1990'); await field('Sex', 'female');
  await click('Save', 'dialog');
  assert.match(await body(), /Expected to burn.*To eat.*Left to eat/);
  assert.doesNotMatch(await ring('Calories'), /of 2,200/);
  await shot('calories-today');

  // A plan for every day, then a run that ticks today off and shows on the calendar.
  await click('Plan', '.fit nav');
  await click('New plan');
  await click('Run better', 'dialog');
  for (const d of await page.$$('.fit-dow button[aria-pressed=false]')) await d.click();
  await field('Training for', '10');
  await shot('plan-form');
  await click('Make this plan');
  assert.match(await body(), /10 km plan.*days to go/);
  const boxes = () => page.$$eval('.fit-session .tick', l => l.filter(x => x.checked).length);
  assert.equal(await boxes(), 0);
  await click('Log'); await click('Workout', '.menu');
  await field('Distance', '5'); await field('Time taken', '30:30');
  await click('Save', 'dialog');
  assert.equal(await boxes(), 1, 'the run ticked today off');
  assert.match(await body(), /Ticked by Run/);
  await shot('plan-real');

  // The plan can be renamed, moved to other days and given another finish, and a change can be undone.
  const planned = () => page.$$eval('.fit-session .todo-text', l => l.length);
  await click('10 km plan', 'main');
  await field('Name', 'Spring 10K');
  await click('Save', 'dialog');
  assert.match(await body(), /Spring 10K/);
  await (await page.$('#' + (await page.$eval('section[id^=rec-]', e => e.id)) + ' h2')).click({ button: 'right' });
  await wait(120);
  await click('Edit or rename', '.menu');
  for (const n of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']) await click(n, 'dialog');
  await field('Date of the event', await day(70));
  await shot('plan-edit');
  if (shots) { await page.setViewport({ width: 390, height: 1100 }); await shot('phone-plan-edit'); await page.setViewport({ width: 1360, height: 900 }); }
  assert.match(await page.$eval('dialog', e => e.textContent), /What you have done stays.*still to come are replaced/);
  await click('Save', 'dialog');
  assert.match(await body(), /Spring 10K.*70days to go/);
  assert(await planned() <= 3, 'fewer days a week');
  await click('Undo');
  assert.doesNotMatch(await body(), /70days to go/);
  assert.equal(await boxes(), 1, 'the finished run is still ticked');

  // Night shifts added to the calendar: the plan offers to move, and the days are then free.
  const goTo = async h => { await page.evaluate(x => { location.hash = x; }, h); await wait(300); };
  const was = await page.evaluate(() => location.hash);
  await goTo('home');
  await click('Add shifts', 'main');
  for (const [l, v] of [['Name', 'Night shift'], ['Starts', '21:00'], ['Ends', '07:00'], ['First day', await day(1)], ['Days in a row', '2']]) await field(l, v);
  await (await page.$('dialog [role=switch]')).click();
  await wait(100);
  await click('Add', 'dialog');
  if (await page.$('dialog')) await page.keyboard.press('Escape');
  await wait(150);
  await goTo(was);
  await click('Plan', '.fit nav');
  assert.match(await body(), /Move \d+ sessions clear of your night shifts\?.*would move to another day that week/);
  await shot('nights-ask');
  await click('Move them');
  assert.doesNotMatch(await body(), /clear of your night shifts/);
  await click('Week 3, 0 of', 'main').catch(() => page.$$eval('.fit-path button', l => l[2].click()));
  await wait(150);
  assert.match(await body(), /Night shifts and rest: (\w{3}, ){2}\w{3}\./);
  await shot('nights-moved');

  // A goal that is already within reach ticks itself off when it happens.
  await click('Goals', '.fit nav');
  await click('New goal');
  await field('I want to', 'weight'); await field('Weight', '66'); await field('By', await day(90));
  await click('Save', 'dialog');
  assert.match(await body(), /90days to go/);
  await click('Calories', '.fit nav');
  assert.match(await body(), /Weight forecast.*If you eat to the daily calories.*You would reach 66 kg/);
  await click('Goals', '.fit nav');
  await click('New goal');
  await field('I want to', 'pace'); await field('In a time of', '31:00');
  await click('Save', 'dialog');
  assert.match(await body(), /Reached today/);

  // Hevy.
  const csv = join(mkdtempSync(join(tmpdir(), 'hevy-')), 'workouts.csv');
  const when = async n => { const [y, m, d] = (await day(n)).split('-'); return `${+d} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]} ${y}`; };
  const [a, b] = [await when(-9), await when(-2)];
  writeFileSync(csv, `"title","start_time","end_time","description","exercise_title","superset_id","exercise_notes","set_index","set_type","weight_kg","reps","distance_km","duration_seconds","rpe"\n` +
    [[a, 60], [b, 62.5]].flatMap(([d, kg]) => [0, 1, 2].map(i => `"Legs","${d}, 18:00","${d}, 19:00","","Squat (Barbell)",,"",${i},"normal",${kg},10,,,`)).join('\n'));
  await click('Import from Hevy');
  await (await page.$('dialog input[type=file]')).uploadFile(csv);
  await wait(200);
  assert.match(await page.$eval('dialog', e => e.textContent), /2 workouts.*2 new/);
  await click('Import', 'dialog');
  await click('Workouts', '.fit nav');
  assert.match(await body(), /From Hevy/);

  // The plan and the goal count down on their own page too.
  await page.evaluate(() => { location.hash = 'countdowns'; });
  await wait(200);
  assert.match(await body(), /Goals and plans.*Spring 10K.*days/);
  await shot('countdowns');

  // Everything above is on the calendar, and survives a reload.
  await page.evaluate(() => { location.hash = 'calendar'; });
  await wait(200);
  assert.match(await body(), /Easy run|Long run/);
  await page.reload();
  await page.waitForSelector('.fit-rings, .grid-month');

  // Removing everything and looking at the examples.
  const fresh = await browser.createBrowserContext();
  const p2 = await fresh.newPage();
  p2.on('pageerror', e => errors.push(String(e)));
  p2.on('console', m => m.type() === 'error' && errors.push(m.text()));
  const on = async (fn, ...x) => p2.evaluate(fn, ...x);
  const press = async (t, s = 'body') => { assert(await on((t2, s2) => { const b2 = [...document.querySelectorAll(`${s2} button`)].filter(x => x.getClientRects().length).find(x => x.textContent.trim() === t2); b2?.click(); return !!b2; }, t, s), `no "${t}"`); await wait(150); };
  await p2.setViewport({ width: 1360, height: 1000 });
  await p2.goto('http://localhost:4222/');
  await p2.waitForSelector('.hello');
  await on(() => { location.hash = 'fitness'; });
  await wait(200);
  await press('Show me examples');
  for (const [w, h, name] of [[1360, 1000, 'desk'], [390, 844, 'phone']]) {
    await p2.setViewport({ width: w, height: h, isMobile: w < 500, hasTouch: w < 500, deviceScaleFactor: 1 });
    await wait(200);
    for (const t of ['Today', 'Workouts', 'Plan', 'Goals', 'Calories', 'Body', 'Sleep']) {
      await press(t, '.fit nav');
      assert(await on(() => document.querySelector('main').scrollWidth <= innerWidth), `${t} is too wide at ${w}`);
      if (shots) { await wait(450); const full = await on(() => document.querySelector('main').scrollHeight); await p2.setViewport({ width: w, height: Math.min(2600, full + 140), isMobile: w < 500, hasTouch: w < 500 }); await wait(150); await p2.screenshot({ path: `${shots}/${name}-${t}.png` }); await p2.setViewport({ width: w, height: h, isMobile: w < 500, hasTouch: w < 500 }); await wait(100); }
    }
  }
  // One exercise in full. Streets are only fetched when asked for; the test answers in place of the map server.
  const asked = [];
  await p2.setRequestInterception(true);
  p2.on('request', r => { if (r.url().includes('openstreetmap')) { asked.push(r.url()); void r.respond({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><path d="M0 90h256M120 0v256" stroke="#fff" stroke-width="9"/><path fill="none" stroke="#bbb" d="M0 0h256v256H0z"/></svg>' }); } else void r.continue(); });
  for (const [w, h, name] of [[1360, 1000, 'desk'], [390, 844, 'phone']]) {
    await p2.setViewport({ width: w, height: h, isMobile: w < 500, hasTouch: w < 500 });
    await p2.waitForSelector('.fit nav');
    await wait(300);
    await press('Workouts', '.fit nav');
    await on(() => document.querySelector('.fit-shape').parentElement.querySelector('.todo-text').click());
    await wait(300);
    const text = await on(() => document.querySelector('.fit-view').textContent);
    assert.match(text, /Distance.*Moving time.*Average pace.*Pace.*Heart rate.*Height.*Each kilometre.*Fastest parts/);
    assert(await on(() => document.querySelector('main').scrollWidth <= innerWidth), `an exercise is too wide at ${w}`);
    if (name === 'desk') {
      assert.equal(asked.length, 0, 'nothing is fetched until asked');
      if (shots) await p2.screenshot({ path: `${shots}/desk-route-plain.png` });
      await press('Show streets', '.fit-view');
      await wait(300);
      assert(asked.length > 3 && asked.length < 60, `${asked.length} tiles`);
      assert.match(await on(() => document.querySelector('.fit-view').textContent), /© OpenStreetMap contributors/);
      await on(() => document.querySelector('[aria-label=Closer]').click());
      await p2.hover('.fit-track-chart .fit-chart');
      await wait(200);
      assert(await on(() => !!document.querySelector('.fit-map .here')), 'the chart points at the map');
    }
    if (shots) { await p2.setViewport({ width: w, height: 2400, isMobile: w < 500, hasTouch: w < 500 }); await wait(400); await p2.screenshot({ path: `${shots}/${name}-exercise.png` }); }
  }
  await press('Back', '.fit-view');

  await on(() => { location.hash = 'home'; });
  await wait(300);
  if (shots) { await p2.setViewport({ width: 390, height: 1900 }); await p2.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]); await wait(500); await p2.screenshot({ path: `${shots}/phone-home.png` }); }
  await on(() => { location.hash = 'fitness'; });
  await wait(200);
  await press('Remove the examples');
  assert.match(await on(() => document.querySelector('main').textContent), /Nothing here yet/);
  assert.deepEqual(errors, []);
  console.log('ok');
} finally {
  await browser.close();
  await server.close();
}
