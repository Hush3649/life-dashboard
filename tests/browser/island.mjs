// The island, life areas on other pages, and To do by area, in Chrome. Run: node tests/browser/island.mjs [folder for screenshots]
import { build, preview } from 'vite';
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';

const shots = process.argv[2];
process.env.VITE_SUPABASE_URL = '';
const outDir = '/tmp/life-dashboard-island-test';
await build({ logLevel: 'error', build: { outDir, emptyOutDir: false } });
const server = await preview({ build: { outDir }, preview: { port: 4251, strictPort: true }, logLevel: 'error' });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
const wait = ms => new Promise(r => setTimeout(r, ms));
const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const AREAS = [['career', 'Career', 'work'], ['health', 'Health and fitness', 'heart'], ['money', 'Money', 'coin'], ['home', 'Home', 'home'], ['people', 'Family and friends', 'people'], ['games', 'Games night', 'star'], ['fun', 'Hobbies and adventures', 'hill']];
const todo = (id, text, at, due = null, order = 1) => ({ id, kind: 'todo', data: { text, notes: '', done: false, doneAt: null, starred: false, due, list: null, at, subtasks: [], movedAt: Date.now(), order } });
const seed = [
  ...AREAS.map(([id, name, icon], i) => ({ id, kind: 'area', data: { name, icon, vision: '', order: i } })),
  { id: 'g1', kind: 'goal', data: { title: 'Run a half marathon', why: '', area: 'health', start: day(-20), target: day(90), done: false, doneAt: null, order: 1 } },
  { id: 'm1', kind: 'milestone', data: { goal: 'g1', title: 'Run 10k without stopping', notes: '', due: day(4), done: false, doneAt: null, steps: [], order: 1 } },
  todo('t1', 'Open the new ISA', 'money', day(0), 1), todo('t2', 'Fix the kitchen shelf', 'home', day(-1), 2), todo('t3', 'Write up the last session', 'games', null, 3), todo('t4', 'Renew library card', null, null, 4), todo('t5', 'Buy running socks', 'g1', null, 5),
  { id: 'r1', kind: 'reminder', data: { text: 'Ring mum', day: day(2), time: null, done: false, on: 'people' } },
];
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(6000);
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  const shot = async n => { if (shots) { await wait(300); await page.screenshot({ path: `${shots}/${n}.png` }); } };
  const click = async text => {
    const h = await page.evaluateHandle(t => [...document.querySelectorAll('button,input[type=checkbox]')].filter(b => b.getClientRects().length).reverse().find(b => b.textContent.trim() === t || b.getAttribute('aria-label') === t), text);
    assert(h.asElement(), `no button "${text}"`);
    await h.asElement().evaluate(b => b.click());
    await wait(120);
  };
  const texts = sel => page.$$eval(sel, l => l.map(e => e.textContent));
  const go = async id => { await page.evaluate(x => { location.hash = x; }, id); await wait(200); };
  const places = async () => Object.fromEntries(await page.$$eval('[data-place]', l => l.map(b => [b.querySelector('span').textContent, b.querySelector('small').textContent])));
  const group = name => page.$$eval('.todo-group', (l, n) => [...(l.find(g => g.getAttribute('aria-label') === n)?.querySelectorAll('.todo-text') ?? [])].map(e => e.textContent), name);
  const overlaps = () => page.$$eval('[data-place]', l => { const b = l.map(e => [e.textContent, e.getBoundingClientRect()]); return b.flatMap(([n, a], i) => b.slice(i + 1).filter(([, c]) => a.left < c.right && c.left < a.right && a.top < c.bottom && c.top < a.bottom).map(([m]) => `${n} / ${m}`)); });

  await page.setViewport({ width: 1236, height: 820 });
  await page.goto('http://localhost:4251/');
  await page.waitForSelector('.banner-add');
  assert.deepEqual(await places(), { Goals: 'level 1', Countdowns: 'add one' });
  await shot('island-empty');
  await page.evaluate(list => new Promise((ok, no) => {
    const o = indexedDB.open('life-dashboard'); o.onerror = no;
    o.onsuccess = () => { const db = o.result, tx = db.transaction([...db.objectStoreNames], 'readwrite'), s = tx.objectStore('records'), n = Date.now(); list.forEach((r, i) => s.put({ ...r, createdAt: n + i, updatedAt: n + i, deletedAt: null, dirty: 1 })); tx.oncomplete = ok; tx.onerror = no; };
  }), seed);
  await page.reload();
  await page.waitForSelector('[data-place=money]');
  assert.deepEqual(await places(), { Career: 'all clear', 'Health and fitness': '1 this week', Money: '1 due today', Home: '1 overdue', 'Family and friends': '1 this week', 'Games night': '1 to do', 'Hobbies and adventures': 'all clear', Goals: 'level 1', 'Run a half marathon': '90 days' });
  assert.deepEqual(await overlaps(), []);
  const inside = () => page.$eval('.banner', el => { const b = el.getBoundingClientRect(); return [...el.querySelectorAll('[data-place]')].filter(x => { const r = x.getBoundingClientRect(); return r.left < b.left || r.right > b.right; }).map(x => x.textContent); });
  await shot('island-desktop');
  assert.deepEqual(await inside(), []);

  // The people say what they stand for, and lead there.
  await click('The builder'); assert.match(await page.$eval('.folk-says', e => e.innerText), /Run a half marathon: 0 of 1 milestone built. Next up, Run 10k/); await shot('island-person');
  await click('The postie'); assert.match(await page.$eval('.folk-says', e => e.innerText), /bag is empty/);
  await click('Close', '.folk-says'); assert.equal(await page.$('.folk-says'), null);
  // The picture moves, and holds still when asked to.
  const still = async () => { const look = () => page.$eval('.banner canvas', c => c.toDataURL()); const a = await look(); await wait(500); return a === await look(); };
  assert.equal(await still(), false);
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]); await wait(300); assert.equal(await still(), true);
  await page.emulateMediaFeatures([]); await wait(200);

  // A task given to a place shows there, and ticking it puts the light out.
  await page.click('[data-place=career]');
  await page.waitForSelector('.area-panel');
  await page.type('.area-panel .add-bar input', 'Book the training'); await page.keyboard.press('Enter'); await page.waitForSelector('.area-panel .line button span');
  assert.deepEqual(await texts('.area-panel .line button span'), ['Book the training']);
  await page.keyboard.press('Escape'); await wait(150);
  assert.equal((await places()).Career, '1 to do');
  await page.click('[data-place=money]'); await wait(150);
  await shot('area-panel');
  await click('Finance');
  assert.equal(await page.evaluate(() => location.hash), '#finance');
  assert(!(await page.$('.area-panel')));
  assert((await texts('.area-line'))[0].includes('Open the new ISA, today'));
  await shot('finance-line');
  await page.click('.area-line'); await wait(150);
  await click('Done: Open the new ISA');
  await page.keyboard.press('Escape'); await go('home');
  assert.equal((await places()).Money, 'all clear');

  // To do, by area.
  await go('todo');
  assert.deepEqual(await group('Health and fitness'), ['Buy running socks']);
  assert.deepEqual(await group('No area'), ['Renew library card']);
  await shot('todo-areas');
  // Dragged onto an area.
  const spot = sel => page.$eval(sel, e => { const b = e.getBoundingClientRect(); return [b.left + 20, b.top + b.height / 2]; });
  await page.$eval('#rec-t4', e => e.scrollIntoView({ block: 'center' })); await wait(100);
  const from = await spot('#rec-t4 .grip'), to = await spot('[data-sort-list="area:fun"]');
  await page.mouse.move(...from); await page.mouse.down(); await page.mouse.move(from[0], from[1] - 20, { steps: 3 }); await page.mouse.move(to[0], to[1], { steps: 8 }); await page.mouse.up(); await wait(200);
  assert.deepEqual(await group('Hobbies and adventures'), ['Renew library card']);
  await click('Undo');
  assert.deepEqual(await group('No area'), ['Renew library card']);
  await page.select('.add-bar select', 'people');
  await page.type('.add-bar input', 'Plan the birthday'); await page.keyboard.press('Enter'); await wait(150);
  assert.deepEqual(await group('Family and friends'), ['Plan the birthday']);
  await click('Everything');
  assert.deepEqual(await group('Family and friends'), ['Plan the birthday', 'Ring mum']);
  assert.deepEqual(await group('Health and fitness'), ['Buy running socks', 'Run 10k without stopping']);
  await shot('todo-everything');
  await click('Done: Ring mum');
  assert.deepEqual(await group('Family and friends'), ['Plan the birthday']);

  // The island grows, and a page can be moved to the new area.
  await go('home');
  const wide = await page.$eval('.banner', e => e.style.getPropertyValue('--view'));
  await page.click('.banner-add'); await page.waitForSelector('dialog .icon-pick');
  await page.type('dialog input', 'Studying'); await click('Book');
  assert((await texts('dialog fieldset small')).some(t => t.includes('a library')));
  await shot('area-editor');
  await page.$eval('dialog .primary', b => b.click()); await wait(200);
  await page.waitForFunction(() => document.querySelectorAll('[data-place]').length === 10);
  assert.equal((await places()).Studying, 'all clear');
  assert(+(await page.$eval('.banner', e => e.style.getPropertyValue('--view'))) > +wide);
  await go('research'); assert((await texts('.area-line'))[0].includes('Studying'));
  await go('areas'); await shot('areas');

  // Other banners still work.
  for (const b of ['street', 'own']) {
    await go('preferences'); await click(b === 'street' ? 'Street' : 'My picture'); await go('home');
    assert((await places()).Money, b); await shot(`banner-${b}`);
  }
  await go('preferences'); await click('Map');

  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await go('home'); await wait(200); await shot('island-phone');
  assert.deepEqual(await overlaps(), []);
  for (const p of ['home', 'todo', 'finance', 'areas']) { await go(p); assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${p} scrolls sideways`); }
  await go('todo'); await shot('todo-phone');
  await go('home'); await page.evaluate(() => document.querySelector('[data-place=health]').click()); await wait(150); await shot('panel-phone');
  assert.deepEqual(errors, []);
  console.log('The island works');
} finally {
  await browser.close();
  await server.close();
}
