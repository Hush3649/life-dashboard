import { allRecords, collection, getRec, purge, type Rec } from '../../core/store';
import { addDays, today, type Day } from '../../core/dates';
import { byOrder, nextOrder, type Ordered } from '../../core/order';
import { addFile } from '../../core/files';
import { emit } from '../../core/bus';

export interface Area extends Ordered {
  name: string;
  /** Also decides its building on the island. */
  icon: string;
  vision: string;
  /** Pages chosen to belong to it. Left out, its icon suggests them: see due.ts. */
  pages?: string[];
}
export interface AreaNote { area: string; title: string; text: string; pinned: boolean; /** What it is about besides its area. */ tags?: string[]; /** What it mentions and was said not to be about. */ not?: string[] }
/** Its id is `area-file:<file id>`, so the file can still be found once this record has been emptied. */
export interface AreaFile { area: string; file: string; name: string; type: string; size: number }
/** One answer to "how does this feel", 1 to 5. One per area and day. */
export interface Pulse { area: string; day: Day; score: number }

export const areas = collection<Area>('area');
export const areaNotes = collection<AreaNote>('area-note');
export const areaFiles = collection<AreaFile>('area-file');
export const pulses = collection<Pulse>('area-pulse');

export const sortedAreas = () => [...areas.all].sort(byOrder);
export const addArea = (name: string, icon = 'star', vision = '') => areas.add({ name: name.trim(), icon, vision, order: nextOrder(areas.all) });
export const liveArea = (id: string | null) => (id ? areas.all.find(a => a.id === id) : undefined);

export const rate = (area: string, score: number) => {
  const day = today.peek();
  pulses.add({ area, day, score }, `pulse:${area}:${day}`);
  emit('activity', { type: 'area.rated', label: areas.get(area)?.data.name });
};
export const pulsesOf = (area: string) => pulses.all.filter(p => p.data.area === area).sort((a, b) => a.data.day.localeCompare(b.data.day));
/** The area that has gone longest without a rating, once that is a week. */
export const areaToAsk = (t: Day): Rec<Area> | undefined => {
  const last = (a: Rec<Area>) => pulsesOf(a.id).at(-1)?.data.day ?? '';
  return sortedAreas().filter(a => last(a) <= addDays(t, -7)).sort((a, b) => last(a).localeCompare(last(b)))[0];
};

export const attach = async (area: string, f: File) => {
  const file = await addFile(f);
  areaFiles.add({ area, file, name: f.name, type: f.type, size: f.size }, `area-file:${file}`);
};
export const fmtSize = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`);

/** Notes, files and ratings wait in place while their area is in recently deleted. Once it is gone forever, so are they. */
export const sweepAreas = () => {
  const gone = (id: string) => !!getRec(id)?.purged;
  const all = allRecords().filter(r => !r.purged);
  purge(...all.filter(r => ['area-note', 'area-file', 'area-pulse'].includes(r.kind) && gone(r.data.area)).map(r => r.id));
  purge(...all.filter(r => r.kind === 'file' && gone(`area-file:${r.id}`)).map(r => r.id));
};
