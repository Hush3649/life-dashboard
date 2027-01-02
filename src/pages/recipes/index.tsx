import { useEffect, useRef, useState } from 'preact/hooks';
import './style.css';
import { definePage } from '../../core/registry';
import { Icon } from '../../core/icons';
import { useJump } from '../../core/focus';
import { addFile, files } from '../../core/files';
import { emit } from '../../core/bus';
import { go } from '../../core/nav';
import { relative, toDay, today } from '../../core/dates';
import type { Rec } from '../../core/store';
import { attempt, Dialog, Empty, Field, FileImage, openMenu, PageHead, safeUrl, toast, toastDeleted, type MenuItem } from '../../core/ui';
import { addToShopping } from '../shopping/data';
import { scaleLine } from '../shopping/amounts';
import { mealAt, MEALS, type Meal } from '../fitness/data';
import { blankRecipe, eat, fmtMinutes, matches, recipes, sorted, toLines, withoutIngredients, type Recipe } from './data';

const icon = 'utensils';

const whole = (s: string, max: number) => (s.trim() ? Math.max(1, Math.min(max, Math.round(+s) || 1)) : null);
const Editor = ({ rec, close, made }: { rec?: Rec<Recipe>; close: () => void; made: (id: string) => void }) => {
  const [d, setD] = useState<Recipe>(rec?.data ?? blankRecipe());
  const [ing, setIng] = useState(d.ingredients.join('\n'));
  const [steps, setSteps] = useState(d.steps.join('\n'));
  const [serves, setServes] = useState(d.serves ? String(d.serves) : '');
  const [minutes, setMinutes] = useState(d.minutes ? String(d.minutes) : '');
  const [kcal, setKcal] = useState(d.kcal ? String(d.kcal) : ''), [protein, setProtein] = useState(d.protein ? String(d.protein) : '');
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (x: Partial<Recipe>) => { setD({ ...d, ...x }); setError(''); };
  useEffect(() => {
    if (!photo) return setPreview('');
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);
  const save = async (e: Event) => {
    e.preventDefault();
    if (!d.title.trim() || busy) return;
    const link = d.link.trim() ? safeUrl(d.link.trim()) : '';
    if (link === null) return setError('That link does not look like a web address.');
    setBusy(true);
    await attempt(async () => {
      const pic = photo ? await addFile(photo) : d.photo;
      const data = { title: d.title.trim(), ingredients: toLines(ing), steps: toLines(steps, true), link, notes: d.notes.trim(), serves: whole(serves, 99), minutes: whole(minutes, 2880), kcal: whole(kcal, 9999), protein: whole(protein, 999), photo: pic };
      if (rec) {
        recipes.patch(rec.id, data);
        if (rec.data.photo && rec.data.photo !== pic) files.remove(rec.data.photo);
      } else made(recipes.add({ ...blankRecipe(), ...data }).id);
      close();
    });
    setBusy(false);
  };
  return (
    <Dialog title={rec ? 'Edit recipe' : 'New recipe'} onClose={close} wide>
      <form onSubmit={e => void save(e)}>
        <Field label="Name"><input autofocus={!rec} required value={d.title} onInput={e => set({ title: e.currentTarget.value })} /></Field>
        <div class="row">
          <Field label="Serves (optional)"><input type="number" inputMode="numeric" min={1} max={99} value={serves} onInput={e => setServes(e.currentTarget.value)} /></Field>
          <Field label="Minutes (optional)"><input type="number" inputMode="numeric" min={1} max={2880} value={minutes} onInput={e => setMinutes(e.currentTarget.value)} /></Field>
          <Field label="Link (optional)"><input inputMode="url" value={d.link} onInput={e => set({ link: e.currentTarget.value })} /></Field>
        </div>
        <div class="row">
          <Field label="Calories in a serving (optional)"><input type="number" inputMode="numeric" min={1} max={9999} value={kcal} onInput={e => setKcal(e.currentTarget.value)} /></Field>
          <Field label="Protein in a serving, g (optional)"><input type="number" inputMode="numeric" min={1} max={999} value={protein} onInput={e => setProtein(e.currentTarget.value)} /></Field>
        </div>
        <div class="rc-two">
          <Field label="Ingredients, one on each line"><textarea rows={9} placeholder={'200g flour\n2 eggs\n300ml milk'} value={ing} onInput={e => setIng(e.currentTarget.value)} /></Field>
          <Field label="Steps, one on each line"><textarea rows={9} placeholder={'Whisk everything together\nRest for 20 minutes\nFry in a hot pan'} value={steps} onInput={e => setSteps(e.currentTarget.value)} /></Field>
        </div>
        <Field label="Notes"><textarea rows={2} value={d.notes} onInput={e => set({ notes: e.currentTarget.value })} /></Field>
        <div class="rc-photo-pick">
          {preview ? <img src={preview} alt="The new photo" /> : d.photo && <FileImage id={d.photo} alt="The photo now" />}
          <label class="btn rc-file">{preview || d.photo ? 'Change photo' : 'Add a photo'}<input type="file" accept="image/*" onChange={e => { const f = e.currentTarget.files?.[0]; if (f) setPhoto(f); }} /></label>
          {(preview || d.photo) && <button type="button" class="link" onClick={() => { setPhoto(null); set({ photo: null }); }}>Remove photo</button>}
        </div>
        {error && <p class="error" role="alert">{error}</p>}
        <footer><button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary" disabled={busy}>Save</button></footer>
      </form>
    </Dialog>
  );
};
const removeRecipe = (r: Rec<Recipe>) => { recipes.remove(r.id); toastDeleted('Recipe', r.id); };

const Eat = ({ r, close }: { r: Rec<Recipe>; close: () => void }) => {
  const [meal, setMeal] = useState<Meal>(mealAt(new Date().getHours())), [day, setDay] = useState(today.peek()), [servings, setServings] = useState('1');
  const [kcal, setKcal] = useState(r.data.kcal ? String(r.data.kcal) : ''), [protein, setProtein] = useState(r.data.protein ? String(r.data.protein) : '');
  const save = (e: Event) => {
    e.preventDefault();
    if (!day || !(+servings > 0) || !(+kcal > 0)) return;
    toast(`${r.data.title} is in your food log`, { label: 'Undo', run: eat(r, { day, meal, servings: +servings, kcal: Math.round(+kcal), protein: protein.trim() ? Math.round(+protein) : null }) });
    close();
  };
  return (
    <Dialog title={`You ate ${r.data.title}`} onClose={close}>
      <form onSubmit={save}>
        <div class="row">
          <Field label="Meal"><select value={meal} onChange={e => setMeal(e.currentTarget.value as Meal)}>{MEALS.map(m => <option key={m}>{m}</option>)}</select></Field>
          <Field label="Date"><input type="date" required max={today.value} value={day} onInput={e => setDay(e.currentTarget.value)} /></Field>
          <Field label="Servings"><input type="number" required min={0.25} max={20} step={0.25} value={servings} onInput={e => setServings(e.currentTarget.value)} /></Field>
        </div>
        <div class="row">
          <Field label="Calories in a serving" hint={r.data.kcal ? undefined : 'A guess is fine. It is remembered for next time.'}><input type="number" inputMode="numeric" required min={1} max={9999} autofocus={!r.data.kcal} value={kcal} onInput={e => setKcal(e.currentTarget.value)} /></Field>
          <Field label="Protein in a serving, g (optional)"><input type="number" inputMode="numeric" min={0} max={999} value={protein} onInput={e => setProtein(e.currentTarget.value)} /></Field>
        </div>
        <footer><button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary">Add to food log</button></footer>
      </form>
    </Dialog>
  );
};

const View = ({ r, back, edit }: { r: Rec<Recipe>; back: () => void; edit: () => void }) => {
  const d = r.data;
  const [serves, setServes] = useState(d.serves ?? 1);
  // Ticks are for this visit only: what is already in the cupboard, and how far he has got.
  const [have, setHave] = useState<number[]>([]);
  const [done, setDone] = useState<number[]>([]);
  useEffect(() => { setServes(d.serves ?? 1); }, [d.serves]);
  useEffect(() => { setHave([]); }, [d.ingredients.join('\n')]);
  useEffect(() => { setDone([]); }, [d.steps.join('\n')]);
  const [eating, setEating] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => { document.querySelector('main')?.scrollTo(0, 0); title.current?.focus({ preventScroll: true }); }, [r.id]);
  const lines = d.ingredients.map(l => scaleLine(l, d.serves ? serves / d.serves : 1));
  const need = lines.filter((_, i) => !have.includes(i));
  const flip = (list: number[], i: number) => (list.includes(i) ? list.filter(x => x !== i) : [...list, i]);
  const url = d.link ? safeUrl(d.link) : null;
  const send = () => {
    const { count, undo } = addToShopping(need, d.title);
    toast(`${count} ${count === 1 ? 'ingredient' : 'ingredients'} added to your shopping list`, { label: 'Undo', run: undo });
  };
  const cooked = () => {
    const before = d.cookedAt;
    recipes.patch(r.id, { cookedAt: Date.now() });
    emit('activity', { type: 'recipe.cooked', label: d.title });
    setDone([]);
    toast('Nice. Marked as cooked today', { label: 'Undo', run: () => recipes.patch(r.id, { cookedAt: before }) });
  };
  return (
    <article class="rc-view">
      <div class="rc-nav"><button type="button" class="btn" onClick={back}><Icon of="left" size={12} />All recipes</button>
        <div class="actions">
          <button type="button" class="icon-btn star" aria-label="Favourite" aria-pressed={d.favourite} onClick={() => recipes.patch(r.id, { favourite: !d.favourite })}><Icon of={d.favourite ? 'starred' : 'star'} /></button>
          <button type="button" class="btn" onClick={edit}>Edit</button>
          <button type="button" class="icon-btn" aria-label="Delete this recipe" title="Delete" onClick={() => { removeRecipe(r); back(); }}><Icon of="trash" size={16} /></button>
        </div>
      </div>
      <header>
        <h1 ref={title} tabIndex={-1}>{d.title}</h1>
        <p class="meta">{d.minutes && <span>{fmtMinutes(d.minutes)}</span>}{d.kcal && <span>{d.kcal} kcal{d.protein ? `, ${d.protein}g protein` : ''} a serving</span>}{d.cookedAt && <span>Last cooked {relative(toDay(new Date(d.cookedAt)), today.value).replace(/^(T|Y)/, c => c.toLowerCase())}</span>}{url && <a href={url} target="_blank" rel="noopener noreferrer">{new URL(url).hostname.replace(/^www\./, '')}</a>}</p>
      </header>
      {d.photo && <FileImage id={d.photo} alt={d.title} class="rc-photo" />}
      {d.notes && <p class="notice rc-notes">{d.notes}</p>}
      <div class="rc-cols">
        <section class="card">
          <div class="rc-ing-head"><h2>Ingredients</h2>
            {d.serves && <div class="rc-serves" role="group" aria-label="Serves"><button type="button" class="icon-btn" aria-label="One fewer" disabled={serves <= 1} onClick={() => setServes(serves - 1)}>-</button><span aria-live="polite">Serves {serves}</span><button type="button" class="icon-btn" aria-label="One more" disabled={serves >= 99} onClick={() => setServes(serves + 1)}>+</button></div>}
          </div>
          {lines.length ? <>
            <p class="muted rc-tip">Tick what you already have.</p>
            <ul class="rc-ings">{lines.map((l, i) => <li key={i}><label><input type="checkbox" checked={have.includes(i)} onChange={() => setHave(flip(have, i))} /><span>{l}</span></label></li>)}</ul>
            <button type="button" class="btn primary rc-send" disabled={!need.length} onClick={send}><Icon of="plus" size={12} />{need.length ? `Add ${need.length} to shopping list` : 'You have everything'}</button>
            <button type="button" class="link" onClick={() => go('shopping')}>Open shopping list</button>
          </> : <><p class="muted">No ingredients yet. Add them and they can go on your shopping list.</p><button type="button" class="btn" onClick={edit}><Icon of="plus" size={12} />Add ingredients</button></>}
        </section>
        <section class="card">
          <h2>Steps</h2>
          {d.steps.length ? <>
            <ol class="rc-steps">{d.steps.map((s, i) => <li key={i} class={done.includes(i) ? 'done' : ''}><button type="button" aria-pressed={done.includes(i)} onClick={() => setDone(flip(done, i))}><b>{done.includes(i) ? <Icon of="check" size={16} /> : i + 1}</b><span>{s}</span></button></li>)}</ol>
          </> : <p class="muted">No steps yet.</p>}
          <button type="button" class="btn rc-cooked" onClick={cooked}><Icon of="check" size={14} />I cooked this</button>
          <button type="button" class="btn rc-cooked" onClick={() => setEating(true)}><Icon of="utensils" size={14} />I ate this</button>
        </section>
      </div>
      {eating && <Eat r={r} close={() => setEating(false)} />}
    </article>
  );
};
const Page = () => {
  const [q, setQ] = useState('');
  const [openId, setOpen] = useState<string | null>(null);
  const [edit, setEdit] = useState<Rec<Recipe> | 'new' | null>(null);
  useJump(id => { if (recipes.get(id)) setOpen(id); return null; });
  const all = sorted(recipes.all);
  const shown = q.trim() ? all.filter(r => matches(r, q.trim())) : all;
  const open = openId ? recipes.all.find(r => r.id === openId) : undefined;
  const menu = (r: Rec<Recipe>): MenuItem[] => [
    { label: r.data.favourite ? 'Remove from favourites' : 'Add to favourites', run: () => recipes.patch(r.id, { favourite: !r.data.favourite }) },
    { label: 'Edit', run: () => setEdit(r) },
    { label: 'Delete', danger: true, run: () => removeRecipe(r) },
  ];
  const bare = withoutIngredients();
  const editor = edit && <Editor key={edit === 'new' ? 'new' : edit.id} rec={edit === 'new' ? undefined : edit} made={setOpen} close={() => setEdit(null)} />;
  if (open) return <><View key={open.id} r={open} back={() => setOpen(null)} edit={() => setEdit(open)} />{editor}</>;
  return (
    <>
      <PageHead title="Recipes"><button type="button" class="btn" onClick={() => go('shopping')}>Shopping list</button><button type="button" class="btn primary" onClick={() => setEdit('new')}><Icon of="plus" size={12} />New recipe</button></PageHead>
      {all.length > 0 && <input type="search" aria-label="Find a recipe" placeholder="Find by name or ingredient" value={q} onInput={e => setQ(e.currentTarget.value)} />}
      {bare.length > 0 && !q.trim() && <p class="notice rc-bare"><span>{bare.length === 1 ? `${bare[0].data.title} has no ingredients` : `${bare.length} recipes have no ingredients`}, so there is nothing to put on your shopping list.</span><button type="button" class="btn" onClick={() => setEdit(bare[0])}>{bare.length === 1 ? 'Add them' : `Start with ${bare[0].data.title}`}</button></p>}
      <ul class="rc-grid">
        {shown.map(r => (
          <li key={r.id} class="rc-card" data-rec={r.id} onContextMenu={e => openMenu(e, menu(r), r.data.title)}>
            <button type="button" onClick={() => setOpen(r.id)}>
              <div class="rc-pic">{r.data.photo ? <FileImage id={r.data.photo} alt="" /> : <Icon of={icon} size={48} />}</div>
              <div class="rc-info"><b>{r.data.favourite && <Icon of="starred" size={12} />}{r.data.title}</b><small>{[r.data.minutes && fmtMinutes(r.data.minutes), r.data.serves && `Serves ${r.data.serves}`, `${r.data.ingredients.length} ${r.data.ingredients.length === 1 ? 'ingredient' : 'ingredients'}`].filter(Boolean).join(', ')}</small></div>
            </button>
          </li>
        ))}
      </ul>
      {!all.length && <Empty title="No recipes yet"><p>Paste the ingredients and steps in, one on each line.</p><button type="button" class="btn primary" onClick={() => setEdit('new')}>New recipe</button></Empty>}
      {all.length > 0 && !shown.length && <Empty title="No match" />}
      {editor}
    </>
  );
};

export default definePage({
  id: 'recipes', title: 'Recipes', icon, group: 'home', position: 20, keywords: 'cook food meals ingredients', component: Page,
  kinds: { recipe: { label: 'Recipe', title: (d: Recipe) => d.title, text: (d: Recipe) => `${(d.ingredients ?? []).join(' ')} ${d.notes ?? ''}` } },
});
