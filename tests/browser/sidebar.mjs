// Own sections, the archive, and the sidebar's size. Run: node tests/browser/sidebar.mjs [folder for screenshots]
import { build, preview } from 'vite';
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';

const shots = process.argv[2];
process.env.VITE_SUPABASE_URL = '';
const outDir = '/tmp/life-dashboard-sidebar-test';
await build({ logLevel: 'error', build: { outDir, emptyOutDir: false } });
const server = await preview({ build: { outDir }, preview: { port: 4263, strictPort: true }, logLevel: 'error' });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
const wait = ms => new Promise(r => setTimeout(r, ms));
try {
  const page = await browser.newPage();
  page.on('pageerror', e => errors.push(String(e)));
  const shot = async n => { if (shots) { await wait(400); await page.screenshot({ path: `${shots}/${n}.png` }); } };
  const click = async (text, within = '') => {
    const h = await page.evaluateHandle((t, w) => [...document.querySelectorAll(`${w} button`)].filter(b => b.getClientRects().length).reverse().find(b => b.textContent.trim() === t || b.getAttribute('aria-label') === t), text, within);
    assert(h.asElement(), `no button "${text}"`);
    await h.asElement().click();
    await wait(130);
  };
  const menu = async sel => { const h = await page.$(sel); assert(h, `nothing at ${sel}`); await h.click({ button: 'right' }); await wait(100); };
  const heads = () => page.$$eval('.sidebar .group-head', l => l.map(e => e.textContent));
  const inSection = name => page.$$eval('.sidebar .tab-group', (l, n) => [...(l.find(g => g.querySelector('.group-head').textContent === n)?.querySelectorAll('.tab-name') ?? [])].map(e => e.textContent), name);
  const drag = async (from, to) => {
    const a = await (await page.$(from)).boundingBox(), b = typeof to === 'string' ? await (await page.$(to)).boundingBox() : null;
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    const [x, y] = b ? [b.x + b.width / 2, b.y + 4] : to(a);
    await page.mouse.move(x, y - 8, { steps: 5 });
    await page.mouse.move(x, y, { steps: 3 });
    await page.mouse.up();
    await wait(200);
  };
  const open = async id => { await page.evaluate(x => { location.hash = x; }, id); await wait(300); };

  await page.setViewport({ width: 1440, height: 1700 });
  await page.goto('http://localhost:4263/');
  await page.waitForSelector('.hello');
  await click('Show me examples');
  await wait(400);

  // This is about the long list. The short one is in everyday.mjs.
  await click('Edit the sidebar'); await click('One long list', 'dialog'); await click('Close', 'dialog');

  // A section of one's own: added, moved to the top, renamed, filled.
  await click('Edit the sidebar');
  await page.type('[aria-label="New section"]', 'Work');
  await click('Add', 'dialog');
  assert.equal((await heads()).at(-1), 'Work');
  await page.$eval('.side-sections li:last-child', e => e.setAttribute('data-test', 'work'));
  await drag('[data-test=work] .grip', '.side-sections li:first-child');
  assert.equal((await heads())[0], 'Work');
  await shot('edit');
  await click('Close', 'dialog');
  const own = await page.$eval('.sidebar [data-sort-list]', e => e.dataset.sortList);
  assert(own.startsWith('own-'));
  await drag('.tab[data-sort-id=research]', `[data-sort-list="${own}"]`);
  assert.deepEqual(await inSection('Work'), ['Research']);
  await menu('.sidebar .group-head');
  await click('Rename');
  await page.keyboard.type('Office');
  await click('Save', 'dialog');
  assert.equal((await heads())[0], 'Office');

  // A task as a shortcut, then archived: gone everywhere, and back whole.
  await open('todo');
  const row = await page.$eval('.todo', e => ({ id: e.id, text: e.querySelector('button, span')?.textContent }));
  await menu(`[id="${row.id}"]`);
  await click('Add to the sidebar');
  await click('Office');
  assert.equal((await inSection('Office')).length, 2);
  const title = (await inSection('Office'))[1];
  await menu(`[id="${row.id}"]`);
  await click('Archive');
  assert.equal(await page.$(`[id="${row.id}"]`), null);
  assert.deepEqual(await inSection('Office'), ['Research']);
  await open('deleted');
  assert(!(await page.$eval('main', e => e.textContent)).includes(title));
  await open('archive');
  assert((await page.$eval('main', e => e.textContent)).includes(title));
  await shot('archive');
  await click(`Bring back ${title}`);
  assert.equal((await inSection('Office')).length, 2);

  // A page and a whole section.
  await menu('.tab[data-out="page:bucket"]');
  await click('Archive this page');
  assert.equal(await page.$('.tab[data-out="page:bucket"]'), null);
  await open('bucket');
  await click('Bring it back');
  assert(await page.$('.tab[data-out="page:bucket"]'));
  await menu('.group-head[data-out="group:money"]');
  await click('Archive this section');
  assert(!(await heads()).includes('Money'));
  await open('archive');
  await click('Bring back Money');
  assert((await heads()).includes('Money'));
  await menu('.group-head[data-out="group:money"]');
  await click('Remove this section');
  assert((await inSection('Goals')).includes('Finance'));
  await click('Undo');
  assert((await inSection('Money')).includes('Finance'));

  // Size: the edge is dragged, rows change, and a reset puts it back.
  const width = () => page.$eval('.sidebar', e => Math.round(e.getBoundingClientRect().width));
  const before = await width();
  await drag('.side-edge', a => [a.x + a.width / 2 + 80, a.y + a.height / 2]);
  assert(Math.abs(await width() - before - 80) <= 2, `${await width()}`);
  await click('Edit the sidebar');
  const tall = () => page.$eval('.tab .tab-go', e => e.offsetHeight);
  const row0 = await tall();
  await click('Small', 'dialog');
  assert(await tall() < row0);
  await click('Reset the size');
  assert.deepEqual([await width(), await tall()], [before, row0]);
  await click('Reset everything');
  await click('Reset');
  assert(!(await heads()).includes('Office'));
  await click('Close', 'dialog');
  await click('Undo');
  assert((await heads()).includes('Office'));

  // It is all kept.
  await page.reload();
  await page.waitForSelector('.sidebar');
  await wait(300);
  assert.equal((await heads())[0], 'Office');

  // The same on a phone, from All pages.
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await wait(200);
  await click('All pages');
  assert((await page.$eval('.all-pages', e => e.textContent)).startsWith('Office'));
  await click('Arrange');
  await click('Edit the sidebar');
  await page.type('[aria-label="New section"]', 'Phone one');
  await click('Add', 'dialog');
  assert((await page.$eval('.side-sections', e => e.textContent)).includes('Phone one'));
  await shot('phone');
  await page.$$eval('dialog .link', l => l.find(b => b.textContent.startsWith('Archive')).click());
  await wait(200);
  assert.equal(await page.$('dialog[open]'), null);
  assert.deepEqual(errors, []);
  console.log('Sidebar and archive: all good');
} finally { await browser.close(); await server.close(); }
