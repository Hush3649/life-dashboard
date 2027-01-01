/** "Archive" and "Add to the sidebar" in the right-click menu of every row that is a record of its own. */
import { groupName, kindInfo, titleOf } from '../core/registry';
import { allRecords, archive, getRec, unarchive, type Rec } from '../core/store';
import { menuExtras, toast, type MenuItem } from '../core/ui';
import { addShortcut, dropShortcut, inSidebar, openSections } from '../shell/sections';

/**
 * Kinds that can be archived. Left out on purpose: money, fitness and anything a service sends, because totals and forecasts are worked out
 * from every record, and parts of a bigger thing, which go along with it.
 */
const KINDS = ['todo', 'event', 'quick-note', 'note', 'reminder', 'countdown', 'wish', 'maintenance', 'renewal', 'recipe', 'goal', 'milestone', 'quest', 'bucket-item', 'not-todo', 'area', 'area-note', 'list', 'media', 'bookmark', 'research-project', 'travel-stop'];
export const canArchive = (r: Rec) => KINDS.includes(r.kind) || !!kindInfo(r.kind)?.archive;

/** What hangs on a record: a goal's paths, milestones and tasks, and any sticky, checklist or reminder on those. */
const LINKS = ['goal', 'parent', 'at', 'on'];
const ALONG = [...KINDS, 'goal-path'];
export const alongWith = (id: string): string[] => {
  const got = new Set([id]), live = allRecords().filter(r => !r.deletedAt && !r.purged && ALONG.includes(r.kind));
  for (let n = 0; n !== got.size;) {
    n = got.size;
    for (const r of live) if (LINKS.some(k => got.has(r.data[k]))) got.add(r.id);
  }
  got.delete(id);
  return [...got];
};
export const putAway = (r: Rec) => {
  archive(r.id, alongWith(r.id));
  toast(`"${titleOf(r)}" is in the archive`, { label: 'Undo', run: () => unarchive(r.id) });
};

menuExtras(id => {
  const r = getRec(id), info = r && kindInfo(r.kind);
  if (!r || r.deletedAt || r.purged || !info || info.hidden) return [];
  const items: MenuItem[] = [inSidebar(id)
    ? { label: 'Take out of the sidebar', icon: 'sidebar', run: () => dropShortcut(`rec:${id}`) }
    : { label: 'Add to the sidebar', icon: 'sidebar', children: openSections().map(g => ({ label: groupName(g.id), run: () => addShortcut(id, g.id) })) }];
  if (canArchive(r)) items.push({ label: 'Archive', icon: 'archive', run: () => putAway(r) });
  return items;
});
