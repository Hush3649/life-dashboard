import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { fmtLong, now, tick, today } from '../core/dates';
import { Icon } from '../core/icons';
import { motionReduced } from '../core/theme';
import { creatureName } from '../creature/state';
import { Sky, WeatherIcon } from '../weather/art';
import { clockIn, current, describe, hoursFrom, outlook, phase, upcoming, useForecast } from '../weather/data';
import { moveHighlight } from './arrows';
import { apps, autostart, dock, inBox, info, openApp, pin, unpin, type BoxApp } from './box';
import { CardBody, deg, has } from './cards';
import { askCat, Cat, MEALS, NAP, PLAY, STROKE } from './Cat';
import { add, allowed, cardInfo, CARDS, drop, grow, isDim, LEVELS, move, pack, resize, SIZE_IDS, SIZES, viewFor, viewPicture, VIEWS, type Layout } from './layout';
import { arrange, connect, layout, link } from './link';
import './board.css';

const TURN = 30_000, HOLD = 550, AWAKE = 60_000;
const clock = (t: number) => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' }).format(t);
const keep = { get: (k: string) => localStorage.getItem(`tv-${k}`) === '1', set: (k: string, v: boolean) => localStorage.setItem(`tv-${k}`, v ? '1' : '0') };

const Seconds = () => {
  const [s, setS] = useState(new Date().getSeconds());
  useEffect(() => { const t = setInterval(() => { const d = new Date(); setS(d.getSeconds()); if (!d.getSeconds()) tick(); }, 1000); return () => clearInterval(t); }, []);
  return <span class="tv-seconds"><i key={s ? 1 : 0} style={{ transform: `scaleX(${(s + 1) / 60})` }} /></span>;
};
const Clock = ({ big }: { big?: boolean }) => {
  const at = now.value, { place, forecast: f } = useForecast(), zone = place.zone, is = f && current(f, at), sky = is && describe(is.code, is.day), hour = new Date(at).getHours();
  const day = f && upcoming(f, at, zone)[0], sunUp = day && at < day.rise, sunDown = day && !sunUp && at < day.set;
  return <section class={`wx tv-clock ${big ? 'big' : 'card'}`}>
    <Sky sort={sky ? sky.sort : 'clear'} phase={f ? phase(f, at) : hour > 7 && hour < 17 ? 'day' : 'night'} />
    <time>{clock(at)}</time><Seconds /><p class="tv-date">{fmtLong(today.value)}</p>
    {is && sky && <><div class="tv-sky"><WeatherIcon sort={sky.sort} day={is.day} /><b>{deg(is.temp)}</b><span>{sky.text}<small>{place.name}</small></span></div>
      <p class="tv-outlook">{outlook(f, at, zone)}</p>
      {!big && <><ul class="tv-sun">{day && <li><Icon of="thermometer" />{deg(day.low)} to {deg(day.high)}</li>}{at - f.got < 2 * 36e5 && <li><Icon of="wind" />{Math.round(f.wind)} mph</li>}{day && (sunUp || sunDown) && <li><Icon of={sunUp ? 'sunrise' : 'sunset'} />{clockIn(sunUp ? day.rise : day.set, zone)}</li>}</ul>
        <ol class="tv-hours">{hoursFrom(f, at).filter((_, i) => i && i % 2 === 0).slice(0, 5).map(h => <li key={h.at}><small>{clockIn(h.at, zone).slice(0, 2)}</small><WeatherIcon sort={describe(h.code).sort} day={h.day} /><b>{deg(h.temp)}</b></li>)}</ol></>}
      <small class="tv-by">Weather by Open-Meteo</small></>}
  </section>;
};
const Full = () => {
  const [can, setCan] = useState(document.fullscreenEnabled && !document.fullscreenElement);
  useEffect(() => { const f = () => setCan(document.fullscreenEnabled && !document.fullscreenElement); document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f); }, []);
  return can ? <button type="button" class="tv-icon" aria-label="Full screen" onClick={() => void document.documentElement.requestFullscreen().catch(() => {})}><Icon of="maximize" /></button> : null;
};
/* ---------- Apps ---------- */
/** Press to open; keep pressing, with OK on the remote or a pointer, for its place in the quick launch. While apps are being moved, one press is enough, because not every remote reports a long one. */
const AppButton = ({ a, held, moving }: { a: BoxApp; held: (a: BoxApp) => void; moving: boolean }) => {
  const press = () => (moving ? held(a) : openApp(a));
  const wait = useRef(0), done = useRef(false);
  const start = () => { done.current = false; clearTimeout(wait.current); wait.current = window.setTimeout(() => { done.current = true; held(a); }, HOLD); }, stop = () => clearTimeout(wait.current);
  useEffect(() => stop, []);
  return <button type="button" class={`tv-app ${a.wide ? 'wide' : ''}`} aria-label={a.name}
    onPointerDown={start} onPointerUp={stop} onPointerLeave={stop} onContextMenu={e => e.preventDefault()} onClick={() => { stop(); if (!done.current) press(); done.current = false; }}
    onKeyDown={e => { if (e.key !== 'Enter') return; e.preventDefault(); start(); }} onKeyUp={e => { if (e.key !== 'Enter') return; stop(); if (!done.current) press(); done.current = true; }}>
    {a.picture ? <img src={a.picture} alt="" draggable={false} /> : <span>{a.name}</span>}{!a.wide && a.picture && <span>{a.name}</span>}</button>;
};

