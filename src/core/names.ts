/** Names given to things that come with the app: pages, sections of the sidebar and cards on Home. One record each. */
import { getRec, purge, put, recordsOf } from './store';

const KIND = 'name';
/** The name given to `page:<id>`, `group:<id>` or `card:<home card id>`, if there is one. */
export const named = (what: string): string | undefined => {
  recordsOf(KIND);
  const r = getRec(`name:${what}`);
  return r && !r.deletedAt && !r.purged ? (r.data.text as string) : undefined;
};
/** An empty name, or the one it came with, puts the first name back. */
export const setName = (what: string, text: string, first: string) => {
  const t = text.trim();
  if (t && t !== first) put(KIND, `name:${what}`, { text: t });
  else if (getRec(`name:${what}`)) purge(`name:${what}`);
};
