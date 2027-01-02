// Sections that move, fold and hide, Home in sections, and sorting payments. Run: node tests/browser/arrange.mjs [folder for screenshots]
import { createServer } from 'vite';
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';

const shots = process.argv[2];
process.env.VITE_SUPABASE_URL = '';
const PORT = 4274;
const server = await createServer({ server: { port: PORT, strictPort: true, hmr: false }, logLevel: 'error' });
await server.listen();
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [], wait = ms => new Promise(r => setTimeout(r, ms));
try {
  const page = await browser.newPage();
  page.on('pageerror', e => errors.push(String(e)));
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto(`http://localhost:${PORT}/`);
  await page.waitForSelector('.app', { timeout: 60000 });
  await page.evaluate(async () => {
    (await import('/src/pages/finance/examples.ts')).addFinanceExamples();
    const F = await import('/src/pages/finance/data.ts'), T = await import('/src/pages/todo/data.ts'), D = await import('/src/core/dates.ts');
    const account = F.accounts.all.find(a => a.data.type === 'everyday').id, t = D.today.value;
    F.addTx({ name: 'Pat Example', amount: -75000, account });
    F.addTx({ name: 'To my pot', amount: -2000, account, category: 'savings' });
    T.addTodo('Ring the dentist', { due: t });
    window.go = (await import('/src/core/nav.ts')).go;
    window.set = (await import('/src/core/settings.ts')).setSetting;
  });
  const click = async (name, within = 'main') => {
    const h = await page.evaluateHandle((n, w) => [...document.querySelectorAll(`${w} button, ${w} [role=tab]`)].filter(b => b.getClientRects().length).find(b => b.textContent.trim() === n || b.getAttribute('aria-label') === n), name, within);
    assert(h.asElement(), `no button "${name}"`);
    await h.asElement().click(); await wait(150);
  };
  const parts = () => page.$$eval('main [data-part]', l => l.filter(e => e.getClientRects().length && e.offsetHeight).map(e => e.dataset.part));
  const shot = async n => { if (shots) { await wait(400); await page.screenshot({ path: `${shots}/${n}.png` }); } };
  const go = async id => { await page.evaluate(x => window.go(x), id); await wait(300); };

  // Moving, folding and hiding, kept after leaving the page.
  await go('finance');
  assert.deepEqual(await parts(), ['tips', 'power', 'goals', 'soon', 'period', 'accounts', 'detail']);
  await click('Arrange this page'); await shot('arrange');
  await click('Move Accounts and pots up'); await click('Move Accounts and pots up'); await click('Hide The detail'); await click('Fold Coming up'); await click('Done', '.pg-arrange');
  assert.deepEqual(await parts(), ['tips', 'power', 'goals', 'accounts', 'soon', 'period']);
  assert.equal(await page.$('[data-part=soon] .card'), null);
  await go('todo'); await go('finance');
  assert.deepEqual(await parts(), ['tips', 'power', 'goals', 'accounts', 'soon', 'period']);
  await click('Coming up'); assert(await page.$('[data-part=soon] .card'));
  // Dragging one in the list.
  await click('Arrange this page');
  const box = async sel => (await page.$(sel)).boundingBox(), from = await box('[data-sort-id=period] [data-grip]'), to = await box('[data-sort-id=tips]');
  await page.mouse.move(from.x + 5, from.y + 5); await page.mouse.down(); await page.mouse.move(from.x + 5, to.y + 30, { steps: 6 }); await page.mouse.move(from.x + 5, to.y + 2, { steps: 4 }); await page.mouse.up(); await wait(200);
  await click('Done', '.pg-arrange');
  assert.equal((await parts())[0], 'period');
  await click('Arrange this page'); await click('Reset'); await click('Done', '.pg-arrange');
  assert.deepEqual(await parts(), ['tips', 'power', 'goals', 'soon', 'period', 'accounts', 'detail']);

  // Payments nobody sorted, and moves between pots.
  await click('Spending'); await shot('spending');
  const has = async (sel, text) => (await page.$$eval(sel, l => l.map(e => e.textContent).join('|'))).includes(text);
  assert(await has('[data-part=sort]', 'Pat Example'));
  assert(!(await has('[data-part=payments] .tx', 'To my pot')));
  await click(await page.$eval('.pots-chip', e => e.textContent.trim()));
  assert(await has('[data-part=payments] .tx', 'To my pot'));
  await page.select('select[aria-label="What was Pat Example?"]', 'shopping'); await wait(200);
  assert(!(await has('[data-part=sort]', 'Pat Example')));
  await page.evaluate(() => [...document.querySelectorAll('button')].filter(b => b.textContent === 'Undo').at(-1).click()); await wait(200); assert(await has('[data-part=sort]', 'Pat Example'));

  // Every tab and page with sections opens.
  for (const tab of ['Save', 'Ahead', 'Pay and debts']) { await click(tab); assert((await parts()).length > 1, tab); }
  for (const id of ['goals', 'habits', 'review', 'subscriptions']) { await go(id); assert((await parts()).length, id); assert(await page.$('.head-arrange'), id); }
  await go('todo'); assert.equal(await page.$('.head-arrange'), null);

  // Home in sections (in tabs it is in everyday.mjs): each thing once, folding, moving a section and a card, and back to one board.
  await page.evaluate(() => window.set('homeTabbed', false)); await go('home'); await wait(500);
  const home = await parts(); assert.equal(home[0], 'today'); assert(home.includes('money')); await shot('home');
  assert(await has('[data-card="own:briefing"]', 'Ring the dentist'));
  assert(!(await has('[data-card=today]', 'Ring the dentist'))); assert(!(await has('[data-card="page:todo"]', 'Ring the dentist')));
  await page.evaluate(() => window.set('homeOnce', false)); await wait(200);
  assert(await has('[data-card=today]', 'Ring the dentist'));
  await page.evaluate(() => window.set('homeOnce', true));
  await page.$eval('[data-part=money] .pg-fold', b => b.click()); await page.waitForFunction(() => !document.querySelector('[data-part=money] .home-grid'), { timeout: 3000 }); await page.$eval('[data-part=money] .pg-fold', b => b.click()); await wait(300);
  await click('Arrange'); await click('Move Money up'); await click('Done'); await wait(200);
  assert(home.indexOf('money') > (await parts()).indexOf('money'));
  await page.click('[data-card="page:finance"] h2', { button: 'right' }); await wait(150);
  await click('Section', '.menu'); await wait(150); await click('Today', '.menu'); await wait(300);
  assert(await page.$('[data-part=today] [data-card="page:finance"]'));
  await page.evaluate(() => window.set('homeParts', false)); await wait(400);
  assert.deepEqual(await parts(), []); assert(await page.$('.home-grid [data-card="page:finance"]'));
  await page.evaluate(() => window.set('homeParts', true));

  // A phone: nothing wider than the screen, in the list or out of it.
  await page.setViewport({ width: 412, height: 915, isMobile: true, hasTouch: true });
  await wait(600); await page.waitForSelector('.app'); await page.evaluate(async () => { window.go = (await import('/src/core/nav.ts')).go; });
  for (const id of ['home', 'finance', 'goals']) {
    await go(id); await wait(300);
    if (id !== 'home') await click('Arrange this page');
    assert(await page.evaluate(() => document.querySelector('main').scrollWidth <= innerWidth + 1), `${id} is too wide`);
    await shot(`phone-${id}`);
    if (id !== 'home') await click('Done', '.pg-arrange');
  }
  assert.deepEqual(errors, []);
  console.log('arrange: all good');
} finally { await browser.close(); await server.close(); }
process.exit(0);
