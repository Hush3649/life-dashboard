/** Choosing, changing and removing the picture on a card or a page heading. */
import { useRef, useState } from 'preact/hooks';
import { photo, photoNames } from '../core/looks';
import { addPicture, choosing, pictureOf, setPicture } from '../core/pictures';
import { attempt, Dialog, toast, type MenuItem } from '../core/ui';
import { Icon } from '../core/icons';

export const pictureItems = (key: string, original?: string): MenuItem[] => {
  const p = pictureOf(key), has = !p.off && !!(p.file || p.photo || original);
  const own = p.off || p.file || p.photo;
  return [
    { label: has ? 'Change picture' : 'Add a picture', icon: 'image', line: true, run: () => { choosing.value = { key, original }; } },
    ...(has ? [{ label: 'Remove picture', icon: 'close', run: () => { const undo = setPicture(key, { off: true }); toast('Picture removed', { label: 'Undo', run: undo }); } }] : []),
    ...(own && original ? [{ label: 'Put the first picture back', icon: 'refresh-cw', run: () => { const undo = setPicture(key, {}); toast('The first picture is back', { label: 'Undo', run: undo }); } }] : []),
  ];
};

const Chooser = ({ at, close }: { at: { key: string; original?: string }; close: () => void }) => {
  const pick = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const p = pictureOf(at.key), now = p.off || p.file ? '' : p.photo ?? at.original;
  const use = (next: Parameters<typeof setPicture>[1]) => { const undo = setPicture(at.key, next); close(); toast('Picture changed', { label: 'Undo', run: undo }); };
  return (
    <Dialog title="Choose a picture" onClose={close}>
      <button type="button" class="btn primary" disabled={busy} onClick={() => pick.current!.click()}><Icon of="upload" size={16} />{busy ? 'Adding it' : 'Use my own picture'}</button>
      <input ref={pick} type="file" accept="image/*" hidden aria-label="My own picture" onChange={e => {
        const f = e.currentTarget.files?.[0];
        e.currentTarget.value = '';
        if (!f) return;
        setBusy(true);
        void attempt(async () => use({ file: await addPicture(f) })).then(() => setBusy(false));
      }} />
      <div class="photo-grid">{photoNames.map(n => <button type="button" key={n} aria-label={`Photo: ${n}`} aria-pressed={n === now} style={{ backgroundImage: `url("${photo(n)}")` }} onClick={() => use({ photo: n })} />)}</div>
    </Dialog>
  );
};
export const PictureChooser = () => choosing.value && <Chooser at={choosing.value} close={() => { choosing.value = null; }} />;
