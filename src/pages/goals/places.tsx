/** Choosing and showing where a task or milestone belongs: a goal, a path, a milestone or a life area. */
import { go } from '../../core/nav';
import type { Rec } from '../../core/store';
import { sortedAreas } from '../areas/data';
import { insideOf, openGoals, pathsOf, placeName, placeNames, placeOf, stopsOn, type Milestone } from './data';

/** With `stop` it lists places for that milestone: goals, paths and milestones, never itself or what is inside it. */
export const PlaceSelect = ({ value, set, stop }: { value: string | null; set: (v: string | null) => void; stop?: string }) => {
  const at = placeOf(value);
  const rows = (list: Rec<Milestone>[], deep: number): { id: string; name: string }[] =>
    list.filter(m => m.id !== stop).flatMap(m => [{ id: m.id, name: `${'\u2003'.repeat(deep)}${m.data.title}` }, ...rows(insideOf(m.id), deep + 1)]);
  const groups = openGoals().map(g => ({
    g, options: [{ id: g.id, name: stop ? 'The main path' : 'The whole goal' }, ...rows(stopsOn(g.id, null), 1), ...pathsOf(g.id).flatMap(p => [{ id: p.id, name: `Path: ${p.data.name}` }, ...rows(stopsOn(g.id, p.id), 1)])],
  }));
  const known = !at || sortedAreas().some(a => a.id === value) || groups.some(x => x.options.some(o => o.id === value));
  return (
    <select value={at ? value! : ''} onChange={e => set(e.currentTarget.value || null)}>
      {!stop && <option value="">Nothing, just a task</option>}
      {!known && at && <option value={value!}>{placeName(at)}</option>}
      {groups.map(({ g, options }) => <optgroup key={g.id} label={g.data.title}>{options.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</optgroup>)}
      {!stop && sortedAreas().length > 0 && <optgroup label="Areas of my life">{sortedAreas().map(a => <option key={a.id} value={a.id}>{a.data.name}</option>)}</optgroup>}
    </select>
  );
};
/** A link to where something belongs. */
export const PlaceTag = ({ id }: { id: string | null | undefined }) => {
  const p = placeOf(id);
  return p && id ? <button type="button" class="link-quiet place-tag" title={placeNames(p).join(', ')} onClick={() => go(p.area ? 'areas' : 'goals', id)}>{placeName(p)}</button> : null;
};
