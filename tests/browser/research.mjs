// The research space in Chrome, desktop and phone. Builds its own copy, with no sign-in. Run: node tests/browser/research.mjs [folder for screenshots and PDFs]
import { build, preview } from 'vite';
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const shots = process.argv[2];
process.env.VITE_SUPABASE_URL = '';
const outDir = mkdtempSync(join(tmpdir(), 'research-app-'));
await build({ logLevel: 'error', build: { outDir } });
const server = await preview({ build: { outDir }, preview: { port: 4230, strictPort: true }, logLevel: 'error' });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const downloads = mkdtempSync(join(tmpdir(), 'pdf-'));
const errors = [];
const wait = ms => new Promise(r => setTimeout(r, ms));
try {
  const page = await browser.newPage();
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  const cdp = await browser.target().createCDPSession();
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
  const shot = async n => { if (shots) { await wait(250); await page.screenshot({ path: `${shots}/${n}.png` }); } };
  const click = async text => {
    const h = await page.evaluateHandle(t => [...document.querySelectorAll('button')].filter(b => b.getClientRects().length).reverse().find(b => b.textContent.trim() === t || b.getAttribute('aria-label') === t), text);
    assert(h.asElement(), `no button "${text}"`);
    await h.asElement().click();
    await wait(120);
  };
  const count = sel => page.$$eval(sel, l => l.length);
  const type = async s => { await page.keyboard.type(s); };
  const box = async sel => (await page.$(sel)).boundingBox();
  const dragBy = async (b, dx, dy) => {
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2 + dx, b.y + b.height / 2 + dy, { steps: 8 });
    await wait(40);
    await page.mouse.up();
    await wait(150);
  };
  const pdf = async name => {
    await click('PDF');
    const saved = () => readdirSync(downloads).find(f => f.endsWith('.pdf'));
    for (let i = 0; i < 100 && !saved(); i++) await wait(100);
    assert(saved(), 'a PDF was saved');
    await wait(100);
    const file = join(downloads, saved());
    assert.equal(readFileSync(file).subarray(0, 5).toString(), '%PDF-');
    if (shots) copyFileSync(file, `${shots}/${name}.pdf`);
    rmSync(file);
  };

  await page.setViewport({ width: 1360, height: 860 });
  await page.goto('http://localhost:4230/#research');
  await page.waitForSelector('.page-head');
  await click('New project');
  await type('Moving to the coast');
  await page.keyboard.press('Enter');
  await wait(200);
  await shot('empty');

  // One of each block.
  await click('Text');
  await type('# What matters\nWithin **40 minutes** of the sea, see https://example.com/towns.\n- Light\n- A garden for under £20 a month – “ideally”');
  await page.keyboard.press('Escape');
  await click('Add'); await click('Checklist');
  for (const t of ['Visit in winter', 'Ask about broadband', 'Check the trains']) { await type(t); await page.keyboard.press('Enter'); }
  await wait(100);
  await page.click('.rs-items input');
  await click('Add'); await click('Sticky note');
  await type('Ask Sam which street floods');
  await click('Add'); await click('Table');
  await page.click('[data-cell="0:0"]'); await type('Town');
  await page.keyboard.press('Tab'); await type('Rent');
  await page.click('[data-cell="1:0"]'); await type('Seaford'); await page.keyboard.press('Enter'); await wait(80); await type('Deal'); await page.keyboard.press('Enter'); await wait(150); await type('Whitby'); await page.keyboard.press('Enter'); await wait(150); await type('Tenby');
  await wait(600);
  assert.equal(await count('.rs-table tr'), 5, 'Enter on the last row adds one');
  await click('Add'); await click('Links');
  await type('javascript:alert(1)'); await page.keyboard.press('Enter'); await wait(60);
  assert.equal(await count('.rs-links li'), 0, 'only web addresses are kept');
  await page.$eval('.rs-link-add input', e => { e.value = ''; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await type('example.com/trains'); await page.keyboard.press('Enter'); await wait(100);
  assert.equal(await count('.rs-links li'), 1);
  const png = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 3200; c.height = 1800; const g = c.getContext('2d'); g.fillStyle = '#3a7ca5'; g.fillRect(0, 0, 3200, 1100); g.fillStyle = '#e9c46a'; g.fillRect(0, 1100, 3200, 700); return c.toDataURL().split(',')[1]; });
  const picture = join(downloads, 'beach.png');
  writeFileSync(picture, Buffer.from(png, 'base64'));
  await (await page.$('input[type=file]')).uploadFile(picture);
  await page.waitForSelector('.rs-picture img');

  // Mind map: keys, buttons, drag onto another idea, undo.
  await click('Add'); await click('Mind map');
  await click('Open mind map');
  await page.$eval('.rs-node.root', e => e.focus());
  await page.keyboard.press('F2'); await type('Coast'); await page.keyboard.press('Enter'); await wait(80);
  for (const t of ['Money', 'Work', 'Friends']) {
    await page.$eval('.rs-node.root', e => e.focus());
    await page.keyboard.press('Tab'); await wait(60); await type(t); await page.keyboard.press('Enter'); await wait(80);
  }
  await page.keyboard.press('Tab'); await wait(60); await type('Who is already there, and who would visit'); await page.keyboard.press('Enter'); await wait(60);
  await page.keyboard.press('Enter'); await wait(60); await page.keyboard.press('Escape'); await wait(80);
  assert.equal(await count('.rs-node'), 5, 'an idea with no words goes away');
  const node = async t => (await page.evaluateHandle(x => [...document.querySelectorAll('.rs-node')].find(n => n.getAttribute('aria-label') === x), t)).asElement().boundingBox();
  const work = await node('Work'), money = await node('Money');
  await dragBy(work, money.x + money.width / 2 - work.x - work.width / 2, money.y + money.height / 2 - work.y - work.height / 2);
  const joined = await node('Work');
  assert(Math.abs(joined.x - work.x) > 40, 'dropping an idea on another joins it there');
  await shot('mindmap');
  await dragBy(await node('Friends'), 0, 90);
  await click('Tidy up');
  await page.$eval('[aria-label="Money"]', e => e.focus());
  await page.keyboard.press('Delete'); await wait(100);
  assert.equal(await count('.rs-node'), 3);
  await click('Undo');
  assert.equal(await count('.rs-node'), 5);
  await page.goBack(); await wait(200);
  assert.equal(await count('.rs-grid .rs-block'), 7, 'back goes from the map to the project');
  await page.$eval('main', m => m.scrollTo(0, 0));
  await shot('grid');

  // Grid drag.
  const order = () => page.$$eval('.rs-grid .rs-block', l => l.map(e => e.querySelector('.rs-frame').classList[1]));
  const was = await order();
  const first = await box('.rs-grid .rs-block:nth-child(1) .rs-grip'), third = await box('.rs-grid .rs-block:nth-child(3)');
  await dragBy(first, third.x + third.width - 20 - first.x, third.y + third.height - 20 - first.y);
  assert.deepEqual(await order(), [was[1], was[2], was[0], ...was.slice(3)]);
  await pdf('grid');

  // Canvas: free places, drag, resize, zoom, add at a point, tidy.
  await click('Canvas');
  await wait(300);
  const overlaps = () => page.$$eval('.rs-world .rs-block', l => { const r = l.map(e => e.getBoundingClientRect()); return r.some((a, i) => r.slice(i + 1).some(b => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1)); });
  assert.equal(await overlaps(), false, 'the canvas starts with nothing overlapping');
  await shot('canvas');
  const zoom = () => page.$eval('.rs-percent', e => parseInt(e.textContent));
  const view = await box('.rs-view');
  const z0 = await zoom();
  const sticky0 = await box('.is-sticky');
  await page.mouse.move(sticky0.x + 5, sticky0.y + 5);
  await page.mouse.wheel({ deltaY: -100 }); await wait(60);
  assert(await zoom() > z0);
  const sticky1 = await box('.is-sticky');
  assert(Math.abs(sticky1.x - sticky0.x) < 3 && Math.abs(sticky1.y - sticky0.y) < 3, 'zoom keeps the point under the pointer');
  const grip = await box('.is-sticky .rs-grip');
  await dragBy(grip, 60, 40);
  const sticky2 = await box('.is-sticky');
  assert(Math.abs(sticky2.x - sticky1.x - 60) < 9 && Math.abs(sticky2.y - sticky1.y - 40) < 9, 'a dragged block follows the pointer at any zoom');
  await page.hover('.is-sticky');
  await dragBy(await box('.is-sticky .rs-size'), 50, 40);
  assert((await box('.is-sticky')).width > sticky2.width + 30);
  await click('Show everything');
  await page.mouse.click(view.x + view.width - 12, view.y + 12, { button: 'right' }); await wait(80);
  await click('Sticky note');
  await type('Top corner'); await wait(600);
  const corner = (await page.$$('.is-sticky'))[1];
  const cb = await corner.boundingBox();
  assert(cb.x + cb.width / 2 > view.x + view.width * 0.8 && cb.y < view.y + 140, 'a block is added where the menu was opened');
  await pdf('canvas');
  await click('More for this project'); await click('Tidy up the canvas'); await wait(200);
  assert.equal(await overlaps(), false);

  // Delete and restore, with the picture.
  await click('Show everything');
  await page.$eval('.is-image .rs-bar-top .rs-x', b => b.click()); await wait(80);
  await click('Delete');
  assert.equal(await count('.is-image'), 0);
  await click('Undo'); await wait(200);
  assert.equal(await count('.rs-picture img'), 1);

  // Kept after a reload; search finds words inside a block and opens it there.
  await wait(600);
  await page.reload(); await page.waitForSelector('.rs-view'); await wait(200);
  assert.equal(await count('.rs-block'), 8);
  await click('All projects'); await wait(150);
  await shot('list');
  await page.keyboard.down('Control'); await page.keyboard.press('f'); await page.keyboard.up('Control'); await wait(150);
  await type('broadband'); await wait(100); await page.keyboard.press('Enter'); await wait(300);
  const found = await box('.is-check');
  assert(found.x > view.x && found.y > view.y && found.y < view.y + view.height, 'search brings the block into view');

  // A project in recently deleted comes back whole.
  await click('More for this project'); await click('Delete');
  assert.equal(await count('.rs-project'), 0);
  await click('Undo');
  assert(/8 blocks/.test(await page.$eval('.rs-project', e => e.textContent)));

  // Phone.
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await page.reload(); await page.waitForSelector('.rs-projects');
  await shot('phone-list');
  await page.tap('.rs-project-open'); await page.waitForSelector('.rs-view'); await wait(200);
  await click('Show everything');
  const touch = await page.target().createCDPSession();
  const fingers = (type, pts) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  const pz = await zoom();
  await fingers('touchStart', [[150, 450]]); await fingers('touchStart', [[150, 450], [240, 450]]);
  for (let i = 1; i <= 6; i++) await fingers('touchMove', [[150 - i * 12, 450], [240 + i * 12, 450]]);
  await fingers('touchEnd', []); await wait(100);
  assert(await zoom() > pz * 1.8, 'pinch zooms');
  await shot('phone-canvas');
  await click('Grid'); await wait(300);
  assert(await page.evaluate(() => document.querySelector('main').scrollWidth <= innerWidth), 'grid fits a phone');
  await shot('phone-grid');
  await page.$eval('.rs-open-map', b => b.click()); await wait(300);
  await shot('phone-mindmap');
  assert(await page.evaluate(() => { const v = document.querySelector('.rs-view').getBoundingClientRect(); return [...document.querySelectorAll('.rs-node')].every(n => { const r = n.getBoundingClientRect(); return r.left >= v.left && r.right <= v.right; }); }), 'a mind map opens with all of it showing');

  // Dark screen, white paper.
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
  await click('Back to the project'); await wait(200);
  await shot('phone-dark');
  await pdf('from-dark');
  assert.deepEqual(errors, []);
  console.log('ok');
} catch (e) {
  if (shots) await (await browser.pages()).at(-1).screenshot({ path: `${shots}/failed.png` });
  console.error(errors);
  throw e;
} finally {
  await browser.close();
  await server.close();
}
