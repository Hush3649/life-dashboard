import { useEffect, useRef, useState } from 'preact/hooks';
import { answerCheckin, openCheckins } from '../core/feed';
import { attempt } from '../core/ui';

type Card = ReturnType<typeof openCheckins>[number];
const CardView = ({ c }: { c: Card }) => {
  const [text, setText] = useState('');
  const answer = (v: string | number) => void attempt(() => answerCheckin(c, v));
  const i = c.input;
  return (
    <article class="checkin">
      <small>{c.page.title}</small>
      <h3>{c.question}</h3>
      {i.type === 'choice' && <div class="choices">{i.options.map(o => <button type="button" class="btn" key={o.value} onClick={() => answer(o.value)}>{o.label}</button>)}</div>}
      {i.type === 'rating' && (
        <div class="rating"><div>{[1, 2, 3, 4, 5].map(n => <button type="button" class="btn" key={n} aria-label={`${n} out of 5`} onClick={() => answer(n)}>{n}</button>)}</div><p><span>{i.low}</span><span>{i.high}</span></p></div>
      )}
      {(i.type === 'text' || i.type === 'number') && (
        <form onSubmit={e => { e.preventDefault(); const v = text.trim(); if (v && !(i.type === 'number' && !Number.isFinite(+v))) answer(i.type === 'number' ? +v : v); }}>
          <input aria-label={c.question} type={(i.type === 'number' ? 'number' : 'text') as 'text'} step="any" placeholder={i.placeholder ?? (i.type === 'number' ? i.unit : '')} value={text} onInput={e => setText(e.currentTarget.value)} />
          <button class="btn primary">Save</button>
        </form>
      )}
      <button type="button" class="link" onClick={() => answerCheckin(c, null)}>Not today</button>
    </article>
  );
};
export const CheckIns = () => {
  const cards = openCheckins().slice(0, 3); // the next one moves up when one is answered
  const ref = useRef<HTMLElement>(null);
  const first = cards[0] && `${cards[0].page.id}:${cards[0].id}`;
  useEffect(() => { if (ref.current) ref.current.scrollLeft = 0; }, [first]);
  if (!cards.length) return null;
  return <section class="checkins" ref={ref} aria-label="Daily check-in">{cards.map(c => <CardView key={`${c.page.id}:${c.id}`} c={c} />)}</section>;
};
