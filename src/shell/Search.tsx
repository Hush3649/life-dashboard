import { signal } from '@preact/signals';
import { useMemo, useRef, useState } from 'preact/hooks';
import { firstName, allPages, everyPage, getPage, kindInfo, titleOf } from '../core/registry';
import { allRecords, archiveMark, revision } from '../core/store';
import { go } from '../core/nav';
import { isPageArchived } from '../core/settings';
import { Dialog, toast } from '../core/ui';
import { Icon } from '../core/icons';
import { addDays, daysBetween, fmtFull, relativeIn, today } from '../core/dates';
import { readAsk, within, type Ask, type Reply } from '../core/ask';

export const searchOpen = signal(false);
export const startSearchKeys = () => addEventListener('keydown', e => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || !['f', 'k'].includes(e.key.toLowerCase())) return;
  // Pressing Ctrl+F again while this is open falls through to the browser's own find.
  if (searchOpen.peek() || document.querySelector('dialog[open]')) return;
  e.preventDefault();
  searchOpen.value = true;
});

interface Hit { key: string; icon: string; title: string; where: string; run: () => void; score: number; /** An answer to what was asked: shown large, with where it comes from below. */ said?: boolean }
/** Every word has to appear. Matches at the start of the title come first. */
export const score = (query: string, title: string, more = ''): number => {
  const q = query.toLowerCase().trim(), t = title.toLowerCase(), all = `${t} ${more.toLowerCase()}`;
  if (!q.split(/\s+/).every(w => all.includes(w))) return 0;
  return t === q ? 5 : t.startsWith(q) ? 4 : t.includes(` ${q}`) ? 3 : t.includes(q) ? 2 : 1;
};
/** Dates from every page: "when is the MOT", "what is due this week". */
const dateAnswers = (q: Ask): Reply[] => {
  const t = q.today, due = q.has('due', 'happening', 'coming up', 'whats on', 'what is on', 'overdue'), when = /\b(when|days until|days till|how long until|how long till|how long to)\b/.test(q.text);
  // Finance answers for pay days itself.
  if ((!due && !when) || q.has('payday', 'pay day')) return [];
  const words = q.without('due', 'days', 'until', 'till', 'next', 'long', 'happening', 'coming', 'overdue', 'run', 'runs', 'out', 'expire', 'start', 'my');
  if (due && !words.length) {
    const late = q.has('overdue'), span = late ? { from: addDays(t, -400), to: addDays(t, -1), label: '' } : q.span ?? { from: t, to: addDays(t, 6), label: 'in the next 7 days' };
    const list = allPages().flatMap(p => (p.dates?.(span.from, span.to) ?? []).filter(d => !d.done && within(d.day, span) && (!late || d.mustDo)).map(d => ({ d, p }))).sort((a, b) => a.d.day.localeCompare(b.d.day) || (a.d.time ?? '').localeCompare(b.d.time ?? ''));
    return [
      { key: 'due', title: `${list.length || 'Nothing'} ${late ? 'overdue' : list.length === 1 ? 'thing' : list.length ? 'things' : 'on'} ${span.label}`.trim(), why: 'Tasks, events, bills and everything else with a date', run: () => go('calendar') },
      ...list.slice(0, 8).map(({ d, p }, i) => ({ key: `due:${i}`, title: d.title, why: `${p.title}, ${relativeIn(d.day, t)}${d.time ? ` at ${d.time}` : ''}`, run: d.open ?? (() => go(p.id, d.id)) })),
    ];
  }
  if (!words.length) return [];
  const seen = new Set<string>();
  return allPages().flatMap(p => [
    ...(p.dates?.(t, addDays(t, 400)) ?? []).filter(d => !d.done).map(d => ({ id: d.id, title: d.title, day: d.day, time: d.time, p, run: d.open ?? (() => go(p.id, d.id)) })),
    ...(p.endings?.() ?? []).map(e => ({ id: e.id, title: e.title, day: e.to, time: undefined, p, run: () => go(p.id, e.id) })),
  ]).filter(d => words.every(w => d.title.toLowerCase().replace(/[’']/g, '').includes(w))).sort((a, b) => a.day.localeCompare(b.day)).filter(d => !seen.has(d.id) && seen.add(d.id)).slice(0, 3)
    .map(d => { const n = daysBetween(t, d.day); return { key: `when:${d.id}`, title: `${d.title}: ${n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`}`, why: `${d.p.title}, ${fmtFull(d.day)}${d.time ? ` at ${d.time}` : ''}`, run: d.run }; });
};
const answer = (typed: string): Hit[] => {
  if (typed.length < 3) return [];
  const q = readAsk(typed, today.peek());
  return [
    ...allPages().flatMap(p => (p.answers?.(q) ?? []).map(a => ({ a, id: p.id, icon: a.act ? 'plus' : p.icon }))),
    ...dateAnswers(q).map(a => ({ a, id: 'dates', icon: 'calendar' })),
  ].sort((a, b) => +!!b.a.sure - +!!a.a.sure).slice(0, 12).map(({ a, id, icon }) => ({ key: `q:${id}:${a.key}`, icon, title: a.title, where: a.why, run: a.run, score: 9, said: true }));
};
const TRY = ['How much did I spend this month', 'When is my next pay day', 'What is due this week', 'Average sleep last month'];
const find = (q: string): Hit[] => {
  const pages = (q ? everyPage() : allPages()).map(p => ({ key: `p:${p.id}`, icon: p.icon, title: p.title, where: isPageArchived(p.id) ? 'Archived page' : 'Page', run: () => go(p.id), score: q ? score(q, p.title, `${firstName(`page:${p.id}`)} ${p.keywords ?? ''}`) * 1.5 : 1 }));
  if (!q) return pages;
  const recs = allRecords().flatMap(r => {
    const info = kindInfo(r.kind);
    const away = archiveMark(r);
    if ((r.deletedAt && !away) || r.purged || !info || info.hidden) return [];
    const title = titleOf(r);
    const page = getPage(info.page)!;
    return [{ key: r.id, icon: page.icon, title, where: away ? `${info.label}, archived` : info.label, run: () => (away ? go('archive', away.by ?? r.id) : go(info.page, r.id)), score: score(q, title, info.text?.(r.data)) * (away ? 0.5 : 1) }];
  });
  const adds = allPages().flatMap(p => (p.quickAdd ?? []).map(a => ({ key: `a:${p.id}:${a.label}`, icon: 'plus', title: `${a.label}: ${q}`, where: '', run: () => { a.run(q); toast('Added'); }, score: 0.5 })));
  return [...answer(q), ...[...pages, ...recs].filter(h => h.score > 0).sort((a, b) => b.score - a.score).slice(0, 30), ...adds];
};

export const Search = () => {
  const [q, setQ] = useState('');
  const [at, setAt] = useState(0);
  const box = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const hits = useMemo(() => find(q.trim()), [q, revision.value]);
  const close = () => { searchOpen.value = false; };
  const pick = (h?: Hit) => { if (h) { close(); h.run(); } };
  const move = (n: number) => {
    const i = Math.max(0, Math.min(hits.length - 1, n));
    setAt(i);
    list.current?.children[i]?.scrollIntoView({ block: 'nearest' });
  };
  return (
    <Dialog title="Search" onClose={close}>
      <div class="search-box"><Icon of="search" />
        <input ref={box} autofocus role="combobox" aria-expanded="true" aria-controls="hits" aria-activedescendant={hits[at] ? `hit-${at}` : undefined} aria-label="Search everything" placeholder="Find something, ask a question, or add" value={q}
          onInput={e => { setQ(e.currentTarget.value); setAt(0); }}
          onKeyDown={e => {
            if (e.key === 'ArrowDown') { e.preventDefault(); move(at + 1); }
            if (e.key === 'ArrowUp') { e.preventDefault(); move(at - 1); }
            if (e.key === 'Enter') { e.preventDefault(); pick(hits[at]); }
          }} />
      </div>
      {!q && <div class="hit-try" role="group" aria-label="You could ask">{TRY.map(x => <button type="button" class="chip" key={x} onClick={() => { setQ(x); setAt(0); box.current?.focus(); }}>{x}</button>)}</div>}
      <ul class="hits" id="hits" role="listbox" ref={list}>
        {hits.map((h, i) => (
          <li key={h.key} id={`hit-${i}`} class={h.said ? 'said' : ''} role="option" aria-selected={i === at} onClick={() => pick(h)} onPointerMove={() => i !== at && setAt(i)}>
            <Icon of={h.icon} /><span>{h.title}</span><small>{h.where}</small>
          </li>
        ))}
      </ul>
    </Dialog>
  );
};
