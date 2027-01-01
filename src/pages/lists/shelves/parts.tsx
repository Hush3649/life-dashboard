import { useEffect, useState } from 'preact/hooks';
import { Icon } from '../../../core/icons';
import { FileImage } from '../../../core/ui';
import { formatsFor, WORDS, type Media, type Shelf, type Status } from './data';

/** The person's own picture, or the cover, or the title on a plain sleeve when there is neither. */
export const Cover = ({ d }: { d: Pick<Media, 'type' | 'title' | 'by' | 'cover' | 'picture'> }) => {
  const [bad, setBad] = useState(false);
  useEffect(() => setBad(false), [d.cover]);
  return (
    <span class={`shelf-cover ${d.type}`}>
      <span class="sleeve" aria-hidden="true"><Icon of={WORDS[d.type].icon} size={18} /><b>{d.title}</b><small>{d.by}</small></span>
      {d.picture ? <FileImage id={d.picture} alt="" /> : d.cover && !bad && <img src={d.cover} alt="" loading="lazy" decoding="async" onError={() => setBad(true)} />}
    </span>
  );
};
/** Tapping the star already chosen takes half a star off, and once more clears it. */
export const nextRating = (now: number | null, star: number) => (now === star ? star - 0.5 : now === star - 0.5 ? null : star);
const fill = (rating: number | null, n: number) => `${Math.max(0, Math.min(1, (rating ?? 0) - n + 1)) * 100}%`;
export const Stars = ({ value, set }: { value: number | null; set: (v: number | null) => void }) => (
  <div class="shelf-stars" role="group" aria-label={`Rating${value ? `, ${value} out of 5` : ''}`}>
    {[1, 2, 3, 4, 5].map(n => <button type="button" key={n} aria-label={`${n} out of 5`} aria-pressed={value === n || value === n - 0.5} title={value === n ? 'Tap again for half a star less' : undefined} onClick={() => set(nextRating(value, n))}><Star part={fill(value, n)} size={26} /></button>)}
    {value !== null && <small>{value} of 5</small>}
  </div>
);
const Star = ({ part, size }: { part: string; size: number }) => <span class="shelf-star"><Icon of="star" size={size} /><i style={{ width: part }}><Icon of="starred" size={size} /></i></span>;
export const Rated = ({ value }: { value: number }) => <span class="shelf-rated" role="img" aria-label={`${value} out of 5`}>{[1, 2, 3, 4, 5].map(n => <Star key={n} part={fill(value, n)} size={12} />)}</span>;

/** Which copies are owned, and whether it is waiting, started or finished. */
export const Choices = ({ type, formats, status, set }: { type: Shelf; formats: string[]; status: Status; set: (c: { formats?: string[]; status?: Status }) => void }) => {
  const [other, setOther] = useState<string | null>(null);
  const keep = () => { const f = other?.trim(); if (f && !formats.includes(f)) set({ formats: [...formats, f] }); setOther(null); };
  return (
    <>
      <fieldset><legend>I own it on</legend><div class="choices">
        {[...new Set([...formatsFor(type), ...formats])].map(f => <button type="button" class="chip" key={f} aria-pressed={formats.includes(f)} onClick={() => set({ formats: formats.includes(f) ? formats.filter(x => x !== f) : [...formats, f] })}>{f}</button>)}
        {other === null ? <button type="button" class="chip new" onClick={() => setOther('')}><Icon of="plus" size={12} />Other</button>
          : <input class="shelf-other" autofocus aria-label="Another format" placeholder="Such as MiniDisc" value={other} onInput={e => setOther(e.currentTarget.value)} onBlur={keep} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); keep(); } }} />}
      </div></fieldset>
      <fieldset><legend>Where I am with it</legend><div class="choices">
        {(Object.entries(WORDS[type].status) as [Status, string][]).map(([s, name]) => <button type="button" class="chip" key={s} aria-pressed={status === s} onClick={() => set({ status: status === s ? 'none' : s })}>{name}</button>)}
      </div></fieldset>
    </>
  );
};
