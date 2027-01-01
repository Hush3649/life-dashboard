/**
 * Makes the PDF on this device. Each block is drawn again as a plain, light copy off screen, laid out on
 * pages (or as one big sheet for the canvas), photographed page by page, and written out by pdf.ts.
 */
import { render } from 'preact';
import { readFile } from '../../core/files';
import { readable, textOn } from '../../core/theme';
import { fmtFull, today } from '../../core/dates';
import type { Rec } from '../../core/store';
import { blocksOf, loadImage, type Block, type Project } from './data';
import { bounds, pack, paginate, type Rect } from './layout';
import { Marked } from './mark';
import { MapPicture } from './MindMap';
import { writePdf, type PdfPage, type Word } from './pdf';

const A4 = { w: 794, h: 1123 }, EDGE = 44, GAP = 16, HEAD = 76;
/** Everything is sized in em, because inside the picture the page's own root size does not apply. */
const CSS_TEXT = `
.rx, .rx * { box-sizing: border-box; margin: 0; padding: 0; min-width: 0; }
.rx { position: relative; background: #fff; color: var(--ink); font-family: var(--font-body); line-height: 1.5; overflow: hidden; }
.rx-head { position: absolute; display: flex; align-items: baseline; justify-content: space-between; gap: 1em; border-bottom: 2px solid var(--line); padding-bottom: .5em; }
.rx-head h1 { font: 600 1.75em/1.2 var(--font-display); font-variant-ligatures: none; } .rx-head span { color: var(--muted); font-size: .8125em; white-space: nowrap; }
.rx-block { position: absolute; display: flex; flex-direction: column; background: var(--panel); border: 2px solid var(--line); border-radius: var(--radius); padding: .75em .875em; overflow-wrap: anywhere; }
.rx-block > h2 { font: 600 1.0625em/1.3 var(--font-display); font-variant-ligatures: none; margin-bottom: .4em; }
.rx .rs-md > * + * { margin-top: .5em; } .rx h3 { font: 600 1.25em/1.3 var(--font-display); font-variant-ligatures: none; } .rx h4 { font-size: 1em; } .rx ul, .rx ol { padding-left: 1.4em; } .rx a { color: var(--accent-ink); } .rx code { font-family: monospace; background: var(--raised); padding: 0 .25em; }
.rx-pre { white-space: pre-wrap; }
.rx .rx-check { list-style: none; padding: 0; } .rx-check li { display: flex; gap: .6em; padding: .15em 0; } .rx-check i { flex: none; width: 1em; height: 1em; margin-top: .25em; border: 2px solid var(--muted); } .rx-check .done { color: var(--muted); text-decoration: line-through; } .rx-check .done i { background: var(--accent); border-color: var(--accent); }
.rx table { border-collapse: collapse; width: 100%; } .rx th, .rx td { border: 1px solid var(--line); padding: .35em .5em; text-align: left; vertical-align: top; white-space: pre-wrap; font-size: .9375em; } .rx th { background: var(--raised); }
.rx .rx-links { list-style: none; padding: 0; } .rx-links li + li { margin-top: .4em; } .rx-links small { display: block; color: var(--muted); font-size: .8125em; overflow-wrap: anywhere; }
.rx-photo { width: 100%; background: var(--raised); }
.rx-map { flex: 1; display: flex; align-items: center; justify-content: center; min-height: 0; } .rx .rs-map { display: block; width: 100%; height: 100%; }
.rx .tint-amber { --tint: var(--warn); } .rx .tint-accent { --tint: var(--accent); } .rx .tint-green { --tint: var(--good); } .rx .tint-plain { --tint: var(--muted); }
.rx-block.sticky { background: color-mix(in srgb, var(--tint) 20%, #fff); border-color: color-mix(in srgb, var(--tint) 45%, #fff); }
.rx .rs-edge { fill: none; stroke: var(--tint); stroke-width: 3; } .rx .rs-node rect { fill: color-mix(in srgb, var(--tint) 16%, #fff); stroke: var(--tint); stroke-width: 2; }
.rx .rs-node text { font: 500 14px var(--font-body); fill: var(--ink); text-anchor: middle; } .rx .rs-node.root text { font-weight: 700; }
`;

