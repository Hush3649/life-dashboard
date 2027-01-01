// The fitness page in Chrome, built without a server so that it opens with no sign-in. Run: node tests/browser/fitness.mjs [folder for screenshots]
import { build, preview } from 'vite';
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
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

  // A plan for every day, then a run that ticks today off and shows on the calendar.
  await click('Plan', '.fit nav');
  await click('New plan');
  await click('Run better', 'dialog');
  for (const d of await page.$$('.fit-dow button[aria-pressed=false]')) await d.click();
  await field('Training for', '10');
  await shot('plan-form');
  await click('Make this plan');
  assert.match(await body(), /10 km plan/);
  const boxes = () => page.$$eval('.fit-session .tick', l => l.filter(x => x.checked).length);
  assert.equal(await boxes(), 0);
  await click('Log'); await click('Workout', '.menu');
  await field('Distance', '5'); await field('Time taken', '30:30');
  await click('Save', 'dialog');
  assert.equal(await boxes(), 1, 'the run ticked today off');
  assert.match(await body(), /Ticked by Run/);
  await shot('plan-real');

  // A goal that is already within reach ticks itself off when it happens.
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
    for (const t of ['Today', 'Workouts', 'Plan', 'Goals', 'Food', 'Body', 'Sleep']) {
      await press(t, '.fit nav');
      assert(await on(() => document.querySelector('main').scrollWidth <= innerWidth), `${t} is too wide at ${w}`);
      if (shots) { await wait(450); const full = await on(() => document.querySelector('main').scrollHeight); await p2.setViewport({ width: w, height: Math.min(2600, full + 140), isMobile: w < 500, hasTouch: w < 500 }); await wait(150); await p2.screenshot({ path: `${shots}/${name}-${t}.png` }); await p2.setViewport({ width: w, height: h, isMobile: w < 500, hasTouch: w < 500 }); await wait(100); }
    }
  }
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
