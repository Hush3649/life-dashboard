// Finance and subscriptions in Chrome, built without a server so that it opens with no sign-in. Run: node tests/browser/finance.mjs [folder for screenshots]
import { build, preview } from 'vite';
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import { oneBoard } from './one-board.mjs';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const shots = process.argv[2];
process.env.VITE_SUPABASE_URL = '';
const outDir = '/tmp/life-dashboard-finance-test';
await build({ logLevel: 'error', build: { outDir, emptyOutDir: false } });
const server = await preview({ build: { outDir }, preview: { port: 4221, strictPort: true }, logLevel: 'error' });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
const wait = ms => new Promise(r => setTimeout(r, ms));
try {
  // Each call is a fresh start with nothing saved.
  const open = async () => {
    const p = await (await browser.createBrowserContext()).newPage();
    p.on('pageerror', e => errors.push(String(e)));
    p.on('console', m => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
    await p.setViewport({ width: 1360, height: 900 });
    await p.goto('http://localhost:4221/#finance');
    await p.waitForSelector('.app');
    return p;
  };
  let page = await open();
  const shot = async n => { if (shots) { await wait(300); const el = await page.$('main'); const h = await el.evaluate(e => e.querySelector('.page').scrollHeight + 260); const v = page.viewport(); await page.setViewport({ ...v, height: Math.min(4000, Math.max(v.height, h)) }); await wait(150); await page.screenshot({ path: `${shots}/${n}.png` }); await page.setViewport(v); } };
  const click = async (text, root = '') => {
    const h = await page.evaluateHandle((t, r) => [...document.querySelectorAll(`${r} button,${r} summary`)].filter(b => b.getClientRects().length).reverse().find(b => b.textContent.trim() === t || b.getAttribute('aria-label') === t), text, root);
    assert(h.asElement(), `no button "${text}"`);
    await h.asElement().click();
    await wait(100);
  };
  const texts = sel => page.$$eval(sel, l => l.map(e => e.textContent));
  const has = async (sel, text) => assert((await texts(sel)).some(t => t.includes(text)), `"${text}" not in ${sel}: ${JSON.stringify(await texts(sel)).slice(0, 600)}`);
  const go = async id => { await page.evaluate(x => { location.hash = x; }, id); await wait(150); };
  const fill = async (label, value) => {
    const h = await page.evaluateHandle(l => [...document.querySelectorAll('dialog .field, .what-if .field')].find(f => f.querySelector('span')?.textContent === l)?.querySelector('input,select'), label);
    assert(h.asElement(), `no field "${label}"`);
    await h.asElement().evaluate((e, v) => { Object.getOwnPropertyDescriptor(e.constructor.prototype, 'value').set.call(e, v); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }, value);
    await wait(40);
  };
  const fill2 = async (label, value) => { await page.$$eval('.split .field', (l, a, v) => { const e = l.find(f => f.querySelector('span')?.textContent === a).querySelector('input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, v); e.dispatchEvent(new Event('input', { bubbles: true })); }, label, value); await wait(80); };
  const iso = n => { const d = new Date(); d.setHours(12); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const uk = n => iso(n).split('-').reverse().join('/');

  await go('finance');

  // A Monzo file: account made, shops asked about, answers remembered, and a second import adds nothing.
  const head = 'Transaction ID,Date,Time,Type,Name,Emoji,Category,Amount,Currency,Local amount,Local currency,Notes and #tags,Address,Receipt,Description,Category split,Money Out,Money In';
  const row = (id, n, type, name, cat, amount) => `tx_${id},${uk(n)},10:00:00,${type},${name},,${cat},${amount},GBP,${amount},GBP,,,,${name},,,`;
  const rows = [head];
  for (let i = 1; i <= 60; i++) rows.push(row(`g${i}`, -i, 'Card payment', 'Test Grocer', 'Groceries', '-10.00'));
  for (const n of [-5, -33, -61]) rows.push(row(`p${n}`, n, 'Faster payment', 'ACME LTD', 'Income', '1600.00'));
  for (const n of [-3, -33, -64]) rows.push(row(`n${n}`, n, 'Card payment', 'Netflix', 'Entertainment', '-9.99'));
  rows.push(row('odd', -2, 'Card payment', 'Mystery Box', 'General', '-25.00'));
  const file = join(mkdtempSync(join(tmpdir(), 'fin-')), 'monzo.csv');
  writeFileSync(file, rows.join('\n'));
  const choose = async () => { await click('Import statement'); await (await page.$('dialog input[type=file]')).uploadFile(file); await wait(200); };
  await choose();
  await has('dialog .stat', '67');
  await fill('Balance right now', '1000');
  await page.select('.sort-shop select', 'gifts');
  await shot('import');
  await click('Import', 'dialog');
  await has('.ov-fig', '£1,000.00');
  await choose();
  assert((await texts('dialog .stat')).includes('Already here67left as they are'));
  await click('Cancel', 'dialog');

  // Four-weekly pay is offered from the statement, and the year shows its extra month.
  await click('Pay and debts');
  await has('.offer', 'ACME LTD pays you every 4 weeks');
  await click('Use this');
  await click('Save', 'dialog');
  await has('.stat', `${1600}`.replace('1600', '£1,600.00'));
  assert((await texts('.pay-year .extra')).length >= 1);
  await has('.extra-note', '13th pay month');

  // Changing a category teaches the shop.
  await click('Spending');
  await page.type('input[type=search]', 'mystery');
  await wait(100);
  await has('.tx', 'Gifts');
  await page.$eval('.tx > button', b => b.click()); // a toast may be covering it
  await wait(100);
  await page.select('dialog select[aria-label=Category]', 'shopping');
  await click('Save', 'dialog');
  await has('.tx', 'Shopping');

  // With no debts and no goals there is still a buffer to fill, and debts are offered.
  await click('Save', '.fin-tabs');
  await has('.split-row', 'Safety buffer');
  await has('.split', 'You have no debts here');
  await shot('no-debts');
  await click('Overview', '.fin-tabs');
  await has('.ov-fig', 'Spare until');
  await click('Compare', '.fin-tabs');
  await has('.cmp-say', 'everyday');
  await shot('no-debts-compare');

  // Netflix is found, added, questioned and cancelled.
  await go('subscriptions');
  await has('.offer', 'Netflix, £9.99');
  await click('Add', '.offer');
  await click('Save', 'dialog');
  await has('.sub', 'Netflix');
  await has('.stat', '£119.88');
  await page.click('.sub', { button: 'right' });
  await wait(80);
  await click('I have cancelled it');
  assert.equal((await texts('.sub')).length, 0);
  await click('Undo');
  // A bill paid by hand, due today, asks on the home page.
  await click('Add');
  await click('Bill', 'dialog');
  await fill('Name', 'Window cleaner');
  await fill('Price', '12');
  await page.click('dialog [role=switch]');
  await click('Save', 'dialog');
  await has('.sub', 'Due today');
  // A free trial ending in two days is in the inbox, and is not in the monthly total.
  const monthly = (await texts('.stat'))[0];
  await click('Free trial');
  await fill('Name', 'Film Club');
  await fill('Price after the trial', '9.99');
  await fill('Trial ends', iso(2));
  await shot('trial');
  await click('Save', 'dialog');
  await has('.sub', 'Free trial ends');
  await has('.offer', 'Keep Film Club after the free trial?');
  assert.equal((await texts('.stat'))[0].split('running')[0], monthly.split('running')[0]);
  await go('inbox');
  await has('main', 'Film Club free trial ends, then £9.99 monthly');
  await go('home'); await oneBoard(page); await page.waitForSelector('.checkin');
  await has('.checkin h3', 'Did you pay Window cleaner, £12.00?');
  await click('Yes, paid');
  await go('subscriptions');
  assert(!(await texts('.sub')).some(t => t.includes('Due today')));
  await go('calendar');
  await has('.grid-month', 'Window cleaner');

  // Pay can be edited, deleted, brought back and added again, by mouse and by touch. Two pay days are never shown as one sum.
  for (const phone of [false, true]) {
    await page.close();
    page = await open();
    if (phone) { await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true }); await wait(500); await page.waitForSelector('.fin-tabs'); }
    const press = async name => {
      const h = await page.evaluateHandle(n => [...document.querySelectorAll('button')].filter(b => b.getClientRects().length).reverse().find(b => b.getAttribute('aria-label') === n || b.textContent.trim() === n), name);
      assert(h.asElement(), `no button "${name}"`);
      await h.asElement().evaluate(b => b.scrollIntoView({ block: 'center' }));
      await (phone ? h.asElement().tap() : h.asElement().click());
      await wait(150);
    };
    const type = async value => { await page.click('dialog .money-in input', { count: 3 }); await page.keyboard.type(value); };
    await press('Pay and debts');
    await press('Add my pay');
    await type('1600');
    await press('Save');
    await press('Edit Pay');
    await type('1700.50');
    await press('Save');
    await has('.stat', '£1,700.50');
    await press('Overview');
    assert(!(await texts('.sum div')).some(t => t.includes('3,401')), 'two pays shown as one sum');
    await press('Change');
    await press('Delete');
    await has('.empty', 'When do you get paid?');
    await press('Undo');
    await has('.stat', '£1,700.50');
    await press('More for Pay');
    await press('Delete');
    await press('Add my pay');
    await type('1500');
    await press('Save');
    assert.equal((await texts('.fin-card .lines .line')).filter(t => t.includes('£1,500.00')).length, 1);
    await shot(`pay-${phone ? 'phone' : 'desk'}`);
  }

  // Start again with the examples, which fill every tab.
  await page.close();
  page = await open();
  await go('finance');
  await click('Show me examples');
  const look = async prefix => {
    for (const t of ['Overview', 'Compare', 'Spending', 'Save', 'Ahead', 'Pay and debts']) {
      await go('finance');
      await click(t, '.fin-tabs');
      await wait(150);
      assert(await page.evaluate(() => document.querySelector('main').scrollWidth <= document.querySelector('main').clientWidth), `${t} is too wide`);
      await shot(`${prefix}-${t.toLowerCase()}`);
    }
    await go('subscriptions');
    assert(await page.evaluate(() => document.querySelector('main').scrollWidth <= document.querySelector('main').clientWidth), 'subscriptions is too wide');
    await shot(`${prefix}-subscriptions`);
  };
  await look('desk');
  await page.click('.sub-main');
  await wait(150);
  await shot('sub-edit');
  await click('Cancel', 'dialog');
  // Saving: a trim and an idea each become a goal in one tap, and a trim can be taken back.
  await go('finance');
  await click('Save', '.fin-tabs');
  await wait(150);
  await has('.save-plan .hero', 'each pay day');
  const goalsNow = async () => (await texts('.card.goal h2'));
  const before = (await goalsNow()).length;
  await page.$eval('.trim .btn', b => b.click());
  await wait(150);
  assert.equal((await goalsNow()).length, before + 1);
  await has('.card.goal h2', 'Less on');
  await has('.trim', 'Goal set');
  await click('Undo');
  assert.equal((await goalsNow()).length, before);
  await page.$eval('.ideas .btn', b => b.click());
  await wait(150);
  await has('.card.goal h2', 'One month of bills');
  await has('.card.goal', 'days to go');
  await click('Undo');
  // Compare: an answer, a reason that opens the shop's payments, and another measure over time.
  await go('finance');
  await click('Compare', '.fin-tabs');
  await has('.cmp-say', 'everyday');
  await page.select('select[aria-label="What to follow"]', 'cat:eating_out');
  await has('.chart + .muted, .cmp-say, .fin-card', 'average');
  await click('A year ago');
  await has('.fin-card', 'Nothing to compare with yet');
  await click('Last one');
  const shop = await page.$eval('.why li button span', e => e.firstChild.textContent);
  await page.$eval('.why li button', b => b.click());
  await wait(150);
  await has('.tx', shop);
  // Where the money goes: shares stay at 100, a choice can be taken up, and it shows in the forecast and on Overview.
  await click('Save', '.fin-tabs');
  const shares = () => page.$$eval('.split-slide output', l => l.reduce((n, e) => n + parseInt(e.textContent), 0));
  await fill2('To put aside each pay day', '100');
  await click('Debts first');
  assert.equal(await shares(), 100);
  await has('.split .stat', 'less interest');
  await page.$eval('.split-slide input', e => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, '35'); e.dispatchEvent(new Event('input', { bubbles: true })); });
  await wait(80);
  assert.equal(await shares(), 100);
  await click('Use this plan');
  await has('.split .buttons', 'In use');
  await shot('split');
  await click('Overview', '.fin-tabs');
  await has('.moves', '£35.00');
  await shot('overview-plan');
  await go('home');
  await go('finance');
  await click('Save', '.fin-tabs');
  await click('Stop using it');
  // What if: a second line appears, and the end balance moves.
  await go('finance');
  await click('Ahead', '.fin-tabs');
  const end = (await texts('.stat b'))[0];
  await fill('New cost each month', '100');
  assert.notEqual((await texts('.stat b'))[0], end);
  await has('.chart-key', 'As planned');
  const plot = await (await page.$('.plot')).boundingBox();
  await page.mouse.move(plot.x + plot.width * 0.6, plot.y + 90);
  await wait(80);
  assert.equal((await texts('.tip p')).length, 2);
  await page.setViewport({ width: 1360, height: 900 });
  await page.screenshot({ path: shots ? `${shots}/what-if.png` : join(tmpdir(), 'what-if.png') });
  await go('home');
  await has('.day-card', 'To spend today');
  const press = async name => { await page.evaluate(n => [...document.querySelectorAll('.day-card button, dialog button')].find(b => b.textContent.trim() === n).click(), name); await wait(150); };
  await press('I spent');
  await fill('Amount', '500');
  await fill('Where', 'Big Shop');
  await press('Add');
  await has('.day-card .hero', 'over');
  await has('.day-card', '£500.00 spent');
  await press("Add to today's note");
  await shot('home');
  await go('notes');
  assert((await page.$$eval('main textarea', l => l.map(e => e.value))).some(v => v.includes('Spent £500.00')));
  await go('finance');
  await click('Spending', '.fin-tabs');
  await page.type('input[type=search]', 'big shop');
  await wait(100);
  await page.$eval('.tx > button', b => b.click());
  await wait(100);
  await click('Delete', 'dialog');
  await go('home');
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
  await wait(300);
  await look('phone');
  await go('finance');
  await click('Overview', '.fin-tabs');
  await click('Remove it');
  await has('.empty', 'where you stand');
  assert.deepEqual(errors, []);
  console.log('ok');
} finally {
  await browser.close();
  await server.close();
}