const Inside = ({ d }: { d: Block }) => {
  switch (d.type) {
    case 'sticky': return <p class="rx-pre">{d.text}</p>;
    case 'check': return <ul class="rx-check">{d.items?.map(i => <li key={i.id} class={i.done ? 'done' : ''}><i /><span>{i.text}</span></li>)}</ul>;
    case 'image': return <div class="rx-photo" data-photo={d.file} style={{ aspectRatio: String(d.ratio ?? 1.5) }} />;
    case 'table': return <table><tbody>{d.rows?.map((row, y) => <tr key={y}>{row.map((c, x) => (y ? <td key={x}>{c}</td> : <th key={x}>{c}</th>))}</tr>)}</tbody></table>;
    case 'links': return <ul class="rx-links">{d.links?.map(l => <li key={l.id}><a href={l.url}>{l.title}</a><small>{l.url}</small></li>)}</ul>;
    case 'map': return <div class="rx-map"><MapPicture nodes={d.nodes ?? []} /></div>;
    default: return <Marked text={d.text ?? ''} />;
  }
};
interface Spot { page: number; x: number; y: number; w: number; h: number | null }
interface Sheet { w: number; h: number }
const Stage = ({ name, list, sheets, spots, font }: { name: string; list: readonly Rec<Block>[]; sheets: Sheet[]; spots: Spot[]; font: number }) => (
  <>
    {sheets.map((s, n) => (
      <div key={n} class="rx" style={{ width: `${s.w}px`, height: `${s.h}px`, fontSize: `${font}px` }}>
        {n === 0 && <header class="rx-head" style={{ left: `${EDGE}px`, top: `${EDGE - 12}px`, width: `${s.w - EDGE * 2}px` }}><h1>{name}</h1><span>{fmtFull(today.peek())}</span></header>}
        {list.map((b, i) => spots[i].page === n && (
          <section key={b.id} data-i={i} class={`rx-block ${b.data.type} ${b.data.type === 'sticky' ? `tint-${b.data.tint ?? 'amber'}` : ''}`}
            style={{ left: `${spots[i].x}px`, top: `${spots[i].y}px`, width: `${spots[i].w}px`, [b.data.type === 'map' ? 'height' : 'minHeight']: spots[i].h === null ? 'auto' : `${spots[i].h}px` }}>
            {b.data.title && <h2>{b.data.title}</h2>}
            <Inside d={b.data} />
          </section>
        ))}
      </div>
    ))}
  </>
);

