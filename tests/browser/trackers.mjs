// Own trackers, questions in search, and the inbox order. Run: node tests/browser/trackers.mjs [folder for screenshots]
import { createServer } from 'vite';
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import { oneBoard } from './one-board.mjs';

const shots = process.argv[2], PORT = 4275;
process.env.VITE_SUPABASE_URL = '';
const server = await createServer({ server: { port: PORT, strictPort: true, hmr: false }, logLevel: 'error' });
await server.listen();
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [], wait = ms => new Promise(r => setTimeout(r, ms));
try {
  const page = await browser.newPage();
  page.on('pageerror', e => errors.push(String(e)));
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto(`http://localhost:${PORT}/`);
  await page.waitForSelector('.app', { timeout: 60000 }); await oneBoard(page); await page.waitForSelector('.app');
  await page.evaluate(async () => {
    (await import('/src/pages/finance/examples.ts')).addFinanceExamples();
    const D = await import('/src/core/dates.ts'), F = await import('/src/pages/fitness/data.ts'), T = await import('/src/pages/todo/data.ts'), N = await import('/src/pages/notes/data.ts'), t = D.today.value;
    window.K = await import('/src/pages/trackers/data.ts'); window.addDays = D.addDays; window.t = t;
    window.go = (await import('/src/core/nav.ts')).go;
    for (let i = 0; i < 10; i++) { F.logSleep(D.addDays(t, -i), { minutes: 420 }); F.logSteps(D.addDays(t, -i), 8000); }
    F.workouts.add({ title: 'Run', sport: 'run', day: D.addDays(t, -2), time: null, minutes: 30, km: 5, kcal: null, hr: null, notes: '', exercises: [], source: 'manual' });
    T.addTodo('Ring the dentist', { due: t }); T.addTodo('Renew the MOT', { due: D.addDays(t, 20) });
    N.addQuick('An older thought');
  });
  const text = sel => page.$eval(sel, e => e.innerText.replace(/\s+/g, ' ').trim());
  const click = async (name, within = 'main') => {
    const h = await page.evaluateHandle((n, w) => [...document.querySelectorAll(`${w} button`)].filter(b => b.getClientRects().length).find(b => b.textContent.trim() === n || b.getAttribute('aria-label') === n), name, within);
    assert(h.asElement(), `no button "${name}" in ${within}`);
    await h.asElement().click(); await wait(200);
  };
  const shot = async n => { if (shots) { await wait(400); await page.screenshot({ path: `${shots}/${n}.png` }); } };
  const go = async id => { await page.evaluate(x => window.go(x), id); await wait(300); };

  // A new tracker, made by hand.
  await go('trackers');
  await click('Tracker');
  await page.type('dialog input[placeholder=Mood]', 'Coffee'); await page.type('dialog input[placeholder=cups]', 'cups'); await page.type('dialog input[inputmode=decimal]', '3');
  await page.evaluate(() => [...document.querySelectorAll('dialog .toggle')].find(e => e.textContent.includes('Add up each day')).querySelector('input, button').click());
  await shot('tracker-new'); await click('Save', 'dialog');
  // Two on one day are added up. Words that are not a number are turned away.
  const add = async v => { await page.type('.trk-write input', v); await page.keyboard.press('Enter'); await wait(150); };
  await add('2'); await add('1');
  assert.match(await text('.trk'), /3 cups Today/);
  await add('lots'); assert.match(await text('.trk'), /needs to be a number/);
  assert.equal(await page.evaluate(() => K.entries.all.length), 2);
  for (let i = 0; i < 4; i++) await page.keyboard.press('Backspace');
  // The other kinds.
  for (const n of ['Mood', 'Took my vitamins', 'Good thing today']) await page.evaluate(x => [...document.querySelectorAll('.hab-ideas button')].find(b => b.textContent.includes(x)).click(), n), await wait(150);
  await page.evaluate(() => {
    const id = n => K.trackers.all.find(r => r.data.name === n).id;
    for (let i = 1; i < 28; i++) { const day = addDays(t, -i); if (i % 4) K.entries.add({ tracker: id('Mood'), day, value: 1 + (i * 7) % 5, text: '' }); if (i % 5) K.entries.add({ tracker: id('Took my vitamins'), day, value: i % 3 ? 1 : 0, text: '' }); if (i % 2) K.entries.add({ tracker: id('Coffee'), day, value: 1 + i % 4, text: '' }); }
    K.entries.add({ tracker: id('Good thing today'), day: addDays(t, -1), value: null, text: 'A robin sat on the spade while I was still digging.' });
  });
  await wait(200);
  await page.evaluate(() => [...document.querySelectorAll('[aria-label="Took my vitamins"] button')][0].click()); await wait(100);
  await page.evaluate(() => [...document.querySelectorAll('[aria-label="Took my vitamins"] button')][1].click()); await wait(100);
  assert.deepEqual(await page.evaluate(() => K.entriesOf(K.trackers.all.find(r => r.data.name === 'Took my vitamins').id).filter(e => e.data.day === t).map(e => e.data.value)), [0], 'one answer a day');
  await shot('trackers');
  await click('Mood'); await shot('tracker-open'); assert(await page.$('dialog .fit-chart svg')); await click('Done', 'dialog');
  // On Home: a card, and the daily question.
  await go('home'); assert(await page.$('[data-card^="pin:trackers:"]'), 'a card on Home'); assert.match(await text('.checkins'), /Mood today\?/);

  // Questions in search.
  const ask = async q => {
    await page.keyboard.down('Control'); await page.keyboard.press('k'); await page.keyboard.up('Control'); await page.waitForSelector('dialog[open] .search-box input'); await wait(60);
    if (q) await page.type('.search-box input', q); await wait(120);
    return page.$$eval('.hits .said', l => l.map(e => `${e.querySelector('span').textContent} | ${e.querySelector('small').textContent}`));
  };
  const shut = async () => { await page.keyboard.press('Escape'); await wait(150); };
  const cases = [
    ['how much did i spend last month', /^£[\d,.]+ spent last month \| \d+ payments/], ['spent on groceries last month', /groceries/], ['netflix', /at Netflix/], ['when is my next pay day', /^Next pay day: /],
    ['how much do i owe', /owed in total/], ['average sleep last 7 days', /^7h a night/], ['steps yesterday', /^8,000 steps/], ['how far did i run this year', /./], ['when is the mot', /MOT: in 20 days/],
    ['what is due this week', /thing/], ['coffee last 30 days', /^Coffee: [\d.]+ cups/], ['mood 4', /^Write down Mood: 4 of 5/], ['how much is safe to spend', /safe to spend/], ['subscriptions', /a month on subscriptions/],
  ];
  const wrong = [];
  for (const [q, want] of cases) { const got = await ask(q); if (shots) console.log(q.padEnd(34), got.slice(0, 3).join('  //  ')); if (!want.test(got[0] ?? '')) wrong.push(`${q}: ${got[0] ?? await text('.search-box')} ${await page.$eval('.search-box input', e => e.value)} ${errors}`); if (q.startsWith('spent on')) await shot('ask'); await shut(); }
  assert.deepEqual(wrong, []);
  // Ordinary searches give no made-up answers.
  for (const q of ['dentist', 'renew', 'recipes', 'half marathon']) { assert.deepEqual(await ask(q), [], q); await shut(); }
  await ask('mood 4'); await page.keyboard.press('Enter'); await wait(150);
  assert.equal(await page.evaluate(() => K.entriesOf(K.trackers.all.find(r => r.data.name === 'Mood').id).at(-1).data.value), 4);
  await ask(''); await shot('ask-empty'); await shut();
  await ask('netflix'); await page.keyboard.press('Enter'); await wait(400);
  assert.match(await text('main'), /Netflix/); assert.equal(await page.$eval('#fin-expenses', e => e.getAttribute('aria-selected')), 'true');

  // Unread first, and reading one does not move it.
  await go('inbox');
  assert.match(await text('.mail-group h2'), /Not read yet/);
  const first = await text('.mail .mail-title'), n = await page.$$eval('.mail-group:first-of-type .mail', l => l.length);
  await page.click('.mail-actions button'); await wait(150);
  assert.equal(await text('.mail .mail-title'), first); assert.equal(await page.$$eval('.mail-group:first-of-type .mail', l => l.length), n);
  await go('home'); await go('inbox'); assert.equal(await page.$$eval('.mail-group:first-of-type .mail', l => l.length), n - 1);

  await page.setViewport({ width: 412, height: 915 }); await wait(200); await go('trackers'); await shot('trackers-phone');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'nothing sticks out on a phone');
  assert.deepEqual(errors, []);
  console.log('trackers: all good');
} finally { await browser.close(); await server.close(); }
