// Comparing runs, lifts and months, and strength beside a running plan, in Chrome. The weather service is a stand-in. Run: node tests/browser/compare.mjs [folder for screenshots]
import { build, preview } from 'vite';
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';

const shots = process.argv[2], PORT = 4299;
process.env.VITE_SUPABASE_URL = ''; process.env.VITE_WEATHER = 'on';
const outDir = '/tmp/life-dashboard-compare-test';
await build({ logLevel: 'error', build: { outDir, emptyOutDir: true } });
const server = await preview({ build: { outDir }, preview: { port: PORT, strictPort: true }, logLevel: 'error' });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [], asked = [], wait = ms => new Promise(r => setTimeout(r, ms));
const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const made = [], add = (id, kind, data) => made.push({ id, kind, data });
const run = (n, km, perKm, hr) => {
  add(`garmin:${-n}`, 'fit-workout', { title: 'Morning run', sport: 'run', day: day(n), time: '09:30', minutes: (km * perKm) / 60, km, kcal: Math.round(km * 72), hr, notes: '', exercises: [], source: 'garmin' });
  const secs = Array.from({ length: Math.floor(km) }, (_, i) => perKm + [-4, 2, 5, 3, -3, -6][i % 6]);
  add(`track:${-n}`, 'fit-track', { line: '_p~iF~ps|U_ulLnnqC', t: [0, 60], d: [0, 160], alt: null, hr: [120, hr], splits: secs.map(s => ({ km: 1, secs: s, up: 2, hr })), best: {}, moving: Math.round(km * perKm), up: 41, down: 41, hrMax: hr + 18, cadence: 150 + Math.round((420 - perKm) / 6) });
};
run(-1, 5.2, 348, 151); run(-4, 4, 372, 148); run(-8, 6.4, 380, 150); run(-12, 3.2, 365, 149); run(-31, 5, 381, 160); run(-38, 5.4, 388, 162); run(-45, 4.8, 384, 161); run(-95, 5.1, 401, 166);
for (let i = 0; i < 60; i++) {
  add(`steps:${day(-i)}`, 'fit-steps', { day: day(-i), steps: i < 28 ? 8600 + (i % 5) * 120 : 7400 + (i % 4) * 90, source: 'garmin' });
  add(`sleep:${day(-i)}`, 'fit-sleep', { day: day(-i), bed: null, wake: null, minutes: i === 1 ? 485 : i < 28 ? 402 + (i % 3) * 8 : 432 + (i % 3) * 6, quality: null, notes: '', source: 'garmin' });
}
[[-2, 82.5], [-9, 80], [-33, 75], [-40, 75], [-60, 72.5]].forEach(([n, kg], i) => add(`gym${i}`, 'fit-workout', { title: 'Upper body', sport: 'strength', day: day(n), time: '18:00', minutes: 50, km: null, kcal: 280, hr: null, notes: '', source: 'hevy', exercises: [{ name: 'Bench Press (Barbell)', sets: [{ kg, reps: 6 }, { kg, reps: 5 }] }, { name: 'Lat Pulldown (Cable)', sets: [{ kg: 55 - i, reps: 10 }] }] }));
add('plan', 'fit-plan', { name: 'Spring half marathon', aim: 'run', start: day(0), end: day(120), raceKm: 21.1, fixedEnd: true, weekdays: [0, 2, 5], time: null, onCalendar: false, remind: false, notes: [] });
const monday = (new Date().getDay() + 6) % 7;
for (let w = 1; w < 5; w++) [[0, 'Easy run', 'easy', 5], [2, 'Intervals', 'hard', 5], [5, 'Long run', 'long', 9]].forEach(([d, title, effort, km]) => add(`s${w}${d}`, 'fit-session', { plan: 'plan', week: w, day: day(7 * w - monday + d), time: null, title, sport: 'run', effort, note: '', km, minutes: null, exercises: [], done: false, skipped: false }));
try {
  const page = await browser.newPage();
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  await page.setRequestInterception(true);
  page.on('request', r => {
    const u = new URL(r.url());
    if (!/open-meteo\.com$/.test(u.hostname)) return r.continue();
    if (!u.searchParams.has('start_date')) return r.respond({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ current: { temperature_2m: 6, apparent_temperature: 4, weather_code: 3, is_day: 1, wind_speed_10m: 8 }, hourly: { time: [Date.now() / 1e3], temperature_2m: [6], weather_code: [3], is_day: [1], precipitation_probability: [0] }, daily: { time: [Date.now() / 1e3], weather_code: [3], temperature_2m_max: [8], temperature_2m_min: [2], sunrise: [0], sunset: [1], precipitation_probability_max: [0] } }) });
    asked.push(u);
    const windy = u.searchParams.get('start_date') !== day(-1);
    return r.respond({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ hourly: { time: Array(24).fill('x'), temperature_2m: Array(24).fill(8), wind_speed_10m: Array(24).fill(windy ? 19 : 6), precipitation: Array(24).fill(0) } }) });
  });
  const shot = async n => { if (shots) { await wait(600); await page.screenshot({ path: `${shots}/${n}.png` }); } };
  const text = sel => page.$eval(sel, e => e.textContent);
  const click = async (t, scope = 'body') => {
    const h = await page.evaluateHandle((x, s) => [...document.querySelectorAll(`${s} button, ${s} summary`)].filter(b => b.getClientRects().length).find(b => b.textContent.trim() === x || b.getAttribute('aria-label') === x), t, scope);
    assert(h.asElement(), `no button "${t}"`); await h.asElement().click(); await wait(150);
  };
  const wide = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: shots ? 2 : 1 });
  await page.goto(`http://localhost:${PORT}/`);
  await page.waitForSelector('.think, .hello');
  await page.evaluate(list => new Promise((ok, no) => {
    const o = indexedDB.open('life-dashboard'); o.onerror = no;
    o.onsuccess = () => { const db = o.result, tx = db.transaction([...db.objectStoreNames], 'readwrite'), s = tx.objectStore('records'), n = Date.now(); list.forEach((r, i) => s.put({ ...r, createdAt: n + i, updatedAt: n + i, deletedAt: null, dirty: 1 })); tx.oncomplete = ok; tx.onerror = no; };
  }), made);
  await page.reload();
  await page.evaluate(() => { location.hash = 'fitness'; });
  await page.waitForSelector('.fit-work');

  // A run is set beside earlier ones of its length, with the reasons sorted by which way they push.
  await page.evaluate(() => [...document.querySelectorAll('.fit-work .todo-text')].find(b => b.textContent === 'Morning run').click());
  await page.waitForFunction(() => /Open-Meteo/.test(document.querySelector('.fit-against')?.textContent ?? ''));
  const said = await text('.fit-against');
  assert.match(said, /your last \d runs like it/); assert.match(said, /\d+ seconds a km quicker/); assert.match(said, /fewer heartbeats/);
  assert.match(said, /Likely why it was quicker.*slept 8h 5m.*wind was 6 mph, against 19 mph/);
  assert.match(said, /working the other way.*less hard/);
  // The weather service hears the town and the day, and nothing about where he ran.
  assert(asked.length >= 3); assert(asked.every(u => u.searchParams.get('latitude') === '55.95206' && !u.search.includes('38.5')));
  assert(asked.some(u => u.hostname.startsWith('archive')) === asked.some(u => (Date.now() - new Date(u.searchParams.get('start_date'))) / 864e5 > 61));
  await page.evaluate(() => document.querySelector('.fit-against').scrollIntoView({ block: 'center' }));
  await shot('pc-run-compared');
  await click('Runs compared with'); await page.click('.fit-against .line button'); await wait(200);
  assert.notEqual(await text('.fit-against'), said);
  await click('Back');

  // Lifts against the last time.
  await page.evaluate(() => [...document.querySelectorAll('.fit-work .todo-text')].find(b => b.textContent === 'Upper body').click()); await wait(200);
  assert.match(await text('.fit-against'), /Bench Press \(Barbell\)Best yet99 kg96 kg96 kg/);
  await click('Back');

  // Months against months.
  await click('Compare', '.fit-tabs');
  assert.match(await text('.fit-top'), /Better than the four weeks before/);
  const row = name => page.evaluate(n => [...document.querySelectorAll('.fit-changes > li')].find(l => l.querySelector('span').textContent === n)?.textContent, name);
  assert.match(await row('Steps'), /Better/); assert.match(await row('Sleep'), /Worse/); assert.match(await row('Running fitness, estimated'), /Better/);
  await page.evaluate(() => [...document.querySelectorAll('.fit-changes > li > button')].find(b => b.textContent.startsWith('Running fitness')).click()); await wait(200);
  assert.match(await row('Running fitness, estimated'), /Fewer is fitter/); assert(await page.$('.fit-more polyline'));
  await shot('pc-compare');
  await click('Last year', '.fit-compare-head');
  assert.match(await text('.fit-top'), /Too little was logged this time last year/);

  // Strength beside the running plan, clear of the runs and of the days before hard ones.
  await click('Plan', '.fit-tabs');
  assert.match(await text('.fit-tipbox'), /Add strength beside Spring half marathon\? Thu and Sun would suit/);
  await shot('pc-strength-offer');
  await click('Choose the days');
  assert.deepEqual(await page.$$eval('dialog .fit-dow [aria-pressed=true]', l => l.map(b => b.textContent)), ['Thu', 'Sun']);
  await click('Make this plan', 'dialog').catch(async () => page.click('dialog .btn.primary')); await wait(300);
  assert(!(await page.$$eval('.fit-tipbox', l => l.map(e => e.textContent).join())).includes('Add strength'));
  assert.match(await text('main'), /Strength beside Spring half marathon/);

  // On Home, and on a phone.
  await page.evaluate(() => { location.hash = 'home'; }); await page.waitForSelector('[data-tab=health]'); await page.click('[data-tab=health]'); await wait(200);
  assert.match(await text('.fit-changed'), /What changed.*(Better|Worse)/);
  await shot('pc-home-health');
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: shots ? 3 : 1, isMobile: true, hasTouch: true });
  await page.waitForSelector('[data-tab=health]'); await page.click('[data-tab=health]'); await wait(200);
  await page.click('[aria-label="Open what changed"]'); await page.waitForSelector('.fit-top');
  assert(await wide(), 'the page is wider than the phone');
  await shot('phone-compare');
  await click('Workouts', '.fit-tabs');
  await page.evaluate(() => [...document.querySelectorAll('.fit-work .todo-text')].find(b => b.textContent === 'Morning run').click()); await wait(300);
  await page.evaluate(() => document.querySelector('.fit-against').scrollIntoView({ block: 'start' }));
  assert(await wide(), 'the run is wider than the phone');
  await shot('phone-run-compared');
  assert.deepEqual(errors, []);
  console.log('Comparisons work');
} finally { await browser.close(); await server.close(); }