/** The light theme's own colours, whatever the app is showing now, so that paper stays white. */
const lightVars = () => {
  const vars = new Map<string, string>();
  for (const sheet of document.styleSheets)
    for (const rule of sheet.cssRules)
      if (rule instanceof CSSStyleRule && /^:root(\[data-theme=.?light.?\])?$/.test(rule.selectorText)) for (const p of rule.style) if (p.startsWith('--')) vars.set(p, rule.style.getPropertyValue(p).trim());
  const now = getComputedStyle(document.documentElement);
  for (const p of ['--font-display', '--font-body', '--radius']) vars.set(p, now.getPropertyValue(p).trim());
  const accent = now.getPropertyValue('--accent').trim();
  vars.set('--accent', accent);
  vars.set('--on-accent', textOn(accent));
  vars.set('--accent-ink', readable(accent, '#ffffff'));
  // The paper is white even when the light theme is not, so text is darkened until it reads well on it.
  for (const [p, want] of [['--ink', 10], ['--muted', 5], ['--good', 4.5], ['--warn', 4.5]] as const) if (/^#[0-9a-f]{6}$/i.test(vars.get(p) ?? '')) vars.set(p, readable(vars.get(p)!, '#ffffff', want));
  vars.set('--panel', '#ffffff');
  vars.set('--glass', '#ffffff');
  for (const p of ['--back', '--veil', '--bar', '--shadow', '--shine', '--float']) vars.delete(p);
  vars.set('--raised', 'color-mix(in srgb, var(--line) 25%, #ffffff)');
  return `.rx { ${[...vars].map(([k, v]) => `${k}: ${v};`).join(' ')} }`;
};
const dataUrl = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = no; r.readAsDataURL(b); });
/** A picture of the page cannot load anything, so the fonts in use have to travel inside it. */
const fontCss = async () => {
  const used = new Set([...document.fonts].filter(f => f.status === 'loaded').map(f => `${f.family.replace(/["']/g, '')}|${f.weight}|${f.unicodeRange}`));
  const css: Promise<string>[] = [];
  for (const sheet of document.styleSheets)
    for (const rule of sheet.cssRules) {
      if (!(rule instanceof CSSFontFaceRule)) continue;
      const s = rule.style, get = (p: string) => s.getPropertyValue(p);
      const family = get('font-family').replace(/["']/g, '');
      const match = [...document.fonts].some(f => used.has(`${family}|${f.weight}|${f.unicodeRange}`) && f.family.replace(/["']/g, '') === family && f.weight === (get('font-weight') || 'normal') && f.unicodeRange.replace(/\s/g, '').toLowerCase() === (get('unicode-range') || 'U+0-10FFFF').replace(/\s/g, '').toLowerCase());
      const url = /url\(["']?([^"')]+)["']?\)/.exec(get('src'))?.[1];
      if (!match || !url) continue;
      const full = new URL(url, sheet.href ?? document.baseURI).href;
      css.push((full.startsWith('data:') ? Promise.resolve(full) : fetch(full).then(r => r.blob()).then(dataUrl))
        .then(u => `@font-face { font-family: '${family}'; font-weight: ${get('font-weight') || 'normal'}; unicode-range: ${get('unicode-range') || 'U+0-10FFFF'}; src: url(${u}); }`).catch(() => ''));
    }
  return (await Promise.all(css)).join('\n');
};

const wordsIn = (el: HTMLElement): Word[] => {
  const o = el.getBoundingClientRect();
  const pen = document.createElement('canvas').getContext('2d')!;
  pen.font = '100px Helvetica, Arial, sans-serif';
  const out: Word[] = [];
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let t = walk.nextNode(); t; t = walk.nextNode())
    for (const m of (t.nodeValue ?? '').matchAll(/\S+/g)) {
      range.setStart(t, m.index);
      range.setEnd(t, m.index + m[0].length);
      const r = range.getClientRects()[0];
      if (!r?.width) continue;
      const h = r.height * 0.8;
      const wide = range.getClientRects().length > 1 ? 100 : (r.width / ((pen.measureText(m[0]).width * h) / 100)) * 100;
      out.push({ text: m[0], x: r.left - o.left, y: r.top - o.top + r.height * 0.12, h, stretch: wide || 100 });
    }
  return out;
};
const linksIn = (el: HTMLElement) => {
  const o = el.getBoundingClientRect();
  return [...el.querySelectorAll<HTMLAnchorElement>('a[href]')].flatMap(a => [...a.getClientRects()].map(r => ({ x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height, url: a.href })));
};

const photograph = async (el: HTMLElement, css: string): Promise<PdfPage> => {
  const w = el.offsetWidth, h = el.offsetHeight;
  // Twice the screen's sharpness, less for a huge canvas: phones run out of memory past this size.
  const scale = Math.min(2.5, Math.sqrt(24e6 / (w * h)), 12000 / Math.max(w, h));
  const pxW = Math.max(1, Math.round(w * scale)), pxH = Math.max(1, Math.round(h * scale));
  const html = new XMLSerializer().serializeToString(el).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '');
  const style = css.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${pxW}" height="${pxH}" viewBox="0 0 ${w} ${h}"><style>${style}</style><foreignObject width="${w}" height="${h}">${html}</foreignObject></svg>`;
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent((svg as any).toWellFormed?.() ?? svg)}`;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = pxW;
  c.height = pxH;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, pxW, pxH);
  g.drawImage(img, 0, 0, pxW, pxH);
  // Photographs are drawn straight on, which is sharper and lighter than sending them through the page picture.
  const o = el.getBoundingClientRect();
  for (const box of el.querySelectorAll<HTMLElement>('[data-photo]')) {
    const b = await readFile(box.dataset.photo!).catch(() => null);
    const photo = b && (await loadImage(b).catch(() => null));
    const r = box.getBoundingClientRect();
    if (photo) g.drawImage(photo, (r.left - o.left) * scale, (r.top - o.top) * scale, r.width * scale, r.height * scale);
  }
  const jpeg = await new Promise<Blob | null>(ok => c.toBlob(ok, 'image/jpeg', 0.93));
  if (!jpeg) throw new Error('This project is too big to turn into a PDF on this device.');
  c.width = c.height = 0;
  return { w, h, pxW, pxH, jpeg: new Uint8Array(await jpeg.arrayBuffer()), words: wordsIn(el), links: linksIn(el) };
};

const settle = () => new Promise(r => setTimeout(r, 60));
export const makePdf = async (project: Rec<Project>, as: 'grid' | 'canvas'): Promise<Blob> => {
  const list = blocksOf(project.id);
  const name = project.data.name;
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-30000px;top:0;visibility:hidden;color-scheme:light;';
  host.setAttribute('aria-hidden', 'true');
  const style = document.createElement('style');
  const css = lightVars() + CSS_TEXT;
  style.textContent = css;
  document.head.append(style);
  document.body.append(host);
  const font = as === 'grid' ? 14 : parseFloat(getComputedStyle(document.documentElement).fontSize);
  const draw = async (sheets: Sheet[], spots: Spot[]) => { render(<Stage {...{ name, list, sheets, spots, font }} />, host); await settle(); await document.fonts.ready; };
  const heights = () => list.map((_, i) => host.querySelector<HTMLElement>(`[data-i="${i}"]`)!.offsetHeight);
  try {
    if (as === 'grid') {
      const inner = { w: A4.w - EDGE * 2, h: A4.h - EDGE * 2, gap: GAP, first: HEAD };
      const col = (inner.w - GAP) / 2;
      const wide = (b: Rec<Block>) => b.data.wide || b.data.type === 'map' || (b.data.type === 'table' && (b.data.rows?.[0]?.length ?? 0) > 3);
      // First draw finds the heights, the second puts everything on its page.
      await draw([A4], list.map(b => ({ page: 0, x: 0, y: 0, w: wide(b) ? inner.w : col, h: b.data.type === 'map' ? 360 : null })));
      const { placed, heights: tall } = paginate(heights().map((h, i) => ({ h, wide: wide(list[i]) })), inner);
      await draw(tall.map(h => ({ w: A4.w, h: h + EDGE * 2 })), placed.map((p, i) => ({ page: p.page, x: p.x + EDGE, y: p.y + EDGE, w: p.w, h: list[i].data.type === 'map' ? p.h : null })));
    } else {
      const size = (b: Rec<Block>) => (b.data.type === 'map' ? b.data.h ?? 288 : b.data.h);
      await draw([A4], list.map(b => ({ page: 0, x: 0, y: 0, w: b.data.w, h: size(b) })));
      const hs = heights();
      const rects: Rect[] = list.map((b, i) => ({ x: b.data.x ?? 0, y: b.data.y ?? 0, w: b.data.w, h: hs[i] }));
      const loose = list.flatMap((b, i) => (b.data.x === null ? [i] : []));
      const free = pack(loose.map(i => rects[i]), rects.filter((_, i) => !loose.includes(i)));
      loose.forEach((i, n) => { rects[i] = free[n]; });
      const b = bounds(rects) ?? { x: 0, y: 0, w: 600, h: 200 };
      const order = list.map((_, i) => i).sort((x, y) => list[x].data.z - list[y].data.z);
      list.splice(0, list.length, ...order.map(i => list[i]));
      await draw([{ w: Math.max(560, b.w + EDGE * 2), h: b.h + EDGE * 2 + HEAD }], order.map(i => ({ page: 0, x: rects[i].x - b.x + EDGE, y: rects[i].y - b.y + EDGE + HEAD, w: rects[i].w, h: size(list[order.indexOf(i)]) })));
    }
    const all = `${await fontCss()}\n${css}`;
    const pages: PdfPage[] = [];
    for (const el of host.querySelectorAll<HTMLElement>('.rx')) pages.push(await photograph(el, all));
    return writePdf(name, pages);
  } finally {
    render(null, host);
    host.remove();
    style.remove();
  }
};
