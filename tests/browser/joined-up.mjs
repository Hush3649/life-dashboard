// What joins the pages up: tasks on Home, today's three, goals that fill by themselves, offers on empty pages, food and savings. Run: node tests/browser/joined-up.mjs [folder for screenshots]
import { createServer } from 'vite';
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import { oneBoard } from './one-board.mjs';

const shots = process.argv[2];
process.env.VITE_SUPABASE_URL = '';
const server = await createServer({ server: { port: 4291, strictPort: true }, logLevel: 'error' });
await server.listen();
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
const wait = ms => new Promise(r => setTimeout(r, ms));
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', e => errors.push(e.stack ?? String(e)));
  page.on('console', m => m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text()) && errors.push(m.text()));
  const shot = async (n, sel) => { if (shots) { await wait(400); await (sel ? await page.$(sel) : page).screenshot({ path: `${shots}/${n}.png` }); } };
  const click = async (text, within = 'body') => {
    const h = await page.evaluateHandle((t, w) => [...document.querySelectorAll(`${w} button, ${w} label`)].filter(b => b.getClientRects().length).reverse().find(b => b.textContent.trim() === t || b.getAttribute('aria-label') === t), text, within);
    assert(h.asElement(), `no button "${text}"`);
    await h.asElement().click();
    await wait(150);
  };
  const text = sel => page.$eval(sel, e => e.innerText.replace(/\s+/g, ' '));
  const go = async id => { await page.evaluate(p => window.go(p), id); await wait(250); };
  const fits = async () => assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && [...document.querySelectorAll('.three, .tasks-card, .brief, .offers, .measured, .rc-bare')].every(e => e.scrollWidth <= e.clientWidth + 1)), 'nothing spills out');

  await page.setViewport({ width: 1360, height: 1500 });
  await page.goto('http://localhost:4291/');
  await page.waitForSelector('.hello'); await oneBoard(page);
  await page.waitForSelector('.brief');
  await page.evaluate(async () => {
    const { put } = await import('/src/core/store.ts'), { addDays, today } = await import('/src/core/dates.ts');
    window.go = (await import('/src/core/nav.ts')).go;
    const t = today.value, now = Date.now();
    const todo = (id, text, more = {}) => put('todo', id, { text, notes: '', done: false, doneAt: null, starred: false, due: null, list: null, subtasks: [], movedAt: now, order: id, ...more });
    todo('t1', 'Ring the pension helpline', { due: t }); todo('t2', 'Order a new bin bag holder', { starred: true });
    ['Sell the old desk', 'Back up the photos', 'Descale the kettle', 'Sort the cupboard under the stairs', 'Cancel the magazine'].forEach((x, i) => todo(`u${i}`, x));
    put('goal', 'g1', { title: 'Save for a car', why: '', area: null, start: t, target: null, done: false, doneAt: null, order: 'a' });
    put('goal', 'g2', { title: 'Travel to Peru', why: '', area: null, start: t, target: null, done: false, doneAt: null, order: 'b' });
    put('fin-account', 'pot', { name: 'Car', type: 'savings', balance: 32000, balanceDay: t });
    put('subscription', 's1', { name: 'Home Insurance Co', type: 'bill', price: 12000, day: addDays(t, 40), repeat: { every: 1, unit: 'year' }, method: '', auto: true, paidTo: null, category: 'bills', site: '', ended: null, notes: '', was: [], shop: null });
    put('google-event', 'b1', { title: 'Birthday of a friend', notes: '', place: '', link: '', cal: 'c', calName: 'Birthdays', colour: '', at: [[addDays(t, 20), null, null, null]] });
    put('wish', 'w1', { name: 'Tent', price: 20000, priority: 1, link: '', notes: '', bought: false, boughtAt: null, keptAt: null, order: 'a' });
    put('recipe', 'r1', { title: 'Chilli', ingredients: [], steps: [], link: '', notes: '', serves: 4, minutes: 40, photo: null, favourite: false, cookedAt: null });
  });
  await wait(300);

  // Home says each thing once: what the briefing has is not in the To do card.
  const card = '.tasks-card';
  assert.match(await text(card), /What today needs is in the briefing.*Starred 1 Order a new bin.*No date yet 5/);
  assert.doesNotMatch(await text(card), /pension helpline/);
  // With that off, every kind of task is there, and picking one puts it in three places.
  await page.evaluate(async () => (await import('/src/core/settings.ts')).setSetting('homeOnce', false));
  await wait(200);
  assert.match(await text(card), /Due this week 1 Ring the pension helpline Today.*Starred 1 Order a new bin.*No date yet 5/);
  assert.match(await text('.brief-tasks'), /Ring the pension helpline due today/);
  await click('Pick what matters most today', card);
  await shot('picking', card);
  await click('Pick Ring the pension helpline', card);
  assert.match(await text('.brief-tasks'), /0 of 1 done Ring the pension helpline/);
  await click('Pick two more', card);
  await page.type(`${card} .add-bar input`, 'Water the plants');
  await page.keyboard.press('Enter');
  await wait(150);
  await click('Done: Water the plants', '.brief-tasks').catch(() => page.click('.brief-tasks [aria-label="Done: Water the plants"]'));
  await wait(150);
  assert.match(await text(card), /1 of 2 done/);
  await shot('home'); await shot('tasks-card', card); await fits();

  // Goals: the pot is offered, asks how much, and then fills the goal.
  await go('goals');
  await shot('goals');
  await page.click('#rec-g1 .path-flip'); await wait(100);
  await click('Yes', '#rec-g1');
  await page.type('dialog input[inputmode=decimal]', '800');
  await shot('measure');
  await click('Save', 'dialog');
  assert.match(await text('#rec-g1'), /40% .*£320.* of £800.* in Car/);
  await shot('goal-filled', '#rec-g1');
  await wait(1700);
  assert.match(await text('.level-card'), /1 task today, \+5 XP/);

  // Empty pages.
  await go('renewals');
  await click('Add Home Insurance Co');
  assert.match(await text('.rn'), /Home Insurance Co/);
  await go('countdowns');
  await shot('countdowns');
  await click('Add Birthday of a friend');
  assert.equal(await page.$('.offers'), null);
  await go('bucket');
  await click('No thanks to Travel to Peru');
  assert.equal(await page.$('.offers'), null);

  // A recipe with nothing in it, eaten; and a wish saved for.
  await go('recipes');
  assert.match(await text('.rc-bare'), /Chilli has no ingredients/);
  await shot('recipes');
  await click('Chilli 40 min, Serves 4, 0 ingredients').catch(() => page.click('.rc-card button'));
  await wait(200);
  await click('I ate this');
  await page.type('dialog input[max="9999"]', '520');
  await shot('eat');
  await click('Add to food log');
  assert.match(await text('.rc-view'), /520 kcal a serving/);
  await go('wishlist');
  await click('Save for this', '.wish');
  assert.match(await text('.wish'), /£0.* of £200.* saved/);
  await shot('wishlist');

  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await page.reload(); // turning into a phone reloads the page anyway
  await page.waitForSelector('.wish');
  await page.evaluate(async () => { window.go = (await import('/src/core/nav.ts')).go; });
  for (const p of ['home', 'goals', 'recipes', 'wishlist']) { await go(p); await fits(); await shot(`phone-${p}`); }
  await go('home'); await shot('phone-card', card); await shot('phone-brief', '.brief');
  assert.deepEqual(errors, []);
  console.log('joined up: all good');
} catch (e) { console.log(errors.slice(0, 2).join('\n')); throw e;
} finally { await browser.close(); await server.close(); }
process.exit(0);