/* ---------- Boxes that open over the screen ---------- */
type Open = { at: 'cat' | 'add' | 'view' | 'dim' | 'update' } | { at: 'app'; app: BoxApp };
const Sheet = ({ title, note, close, children }: { title: string; note?: string; close: () => void; children: ComponentChildren }) => {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => { const was = document.activeElement as HTMLElement | null; el.current!.querySelector<HTMLElement>('button')?.focus(); return () => { if (was?.isConnected) was.focus(); }; }, []);
  return <div class="tv-sheet" ref={el} role="dialog" aria-label={title} onClick={e => { if (e.target === e.currentTarget) close(); }}><section><h2>{title}</h2>{note && <p>{note}</p>}{children}<footer><button type="button" onClick={close}>Close</button></footer></section></div>;
};
const CatSheet = ({ close }: { close: () => void }) => {
  const ask = (a: Parameters<typeof askCat>[0]) => <button type="button" key={a.id} onClick={() => { close(); askCat(a); }}>{a.label}</button>;
  return <Sheet title={creatureName() || 'Your cat'} close={close}><h3>Feed</h3><div>{MEALS.map(ask)}</div><h3>Play</h3><div>{PLAY.map(ask)}</div><h3>Rest</h3><div>{[STROKE, NAP].map(ask)}</div></Sheet>;
};
const AppSheet = ({ app, close }: { app: BoxApp; close: () => void }) => {
  const row = dock(), at = row.findIndex(a => a.id === app.id);
  return <Sheet title={app.name} note={at < 0 ? 'Choose its place in the quick launch.' : 'Choose a new place for it. The two apps change places.'} close={close}>
    <div class="tv-places">{Array.from({ length: Math.min(6, row.length + (at < 0 ? 1 : 0)) }, (_, i) => <button type="button" key={i} aria-pressed={i === at} aria-label={`Place ${i + 1}${row[i] ? `, now ${row[i].name}` : ''}`} onClick={() => { pin(app.id, i); close(); }}>{row[i]?.picture ? <img src={row[i].picture} alt="" /> : null}<b>{i + 1}</b><span>{row[i]?.name ?? 'Empty'}</span></button>)}</div>
    <div><button type="button" onClick={() => { close(); openApp(app); }}>Open</button>{at >= 0 && <button type="button" onClick={() => { unpin(app.id); close(); }}>Take out of quick launch</button>}</div></Sheet>;
};
const ViewSheet = ({ l, close }: { l: Layout; close: () => void }) => <Sheet title="Background" close={close}><div class="tv-views">
  {[{ id: 'auto', name: 'Follow the weather' }, ...VIEWS, { id: '', name: 'No picture' }].map(v => <button type="button" key={v.id} aria-pressed={l.view === v.id} onClick={() => arrange({ ...l, view: v.id })}>{v.id === 'auto' ? <i class="tv-mix">{['dawn', 'arthur', 'dusk', 'snow'].map(x => <img key={x} src={viewPicture(x, true)} alt="" />)}</i> : v.id ? <img src={viewPicture(v.id, true)} alt="" /> : <i />}<span>{v.name}</span></button>)}</div></Sheet>;
