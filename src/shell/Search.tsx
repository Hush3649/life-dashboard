import { signal } from '@preact/signals';
import { useMemo, useRef, useState } from 'preact/hooks';
import { firstName, allPages, everyPage, getPage, kindInfo, titleOf } from '../core/registry';
import { allRecords, archiveMark, revision } from '../core/store';
import { go } from '../core/nav';
import { isPageArchived } from '../core/settings';
import { Dialog, toast } from '../core/ui';
import { Icon } from '../core/icons';

export const searchOpen = signal(false);
export const startSearchKeys = () => addEventListener('keydown', e => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || !['f', 'k'].includes(e.key.toLowerCase())) return;
  // Pressing Ctrl+F again while this is open falls through to the browser's own find.
  if (searchOpen.peek() || document.querySelector('dialog[open]')) return;
  e.preventDefault();
  searchOpen.value = true;
});

interface Hit { key: string; icon: string; title: string; where: string; run: () => void; score: number }
/** Every word has to appear. Matches at the start of the title come first. */
export const score = (query: string, title: string, more = ''): number => {
  const q = query.toLowerCase().trim(), t = title.toLowerCase(), all = `${t} ${more.toLowerCase()}`;
  if (!q.split(/\s+/).every(w => all.includes(w))) return 0;
  return t === q ? 5 : t.startsWith(q) ? 4 : t.includes(` ${q}`) ? 3 : t.includes(q) ? 2 : 1;
};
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
  return [...[...pages, ...recs].filter(h => h.score > 0).sort((a, b) => b.score - a.score).slice(0, 30), ...adds];
};

export const Search = () => {
  const [q, setQ] = useState('');
  const [at, setAt] = useState(0);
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
        <input autofocus role="combobox" aria-expanded="true" aria-controls="hits" aria-activedescendant={hits[at] ? `hit-${at}` : undefined} aria-label="Search everything" placeholder="Find anything, or type something to add" value={q}
          onInput={e => { setQ(e.currentTarget.value); setAt(0); }}
          onKeyDown={e => {
            if (e.key === 'ArrowDown') { e.preventDefault(); move(at + 1); }
            if (e.key === 'ArrowUp') { e.preventDefault(); move(at - 1); }
            if (e.key === 'Enter') { e.preventDefault(); pick(hits[at]); }
          }} />
      </div>
      <ul class="hits" id="hits" role="listbox" ref={list}>
        {hits.map((h, i) => (
          <li key={h.key} id={`hit-${i}`} role="option" aria-selected={i === at} onClick={() => pick(h)} onPointerMove={() => i !== at && setAt(i)}>
            <Icon of={h.icon} /><span>{h.title}</span><small>{h.where}</small>
          </li>
        ))}
      </ul>
    </Dialog>
  );
};
