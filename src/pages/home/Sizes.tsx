/** Choosing how big a card is, and how big everything on another page is. Both boxes leave the page in view, so the change can be seen. */
import { signal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { getPage } from '../../core/registry';
import { setSetting, setting } from '../../core/settings';
import { Dialog, Segmented, toast, Toggle } from '../../core/ui';
import { cardInfo, changeCard, isChanged, resetCard, resetLooks, sizing, spots, viewOf } from './cards';
import { BIGGEST, scaleOf, SMALLEST, widths } from './layout';

export const Slide = ({ label, value, set, min = SMALLEST, max = BIGGEST }: { label: string; value: number; set: (v: number) => void; min?: number; max?: number }) => (
  <div class="set"><span>{label}</span><span class="slide"><input type="range" aria-label={label} min={min * 100} max={max * 100} step={5} value={Math.round(value * 100)} onInput={e => set(+e.currentTarget.value / 100)} /><output>{Math.round(value * 100)}%</output></span></div>
);

export const SizeBox = ({ id, cols, width, resize, tallNow }: { id: string; cols: number; width: number; resize: (size: number) => void; tallNow: () => number }) => {
  const info = cardInfo(id), spot = spots().find(s => s.id === id), close = () => { sizing.value = null; };
  useEffect(() => { document.querySelector(`[data-card="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest' }); }, []);
  if (!info || !spot) return null;
  const all = scaleOf(setting('homeScale'));
  return (
    <Dialog title={info.title} onClose={close}>
      <div class="card-size">
        <label class="set"><span>View</span><select value={viewOf(spot, info)} onChange={e => changeCard(id, { view: e.currentTarget.value || undefined })}>{info.views.map(v => <option key={v.id} value={v.id}>{v.label}</option>)}</select></label>
        {cols > 1 && <label class="set"><span>Width</span><select value={width} onChange={e => resize(+e.currentTarget.value)}>{widths(cols).map(w => <option key={w.size} value={w.size}>{w.label}</option>)}{!widths(cols).some(w => w.size === width) && <option value={width}>{width} columns</option>}</select></label>}
        <div class="set"><span>Height</span><Segmented label="Height" value={spot.tall ? 'own' : 'fit'} options={[{ value: 'fit', label: 'Fits' }, { value: 'own', label: 'Chosen' }]} set={v => changeCard(id, { tall: v === 'own' ? tallNow() : undefined })} /></div>
        {spot.tall && <div class="set"><span>Pixels tall</span><span class="slide"><input type="range" aria-label="Pixels tall" min={64} max={900} step={4} value={spot.tall} onInput={e => changeCard(id, { tall: +e.currentTarget.value })} /><output>{spot.tall}</output></span></div>}
        <Slide label="What is in it" value={spot.scale ?? all} set={scale => changeCard(id, { scale })} />
        <Slide label="All cards" value={all} set={v => setSetting('homeScale', v)} />
      </div>
      <p class="muted">You can also drag a card's bottom right corner.</p>
      <footer><button type="button" class="btn" onClick={resetLooks}>Reset all cards</button>{isChanged(spot) && <button type="button" class="btn" onClick={() => resetCard(id)}>Reset this one</button>}<button type="button" class="btn primary" onClick={close}>Done</button></footer>
    </Dialog>
  );
};

/** The card grids that can be laid out as a list. The same ones are in home.css. */
const GRIDS = '.cards, .rc-grid, .cd-grid, .dp-grid';
/** The other page whose size is being chosen. */
export const sizingPage = signal<string | null>(null);
/** How big a page is shown. Home sizes its cards one by one instead. */
export const pageScale = (id: string) => (id === 'home' ? 1 : setting('pageScale')[id] ?? 1);
export const asList = (id: string) => setting('pageList').includes(id);
export const PageSize = () => {
  const id = sizingPage.value, close = () => { sizingPage.value = null; };
  if (!id) return null;
  const sizes = setting('pageScale'), lists = setting('pageList'), touched = id in sizes || lists.includes(id);
  const { [id]: _, ...rest } = sizes;
  const reset = (s: Record<string, number>, l: string[]) => {
    setSetting('pageScale', s); setSetting('pageList', l);
    toast('Back to how it came', { label: 'Undo', run: () => { setSetting('pageScale', sizes); setSetting('pageList', lists); } });
  };
  return (
    <Dialog title={`Size of ${getPage(id)?.title ?? ''}`} onClose={close}>
      <div class="card-size">
        <Slide label="Everything on this page" value={sizes[id] ?? 1} set={v => setSetting('pageScale', { ...sizes, [id]: v })} />
        {(lists.includes(id) || document.querySelector(`.page :is(${GRIDS})`)) && <Toggle label="Cards as a list" hint="One under another" on={lists.includes(id)} set={v => setSetting('pageList', v ? [...lists, id] : lists.filter(x => x !== id))} />}
      </div>
      <footer>{Object.keys(sizes).length + lists.length > (touched ? 1 : 0) && <button type="button" class="btn" onClick={() => reset({}, [])}>Reset every page</button>}{touched && <button type="button" class="btn" onClick={() => reset(rest, lists.filter(x => x !== id))}>Reset this page</button>}<button type="button" class="btn primary" onClick={close}>Done</button></footer>
    </Dialog>
  );
};