const AddSheet = ({ l, parts, close, added }: { l: Layout; parts: string[]; close: () => void; added: (id: string) => void }) => {
  const rest = CARDS.filter(c => !l.cards.some(x => x.id === c.id));
  return <Sheet title="Add a card" note={rest.length ? undefined : 'Every card is on the screen already.'} close={close}><div>{rest.map(c => { const ok = allowed(c.id, parts); return <button type="button" key={c.id} disabled={!ok} onClick={() => { arrange(add(l, c.id)); close(); added(c.id); }}><Icon of={c.icon} />{c.name}{!ok && <small>Allow it in Settings</small>}</button>; })}</div></Sheet>;
};
const shift = (t: string, by: number) => { const m = (+t.slice(0, 2) * 60 + +t.slice(3) + by + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
const DimSheet = ({ l, close }: { l: Layout; close: () => void }) => {
  const d = l.dim, set = (x: Partial<Layout['dim']>) => arrange({ ...l, dim: { ...d, ...x } });
  const time = (k: 'from' | 'to', name: string) => <div class="tv-time"><span>{name}</span><button type="button" aria-label={`${name} earlier`} onClick={() => set({ [k]: shift(d[k], -30) })}>−</button><b>{d[k]}</b><button type="button" aria-label={`${name} later`} onClick={() => set({ [k]: shift(d[k], 30) })}>+</button></div>;
  return <Sheet title="Dim at night" note="Any button on the remote brings the light back for a minute." close={close}><div><button type="button" aria-pressed={d.on} onClick={() => set({ on: !d.on })}>{d.on ? 'On' : 'Off'}</button></div>
    {d.on && <>{time('from', 'From')}{time('to', 'Until')}<div>{LEVELS.map(v => <button type="button" key={v.value} aria-pressed={d.level === v.value} onClick={() => set({ level: v.value })}>{v.name}</button>)}</div></>}</Sheet>;
};

/* ---------- The board ---------- */
const On = ({ parts, got }: { parts: string[]; got: number }) => {
  const l = layout.value, { unit, rows, most } = SIZES[l.size], at = now.value, old = at - got > 10 * 6e4, { forecast: f } = useForecast();
  const [n, setN] = useState(0), [held, setHeld] = useState(keep.get('held')), [hidden, setHidden] = useState(keep.get('hidden')), [pressed, setPressed] = useState(0);
  const [mode, setMode] = useState<'board' | 'apps' | 'arrange'>('board'), [picked, setPicked] = useState<string | null>(null), [open, setOpen] = useState<Open | null>(null), [woken, setWoken] = useState(0), [moving, setMoving] = useState(false);
  const editing = mode === 'arrange', spots = pack(l.cards.filter(c => allowed(c.id, parts) && (editing || has(c.id))), l.cols, rows), pages = Math.max(1, ...spots.map(s => s.page + 1)), page = n % pages;
  const turning = !held && !hidden && mode === 'board' && !open && pages > 1, stay = page ? TURN : TURN * 2, row = dock(), box = info();
  const hold = (v: boolean) => { keep.set('held', v); setHeld(v); }, hide = (v: boolean) => { keep.set('hidden', v); setHidden(v); setMode('board'); };
  const go = (m: typeof mode) => { setMoving(false); setMode(m); setPicked(null); }, to = (p: number) => { if (mode === 'apps') go('board'); setN(p); };
  // The first page has the most on it, so it stays longest. Anything pressed on the remote starts the wait again.
  useEffect(() => { if (!turning) return; const t = setTimeout(() => setN(page + 1), stay); return () => clearTimeout(t); }, [page, turning, stay, pressed]);
  // A card that is being moved takes the page with it.
  const mine = picked ? spots.find(s => s.id === picked) : undefined;
  useEffect(() => { if (mine && mine.page !== page) setN(mine.page); }, [mine?.page]);
  /** Closes the topmost thing that is open. False when there is nothing. */
  const back = useRef<() => boolean>(() => false);
  back.current = () => { if (open) setOpen(null); else if (picked) { const id = picked; setPicked(null); requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-card=${id}] .tv-pick`)?.focus()); } else if (moving) setMoving(false); else if (mode !== 'board') go('board'); else return false; return true; };
  const play = useRef(() => {});
  play.current = () => hold(!held);
  // Silk moves a pointer and passes on only Play/Pause. The app, and other televisions, send the arrows as keys.
  useEffect(() => {
    const seen = () => { setPressed(x => x + 1); setWoken(Date.now()); };
    // A held OK arrives as one press after another, and a stick does not always mark the later ones as repeats. Only the first counts.
    let down = -Infinity;
    const up = () => { down = -Infinity; };
    const press = (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        const again = e.repeat || e.timeStamp - down < 1000;
        down = e.timeStamp;
        if (again) { e.preventDefault(); e.stopPropagation(); return; }
      }
      seen();
      if (e.key === 'MediaPlayPause' || e.keyCode === 179) play.current();
      else if (e.key === 'Escape') { if (!back.current()) return; }
      else if (!moveHighlight(e.key)) return;
      e.preventDefault();
    };
    addEventListener('keydown', press, true);
    addEventListener('keyup', up, true);
    addEventListener('blur', up);
    addEventListener('pointerdown', seen, true);
    // The app asks this first when Back is pressed. False means there is nothing to close here.
    (window as any).lifeBack = () => back.current();
    return () => { removeEventListener('keydown', press, true); removeEventListener('keyup', up, true); removeEventListener('blur', up); removeEventListener('pointerdown', seen, true); delete (window as any).lifeBack; };
  }, []);
  useEffect(() => { document.querySelector<HTMLElement>(mode === 'apps' ? '.tv-apps .tv-app' : editing ? '.tv-pick' : 'nav [aria-pressed=true]')?.focus({ preventScroll: true }); }, [mode]);
  useEffect(() => { if (picked) document.querySelector<HTMLElement>('nav button')?.focus(); }, [picked]);

  const is = f && current(f, at), hour = new Date(at).getHours(), day = Math.floor(at / 864e5), dark = isDim(l.dim, hour * 60 + new Date(at).getMinutes()) && at - woken > AWAKE && !open && !editing;
  const view = viewFor(l.view, is ? describe(is.code, is.day).sort : null, f ? phase(f, at) : hour > 7 && hour < 17 ? 'day' : 'night', day);
  const change = (x: Layout) => arrange(x), app = (a: BoxApp) => setOpen({ at: 'app', app: a });
  /** Past the next card that is on the screen, so that each press does something. */
  const step = (by: number) => { const shown = l.cards.filter(c => spots.some(s => s.id === c.id)), next = shown[shown.findIndex(c => c.id === picked) + by]; if (next) change(move(l, picked!, l.cards.indexOf(next) - l.cards.findIndex(c => c.id === picked))); };
  const size = mine && { w: Math.min(l.cards.find(c => c.id === mine.id)!.w, l.cols), h: Math.min(l.cards.find(c => c.id === mine.id)!.h, rows) };
  return <div class={`tv-room ${hidden ? 'hidden' : ''} ${view ? 'viewed' : ''} ${editing ? 'editing' : ''}`} style={{ '--u': `${unit}rem` }}>
    {view && <div key={view} class="tv-back" style={{ backgroundImage: `url(${viewPicture(view)})` }} />}
    <div class={`tv-side ${row.length && !hidden ? 'docked' : ''}`}><Clock big={hidden} />{row.length > 0 && !hidden && <section class="tv-dock" aria-label="Quick launch">{row.map(a => <AppButton key={a.id} a={a} held={app} moving={moving || editing} />)}</section>}</div>
    {!hidden && <main class="tv-view" aria-label={mode === 'apps' ? 'Apps' : `Page ${page + 1}`}>{mode === 'apps' ? <section class="tv-apps" aria-label="All apps">{apps.value.map(a => <AppButton key={a.id} a={a} held={app} moving={moving || editing} />)}</section>
      : <div key={page} class="tv-board" style={{ gridTemplateColumns: `repeat(${l.cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))` }}>{spots.filter(s => s.page === page).map(s => { const c = cardInfo(s.id); return (
        <section key={s.id} data-card={s.id} class={`card tv-tile ${picked === s.id ? 'picked' : ''}`} style={{ '--tint': `var(--${c.tint})`, gridArea: `${s.y + 1} / ${s.x + 1} / span ${s.h} / span ${s.w}` }}>
          {s.id !== 'next' && s.id !== 'photo' && <h2><Icon of={c.icon} />{s.id === 'cat' ? creatureName() || c.name : c.name}</h2>}
          {has(s.id) ? <CardBody id={s.id} w={s.w} h={s.h} size={l.size} view={s.id === 'photo' ? VIEWS[Math.floor(at / 6e5) % VIEWS.length].id : view} /> : <p class="tv-none">Nothing to show yet. It stays hidden until there is.</p>}
          {editing ? <button type="button" class="tv-pick" aria-label={`Change ${c.name}`} onClick={() => setPicked(s.id)} /> : s.id === 'cat' && <button type="button" class="tv-pick" aria-label="Feed or play" onClick={() => setOpen({ at: 'cat' })} />}
        </section>); })}{!spots.length && <p class="tv-none">There is nothing on the screen yet. Press the arrange button to add cards.</p>}</div>}</main>}
    <nav>{mine && size ? <>
      <span class="tv-gap plain">{cardInfo(mine.id).name}</span>
      <button type="button" onClick={() => step(-1)}><Icon of="left" />Earlier</button><button type="button" onClick={() => step(1)}>Later<Icon of="right" /></button>
      <button type="button" disabled={size.w >= l.cols} onClick={() => change(grow(l, mine.id, 1, 0))}>Wider</button><button type="button" disabled={size.w < 2} onClick={() => change(grow(l, mine.id, -1, 0))}>Narrower</button>
      <button type="button" disabled={size.h >= rows} onClick={() => change(grow(l, mine.id, 0, 1))}>Taller</button><button type="button" disabled={size.h < 2} onClick={() => change(grow(l, mine.id, 0, -1))}>Shorter</button>
      <button type="button" onClick={() => { change(drop(l, mine.id)); setPicked(null); }}>Take off</button><button type="button" class="tv-go" onClick={() => back.current()}>Done</button>
    </> : editing ? <>
      <span class="tv-gap plain">Press a card{row.length > 0 && ' or app'}</span>
      {pages > 1 && Array.from({ length: pages }, (_, p) => <button type="button" key={p} class="tv-icon" aria-label={`Page ${p + 1}`} aria-pressed={p === page} onClick={() => to(p)}>{p + 1}</button>)}
      <button type="button" onClick={() => setOpen({ at: 'add' })}>Add</button>
      <button type="button" onClick={() => change(resize(l, SIZE_IDS[(SIZE_IDS.indexOf(l.size) + 1) % SIZE_IDS.length]))}>{SIZES[l.size].name}</button>
      <button type="button" onClick={() => change({ ...l, cols: l.cols >= most ? 1 : l.cols + 1 })}>{l.cols} {l.cols === 1 ? 'column' : 'columns'}</button>
      <button type="button" onClick={() => setOpen({ at: 'view' })}>Background</button><button type="button" onClick={() => setOpen({ at: 'dim' })}>Dimming</button>
      {box && <button type="button" onClick={() => { if (box.version < 2) setOpen({ at: 'update' }); else { autostart(!box.auto); setPressed(x => x + 1); } }}>{box.version < 2 ? 'Update app' : `Start-up: ${box.auto ? 'on' : 'off'}`}</button>}
      <button type="button" class="tv-go" onClick={() => go('board')}>Done</button>
    </> : <>
      <span class={`tv-gap ${moving ? 'plain' : ''}`}>{moving ? 'Press the app to move' : old && `Not connected. From ${clock(got)}.`}</span>
      {!hidden && pages > 1 && Array.from({ length: pages }, (_, p) => <button type="button" key={p} class="tv-icon" aria-label={`Page ${p + 1}`} aria-pressed={mode === 'board' && p === page} onClick={() => to(p)}>{p + 1}{p === page && turning && !motionReduced() && <i key={`${page}-${pressed}`} style={{ animationDuration: `${stay}ms` }} />}</button>)}
      {!hidden && pages > 1 && <button type="button" class="tv-icon" aria-label={held ? 'Turn pages' : 'Stay on this page'} onClick={() => hold(!held)}><Icon of={held ? '<path d="M6 4.5v15l13-7.5z"/>' : '<path d="M8 5v14"/><path d="M16 5v14"/>'} /></button>}
      {!hidden && apps.value.length > 0 && <button type="button" aria-pressed={mode === 'apps'} onClick={() => go(mode === 'apps' ? 'board' : 'apps')}>All apps</button>}
      {!hidden && mode === 'apps' && <button type="button" aria-pressed={moving} onClick={() => { setMoving(!moving); if (!moving) requestAnimationFrame(() => document.querySelector<HTMLElement>('.tv-apps .tv-app')?.focus()); }}>{moving ? 'Done moving' : 'Move apps'}</button>}
      <button type="button" class="tv-icon" aria-label="Feed or play with the cat" onClick={() => setOpen({ at: 'cat' })}><Icon of="paw-print" /></button>
      {!hidden && <button type="button" onClick={() => go('arrange')}><Icon of="layout-grid" />Arrange</button>}
      {!inBox && <Full />}
      <button type="button" onClick={() => hide(!hidden)}><Icon of="eye" />{hidden ? 'Show' : 'Hide'}</button>
    </>}</nav>
    <Cat />
    {open?.at === 'cat' && <CatSheet close={() => setOpen(null)} />}
    {open?.at === 'app' && <AppSheet app={open.app} close={() => setOpen(null)} />}
    {open?.at === 'view' && <ViewSheet l={l} close={() => setOpen(null)} />}
    {open?.at === 'dim' && <DimSheet l={l} close={() => setOpen(null)} />}
    {open?.at === 'add' && <AddSheet l={l} parts={parts} close={() => setOpen(null)} added={id => { setN(0); setPicked(id); }} />}
    {open?.at === 'update' && <Sheet title="A newer app is ready" note="It can open by itself when the Fire Stick starts. In Downloader, enter the same address as before and choose Update. Nothing else changes." close={() => setOpen(null)}>{null}</Sheet>}
    {dark && <div class="tv-dim" style={{ opacity: l.dim.level }} />}
  </div>;
};
const Join = ({ code }: { code: string }) => <div class="tv-join">
  <section><h1>Connect this TV</h1><p class="tv-code" aria-label={code}>{code.slice(0, 3)}<span>{code.slice(3)}</span></p></section>
  <ol><li>Open your dashboard on your phone or computer.</li><li>Go to <b>Settings</b>, then <b>Account and sync</b>, then <b>Add a TV</b>.</li><li>Type this code and choose what the TV may show.</li></ol>
  <Cat />
</div>;
export const Tv = () => {
  const l = link.value;
  if (l.at === 'on') return <On parts={l.parts} got={l.got} />;
  if (l.at === 'code') return <Join code={l.code} />;
  return <div class="tv-join plain">{l.at === 'paused' ? <><h1>Still there?</h1><button type="button" class="btn primary" onClick={connect}>Show a new code</button></>
    : <p>{l.at === 'trouble' ? 'The dashboard cannot be reached. Trying again…' : 'One moment…'}</p>}</div>;
};
